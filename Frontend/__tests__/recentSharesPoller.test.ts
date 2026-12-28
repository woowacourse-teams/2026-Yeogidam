import {AppState} from 'react-native';

import {getHistoryReels} from '../src/entities/content/history-api';
import {
  clearRecentShares,
  getRecentSharesSnapshot,
  markRecentSharesDeleted,
  subscribeRecentShares,
  type RecentSharesSubscription,
} from '../src/entities/content/recent-shares-poller';
import type {HistoryReel} from '../src/entities/content/types';

jest.mock('../src/entities/content/history-api', () => ({
  getHistoryReels: jest.fn(),
}));

const snapshot = {reels: [], nextCursor: null};
const subscriptions: RecentSharesSubscription[] = [];
const share = (id: string) => ({id, processing_status: 'COMPLETED'}) as unknown as HistoryReel;

function subscribe(intervalMs: number) {
  const onResult = jest.fn();
  const onError = jest.fn();
  const subscription = subscribeRecentShares({intervalMs, onResult, onError});
  subscriptions.push(subscription);
  return {subscription, onResult, onError};
}

async function tick(ms: number) {
  jest.advanceTimersByTime(ms);
  // 요청 응답과 다음 예약까지 이어지도록 마이크로태스크를 비운다.
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

function setAppState(state: string) {
  Object.defineProperty(AppState, 'currentState', {value: state, configurable: true});
}

beforeEach(() => {
  jest.useFakeTimers();
  setAppState('active');
  jest.mocked(getHistoryReels).mockReset().mockResolvedValue(snapshot);
});

afterEach(() => {
  clearRecentShares();
  subscriptions.splice(0).forEach(subscription => subscription.unsubscribe());
  jest.clearAllTimers();
  jest.useRealTimers();
});

test('구독자가 여럿이어도 가장 짧은 주기로 한 번만 읽고 결과를 모두에게 나눈다', async () => {
  const history = subscribe(3000);
  const badge = subscribe(5000);

  await tick(3000);
  expect(getHistoryReels).toHaveBeenCalledTimes(1);
  expect(getHistoryReels).toHaveBeenCalledWith();
  expect(history.onResult).toHaveBeenCalledWith(snapshot);
  expect(badge.onResult).toHaveBeenCalledWith(snapshot);

  await tick(3000);
  expect(getHistoryReels).toHaveBeenCalledTimes(2);
});

test('짧은 주기의 구독자가 떠나면 남은 구독자의 주기로 돌아간다', async () => {
  const history = subscribe(3000);
  subscribe(5000);

  history.subscription.unsubscribe();
  await tick(3000);
  expect(getHistoryReels).not.toHaveBeenCalled();
  await tick(2000);
  expect(getHistoryReels).toHaveBeenCalledTimes(1);
});

test('구독자가 모두 떠나면 더 읽지 않는다', async () => {
  const {subscription} = subscribe(3000);
  subscription.unsubscribe();

  await tick(10_000);
  expect(getHistoryReels).not.toHaveBeenCalled();
});

test('읽는 중에 refresh를 부르면 같은 요청을 함께 쓴다', async () => {
  let resolve!: (value: typeof snapshot) => void;
  jest.mocked(getHistoryReels).mockImplementationOnce(
    () => new Promise(next => { resolve = next; }),
  );
  const {subscription, onResult} = subscribe(3000);

  const first = subscription.refresh();
  const second = subscription.refresh();
  resolve(snapshot);

  await expect(Promise.all([first, second])).resolves.toEqual([snapshot, snapshot]);
  expect(getHistoryReels).toHaveBeenCalledTimes(1);
  expect(onResult).toHaveBeenCalledTimes(1);
});

test('실패는 모든 구독자의 onError로 알리고 다음 차례에 다시 읽는다', async () => {
  const error = new Error('offline');
  jest.mocked(getHistoryReels).mockRejectedValueOnce(error);
  const history = subscribe(3000);
  const badge = subscribe(5000);

  await tick(3000);
  expect(history.onError).toHaveBeenCalledWith(error);
  expect(badge.onError).toHaveBeenCalledWith(error);

  await tick(3000);
  expect(getHistoryReels).toHaveBeenCalledTimes(2);
  expect(history.onResult).toHaveBeenCalledWith(snapshot);
});

test('백그라운드에서는 읽지 않는다', async () => {
  subscribe(3000);
  setAppState('background');

  await tick(9000);
  expect(getHistoryReels).not.toHaveBeenCalled();

  setAppState('active');
  await tick(3000);
  expect(getHistoryReels).toHaveBeenCalledTimes(1);
});

test('마지막으로 받은 목록을 저장해 두고, 비우면 null로 돌아간다', async () => {
  expect(getRecentSharesSnapshot()).toBeNull();
  subscribe(3000);

  await tick(3000);
  expect(getRecentSharesSnapshot()).toBe(snapshot);

  clearRecentShares();
  expect(getRecentSharesSnapshot()).toBeNull();
});

test('캐시를 비우기 전에 보낸 요청의 응답은 캐시를 되살리지 않는다', async () => {
  let resolveRequest: (value: typeof snapshot) => void = () => undefined;
  jest.mocked(getHistoryReels).mockReturnValueOnce(
    new Promise(resolve => {
      resolveRequest = resolve;
    }),
  );
  const {subscription} = subscribe(3000);
  const pending = subscription.refresh();

  clearRecentShares();
  resolveRequest({reels: [], nextCursor: null});
  await pending;

  expect(getRecentSharesSnapshot()).toBeNull();
});

describe('보관함에서 지운 게시물 표시', () => {
  test('해당하는 공유에만 표시해 모든 구독자에게 나눠 주고, 다시 마운트한 화면에도 남긴다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValue({reels: [share('1'), share('2')], nextCursor: null});
    const savedBox = subscribe(3000);
    const history = subscribe(5000);
    await tick(3000);

    markRecentSharesDeleted(reel => reel.id === '1');

    const marked = {reels: [{...share('1'), deleted_from_library: true}, share('2')], nextCursor: null};
    expect(savedBox.onResult).toHaveBeenLastCalledWith(marked);
    expect(history.onResult).toHaveBeenLastCalledWith(marked);
    expect(getRecentSharesSnapshot()).toEqual(marked);
  });

  test('지우기 전에 보낸 요청의 응답이 늦게 와도 표시가 사라지지 않고, 새 요청은 바로 보낼 수 있다', async () => {
    jest.mocked(getHistoryReels).mockResolvedValueOnce({reels: [share('1')], nextCursor: null});
    const {subscription, onResult} = subscribe(3000);
    await tick(3000);
    let resolveOld: (value: {reels: HistoryReel[]; nextCursor: null}) => void = () => undefined;
    jest.mocked(getHistoryReels).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    const pending = subscription.refresh();

    markRecentSharesDeleted(reel => reel.id === '1');
    onResult.mockClear();
    resolveOld({reels: [share('1')], nextCursor: null});
    await pending;
    expect(onResult).not.toHaveBeenCalled();
    expect(getRecentSharesSnapshot()?.reels[0].deleted_from_library).toBe(true);

    await subscription.refresh();
    expect(getHistoryReels).toHaveBeenCalledTimes(3);
  });

  test('받아 둔 공유 목록이 없어도, 지우기 전에 보낸 요청의 응답은 버린다', async () => {
    let resolveOld: (value: {reels: HistoryReel[]; nextCursor: null}) => void = () => undefined;
    jest.mocked(getHistoryReels).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    const {subscription, onResult} = subscribe(3000);
    const pending = subscription.refresh();

    markRecentSharesDeleted(reel => reel.id === '1');
    resolveOld({reels: [share('1')], nextCursor: null});
    await pending;

    expect(onResult).not.toHaveBeenCalled();
    expect(getRecentSharesSnapshot()).toBeNull();
  });
});
