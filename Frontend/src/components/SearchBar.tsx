import React from 'react';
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
import { useScreenAnalytics } from '../analytics/uiEvents';
import { showGuestLoginPrompt } from '../lib/auth/guestLoginPrompt';
import { useIsGuest } from '../lib/auth/session';

type SearchBarProps = {
  value?: string;
  onChangeText?: (value: string) => void;
  onPressBack?: () => void;
  /** 있으면 검색어가 있을 때 지우기(×) 버튼을 보여 주고 누르면 부릅니다. 없으면 안드로이드에서만 입력한 글자를 지웁니다. */
  onPressClear?: () => void;
  onSubmit?: () => void;
  onFocus?: (event: FocusEvent) => void;
  onBlur?: (event: BlurEvent) => void;

  placeholder?: string;
};

export const SEARCH_BAR_HEIGHT = 44;
export const SEARCH_BAR_TOP_GAP = 20;

const DEFAULT_PLACEHOLDER = '장소, 지역 검색';
/** 서버는 앞뒤 공백을 뺀 검색어가 100자를 넘으면 400(SEARCH400_001)으로 거절합니다. */
const SEARCH_QUERY_MAX_LENGTH = 100;
/** 장소 이름 같은 고유명사를 키보드가 사전 단어로 바꾸지 않도록 자동 수정을 끕니다. */
const SEARCH_AUTO_CORRECT = false;

export function SearchBar({
  value = '',
  onChangeText,
  onPressBack,
  onPressClear,
  onSubmit,
  onFocus,
  onBlur,
  placeholder = DEFAULT_PLACEHOLDER,
}: SearchBarProps) {
  // iOS는 입력 중에 기본 지우기 버튼(clearButtonMode)이 나오므로, 따로 넘긴 동작이 없으면 직접 그리지 않습니다.
  const showClearButton = !!value && (!!onPressClear || Platform.OS !== 'ios');
  const isGuest = useIsGuest();
  const analytics = useScreenAnalytics();
  // 비회원은 검색 대신 로그인을 안내합니다. 검색 아이콘을 눌러도 같습니다.
  const handleGuestPress = isGuest
    ? () => {
        analytics.button('guest_search');
        showGuestLoginPrompt();
      }
    : undefined;
  const handleSearchAction = handleGuestPress ?? onSubmit;
  const SearchAction = handleSearchAction ? Pressable : View;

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
      <View style={styles.searchBar}>
        <TextInput
          accessibilityLabel={placeholder}
          // readOnly여도 onPress는 불리고 포커스만 막혀서, 키보드 없이 누른 동작만 합니다.
          {...(handleGuestPress
            ? {
                readOnly: true,
                onPress: handleGuestPress,
                accessibilityRole: 'button' as const,
                accessibilityHint: '두 번 탭하면 검색어를 입력할 수 있어요',
              }
            : {})}
          // VoiceOver의 두 손가락 문지르기(Z) 제스처로 키보드를 내립니다. 빈 곳 탭은 스크린 리더에서 쓸 수 없어요.
          onAccessibilityEscape={Keyboard.dismiss}
          autoCapitalize="none"
          autoCorrect={SEARCH_AUTO_CORRECT}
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
        {showClearButton ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="검색어 지우기"
            hitSlop={10}
            onPress={onPressClear ?? (() => onChangeText?.(''))}
            style={styles.clearButton}
          >
            <Text style={styles.clearIcon}>×</Text>
          </Pressable>
        ) : null}
        <SearchAction
          {...(handleSearchAction
            ? {
                accessibilityRole: 'button' as const,
                accessibilityLabel: '검색 실행',
                hitSlop: 10,
                onPress: handleSearchAction,
              }
            : {})}
          style={styles.searchAction}
        >
          <MaterialIcons color={colors.primary[200]} name="search" size={18} />
        </SearchAction>
      </View>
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
