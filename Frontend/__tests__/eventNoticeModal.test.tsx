import React from 'react';
import {Modal} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  EVENT_NOTICES,
  EventNotice,
  EventNoticeModal,
} from '../src/components/EventNoticeModal';

const SESSION_NOTICE: EventNotice = {
  id: 'test-session-notice',
  title: '점검 안내',
  body: [{kind: 'text', text: '점검 중이에요.'}],
  startsAt: new Date('2026-12-19T00:00:00+09:00'),
  endsAt: new Date('2026-12-19T02:00:00+09:00'),
  screens: ['auth', 'main'],
  dismissal: 'session',
};

const ONCE_NOTICE: EventNotice = {
  id: 'test-once-notice',
  title: '공유 안내',
  body: [{kind: 'text', text: '공유가 안 될 때가 있어요.'}],
  startsAt: new Date('2026-12-18T00:00:00+09:00'),
  endsAt: null,
  screens: ['main'],
  dismissal: 'once',
};

const TEST_NOTICES = [SESSION_NOTICE, ONCE_NOTICE];

const at = (iso: string) => () => new Date(iso);
const DURING_MAINTENANCE = at('2026-12-19T01:00:00+09:00');
const AFTER_MAINTENANCE = at('2026-12-19T02:00:00+09:00');

type Props = React.ComponentProps<typeof EventNoticeModal>;

// 공지 시작·종료 시각에 맞춘 타이머가 남지 않도록 테스트가 끝나면 모두 내린다.
const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function render(props: Partial<Props> = {}) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <EventNoticeModal
        enabled
        notices={TEST_NOTICES}
        now={DURING_MAINTENANCE}
        screen="main"
        {...props}
      />,
    );
  });
  mounted.push(renderer);
  return renderer;
}

function isVisible(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root.findByType(Modal).props.visible;
}

// 떠 있는 공지의 제목. 아무것도 떠 있지 않으면 null.
function visibleTitle(renderer: ReactTestRenderer.ReactTestRenderer) {
  if (!isVisible(renderer)) return null;
  return renderer.root.findByProps({accessibilityRole: 'header'}).props.children;
}

function pressConfirm(renderer: ReactTestRenderer.ReactTestRenderer) {
  const button = renderer.root.findByProps({testID: 'event-notice-confirm-button'});
  return ReactTestRenderer.act(async () => button.props.onPress());
}

function pressAndroidBack(renderer: ReactTestRenderer.ReactTestRenderer) {
  return ReactTestRenderer.act(async () =>
    renderer.root.findByType(Modal).props.onRequestClose(),
  );
}

beforeEach(async () => {
  await Promise.all(
    [...TEST_NOTICES, ...EVENT_NOTICES].map(notice =>
      AsyncStorage.removeItem(`@yeogidam/dismissed-event-notice/${notice.id}`),
    ),
  );
});

afterEach(() => {
  ReactTestRenderer.act(() => {
    mounted.splice(0).forEach(renderer => renderer.unmount());
  });
});

test('노출 기간 안에서만 공지를 보여준다', async () => {
  const before = await render({
    notices: [SESSION_NOTICE],
    now: at('2026-12-18T23:59:59+09:00'),
  });
  expect(visibleTitle(before)).toBeNull();

  const during = await render({notices: [SESSION_NOTICE]});
  expect(visibleTitle(during)).toBe('점검 안내');

  const after = await render({notices: [SESSION_NOTICE], now: AFTER_MAINTENANCE});
  expect(visibleTitle(after)).toBeNull();
});

test('종료 시각이 없는 공지는 시작한 뒤 계속 보여준다', async () => {
  const renderer = await render({
    notices: [ONCE_NOTICE],
    now: at('2027-06-01T12:00:00+09:00'),
  });
  expect(visibleTitle(renderer)).toBe('공유 안내');
});

test('다른 모달이 떠 있는 동안에는 공지를 미룬다', async () => {
  const onBlockingChange = jest.fn();
  const renderer = await render({enabled: false, onBlockingChange});

  expect(isVisible(renderer)).toBe(false);
  // 미루는 동안에도 뒤에 띄울 모달이 먼저 뜨지 않게 막는다.
  expect(onBlockingChange).toHaveBeenLastCalledWith(true);
});

