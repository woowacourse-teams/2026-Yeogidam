import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';

import {
  clearReportedReels,
  markReelReported,
  subscribeReportedReelsToSession,
  useIsReelReported,
} from '../src/entities/content/reportedReelStore';
import type {HistoryReel} from '../src/entities/content/types';
import {resetSessionForTesting, setSession, type Session} from '../src/lib/auth/session';

subscribeReportedReelsToSession();

function reel(id: string, reported?: boolean) {
  return {id, reported} as HistoryReel;
}

/** 화면 하나가 store를 읽는 것처럼 훅을 붙이고, 지금 값과 다시 그린 횟수를 본다. */
function mount(target: HistoryReel) {
  const seen = {isReported: false, renders: 0};
  function Reader() {
    seen.isReported = useIsReelReported(target);
    seen.renders += 1;
    return null;
  }
  act(() => {
    TestRenderer.create(<Reader />);
  });
  return seen;
}

beforeEach(async () => {
  resetSessionForTesting();
  await setSession({status: 'member', memberId: 'member-1'});
  clearReportedReels();
});

test('제보하면 그 게시물을 읽는 화면만 제보한 것으로 다시 그린다', () => {
  const reported = mount(reel('1'));
  const other = mount(reel('2'));

  act(() => markReelReported('1'));

  expect(reported).toEqual({isReported: true, renders: 2});
  expect(other).toEqual({isReported: false, renders: 1});
});

test('서버가 제보했다고 준 게시물은 앱에서 제보하지 않았어도 제보한 것으로 본다', () => {
  expect(mount(reel('1', true)).isReported).toBe(true);
  expect(mount(reel('2', false)).isReported).toBe(false);
});

test.each<[string, Session, boolean]>([
  ['비회원이 되면 비운다', {status: 'guest'}, false],
  ['다른 회원으로 바뀌면 비운다', {status: 'member', memberId: 'member-2'}, false],
  ['같은 회원이면 그대로 둔다', {status: 'member', memberId: 'member-1'}, true],
])('%s', async (_, next, expected) => {
  const seen = mount(reel('1'));
  act(() => markReelReported('1'));

  await act(async () => {
    await setSession(next);
  });

  expect(seen.isReported).toBe(expected);
});
