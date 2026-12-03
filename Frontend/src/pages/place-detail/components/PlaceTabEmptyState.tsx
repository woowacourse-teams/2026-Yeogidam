import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Text } from '@design-system/Text';

type PlaceTabEmptyStateProps = {
  message: string;
};

export function PlaceTabEmptyState({ message }: PlaceTabEmptyStateProps) {
  return (
    <View style={styles.container}>
      <Image
        source={require('../../../assets/illustrations/dami-looking-around-cropped.png')}
        style={styles.illustration}
      />
      <Text variant="body1Strong" style={styles.message}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 80,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  illustration: {
    width: 92,
    height: 80,
    marginTop: 16,
    marginBottom: 12,
  },
  message: {
    textAlign: 'center',
  },
});
