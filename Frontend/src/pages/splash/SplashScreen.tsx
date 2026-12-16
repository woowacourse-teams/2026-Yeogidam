import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useHotUpdaterStore } from '@hot-updater/react-native';
import YeogidamLogoLockup from '../../assets/illustrations/yeogidam-logo-lockup.svg';

/**
 * 원본: Figma「화면 명세_여기담」> S1 · 미니멀(60121:9196), S1 · 로딩바 (OTA 업데이트)(60121:9199)
 * 1290×2796(@3x) 프레임이라 Figma 값을 3으로 나눠 pt로 옮겼다.
 * 로고 묶음 SVG에는 워드마크와 소개 문구가 글자 모양(path)으로 들어 있어 Noto Sans KR 없이도 같게 보인다.
 */
export const SPLASH_BACKGROUND_COLOR = '#F9F9FF';

export function SplashScreen({ isOtaUpdating = false }: { isOtaUpdating?: boolean }) {
  return (
    <View style={styles.container}>
      <YeogidamLogoLockup width={LOGO_WIDTH} height={LOGO_HEIGHT} />

      {isOtaUpdating ? (
        <View style={styles.loader}>
          <OtaDownloadProgress />
        </View>
      ) : (
        <Text style={styles.brand}>YEOGIDAM</Text>
      )}
    </View>
  );
}

/** 강제 OTA 업데이트를 받는 동안만 그린다. 진행률이 바뀔 때 스플래시의 이 부분만 다시 그린다. */
function OtaDownloadProgress() {
  const progress = useHotUpdaterStore(state => state.progress);
  const percent = Math.round(progress * 100);

  return (
    <>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel="새 버전 받는 중"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={styles.progressTrack}
      >
        <View style={[styles.progressBar, { width: `${percent}%` }]} />
      </View>
      <View style={styles.progressTextRow}>
        <Text style={styles.progressLabel}>새 버전을 받고 있어요</Text>
        <Text style={styles.progressPercent}>{percent}%</Text>
      </View>
    </>
  );
}

const LOGO_WIDTH = 511 / 3;
const LOGO_HEIGHT = 708 / 3;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SPLASH_BACKGROUND_COLOR,
  },
  brand: {
    position: 'absolute',
    bottom: 50,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 4,
    color: '#6E74C4',
  },
  loader: {
    position: 'absolute',
    bottom: 128,
    alignItems: 'center',
    gap: 9,
  },
  progressTrack: {
    width: 160,
    height: 5,
    borderRadius: 2.5,
    overflow: 'hidden',
    backgroundColor: '#E3E5FF',
  },
  progressBar: {
    height: '100%',
    borderRadius: 2.5,
    backgroundColor: '#5962E8',
  },
  progressTextRow: {
    flexDirection: 'row',
    gap: 5,
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: -0.17,
    color: '#5E6172',
  },
  progressPercent: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.17,
    color: '#5E6172',
  },
});
