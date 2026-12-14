import React, {type RefObject, useState} from 'react';
import {Animated, Pressable, StyleSheet, type Text as RNText} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {
  CAPTION_SIDE_PADDING,
  COLLAPSED_CAPTION_LINES,
  getCollapsedCaptionPreview,
} from '../reelDetailLayout';

// 둘째 줄이 줄바꿈으로 끝나면 기본 말줄임이 붙지 않아 직접 붙입니다.
const CAPTION_ELLIPSIS = '...';

type ReelCollapsedCaptionSectionProps = {
  author: string | null;
  authorAccessibilityLabel: string | null;
  caption: string;
  /** 시트를 펼쳤거나 캡션을 펼쳐 접힌 캡션이 보이지 않을 때. 터치와 스크린 리더에서도 숨깁니다. */
  hidden: boolean;
  /** 시트 윗선에 맞춘 아래 위치 */
  bottom: Animated.AnimatedInterpolation<number> | Animated.Value;
  opacity: Animated.AnimatedInterpolation<number> | Animated.Value;
  windowWidth: number;
  /** 캡션을 접은 뒤 스크린 리더 포커스를 돌려놓을 곳. 포커스는 Screen이 옮깁니다. */
  collapsedCaptionRef: RefObject<RNText | null>;
  onOpen: () => void;
};

/** 이미지 위, 시트 바로 위에 놓이는 작성자와 두 줄로 접힌 캡션입니다. 누르면 전체 캡션을 펼칩니다. */
export function ReelCollapsedCaptionSection({
  author,
  authorAccessibilityLabel,
  caption,
  hidden,
  bottom,
  opacity,
  windowWidth,
  collapsedCaptionRef,
  onOpen,
}: ReelCollapsedCaptionSectionProps) {
  const [captionPreview, setCaptionPreview] = useState<string | null>(null);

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
