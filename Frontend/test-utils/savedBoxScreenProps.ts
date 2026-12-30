import type {ComponentProps} from 'react';

import type {SavedBoxScreen} from '../src/pages/saved-box/SavedBoxScreen';

function noop() {}

/** 테스트가 보지 않는 보관함 props를 채웁니다. 볼 props만 뒤에 따로 넘깁니다. */
export const savedBoxScreenProps: ComponentProps<typeof SavedBoxScreen> = {
  isActive: true,
  onNestedBackStateChange: noop,
  onEditModeChange: noop,
  onOpenDetail: noop,
  onOpenReel: noop,
  onOpenFailedReel: noop,
  onOpenHistory: noop,
  onOpenGuide: noop,
  onAuthenticationRequired: noop,
};
