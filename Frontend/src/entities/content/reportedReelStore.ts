import {useSyncExternalStore} from 'react';

import {isMemberChanged, onSessionChange} from '../../lib/auth/session';
import type {HistoryReel} from './types';

/**
 * 앱을 켠 뒤 릴스 상세에서 제보한 게시물. 보관함, 히스토리, 장소 상세가 이미 받아 둔 게시물에는
 * 방금 한 제보가 들어 있지 않아서, 어디서 다시 열어도 "제보 완료"로 보이게 여기에 남긴다.
 */
const reportedReelIds = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 서버가 제보했다고 준 게시물이거나, 앱을 켠 뒤 제보한 게시물인지 알려 준다. */
export function useIsReelReported(reel: HistoryReel): boolean {
  const isReportedHere = useSyncExternalStore(subscribe, () => reportedReelIds.has(reel.id));
  return isReportedHere || reel.reported === true;
}

export function markReelReported(reelId: string) {
  reportedReelIds.add(reelId);
  notify();
}

/** 로그아웃, 탈퇴, 계정 변경 때 이전 계정의 제보를 버린다. */
export function clearReportedReels() {
  reportedReelIds.clear();
  notify();
}

/** 비회원이 되거나 회원이 바뀌면 비운다. 앱 시작 때 한 번 등록한다. */
export function subscribeReportedReelsToSession() {
  return onSessionChange((next, previous) => {
    if (next.status === 'guest' || isMemberChanged(next, previous)) {
      clearReportedReels();
    }
  });
}
