/**
 * 여기담 디자인 토큰.
 *
 * 원본: Figma「화면 명세_여기담」> 여기담 Design System
 *   - Foundations / Color / 최종
 *   - Foundations / Typography / 표준 추천안
 *
 * 키 경로는 Figma 변수 이름과 1:1로 맞춘다. (예: `text/secondary` → colors.text.secondary)
 * 값을 바꿀 때는 Figma를 먼저 바꾸고 여기를 따라 바꾼다.
 * 간격·radius는 Figma에 아직 정의되지 않아 두지 않는다.
 */
import type { TextStyle } from 'react-native';

// 다른 색 토큰이 같은 값을 쓸 때 이 단계를 참조하도록 먼저 선언한다.
const primary = {
  50: '#F3F5FF',
  100: '#E5EAFF',
  200: '#CFD9FF',
  300: '#B8C6FE',
  400: '#A3B4FE',
  /** 브랜드 기준색. 흰 배경 대비 2.39라 글자색으로 쓰지 않는다. */
  500: '#8FA2FF',
  /** 600부터 흰 배경 위 글자·아이콘에 쓸 수 있다 (대비 4.5 이상). */
  600: '#5E6ECB',
  700: '#4A57AC',
  800: '#39448A',
  900: '#272F65',
} as const;

export const colors = {
  primary,
  bg: {
    /** 화면 전체 배경 */
    screen: '#FAFAFA',
    /** 연보라 강조 카드 (다시 불러오기·릴 카드) */
    highlight: '#F3F4FB',
    /** 보기 전환 토글 바탕 */
    toggle: '#EEF0FB',
  },
  text: {
    /** 제목·장소 이름·선택된 탭 */
    primary: '#2C2C2C',
    /** 설명 문장·안내문구·모달 본문 */
    secondary: '#666B79',
    /** 인스타 아이디·날짜·주소·선택 안 된 탭 */
    tertiary: '#8E8E93',
    /** 검색 placeholder·비활성 글자 */
    placeholder: '#A9A9AE',
    /** 색 배경 위 글자 */
    inverse: '#FFFFFF',
  },
  border: {
    /** 로그인 입력·소셜 버튼 */
    default: '#E4E4E7',
    /** 로그인 하단 구분 글자 */
    strong: '#D1D1D6',
  },
  overlay: {
    /** 모달 딤 (52%) */
    dim: 'rgba(0, 0, 0, 0.52)',
  },
  status: {
    /** 오류 */
    danger: '#E5484D',
    success: {
      /** 최근 공유 성공 (링) */
      ring: primary[500],
      /** 최근 공유 성공 (마커·글씨) */
      marker: primary[600],
    },
    fail: {
      /** 최근 공유 실패 (링) */
      ring: '#D6D6D6',
      /** 최근 공유 실패 (마커) */
      marker: '#D6D6D6',
    },
  },
  /** 보관함 폴더·지도 핀 색 */
  folder: {
    red: '#FF8A80',
    orange: '#FFB74D',
    yellow: '#F2C94C',
    green: '#81C784',
    teal: '#4DB6AC',
    purple: '#BA68C8',
    pink: '#F06292',
  },
} as const;

export const fontWeight = {
  /** 본문·캡션 */
  regular: '400',
  /** 라벨·탭 */
  medium: '500',
  /** 소제목·강조 */
  semibold: '600',
  /** 큰 제목 */
  bold: '700',
} as const satisfies Record<string, TextStyle['fontWeight']>;

type TypographyToken = Pick<
  TextStyle,
  'fontSize' | 'lineHeight' | 'fontWeight' | 'letterSpacing'
>;

/**
 * 크기 / 줄높이 / 굵기 / 자간.
 * Figma 자간(%)은 RN에서 px로 넣어야 해서 fontSize × 비율로 환산했다.
 */
export const typography = {
  /** 28/38·700·-2% — 온보딩·큰 화면 제목 */
  title1: {
    fontSize: 28,
    lineHeight: 38,
    fontWeight: fontWeight.bold,
    letterSpacing: -0.56,
  },
  /** 24/32·700·-2% — 화면 제목 */
  title2: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: fontWeight.bold,
    letterSpacing: -0.48,
  },
  /** 20/28·600·-1% — 섹션 제목·모달 제목 */
  title3: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.2,
  },
  /** 18/26·600·-1% — 카드 제목·장소 이름 */
  headline: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.18,
  },
  /** 16/24·400 — 본문 기본 */
  body1: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  /** 16/24·600 — 강조 본문·주 버튼 */
  body1Strong: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0,
  },
  /** 14/20·400 — 보조 본문·목록 설명 */
  body2: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  /** 14/20·500 — 칩·보조 버튼·탭 */
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: fontWeight.medium,
    letterSpacing: 0,
  },
  /** 12/16·400 — 거리·날짜 등 메타 정보 */
  caption1: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  /** 11/14·500 — 하단 탭 라벨·배지 전용 */
  caption2: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: fontWeight.medium,
    letterSpacing: 0,
  },
} as const satisfies Record<string, TypographyToken>;

export type ColorTokens = typeof colors;
export type TypographyVariant = keyof typeof typography;
