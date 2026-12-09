import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export type BottomSheetView = 'places' | 'folders';

export function BottomSheetViewToggle({
  view,
  onChangeView,
}: {
  view: BottomSheetView;
  onChangeView: (view: BottomSheetView) => void;
}) {
  return (
    <View style={styles.segment}>
      {(['places', 'folders'] as const).map(item => {
        const selected = item === view;
        return (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChangeView(item)}
            style={[styles.segmentItem, selected && styles.segmentItemSelected]}
          >
            <Text
              style={[
                styles.segmentText,
                selected && styles.segmentTextSelected,
              ]}
            >
              {item === 'places' ? '장소' : '폴더'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    marginHorizontal: 24,
    marginBottom: 8,
    padding: 3,
    borderRadius: 12,
    backgroundColor: '#EEF0FA',
  },
  segmentItem: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemSelected: {
    backgroundColor: '#ffffff',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8A8FA8',
  },
  segmentTextSelected: {
    color: '#1a1a2e',
  },
});