test('공지마다 정한 화면에서만 보여준다', async () => {
  const auth = await render({notices: [ONCE_NOTICE], screen: 'auth'});
  expect(visibleTitle(auth)).toBeNull();

  const main = await render({notices: [ONCE_NOTICE], screen: 'main'});
  expect(visibleTitle(main)).toBe('공유 안내');

  const none = await render({notices: [SESSION_NOTICE], screen: null});
  expect(visibleTitle(none)).toBeNull();
});

test('띄울 공지가 없으면 뒤에 띄울 모달을 막지 않는다', async () => {
  const onBlockingChange = jest.fn();
  await render({notices: [ONCE_NOTICE], screen: 'auth', onBlockingChange});
  expect(onBlockingChange).toHaveBeenLastCalledWith(false);
});

test('앞 공지를 먼저 보여주고, 닫으면 다음 공지를 보여준다', async () => {
  const renderer = await render();
  expect(visibleTitle(renderer)).toBe('점검 안내');

  await pressConfirm(renderer);
  expect(visibleTitle(renderer)).toBe('공유 안내');

  await pressConfirm(renderer);
  expect(visibleTitle(renderer)).toBeNull();
});

test('session 공지는 닫아도 다음 실행에 다시 보여준다', async () => {
  const renderer = await render({notices: [SESSION_NOTICE]});
  await pressConfirm(renderer);
  expect(visibleTitle(renderer)).toBeNull();

  const reopened = await render({notices: [SESSION_NOTICE]});
  expect(visibleTitle(reopened)).toBe('점검 안내');
});

test('once 공지는 한 번 닫으면 다시 실행해도 보여주지 않는다', async () => {
  const renderer = await render({notices: [ONCE_NOTICE]});
  await pressConfirm(renderer);
  expect(visibleTitle(renderer)).toBeNull();

  const reopened = await render({notices: [ONCE_NOTICE]});
  expect(visibleTitle(reopened)).toBeNull();
});

test('안드로이드 뒤로가기는 once 공지도 이번 실행에서만 숨긴다', async () => {
  const renderer = await render({notices: [ONCE_NOTICE]});
  await pressAndroidBack(renderer);
  expect(visibleTitle(renderer)).toBeNull();

  const reopened = await render({notices: [ONCE_NOTICE]});
  expect(visibleTitle(reopened)).toBe('공유 안내');
});

test('앱을 켜 둔 채 시작·종료 시각을 넘기면 바로 반영한다', async () => {
  jest.useFakeTimers();
  try {
    let current = new Date('2026-12-18T23:59:00+09:00');
    const renderer = await render({
      notices: [SESSION_NOTICE],
      now: () => current,
    });
    expect(visibleTitle(renderer)).toBeNull();

    current = new Date('2026-12-19T00:00:00+09:00');
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(60 * 1000);
    });
    expect(visibleTitle(renderer)).toBe('점검 안내');

    current = new Date('2026-12-19T02:00:00+09:00');
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(2 * 60 * 60 * 1000);
    });
    expect(visibleTitle(renderer)).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

describe('실제 공지 목록', () => {
  test('점검 시간에는 로그인 화면에도 점검 안내를 보여준다', async () => {
    const renderer = await render({notices: EVENT_NOTICES, screen: 'auth'});
    expect(visibleTitle(renderer)).toBe('서비스 점검 안내');

    await pressConfirm(renderer);
    expect(visibleTitle(renderer)).toBeNull();
  });

  test('점검 시간에 메인 화면에서는 점검 안내 다음에 인스타그램 공유 안내를 보여준다', async () => {
    const renderer = await render({notices: EVENT_NOTICES, screen: 'main'});
    expect(visibleTitle(renderer)).toBe('서비스 점검 안내');

    await pressConfirm(renderer);
    expect(visibleTitle(renderer)).toBe('인스타그램 공유 안내');
  });

  test('점검이 끝나면 메인 화면에서 인스타그램 공유 안내만 보여준다', async () => {
    const main = await render({
      notices: EVENT_NOTICES,
      now: AFTER_MAINTENANCE,
      screen: 'main',
    });
    expect(visibleTitle(main)).toBe('인스타그램 공유 안내');

    const auth = await render({
      notices: EVENT_NOTICES,
      now: AFTER_MAINTENANCE,
      screen: 'auth',
    });
    expect(visibleTitle(auth)).toBeNull();
  });
});
