// 히스토리 화면의 상수와 순수 함수. 컴포넌트와 훅은 두지 않는다.
import type {HistoryReel} from '../../entities/content/types';
import {normalizeReelTitle} from '../../entities/content/title';

export const thumbnail =
  'https://www.figma.com/api/mcp/asset/88501ab5-fdd5-49c7-bda1-e486a502a36c.png';

export function getHistoryTitle(reel: HistoryReel) {
  return normalizeReelTitle(reel.instagram_description, reel.instagram_title);
}

export function hasResolvedHistoryTitle(reel: HistoryReel) {
  return getHistoryTitle(reel) !== '저장한 콘텐츠';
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
