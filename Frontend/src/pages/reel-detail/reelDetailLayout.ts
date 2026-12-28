import {colors} from '@design-system/tokens';
import {normalizeReelCaption} from '../../entities/content/title';
import type {HistoryReel} from '../../entities/content/types';

// 릴스 상세의 여러 컴포넌트가 함께 쓰는 배치 상수와 순수 함수입니다.

const COLLAPSED_RATIO = 600 / 844;
const EXPANDED_RATIO = 250 / 844;
export const SHEET_RADIUS = 28;
export const COLLAPSED_CAPTION_LINES = 2;
export const CAPTION_SCRIM_COLOR = colors.overlay.dim;
// 말줄임이 차지하는 폭보다 조금 넉넉하게 잡아 다음 줄로 밀리지 않게 합니다.
export const CAPTION_ELLIPSIS_WIDTH = 24;
export const CAPTION_SIDE_PADDING = 20;
export const FOLD_BAR_HEIGHT = 44;

/** 접힌 시트와 펼친 시트의 윗선 y 위치입니다. */
export function getSheetTops(windowHeight: number) {
  return {
    collapsedTop: Math.round(windowHeight * COLLAPSED_RATIO),
    expandedTop: Math.round(windowHeight * EXPANDED_RATIO),
  };
}

/** 접힌 캡션과 펼친 캡션이 함께 그리는 작성자와 캡션 글입니다. */
export function getCaptionTexts(reel: HistoryReel) {
  const username = reel.instagram_author_username;
  return {
    author: username ? `@${username}` : null,
    // 스크린 리더가 '@'를 '골뱅이'로 읽지 않도록 이름만 따로 읽어 줍니다.
    authorAccessibilityLabel: username ? `작성자 ${username}` : null,
    caption: normalizeReelCaption(reel.instagram_description),
  };
}

// 이전 버튼이 있는 위쪽 띠(상태 표시줄 + 상단 버튼). 스와이프 뒤로가기 구역에서 뺍니다.
const TOP_BAR_CLEARANCE = 100;

/**
 * 앱의 스와이프 뒤로가기는 화면 왼쪽 40px를 터치 시작부터 가로챕니다. 이전 버튼과 왼쪽 정렬된
 * 접힌 캡션·접기 버튼이 그 안에 걸려 눌리지 않을 수 있으므로, 그 위치만 구역에서 빼 줍니다.
 */
export function getReelBackGestureRegion(windowHeight: number) {
  const {collapsedTop} = getSheetTops(windowHeight);
  return {
    top: TOP_BAR_CLEARANCE,
    bottom: windowHeight - (collapsedTop - FOLD_BAR_HEIGHT - 16),
  };
}

// 릴스(9:16)가 좌우 여백 없이 가로에 꽉 차는 높이입니다. 아래 일부는 시트 뒤로 들어갑니다.
const REEL_HEIGHT_RATIO = 16 / 9;
// 이보다 세로로 긴 사진만 릴스로 보고 가로에 꽉 채웁니다.
const TALL_POST_MIN_RATIO = 1.6;
// 짧은 사진 위아래로 남는 공간 중 위쪽이 차지하는 비율. 가운데(0.5)보다 살짝 아래에 둡니다.
const POST_IMAGE_TOP_RATIO = 0.6;

/**
 * 게시물 사진의 위치와 높이를 정합니다. 릴스는 가로에 꽉 채우고, 그보다 짧은 사진은 시트 위
 * 남은 공간의 가운데보다 살짝 아래에 둡니다.
 */
export function getPostImageFrame({
  ratio,
  collapsedTop,
  windowWidth,
}: {
  /** 사진의 세로 길이를 가로 길이로 나눈 값. 아직 불러오기 전이면 null입니다. */
  ratio: number | null;
  /** 접힌 시트의 윗선 y 위치 */
  collapsedTop: number;
  windowWidth: number;
}) {
  if (ratio !== null && ratio >= TALL_POST_MIN_RATIO) {
    return {top: 0, height: Math.max(collapsedTop, windowWidth * REEL_HEIGHT_RATIO)};
  }
  const height =
    ratio === null ? collapsedTop : Math.min(collapsedTop, windowWidth * ratio);
  return {top: Math.round((collapsedTop - height) * POST_IMAGE_TOP_RATIO), height};
}

// 시트 윗부분(손잡이 + 제목 줄) 높이. 펼친 상태에서 이 안에서 시작한 아래로 끌기는 시트를 접습니다.
const SHEET_DRAG_AREA_HEIGHT = 64;

