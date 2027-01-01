import React, {useEffect, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors} from '@design-system/tokens';

import {SEARCH_BAR_HEIGHT, SEARCH_BAR_TOP_GAP} from '../../../components/SearchBar';
import {useScreenReaderEnabled} from '../../../lib/accessibility';
import {LIBRARY_GUTTER} from './libraryTheme';
import {
  INITIAL_BAR_REVEAL,
  INITIAL_BAR_SCROLL_STATE,
  reduceBarScroll,
  SavedPlacesStickyBar,
} from './SavedPlacesStickyBar';

/** 검색 헤더 높이입니다. 검색창 위아래로 SEARCH_BAR_TOP_GAP씩 띄웁니다. */
export const SAVED_HEADER_HEIGHT = SEARCH_BAR_HEIGHT + SEARCH_BAR_TOP_GAP * 2;

type SavedBoxStickyLayoutProps = {
  /** 검색 헤더입니다. 스크롤 내용 위에 떠 있고, 오류 띠가 없으면 내리면 숨고 올리면 나타납니다. */
  header: React.ReactNode;
  /** 헤더 아래, 스크롤 영역 위에 놓이는 오류 띠입니다. 헤더 높이만큼 내리는 여백은 넘기는 쪽에서 정합니다. */
  banners: React.ReactNode;
  /** 오류 띠가 있는지입니다. 있으면 헤더를 고정하지 않고, 스크롤 내용 위를 헤더 높이만큼 비우지 않습니다. */
  hasBanner: boolean;
  /** 장소/게시물 토글과 카테고리 칩 줄입니다. 스크롤 안에 한 번(자리 확보), 위에 겹쳐 한 번 그립니다. */
  bar: React.ReactNode;
  /** 스크롤 안에서 토글과 칩 줄 위에 그릴 내용입니다. */
  aboveBar: React.ReactNode;
  /** 스크롤 안에서 토글과 칩 줄 아래에 그릴 내용입니다. */
  children: React.ReactNode;
  /** 스크롤 내용을 화면 높이까지 늘릴지입니다. 빈 결과 안내를 가운데 둘 때 씁니다. */
  fillContent: boolean;
  scrollViewRef: React.RefObject<ScrollView | null>;
  refreshControl: NonNullable<React.ComponentProps<typeof ScrollView>['refreshControl']>;
  /** 바 위치를 정한 뒤 불립니다. 더 불러오기처럼 스크롤에 따라 하는 일은 넘기는 쪽이 맡습니다. */
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
};

/**
 * 보관함 목록의 배치입니다. 검색 헤더와 토글과 칩 줄을 스크롤 내용 위에 겹쳐 그리고,
 * 아래로 스크롤하면 둘을 함께 숨기고 위로 살짝만 올려도 다시 보여 줍니다.
 * 이 일에만 쓰는 스크롤 위치, 바의 보임 정도, 토글과 칩 줄의 원래 위치는 여기서 갖습니다.
 */
