import React, {useEffect, useState} from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import type {User} from '../../../entities/user/types';

type ProfileSectionProps = {
  user: User;
  isProfileUnavailable?: boolean;
  onPressEditProfile?: () => void;
  bottomContent?: React.ReactNode;
};

export function ProfileSection({
  user,
  isProfileUnavailable = false,
  onPressEditProfile,
  bottomContent,
}: ProfileSectionProps) {
  const [hasAvatarLoadError, setHasAvatarLoadError] = useState(false);

  useEffect(() => {
    setHasAvatarLoadError(false);
  }, [user.avatarUrl]);

  const avatarInitial = user.nickname.trim().charAt(0) || '여';
  const shouldShowAvatarImage = Boolean(user.avatarUrl) && !hasAvatarLoadError;

  return (
    <View
      style={[
        styles.container,
        isProfileUnavailable && styles.unavailableContainer,
      ]}>
      <View style={styles.avatarContainer}>
        <View style={styles.avatar}>
          {shouldShowAvatarImage ? (
            <Image
              source={{uri: user.avatarUrl!}}
              style={styles.avatarImage}
              onError={() => setHasAvatarLoadError(true)}
            />
          ) : (
            <Text variant="title1" color={colors.text.inverse}>
              {avatarInitial}
            </Text>
          )}
        </View>
        {isProfileUnavailable ? (
          <View style={styles.unavailableBadge}>
            <Text variant="body1Strong" color={colors.text.inverse}>
              !
            </Text>
          </View>
        ) : null}
      </View>
      <Text variant="headline" style={styles.name}>
        {isProfileUnavailable ? '프로필을 불러오지 못했습니다.' : user.nickname}
      </Text>
      {!isProfileUnavailable && user.description ? (
        <Text
          variant="body2"
          color={colors.text.secondary}
          style={styles.description}>
          {user.description}
        </Text>
      ) : null}
      {onPressEditProfile ? (
        <Pressable
          onPress={onPressEditProfile}
          style={({pressed}) => [
            styles.editButton,
            pressed && styles.editButtonPressed,
          ]}>
          <Text variant="body1Strong">프로필 수정하기</Text>
        </Pressable>
      ) : null}
      {bottomContent}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 54,
    borderBottomWidth: 8,
    borderBottomColor: colors.bg.highlight,
  },
  unavailableContainer: {
    paddingTop: 56,
    paddingBottom: 0,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primary[100],
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  unavailableBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.text.tertiary,
    borderWidth: 2,
    borderColor: colors.bg.screen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  name: {
    marginTop: 12,
  },
  description: {
    marginTop: 6,
  },
  editButton: {
    marginTop: 18,
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 19,
    // 보조 버튼: 흰 바탕 + primary 300 테두리
    borderWidth: 1,
    borderColor: colors.primary[300],
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bg.screen,
  },
  editButtonPressed: {
    backgroundColor: colors.bg.highlight,
  },
});
