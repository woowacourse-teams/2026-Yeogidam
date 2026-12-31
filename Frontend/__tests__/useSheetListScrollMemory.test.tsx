import React from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { useSheetListScrollMemory } from '../src/pages/map/hooks/useSheetListScrollMemory';

type Memory = ReturnType<typeof useSheetListScrollMemory>;

function renderMemory() {
  const result: { current: Memory | null } = { current: null };
  function Probe() {
    result.current = useSheetListScrollMemory();
    return null;
  }
  act(() => {
    TestRenderer.create(<Probe />);
  });
  return result.current!;
}

const scrollEvent = (y: number) =>
  ({
    nativeEvent: { contentOffset: { x: 0, y } },
  } as NativeSyntheticEvent<NativeScrollEvent>);

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

test('장소를 열 때의 스크롤 위치를, 돌아와 목록 내용이 바뀌면 되살린다', () => {
  const memory = renderMemory();
  const props = memory.getScrollMemoryProps(false);
  const scrollToOffset = jest.fn();
  (props.listRef as { current: unknown }).current = { scrollToOffset };

  props.onScrollBeginDrag?.(scrollEvent(0));
  props.onScroll?.(scrollEvent(240));
  props.onScrollEndDrag?.(scrollEvent(240));
  memory.rememberBeforeOpen();
  // 상세를 여는 동안 지도 범위가 바뀌어 목록이 처음으로 돌아간 것처럼 0이 들어와도 무시합니다.
  props.onScroll?.(scrollEvent(0));
  props.onContentSizeChange?.(0, 1000);
  jest.runAllTimers();

  expect(scrollToOffset).toHaveBeenCalledWith({ offset: 240, animated: false });
});

test('폴더 상세 뒤에 비친 목록은 기억한 위치만 보여 주고 기록하지 않는다', () => {
  const memory = renderMemory();
  memory.getScrollMemoryProps(false).onScroll?.(scrollEvent(120));
  const preview = memory.getScrollMemoryProps(true);

  expect(preview.listRef).toBeUndefined();
  expect(preview.contentOffset).toEqual({ x: 0, y: 120 });
  preview.onScroll?.(scrollEvent(500));
  expect(memory.getScrollMemoryProps(true).contentOffset).toEqual({
    x: 0,
    y: 120,
  });
});
