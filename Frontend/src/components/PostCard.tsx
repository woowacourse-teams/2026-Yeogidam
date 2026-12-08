import React, { useState, type ReactNode } from 'react';
import {
  Image,
  Pressable,
  View,
  StyleSheet,
  type PressableProps,
} from 'react-native';
import InstagramIcon from '../assets/icons/place-detail/instagram-outline.svg';
import { Text } from '@design-system/Text';
import { colors } from '@design-system/tokens';

// 사진을 불러오기 전 높이입니다. 가장 흔한 캐러셀 비율(4:5)로 두어 로드 후 움직임을 줄입니다.
const DEFAULT_POST_IMAGE_RATIO = 1.25;
// 릴스 하나가 화면을 너무 많이 차지하지 않도록 세로/가로 비율을 제한합니다.
const MAX_POST_IMAGE_RATIO = 1.4;

export function PostCard({
  thumbnailUrl,
  authorUsername,
  title,
  imageWidth,
  imageOverlay,
  ...pressableProps
}: {
  thumbnailUrl?: string | null;
  authorUsername?: string | null;
  title: string;
  imageWidth: number;
  imageOverlay?: ReactNode;
} & Pick<
  PressableProps,
  | 'accessibilityHint'
  | 'accessibilityLabel'
  | 'accessibilityRole'
  | 'accessibilityValue'
  | 'disabled'
  | 'onLongPress'
  | 'onPress'
  | 'onPressIn'
>) {
  const image = thumbnailUrl
    ? { uri: thumbnailUrl }
    : require('../assets/illustrations/empty-illustration.png');
  // 인터넷 이미지는 불러온 뒤에야 크기를 알 수 있어 로드 시점에 비율을 맞춥니다.
  const [imageRatio, setImageRatio] = useState(DEFAULT_POST_IMAGE_RATIO);
  const imageHeight = imageWidth * imageRatio;

  return (
    <Pressable
      {...pressableProps}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View
        style={[styles.imageClip, { width: imageWidth, height: imageHeight }]}
      >
        <Image
          onLoad={event => {
            const { width, height } = event.nativeEvent.source;
            if (width > 0) {
              setImageRatio(Math.min(height / width, MAX_POST_IMAGE_RATIO));
            }
          }}
          source={image}
          style={styles.image}
          resizeMode="cover"
        />
        {imageOverlay}
      </View>
      {authorUsername ? (
        <View style={styles.accountRow}>
          <InstagramIcon width={18} height={18} />
          <Text
            variant="caption1"
            color={colors.text.tertiary}
            style={styles.account}
            numberOfLines={1}
          >
            @{authorUsername.replace(/^@/, '')}
          </Text>
        </View>
      ) : null}
      <Text
        variant="body2Strong"
        style={styles.title}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    marginBottom: 22,
  },
  pressed: { opacity: 0.78 },
  imageClip: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.bg.toggle,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  accountRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  account: {
    flex: 1,
  },
  title: {
    marginTop: 1,
  },
});
