#!/usr/bin/env node
// 리팩토링 전후를 숫자로 비교하는 측정 스크립트다.
// 소스 파일만 읽고 외부 패키지를 쓰지 않으므로, 어느 커밋에서 재도 같은 방식으로 같은 값이 나온다.
// 덕분에 기록을 따로 저장하지 않아도 과거 커밋의 수치를 언제든 다시 만들 수 있다.
//
// 사용법 (Frontend 디렉터리에서):
//   node scripts/refactor-metrics.mjs                    현재 작업 트리를 재서 JSON으로 출력
//   node scripts/refactor-metrics.mjs diff               fe-dev와 갈라진 지점 대비 현재 작업 트리 비교표
//   node scripts/refactor-metrics.mjs diff --base <ref>  기준 브랜치나 커밋을 바꿔 비교
//   node scripts/refactor-metrics.mjs diff --head <ref>  작업 트리 대신 특정 커밋을 비교 대상으로
//   node scripts/refactor-metrics.mjs history            갈라진 지점부터 HEAD(또는 --head)까지 커밋별 추이
//   node scripts/refactor-metrics.mjs history --json     같은 추이를 JSON Lines로 출력
//   node scripts/refactor-metrics.mjs history --points a,b,c  지정한 커밋들을 순서대로 (여러 PR에 걸친 작업의 단계별 추이)
//                                                         history에도 --probe/--probes를 주면 핵심 지표 열이 붙는다
//   node scripts/refactor-metrics.mjs report             이번 작업의 효과 요약 (바뀐 것만, 실기기·기록 신호 포함). 작업을 마칠 때 Claude가 실행
//     --base <브랜치·커밋>  이 기준으로 비교 (브랜치면 갈라진 지점) · --head <커밋> 작업 트리 대신 그 커밋까지
//     기준을 주지 않으면 지금 브랜치의 계획 파일(docs/refactor-log/active) base와 핵심 지표를 쓴다
//   node scripts/refactor-metrics.mjs plan               지금 브랜치의 리팩토링 계획 파일 보기
//   node scripts/refactor-metrics.mjs plan --init [--base <브랜치·커밋>]  계획 파일 만들기 (기본 기준: fe-dev 분기점)
//   node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>       비교 기준 바꾸기 (파일에 적히므로 커밋하면 공유된다)
//   node scripts/refactor-metrics.mjs advise             실기기·렌더 수 측정이 필요한 변경인지 규칙으로 판단 (jest 없이, 빠름)
//   node scripts/refactor-metrics.mjs churn              fe-dev 최근 기능·버그 PR 30개가 각각 몇 개 파일을 건드렸나
//
// diff에 붙일 수 있는 옵션:
//   --probe '이름|정규식|경로'   이번 작업의 핵심 지표. 정규식이 걸리는 개수와 파일 수를 전후 비교한다. 여러 번 줄 수 있다.
//   --probes <파일>              PR 본문의 ```refactor-metrics 블록에서 핵심 지표를 읽는다 (블록 밖은 무시).
//   --render                     렌더 수 테스트를 전후 코드에서 각각 돌려 비교한다 (jest 실행, 수십 초).
//   --remind <파일> [--title <제목>]  PR 본문에 "문제"·"결정"·실기기 수치가 비어 있으면 맨 위에 알린다 (PR 코멘트용).
//
// churn 옵션:
//   --before <ref> / --after <ref>  그 커밋 이전(기본 origin/fe-dev) 또는 이후의 PR을 본다.
//   --count <n>                     볼 PR 수 (기본 30)
//   --path <경로>                   그 경로를 건드린 PR만 본다. 예: src/pages/saved-box
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FRONTEND_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const DEFAULT_BASE = 'origin/fe-dev';
const LARGE_FILE_LOC = 300;
const SOURCE_EXT = /\.(tsx?|jsx?)$/;
// 측정 대상: 앱 소스와 테스트. 네이티브 코드와 에셋은 리팩토링 대상이 아니므로 제외한다.
const MEASURED_PATHS = ['src', '__tests__', 'App.tsx'];
// 다른 화면이 아닌 공용 코드다. 이 코드가 pages를 import하면 의존 방향이 거꾸로 된 것이다.
const SHARED_DIRS = [
  'components',
  'entities',
  'lib',
  'analytics',
  'design-system',
  'types',
];

// 렌더 수 테스트와 성능 시나리오는 테스트 파일이 스스로 밝힌다. 새 화면을 재고 싶으면 테스트 파일 하나만 추가하면 된다.
// __tests__ 안에서 recordRenderMetric을 쓰는 테스트가 렌더 수 테스트이고, 맨 위 주석이 시나리오다:
//   // @render-scenario 보관함                       시나리오 이름
//   // @render-keys savedBox.                         recordRenderMetric 키 접두사
//   // @render-paths src/pages/saved-box/, ...        이 경로가 바뀌면 이 시나리오를 잰다
//   // @render-device 스크롤 — JS FPS (Perf Monitor)  실기기에서 잴 것
// 비교 기준 코드에도 지금의 테스트 파일을 덮어써서 같은 시나리오로 잰다.
function discoverRenderTests() {
  const dir = path.join(FRONTEND_ROOT, '__tests__');
  const tests = [];
  const scenarios = [];
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
    if (!/\.test\.tsx?$/.test(name)) continue;
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    if (!text.includes('recordRenderMetric(')) continue;
    tests.push(`__tests__/${name}`);
    const tag = key =>
      text.match(new RegExp(`^//\\s*@render-${key}\\s+(.+)$`, 'm'))?.[1].trim();
    const scenario = tag('scenario');
    if (!scenario) continue;
    scenarios.push({
      name: scenario,
      renderKeys: tag('keys') ?? '',
      paths: (tag('paths') ?? '')
        .split(',')
        .map(p => p.trim())
        .filter(Boolean),
      device: tag('device'),
    });
  }
  return { tests, scenarios };
}
const { tests: RENDER_TESTS, scenarios: PERF_SCENARIOS } =
  discoverRenderTests();
const RENDER_SUPPORT = [
  'test-utils/renderMetrics.ts',
  'test-utils/savedBoxScreenProps.ts',
];
// 바뀐 줄에 이 패턴이 있으면 렌더링 방식이 바뀐 것으로 본다.
// 줄에 단어가 들어 있는 것만으로는 판단하지 않는다(스타일만 고친 줄에도 ScrollView가 나온다).
// 바뀐 줄 안에서 단어 개수가 늘거나 줄었을 때, 즉 실제로 넣거나 뺐을 때만 렌더링 변경으로 본다.
const RENDER_SENSITIVE_RE =
  /\b(?:React\.memo|memo|useMemo|useCallback|FlatList|FlashList|SectionList|VirtualizedList|ScrollView|startTransition|useTransition|useDeferredValue|Animated|useNativeDriver|onScroll|removeClippedSubviews|initialNumToRender|maxToRenderPerBatch|windowSize|getItemLayout|keyExtractor)\b|\bkey=/g;

