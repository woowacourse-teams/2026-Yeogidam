import React from 'react';
import {Text} from 'react-native';
import TestRenderer, {act} from 'react-test-renderer';

import {FolderDetailSection} from '../src/pages/map/components/FolderDetailSection';

jest.mock('posthog-react-native', () => ({usePostHog: () => null}));
jest.mock('../src/pages/map/components/FolderMenuSection', () => ({
  FolderMenuSection: () => null,
}));

const texts = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(Text).map(node => node.props.children);

async function render(count: number) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <FolderDetailSection
        folder={{id: 'f1', name: '카페 모음', color: '#F07B3F', count}}
        onDeleted={jest.fn()}>
        <Text>장소 목록</Text>
      </FolderDetailSection>,
    );
  });
  return renderer;
}

test('폴더에 장소가 있으면 시트가 넣어 준 장소 목록을 그린다', async () => {
  const renderer = await render(2);

  expect(texts(renderer)).toContain('장소 목록');
  expect(texts(renderer)).not.toContain('폴더가 비어 있어요');
});

test('폴더가 비었으면 장소 목록 대신 빈 폴더 안내를 그린다', async () => {
  const renderer = await render(0);

  expect(texts(renderer)).toContain('폴더가 비어 있어요');
  expect(texts(renderer)).not.toContain('장소 목록');
});
