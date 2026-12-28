import React, {useCallback, useState} from 'react';
import {
  Animated,
  Linking,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {colors} from '@design-system/tokens';
import {useScreenAnalytics} from '../../analytics/uiEvents';
import {showAlert} from '../../lib/app-alert';
import {normalizeReelCaption} from '../../entities/content/title';
import type {Place} from '../../entities/place/types';
import type {HistoryReel} from '../../entities/content/types';
import {CopyToastProvider} from '../place-detail/components/CopyToast';
import type {BookmarkNotice} from '../place-detail/usePlaceBookmark';
import {ReelCaptionOverlay} from './components/ReelCaptionOverlay';
import {ReelCollapsedCaption} from './components/ReelCollapsedCaption';
import {ReelPlacesSection} from './components/ReelPlacesSection';
import {ReelPostImage} from './components/ReelPostImage';
import {ReelTopBar} from './components/ReelTopBar';
import {COLLAPSED_RATIO, EXPANDED_RATIO, SHEET_RADIUS} from './reelDetailLayout';
import {useReelCaption} from './useReelCaption';
import {useReelSheet} from './useReelSheet';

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

/** 공유한 게시물 하나의 상세. 원본 이미지 위에 캡션을, 아래 시트에 찾은 장소를 보여 줍니다. */
export function ReelDetailScreen({reel, onBack, onReported, onOpenPlace}: ReelDetailScreenProps) {
  const analytics = useScreenAnalytics('reel_detail');
  const insets = useSafeAreaInsets();
  const {height: windowHeight, width: windowWidth} = useWindowDimensions();
  const collapsedTop = Math.round(windowHeight * COLLAPSED_RATIO);
  const expandedTop = Math.round(windowHeight * EXPANDED_RATIO);

  const {
    isCaptionOpen,
    captionProgress,
    collapsedCaptionRef,
    fullCaptionRef,
    captionScrollYRef,
    toggleCaption,
    closeCaptionSilently,
  } = useReelCaption({analytics});
  const {isSheetExpanded, sheetTop, snapSheet, panHandlers} = useReelSheet({
    collapsedTop,
    expandedTop,
    analytics,
    isCaptionOpen,
    captionScrollYRef,
    onExpand: closeCaptionSilently,
    onDismissCaption: () => toggleCaption(false),
  });

  // 🤝 화면 아래 토스트. 장소 영역의 북마크가 정하고, 화면 전체를 감싼 토스트가 띄웁니다.
  const [notice, setNotice] = useState<BookmarkNotice | null>(null);

  // 🤝 작성자와 캡션 글. 접힌 캡션과 펼친 캡션이 함께 그립니다.
  const caption = normalizeReelCaption(reel.instagram_description);
  const author = reel.instagram_author_username
    ? `@${reel.instagram_author_username}`
    : null;
  // 스크린 리더가 '@'를 '골뱅이'로 읽지 않도록 이름만 따로 읽어 줍니다.
  const authorAccessibilityLabel = reel.instagram_author_username
    ? `작성자 ${reel.instagram_author_username}`
    : null;

  const showNotice = useCallback((message: string) => {
    setNotice(current => ({
      id: (current?.id ?? 0) + 1,
      message,
    }));
  }, []);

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
      <View style={styles.container} {...panHandlers}>
        <ReelPostImage
          collapsedTop={collapsedTop}
          reel={reel}
          windowHeight={windowHeight}
          windowWidth={windowWidth}
        />

        <ReelCollapsedCaption
          author={author}
          authorAccessibilityLabel={authorAccessibilityLabel}
          bottom={overlayBottom}
          caption={caption}
          collapsedCaptionRef={collapsedCaptionRef}
          hidden={isSheetExpanded || isCaptionOpen}
          onOpen={() => toggleCaption(true)}
          opacity={infoOpacity}
          windowWidth={windowWidth}
        />

        <ReelCaptionOverlay
          author={author}
          authorAccessibilityLabel={authorAccessibilityLabel}
          caption={caption}
          collapsedTop={collapsedTop}
          createdAt={reel.created_at}
          fullCaptionRef={fullCaptionRef}
          isOpen={isCaptionOpen}
          onClose={() => toggleCaption(false)}
          onScrollY={y => {
            captionScrollYRef.current = y;
          }}
          progress={captionProgress}
          topInset={insets.top}
          windowHeight={windowHeight}
        />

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
