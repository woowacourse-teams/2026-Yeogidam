import React, { useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useScreenAnalytics } from '../../../analytics/uiEvents';
import { announce } from '../../../lib/accessibility';
import { SavedPlacesLinkDialog } from './SavedPlacesLinkDialog';

/** 화면이 링크 저장 요청을 끝내고 입력창에 돌려주는 결과입니다. */
export type SaveLinkResult =
  | {
      status: 'saved';
      /** 입력창이 닫힌 뒤 스크린 리더 포커스를 옮길 최근 공유입니다. 없으면 null입니다. */
      focusReelId: string | null;
    }
  | { status: 'failed'; message: string; requiresLogin: boolean };

type LinkDialogSectionProps = {
  /** 최근 공유 줄의 + 버튼이 열고 이 입력창이 닫으므로, 열림 여부는 화면이 갖습니다. */
  visible: boolean;
  /** 입력창을 닫습니다. 닫기 버튼 기록은 이 Section이 남깁니다. */
  onHide: () => void;
  /** 진행 카드와 공유 상태를 갱신하고 결과를 돌려줍니다. */
  onSaveLink: (value: string) => Promise<SaveLinkResult>;
  /** 방금 추가한 공유로 스크린 리더 포커스를 옮깁니다. */
  onFocusRecentShare: (reelId: string) => void;
  onRequireLogin?: () => void;
};

/**
 * 링크를 붙여 넣어 공유를 시작하는 입력창 영역입니다.
 * 입력 중인 글자·오류·저장 중 상태를 여기서만 들고 있어, 한 글자 칠 때마다 보관함 목록이 다시 그려지지 않게 합니다.
 * 빈 보관함에서도 공유 결과를 받을 수 있도록 화면 맨 바깥에 항상 마운트합니다.
 */
export function LinkDialogSection({
  visible,
  onHide,
  onSaveLink,
  onFocusRecentShare,
  onRequireLogin,
}: LinkDialogSectionProps) {
  const analytics = useScreenAnalytics('saved');
  const [linkValue, setLinkValue] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // iOS는 입력창이 다 닫히기 전에 포커스를 옮기면 VoiceOver가 닫힌 뒤 위치를 다시 정해 덮어써서, 닫힌 뒤에 옮깁니다.
  const pendingFocusReelIdRef = useRef<string | null>(null);

  const closeDialog = () => {
    if (isSubmitting) {
      return;
    }
    analytics.button('link_dialog_close');
    onHide();
    setLinkValue('');
    setLinkError(null);
  };

  const handleSubmit = async () => {
    if (isSubmitting) {
      return;
    }

    analytics.button('link_dialog_submit');
    setIsSubmitting(true);
    setLinkError(null);
    try {
      const result = await onSaveLink(linkValue);
      if (result.status === 'saved') {
        if (result.focusReelId) {
          if (Platform.OS === 'ios') {
            pendingFocusReelIdRef.current = result.focusReelId;
          } else {
            onFocusRecentShare(result.focusReelId);
          }
        }
        onHide();
        setLinkValue('');
        return;
      }
      if (result.requiresLogin) {
        onHide();
        onRequireLogin?.();
        return;
      }

      setLinkError(result.message);
      // 입력창 아래 오류 문구는 포커스가 가지 않으면 읽히지 않아 따로 알립니다.
      announce(result.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDismiss = () => {
    const reelId = pendingFocusReelIdRef.current;
    pendingFocusReelIdRef.current = null;
    if (reelId) onFocusRecentShare(reelId);
  };

  return (
    <SavedPlacesLinkDialog
      visible={visible}
      value={linkValue}
      onChangeValue={value => {
        setLinkValue(value);
        setLinkError(null);
      }}
      errorMessage={linkError}
      onClose={closeDialog}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit}
      onDismiss={handleDismiss}
    />
  );
}
