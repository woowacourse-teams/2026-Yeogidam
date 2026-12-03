import React, {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import {AuthScaffold} from './components/AuthScaffold';
import {useScreenAnalytics} from '../../analytics/uiEvents';
import {AuthTextField} from './components/AuthTextField';

type EmailLoginScreenProps = {
  onBack: () => void;
  onOpenSignup: () => void;
  onOpenTerms: () => void;
  onLogin: () => void;
};

export function EmailLoginScreen({
  onBack,
  onOpenSignup,
  onOpenTerms,
  onLogin,
}: EmailLoginScreenProps) {
  const {button} = useScreenAnalytics('email_login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <AuthScaffold
      screenName="email_login"
      description="이메일로 로그인하고 저장한 장소를 이어서 관리해보세요."
      onBack={onBack}
      title="이메일 로그인"
      contentStyle={styles.content}>
      <View style={styles.form}>
        <AuthTextField
          autoCapitalize="none"
          keyboardType="email-address"
          label="이메일"
          onChangeText={setEmail}
          placeholder="hello@yeogidam.app"
          value={email}
        />
        <AuthTextField
          label="비밀번호"
          onChangeText={setPassword}
          placeholder="비밀번호를 입력하세요"
          secureTextEntry
          value={password}
        />
      </View>

      <Pressable
        onPress={() => {
          button('submit');
          onLogin();
        }}
        style={({pressed}) => [styles.primaryButton, pressed && styles.pressed]}>
        <Text variant="body1Strong">로그인</Text>
      </Pressable>

      <View style={styles.footerRow}>
        <Text variant="body2" color={colors.text.secondary}>계정이 없으신가요?</Text>
        <Pressable
          hitSlop={8}
          onPress={() => {
            button('signup');
            onOpenSignup();
          }}>
          <Text variant="body2Strong">회원가입</Text>
        </Pressable>
        <Text variant="body2" color={colors.border.strong}>
          |
        </Text>
        <Pressable
          hitSlop={8}
          onPress={() => {
            button('terms');
            onOpenTerms();
          }}>
          <Text variant="body2Strong">약관 동의</Text>
        </Pressable>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  content: {
    marginTop: 48,
  },
  form: {
    gap: 16,
  },
  primaryButton: {
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primary[300],
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
  },
  pressed: {
    opacity: 0.8,
  },
});
