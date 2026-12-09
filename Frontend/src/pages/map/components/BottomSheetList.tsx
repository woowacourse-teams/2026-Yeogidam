import React from 'react';
import {
  FlatList,
  StyleSheet,
  type FlatListProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

// 시트가 목록을 다루는 값입니다. 시트의 높이 단계·미리보기·스크롤 기억에서 나옵니다.
export type BottomSheetListControl = {
  // 접힌 높이에서는 목록 대신 시트를 끌어야 해서 스크롤을 막습니다.
  scrollEnabled: boolean;
  // 하단 탭과, 시트가 화면 아래로 가려진 높이만큼 띄우는 아래 여백입니다.
  bottomPadding: number;
  // 줄을 누르기 시작했음을 시트에 알립니다. 접힌 시트에서 줄을 눌렀을 때 시트가 펼쳐지지 않게 합니다.
  onRowPressIn: () => void;
  // 데이터가 비었을 때 보여 줄 시트의 결과 안내(불러오는 중·빈 결과)입니다.
  resultEmpty: React.ReactElement;
  // 장소 상세에서 돌아올 때 스크롤 위치를 되살리기 위한 FlatList props입니다.
  scrollMemoryProps: Pick<
    FlatListProps<unknown>,
    | 'contentOffset'
    | 'onScrollBeginDrag'
    | 'onScroll'
    | 'onScrollEndDrag'
    | 'onMomentumScrollEnd'
    | 'onContentSizeChange'
  > & { listRef?: React.Ref<FlatList<unknown>> };
};

export type BottomSheetListProps<T> = {
  data: readonly T[];
  keyExtractor: (item: T) => string;
  // onRowPressIn은 줄의 onPressIn에 걸어 시트에 알립니다.
  renderItem: (info: {
    item: T;
    index: number;
    onRowPressIn: () => void;
  }) => React.ReactElement;
  getItemLayout?: FlatListProps<T>['getItemLayout'];
  ListFooterComponent?: React.ReactElement;
  contentContainerStyle?: StyleProp<ViewStyle>;
  // 데이터가 비면 시트의 결과 안내를 보여 줍니다.
  showsResultEmpty?: boolean;
  // 시트가 정한 아래 여백 대신 쓸 값입니다.
  bottomPadding?: number;
  // 상세에서 돌아올 때 스크롤 위치를 되살릴 목록인지입니다. 한 번에 하나만 켭니다.
  remembersScroll?: boolean;
};

// 시트 안에서 스크롤되는 목록의 틀입니다. 장소 탭·폴더 탭·열린 폴더의 목록이 같이 씁니다.
// 줄 모양과 데이터는 쓰는 쪽이, 스크롤·여백·스크롤 기억은 시트가 정합니다.
export function BottomSheetList<T>({
  control,
  data,
  keyExtractor,
  renderItem,
  getItemLayout,
  ListFooterComponent,
  contentContainerStyle,
  showsResultEmpty = false,
  bottomPadding,
  remembersScroll = false,
}: BottomSheetListProps<T> & { control: BottomSheetListControl }) {
  const { listRef, ...scrollMemoryProps } = remembersScroll
    ? control.scrollMemoryProps
    : { listRef: undefined };

  return (
    <FlatList
      ref={listRef as React.Ref<FlatList<T>> | undefined}
      data={data}
      style={styles.scroll}
      contentContainerStyle={[
        contentContainerStyle,
        { paddingBottom: bottomPadding ?? control.bottomPadding },
      ]}
      keyExtractor={keyExtractor}
      getItemLayout={getItemLayout}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
      scrollEnabled={control.scrollEnabled}
      scrollEventThrottle={16}
      {...scrollMemoryProps}
      renderItem={({ item, index }) =>
        renderItem({ item, index, onRowPressIn: control.onRowPressIn })
      }
      ListEmptyComponent={showsResultEmpty ? control.resultEmpty : null}
      ListFooterComponent={ListFooterComponent}
    />
  );
}

// 시트가 만들어 Section에 건네는 함수입니다. 시트 상태를 채워 BottomSheetList를 그립니다.
export type RenderBottomSheetList = <T>(
  props: BottomSheetListProps<T>,
) => React.ReactElement;

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    minHeight: 0,
  },
});
