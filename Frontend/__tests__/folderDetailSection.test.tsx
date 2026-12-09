import React from 'react';
import {Text} from 'react-native';
import TestRenderer, {act} from 'react-test-renderer';

import type {Place} from '../src/entities/place/types';
import {FolderDetailSection} from '../src/pages/map/components/FolderDetailSection';
import type {RenderBottomSheetList} from '../src/pages/map/components/BottomSheetList';

jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
jest.mock('../src/pages/map/components/FolderMenuSection', () => ({
  FolderMenuSection: () => null,
}));
jest.mock('../src/components/place/PlaceListRow', () => ({
  PLACE_LIST_ROW_HEIGHT: 116,
  PlaceListRow: ({name, onPress}: {name: string; onPress: () => void}) => {
    const {Text: T} = require('react-native');
    return <T onPress={onPress}>{name}</T>;
  },
}));

const places = [
  {id: 'p1', name: '카페 하나'},
  {id: 'p2', name: '카페 둘'},
] as Place[];

// 시트 대신 목록 틀을 흉내 냅니다: 받은 데이터를 줄마다 그립니다.
const renderList: RenderBottomSheetList = ({data, keyExtractor, renderItem}) => (
  <>
    {data.map((item, index) => (
      <React.Fragment key={keyExtractor(item)}>
        {renderItem({item, index, onRowPressIn: () => undefined})}
      </React.Fragment>
    ))}
  </>
);

const texts = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(Text).map(node => node.props.children);

async function render(count: number, onSelectPlace = jest.fn()) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <FolderDetailSection
        folder={{id: 'f1', name: '카페 모음', color: '#F07B3F', count}}
        places={count === 0 ? [] : places}
        onSelectPlace={onSelectPlace}
        onDeleted={jest.fn()}
        renderList={renderList}
        emptyState={{kind: 'noSavedPlaces', category: null}}
        isSavedPlacesLoading={false}
        savedPlacesLoadFailed={false}
        isVisibleAreaUpdating={false}
      />,
    );
  });
  return renderer;
}

test('폴더에 장소가 있으면 장소 목록을 그리고, 누르면 몇 번째인지와 함께 알린다', async () => {
  const onSelectPlace = jest.fn();
  const renderer = await render(2, onSelectPlace);

  expect(texts(renderer)).toEqual(
    expect.arrayContaining(['카페 하나', '카페 둘']),
  );
  expect(texts(renderer)).not.toContain('폴더가 비어 있어요');

  const row = renderer.root
    .findAllByType(Text)
    .find(node => node.props.children === '카페 둘');
  act(() => row?.props.onPress());
  expect(onSelectPlace).toHaveBeenCalledWith(places[1], 2);
});

test('폴더가 비었으면 장소 목록 대신 빈 폴더 안내를 그린다', async () => {
  const renderer = await render(0);

  expect(texts(renderer)).toContain('폴더가 비어 있어요');
  expect(texts(renderer)).not.toContain('카페 하나');
});
