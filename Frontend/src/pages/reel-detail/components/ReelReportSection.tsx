import React, {useCallback, useEffect, useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';
import {usePostHog} from 'posthog-react-native';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {trackActionFinished} from '../../../analytics/uiEvents';
import {reportHistoryReel} from '../../../entities/content/history-api';
import type {HistoryReel} from '../../../entities/content/types';
import {showAlert} from '../../../lib/app-alert';

type ReelReportSectionProps = {
  reel: HistoryReel;
  /**
   * 제보 영역을 보일지. 장소를 다시 불러오는 동안에도 제보 상태가 남도록 이 컴포넌트는 늘 그려 두고,
   * 보이지 않을 때만 아무것도 그리지 않습니다.
   */
  visible: boolean;
  onReported?: (reelId: string) => void;
  trackButton: (buttonName: string) => void;
  trackModal: (modalName: string) => void;
};

/** 장소 목록 아래 "장소가 빠졌거나 잘못 찾았나요?" 제보 영역. 확인창을 띄우고 제보를 보냅니다. */
export function ReelReportSection({
  reel,
  visible,
  onReported,
  trackButton,
  trackModal,
}: ReelReportSectionProps) {
  const posthog = usePostHog();
  const [isReported, setIsReported] = useState(reel.reported === true);
  const [isReporting, setIsReporting] = useState(false);

  useEffect(() => {
    setIsReported(reel.reported === true);
  }, [reel.id, reel.reported]);

  const confirmReport = useCallback(() => {
    if (isReported || isReporting) return;
    trackButton('report');
    trackModal('report_confirm');
    showAlert('제보할까요?', '', [
      {
        text: '취소',
        style: 'cancel',
        onPress: () => trackButton('report_confirm_cancel'),
      },
      {
        text: '확인',
        onPress: () => {
          trackButton('report_confirm_ok');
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
        },
      },
    ]);
  }, [isReported, isReporting, onReported, posthog, reel.id, trackButton, trackModal]);

  if (!visible) {
    return null;
  }

  return (
    <View style={styles.reportSection}>
      {/* 안내 문구는 제보 버튼 label에 합쳐 한 번에 읽히게 하고, 따로는 읽지 않습니다. */}
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        variant="body2Strong"
        color={colors.text.placeholder}
        style={styles.reportHint}>
        장소가 빠졌거나 잘못 찾았나요?
      </Text>
      <Pressable
        accessibilityLabel={
          isReported ? '제보 완료' : '장소가 빠졌거나 잘못 찾았다면 제보하기'
        }
        accessibilityRole="button"
        disabled={isReported || isReporting}
        onPress={confirmReport}
        style={styles.reportButton}>
        <MaterialIcons
          color={isReported ? colors.text.placeholder : colors.primary[600]}
          name="outlined-flag"
          size={23}
        />
        <Text
          variant="headline"
          color={isReported ? colors.text.placeholder : colors.primary[600]}>
          {isReported ? '제보 완료' : '제보하기'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  reportSection: {
    alignItems: 'center',
    paddingTop: 48,
    paddingBottom: 52,
  },
  reportHint: {
    textAlign: 'center',
  },
  reportButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 16,
  },
});
