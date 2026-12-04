import React, { useEffect, useRef } from 'react';
import {
  type FocusEvent,
  Image,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type BlurEvent,
  View,
} from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';

import { colors, typography } from '@design-system/tokens';
import { focusAccessibility } from '../lib/accessibility';

// 검색 패널이 열리는 애니메이션이 끝난 뒤 입력창으로 스크린 리더 포커스를 옮깁니다.
const INPUT_FOCUS_DELAY_MS = 300;

type SearchBarProps = {
  value?: string;
  onChangeText?: (value: string) => void;
  onPressBack?: () => void;
  onPressClear?: () => void;
  onSubmit?: () => void;
  onFocus?: (event: FocusEvent) => void;
  onBlur?: (event: BlurEvent) => void;

  placeholder?: string;

  // 보관함 헤더와 검색 패널을 합치면 함께 지웁니다.
  onPressSearchBar?: () => void;
  autoFocus?: boolean;
};

export const SEARCH_BAR_HEIGHT = 44;
export const SEARCH_BAR_TOP_GAP = 20;

/** 서버는 앞뒤 공백을 뺀 검색어가 100자를 넘으면 400(SEARCH400_001)으로 거절합니다. */
const SEARCH_QUERY_MAX_LENGTH = 100;
/** 장소 이름 같은 고유명사를 키보드가 사전 단어로 바꾸지 않도록 자동 수정을 끕니다. */
const SEARCH_AUTO_CORRECT = false;

export function SearchBar({
  value = '',
  onChangeText,
  onPressSearchBar,
  onPressBack,
  placeholder = '장소, 지역 검색',
  autoFocus = false,
  onFocus,
  onBlur,
  onPressClear,
  onSubmit,
}: SearchBarProps) {
  const inputRef = useRef<TextInput>(null);
  // 키보드는 autoFocus로 올라오지만 VoiceOver 포커스는 따로 옮겨야 바로 "편집 중"인 입력창을 읽어요.
  useEffect(() => {
    if (!autoFocus || onPressSearchBar) return undefined;
    return focusAccessibility(inputRef, INPUT_FOCUS_DELAY_MS);
  }, [autoFocus, onPressSearchBar]);
  const SearchAction = onSubmit && !onPressSearchBar ? Pressable : View;
  const SearchContainer = onPressSearchBar ? Pressable : View;

  return (
    <View style={styles.container}>
      {/* 돌아갈 곳이 있으면 브랜드 마크 자리에 뒤로 가기 버튼을 둡니다. */}
      {onPressBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="이전 화면"
          hitSlop={10}
          onPress={onPressBack}
          style={styles.backButton}
        >
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>
      ) : (
        <View style={styles.savedIconButton}>
          <Image
            source={require('../assets/icons/brand-mark.png')}
            style={styles.savedIconImage}
          />
        </View>
      )}
      <SearchContainer
        {...(onPressSearchBar
          ? {
              onPress: onPressSearchBar,
              accessibilityRole: 'button' as const,
              accessibilityLabel: placeholder,
              accessibilityHint: '두 번 탭하면 검색어를 입력할 수 있어요',
            }
          : {})}
        style={styles.searchBar}
      >
        {onPressSearchBar ? (
          // 눌러서 여는 검색창도 입력창과 같은 TextInput으로 그려, 화면이 바뀔 때 글씨 위치가 어긋나지 않게 합니다.
          <TextInput
            accessible={false}
            editable={false}
            placeholder={placeholder}
            placeholderTextColor={colors.text.placeholder}
            pointerEvents="none"
            style={[
              styles.inputText,
              styles.input,
              !value && styles.placeholderText,
            ]}
            value={value}
          />
        ) : (
          <TextInput
            ref={inputRef}
            accessibilityLabel="장소, 지역 검색"
            // VoiceOver의 두 손가락 문지르기(Z) 제스처로 키보드를 내립니다. 빈 곳 탭은 스크린 리더에서 쓸 수 없어요.
            onAccessibilityEscape={Keyboard.dismiss}
            autoCapitalize="none"
            autoCorrect={SEARCH_AUTO_CORRECT}
            autoFocus={autoFocus}
            onBlur={onBlur}
            clearButtonMode="while-editing"
            maxLength={SEARCH_QUERY_MAX_LENGTH}
            onChangeText={onChangeText}
            onFocus={onFocus}
            onSubmitEditing={onSubmit}
            placeholder={placeholder}
            placeholderTextColor={colors.text.placeholder}
            returnKeyType="search"
            style={[
              styles.inputText,
              styles.input,
              !value && styles.placeholderText,
            ]}
            value={value}
          />
        )}
        {value && (onPressSearchBar ? onPressClear : Platform.OS !== 'ios') ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="검색어 지우기"
            hitSlop={10}
            onPress={onPressSearchBar ? onPressClear : () => onChangeText?.('')}
            style={styles.clearButton}
          >
            <Text style={styles.clearIcon}>×</Text>
          </Pressable>
        ) : null}
        <SearchAction
          {...(onSubmit && !onPressSearchBar
            ? {
                accessibilityRole: 'button' as const,
                accessibilityLabel: '검색 실행',
                hitSlop: 10,
                onPress: onSubmit,
              }
            : {})}
          style={styles.searchAction}
        >
          <MaterialIcons color={colors.primary[200]} name="search" size={18} />
        </SearchAction>
      </SearchContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  // 위치와 바깥 여백은 쓰는 화면이 감싸는 View로 정합니다.
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchBar: {
    flex: 1,
    height: SEARCH_BAR_HEIGHT,
    backgroundColor: colors.bg.screen,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 22,
    paddingRight: 8,
    shadowColor: colors.text.primary,
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 5,
  },
  savedIconButton: {
    width: SEARCH_BAR_HEIGHT,
    height: SEARCH_BAR_HEIGHT,
    borderRadius: SEARCH_BAR_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  backButton: {
    width: SEARCH_BAR_HEIGHT,
    height: SEARCH_BAR_HEIGHT,
    borderRadius: SEARCH_BAR_HEIGHT / 2,
    backgroundColor: colors.bg.screen,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.text.primary,
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 5,
  },
  savedIconImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  // 높이가 고정된 한 줄 입력창이라 iOS에서 글자가 아래로 밀리지 않도록 줄높이는 label(20)에 맞춥니다.
  inputText: {
    flex: 1,
    fontSize: typography.body1Strong.fontSize,
    fontWeight: typography.body1Strong.fontWeight,
    lineHeight: typography.label.lineHeight,
    color: colors.text.primary,
  },
  // 안내 문구는 입력한 검색어보다 작고 얇게 보여, 좁은 검색창에서도 한 줄에 들어가게 합니다.
  placeholderText: {
    fontSize: typography.label.fontSize,
    fontWeight: typography.label.fontWeight,
  },
  input: {
    height: SEARCH_BAR_HEIGHT,
    paddingHorizontal: 0,
    paddingVertical: 0,
    textAlignVertical: 'center',
  },
  searchAction: {
    width: 30,
    height: 30,
    marginLeft: 10,
    borderRadius: 15,
    backgroundColor: colors.bg.screen,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.text.primary,
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 4,
  },
  backIcon: {
    marginTop: -4,
    ...typography.title1,
    color: colors.text.primary,
  },
  clearButton: {
    width: 20,
    height: 20,
    marginLeft: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.text.placeholder,
  },
  clearIcon: {
    ...typography.body2,
    color: colors.text.inverse,
  },
});
