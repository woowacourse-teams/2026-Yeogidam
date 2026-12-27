import {useCallback, useEffect, useState} from 'react';
import {usePostHog} from 'posthog-react-native';

import {trackActionFinished} from '../../analytics/uiEvents';
import {reportHistoryReel} from '../../entities/content/history-api';
import type {HistoryReel} from '../../entities/content/types';
import {showAlert} from '../../lib/app-alert';

type UseReelReportOptions = {
  reel: HistoryReel;
  onReported?: (reelId: string) => void;
};

/** 게시물 제보를 보내고, 이미 제보했는지와 보내는 중인지를 알려 줍니다. */
export function useReelReport({reel, onReported}: UseReelReportOptions) {
  const posthog = usePostHog();
  const [isReported, setIsReported] = useState(reel.reported === true);
  const [isReporting, setIsReporting] = useState(false);

  useEffect(() => {
    setIsReported(reel.reported === true);
  }, [reel.id, reel.reported]);

  const report = useCallback(() => {
    setIsReporting(true);
    reportHistoryReel(reel.id)
      .then(() => {
        // 히스토리 상세의 제보와 같은 이름으로 남기고 화면으로 구분합니다.
        trackActionFinished(posthog, 'history_report', 'success', {
          screen_name: 'reel_detail',
        });
        setIsReported(true);
        onReported?.(reel.id);
      })
      .catch(() => {
        trackActionFinished(posthog, 'history_report', 'failure', {
          screen_name: 'reel_detail',
        });
        showAlert('제보하지 못했어요.', '잠시 후 다시 시도해주세요.');
      })
      .finally(() => setIsReporting(false));
  }, [onReported, posthog, reel.id]);

  return {isReported, isReporting, report};
}
