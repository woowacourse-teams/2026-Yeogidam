import React, {type RefObject, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type Text as RNText,
  useWindowDimensions,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import type {HistoryReel} from '../../../entities/content/types';
import {
  CAPTION_DISMISS_DISTANCE,
  CAPTION_DISMISS_VELOCITY,
  CAPTION_SCRIM_COLOR,
  FOLD_BAR_HEIGHT,
  getCaptionTexts,
  getSheetTops,
  shouldCaptureCaptionDismissDrag,
  shouldDismissCaptionOnDragEnd,
} from '../reelDetailLayout';

function formatSharedDate(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}.${month}.${day}`;
}

type ReelCaptionOverlayProps = {
  reel: HistoryReel;
  /** 펼쳐진 상태인지. 접히는 애니메이션 동안에는 false로 그려지고, 끝나면 그리지 않습니다. */
  isOpen: boolean;
  /** 펼침 진행도(0 접힘 ~ 1 펼침). 막의 투명도로 쓰고, 0에 닿으면 접기가 끝난 것으로 봅니다. 애니메이션은 ReelCaptionSection이 돌립니다. */
  progress: Animated.Value;
  /** 캡션을 펼친 뒤 스크린 리더 포커스를 옮길 곳. 포커스는 ReelCaptionSection이 옮깁니다. */
  fullCaptionRef: RefObject<RNText | null>;
  onClose: () => void;
};

/** 어두운 막 위에 전체 캡션을 펼쳐 보여 줍니다. 맨 위에서 아래로 당기거나 접기를 누르면 닫습니다. */
export function ReelCaptionOverlay({
  reel,
  isOpen,
  progress,
  fullCaptionRef,
  onClose,
}: ReelCaptionOverlayProps) {
  const {top: topInset} = useSafeAreaInsets();
  const {height: windowHeight} = useWindowDimensions();
  const {collapsedTop} = getSheetTops(windowHeight);
  const {author, authorAccessibilityLabel, caption} = getCaptionTexts(reel);
  const sharedDate = formatSharedDate(reel.created_at);
  // 접히는 동안에도 페이드가 보이도록 애니메이션이 끝날 때까지 펼친 캡션을 그려 둡니다.
  const [isRendered, setIsRendered] = useState(isOpen);
  // 캡션 스크롤 위치. 맨 위일 때만 아래로 끌어 닫습니다.
  const scrollYRef = useRef(0);
  // 끌기 응답자는 한 번만 만들므로 최신 onClose를 ref로 읽습니다.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (isOpen) {
      // 다시 펼친 캡션은 맨 위부터 보입니다.
      scrollYRef.current = 0;
      setIsRendered(true);
      return;
    }
    // 접는 애니메이션이 0에 닿으면 그리지 않습니다. 끝나기 전에 다시 펼치면 isOpen이 true가 되어 리스너가 빠집니다.
    const id = progress.addListener(({value}) => {
      if (value === 0) {
        setIsRendered(false);
      }
    });
    return () => progress.removeListener(id);
  }, [isOpen, progress]);

  // 캡션을 아래로 끌어 닫습니다(탭은 자식 버튼이 그대로 받습니다). 캡션 스크롤이 터치를 가져가면
  // 이 끌기는 취소되고, 아래 onScrollEndDrag가 닫을지 정합니다.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          shouldCaptureCaptionDismissDrag({
            dx: gesture.dx,
            dy: gesture.dy,
            scrollY: scrollYRef.current,
          }),
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > CAPTION_DISMISS_DISTANCE || gesture.vy > CAPTION_DISMISS_VELOCITY) {
            onCloseRef.current();
          }
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

  if (!isOpen && !isRendered) {
    return null;
  }

  return (
    <Animated.View
      {...panResponder.panHandlers}
      // 펼친 캡션이 떠 있는 동안 뒤쪽 요소로 포커스가 새지 않게 막습니다. 닫히는 중에는 숨깁니다.
      accessibilityElementsHidden={!isOpen}
      accessibilityViewIsModal={isOpen}
      importantForAccessibility={isOpen ? 'auto' : 'no-hide-descendants'}
      pointerEvents={isOpen ? 'auto' : 'none'}
      style={[styles.scrim, {opacity: progress}]}>
      <ScrollView
        contentContainerStyle={styles.captionContent}
        onScroll={e => {
          scrollYRef.current = e.nativeEvent.contentOffset.y;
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
            onClose();
          }
        }}
        showsVerticalScrollIndicator={false}
        style={[
          styles.captionScroll,
          {
            top: topInset + 64,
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
        onPress={onClose}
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
  );
}

const styles = StyleSheet.create({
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
});
