import React, { useState } from 'react';

import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { FolderDetailHeader } from './FolderDetailHeader';
import type { FolderListItem } from './FolderListSection';
import { FolderMenuSection } from './FolderMenuSection';

// 열린 폴더 화면을 맡습니다.
// 지금은 폴더 머리와 ⋯로 여는 폴더 메뉴까지 맡고, #765에서 장소 목록과 빈 폴더 안내도 이 안으로 들어옵니다.
export function FolderDetailSection({
  folder,
  onDeleted,
}: {
  // 열린 폴더입니다. count는 지도에 보이는(좌표 있는) 장소 수입니다.
  folder: FolderListItem;
  // 이 폴더를 지우면 부모가 폴더를 닫을 수 있게 알립니다.
  onDeleted: (folderId: string) => void;
}) {
  const analytics = useScreenAnalytics('map');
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
    </>
  );
}
