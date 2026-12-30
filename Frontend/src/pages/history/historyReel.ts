// 히스토리 화면의 상수와 순수 함수. 컴포넌트와 훅은 두지 않는다.
import type {HistoryVisibleState} from '../../analytics/placeExtractionEvents';
import type {HistoryReel} from '../../entities/content/types';
import {normalizeReelTitle} from '../../entities/content/title';
import type {SharedSaveState} from '../../lib/reel-save-state';

export const thumbnail =
  'https://www.figma.com/api/mcp/asset/88501ab5-fdd5-49c7-bda1-e486a502a36c.png';

// 앱이 직접 만든 임시 항목(보낸 직후의 manual-와 share- 항목)이 히스토리 응답에 끝내 안 잡히면
// 스켈레톤이 영원히 남지 않도록 이 시간이 지나면 숨깁니다.
const PENDING_SHARE_MAX_AGE_MS = 60_000;

export function getHistoryTitle(reel: HistoryReel) {
  return normalizeReelTitle(reel.instagram_description, reel.instagram_title);
}

export function hasResolvedHistoryTitle(reel: HistoryReel) {
  return getHistoryTitle(reel) !== '저장한 콘텐츠';
}

/**
 * 실패 상세의 사진 크기와 여백에 곱하는 비율. 화면이 낮으면 0.5까지 줄이고, 높이를 재기 전에는 줄이지 않는다.
 * `bottomPadding`은 하단 네비게이션에 가리지 않게 띄운 아래 여백이다.
 */
export function getFailureDetailScale(containerHeight: number, bottomPadding: number) {
  if (containerHeight === 0) return 1;
  // 84는 HistoryHeader의 높이.
  const availableBodyHeight = Math.max(0, containerHeight - 84 - bottomPadding);
  return Math.max(0.5, Math.min(1, (availableBodyHeight - 187) / 337));
}

/** 처리 중이면서 썸네일이나 제목을 아직 받지 못한 공유인지. 카드를 스켈레톤으로 그린다. */
export function isHistoryMetadataPending(reel: HistoryReel) {
  const processing = reel.processing_status === 'PENDING' || reel.processing_status === 'PROCESSING';
  return processing && (!reel.instagram_thumbnail_url || !hasResolvedHistoryTitle(reel));
}

/** 카드 노출 분석에 남길 처리 상태. */
export function getHistoryVisibleState(reel: HistoryReel): HistoryVisibleState {
  if (isHistoryMetadataPending(reel)) return 'loading';
  if (reel.processing_status === 'COMPLETED') return 'success';
  if (reel.processing_status === 'FAILED') return 'failed';
  return 'processing';
}

/** 폴링으로 받은 첫 페이지를 앞에 놓고, 더 보기로 받은 이전 공유는 뒤에 남긴다. */
export function mergeFirstPage(current: HistoryReel[], firstPage: HistoryReel[]) {
  const refreshedIds = new Set(firstPage.map(item => item.id));
  return [...firstPage, ...current.filter(item => !refreshedIds.has(item.id))];
}

/** 더 보기로 받은 페이지를 뒤에 붙인다. 폴링으로 첫 페이지 경계가 밀리면 이미 가진 항목이 다시 올 수 있어 뺀다. */
export function appendNextPage(current: HistoryReel[], nextPage: HistoryReel[]) {
  const currentIds = new Set(current.map(item => item.id));
  return [...current, ...nextPage.filter(item => !currentIds.has(item.id))];
}

/** 재시도로 접수된 공유를 맨 앞에 놓는다. 같은 공유가 이미 있으면 그 자리에서 바꾼다. */
export function putAcceptedReel(current: HistoryReel[], accepted: HistoryReel) {
  return current.some(item => item.id === accepted.id)
    ? current.map(item => (item.id === accepted.id ? accepted : item))
    : [accepted, ...current];
}

/**
 * 방금 보낸 저장 요청을 히스토리 맨 앞에 보여 줄 공유로 바꾼다. 보여 줄 것이 없으면 null.
 * 처리 중인 요청과, 앱에서 링크를 넣어 저장한 뒤 끝난 요청만 보여 준다.
 */
export function toPendingShare(state: SharedSaveState | null, now: number): HistoryReel | null {
  if (!state) return null;
  const isTemporaryId =
    state.reel.id.startsWith('manual-') || state.reel.id.startsWith('share-');
  const createdAt = Date.parse(state.reel.created_at);
  const isStale =
    isTemporaryId &&
    Number.isFinite(createdAt) &&
    now - createdAt > PENDING_SHARE_MAX_AGE_MS;
  const processing = state.status === 'PENDING' || state.status === 'PROCESSING';
  const finishedUrlInput =
    state.source === 'url_input' &&
    !isTemporaryId &&
    (state.status === 'COMPLETED' || state.status === 'FAILED');
  if (isStale || (!processing && !finishedUrlInput)) return null;
  return {
    id: state.reel.id,
    instagram_url: state.url,
    instagram_title: null,
    instagram_description: null,
    instagram_author_username: null,
    instagram_thumbnail_url: state.reel.instagram_thumbnail_url,
    processing_status: state.status,
    failure_reason: null,
    save_mode: null,
    created_at: state.reel.created_at,
  };
}

/** 화면에 그릴 공유. 서버가 재시도를 받지 않은 공유는 처리 중으로 바꾸고, 방금 보낸 공유는 맨 앞에 끼운다. */
export function getDisplayReels(
  reels: HistoryReel[],
  silentRetryIds: ReadonlySet<string>,
  pendingShare: HistoryReel | null,
): HistoryReel[] {
  // 재시도를 받지 않은 항목은 정해진 시간 동안 처리 중 카드로 그린다(눌러도 상세로 가지 않는다).
  const displayedReels = silentRetryIds.size === 0
    ? reels
    : reels.map(item => (silentRetryIds.has(item.id)
      ? {...item, processing_status: 'PROCESSING' as const, failure_reason: null}
      : item));
  // 히스토리 응답에 같은 공유가 오면 임시 항목은 빠지고 서버 쪽 항목으로 대체됩니다.
  return pendingShare && !displayedReels.some(reel => reel.id === pendingShare.id)
    ? [pendingShare, ...displayedReels]
    : displayedReels;
}

function formatHistoryDate(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return createdAt;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

/** 공유를 저장한 날짜(YYYY.MM.DD)별로 묶는다. 날짜와 공유는 받은 순서를 지킨다. */
export function groupReelsByDate(reels: HistoryReel[]) {
  return reels.reduce<Record<string, HistoryReel[]>>((groups, reel) => {
    const date = formatHistoryDate(reel.created_at);
    groups[date] = groups[date] ? [...groups[date], reel] : [reel];
    return groups;
  }, {});
}
