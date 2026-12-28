import {
  CATEGORY_CHIPS_HEIGHT,
  CATEGORY_CHIPS_TOP_GAP,
} from '../../components/CategoryFilterChips';
import {
  SEARCH_BAR_HEIGHT,
  SEARCH_BAR_TOP_GAP,
} from '../../components/SearchBar';
import type { SheetSnapIndex } from './mapPages';

/** 시트 손잡이 영역 높이입니다. 접힌 시트에서는 이 높이만큼 손잡이가 보입니다. */
export const COLLAPSED_HANDLE_HEIGHT = 44;
/** 시트 카드 윗모서리 둥글기입니다. 시트 안에서 넘어가는 페이지도 같은 값으로 둥글게 합니다. */
export const SHEET_CORNER_RADIUS = 28;
export const COLLAPSED_SHEET_HEIGHT = 84;
const COLLAPSED_CONTENT_VISIBLE_HEIGHT = 91;
// 목록 시트를 끝까지 내렸을 때 지도 위로 보이는 높이입니다.
export const COLLAPSED_LIST_SHEET_VISIBLE_HEIGHT =
  COLLAPSED_HANDLE_HEIGHT + COLLAPSED_CONTENT_VISIBLE_HEIGHT;
const MIDDLE_VISIBLE_RATIO = 0.58;
export const LIST_TOP_GAP = 12;

export type MapSheetLayout = {
  /** 시트 높이입니다. 시트는 목록·상세 모두 화면 바닥까지 놓입니다. */
  height: number;
  /** 높이 단계(끝까지 올림 · 중간 · 접힘)마다 시트 위쪽이 화면 위에서 떨어진 거리입니다. */
  snapOffsets: readonly [number, number, number];
  /** 높이 단계마다 지도를 가리는 시트 높이입니다. 목록이면 하단 탭에 덮인 부분은 빼고 셉니다. */
  visibleHeights: readonly [number, number, number];
};

// 시트의 높이와 세 높이 단계를 셉니다. 시트는 하나이고 화면 바닥까지 놓입니다.
// 끝까지 올림과 중간은 목록·상세가 같은 자리이고, 접힘만 다릅니다.
// 목록일 때는 하단 탭이 시트 아랫부분을 덮어 탭 위로 접힌 높이만큼 보이고,
// 상세일 때는 하단 탭이 숨어 화면 바닥(하단 안전 영역 포함) 위로 보입니다.
// 그래서 접힌 상세를 닫으면 시트가 탭 높이만큼 올라갑니다.
export function getMapSheetLayout({
  pageHeight,
  topInset,
  bottomTabOffset,
  detailBottomOffset,
  isDetail,
}: {
  pageHeight: number;
  topInset: number;
  /** 하단 탭(안전 영역 포함) 높이입니다. */
  bottomTabOffset: number;
  /** 장소 상세에서 띄울 하단 안전 영역입니다. */
  detailBottomOffset: number;
  isDetail: boolean;
}): MapSheetLayout {
  // 목록과 장소 상세 모두 카테고리 칩 아래까지만 올라갑니다.
  const topLimit =
    topInset +
    SEARCH_BAR_TOP_GAP +
    SEARCH_BAR_HEIGHT +
    CATEGORY_CHIPS_TOP_GAP +
    CATEGORY_CHIPS_HEIGHT +
    LIST_TOP_GAP;
  const coveredBottom = isDetail ? 0 : bottomTabOffset;
  const collapsedVisibleHeight =
    COLLAPSED_LIST_SHEET_VISIBLE_HEIGHT + (isDetail ? detailBottomOffset : 0);
  const collapsedOffset = Math.max(
    0,
    pageHeight - coveredBottom - collapsedVisibleHeight,
  );
  const middleOffset = Math.min(
    collapsedOffset,
    pageHeight * (1 - MIDDLE_VISIBLE_RATIO),
  );
  const topOffset = Math.min(middleOffset, topLimit);
  const snapOffsets = [topOffset, middleOffset, collapsedOffset] as const;
  const visibleHeight = (snapIndex: SheetSnapIndex) =>
    pageHeight - coveredBottom - snapOffsets[snapIndex];
  return {
    height: pageHeight,
    snapOffsets,
    visibleHeights: [visibleHeight(0), visibleHeight(1), visibleHeight(2)],
  };
}
