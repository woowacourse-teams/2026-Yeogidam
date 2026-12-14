import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type Text as RNText,
  useWindowDimensions,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {useScreenAnalytics} from '../../analytics/uiEvents';
import {showAlert} from '../../lib/app-alert';
import {announce, focusAccessibility} from '../../lib/accessibility';
import {normalizeReelCaption} from '../../entities/content/title';
import type {Place} from '../../entities/place/types';
import type {HistoryReel} from '../../entities/content/types';
import {CopyToastProvider} from '../place-detail/components/CopyToast';
import type {BookmarkNotice} from '../place-detail/usePlaceBookmark';
import {ReelMediaSection} from './components/ReelMediaSection';
import {ReelPlacesSection} from './components/ReelPlacesSection';
import {ReelTopBar} from './components/ReelTopBar';
import {
  CAPTION_DISMISS_DISTANCE,
  CAPTION_DISMISS_VELOCITY,
  CAPTION_SCRIM_COLOR,
  CAPTION_SIDE_PADDING,
  COLLAPSED_CAPTION_LINES,
  COLLAPSED_RATIO,
  EXPANDED_RATIO,
  FOLD_BAR_HEIGHT,
  SHEET_RADIUS,
  getCollapsedCaptionPreview,
  shouldCaptureSheetDrag,
  shouldDismissCaptionOnDragEnd,
} from './reelDetailLayout';

// App.tsx와 테스트가 이 파일에서 가져가므로 다시 내보냅니다.
export {
  getCollapsedCaptionPreview,
  getReelBackGestureRegion,
  shouldCaptureSheetDrag,
  shouldDismissCaptionOnDragEnd,
} from './reelDetailLayout';

type ReelDetailScreenProps = {
  reel: HistoryReel;
  onBack: () => void;
  onReported?: (reelId: string) => void;
  /** 지정하면 '찾은 장소' 항목을 눌렀을 때 해당 장소 상세로 이동합니다. */
  onOpenPlace?: (place: Place) => void;
};

