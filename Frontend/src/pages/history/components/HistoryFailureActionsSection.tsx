import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Pressable, StyleSheet, View} from 'react-native';
import {usePostHog} from 'posthog-react-native';
import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import type {AnalyticsProperties} from '../../../analytics/analytics';
import {trackActionFinished} from '../../../analytics/uiEvents';
import ReportIcon from '../../../assets/icons/actions/report.svg';
import RetryIcon from '../../../assets/icons/actions/retry.svg';
import {reportHistoryReel} from '../../../entities/content/history-api';
import type {HistoryReel} from '../../../entities/content/types';
import {showAlert} from '../../../lib/app-alert';

type HistoryFailureActionsSectionProps = {
  reel: HistoryReel;
  /** 비회원이면 두 버튼 모두 로그인을 요청한다. */
  isGuest: boolean;
  /** 원본 링크가 없으면 다시 시도할 수 없다. */
  canRetry: boolean;
  /** 실패 상세가 화면 높이에 맞춰 줄인 비율. 버튼 사이 여백에 쓴다. */
  compactScale: number;
  onRetry: () => Promise<void>;
  onRequireLogin?: () => void;
  onReported?: (reelId: string) => void;
  /**
   * 실패 상세 화면 이름('history_detail_failure')으로 남기는 분석 함수.
   * 이 Section에서 useScreenAnalytics를 다시 부르지 않는 것은 렌더 수 테스트가 그 호출 수로 실패 상세 렌더를 세기 때문이다.
   */
  trackButton: (name: string, properties?: AnalyticsProperties) => void;
  trackModal: (name: string) => void;
};

/** 실패 상세 아래의 다시 시도·제보 버튼 영역. 재시도 중·제보함 상태와 확인창, 제보 요청을 맡는다. */
export function HistoryFailureActionsSection({
  reel,
  isGuest,
  canRetry,
  compactScale,
  onRetry,
  onRequireLogin,
  onReported,
  trackButton,
  trackModal,
}: HistoryFailureActionsSectionProps) {
  const posthog = usePostHog();
  const [reported, setReported] = useState(reel.reported === true);
  useEffect(() => {
    setReported(reel.reported === true);
  }, [reel.id, reel.reported]);
  const [retrying, setRetrying] = useState(false);

  return (
    <View style={styles.failureActions}>
      <Pressable
        disabled={!canRetry || retrying}
        onPress={() => {
          trackButton('retry', {is_guest: isGuest});
          if (isGuest) {
            onRequireLogin?.();
            return;
          }
          trackModal('retry_confirm');
          showAlert('다시 시도할까요?', '', [
            {
              text: '취소',
              style: 'cancel',
              onPress: () => trackButton('retry_confirm_cancel'),
            },
            {
              text: '확인',
              onPress: () => {
                trackButton('retry_confirm_ok');
                // 접수 응답을 기다리는 동안 버튼에 로딩을 보여 준다.
                setRetrying(true);
                onRetry()
                  .catch(() => undefined)
                  .finally(() => setRetrying(false));
              },
            },
          ]);
        }}
        style={[
          styles.actionButton,
          {marginTop: 24 * compactScale},
          retrying && styles.disabledButton,
        ]}
      >
        {retrying ? (
          <ActivityIndicator color={colors.text.primary} size="small" style={styles.actionIcon} />
        ) : (
          <RetryIcon width={20} height={20} style={styles.actionIcon} />
        )}
        <Text variant="body1Strong">
          {retrying ? '다시 시도하는 중...' : '다시 시도하기'}
        </Text>
      </Pressable>
      <Pressable
        disabled={reported}
        onPress={() => {
          trackButton('report', {is_guest: isGuest});
          if (isGuest) {
            onRequireLogin?.();
            return;
          }
          trackModal('report_confirm');
          showAlert('제보할까요?', '', [
            {
              text: '취소',
              style: 'cancel',
              onPress: () => trackButton('report_confirm_cancel'),
            },
            {
              text: '확인',
              onPress: () => {
                trackButton('report_confirm_ok');
                setReported(true);
                reportHistoryReel(reel.id)
                  .then(() => {
                    onReported?.(reel.id);
                    trackActionFinished(posthog, 'history_report', 'success');
                  })
                  .catch(() => {
                    trackActionFinished(posthog, 'history_report', 'failure');
                    setReported(false);
                    showAlert('제보하지 못했어요', '잠시 후 다시 시도해주세요.');
                  });
              },
            },
          ]);
        }}
        style={[
          styles.actionButton,
          styles.reportActionButton,
          {marginTop: 13 * compactScale},
          reported && styles.disabledButton,
        ]}
      >
        <ReportIcon width={20} height={20} style={styles.actionIcon} />
        <Text variant="body1Strong">
          {reported ? '제보 완료' : '제보하기'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  failureActions: { marginTop: 'auto' },
  actionButton: {
    height: 40,
    marginHorizontal: 22,
    marginTop: 24,
    // 보조 버튼: 흰 바탕 + primary 300 테두리
    borderWidth: 1,
    borderColor: colors.primary[300],
    backgroundColor: colors.bg.screen,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportActionButton: { marginTop: 13 },
  actionIcon: { position: 'absolute', left: 32 },
  disabledButton: { opacity: 0.45 },
});
