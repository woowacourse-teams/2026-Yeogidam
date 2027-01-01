import {useCallback, useState} from 'react';
import {usePostHog} from 'posthog-react-native';

import {trackActionFinished} from '../../../analytics/uiEvents';
import {reportHistoryReel} from '../../../entities/content/history-api';
import {markReelReported, useIsReelReported} from '../../../entities/content/reportedReelStore';
import type {HistoryReel} from '../../../entities/content/types';
import {showAlert} from '../../../lib/app-alert';

/** 게시물 제보를 보내고, 이미 제보했는지와 보내는 중인지를 알려 줍니다. */
export function useReelReport(reel: HistoryReel) {
  const posthog = usePostHog();
  const isReported = useIsReelReported(reel);
  const [isReporting, setIsReporting] = useState(false);

  const report = useCallback(() => {
    setIsReporting(true);
    reportHistoryReel(reel.id)
      .then(() => {
        // 히스토리 상세의 제보와 같은 이름으로 남기고 화면으로 구분합니다.
        trackActionFinished(posthog, 'history_report', 'success', {
          screen_name: 'reel_detail',
        });
        markReelReported(reel.id);
      })
      .catch(() => {
        trackActionFinished(posthog, 'history_report', 'failure', {
          screen_name: 'reel_detail',
        });
        showAlert('제보하지 못했어요.', '잠시 후 다시 시도해주세요.');
      })
      .finally(() => setIsReporting(false));
  }, [posthog, reel.id]);

  return {isReported, isReporting, report};
}
