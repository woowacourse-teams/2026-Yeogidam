import {useCallback, useEffect, useRef, type RefObject} from 'react';
import {usePostHog} from 'posthog-react-native';

import {
  trackHistoryContentViewed,
  type HistoryVisibleState,
} from '../../analytics/placeExtractionEvents';
import type {HistoryReel} from '../../entities/content/types';
import {getHistoryVisibleState} from './historyReel';

/** 카드가 반 이상 이 시간 동안 보여야 본 것으로 센다. */
const IMPRESSION_DELAY_MS = 500;

/** `group`은 카드가 든 날짜 묶음, `y`는 그 묶음 안에서의 위치. */
type CardLayout = {group: string; y: number; height: number};

/** 카드가 화면에 반 이상 들어왔는지. */
function isHalfVisible(
  cardTop: number,
  cardHeight: number,
  viewportTop: number,
  viewportHeight: number,
) {
  const overlap = Math.max(
    0,
    Math.min(cardTop + cardHeight, viewportTop + viewportHeight) - Math.max(cardTop, viewportTop),
  );
  return overlap >= cardHeight / 2;
}

type UseHistoryCardImpressionsOptions = {
  reels: HistoryReel[];
  isActive: boolean;
  /** 실패 상세가 목록 위에 열려 있으면 세지 않는다. */
  detailOpen: boolean;
  /** 지금 스크롤 위치. `useHistoryScrollRestore`가 준다. */
  scrollOffsetRef: RefObject<number>;
  /** 완료된 카드를 처음 본 것으로 셀 때 한 번 부른다. */
  onCompletedCardSeen: (reelId: string) => void;
};

/**
 * 화면에 보인 카드를 공유와 처리 상태마다 한 번씩 분석 이벤트로 남긴다.
 * 부르는 쪽은 화면, 날짜 묶음, 카드의 위치를 알려 주고, 스크롤할 때 `evaluateVisibleCards`를 부른다.
 */
export function useHistoryCardImpressions({
  reels,
  isActive,
  detailOpen,
  scrollOffsetRef,
  onCompletedCardSeen,
}: UseHistoryCardImpressionsOptions) {
  const posthog = usePostHog();
  const viewportHeightRef = useRef(0);
  const groupOffsetsRef = useRef(new Map<string, number>());
  const cardLayoutsRef = useRef(new Map<string, CardLayout>());
  const seenCardsRef = useRef(new Set<string>());
  const visibleTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const cardStatesRef = useRef(new Map<string, HistoryVisibleState>());
  cardStatesRef.current = new Map(reels.map(reel => [reel.id, getHistoryVisibleState(reel)]));

  const onCompletedCardSeenRef = useRef(onCompletedCardSeen);
  onCompletedCardSeenRef.current = onCompletedCardSeen;

  const evaluateVisibleCards = useCallback(() => {
    if (!isActive || detailOpen) return;
    for (const [contentId, layout] of cardLayoutsRef.current) {
      const state = cardStatesRef.current.get(contentId);
      const groupY = groupOffsetsRef.current.get(layout.group);
      if (!state || groupY === undefined || viewportHeightRef.current === 0) continue;
      const key = `${contentId}.${state}`;
      const visible = isHalfVisible(
        groupY + layout.y,
        layout.height,
        scrollOffsetRef.current,
        viewportHeightRef.current,
      );
      if (visible && !seenCardsRef.current.has(key)) {
        if (!visibleTimersRef.current.has(key)) {
          const timer = setTimeout(() => {
            visibleTimersRef.current.delete(key);
            const latest = cardLayoutsRef.current.get(contentId);
            const latestGroupY = latest && groupOffsetsRef.current.get(latest.group);
            if (
              !latest ||
              latestGroupY === undefined ||
              cardStatesRef.current.get(contentId) !== state
            ) {
              return;
            }
            const stillVisible = isHalfVisible(
              latestGroupY + latest.y,
              latest.height,
              scrollOffsetRef.current,
              viewportHeightRef.current,
            );
            if (stillVisible && !seenCardsRef.current.has(key)) {
              seenCardsRef.current.add(key);
              trackHistoryContentViewed(posthog, contentId, state);
              if (state === 'success') onCompletedCardSeenRef.current(contentId);
            }
          }, IMPRESSION_DELAY_MS);
          visibleTimersRef.current.set(key, timer);
        }
      } else {
        const timer = visibleTimersRef.current.get(key);
        if (timer) clearTimeout(timer);
        visibleTimersRef.current.delete(key);
      }
    }
  }, [detailOpen, isActive, posthog, scrollOffsetRef]);

  useEffect(() => {
    evaluateVisibleCards();
  }, [evaluateVisibleCards, reels]);

  useEffect(() => () => {
    visibleTimersRef.current.forEach(clearTimeout);
    visibleTimersRef.current.clear();
  }, []);

  useEffect(() => {
    if (!isActive || detailOpen) {
      visibleTimersRef.current.forEach(clearTimeout);
      visibleTimersRef.current.clear();
    }
  }, [detailOpen, isActive]);

  return {
    evaluateVisibleCards,
    setViewportHeight: (height: number) => {
      viewportHeightRef.current = height;
      evaluateVisibleCards();
    },
    setGroupOffset: (group: string, y: number) => {
      groupOffsetsRef.current.set(group, y);
      evaluateVisibleCards();
    },
    setCardLayout: (contentId: string, layout: CardLayout) => {
      cardLayoutsRef.current.set(contentId, layout);
      evaluateVisibleCards();
    },
  };
}
