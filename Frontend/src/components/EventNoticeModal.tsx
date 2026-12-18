import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppModal } from './AppModal';
import { useScreenAnalytics } from '../analytics/uiEvents';
import {
  hasDismissedEventNotice,
  rememberDismissedEventNotice,
} from '../lib/event-notice-storage';

// 공지를 띄울 수 있는 화면. auth는 온보딩이 끝난 뒤의 로그인·회원가입 화면이다.
export type EventNoticeScreen = 'auth' | 'main';

// 본문 한 덩어리. text는 문단이고, highlight는 점검 시간처럼 따로 눈에 띄게 보여줄 정보다.
// 팝업 폭이 좁아 자동 줄바꿈이 들쭉날쭉하므로 text 안에서 줄을 직접 끊는다.
export type EventNoticeBlock =
  | { kind: 'text'; text: string }
  | { kind: 'highlight'; label: string; value: string };

export type EventNotice = {
  id: string;
  title: string;
  body: readonly EventNoticeBlock[];
  // 노출 기간은 KST 기준이며 endsAt 시각부터는 표시하지 않는다. null이면 코드에서 지울 때까지 보여준다.
  startsAt: Date;
  endsAt: Date | null;
  screens: readonly EventNoticeScreen[];
  // session: 닫아도 이번 실행에서만 숨긴다. once: 닫은 기록을 남겨 다시 보여주지 않는다.
  dismissal: 'session' | 'once';
};

// 위에 있을수록 먼저 보여준다. 앞 공지를 닫으면 다음 공지가 이어서 뜬다.
export const EVENT_NOTICES: readonly EventNotice[] = [
  {
    id: 'server-maintenance-2026-12-19',
    title: '서비스 점검 안내',
    body: [
      { kind: 'text', text: '더 안정적인 서비스를 위해\n서버 점검을 진행하고 있습니다.' },
      { kind: 'highlight', label: '점검 시간', value: '12월 19일(토) 00:00 ~ 02:00' },
      { kind: 'text', text: '점검 중에는 여기담을 이용할 수 없습니다.\n이용에 불편을 드려 죄송합니다.' },
    ],
    startsAt: new Date('2026-12-19T00:00:00+09:00'),
    endsAt: new Date('2026-12-19T02:00:00+09:00'),
    screens: ['auth', 'main'],
    dismissal: 'session',
  },
  {
    // #787이 스토어에 나가기 전에 이 공지를 지운다.
    id: 'instagram-share-link-2026-12',
    title: '인스타그램 공유 안내',
    body: [
      { kind: 'text', text: '인스타그램 링크 형식이 바뀌어\n일부 계정에서 릴스 공유가 안 되고 있어요.' },
      { kind: 'text', text: '업데이트로 고치는 중이니\n조금만 기다려 주세요.' },
    ],
    startsAt: new Date('2026-12-18T00:00:00+09:00'),
    endsAt: null,
    screens: ['main'],
    dismissal: 'once',
  },
];

type EventNoticeModalProps = {
  // 업데이트 안내처럼 먼저 보여야 하는 모달이 있으면 false로 미룬다.
  enabled: boolean;
  // 지금 보이는 화면. 공지를 띄울 수 없는 화면이면 null.
  screen: EventNoticeScreen | null;
  notices?: readonly EventNotice[];
  now?: () => Date;
  // 이 안내가 떠 있거나 뜰지 아직 모르는 동안 true. 뒤에 띄울 모달을 미룰 때 쓴다.
  onBlockingChange?: (blocking: boolean) => void;
};

const getCurrentDate = () => new Date();

// setTimeout은 약 24.8일보다 긴 지연을 바로 실행하므로 그보다 짧게 끊어서 다시 확인한다.
const MAX_TIMER_DELAY_MS = 24 * 60 * 60 * 1000;

function isWithinPeriod(notice: EventNotice, date: Date) {
  return (
    date >= notice.startsAt && (notice.endsAt === null || date < notice.endsAt)
  );
}

// 지금 이후에 공지가 시작하거나 끝나는 가장 가까운 시각.
function getNextBoundary(notices: readonly EventNotice[], date: Date) {
  const upcoming = notices
    .flatMap(notice => [notice.startsAt, notice.endsAt])
    .filter((boundary): boundary is Date => boundary !== null && boundary > date)
    .map(boundary => boundary.getTime());
  return upcoming.length > 0 ? Math.min(...upcoming) : null;
}