export function SavedBoxStickyLayout({
  header,
  banners,
  hasBanner,
  bar,
  aboveBar,
  children,
  fillContent,
  scrollViewRef,
  refreshControl,
  onScroll,
}: SavedBoxStickyLayoutProps) {
  const screenReaderEnabled = useScreenReaderEnabled();
  const {top: topInset} = useSafeAreaInsets();
  // 바를 고정하기 위한 스크롤 위치입니다.
  const scrollY = useRef(new Animated.Value(0)).current;
  // 스크롤 안 토글과 칩 줄의 위치와 높이. 고정 바, 자리 확보용 줄, 헤더가 함께 씁니다.
  const [barLayout, setBarLayout] = useState<{
    top: number;
    height: number;
  } | null>(null);
  // 바는 아래로 스크롤하면 가려지고, 위로 살짝만 올리면 바로 다시 나타납니다(1=보임, 0=숨김).
  const barReveal = useRef(new Animated.Value(INITIAL_BAR_REVEAL)).current;
  const barScrollStateRef = useRef(INITIAL_BAR_SCROLL_STATE);
  const barRevealTargetRef = useRef(INITIAL_BAR_REVEAL);
  // 화면이 사라진 뒤에 바 숨김/표시 애니메이션이 남아 돌지 않게 멈춥니다.
  useEffect(() => () => barReveal.stopAnimation(), [barReveal]);

  const updateBarVisibility = (
    offsetY: number,
    metrics: {contentHeight?: number; viewportHeight?: number},
  ) => {
    const next = reduceBarScroll(barScrollStateRef.current, offsetY, metrics);
    barScrollStateRef.current = next;
    const target = next.visible ? 1 : 0;
    if (barRevealTargetRef.current === target) {
      return;
    }
    barRevealTargetRef.current = target;
    Animated.timing(barReveal, {
      toValue: target,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  };

  const stickOffset = hasBanner ? 0 : SAVED_HEADER_HEIGHT;
  // 검색 헤더와 바는 붙은 채로 함께 숨고 나타나므로, 둘 다 헤더와 바를 더한 높이만큼 숨깁니다.
  const hideDistance = stickOffset + (barLayout?.height ?? 0);

  return (
    <>
      {/* 배너가 있을 때는 헤더가 사라지면 배너 위가 비므로 고정합니다. */}
      {stickOffset > 0 && barLayout !== null ? (
        <SavedPlacesStickyBar
          hideDistance={hideDistance}
          naturalTop={0}
          reveal={barReveal}
          scrollY={scrollY}
          stickOffset={0}
          style={[styles.header, styles.headerOverlay]}
        >
          {header}
        </SavedPlacesStickyBar>
      ) : (
        <View style={[styles.header, styles.headerOverlay]}>{header}</View>
      )}
      {banners}
      <View style={styles.listArea}>
        <ScrollView
          ref={scrollViewRef}
          alwaysBounceVertical
          contentContainerStyle={[
            styles.scrollContent,
            // 헤더가 내용 위에 떠 있으므로, 배너가 없을 때만 헤더 높이만큼 비워 둡니다.
            !hasBanner && {paddingTop: SAVED_HEADER_HEIGHT},
            fillContent && styles.scrollContentFill,
          ]}
          onScroll={event => {
            const {contentOffset, contentSize, layoutMeasurement} =
              event.nativeEvent;
            scrollY.setValue(contentOffset.y);
            updateBarVisibility(contentOffset.y, {
              contentHeight: contentSize?.height,
              viewportHeight: layoutMeasurement?.height,
            });
            onScroll(event);
          }}
          refreshControl={refreshControl}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
        >
          {aboveBar}
          {/*
            스크린 리더는 이 스크롤 안의 바를 읽습니다(읽는 순서가 화면 순서와 같고, 스크롤로 따라갈 수 있어요).
            눈에 보이고 터치를 받는 것은 위에 겹쳐 그린 바라서, 버튼은 두 번 탭을 위치와 관계없이 바로 처리합니다.
          */}
          <View
            onLayout={event =>
              setBarLayout({
                top: event.nativeEvent.layout.y,
                height: event.nativeEvent.layout.height,
              })
            }
            pointerEvents={barLayout !== null ? 'none' : 'auto'}
            // 평소에는 위에 겹친 바와 겹쳐 보이지 않도록 투명하게 둡니다. VoiceOver는 투명도 0인 요소를 건너뛰므로
            // 스크린 리더가 켜져 있으면 보이게 둡니다(겹친 바와 헤더가 같은 자리를 덮어 화면은 거의 같아요).
            style={
              barLayout !== null &&
              !screenReaderEnabled &&
              styles.barPlaceholder
            }
          >
            {bar}
          </View>
          {children}
        </ScrollView>
        {barLayout !== null ? (
          <SavedPlacesStickyBar
            hideDistance={hideDistance}
            naturalTop={barLayout.top}
            reveal={barReveal}
            scrollY={scrollY}
            stickOffset={stickOffset}
          >
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {bar}
            </View>
          </SavedPlacesStickyBar>
        ) : null}
      </View>
      {/*
        숨은 헤더와 바는 목록 영역 바로 위, 상태 표시줄 자리까지 올라가 멈춥니다. 이 자리는 잘라 내지 않아
        그대로 두면 시계와 겹쳐 보이므로, 화면 배경색으로 덮어 그 밑으로 들어가 사라지게 합니다.
      */}
      {topInset > 0 ? (
        <View
          pointerEvents="none"
          style={[styles.statusBarCover, {top: -topInset, height: topInset}]}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // 검색 헤더(좌우 24)를 시안의 좌우 여백(20)에 맞춥니다.
  header: {
    marginHorizontal: -(24 - LIBRARY_GUTTER),
  },
  // 스크롤 내용 위에 떠 있는 헤더입니다. 흰 배경으로 내용이 뒤에 비치지 않게 합니다.
  headerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    backgroundColor: colors.bg.screen,
  },
  scrollContent: {
    gap: 16,
    paddingTop: 0,
  },
  scrollContentFill: {
    flexGrow: 1,
  },
  listArea: {
    flex: 1,
  },
  barPlaceholder: {
    opacity: 0,
  },
  // 검색 헤더(zIndex 10)와 바보다 위에 그립니다.
  statusBarCover: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 11,
    backgroundColor: colors.bg.screen,
  },
});
