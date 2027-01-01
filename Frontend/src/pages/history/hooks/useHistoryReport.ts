import {useEffect, useState} from 'react';
import {usePostHog} from 'posthog-react-native';

import {trackActionFinished} from '../../../analytics/uiEvents';
import {reportHistoryReel} from '../../../entities/content/history-api';
import type {HistoryReel} from '../../../entities/content/types';
import {showAlert} from '../../../lib/app-alert';

/** 실패한 공유를 제보한다. 응답을 기다리지 않고 제보한 것으로 바꾸고, 실패하면 되돌린다. */
export function useHistoryReport(reel: HistoryReel, onReported: (reelId: string) => void) {
  const posthog = usePostHog();
  const [reported, setReported] = useState(reel.reported === true);
  useEffect(() => {
    setReported(reel.reported === true);
  }, [reel.id, reel.reported]);

  const report = () => {
    setReported(true);
    reportHistoryReel(reel.id)
      .then(() => {
        onReported(reel.id);
        trackActionFinished(posthog, 'history_report', 'success');
      })
      .catch(() => {
        trackActionFinished(posthog, 'history_report', 'failure');
        setReported(false);
        showAlert('제보하지 못했어요', '잠시 후 다시 시도해주세요.');
      });
  };

  return {reported, report};
}
