import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

type MapMessageProps = {
  message: string;
  top: number;
  onClose: () => void;
};

// 지도 위에 뜨는 안내입니다. 누르면 닫힙니다.
export function MapMessage({ message, top, onClose }: MapMessageProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="안내 닫기"
      onPress={onClose}
      style={[styles.container, { top }]}
    >
      <Text style={styles.text}>{message}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 24,
    right: 24,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(32, 33, 36, 0.9)',
  },
  text: {
    color: '#ffffff',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});
