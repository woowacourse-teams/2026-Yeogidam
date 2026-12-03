/**
 * 여기담 디자인 토큰.
 *
 * 원본: Figma「화면 명세_여기담」> 여기담 Design System
 *   - Foundations / Color / 최종
 *   - Foundations / Typography / 표준 추천안
 *
 * 키 경로는 Figma 변수 이름과 1:1로 맞춘다. (예: `text/secondary` → colors.text.secondary)
 * 값을 바꿀 때는 Figma를 먼저 바꾸고 여기를 따라 바꾼다.
 *
 * 이 파일에는 값과 단계(밝기·크기 순서)만 적는다. 어떤 역할에 어떤 토큰을 쓰는지는 README.md에 적는다.
 * 간격·radius는 Figma에 아직 정의되지 않아 두지 않는다.
 */
import type { TextStyle } from 'react-native';

/**
 * 브랜드 보라 10단계. 50이 가장 밝고 900이 가장 어둡다. 500이 브랜드 기준색이다.
 * 흰 배경 대비: 500 = 2.39, 600 = 4.60, 700 = 6.46, 800 = 8.87, 900 = 12.49
 * 다른 색 토큰이 같은 값을 쓸 때 이 단계를 참조하도록 먼저 선언한다.
 */
const primary = {
  50: '#F3F5FF',
  100: '#E5EAFF',
  200: '#CFD9FF',
  300: '#B8C6FE',
  400: '#A3B4FE',
  500: '#8FA2FF',
  600: '#5E6ECB',
  700: '#4A57AC',
  800: '#39448A',
  900: '#272F65',
} as const;

export const colors = {
  primary,
  /** 배경 3단계. screen이 가장 밝고 toggle이 가장 진하다. */
  bg: {
    /** 1단계: 무채색 기본 바탕 */
    screen: '#FAFAFA',
    /** 2단계: 연보라 틴트 */
    highlight: '#F3F4FB',
    /** 3단계: highlight보다 한 단계 진한 연보라 */
    toggle: '#EEF0FB',
  },
  /** 글자 4단계 + 반전. primary가 가장 진하고 placeholder가 가장 연하다. */
  text: {
    /** 1단계: 가장 진함 */
    primary: '#2C2C2C',
    /** 2단계 */
    secondary: '#666B79',
    /** 3단계 */
    tertiary: '#8E8E93',
    /** 4단계: 가장 연함 */
    placeholder: '#A9A9AE',
    /** 반전: 흰색 */
    inverse: '#FFFFFF',
  },
  /** 테두리 2단계 */
  border: {
    /** 연함 */
    default: '#E4E4E7',
    /** 진함 */
    strong: '#D1D1D6',
  },
  overlay: {
    /** 검정 52% */
    dim: 'rgba(0, 0, 0, 0.52)',
  },
  status: {
    /** 빨강 */
    danger: '#E5484D',
    success: {
      /** = primary 500 */
      ring: primary[500],
      /** = primary 600 */
      marker: primary[600],
    },
    fail: {
      /** 회색 */
      ring: '#D6D6D6',
      /** 회색 */
      marker: '#D6D6D6',
    },
  },
  /** 7색 팔레트 (같은 밝기대의 파스텔) */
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

/** 굵기 4단계 */
export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const satisfies Record<string, TextStyle['fontWeight']>;

type TypographyToken = Pick<
  TextStyle,
  'fontSize' | 'lineHeight' | 'fontWeight' | 'letterSpacing'
>;

/**
 * 타이포 13단계. 위에서 아래로 크기가 작아진다.
 * 주석은 크기/줄높이·굵기·자간. Figma 자간(%)은 RN에서 px로 넣어야 해서 fontSize × 비율로 환산했다.
 */
export const typography = {
  /** 28/38·700·-2% */
  title1: {
    fontSize: 28,
    lineHeight: 38,
    fontWeight: fontWeight.bold,
    letterSpacing: -0.56,
  },
  /** 24/32·700·-2% */
  title2: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: fontWeight.bold,
    letterSpacing: -0.48,
  },
  /** 20/28·600·-1% */
  title3: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.2,
  },
  /** 18/26·600·-1% */
  headline: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.18,
  },
  /** 16/24·400 */
  body1: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  /** 16/24·600 */
  body1Strong: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0,
  },
  /** 14/20·400 */
  body2: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  /** 14/20·600 */
  body2Strong: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0,
  },
  /** 14/20·500 */
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: fontWeight.medium,
    letterSpacing: 0,
  },
  /** 12/16·400 */
  caption1: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  /** 12/16·600 */
  caption1Strong: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0,
  },
  /** 11/14·500 */
  caption2: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: fontWeight.medium,
    letterSpacing: 0,
  },
  /** 11/14·600 */
  caption2Strong: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0,
  },
} as const satisfies Record<string, TypographyToken>;

export type ColorTokens = typeof colors;
export type TypographyVariant = keyof typeof typography;
