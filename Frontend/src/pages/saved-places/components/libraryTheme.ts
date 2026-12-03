import {colors} from '@design-system/tokens';

/** 보관함 화면 좌우 여백(Figma 기준 20). */
export const LIBRARY_GUTTER = 20;
export const LIBRARY_GRID_GAP = 16;

/** 썸네일이 없는 카드에 돌아가며 쓰는 그라디언트. primary 단계 3쌍을 번갈아 씁니다. */
export const PLACEHOLDER_GRADIENTS: readonly [string, string][] = [
  [colors.primary[300], colors.primary[100]],
  [colors.primary[200], colors.primary[50]],
  [colors.primary[400], colors.primary[200]],
];

export function getPlaceholderGradient(index: number): [string, string] {
  return PLACEHOLDER_GRADIENTS[index % PLACEHOLDER_GRADIENTS.length];
}
