import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  PanResponder,
  Platform,
  ScrollView,
  type PanResponderCallbacks,
} from 'react-native';
import { usePostHog } from 'posthog-react-native';

import { useScreenAnalytics } from '../../../analytics/uiEvents';
import {
  captureSavedPlaceOpened,
  type SavedPlaceViewContext,
} from '../../../analytics/savedPlaceEvents';
import { getPlaceReels } from '../../../entities/info/api';
import type {
  PlaceReel,
  PlaceReelsApiError,
} from '../../../entities/info/types';
import type { Place } from '../../../entities/place/types';
import { useIsGuest } from '../../../lib/auth/session';
import { usePlaceFolders } from '../../../lib/usePlaceFolders';
import { CopyToastProvider } from '../../place-detail/components/CopyToast';
import { PlaceDetailContent } from '../../place-detail/components/PlaceDetailContent';
import type { PlaceTab } from '../../place-detail/components/PlaceTabs';
import { usePlaceBookmark } from '../../place-detail/usePlaceBookmark';
import { usePlaceDetailData } from '../../place-detail/usePlaceDetailData';
import type { SheetSnapIndex } from '../mapPages';
import { FolderSelectSection } from './FolderSelectSection';

// 본문을 맨 위에서 이만큼 당기거나 이 속도(pt/ms)로 놓으면 시트를 한 단계 내립니다.
const DETAIL_PULL_DOWN_DISTANCE = 48;
const DETAIL_PULL_DOWN_VELOCITY = 0.5;
const DETAIL_PAGE_BOTTOM_PADDING = 68;
const DETAIL_ACTION_BOTTOM_PADDING = 24;

// 장소 상세가 시트에서 받아 쓰는 것입니다. 목록과 달리 상세는 본문을 당겨 시트를 내리고,
// 끝까지 올린 페이지 모드에서 스크롤을 잠가야 해서 시트를 움직이는 도구가 필요합니다.
export type PlaceDetailSheetControls = {
  snapIndex: SheetSnapIndex;
  /** 끝까지 올려 시트가 화면 꼭대기에 붙은 상태입니다. 끄는 동안에도 바뀝니다. */
  isPageMode: boolean;
  /** 시트를 끄는 제스처입니다. 본문을 당겨 시트를 내릴 때 그대로 씁니다. */
  dragCallbacks: PanResponderCallbacks;
  /** 지금 끄는 제스처가 페이지 모드에서 시작했는지입니다. */
  startedInPageMode: () => boolean;
  /** 페이지 모드에서 끄는 동안 시트를 끈 거리(dy)만큼 따라 내립니다. */
  followDrag: (dy: number) => void;
  /** iOS: 본문이 맨 위에서 튕긴 거리만큼 시트를 따라 내립니다. */
  followTopPull: (snapIndex: SheetSnapIndex, distance: number) => void;
  /** 정한 높이 단계로 옮기고 MapScreen에 알립니다. */
  snapToIndex: (snapIndex: SheetSnapIndex) => void;
  /** 버튼을 누르기 시작했음을 알립니다. 접힌 시트에서 버튼을 눌렀을 때 시트가 펼쳐지지 않게 합니다. */
  onInteractivePressIn: () => void;
};

type PlaceDetailSectionProps = {
  place: Place;
  viewContext: SavedPlaceViewContext | null;
  /** 비회원이 볼 시드 게시물입니다. 있으면 서버에 묻지 않고 이것을 보여 줍니다. */
  guestReelsByPlace?: Record<string, PlaceReel[]>;
  /** 지정하면 게시물을 눌렀을 때 앱 안의 게시물 상세로 이동합니다. */
  onOpenReel?: (reel: PlaceReel) => void;
  onAuthenticationRequired?: () => void;
  /** 북마크가 바뀐 장소 상세를 벗어날 때 호출합니다. */
  onSavedPlacesChanged?: () => void;
  onBack: () => void;
  /** 장소 상세에는 바텀 네비게이션이 없어 하단 안전 영역만큼만 띄웁니다. */
  detailBottomOffset: number;
  sheet: PlaceDetailSheetControls;
};

