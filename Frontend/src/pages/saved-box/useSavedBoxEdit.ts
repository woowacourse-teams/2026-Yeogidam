import { useCallback, useEffect, useRef, useState } from 'react';

import { useScreenAnalytics } from '../../analytics/uiEvents';
import { announce } from '../../lib/accessibility';
import type { SavedLibraryView } from './components/SavedPlacesViewToggle';

// 편집 동작마다 탭별로 보내는 분석 이벤트 이름과 스크린 리더 안내입니다.
const EDIT_EVENTS = {
  places: {
    start: 'edit_start',
    cancel: 'edit_cancel',
    longPress: 'edit_long_press',
    toggle: 'toggle_place_selection',
    announceStart:
      '편집 모드. 북마크를 해제할 장소를 두 번 탭해 고른 뒤 화면 아래 북마크 해제 버튼을 눌러요',
  },
  posts: {
    start: 'post_edit_start',
    cancel: 'post_edit_cancel',
    longPress: 'post_edit_long_press',
    toggle: 'toggle_post_selection',
    announceStart:
      '편집 모드. 삭제할 게시물을 두 번 탭해 고른 뒤 화면 아래 삭제하기 버튼을 눌러요',
  },
} as const;

type UseSavedBoxEditOptions = {
  /** 지금 탭입니다. 탭을 바꾸면 편집을 끝내므로, 편집하는 것은 늘 지금 탭의 항목입니다. */
  libraryView: SavedLibraryView;
  /** 편집을 시작하거나 끝낼 때 부릅니다. */
  onEditModeChange?: (isEditing: boolean) => void;
};

/** 보관함 편집을 시작하고 끝내고, 지울 장소나 게시물을 고릅니다. */
export function useSavedBoxEdit({
  libraryView,
  onEditModeChange,
}: UseSavedBoxEditOptions) {
  const analytics = useScreenAnalytics('saved');
  const [isEditing, setIsEditing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    return () => onEditModeChange?.(false);
  }, [onEditModeChange]);

  // 편집 모드에 들어가고 나올 때 스크린 리더로 알려 줍니다. 화면 모양만 바뀌어서 알 수 없었어요.
  const wasEditingRef = useRef(isEditing);
  useEffect(() => {
    if (wasEditingRef.current === isEditing) return;
    wasEditingRef.current = isEditing;
    if (!isEditing) {
      announce('편집을 마쳤어요');
      return;
    }
    announce(EDIT_EVENTS[libraryView].announceStart);
  }, [isEditing, libraryView]);

  // changeEditing과 toggleEditing은 SavedBoxScreen의 뒤로가기 effect가 의존해, 렌더마다 새로 만들면 편집 중에 effect가 계속 다시 실행됩니다.
  /** 편집을 시작하거나 끝냅니다. 어느 쪽이든 고른 항목을 비웁니다. */
  const changeEditing = useCallback(
    (next: boolean) => {
      setIsEditing(next);
      setSelectedIds(new Set());
      onEditModeChange?.(next);
    },
    [onEditModeChange],
  );

  /** 편집 버튼과 취소 버튼을 눌렀을 때 부릅니다. */
  const toggleEditing = useCallback(() => {
    const next = !isEditing;
    const events = EDIT_EVENTS[libraryView];
    analytics.button(next ? events.start : events.cancel);
    changeEditing(next);
  }, [analytics, changeEditing, isEditing, libraryView]);

  /** 장소나 게시물을 길게 눌렀을 때 부릅니다. */
  const startEditingByLongPress = () => {
    analytics.button(EDIT_EVENTS[libraryView].longPress);
    changeEditing(true);
  };

  /** 버튼을 누르지 않고 편집을 끝냅니다(탭을 바꾸거나 고른 항목을 지웠을 때). */
  const finishEditing = () => changeEditing(false);

  const toggleSelection = (id: string) => {
    analytics.button(EDIT_EVENTS[libraryView].toggle);
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return {
    isEditing,
    selectedIds,
    toggleEditing,
    startEditingByLongPress,
    finishEditing,
    toggleSelection,
  };
}
