import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useScreenAnalytics } from '../../../analytics/uiEvents';
import type { Place } from '../../../entities/place/types';
import { FolderDetailHeader } from './FolderDetailHeader';
import {
  toFolderListItem,
  type PlaceFolder,
} from '../../../lib/usePlaceFolders';
import { FolderMenuSection } from './FolderMenuSection';
import type { SheetListControl } from './SheetList';
import { PlaceList, type PlaceResultEmptyState } from './PlaceList';

// 열린 폴더 화면을 맡습니다.
// 폴더 상단(이름·개수·⋯ 버튼)과 ⋯로 여는 폴더 메뉴를 그리고, 그 아래에 폴더의 장소 목록(PlaceList)을 그립니다.
// 폴더가 비었으면 목록 대신 빈 폴더 안내를 그립니다.
export function FolderDetailSection({
  folder,
  places,
  onSelectPlace,
  onDeleted,
  listControl,
  emptyState,
}: {
  // 열린 폴더입니다. 그릴 모양(이름 · 색 · 담긴 장소 수)은 이 Section이 만듭니다.
  folder: PlaceFolder;
  // 이 폴더에서 보여 줄 장소입니다(카테고리·검색으로 거른 뒤).
  places: readonly Place[];
  // 장소를 누르면 MapScreen이 상세를 엽니다. position은 1부터 셉니다.
  onSelectPlace: (place: Place, position: number) => void;
  // 이 폴더를 지우면 부모가 폴더를 닫을 수 있게 알립니다.
  onDeleted: (folderId: string) => void;
  // 시트 목록 틀(SheetList)에 넘길 시트 값입니다. 장소 목록에 그대로 건넵니다.
  listControl: SheetListControl;
  // 목록이 비었을 때 왜 비었는지입니다. 걸러서 비면 PlaceList가 장소 탭과 같은 안내를 보이고,
  // 불러오는 중·실패면 폴더 장소 수를 아직 몰라 빈 폴더 안내 대신 그 안내를 보입니다.
  emptyState: PlaceResultEmptyState;
}) {
  const analytics = useScreenAnalytics('map');
  const item = toFolderListItem(folder);
  // 🤝 FolderDetailHeader(⋯로 메뉴 엶) · FolderMenuSection(메뉴 열림)
  // — ⋯ 버튼은 FolderDetailHeader 안에 있지만 메뉴는 그 밖에 형제로 뜬다. 둘을 함께 그리는 이 Section이
  //   가장 가까운 공통 부모라 여기에 둔다. (전에는 MapScreen의 folderActionId였다)
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // 폴더가 비었는지는 이 Section이 정합니다. 단, 불러오는 중·실패면 개수를 아직 몰라 비었다고 하지 않습니다.
  const isFolderEmpty =
    item.count === 0 &&
    emptyState.kind !== 'loading' &&
    emptyState.kind !== 'loadFailed';

  return (
    <>
      <FolderDetailHeader
        name={item.name}
        color={item.color}
        count={item.count}
        onMore={() => {
          analytics.button('folder_actions');
          setIsMenuOpen(true);
        }}
      />
      <FolderMenuSection
        folder={isMenuOpen ? item : null}
        onClose={() => setIsMenuOpen(false)}
        onDeleted={onDeleted}
      />
      {isFolderEmpty ? (
        <View style={styles.empty}>
          <Image
            source={require('../../../assets/illustrations/dami-empty-box-small-cropped.png')}
            style={styles.emptyIllustration}
          />
          <Text style={styles.emptyTitle}>폴더가 비어 있어요</Text>
          <Text style={styles.emptyHint}>
            장소 상세의 더보기에서 이 폴더에 담을 수 있어요.
          </Text>
        </View>
      ) : (
        <PlaceList
          places={places}
          onSelectPlace={onSelectPlace}
          listControl={listControl}
          emptyState={emptyState}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // 전에 장소 목록의 빈 칸 안에 있을 때와 같은 자리에 오도록 맞춘 여백입니다.
  // (목록 좌우 여백 13 + 빈 칸 좌우 여백 16, 빈 칸 위 여백 12)
  empty: {
    alignItems: 'center',
    gap: 14,
    paddingTop: 12,
    paddingHorizontal: 29,
  },
  // 바텀시트 장소 목록의 '아직 저장한 장소가 없어요'와 같은 크기·위치 보정입니다.
  emptyIllustration: {
    width: 132,
    height: 96,
    transform: [{ translateX: -8 }],
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  emptyHint: {
    fontSize: 14,
    color: '#8a8fa8',
  },
});