function isRenderSensitive(lines) {
  const tally = new Map();
  for (const line of lines) {
    const sign = line[0] === '+' ? 1 : -1;
    for (const [word] of line.slice(1).matchAll(RENDER_SENSITIVE_RE)) {
      tally.set(word, (tally.get(word) ?? 0) + sign);
    }
  }
  return [...tally.values()].some(n => n !== 0);
}

// 렌더 테스트를 과거 커밋에서 돌릴 때 풀어 둘 파일. 네이티브 폴더는 jest에 필요 없다.
const JEST_PATHS = [
  ...MEASURED_PATHS,
  'spec',
  'test-utils',
  'index.js',
  'app.json',
  'package.json',
  'tsconfig.json',
  'babel.config.js',
  'jest.config.js',
  'jest.setup.js',
];

// ───────────────────────── 측정 ─────────────────────────

// "이름|정규식|경로" 한 줄을 핵심 지표 정의로 바꾼다.
function parseProbe(line) {
  const [label, pattern, scope] = line.split('|').map(part => part.trim());
  if (!label || !pattern) return null;
  return { label, pattern, scope: scope || 'src' };
}

// PR 본문이면 ```refactor-metrics 블록 안만, 아니면 파일의 모든 줄을 읽는다.
// ```refactor-metrics 블록 안만 읽는다. 블록이 없으면 지표도 없다.
// (PR 본문 전체를 읽으면 일반 표나 "a | b" 같은 문장이 지표로 잘못 들어간다.)
function readProbes(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const block = text.match(/```refactor-metrics\n([\s\S]*?)```/);
  if (!block) return [];
  return block[1]
    .split('\n')
    .filter(line => line.trim() && !line.trim().startsWith('#'))
    .map(parseProbe)
    .filter(Boolean);
}

