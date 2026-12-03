import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';

import type {SavedPlacesApiError} from '../../../entities/info/types';

type SavedPlacesErrorStateProps = {
  error: SavedPlacesApiError;
  onRetry: () => void;
};

export function SavedPlacesErrorState({error, onRetry}: SavedPlacesErrorStateProps) {
  return (
    <View style={styles.content}>
      <Text style={styles.message}>{error.message}</Text>
      {error.retryable ? (
        <Pressable onPress={onRetry} style={styles.button}>
          <Text variant="body1Strong">다시 시도</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  message: {textAlign: 'center'},
  button: {marginTop: 16, borderRadius: 20, backgroundColor: colors.primary[300], paddingHorizontal: 20, paddingVertical: 11},
});
