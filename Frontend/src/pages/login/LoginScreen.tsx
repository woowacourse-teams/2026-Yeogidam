import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {useScreenAnalytics} from '../../analytics/uiEvents';
import {AuthScaffold} from './components/AuthScaffold';
import type {NormalizedAuthError} from '../../lib/auth/errors';

type LoginScreenProps = {
  isAppleLoginAvailable: boolean;
  onOpenContact: () => void;
  onOpenTerms: () => void;
  onContinueWithApple: () => void;
  onContinueWithKakao: () => void;
  onContinueWithGoogle: () => void;
  socialLoginError: NormalizedAuthError | null;
  pendingSocialProvider: 'apple' | 'kakao' | 'google' | null;
  onClose?: () => void;
  /** 로그인 없이 비회원으로 둘러보기. */
  onBrowseAsGuest?: () => void;
};

type SocialButton =
  | {
      label: string;
      imageSource: ReturnType<typeof require>;
      variant: 'kakao' | 'google';
    }
  | {
      label: string;
      icon: 'apple';
      variant: 'apple';
    };

const socialButtons: SocialButton[] = [
  {
    label: '카카오로 계속하기',
    imageSource: require('../../assets/icons/kakao-logo.png'),
    variant: 'kakao' as const,
  },
  {
    label: 'Apple로 계속하기',
    icon: 'apple',
    variant: 'apple' as const,
  },
  {
    label: 'Google로 계속하기',
    imageSource: require('../../assets/icons/google-logo.jpg'),
    variant: 'google' as const,
  },
];

const footerLinks = ['약관 동의', '문의하기'] as const;
type FooterLink = (typeof footerLinks)[number];

export function LoginScreen({
  isAppleLoginAvailable,
  onOpenContact,
  onOpenTerms,
  onContinueWithApple,
  onContinueWithKakao,
  onContinueWithGoogle,
  socialLoginError,
  pendingSocialProvider,
  onClose,
  onBrowseAsGuest,
}: LoginScreenProps) {
  const {button: trackButton} = useScreenAnalytics('login');
  const isSocialLoginPending = pendingSocialProvider !== null;
  const visibleSocialButtons = isAppleLoginAvailable
    ? socialButtons
    : socialButtons.filter(button => button.variant !== 'apple');
  const footerLinkActions: Record<FooterLink, () => void> = {
    '약관 동의': () => {
      trackButton('terms');
      onOpenTerms();
    },
    문의하기: () => {
      trackButton('contact');
      onOpenContact();
    },
  };
  const socialButtonActions = {
    apple: onContinueWithApple,
    kakao: onContinueWithKakao,
    google: onContinueWithGoogle,
  } as const;

  return (
    <AuthScaffold screenName="login" onBack={onClose} contentStyle={styles.main}>
      <View style={styles.buttonList}>
        {visibleSocialButtons.map(button => (
          <Pressable
            key={button.label}
            disabled={
              button.variant === 'apple'
                ? !isAppleLoginAvailable || isSocialLoginPending
                : isSocialLoginPending
            }
            onPress={
              button.variant === 'apple' && !isAppleLoginAvailable
                ? undefined
                : socialButtonActions[button.variant]
            }
            style={({pressed}) => [
              styles.socialButton,
              styles[`${button.variant}Button`],
              ((button.variant === 'apple' && !isAppleLoginAvailable) ||
                isSocialLoginPending) &&
                styles.disabledButton,
              pressed && styles.pressed,
            ]}>
            <View style={[styles.iconWrap, styles[`${button.variant}IconWrap`]]}>
              {'imageSource' in button ? (
                <Image source={button.imageSource} style={styles.socialIconImage} />
              ) : (
                <MaterialIcons color={colors.text.primary} name={button.icon} size={24} />
              )}
            </View>
            <Text
              variant="body1Strong"
              color={
                button.variant === 'kakao' ? KAKAO_LABEL_COLOR : colors.text.primary
              }>
              {button.label}
            </Text>
            {button.variant === pendingSocialProvider ? (
              <View style={styles.loadingIndicator}>
                <ActivityIndicator color={colors.text.primary} size="small" />
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>

      {onBrowseAsGuest ? (
        <Pressable
          accessibilityRole="button"
          disabled={isSocialLoginPending}
          hitSlop={8}
          onPress={() => {
            trackButton('browse_as_guest');
            onBrowseAsGuest();
          }}
          style={({pressed}) => [styles.browseButton, pressed && styles.pressed]}>
          <Text
            variant="body2"
            color={colors.text.secondary}
            style={styles.browseText}>
            로그인 없이 둘러보기
          </Text>
        </Pressable>
      ) : null}

      {socialLoginError ? (
        <View style={styles.errorBox}>
          <Text variant="body2Strong" color={colors.status.danger}>
            {socialLoginError.message}
          </Text>
          {socialLoginError.retryable ? (
            <Text variant="body2" color={colors.status.danger}>
              로그인 버튼을 다시 눌러 재시도해주세요.
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.footer}>
        <View style={styles.linkRow}>
          {footerLinks.map((label, index) => (
            <React.Fragment key={label}>
              {index > 0 ? (
                <Text variant="body2" color={colors.border.strong}>
                  |
                </Text>
              ) : null}
              <Pressable hitSlop={8} onPress={footerLinkActions[label]}>
                <Text variant="body2Strong" color={colors.text.secondary}>
                  {label}
                </Text>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      </View>
    </AuthScaffold>
  );
}

// 카카오 로그인 버튼 가이드의 글자색(도메인 값, README 공통 규칙 3).
// eslint-disable-next-line no-restricted-syntax
const KAKAO_LABEL_COLOR = '#191919';

const styles = StyleSheet.create({
  main: {
    marginTop: 96,
  },
  buttonList: {
    gap: 14,
  },
  browseButton: {
    alignSelf: 'center',
    marginTop: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  browseText: {
    textDecorationLine: 'underline',
  },
  socialButton: {
    height: 54,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    paddingHorizontal: 16,
  },
  kakaoButton: {
    // 카카오 로그인 버튼 가이드의 브랜드 색이라 디자인 토큰이 아닌 도메인 값입니다(README 공통 규칙 3).
    // eslint-disable-next-line no-restricted-syntax
    backgroundColor: '#fee500',
  },
  appleButton: {
    backgroundColor: colors.bg.screen,
    borderWidth: 1,
    borderColor: colors.border.default,
  },
  googleButton: {
    backgroundColor: colors.bg.screen,
    borderWidth: 1,
    borderColor: colors.border.default,
  },
  iconWrap: {
    position: 'absolute',
    left: 20,
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  socialIconImage: {
    width: 24,
    height: 24,
    resizeMode: 'contain',
  },
  kakaoIconWrap: {
    backgroundColor: 'transparent',
  },
  appleIconWrap: {
    backgroundColor: 'transparent',
  },
  googleIconWrap: {
    backgroundColor: 'transparent',
  },
  footer: {
    alignItems: 'center',
    marginTop: 18,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  pressed: {
    opacity: 0.78,
  },
  disabledButton: {
    opacity: 0.45,
  },
  loadingIndicator: {
    position: 'absolute',
    right: 20,
  },
  errorBox: {
    marginTop: 18,
    borderRadius: 16,
    backgroundColor: colors.bg.highlight,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 4,
  },
});
