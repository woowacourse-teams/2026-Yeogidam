import React, {useState} from 'react';
import {Image, StyleSheet} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

import {colors} from '@design-system/tokens';
import type {HistoryReel} from '../../../entities/content/types';
import {CAPTION_SCRIM_COLOR, SHEET_RADIUS} from '../reelDetailLayout';

const CAPTION_SHADE_SOLID_START = 0.6;
const BACKDROP_BLUR_RADIUS = 24;
// 릴스(9:16)가 좌우 여백 없이 가로에 꽉 차는 높이입니다. 아래 일부는 시트 뒤로 들어갑니다.
const REEL_HEIGHT_RATIO = 16 / 9;
// 이보다 세로로 긴 사진만 릴스로 보고 가로에 꽉 채웁니다.
const TALL_POST_MIN_RATIO = 1.6;
// 짧은 사진 위아래로 남는 공간 중 위쪽이 차지하는 비율. 가운데(0.5)보다 살짝 아래에 둡니다.
const POST_IMAGE_TOP_RATIO = 0.6;

type ReelMediaSectionProps = {
  reel: HistoryReel;
  /** 접힌 시트의 윗선 y 위치. 게시물 이미지는 이 위쪽 공간에 놓습니다. */
  collapsedTop: number;
  windowWidth: number;
  windowHeight: number;
};

/**
 * 시트 뒤에 깔리는 게시물 이미지 영역입니다. 흐린 배경, 게시물 이미지, 캡션 아래 그늘을 그리고,
 * 불러온 이미지의 비율에 맞춰 위치를 정합니다.
 */
export function ReelMediaSection({
  reel,
  collapsedTop,
  windowWidth,
  windowHeight,
}: ReelMediaSectionProps) {
  const [postImageRatio, setPostImageRatio] = useState<number | null>(null);
  const thumbnail = reel.local_thumbnail_source
    ? reel.local_thumbnail_source
    : reel.instagram_thumbnail_url
      ? {uri: reel.instagram_thumbnail_url}
      : null;

  // 릴스는 가로에 꽉 채우고, 그보다 짧은 사진은 시트 위 남은 공간의 세로 가운데에 둡니다.
  const isTallPost =
    postImageRatio !== null && postImageRatio >= TALL_POST_MIN_RATIO;
  const shortPostHeight =
    postImageRatio === null
      ? collapsedTop
      : Math.min(collapsedTop, windowWidth * postImageRatio);
  const postImageHeight = isTallPost
    ? Math.max(collapsedTop, windowWidth * REEL_HEIGHT_RATIO)
    : shortPostHeight;
  const postImageTop = isTallPost
    ? 0
    : Math.round((collapsedTop - shortPostHeight) * POST_IMAGE_TOP_RATIO);

  return (
    <>
      {thumbnail ? (
        <>
          {/* 게시물 비율과 관계없이 잘리지 않게 전체를 보여 주고, 남는 공간은 같은 사진을 흐려 채웁니다. */}
          <Image
            blurRadius={BACKDROP_BLUR_RADIUS}
            source={thumbnail}
            style={styles.backdrop}
          />
          <Image
            onLoad={event => {
              const {width, height} = event.nativeEvent.source;
              setPostImageRatio(height / width);
            }}
            source={thumbnail}
            style={[
              styles.postImage,
              {top: postImageTop, height: postImageHeight},
            ]}
          />
        </>
      ) : (
        <LinearGradient
          colors={[colors.primary[300], colors.primary[100]]}
          end={{x: 1, y: 1}}
          start={{x: 0, y: 0}}
          style={styles.backdrop}
        />
      )}
      <LinearGradient
        // 접힌 캡션이 시작되는 높이부터 펼친 캡션의 배경과 같은 어둡기로 이어 글씨가 잘 보이게 하고,
        // 시트의 둥근 모서리 뒤로 밝은 원본 이미지가 비치지 않도록 시트 윗선 아래까지 덮습니다.
        colors={['transparent', CAPTION_SCRIM_COLOR, CAPTION_SCRIM_COLOR]}
        locations={[0, CAPTION_SHADE_SOLID_START, 1]}
        pointerEvents="none"
        style={[
          styles.shade,
          {
            top: windowHeight * 0.355,
            height: windowHeight * 0.355 + SHEET_RADIUS,
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  postImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    resizeMode: 'contain',
  },
});
