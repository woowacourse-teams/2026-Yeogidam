import React, {type RefObject, useState} from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  type Text as RNText,
  useWindowDimensions,
} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import type {HistoryReel} from '../../../entities/content/types';
import {
  CAPTION_SIDE_PADDING,
  COLLAPSED_CAPTION_LINES,
  getCaptionTexts,
  getCollapsedCaptionPreview,
  getSheetTops,
} from '../reelDetailLayout';

// 둘째 줄이 줄바꿈으로 끝나면 기본 말줄임이 붙지 않아 직접 붙입니다.
const CAPTION_ELLIPSIS = '...';

type ReelCollapsedCaptionProps = {
  reel: HistoryReel;
  /** 시트를 펼쳤거나 캡션을 펼쳐 접힌 캡션이 보이지 않을 때. 터치와 스크린 리더에서도 숨깁니다. */
  hidden: boolean;
  /** 시트 윗선의 y 위치. 시트를 따라 움직이고, 시트를 끌어올릴수록 사라집니다. */
  sheetTop: Animated.Value;
  /** 캡션 펼침 진행도(0 접힘 ~ 1 펼침). 캡션을 펼칠수록 사라집니다. */
  progress: Animated.Value;
  /** 캡션을 접은 뒤 스크린 리더 포커스를 돌려놓을 곳. 포커스는 ReelCaptionSection이 옮깁니다. */
  collapsedCaptionRef: RefObject<RNText | null>;
  onOpen: () => void;
};

/** 이미지 위, 시트 바로 위에 놓이는 작성자와 두 줄로 접힌 캡션입니다. 누르면 전체 캡션을 펼칩니다. */
export function ReelCollapsedCaption({
  reel,
  hidden,
  sheetTop,
  progress,
  collapsedCaptionRef,
  onOpen,
}: ReelCollapsedCaptionProps) {
  const {height: windowHeight, width: windowWidth} = useWindowDimensions();
  const {collapsedTop, expandedTop} = getSheetTops(windowHeight);
  const {author, authorAccessibilityLabel, caption} = getCaptionTexts(reel);
  const [captionPreview, setCaptionPreview] = useState<string | null>(null);

  // 시트를 끌어올릴수록 캡션은 사라집니다.
  const sheetOpacity = sheetTop.interpolate({
    inputRange: [expandedTop, collapsedTop],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  // 캡션이 펼쳐진 동안은 접힌 캡션이 어두운 막 뒤로 비쳐 겹쳐 보이지 않게 숨깁니다.
  const opacity = Animated.multiply(
    sheetOpacity,
    progress.interpolate({inputRange: [0, 1], outputRange: [1, 0]}),
  );
  const bottom = Animated.subtract(windowHeight, sheetTop);

  return (
    <Animated.View
      // 시트를 펼치거나 캡션을 펼쳐 접힌 캡션이 보이지 않을 때는 스크린 리더에서도 숨깁니다.
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={[styles.infoWrap, {bottom, opacity}]}>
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
        <Pressable accessible={false} onPress={onOpen}>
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
            onPress={onOpen}
            style={StyleSheet.absoluteFill}
          />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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
});
