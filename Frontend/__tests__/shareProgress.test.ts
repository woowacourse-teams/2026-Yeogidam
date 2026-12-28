import type { HistoryReel } from '../src/entities/content/types';
import {
  createProcessingReel,
  getRecentRowReels,
  isSameHistoryReels,
  toProcessingReel,
} from '../src/pages/saved-box/shareProgress';

const createdAt = '2026-12-28T00:00:00.000Z';

const reel = (id: string, overrides: Partial<HistoryReel> = {}): HistoryReel => ({
  id,
  instagram_url: `https://www.instagram.com/reel/${id}/`,
  instagram_title: null,
  instagram_description: null,
  instagram_author_username: null,
  instagram_thumbnail_url: null,
  processing_status: 'COMPLETED',
  failure_reason: null,
  save_mode: null,
  created_at: createdAt,
  ...overrides,
});

describe('createProcessingReel', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(createdAt) });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('지금 시각에 만든 것으로 두고, 실패 이유를 주지 않으면 null로 둔다', () => {
    expect(
      createProcessingReel({ id: 'new', status: 'PROCESSING' }),
    ).toEqual({
      id: 'new',
      processing_status: 'PROCESSING',
      failure_reason: null,
      instagram_thumbnail_url: null,
      created_at: createdAt,
    });
  });
});

describe('toProcessingReel', () => {
  test('공유 목록의 공유에서 상태에 쓰는 다섯 값만 꺼낸다', () => {
    expect(
      toProcessingReel(
        reel('shared', {
          instagram_title: '성수 카페',
          instagram_thumbnail_url: 'https://cdn.example.com/1.jpg',
          processing_status: 'FAILED',
          failure_reason: 'NO_PLACE',
        }),
      ),
    ).toEqual({
      id: 'shared',
      processing_status: 'FAILED',
      failure_reason: 'NO_PLACE',
      instagram_thumbnail_url: 'https://cdn.example.com/1.jpg',
      created_at: createdAt,
    });
  });
});

describe('getRecentRowReels', () => {
  const sharedReels = [reel('old')];
  const ids = (reels: HistoryReel[]) => reels.map(item => item.id);

  test('찾는 중인 공유가 없으면 서버에서 받은 배열을 그대로 돌려준다', () => {
    expect(
      getRecentRowReels({
        sharedReels,
        processingReel: null,
        saveSource: undefined,
      }),
    ).toBe(sharedReels);
  });

  test('방금 저장한 공유는 서버 목록에 잡히기 전에도 맨 앞에 보여 준다', () => {
    const row = getRecentRowReels({
      sharedReels,
      processingReel: createProcessingReel({ id: 'new', status: 'PROCESSING' }),
      saveSource: 'url_input',
    });

    expect(ids(row)).toEqual(['new', 'old']);
    expect(row[0].processing_status).toBe('PROCESSING');
  });

  test('서버 목록에 잡히면 두 번 보여 주지 않는다', () => {
    expect(
      getRecentRowReels({
        sharedReels,
        processingReel: createProcessingReel({ id: 'old', status: 'PROCESSING' }),
        saveSource: 'url_input',
      }),
    ).toBe(sharedReels);
  });

  test('실패한 공유는 서버가 접수한 링크만 보여 준다', () => {
    const accepted = createProcessingReel({ id: 'new', status: 'FAILED' });
    const notSent = createProcessingReel({
      id: 'manual-failed-1',
      status: 'FAILED',
    });

    expect(
      ids(
        getRecentRowReels({
          sharedReels,
          processingReel: accepted,
          saveSource: 'url_input',
        }),
      ),
    ).toEqual(['new', 'old']);
    expect(
      getRecentRowReels({
        sharedReels,
        processingReel: notSent,
        saveSource: 'url_input',
      }),
    ).toBe(sharedReels);
    // 공유 시트의 실패는 기기에 남아 앱을 켤 때 복원되므로 보여 주지 않는다.
    expect(
      getRecentRowReels({
        sharedReels,
        processingReel: accepted,
        saveSource: 'instagram_share',
      }),
    ).toBe(sharedReels);
  });
});

describe('isSameHistoryReels', () => {
  test('내용이 같은 새 배열은 같다고 본다', () => {
    expect(isSameHistoryReels([reel('a'), reel('b')], [reel('a'), reel('b')])).toBe(true);
  });

  test('개수, 순서, 값, 칸이 하나라도 다르면 다르다고 본다', () => {
    expect(isSameHistoryReels([reel('a')], [reel('a'), reel('b')])).toBe(false);
    expect(isSameHistoryReels([reel('a'), reel('b')], [reel('b'), reel('a')])).toBe(false);
    expect(
      isSameHistoryReels([reel('a')], [reel('a', { processing_status: 'FAILED' })]),
    ).toBe(false);
    expect(
      isSameHistoryReels([reel('a')], [reel('a', { deleted_from_library: true })]),
    ).toBe(false);
  });
});
