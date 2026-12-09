import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { FolderDetailHeader } from './FolderDetailHeader';
import type { FolderListItem } from './FolderListSection';
import { FolderMenuSection } from './FolderMenuSection';

// 열린 폴더 화면을 맡습니다.
// 폴더 상단(이름·개수·⋯ 버튼)과 ⋯로 여는 폴더 메뉴를 그리고, 그 아래에 시트가 만든 장소 목록을 children으로 받아 놓습니다.
// 폴더가 비었으면 목록 대신 빈 폴더 안내를 그립니다.
// 장소 목록의 끌기·스크롤 처리는 시트에 묶여 있어 시트가 다 만든 목록을 넣어 줍니다.
export function FolderDetailSection({
  folder,
  onDeleted,
  children,
}: {
  // 열린 폴더입니다. count는 지도에 보이는(좌표 있는) 장소 수입니다.
  folder: FolderListItem;
  // 이 폴더를 지우면 부모가 폴더를 닫을 수 있게 알립니다.
  onDeleted: (folderId: string) => void;
  // 이 폴더의 장소 목록입니다.
  children: React.ReactNode;
}) {
  const analytics = useScreenAnalytics('map');
  // 🤝 FolderDetailHeader(⋯로 메뉴 엶) · FolderMenuSection(메뉴 열림)
  // — ⋯ 버튼은 FolderDetailHeader 안에 있지만 메뉴는 그 밖에 형제로 뜬다. 둘을 함께 그리는 이 Section이
  //   가장 가까운 공통 부모라 여기에 둔다. (전에는 MapScreen의 folderActionId였다)
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <>
      <FolderDetailHeader
        name={folder.name}
        color={folder.color}
        count={folder.count}
        onMore={() => {
          analytics.button('folder_actions');
          setIsMenuOpen(true);
        }}
      />
      <FolderMenuSection
        folder={isMenuOpen ? folder : null}
        onClose={() => setIsMenuOpen(false)}
        onDeleted={onDeleted}
      />
      {folder.count === 0 ? (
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
        children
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
  // 결과 시트의 '아직 저장한 장소가 없어요'와 같은 크기·위치 보정입니다.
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