function measureProbes(probes, sources) {
  return probes.map(probe => {
    let regex;
    try {
      regex = new RegExp(probe.pattern, 'g');
    } catch (error) {
      return { ...probe, error: error.message, matches: 0, files: 0 };
    }
    let matches = 0;
    let files = 0;
    for (const { rel, text } of sources) {
      if (rel !== probe.scope && !rel.startsWith(`${probe.scope}/`)) continue;
      const count = countMatches(text, regex);
      matches += count;
      if (count > 0) files += 1;
    }
    return { ...probe, matches, files };
  });
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') walk(full, out);
    } else if (SOURCE_EXT.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function countLoc(text) {
  return text.split('\n').filter(line => line.trim() !== '').length;
}

function countMatches(text, regex) {
  return (text.match(regex) ?? []).length;
}

const ANY_RE = /:\s*any\b|\bas\s+any\b|<any>|\bany\[\]/g;
const TS_IGNORE_RE = /@ts-(ignore|expect-error|nocheck)/g;
const ESLINT_DISABLE_RE = /eslint-disable/g;
const TEST_CASE_RE = /^\s*(?:it|test)\b[\w.]*\s*[(`]/gm;
const IMPORT_RE =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const TYPE_ONLY_IMPORT_RE = /^(?:import|export)\s+type\b/;

const RESOLVE_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.ios.tsx',
  '.android.tsx',
  '/index.ts',
  '/index.tsx',
  '/index.js',
];

function resolveImport(root, fromFile, specifier, fileSet) {
  let base;
  if (specifier.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else if (specifier.startsWith('@design-system/')) {
    base = path.join(
      root,
      'src/design-system',
      specifier.slice('@design-system/'.length),
    );
  } else {
    return null; // 외부 패키지
  }
  for (const suffix of RESOLVE_SUFFIXES) {
    if (fileSet.has(base + suffix)) return base + suffix;
  }
  return null;
}

// 런타임 import 그래프에서 강한 연결 요소(순환 묶음)를 찾는다 (Tarjan).
function findCycles(graph) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const stack = [];
  const onStack = new Set();
  const cycles = [];

  function visit(node) {
    indices.set(node, index);
    lowlink.set(node, index);
    index += 1;
    stack.push(node);
    onStack.add(node);
    for (const next of graph.get(node) ?? []) {
      if (!indices.has(next)) {
        visit(next);
        lowlink.set(node, Math.min(lowlink.get(node), lowlink.get(next)));
      } else if (onStack.has(next)) {
        lowlink.set(node, Math.min(lowlink.get(node), indices.get(next)));
      }
    }
    if (lowlink.get(node) === indices.get(node)) {
      const component = [];
      let member;
      do {
        member = stack.pop();
        onStack.delete(member);
        component.push(member);
      } while (member !== node);
      if (component.length > 1 || graph.get(node)?.has(node))
        cycles.push(component.sort());
    }
  }

  for (const node of graph.keys()) if (!indices.has(node)) visit(node);
  return cycles;
}

function topDir(rel) {
  const parts = rel.split('/');
  return parts[0] === 'src' && parts.length > 2
    ? parts[1]
    : parts[0] === 'src'
    ? 'src'
    : parts[0];
}

function pageOf(rel) {
  const match = rel.match(/^src\/pages\/([^/]+)\//);
  return match ? match[1] : null;
}

export function measure(root, probes = []) {
  const files = MEASURED_PATHS.flatMap(p => {
    const full = path.join(root, p);
    if (!fs.existsSync(full)) return [];
    return fs.statSync(full).isDirectory() ? walk(full) : [full];
  });
  const fileSet = new Set(files);
  const rel = file => path.relative(root, file).split(path.sep).join('/');
  const isTest = r => r.startsWith('__tests__/') || /\.test\.[jt]sx?$/.test(r);

  const byDir = {};
  const sizes = [];
  const typeSafety = { any: 0, tsIgnore: 0, eslintDisable: 0 };
  const tests = { files: 0, cases: 0 };
  const graph = new Map();
  let crossPageImports = 0;
  let sharedToPageImports = 0;
  const sources = [];

  for (const file of files) {
    const r = rel(file);
    const text = fs.readFileSync(file, 'utf8');
    const loc = countLoc(text);
    sources.push({ rel: r, text });

    if (isTest(r)) {
      tests.files += 1;
      tests.cases += countMatches(text, TEST_CASE_RE);
      continue;
    }

    const dir = topDir(r);
    byDir[dir] ??= { files: 0, loc: 0 };
    byDir[dir].files += 1;
    byDir[dir].loc += loc;
    if (!r.includes('.generated.')) sizes.push({ path: r, loc });

    typeSafety.any += countMatches(text, ANY_RE);
    typeSafety.tsIgnore += countMatches(text, TS_IGNORE_RE);
    typeSafety.eslintDisable += countMatches(text, ESLINT_DISABLE_RE);

    const edges = new Set();
    for (const match of text.matchAll(IMPORT_RE)) {
      if (TYPE_ONLY_IMPORT_RE.test(match[0])) continue;
      const target = resolveImport(
        root,
        file,
        match[1] ?? match[2] ?? match[3],
        fileSet,
      );
      if (!target || isTest(rel(target))) continue;
      edges.add(target);
      const targetRel = rel(target);
      const fromPage = pageOf(r);
      const toPage = pageOf(targetRel);
      if (fromPage && toPage && fromPage !== toPage) crossPageImports += 1;
      if (SHARED_DIRS.includes(dir) && toPage) sharedToPageImports += 1;
    }
    graph.set(file, edges);
  }

  sizes.sort((a, b) => b.loc - a.loc || a.path.localeCompare(b.path));
  const cycles = findCycles(graph).map(component => component.map(rel));
  const appFiles = sizes.length;
  const appLoc = Object.values(byDir).reduce((sum, d) => sum + d.loc, 0);

  return {
    files: appFiles,
    loc: appLoc,
    avgLoc: appFiles ? Math.round(appLoc / appFiles) : 0,
    byDir,
    largeFiles: sizes.filter(s => s.loc >= LARGE_FILE_LOC).length,
    largest: sizes.slice(0, 10),
    typeSafety,
    tests,
    deps: {
      cycles: cycles.length,
      filesInCycles: cycles.reduce((sum, c) => sum + c.length, 0),
      cycleList: cycles,
      crossPageImports,
      sharedToPageImports,
    },
    probes: measureProbes(probes, sources),
  };
}

// 렌더 수 테스트를 돌리고, 테스트가 남긴 값을 모은다.
// 이전 코드에서는 기대값 검사가 실패할 수 있으므로 종료 코드와 상관없이 기록된 값을 쓴다.
function measureRender(root) {
  const out = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'render-metrics-')),
    'out.jsonl',
  );
  const result = spawnSync(
    process.execPath,
    [
      path.join(FRONTEND_ROOT, 'node_modules/jest/bin/jest.js'),
      '--runInBand',
      '--no-watchman',
      '--ci',
      ...RENDER_TESTS,
    ],
    {
      cwd: root,
      env: { ...process.env, RENDER_METRICS_FILE: out },
      encoding: 'utf8',
    },
  );
  const values = {};
  if (fs.existsSync(out)) {
    for (const line of fs.readFileSync(out, 'utf8').split('\n')) {
      if (!line) continue;
      const { key, label, value } = JSON.parse(line);
      values[key] = { label, value };
    }
  }
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
  if (result.status !== 0) {
    // 값은 남았더라도 실패 이유를 CI 로그에서 볼 수 있게 남긴다. 표준 출력(비교표)은 더럽히지 않는다.
    console.error(`[render] ${root}에서 렌더 수 테스트 실패`);
    console.error(
      (result.stderr ?? '').split('\n').slice(-40).join('\n') ||
        result.error?.message,
    );
  }
  return { passed: result.status === 0, values };
}

// ───────────────────────── git ─────────────────────────

function git(args, opts = {}) {
  return execFileSync('git', args, {
    cwd: FRONTEND_ROOT,
    encoding: 'utf8',
    ...opts,
  }).trim();
}

// 커밋의 필요한 파일만 임시 폴더에 풀어서 잰다. 작업 트리와 브랜치는 건드리지 않는다.
function withCommit(ref, paths, fn) {
  const toplevel = git(['rev-parse', '--show-toplevel']);
  const prefix = git(['rev-parse', '--show-prefix']); // 예: "Frontend/"
  const present = paths
    .map(p => prefix + p)
    .filter(p => {
      try {
        git(['cat-file', '-e', `${ref}:${p}`], { stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'refactor-metrics-'));
  try {
    // pathspec은 실행 위치 기준으로 해석되므로 저장소 최상위에서 실행한다.
    const archive = execFileSync(
      'git',
      ['archive', '--format=tar', ref, ...present],
      {
        cwd: toplevel,
        maxBuffer: 256 * 1024 * 1024,
      },
    );
    execFileSync('tar', ['-x', '-C', tmp], { input: archive });
    return fn(path.join(tmp, prefix));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function measureCommit(ref, probes = []) {
  return withCommit(ref, MEASURED_PATHS, root => measure(root, probes));
}

// 과거 커밋 코드에 지금의 렌더 테스트를 덮어써서 돌린다. node_modules는 지금 것을 빌려 쓴다.
function measureRenderAtCommit(ref) {
  return withCommit(ref, JEST_PATHS, root => {
    for (const file of [...RENDER_TESTS, ...RENDER_SUPPORT]) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.copyFileSync(path.join(FRONTEND_ROOT, file), path.join(root, file));
    }
    fs.symlinkSync(
      path.join(FRONTEND_ROOT, 'node_modules'),
      path.join(root, 'node_modules'),
    );
    return measureRender(root);
  });
}

// 기준 커밋 대비 바뀐 줄을 파일별로 모은다. headRef가 없으면 커밋하지 않은 변경까지 포함한다.
function changedLines(baseSha, headRef) {
  const out = git([
    'diff',
    '--unified=0',
    '--relative',
    baseSha,
    ...(headRef ? [headRef] : []),
    '--',
    'src',
    'App.tsx',
  ]);
  const files = new Map();
  let current = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('+++ ')) {
      current = line === '+++ /dev/null' ? null : line.slice(6);
      if (current) files.set(current, []);
    } else if (line.startsWith('--- ')) {
      continue;
    } else if (current && /^[+-]/.test(line)) {
      files.get(current).push(line); // 앞의 +/- 를 남겨 둔다
    }
  }
  // 삭제된 파일은 +++ /dev/null이라 위에서 빠진다. 파일 목록은 따로 받아 채운다.
  const names = git([
    'diff',
    '--name-only',
    '--relative',
    baseSha,
    ...(headRef ? [headRef] : []),
    '--',
    'src',
    'App.tsx',
  ])
    .split('\n')
    .filter(Boolean);
  for (const name of names) if (!files.has(name)) files.set(name, []);
  return files;
}

// 실기기·렌더 수 측정이 의미 있는 변경인지 규칙으로 판단한다.
function advise(changes, render) {
  const findings = [];
  const covered = new Set();
  for (const scenario of PERF_SCENARIOS) {
    const touched = [...changes.keys()].filter(file =>
      scenario.paths.some(p => file === p || file.startsWith(p)),
    );
    touched.forEach(file => covered.add(file));
    if (touched.length === 0) continue;

    const sensitive = touched.filter(file =>
      isRenderSensitive(changes.get(file)),
    );
    const renderChanges = render
      ? Object.keys(render.head.values)
          .filter(key => key.startsWith(scenario.renderKeys))
          .map(key => ({
            label: render.head.values[key].label,
            before: render.base.values[key]?.value,
            after: render.head.values[key].value,
          }))
          .filter(c => c.before !== undefined && c.before !== c.after)
      : [];

    const reasons = [];
    if (renderChanges.length > 0) {
      reasons.push(
        `렌더 수가 바뀌었다: ${renderChanges
          .map(c => `${c.label} ${c.before} → ${c.after}`)
          .join(', ')}`,
      );
    }
    if (sensitive.length > 0) {
      reasons.push(
        `렌더링 방식에 영향을 주는 코드(memo, 목록 컴포넌트, 애니메이션 등)가 바뀌었다: ${sensitive
          .map(f => `\`${f}\``)
          .join(', ')}`,
      );
    }
    if (reasons.length > 0) {
      findings.push({
        level: renderChanges.length > 0 ? '측정 권장' : '측정 고려',
        scenario: scenario.name,
        reasons,
        device: scenario.device,
      });
    } else if (!render) {
      findings.push({
        level: '렌더 수 확인',
        scenario: scenario.name,
        reasons: [
          `이 시나리오의 화면 코드가 바뀌었다 (${touched.length}개 파일). \`npm run metrics:full\`로 렌더 수가 그대로인지 확인한다.`,
        ],
      });
    }
  }

  const uncovered = [...changes.keys()].filter(
    file => !covered.has(file) && isRenderSensitive(changes.get(file)),
  );
  if (uncovered.length > 0) {
    findings.push({
      level: '측정 고려',
      scenario: '렌더 수 테스트가 없는 화면',
      reasons: [
        `렌더링 방식에 영향을 주는 코드가 바뀌었지만 이 화면을 재는 렌더 수 테스트가 없다: ${uncovered
          .map(f => `\`${f}\``)
          .join(', ')}`,
        '성능 개선이 목적이었다면 렌더 수 테스트 시나리오를 추가하거나 실기기로 재 둔다.',
      ],
    });
  }
  return findings;
}

function renderAdvice(findings) {
  const lines = ['#### 📱 측정 권장', ''];
  if (findings.length === 0) {
    lines.push(
      '성능 시나리오와 관련된 렌더링 변경이 없다. 실기기 측정은 필요 없다.',
      '',
    );
    return lines.join('\n');
  }
  for (const f of findings) {
    lines.push(`- **${f.level} · ${f.scenario}**`);
    for (const reason of f.reasons) lines.push(`  - ${reason}`);
    if (f.device) {
      lines.push(`  - 실기기에서 잴 것: ${f.device}`);
      lines.push(
        '  - 잰 값은 PR 본문 "실기기 측정" 표에 적는다. 기록 문서에 그대로 옮겨진다.',
      );
    }
  }
  lines.push('');
  return lines.join('\n');
}

// fe-dev는 PR을 squash로 머지하므로 first-parent 커밋 하나가 PR 하나다.
// 기능·버그 PR이 앱 코드 파일을 몇 개씩 건드렸는지 본다. 구조가 좋아지면 같은 크기의 변경이 더 적은 파일로 끝난다.
function measureChurn({ before, after, count, scope, branch }) {
  const range = after ? [`${after}..${branch}`] : [before ?? branch];
  const shas = git([
    'rev-list',
    '--first-parent',
    ...(after ? ['--reverse'] : []),
    ...range,
  ])
    .split('\n')
    .filter(Boolean);
  const prs = [];
  for (const sha of shas) {
    if (prs.length >= count) break;
    const subject = git(['log', '-1', '--format=%s', sha]);
    if (!/^(feat|fix)\b/.test(subject)) continue;
    let changed;
    try {
      changed = git([
        'diff',
        '--name-only',
        '--relative',
        `${sha}^1`,
        sha,
        '--',
        'src',
        'App.tsx',
      ])
        .split('\n')
        .filter(f => SOURCE_EXT.test(f));
    } catch {
      continue; // 첫 커밋처럼 부모가 없는 경우
    }
    if (changed.length === 0) continue;
    if (scope && !changed.some(f => f === scope || f.startsWith(`${scope}/`)))
      continue;
    const pages = new Set(changed.map(pageOf).filter(Boolean));
    prs.push({
      sha: sha.slice(0, 8),
      subject,
      files: changed.length,
      pages: pages.size,
    });
  }
  const sorted = prs.map(p => p.files).sort((a, b) => a - b);
  const median = sorted.length
    ? sorted.length % 2
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : 0;
  return {
    window: after
      ? `${describeRef(after)} 이후`
      : `${describeRef(before ?? branch)} 까지`,
    scope: scope ?? null,
    count: prs.length,
    meanFiles: prs.length
      ? Math.round((sorted.reduce((a, b) => a + b, 0) / prs.length) * 10) / 10
      : 0,
    medianFiles: median,
    multiPageRatio: prs.length
      ? Math.round((prs.filter(p => p.pages >= 2).length / prs.length) * 100)
      : 0,
    prs,
  };
}

function resolveBase(baseRef, headRef = 'HEAD') {
  return git(['merge-base', baseRef, headRef]);
}

function describeRef(ref) {
  return git(['log', '-1', '--format=%h %s', ref]);
}

// ───────────────────────── 작업 효과 요약 ─────────────────────────

// Claude가 작업을 마칠 때 사용자에게 알릴 짧은 요약이다. 바뀐 것만 보여 준다.
// 기준: 커밋 안 한 변경이 있으면 HEAD(= 이번 작업), 없으면 fe-dev 분기점(= 이 브랜치 전체).
// 렌더 수는 성능 시나리오 화면이 바뀌었을 때만 jest로 잰다 (수십 초).
const NOTABLE_STRUCTURE = new Set([
  '순환 의존 묶음',
  '순환에 걸린 파일',
  '화면(pages) 간 직접 import',
  '공용 코드 → pages import (역방향)',
  '`any` 사용',
  '`@ts-ignore` 류',
  `${LARGE_FILE_LOC}줄 이상 파일`,
  '가장 큰 파일 LOC',
]);

// ───────────────────────── 리팩토링 계획 파일 ─────────────────────────
// 리팩토링 비서의 기억이다. 브랜치에 커밋되므로 누가 어떤 AI로 이어받아도 같은 맥락을 읽는다.
// docs/refactor-log/active/<브랜치>.md: frontmatter의 base가 비교 기준 커밋, ```refactor-metrics 블록이 핵심 지표다.
const PLAN_DIR = 'docs/refactor-log/active';

function currentBranch() {
  try {
    return git(['symbolic-ref', '--quiet', '--short', 'HEAD']);
  } catch {
    return undefined; // detached HEAD
  }
}

function planSlug(branch) {
  return branch.replace(/[^\w가-힣.-]+/g, '-').replace(/^-+|-+$/g, '');
}

function frontmatter(text, key) {
  const fm = text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
  return fm.match(new RegExp(`^${key}:\\s*(.*?)\\s*$`, 'm'))?.[1] || undefined;
}

// 지금 브랜치의 계획 파일. frontmatter branch로 찾으므로 파일 이름이 달라도 된다.
function findPlan(branch = currentBranch()) {
  if (!branch) return undefined;
  const dir = path.join(FRONTEND_ROOT, PLAN_DIR);
  if (!fs.existsSync(dir)) return undefined;
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.md')) continue;
    const file = path.join(dir, name);
    const text = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
    if (frontmatter(text, 'branch') === branch) {
      return {
        file,
        relative: `${PLAN_DIR}/${name}`,
        base: frontmatter(text, 'base'),
        probes: readProbes(file),
      };
    }
  }
  return undefined;
}

function planTemplate({ branch, base, owner, today }) {
  return `---
branch: ${branch}
base: ${base}
started: ${today}
owner: ${owner}
log:
---

<!-- 리팩토링 비서의 기억이다. 브랜치에 함께 커밋해서, 누가 어떤 AI로 이어받아도 이 파일을 읽고 같은 맥락으로 일한다.
base: 효과를 비교할 기준 커밋. 바꾸려면 node scripts/refactor-metrics.mjs plan --set-base <브랜치·커밋>
머지 뒤 refactor-log 기록 문서를 쓸 때 이 파일이 "왜"의 1차 근거가 된다.
log: 기록 문서를 물어본 결과 (written · later · skip). 비어 있으면 비서가 PR 때·머지 뒤 한 번 묻는다. -->

# <목표 한 줄>

## 문제
<!-- 지금 무엇이 불편한가. 구체적인 증상으로 -->

## 범위
<!-- 바꿀 화면·폴더, 바꾸지 않을 것 -->

## 계획
<!-- 단계별로. 끝나면 [x] -->

## 비교 기준
- 기준 커밋: \`${base}\`
- 렌더 수 시나리오: <!-- 이 작업이 건드리는 시나리오. 없으면 고치기 전에 렌더 수 테스트를 추가했는지 -->
- 실기기 기준값 (고치기 전에 잰 값):

| 항목 | 값 | 기기·방법 |
|---|---|---|

## 핵심 지표
<!-- 이 작업의 효과를 보여 줄 코드 패턴. 한 줄에 하나: 이름 | 정규식 | 경로 -->
\`\`\`refactor-metrics
\`\`\`

## 결정 기록
<!-- YYYY-MM-DD · 결정 · 이유. 중요한 선택을 할 때마다 한 줄씩 -->
`;
}

function setPlanBase(file, sha) {
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(
    file,
    text
      .replace(/^base:.*$/m, `base: ${sha}`)
      .replace(/^- 기준 커밋: .*$/m, `- 기준 커밋: \`${sha}\``),
  );
}

function workReport({ baseRef, headRef, probes: extraProbes, forceRender }) {
  let probes = extraProbes;
  const dirty =
    !headRef &&
    git(['status', '--porcelain', '--', ...MEASURED_PATHS]).length > 0;
  const plan = findPlan();
  const saved = baseRef ? undefined : plan?.base;
  const chosen = baseRef ?? saved;
  probes = [...(plan?.probes ?? []), ...probes];
  const tip = headRef ?? 'HEAD';
  // 브랜치를 주면 지금 위치와 갈라진 지점, 지금 브랜치의 커밋을 주면 그 커밋 자체가 기준이 된다.
  const baseSha = chosen
    ? resolveBase(chosen, tip)
    : dirty
    ? git(['rev-parse', 'HEAD'])
    : resolveBase(DEFAULT_BASE, tip);
  const baseDesc = describeRef(baseSha);
  const headDesc = headRef
    ? describeRef(headRef)
    : `작업 트리${dirty ? ' (커밋 전 변경 포함)' : ''}`;
  const scope = saved
    ? `계획 파일 기준 \`${baseDesc}\` → ${headDesc}`
    : chosen
    ? `${chosen} 기준 \`${baseDesc}\` → ${headDesc}`
    : dirty
    ? '이번 작업 (커밋 전 변경, HEAD 대비)'
    : `${headRef ? headDesc : '이 브랜치 전체'} (fe-dev 분기점 ${
        baseDesc.split(' ')[0]
      } 대비)`;

  const changes = changedLines(baseSha, headRef);
  const base = measureCommit(baseSha, probes);
  const head = headRef
    ? measureCommit(headRef, probes)
    : measure(FRONTEND_ROOT, probes);
  const first = advise(changes);
  const needsRender =
    forceRender ||
    first.some(f => PERF_SCENARIOS.some(sc => sc.name === f.scenario));
  const render = needsRender
    ? {
        base: measureRenderAtCommit(baseSha),
        head: headRef
          ? measureRenderAtCommit(headRef)
          : measureRender(FRONTEND_ROOT),
      }
    : undefined;
  const advice = advise(changes, render);

  const numstat = git([
    'diff',
    '--numstat',
    '--relative',
    baseSha,
    ...(headRef ? [headRef] : []),
    '--',
    ...MEASURED_PATHS,
  ])
    .split('\n')
    .filter(Boolean)
    .map(line => line.split('\t'));
  const added = numstat.reduce((n, [a]) => n + (Number(a) || 0), 0);
  const removed = numstat.reduce((n, [, d]) => n + (Number(d) || 0), 0);
  const untracked = headRef
    ? 0
    : git([
        'ls-files',
        '--others',
        '--exclude-standard',
        '--',
        ...MEASURED_PATHS,
      ])
        .split('\n')
        .filter(Boolean).length;

  const signals = [];
  const lines = [`#### 📏 작업 효과 — ${scope}`, ''];
  lines.push(
    `- 바뀐 범위: 파일 ${numstat.length}개 (+${added} −${removed}줄)${
      untracked ? `, 새 파일 ${untracked}개(아직 git에 추가 안 됨)` : ''
    }`,
  );

  if (render) {
    const keys = Object.keys(render.head.values);
    const changed = keys
      .map(key => ({
        label: render.head.values[key].label,
        before: render.base.values[key]?.value,
        after: render.head.values[key].value,
      }))
      .filter(c => c.before !== undefined && c.before !== c.after);
    if (changed.length > 0) {
      lines.push('- 렌더 수:');
      for (const c of changed) {
        lines.push(
          `  - ${c.label}: ${c.before} → ${c.after} (${signed(
            c.after - c.before,
          )})`,
        );
      }
      signals.push(`렌더 수 변화 ${changed.length}건`);
    } else {
      lines.push('- 렌더 수: 변화 없음 (회귀 없음)');
    }
    if (!render.head.passed) {
      lines.push(
        '  - ⚠️ 지금 코드에서 렌더 수 테스트가 실패했다. 기대값 검사(회귀)인지 확인한다.',
      );
    }
  } else {
    lines.push(
      '- 렌더 수: 측정 시나리오(지도 검색·보관함) 밖의 변경이라 재지 않음',
    );
  }

  head.probes.forEach((probe, i) => {
    const before = base.probes[i];
    if (probe.error) {
      lines.push(`- 핵심 지표 ${probe.label}: 정규식 오류 (${probe.error})`);
      return;
    }
    lines.push(
      `- 핵심 지표 ${probe.label}: ${before.matches}개 (${before.files}파일) → ${probe.matches}개 (${probe.files}파일)`,
    );
    if (before.matches !== probe.matches || before.files !== probe.files) {
      signals.push(
        `핵심 지표 ${probe.label} ${before.matches} → ${probe.matches}`,
      );
    }
  });

  const structure = ROWS.map(([label, pick, lowerIsBetter]) => ({
    label,
    a: pick(base),
    b: pick(head),
    lowerIsBetter,
  })).filter(r => r.a !== r.b);
  if (structure.length > 0) {
    lines.push(
      `- 코드 구조: ${structure
        .map(
          r =>
            `${r.label} ${r.a} → ${r.b}${
              verdict(r.b - r.a, r.lowerIsBetter)
                ? ` ${verdict(r.b - r.a, r.lowerIsBetter)}`
                : ''
            }`,
        )
        .join(', ')}`,
    );
    for (const r of structure) {
      if (NOTABLE_STRUCTURE.has(r.label)) {
        signals.push(
          `${r.label} ${r.a} → ${r.b} ${verdict(r.b - r.a, r.lowerIsBetter)}`,
        );
      }
    }
  } else {
    lines.push('- 코드 구조: 변화 없음');
  }

  const device = advice.filter(
    f => f.level === '측정 권장' || f.level === '측정 고려',
  );
  if (device.length === 0) {
    lines.push('- 📱 실기기: 필요 없음');
  } else {
    lines.push('- 📱 실기기:');
    for (const f of device) {
      lines.push(
        `  - **${f.level}** · ${f.scenario} — ${f.device ?? f.reasons[0]}`,
      );
    }
  }
  lines.push(
    `- 📝 기록 신호: ${
      signals.length > 0
        ? signals.join(', ')
        : '없음 (숫자로 보여 줄 변화가 없다)'
    }`,
    '',
  );
  return lines.join('\n');
}

// ───────────────────────── PR 본문 알림 ─────────────────────────

// 기록 문서는 나중에 PR 번호로 몰아서 쓴다. 숫자는 git으로 언제든 다시 잴 수 있지만,
// "왜 바꿨나"와 그 시점의 실기기 수치는 나중에 다시 만들 수 없다. 그 둘이 비어 있으면 PR 코멘트에서 알린다.
// 머지를 막지는 않는다.
function prSection(body, name) {
  const lines = body.replace(/\r/g, '').split('\n');
  const start = lines.findIndex(line =>
    new RegExp(`^#{1,6}\\s*${name}`).test(line),
  );
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => /^#{1,6}\s/.test(line));
  return (end < 0 ? rest : rest.slice(0, end))
    .join('\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

// bodies: PR 본문과 (있으면) 리팩토링 계획 파일. 어느 한 곳에라도 적혀 있으면 된다.
function prReminders({ bodies, title, advice }) {
  const filled = name => bodies.some(body => prSection(body, name));
  const isRefactor =
    /^refactor/i.test(title ?? '') ||
    bodies.some(body => prSection(body, '문제') !== undefined);
  const items = [];
  if (isRefactor) {
    for (const name of ['문제', '결정']) {
      if (!filled(name)) {
        items.push(
          `PR 본문 "${name}" 칸이 비어 있다. 왜 바꿨는지는 지금 적어야 정확하다. 기록 문서는 여기 적힌 내용만 쓴다.`,
        );
      }
    }
  }
  const deviceNeeded = isRefactor && (advice ?? []).some(f => f.device);
  const measured = bodies.some(body =>
    ['실기기 측정', '비교 기준'].some(name =>
      /\|[^\n]*\d[^\n]*\|/.test(
        (prSection(body, name) ?? '').replace(/^\|[-\s|:]+\|$/gm, ''),
      ),
    ),
  );
  if (deviceNeeded && !measured) {
    items.push(
      '실기기 측정 권장이 떴는데 PR 본문 "실기기 측정" 표가 비어 있다. 이 코드 상태의 실기기 수치는 머지 후에는 다시 재기 어렵다.',
    );
  }
  if (items.length === 0) return '';
  return [
    '#### ✍️ 지금 남겨 두세요',
    '',
    ...items.map(item => `- ${item}`),
    '',
    '<sub>숫자는 나중에 다시 잴 수 있지만, 이 두 가지는 지금만 남길 수 있습니다. 머지를 막지는 않습니다.</sub>',
    '',
  ].join('\n');
}

// ───────────────────────── 출력 ─────────────────────────

// lowerIsBetter: 줄어들면 개선. null이면 방향 판단을 하지 않는다.
const ROWS = [
  ['앱 코드 LOC (빈 줄 제외)', m => m.loc, null],
  ['앱 소스 파일 수', m => m.files, null],
  ['파일당 평균 LOC', m => m.avgLoc, true],
  [`${LARGE_FILE_LOC}줄 이상 파일`, m => m.largeFiles, true],
  ['가장 큰 파일 LOC', m => m.largest[0]?.loc ?? 0, true],
  ['순환 의존 묶음', m => m.deps.cycles, true],
  ['순환에 걸린 파일', m => m.deps.filesInCycles, true],
  ['화면(pages) 간 직접 import', m => m.deps.crossPageImports, true],
  ['공용 코드 → pages import (역방향)', m => m.deps.sharedToPageImports, true],
  ['`any` 사용', m => m.typeSafety.any, true],
  ['`@ts-ignore` 류', m => m.typeSafety.tsIgnore, true],
  ['`eslint-disable`', m => m.typeSafety.eslintDisable, true],
  ['테스트 파일', m => m.tests.files, false],
  ['테스트 케이스', m => m.tests.cases, false],
];

function signed(n) {
  return n > 0 ? `+${n}` : `${n}`;
}

function verdict(delta, lowerIsBetter) {
  if (delta === 0 || lowerIsBetter === null) return '';
  return delta < 0 === lowerIsBetter ? '✅' : '⚠️';
}

function deltaRow(label, a, b, lowerIsBetter) {
  if (a === undefined || b === undefined) {
    return `| ${label} | ${a ?? '-'} | ${b ?? '-'} | | |`;
  }
  return `| ${label} | ${a} | ${b} | ${
    a === b ? '·' : signed(b - a)
  } | ${verdict(b - a, lowerIsBetter)} |`;
}

export function renderDiff(
  base,
  head,
  { baseLabel, headLabel, render, advice, reminders },
) {
  const lines = [];
  lines.push(`**기준** \`${baseLabel}\` → **비교** \`${headLabel}\``, '');
  if (reminders) lines.push(reminders);
  if (advice) lines.push(renderAdvice(advice));

  if (head.probes.length > 0) {
    lines.push('#### 이번 작업의 핵심 지표', '');
    lines.push(
      '| 지표 | 정규식 · 범위 | 이전 (파일) | 이후 (파일) | 변화 |',
      '|---|---|---:|---:|---:|',
    );
    head.probes.forEach((probe, i) => {
      const before = base.probes[i];
      const where = `\`${probe.pattern.replace(/\|/g, '\\|')}\` · \`${
        probe.scope
      }\``;
      if (probe.error) {
        lines.push(
          `| ${probe.label} | ${where} | 정규식 오류: ${probe.error} | | |`,
        );
        return;
      }
      lines.push(
        `| ${probe.label} | ${where} | ${before.matches} (${before.files}) | ${
          probe.matches
        } (${probe.files}) | ${
          probe.matches === before.matches
            ? '·'
            : signed(probe.matches - before.matches)
        } |`,
      );
    });
    lines.push('');
  }

  if (render) {
    lines.push('#### 렌더 수 (Jest, 같은 시나리오를 전후 코드에서 실행)', '');
    lines.push(
      '| 시나리오 | 이전 | 이후 | 변화 | |',
      '|---|---:|---:|---:|:-:|',
    );
    const keys = [
      ...new Set([
        ...Object.keys(render.base.values),
        ...Object.keys(render.head.values),
      ]),
    ];
    for (const key of keys) {
      const label = (render.head.values[key] ?? render.base.values[key]).label;
      lines.push(
        deltaRow(
          label,
          render.base.values[key]?.value,
          render.head.values[key]?.value,
          true,
        ),
      );
    }
    if (!render.head.passed) {
      lines.push(
        '',
        '> ⚠️ 이후 코드에서 렌더 수 테스트가 실패했다. 기대값을 바꾼 것인지 확인이 필요하다.',
      );
    }
    if (keys.some(key => render.base.values[key] === undefined)) {
      lines.push(
        '',
        '> 이전 값이 `-`인 시나리오는 이전 코드에서 지금 테스트를 실행할 수 없었던 것이다 (컴포넌트 이름·경로가 바뀐 경우 등).',
      );
    }
    lines.push('');
  }

  lines.push('#### 코드 구조', '');
  lines.push('| 지표 | 이전 | 이후 | 변화 | |', '|---|---:|---:|---:|:-:|');
  for (const [label, pick, lowerIsBetter] of ROWS) {
    const a = pick(base);
    const b = pick(head);
    lines.push(deltaRow(label, a, b, lowerIsBetter));
  }

  const dirs = [
    ...new Set([...Object.keys(base.byDir), ...Object.keys(head.byDir)]),
  ].sort();
  lines.push('', '<details><summary>폴더별 파일 수 · LOC</summary>', '');
  lines.push('| 폴더 | 파일 | LOC |', '|---|---:|---:|');
  for (const dir of dirs) {
    const a = base.byDir[dir] ?? { files: 0, loc: 0 };
    const b = head.byDir[dir] ?? { files: 0, loc: 0 };
    const cell = (x, y) =>
      x === y ? `${y}` : `${x} → ${y} (${signed(y - x)})`;
    lines.push(
      `| ${dir} | ${cell(a.files, b.files)} | ${cell(a.loc, b.loc)} |`,
    );
  }
  lines.push('', '</details>');

  const baseLoc = new Map(base.largest.map(f => [f.path, f.loc]));
  lines.push('', '<details><summary>가장 큰 파일 10개</summary>', '');
  lines.push('| 파일 | LOC | 이전 |', '|---|---:|---:|');
  for (const f of head.largest) {
    lines.push(`| \`${f.path}\` | ${f.loc} | ${baseLoc.get(f.path) ?? '-'} |`);
  }
  lines.push('', '</details>');

  if (head.deps.cycleList.length > 0) {
    lines.push('', '<details><summary>순환 의존 목록</summary>', '');
    head.deps.cycleList.forEach((cycle, i) => {
      lines.push(`${i + 1}. ${cycle.map(p => `\`${p}\``).join(' ↔ ')}`);
    });
    lines.push('', '</details>');
  }
  return lines.join('\n');
}

function renderHistory(entries) {
  const probes = entries[0]?.metrics.probes ?? [];
  const lines = [];
  lines.push(
    `| 커밋 | LOC | 300줄+ | 최대 파일 | 순환 | pages 간 | any | 테스트 |${probes
      .map(p => ` ${p.label} |`)
      .join('')}`,
  );
  lines.push(
    `|---|---:|---:|---:|---:|---:|---:|---:|${'---:|'.repeat(probes.length)}`,
  );
  for (const { sha, subject, metrics: m } of entries) {
    lines.push(
      `| ${sha} ${subject} | ${m.loc} | ${m.largeFiles} | ${
        m.largest[0]?.loc ?? 0
      } | ${m.deps.cycles} | ${m.deps.crossPageImports} | ${
        m.typeSafety.any
      } | ${m.tests.cases} |${m.probes
        .map(p => ` ${p.error ? '오류' : `${p.matches} (${p.files})`} |`)
        .join('')}`,
    );
  }
  return lines.join('\n');
}

function renderChurn(churn) {
  const lines = [];
  const scope = churn.scope ? ` · \`${churn.scope}\`를 건드린 PR만` : '';
  lines.push(
    `**변경 파급** — fe-dev 기능·버그 PR ${churn.count}개 (${churn.window}${scope})`,
    '',
  );
  lines.push('| 지표 | 값 |', '|---|---:|');
  lines.push(`| PR당 수정한 앱 코드 파일 (평균) | ${churn.meanFiles} |`);
  lines.push(`| PR당 수정한 앱 코드 파일 (중앙값) | ${churn.medianFiles} |`);
  lines.push(
    `| 화면 2곳 이상을 함께 고친 PR 비율 | ${churn.multiPageRatio}% |`,
  );
  lines.push('', '<details><summary>PR 목록</summary>', '');
  lines.push('| PR | 파일 | 화면 |', '|---|---:|---:|');
  for (const pr of churn.prs) {
    lines.push(`| ${pr.sha} ${pr.subject} | ${pr.files} | ${pr.pages} |`);
  }
  lines.push('', '</details>');
  return lines.join('\n');
}

// ───────────────────────── CLI ─────────────────────────

function option(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function options(args, name) {
  return args.flatMap((arg, i) => (arg === name ? [args[i + 1]] : []));
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  const baseRef = option(args, '--base') ?? DEFAULT_BASE;
  const headRef = option(args, '--head');

  if (command === 'diff') {
    const probes = [
      ...options(args, '--probes').flatMap(readProbes),
      ...options(args, '--probe').map(parseProbe).filter(Boolean),
    ];
    const baseSha = resolveBase(baseRef, headRef ?? 'HEAD');
    const base = measureCommit(baseSha, probes);
    const head = headRef
      ? measureCommit(headRef, probes)
      : measure(FRONTEND_ROOT, probes);
    const render = args.includes('--render')
      ? {
          base: measureRenderAtCommit(baseSha),
          head: headRef
            ? measureRenderAtCommit(headRef)
            : measureRender(FRONTEND_ROOT),
        }
      : undefined;
    const headLabel = headRef
      ? describeRef(headRef)
      : `작업 트리 (${describeRef('HEAD')})`;
    const advice = advise(changedLines(baseSha, headRef), render);
    const remindFiles = options(args, '--remind');
    const reminders = remindFiles.length
      ? prReminders({
          bodies: remindFiles.map(f => fs.readFileSync(f, 'utf8')),
          title: option(args, '--title'),
          advice,
        })
      : undefined;
    console.log(
      renderDiff(base, head, {
        baseLabel: describeRef(baseSha),
        headLabel,
        render,
        advice,
        reminders,
      }),
    );
    return;
  }

  // 측정 권장만 빠르게 본다 (jest 없이). 작업을 마칠 때 Claude가 실행해 사용자에게 알린다.
  if (command === 'advise') {
    const baseSha = resolveBase(baseRef, headRef ?? 'HEAD');
    console.log(renderAdvice(advise(changedLines(baseSha, headRef))));
    return;
  }

  // 리팩토링 계획 파일: 보기·만들기·기준 바꾸기.
  if (command === 'plan') {
    const branch = currentBranch();
    if (!branch) {
      console.error(
        '브랜치에 있을 때만 계획 파일을 쓸 수 있습니다 (detached HEAD).',
      );
      process.exit(1);
    }
    const plan = findPlan(branch);
    const setBase = option(args, '--set-base');
    const verify = ref => {
      try {
        return git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
          stdio: ['ignore', 'pipe', 'ignore'],
        });
      } catch {
        console.error(
          `브랜치나 커밋을 찾을 수 없습니다: ${ref} (원격 브랜치면 git fetch 후 origin/<이름>으로)`,
        );
        process.exit(1);
      }
    };
    if (args.includes('--init')) {
      if (plan) {
        console.log(
          `이미 계획 파일이 있습니다: ${plan.relative} (기준 ${plan.base})`,
        );
        return;
      }
      const ref = setBase ?? option(args, '--base');
      if (ref) verify(ref);
      const base = git([
        'rev-parse',
        '--short',
        resolveBase(ref ?? DEFAULT_BASE, 'HEAD'),
      ]);
      let owner = '';
      try {
        owner = git(['config', 'user.name']);
      } catch {}
      const relative = `${PLAN_DIR}/${planSlug(branch)}.md`;
      fs.mkdirSync(path.join(FRONTEND_ROOT, PLAN_DIR), { recursive: true });
      fs.writeFileSync(
        path.join(FRONTEND_ROOT, relative),
        planTemplate({
          branch,
          base,
          owner,
          today: new Date().toLocaleDateString('sv-SE'),
        }),
      );
      console.log(
        `계획 파일을 만들었습니다: ${relative} (기준 ${describeRef(base)})`,
      );
      return;
    }
    if (!plan) {
      console.log(
        `${branch}: 계획 파일 없음. 만들려면 plan --init [--base <브랜치·커밋>]`,
      );
      return;
    }
    if (setBase) {
      const sha = git([
        'rev-parse',
        '--short',
        resolveBase(
          setBase === 'HEAD' ? 'HEAD' : (verify(setBase), setBase),
          'HEAD',
        ),
      ]);
      setPlanBase(plan.file, sha);
      console.log(
        `${plan.relative}: 기준을 ${describeRef(
          sha,
        )}로 바꿨습니다. 커밋해야 다른 사람과 공유됩니다.`,
      );
      return;
    }
    console.log(
      [
        `계획 파일: ${plan.relative}`,
        `기준 커밋: ${plan.base ? describeRef(plan.base) : '(없음)'}`,
        `핵심 지표: ${
          plan.probes.length
            ? plan.probes.map(p => p.label).join(', ')
            : '(없음)'
        }`,
        `렌더 수 시나리오: ${
          PERF_SCENARIOS.map(sc => sc.name).join(', ') || '(없음)'
        }`,
      ].join('\n'),
    );
    return;
  }

  // 작업을 마칠 때 Claude가 실행해 "이번 작업의 효과"를 짧게 알린다.
  if (command === 'report') {
    for (const ref of [
      option(args, '--set-base'),
      option(args, '--base'),
      headRef,
    ]) {
      if (!ref) continue;
      try {
        git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
          stdio: ['ignore', 'pipe', 'ignore'],
        });
      } catch {
        console.error(
          `브랜치나 커밋을 찾을 수 없습니다: ${ref} (원격 브랜치면 git fetch 후 origin/<이름>으로)`,
        );
        process.exit(1);
      }
    }
    console.log(
      workReport({
        headRef,
        baseRef: option(args, '--base'),
        probes: options(args, '--probe').map(parseProbe).filter(Boolean),
        forceRender: args.includes('--render'),
      }),
    );
    return;
  }

  if (command === 'churn') {
    const churn = measureChurn({
      before: option(args, '--before'),
      after: option(args, '--after'),
      count: Number(option(args, '--count') ?? 30),
      scope: option(args, '--path'),
      branch: option(args, '--branch') ?? DEFAULT_BASE,
    });
    console.log(
      args.includes('--json')
        ? JSON.stringify(churn, null, 2)
        : renderChurn(churn),
    );
    return;
  }

  if (command === 'history') {
    const probes = [
      ...options(args, '--probes').flatMap(readProbes),
      ...options(args, '--probe').map(parseProbe).filter(Boolean),
    ];
    // --points: 지정한 커밋들을 순서대로 잰다. 여러 PR에 걸친 작업을 "PR이 머지될 때마다" 단계로 볼 때 쓴다.
    const points = option(args, '--points');
    let shas;
    if (points) {
      shas = points.split(',').filter(Boolean);
    } else {
      const tip = headRef ?? 'HEAD';
      const baseSha = resolveBase(baseRef, tip);
      shas = [
        baseSha,
        ...git([
          'rev-list',
          '--first-parent',
          '--reverse',
          `${baseSha}..${tip}`,
        ])
          .split('\n')
          .filter(Boolean),
      ];
    }
    const entries = shas.map(sha => {
      const [short, ...subject] = describeRef(sha).split(' ');
      return {
        sha: short,
        subject: subject.join(' '),
        metrics: measureCommit(sha, probes),
      };
    });
    if (args.includes('--json')) {
      for (const e of entries) console.log(JSON.stringify(e));
    } else {
      console.log(renderHistory(entries));
    }
    return;
  }

  if (command === undefined || command === 'measure') {
    console.log(JSON.stringify(measure(FRONTEND_ROOT), null, 2));
    return;
  }

  console.error(
    `알 수 없는 명령: ${command} (measure | diff | report | plan | history | churn | advise)`,
  );
  process.exit(1);
}

main();