type SheetDragInput = {
  dx: number;
  dy: number;
  /** 끌기를 시작한 화면 y 위치 */
  startY: number;
  /** 지금 시트 윗선의 y 위치 */
  sheetTop: number;
  isExpanded: boolean;
  isCaptionOpen: boolean;
};

// 손가락이 조금 흔들린 것과 옆으로 끈 것은 세로 끌기로 보지 않습니다.
function isVerticalDrag(dx: number, dy: number) {
  return Math.abs(dy) >= 6 && Math.abs(dy) >= Math.abs(dx) * 1.5;
}

/**
 * 세로 끌기를 시트 제스처로 받을지 정합니다.
 * - 접힌 상태: 위로 끌기를 화면 어디서든 받습니다. 캡션이 펼쳐져 있으면 캡션 스크롤과 겹치지 않게
 *   시트에서 시작한 끌기만 받습니다.
 * - 펼친 상태: 장소 목록 스크롤과 겹치지 않게, 시트 윗부분이나 이미지 영역에서 시작한
 *   아래로 끌기만 받습니다.
 */
export function shouldCaptureSheetDrag({
  dx,
  dy,
  startY,
  sheetTop,
  isExpanded,
  isCaptionOpen,
}: SheetDragInput) {
  if (!isVerticalDrag(dx, dy)) {
    return false;
  }
  if (isExpanded) {
    return dy > 0 && startY < sheetTop + SHEET_DRAG_AREA_HEIGHT;
  }
  if (dy >= 0) {
    return false;
  }
  return !isCaptionOpen || startY >= sheetTop;
}

/**
 * 잘리는 캡션을 말줄임이 들어갈 만큼만 남깁니다. 접힌 줄 수 안에 다 들어가면 null입니다.
 */
export function getCollapsedCaptionPreview(
  lines: {text: string; width: number}[],
  maxWidth: number,
) {
  if (lines.length <= COLLAPSED_CAPTION_LINES) {
    return null;
  }

  const visibleLines = lines.slice(0, COLLAPSED_CAPTION_LINES);
  const lastLine = visibleLines[visibleLines.length - 1];
  // 이모지가 반쪽으로 잘리지 않도록 글자 단위로 나눕니다.
  const lastCharacters = Array.from(lastLine.text.trimEnd());
  const overflow = lastLine.width + CAPTION_ELLIPSIS_WIDTH - maxWidth;
  const removeCount =
    overflow > 0 && lastLine.width > 0
      ? Math.ceil((lastCharacters.length * overflow) / lastLine.width)
      : 0;

  // 끝이 빈 줄이어도 말줄임이 마지막 글자에 바로 이어지도록 끝의 공백과 줄바꿈을 지웁니다.
  return [
    ...visibleLines.slice(0, -1).map(line => line.text),
    lastCharacters
      .slice(0, Math.max(0, lastCharacters.length - removeCount))
      .join(''),
  ]
    .join('')
    .trimEnd();
}

// 펼친 캡션을 아래로 끌어 닫을 최소 거리/속도.
export const CAPTION_DISMISS_DISTANCE = 80;
export const CAPTION_DISMISS_VELOCITY = 0.3;
const CAPTION_DISMISS_PULL = 60;

/** 세로 끌기를 펼친 캡션을 닫는 제스처로 받을지 정합니다. 캡션이 맨 위일 때 아래로 끄는 것만 받습니다. */
export function shouldCaptureCaptionDismissDrag({
  dx,
  dy,
  scrollY,
}: {
  dx: number;
  dy: number;
  /** 펼친 캡션의 스크롤 위치. 0 이하면 맨 위입니다. */
  scrollY: number;
}) {
  return isVerticalDrag(dx, dy) && dy > 0 && scrollY <= 0;
}

/**
 * 펼친 캡션 스크롤을 놓았을 때 아래로 당겨 닫을지 정합니다. 캡션 스크롤이 네이티브 터치를 가져가면
 * 끌어 닫는 제스처(PanResponder)가 취소되므로, 스크롤이 주는 끌기 종료 이벤트로 판단합니다.
 * - iOS: 맨 위에서 당기면 오프셋이 음수가 됩니다(바운스).
 * - Android: 오프셋이 0에 머물고, 아래로 끈 손가락 속도가 양수로 옵니다.
 */
export function shouldDismissCaptionOnDragEnd({
  offsetY,
  velocityY,
  platform,
}: {
  offsetY: number;
  velocityY: number;
  platform: string;
}) {
  if (platform === 'ios') {
    return offsetY <= -CAPTION_DISMISS_PULL;
  }
  return offsetY <= 0 && velocityY >= CAPTION_DISMISS_VELOCITY;
}
