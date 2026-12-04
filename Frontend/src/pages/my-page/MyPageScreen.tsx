import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import {useScreenAnalytics} from '../../analytics/uiEvents';
import type {ProfileApiError, ProfileInfo} from '../../entities/info/types';
import type {User} from '../../entities/user/types';
import {ProfileSection} from './components/ProfileSection';
import {SettingList} from './components/SettingList';
import {useIsGuest} from '../../lib/auth/session';

const DEFAULT_NICKNAME = '여기담 사용자';
const UNAVAILABLE_PROFILE: User = {
  id: 'profile-unavailable',
  nickname: DEFAULT_NICKNAME,
  description: '',
  avatarUrl: null,
};
type MyPageScreenProps = {
  currentProfile: ProfileInfo | null;
  profileError?: ProfileApiError | null;
  isProfileLoading?: boolean;
  onOpenEditProfile?: () => void;
  onOpenContact?: () => void;
  onOpenGuide?: () => void;
  onOpenTerms?: () => void;
  onWithdraw?: () => void;
  onLogout?: () => void;
  onLogin?: () => void;
  onRetryProfile?: () => void;
  onReauthenticate?: () => void;
  isLogoutPending?: boolean;
};

export function MyPageScreen({
  currentProfile,
  profileError,
  isProfileLoading = false,
  onOpenEditProfile,
  onOpenContact,
  onOpenGuide,
  onOpenTerms,
  onWithdraw,
  onLogout,
  onLogin,
  onRetryProfile,
  onReauthenticate,
  isLogoutPending = false,
}: MyPageScreenProps) {
  // 비회원 여부는 App에서 받지 않고 세션에서 직접 읽는다.
  const isGuest = useIsGuest();
  const {button} = useScreenAnalytics('my');
  const tracked = (name: string, onPress?: () => void) =>
    onPress
      ? () => {
          button(name);
          onPress();
        }
      : undefined;
  const settingItems = [
    {label: '사용 가이드', onPress: tracked('guide', onOpenGuide)},
    {label: '약관 동의', onPress: tracked('terms', onOpenTerms)},
    {label: '문의하기', onPress: tracked('contact', onOpenContact)},
    ...(isGuest
      ? []
      : [
          {label: '회원탈퇴', onPress: tracked('withdraw', onWithdraw)},
          {
            label: isLogoutPending ? '로그아웃 중...' : '로그아웃',
            onPress: tracked('logout', onLogout),
          },
        ]),
  ];

  const user: User | null = currentProfile
    ? {
        id: currentProfile.id,
        nickname: currentProfile.nickname?.trim() || DEFAULT_NICKNAME,
        description: currentProfile.description?.trim() || '',
        avatarUrl: currentProfile.avatarUrl?.trim() || null,
      }
    : null;

  const showReauthenticateAction = profileError?.errorCode === 'PROFILE404_001';
  const isProfileUnavailable = !isGuest && !user && Boolean(profileError);
  const displayedUser = user ?? (isProfileUnavailable ? UNAVAILABLE_PROFILE : null);
  const unavailableNotice = isProfileUnavailable ? (
    <View style={styles.errorBanner}>
      <Text
        variant="body2"
        color={colors.status.danger}
        style={styles.errorBannerText}>
        잠시 후 다시 시도해주세요
      </Text>
      {onRetryProfile ? (
        <Pressable
          disabled={isProfileLoading}
          onPress={tracked('retry_profile', onRetryProfile)}
          style={({pressed}) => [
            pressed && !isProfileLoading && styles.errorBannerActionPressed,
          ]}>
          <Text variant="label" color={colors.primary[600]}>
            {isProfileLoading ? '재시도 중...' : '재시도'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  ) : null;

  return (
    <View style={styles.container}>
      {isGuest ? (
        <>
          <View style={styles.guestProfileSection}>
            <Text
              variant="body2"
              color={colors.text.secondary}
              style={styles.guestLoginMessage}>
              로그인하고 나만의 장소 보관함을 만들어보세요.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={tracked('login', onLogin)}
              style={({pressed}) => [
                styles.guestLoginButton,
                pressed && styles.guestLoginButtonPressed,
              ]}>
              <Text variant="body1Strong">로그인하기</Text>
            </Pressable>
          </View>
          <SettingList items={settingItems} />
        </>
      ) : displayedUser ? (
        <>
          <ProfileSection
            bottomContent={unavailableNotice}
            isProfileUnavailable={isProfileUnavailable}
            onPressEditProfile={
              isProfileUnavailable
                ? undefined
                : tracked('edit_profile', onOpenEditProfile)
            }
            user={displayedUser}
          />
          <SettingList items={settingItems} />
        </>
      ) : isProfileLoading ? (
        <View style={styles.stateContainer}>
          <Text variant="body1" style={styles.stateMessage}>프로필 정보를 불러오는 중이에요.</Text>
        </View>
      ) : (
        <View style={styles.stateContainer}>
          <Text variant="body1" style={styles.stateMessage}>
            {profileError?.message ?? '프로필 정보를 불러오지 못했어요.'}
          </Text>
          {showReauthenticateAction && onReauthenticate ? (
            <Pressable onPress={tracked('reauthenticate', onReauthenticate)} style={styles.primaryButton}>
              <Text variant="body1Strong">다시 로그인</Text>
            </Pressable>
          ) : profileError?.retryable && onRetryProfile ? (
            <Pressable onPress={tracked('retry_profile', onRetryProfile)} style={styles.primaryButton}>
              <Text variant="body1Strong">다시 시도</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.screen,
  },
  guestProfileSection: {
    alignItems: 'center',
    paddingVertical: 54,
    borderBottomWidth: 8,
    borderBottomColor: colors.bg.highlight,
  },
  guestLoginMessage: {
    marginHorizontal: 24,
    marginBottom: 16,
    textAlign: 'center',
  },
  guestLoginButton: {
    alignSelf: 'stretch',
    minHeight: 48,
    marginHorizontal: 24,
    borderRadius: 12,
    backgroundColor: colors.primary[300],
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestLoginButtonPressed: {
    opacity: 0.85,
  },
  stateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  stateMessage: {
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: 16,
    borderRadius: 20,
    backgroundColor: colors.primary[300],
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  errorBanner: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: colors.bg.highlight,
    marginTop: 24,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  errorBannerText: {
    flex: 1,
  },
  errorBannerActionPressed: {
    opacity: 0.7,
  },
});
