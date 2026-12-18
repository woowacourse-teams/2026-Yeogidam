/**
 * 렌더 수 테스트가 잰 값을 refactor-metrics 스크립트에 넘깁니다.
 * RENDER_METRICS_FILE이 없으면(평소 jest 실행) 아무것도 하지 않습니다.
 * 기대값 검사(expect)보다 먼저 호출해야, 검사가 실패한 이전 코드에서도 값이 남습니다.
 *
 * 앱 tsconfig에는 Node 타입이 없으므로 jest 런타임에서 fs와 환경 변수를 꺼내 씁니다.
 */
type NodeFs = {appendFileSync(path: string, data: string): void};

export function recordRenderMetric(key: string, label: string, value: number) {
  const env = (globalThis as {process?: {env: Record<string, string | undefined>}})
    .process?.env;
  const file = env?.RENDER_METRICS_FILE;
  if (!file) {
    return;
  }
  jest
    .requireActual<NodeFs>('fs')
    .appendFileSync(file, `${JSON.stringify({key, label, value})}\n`);
}
