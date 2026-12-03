import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Text} from '@design-system/Text';
import {colors, fontWeight} from '@design-system/tokens';
import {LIBRARY_GUTTER} from './libraryTheme';

export type SavedLibraryView = 'places' | 'posts';

type SavedPlacesViewToggleProps = {
  view: SavedLibraryView;
  onChangeView: (view: SavedLibraryView) => void;
  /** 현재 보기의 편집 상태. undefined면 편집 버튼을 그리지 않습니다. */
  isEditing?: boolean;
  onPressEdit?: () => void;
};

const SEGMENTS: {id: SavedLibraryView; label: string}[] = [
  {id: 'posts', label: '게시물'},
  {id: 'places', label: '장소'},
];

export function SavedPlacesViewToggle({
  view,
  onChangeView,
  isEditing,
  onPressEdit,
}: SavedPlacesViewToggleProps) {
  return (
    <View style={styles.row}>
      <View accessibilityRole="tablist" style={styles.track}>
        {SEGMENTS.map(segment => {
          const selected = segment.id === view;
          return (
            <Pressable
              key={segment.id}
              // "게시물 탭, 선택됨" / "장소 탭" 순서로 읽습니다. iOS의 선택 상태(selected)는 "선택됨"을 이름보다
              // 먼저 읽어서, 선택 여부는 값(value)으로 전달합니다.
              accessibilityLabel={`${segment.label} 탭`}
              accessibilityValue={selected ? {text: '선택됨'} : undefined}
              // 두 번 탭을 화면 위치의 터치로 바꾸지 않고 바로 처리합니다. 겹쳐 그린 바가 다른 곳에 있어도 동작해요.
              onAccessibilityTap={() => onChangeView(segment.id)}
              onPress={() => onChangeView(segment.id)}
              style={[styles.segment, selected && styles.segmentSelected]}>
              <Text
                variant="label"
                color={selected ? colors.text.primary : colors.text.tertiary}
                style={selected && styles.labelSelected}>
                {segment.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {isEditing !== undefined && onPressEdit ? (
        <Pressable
          accessibilityLabel={isEditing ? '보관함 편집 취소' : '보관함 편집'}
          accessibilityRole="button"
          hitSlop={8}
          onAccessibilityTap={onPressEdit}
          onPress={onPressEdit}
          style={({pressed}) => pressed && styles.pressed}>
          <Text variant="label" color={colors.text.tertiary}>
            {isEditing ? '취소' : '편집'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: LIBRARY_GUTTER,
  },
  track: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: 16,
    backgroundColor: colors.bg.toggle,
  },
  segment: {
    paddingHorizontal: 18,
    // label 토큰의 줄높이(20)가 기본 줄높이(약 17)보다 커서, 토큰 적용 전 높이(약 29)에 맞게 줄입니다.
    paddingVertical: 4.5,
    borderRadius: 13,
  },
  segmentSelected: {
    backgroundColor: colors.bg.screen,
    shadowColor: colors.text.primary,
    shadowOpacity: 0.08,
    shadowOffset: {width: 0, height: 6},
    shadowRadius: 20,
    elevation: 2,
  },
  // 선택된 탭만 한 단계 굵게 보여 줍니다.
  labelSelected: {
    fontWeight: fontWeight.semibold,
  },
  pressed: {
    opacity: 0.6,
  },
});