// 지도 시트의 장소 상세 페이지를 맡습니다. 게시물·장소 정보 불러오기, 북마크, 폴더 고르기,
// 본문을 당겨 시트를 내리는 제스처가 여기 있습니다.
export function PlaceDetailSection({
  place,
  viewContext,
  guestReelsByPlace,
  onOpenReel,
  onAuthenticationRequired,
  onSavedPlacesChanged,
  onBack,
  detailBottomOffset,
  sheet,
}: PlaceDetailSectionProps) {
  const posthog = usePostHog();
  const analytics = useScreenAnalytics('map');
  // 비회원(시드 게시물을 받음)은 장소를 지울 수 없어 지우기 버튼을 두지 않습니다.
  const canOpenDetailMore = guestReelsByPlace === undefined;
  // 비회원에게는 폴더 버튼을 보여주지 않는다. 비회원 여부는 세션에서 직접 읽는다.
  const isGuest = useIsGuest();
  // 상세 헤더의 폴더 아이콘(담겼는지)에 씁니다. 목록은 지도 화면이 이미 받아 두어 다시 요청하지 않습니다.
  const { getPlaceFolderIds } = usePlaceFolders(!isGuest, { refresh: false });
  // 폴더 버튼으로 연 폴더 선택 시트의 장소입니다. 시트를 여는 상세가 갖습니다.
  const [folderSelectPlace, setFolderSelectPlace] = useState<Place | null>(
    null,
  );
  const [reels, setReels] = useState<PlaceReel[]>([]);
  const [reelsError, setReelsError] = useState<PlaceReelsApiError | null>(null);
  const [isReelsLoading, setIsReelsLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<PlaceTab>('게시물');
  const { placeInfo, placeBlogs } = usePlaceDetailData(
    guestReelsByPlace !== undefined ? null : place.id,
    detailTab,
  );
  const bookmark = usePlaceBookmark({
    place,
    reels,
    isReelsLoading,
    analyticsSource: 'map',
    onAuthenticationRequired,
    onLeaveAfterChange: onSavedPlacesChanged,
  });
  const capturedPlaceViewIdRef = useRef<string | null>(null);
  const previousPlaceId = useRef(place.id);
  const detailScrollOffset = useRef(0);
  const detailScrollRef = useRef<ScrollView>(null);
  // Android에서 끝까지 올린 상세의 본문이 맨 위에 있으면 ScrollView 스크롤을 잠급니다.
  // 잠그지 않으면 빠르게 쓸어내릴 때 ScrollView가 JS보다 먼저 터치를 가로채 시트가 내려가지 않습니다.
  // 잠긴 동안 위로 끄는 스크롤은 detailPullDownResponder가 직접 처리합니다.
  const [isDetailAtTop, setIsDetailAtTop] = useState(true);
  const isDetailTopLocked =
    Platform.OS === 'android' && sheet.isPageMode && isDetailAtTop;
  const isDetailTopLockedRef = useRef(false);
  isDetailTopLockedRef.current = isDetailTopLocked;
  const isScrollingLockedDetail = useRef(false);

  useEffect(() => {
    if (
      !viewContext ||
      !place.savedAt ||
      capturedPlaceViewIdRef.current === viewContext.placeViewId
    ) {
      return;
    }

    capturedPlaceViewIdRef.current = viewContext.placeViewId;
    captureSavedPlaceOpened(posthog, {
      ...viewContext,
      savedAt: place.savedAt,
    });
  }, [posthog, place, viewContext]);

  const loadReels = useCallback(async () => {
    if (guestReelsByPlace !== undefined) {
      setReels(guestReelsByPlace[place.id] ?? []);
      setReelsError(null);
      setIsReelsLoading(false);
      return;
    }

    setIsReelsLoading(true);
    setReelsError(null);
    try {
      setReels(await getPlaceReels(place.id));
    } catch (error) {
      setReelsError(error as PlaceReelsApiError);
    } finally {
      setIsReelsLoading(false);
    }
  }, [guestReelsByPlace, place]);

  useEffect(() => {
    loadReels();
  }, [loadReels]);

  // 상세 위에서 핀을 눌러 다른 장소로 바뀌면 탭과 스크롤을 처음으로 돌립니다.
  useEffect(() => {
    if (previousPlaceId.current === place.id) {
      return;
    }

    previousPlaceId.current = place.id;
    setDetailTab('게시물');
    detailScrollOffset.current = 0;
    setIsDetailAtTop(true);
  }, [place.id]);

  const { dragCallbacks, startedInPageMode, followDrag, snapToIndex } = sheet;
  // 펼친 상세는 본문이 스크롤되므로, 본문이 맨 위일 때 아래로 당기면 시트를 끌어내립니다.
  // Android는 맨 위에서 더 당겨도 본문이 스크롤되지 않으므로 이 드래그가 그대로 시트를 움직입니다.
  // 이 응답자는 Android에만, 그것도 본문 ScrollView 안쪽에 붙습니다. 바깥에 붙이면 응답자를
  // 잡은 직후 ScrollView가 터치를 가로채 드래그가 끊깁니다. iOS는 아래 onTopPull 경로를 씁니다.
  // 끝까지 올린 페이지 모드에서는 iOS처럼 끄는 동안 시트만 따라 내리고, 손을 놓을 때 한 단계
  // 내릴지 정합니다.
  const detailPullDownResponder = useMemo(() => {
    const shouldPullDown: PanResponderCallbacks['onMoveShouldSetPanResponder'] =
      (_, gesture) => {
        const isVertical = Math.abs(gesture.dy) > Math.abs(gesture.dx);
        if (isDetailTopLockedRef.current) {
          // 스크롤이 잠긴 동안에는 위로 끄는 것도 받아 본문을 직접 스크롤합니다.
          if (Math.abs(gesture.dy) <= 4 || !isVertical) return false;
          isScrollingLockedDetail.current = gesture.dy < 0;
          return true;
        }
        isScrollingLockedDetail.current = false;
        return detailScrollOffset.current <= 0 && gesture.dy > 4 && isVertical;
      };
    return PanResponder.create({
      ...dragCallbacks,
      onMoveShouldSetPanResponder: shouldPullDown,
      onMoveShouldSetPanResponderCapture: shouldPullDown,
      onPanResponderGrant: (event, gesture) => {
        if (isScrollingLockedDetail.current) return;
        dragCallbacks.onPanResponderGrant?.(event, gesture);
      },
      onPanResponderTerminate: (event, gesture) => {
        if (isScrollingLockedDetail.current) return;
        dragCallbacks.onPanResponderTerminate?.(event, gesture);
      },
      onPanResponderMove: (event, gesture) => {
        if (isScrollingLockedDetail.current) {
          detailScrollRef.current?.scrollTo({
            y: Math.max(0, -gesture.dy),
            animated: false,
          });
          return;
        }
        if (!startedInPageMode()) {
          dragCallbacks.onPanResponderMove?.(event, gesture);
          return;
        }
        followDrag(gesture.dy);
      },
      onPanResponderRelease: (event, gesture) => {
        if (isScrollingLockedDetail.current) {
          // 손을 놓을 때 위로 튕긴 속도만큼 조금 더 스크롤해 관성을 흉내 냅니다.
          detailScrollRef.current?.scrollTo({
            y: Math.max(0, -gesture.dy + Math.max(0, -gesture.vy) * 250),
            animated: true,
          });
          return;
        }
        if (!startedInPageMode()) {
          dragCallbacks.onPanResponderRelease?.(event, gesture);
          return;
        }
        analytics.gesture('sheet_drag', { direction: 'down', from_snap: 0 });
        const shouldLower =
          gesture.dy >= DETAIL_PULL_DOWN_DISTANCE ||
          gesture.vy >= DETAIL_PULL_DOWN_VELOCITY;
        snapToIndex(shouldLower ? 1 : 0);
      },
    });
  }, [analytics, dragCallbacks, followDrag, snapToIndex, startedInPageMode]);
  const releaseDetailTopPull = (
    snapIndex: SheetSnapIndex,
    distance: number,
    velocityY: number,
  ) => {
    if (distance <= 0) return;
    analytics.gesture('sheet_drag', {
      direction: 'down',
      from_snap: snapIndex,
    });
    const shouldLower =
      distance >= DETAIL_PULL_DOWN_DISTANCE ||
      velocityY <= -DETAIL_PULL_DOWN_VELOCITY;
    snapToIndex(shouldLower ? ((snapIndex + 1) as SheetSnapIndex) : snapIndex);
  };

  const { snapIndex } = sheet;
  return (
    <>
      <CopyToastProvider
        bottomOffset={detailBottomOffset + 16}
        notice={bookmark.notice}
      >
        <PlaceDetailContent
          // Keep the detail content mounted across snap changes so its
          // scroll position and header do not jump during expansion.
          key={place.id}
          analyticsScreenName="map"
          activeTab={detailTab}
          onTabChange={setDetailTab}
          placeInfo={placeInfo}
          placeBlogs={placeBlogs}
          onScrollOffsetChange={offset => {
            detailScrollOffset.current = offset;
            setIsDetailAtTop(offset <= 0);
          }}
          // iOS는 본문이 튕기며 네이티브 스크롤이 JS 드래그를 취소하므로, 튕긴 거리만큼 시트를 따라 내립니다.
          onTopPull={
            Platform.OS === 'ios' && snapIndex !== 2
              ? distance => sheet.followTopPull(snapIndex, distance)
              : undefined
          }
          onTopPullRelease={
            Platform.OS === 'ios' && snapIndex !== 2
              ? (distance, velocityY) =>
                  releaseDetailTopPull(snapIndex, distance, velocityY)
              : undefined
          }
          contentPanHandlers={
            Platform.OS === 'android' && snapIndex !== 2
              ? detailPullDownResponder.panHandlers
              : undefined
          }
          onBack={onBack}
          place={place}
          viewContext={viewContext ?? undefined}
          reels={reels}
          reelsError={reelsError}
          isReelsLoading={isReelsLoading}
          onRetryReels={loadReels}
          onOpenReel={onOpenReel}
          hideBack
          showTitle={false}
          showMetadata={snapIndex !== 2}
          actionsUnderTitle={snapIndex === 2}
          titleInHeader
          onInteractivePressIn={sheet.onInteractivePressIn}
          onPressFolder={
            isGuest ? undefined : () => setFolderSelectPlace(place)
          }
          onPressDelete={
            canOpenDetailMore
              ? () => {
                  bookmark.toggle().catch(() => undefined);
                }
              : undefined
          }
          isBookmarked={bookmark.isBookmarked}
          isInFolder={getPlaceFolderIds(place).length > 0}
          isDeleting={bookmark.isPending}
          headerTopInset={0}
          compactHeader
          scrollEnabled={
            snapIndex !== 2 && !(snapIndex === 0 && isDetailTopLocked)
          }
          scrollViewRef={detailScrollRef}
          contentBottomPadding={
            // 상세 시트는 화면 끝까지 내려오므로 하단 안전 영역만큼 띄웁니다.
            snapIndex === 0
              ? Math.max(DETAIL_PAGE_BOTTOM_PADDING, detailBottomOffset + 12)
              : detailBottomOffset + DETAIL_ACTION_BOTTOM_PADDING
          }
        />
      </CopyToastProvider>
      {isGuest ? null : (
        <FolderSelectSection
          visible={folderSelectPlace !== null}
          place={folderSelectPlace}
          screenName="map"
          onClose={() => setFolderSelectPlace(null)}
        />
      )}
    </>
  );
}