export function EventNoticeModal({
  enabled,
  screen,
  notices = EVENT_NOTICES,
  now = getCurrentDate,
  onBlockingChange,
}: EventNoticeModalProps) {
  const [currentDate, setCurrentDate] = useState(now);
  // once 공지의 닫은 기록. 아직 읽지 못한 공지는 값이 없다.
  const [dismissedById, setDismissedById] = useState<Record<string, boolean>>({});
  // 이번 실행에서만 숨긴 공지. session 공지를 닫거나 안드로이드 뒤로가기를 누르면 들어간다.
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());
  const { button } = useScreenAnalytics('event_notice');

  useEffect(() => {
    let cancelled = false;
    notices
      .filter(notice => notice.dismissal === 'once')
      .forEach(notice => {
        hasDismissedEventNotice(notice.id).then(dismissed => {
          if (!cancelled) {
            setDismissedById(current => ({ ...current, [notice.id]: dismissed }));
          }
        });
      });
    return () => {
      cancelled = true;
    };
  }, [notices]);

  // 앱을 켜 둔 채 시작·종료 시각을 넘길 수 있어 포그라운드로 돌아올 때 다시 확인한다.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setCurrentDate(now());
    });
    return () => subscription.remove();
  }, [now]);

  // 앱을 보고 있는 중에 점검이 시작되거나 끝나도 바로 반영한다.
  useEffect(() => {
    const nextBoundary = getNextBoundary(notices, currentDate);
    if (nextBoundary === null) return;
    const delay = Math.min(
      nextBoundary - currentDate.getTime(),
      MAX_TIMER_DELAY_MS,
    );
    const timer = setTimeout(() => setCurrentDate(now()), delay);
    return () => clearTimeout(timer);
  }, [currentDate, notices, now]);

  // 지금 화면에서 띄울 수 있는 첫 공지. 아직 닫은 기록을 읽는 중이어도 순서를 지키려고 고른다.
  const notice =
    screen === null
      ? null
      : notices.find(
          candidate =>
            candidate.screens.includes(screen) &&
            isWithinPeriod(candidate, currentDate) &&
            !hiddenIds.has(candidate.id) &&
            dismissedById[candidate.id] !== true,
        ) ?? null;
  const isLoaded =
    notice !== null &&
    (notice.dismissal === 'session' || dismissedById[notice.id] === false);

  const visible = enabled && notice !== null && isLoaded;
  const blocking = notice !== null;

  useEffect(() => {
    onBlockingChange?.(blocking);
  }, [blocking, onBlockingChange]);

  const hideForSession = useCallback((noticeId: string) => {
    setHiddenIds(current => new Set(current).add(noticeId));
  }, []);

  const close = useCallback(
    (target: EventNotice) => {
      if (target.dismissal === 'session') {
        hideForSession(target.id);
        return;
      }
      setDismissedById(current => ({ ...current, [target.id]: true }));
      rememberDismissedEventNotice(target.id).catch(() => undefined);
    },
    [hideForSession],
  );

  const pressConfirm = useCallback(() => {
    if (notice === null) return;
    button('confirm', { notice_id: notice.id });
    close(notice);
  }, [button, close, notice]);

  const pressBackdrop = useCallback(() => {
    if (notice !== null) close(notice);
  }, [close, notice]);

  // 안드로이드 뒤로가기는 실수로 누를 수 있어 이번 실행에서만 숨기고 닫은 기록은 남기지 않는다.
  const requestClose = useCallback(() => {
    if (notice !== null) hideForSession(notice.id);
  }, [hideForSession, notice]);

  return (
    <AppModal
      animationType="fade"
      onRequestClose={requestClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View style={styles.backdrop}>
        <Pressable accessible={false} onPress={pressBackdrop} style={StyleSheet.absoluteFill} />
        {notice !== null && (
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text
              accessibilityRole="header"
              lineBreakStrategyIOS="hangul-word"
              style={styles.title}
            >
              {notice.title}
            </Text>
            <View style={styles.body}>
              {notice.body.map((block, index) =>
                block.kind === 'text' ? (
                  <Text
                    key={index}
                    lineBreakStrategyIOS="hangul-word"
                    style={styles.message}
                  >
                    {block.text}
                  </Text>
                ) : (
                  <View key={index} style={styles.highlight}>
                    <Text style={styles.highlightLabel}>{block.label}</Text>
                    <Text style={styles.highlightValue}>{block.value}</Text>
                  </View>
                ),
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={pressConfirm}
              testID="event-notice-confirm-button"
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>확인</Text>
            </Pressable>
          </View>
        )}
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  dialog: {
    alignItems: 'center',
    backgroundColor: '#F7F7F8',
    borderRadius: 30,
    maxWidth: 320,
    padding: 22,
    paddingTop: 30,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 28,
    width: '100%',
  },
  title: {
    color: '#171719',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
    lineHeight: 28,
    textAlign: 'center',
  },
  body: {
    alignSelf: 'stretch',
    gap: 12,
    marginTop: 12,
  },
  message: {
    color: '#5A5A5F',
    fontSize: 15,
    fontWeight: '400',
    letterSpacing: -0.35,
    lineHeight: 22,
    textAlign: 'center',
  },
  highlight: {
    alignItems: 'center',
    backgroundColor: '#ECEDF3',
    borderRadius: 14,
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  highlightLabel: {
    color: '#5A5A5F',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.3,
    lineHeight: 18,
  },
  highlightValue: {
    color: '#171719',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.35,
    lineHeight: 22,
  },
  primaryButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: '#5B63E8',
    borderRadius: 26,
    height: 49,
    justifyContent: 'center',
    marginTop: 24,
  },
  primaryButtonPressed: {
    opacity: 0.8,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.35,
  },
});
