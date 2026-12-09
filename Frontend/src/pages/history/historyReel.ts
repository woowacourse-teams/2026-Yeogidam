// 히스토리 카드·Screen·실패 상세가 함께 쓰는 값과 함수. 컴포넌트·훅이 아니라 상수와 순수 함수만 둔다.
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
