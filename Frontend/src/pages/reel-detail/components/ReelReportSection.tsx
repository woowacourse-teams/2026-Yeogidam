import React, {useCallback} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {MaterialIcons} from '@react-native-vector-icons/material-icons/static';

import {Text} from '@design-system/Text';
import {colors} from '@design-system/tokens';
import {useScreenAnalytics} from '../../../analytics/uiEvents';
import type {HistoryReel} from '../../../entities/content/types';
import {showAlert} from '../../../lib/app-alert';
import {useReelReport} from '../hooks/useReelReport';

type ReelReportSectionProps = {
  reel: HistoryReel;
};

/** 장소 목록 아래 "장소가 빠졌거나 잘못 찾았나요?" 제보 영역. 확인창을 띄우고 제보를 보냅니다. */
export function ReelReportSection({reel}: ReelReportSectionProps) {
  const analytics = useScreenAnalytics('reel_detail');
  const {isReported, isReporting, report} = useReelReport(reel);

  const confirmReport = useCallback(() => {
    if (isReported || isReporting) return;
    analytics.button('report');
    analytics.modal('report_confirm');
    showAlert('제보할까요?', '', [
      {
        text: '취소',
        style: 'cancel',
        onPress: () => analytics.button('report_confirm_cancel'),
      },
      {
        text: '확인',
        onPress: () => {
          analytics.button('report_confirm_ok');
          report();
        },
      },
    ]);
  }, [isReported, isReporting, report, analytics]);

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