const CAPTION_TRANSITION_DURATION_MS = 200;
// 둘째 줄이 줄바꿈으로 끝나면 기본 말줄임이 붙지 않아 직접 붙입니다.
const CAPTION_ELLIPSIS = '...';
// 캡션을 펼친 뒤 애니메이션이 끝나고 펼친 캡션으로 스크린 리더 포커스를 옮길 때까지의 시간입니다.
const CAPTION_OPEN_FOCUS_DELAY_MS = CAPTION_TRANSITION_DURATION_MS + 50;
// '캡션 접힘' 안내를 다 읽은 뒤 접힌 캡션으로 포커스를 옮깁니다. 포커스를 먼저 옮기면 안내가 끊겨요.
const CAPTION_CLOSE_FOCUS_DELAY_MS = 900;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function formatSharedDate(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}.${month}.${day}`;
}

/** 공유한 게시물 하나의 상세. 원본 이미지 위에 캡션을, 아래 시트에 찾은 장소를 보여 줍니다. */
export function ReelDetailScreen({reel, onBack, onReported, onOpenPlace}: ReelDetailScreenProps) {
  const analytics = useScreenAnalytics('reel_detail');
  const insets = useSafeAreaInsets();
  const {height: windowHeight, width: windowWidth} = useWindowDimensions();
  const collapsedTop = Math.round(windowHeight * COLLAPSED_RATIO);
  const expandedTop = Math.round(windowHeight * EXPANDED_RATIO);

  const [isCaptionOpen, setIsCaptionOpen] = useState(false);
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const [notice, setNotice] = useState<BookmarkNotice | null>(null);

  const caption = normalizeReelCaption(reel.instagram_description);
  const author = reel.instagram_author_username
    ? `@${reel.instagram_author_username}`
    : null;
  // 스크린 리더가 '@'를 '골뱅이'로 읽지 않도록 이름만 따로 읽어 줍니다.
  const authorAccessibilityLabel = reel.instagram_author_username
    ? `작성자 ${reel.instagram_author_username}`
    : null;
  const sharedDate = formatSharedDate(reel.created_at);
  const collapsedCaptionRef = useRef<RNText>(null);
  const fullCaptionRef = useRef<RNText>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(current => ({
      id: (current?.id ?? 0) + 1,
      message,
    }));
  }, []);

  // 시트 위쪽 y 위치(접힘 collapsedTop ↔ 끌어올림 expandedTop). 오버레이 위치도 이 값에서 계산합니다.
  const sheetTop = useRef(new Animated.Value(collapsedTop)).current;
  const layoutRef = useRef({collapsedTop, expandedTop});
  layoutRef.current = {collapsedTop, expandedTop};
  const dragStartTopRef = useRef(collapsedTop);
  // 접히는 동안에도 페이드가 보이도록 애니메이션이 끝날 때까지 펼친 캡션을 유지합니다.
  const [isCaptionRendered, setIsCaptionRendered] = useState(false);
  const captionProgress = useRef(new Animated.Value(0)).current;
  const [captionPreview, setCaptionPreview] = useState<string | null>(null);

  useEffect(() => {
    if (isCaptionOpen) {
      setIsCaptionRendered(true);
    }
    // sheetTop과 함께 접힌 캡션의 투명도를 계산하므로 같은 JS 드라이버를 씁니다.
    Animated.timing(captionProgress, {
      toValue: isCaptionOpen ? 1 : 0,
      duration: CAPTION_TRANSITION_DURATION_MS,
      useNativeDriver: false,
    }).start(({finished}) => {
      if (finished && !isCaptionOpen) {
        setIsCaptionRendered(false);
      }
    });
  }, [captionProgress, isCaptionOpen]);

  const snapSheet = useCallback(
    (expanded: boolean) => {
      const target = expanded ? expandedTop : collapsedTop;
      setIsSheetExpanded(expanded);
      if (expanded) {
        setIsCaptionOpen(false);
      }
      Animated.spring(sheetTop, {
        toValue: target,
        bounciness: 0,
        speed: 18,
        useNativeDriver: false,
      }).start();
    },
    [collapsedTop, expandedTop, sheetTop],
  );
  const snapSheetRef = useRef(snapSheet);
  snapSheetRef.current = snapSheet;
  const isSheetExpandedRef = useRef(isSheetExpanded);
  isSheetExpandedRef.current = isSheetExpanded;

  // 끌기 응답자는 한 번만 만들므로 최신 analytics를 ref로 읽습니다.
  const analyticsRef = useRef(analytics);
  analyticsRef.current = analytics;
  const isCaptionOpenRef = useRef(isCaptionOpen);
  isCaptionOpenRef.current = isCaptionOpen;
  const captionScrollYRef = useRef(0);
  // 이번 끌기가 캡션 닫기 제스처인지(시트 제스처와 구분).
  const isCaptionDismissDragRef = useRef(false);
  const sheetTopRef = useRef(collapsedTop);
  useEffect(() => {
    const id = sheetTop.addListener(({value}) => {
      sheetTopRef.current = value;
    });
    return () => sheetTop.removeListener(id);
  }, [sheetTop]);

  // 화면 전체에서 세로 끌기를 받아 시트를 움직입니다(탭은 자식 버튼이 그대로 받습니다).
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gesture) => {
          const captured = shouldCaptureSheetDrag({
            dx: gesture.dx,
            dy: gesture.dy,
            // y0은 제스처를 넘겨받은 뒤에야 채워져 이 시점엔 항상 0이므로, 현재 위치에서 이동 거리를 빼 시작 위치를 구합니다.
            startY: gesture.moveY - gesture.dy,
            sheetTop: sheetTopRef.current,
            isExpanded: isSheetExpandedRef.current,
            isCaptionOpen: isCaptionOpenRef.current,
            captionScrollY: captionScrollYRef.current,
          });
          isCaptionDismissDragRef.current =
            captured && isCaptionOpenRef.current && !isSheetExpandedRef.current && gesture.dy > 0;
          return captured;
        },
        onPanResponderGrant: () => {
          if (isCaptionDismissDragRef.current) {
            return;
          }
          sheetTop.stopAnimation(value => {
            dragStartTopRef.current = value;
          });
        },
        onPanResponderMove: (_, gesture) => {
          if (isCaptionDismissDragRef.current) {
            return;
          }
          const {collapsedTop: low, expandedTop: high} = layoutRef.current;
          sheetTop.setValue(clamp(dragStartTopRef.current + gesture.dy, high, low));
        },
        onPanResponderRelease: (_, gesture) => {
          if (isCaptionDismissDragRef.current) {
            isCaptionDismissDragRef.current = false;
            if (
              gesture.dy > CAPTION_DISMISS_DISTANCE ||
              gesture.vy > CAPTION_DISMISS_VELOCITY
            ) {
              toggleCaptionRef.current(false);
            }
            return;
          }
          const {collapsedTop: low, expandedTop: high} = layoutRef.current;
          const current = clamp(dragStartTopRef.current + gesture.dy, high, low);
          const shouldExpand =
            gesture.vy < -0.3 ||
            (Math.abs(gesture.vy) <= 0.3 && current < (low + high) / 2);
          analyticsRef.current.gesture('sheet_drag', {
            direction: gesture.dy < 0 ? 'up' : 'down',
            result: shouldExpand ? 'expanded' : 'collapsed',
          });
          snapSheetRef.current(shouldExpand);
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [sheetTop],
  );

  const openOriginal = useCallback(() => {
    if (!reel.instagram_url) return;
    const url = reel.instagram_url;
    analytics.modal('open_original_confirm');
    showAlert('인스타그램에서 원본 게시물을 볼까요?', '인스타그램 앱 또는 웹사이트로 이동해요.', [
      {
        text: '취소',
        style: 'cancel',
        onPress: () => analytics.button('open_original_cancel'),
      },
      {
        text: '열기',
        onPress: () => {
          analytics.button('open_original');
          Linking.openURL(url).catch(() => undefined);
        },
      },
    ]);
  }, [analytics, reel.instagram_url]);

  const toggleCaption = useCallback(
    (open: boolean) => {
      analytics.button(open ? 'caption_open' : 'caption_close');
      captionScrollYRef.current = 0;
      setIsCaptionOpen(open);
      if (open) {
        // 펼친 캡션 본문부터 바로 읽도록 포커스를 옮깁니다.
        focusAccessibility(fullCaptionRef, CAPTION_OPEN_FOCUS_DELAY_MS);
      } else {
        announce('캡션 접힘');
        focusAccessibility(collapsedCaptionRef, CAPTION_CLOSE_FOCUS_DELAY_MS);
      }
    },
    [analytics],
  );
  const toggleCaptionRef = useRef(toggleCaption);
  toggleCaptionRef.current = toggleCaption;

  // 시트를 끌어올릴수록 캡션은 사라집니다.
  const captionOpacity = sheetTop.interpolate({
    inputRange: [expandedTop, collapsedTop],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  // 캡션이 펼쳐진 동안은 접힌 캡션이 어두운 막 뒤로 비쳐 겹쳐 보이지 않게 숨깁니다.
  const infoOpacity = Animated.multiply(
    captionOpacity,
    captionProgress.interpolate({inputRange: [0, 1], outputRange: [1, 0]}),
  );
  const overlayBottom = Animated.subtract(windowHeight, sheetTop);
  const sheetTranslateY = Animated.subtract(sheetTop, expandedTop);
  const sheetHeight = windowHeight - expandedTop;

  return (
    <CopyToastProvider bottomOffset={insets.bottom + 16} notice={notice}>
      <View style={styles.container} {...panResponder.panHandlers}>
        <ReelMediaSection
          collapsedTop={collapsedTop}
          reel={reel}
          windowHeight={windowHeight}
          windowWidth={windowWidth}
        />

        <Animated.View
          // 시트를 펼치거나 캡션을 펼쳐 접힌 캡션이 보이지 않을 때는 스크린 리더에서도 숨깁니다.
          accessibilityElementsHidden={isSheetExpanded || isCaptionOpen}
          importantForAccessibility={
            isSheetExpanded || isCaptionOpen ? 'no-hide-descendants' : 'auto'
          }
          pointerEvents={isSheetExpanded || isCaptionOpen ? 'none' : 'box-none'}
          style={[
            styles.infoWrap,
            {bottom: overlayBottom, opacity: infoOpacity},
          ]}>
          {author ? (
            <Text
              accessibilityLabel={authorAccessibilityLabel ?? undefined}
              variant="caption1"
              color={colors.text.inverse}
              style={styles.author}>
              {author}
            </Text>
          ) : null}
          {caption ? (
            // 접힌 캡션 글을 누르면 전체 캡션이 펼쳐집니다.
            // 스크린 리더에서는 캡션 내용(텍스트)과 '캡션 전체 보기'(버튼)를 따로 읽도록, 바깥 버튼은 하나로 묶지 않습니다.
            <Pressable accessible={false} onPress={() => toggleCaption(true)}>
              {/* 전체 줄바꿈을 재기 위한 숨은 글자입니다. 화면 폭이 같아야 결과가 맞습니다. */}
              <Text
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                onTextLayout={event =>
                  setCaptionPreview(
                    getCollapsedCaptionPreview(
                      event.nativeEvent.lines,
                      windowWidth - CAPTION_SIDE_PADDING * 2,
                    ),
                  )
                }
                variant="body1"
                color={colors.text.inverse}
                style={styles.captionMeasure}>
                {caption}
              </Text>
              <Text
                ref={collapsedCaptionRef}
                accessibilityLabel={`캡션, ${captionPreview ?? caption}`}
                numberOfLines={COLLAPSED_CAPTION_LINES}
                color={colors.text.inverse}>
                {captionPreview !== null
                  ? `${captionPreview}${CAPTION_ELLIPSIS}`
                  : caption}
              </Text>
              {/* 화면에는 보이지 않는 스크린 리더용 버튼입니다. 캡션 영역에 겹쳐 두어, 눌러도 캡션을 누른 것과 같습니다. */}
              <Pressable
                accessibilityLabel="캡션 전체 보기"
                accessibilityRole="button"
                onPress={() => toggleCaption(true)}
                style={StyleSheet.absoluteFill}
              />
            </Pressable>
          ) : null}
        </Animated.View>

        {isCaptionOpen || isCaptionRendered ? (
          <Animated.View
            // 펼친 캡션이 떠 있는 동안 뒤쪽 요소로 포커스가 새지 않게 막습니다. 닫히는 중에는 숨깁니다.
            accessibilityElementsHidden={!isCaptionOpen}
            accessibilityViewIsModal={isCaptionOpen}
            importantForAccessibility={isCaptionOpen ? 'auto' : 'no-hide-descendants'}
            pointerEvents={isCaptionOpen ? 'auto' : 'none'}
            style={[styles.scrim, {opacity: captionProgress}]}>
            <ScrollView
              contentContainerStyle={styles.captionContent}
              onScroll={e => {
                captionScrollYRef.current = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              onScrollEndDrag={e => {
                const {contentOffset, velocity} = e.nativeEvent;
                if (
                  shouldDismissCaptionOnDragEnd({
                    offsetY: contentOffset.y,
                    velocityY: velocity?.y ?? 0,
                    platform: Platform.OS,
                  })
                ) {
                  toggleCaption(false);
                }
              }}
              showsVerticalScrollIndicator={false}
              style={[
                styles.captionScroll,
                {
                  top: insets.top + 64,
                  bottom: windowHeight - collapsedTop + FOLD_BAR_HEIGHT + 16,
                },
              ]}>
              <Text
                accessibilityLabel={[
                  authorAccessibilityLabel,
                  sharedDate ? `${sharedDate} 공유` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                variant="caption1"
                color={colors.text.inverse}
                style={styles.captionMeta}>
                {[author, sharedDate ? `${sharedDate} 공유` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Text ref={fullCaptionRef} color={colors.text.inverse}>
                {caption}
              </Text>
            </ScrollView>
            {/* 스크롤 영역 밖에 고정해 긴 캡션에서도 항상 보이고 바로 눌립니다. */}
            <Pressable
              accessibilityLabel="캡션 접기"
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => toggleCaption(false)}
              style={[
                styles.foldButton,
                {bottom: windowHeight - collapsedTop + 8},
              ]}>
              <Text
                variant="body2Strong"
                color={colors.text.inverse}
                style={styles.moreText}>
                접기
              </Text>
            </Pressable>
          </Animated.View>
        ) : null}

        <ReelTopBar
          onPressBack={() => {
            analytics.button('back');
            onBack();
          }}
          onPressOriginal={reel.instagram_url ? openOriginal : undefined}
          top={insets.top + 4}
        />

        <Animated.View
          style={[
            styles.sheet,
            {
              top: expandedTop,
              height: sheetHeight,
              transform: [{translateY: sheetTranslateY}],
            },
          ]}>
          <ReelPlacesSection
            bottomInset={insets.bottom}
            collapsedTop={collapsedTop}
            isSheetExpanded={isSheetExpanded}
            onNotice={showNotice}
            onOpenPlace={
              onOpenPlace
                ? place => {
                    analytics.button('open_place_detail');
                    onOpenPlace(place);
                  }
                : undefined
            }
            onReported={onReported}
            onToggleSheet={() => {
              analytics.button(isSheetExpanded ? 'sheet_collapse' : 'sheet_expand');
              snapSheet(!isSheetExpanded);
            }}
            reel={reel}
            trackButton={analytics.button}
            trackModal={analytics.modal}
            windowHeight={windowHeight}
          />
        </Animated.View>
      </View>
    </CopyToastProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.screen,
    overflow: 'hidden',
  },
  infoWrap: {
    position: 'absolute',
    left: CAPTION_SIDE_PADDING,
    right: CAPTION_SIDE_PADDING,
    gap: 6,
    paddingBottom: 18,
  },
  author: {
    opacity: 0.9,
  },
  captionMeasure: {
    position: 'absolute',
    left: 0,
    right: 0,
    opacity: 0,
  },
  foldButton: {
    position: 'absolute',
    right: 20,
    height: FOLD_BAR_HEIGHT,
    justifyContent: 'center',
    paddingLeft: 24,
  },
  moreText: {
    opacity: 0.85,
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: CAPTION_SCRIM_COLOR,
  },
  captionScroll: {
    position: 'absolute',
    left: 20,
    right: 20,
  },
  captionContent: {
    gap: 14,
  },
  captionMeta: {
    opacity: 0.9,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    backgroundColor: colors.bg.screen,
    shadowColor: colors.text.primary,
    shadowOpacity: 0.12,
    shadowOffset: {width: 0, height: -4},
    shadowRadius: 16,
    elevation: 12,
  },
});
