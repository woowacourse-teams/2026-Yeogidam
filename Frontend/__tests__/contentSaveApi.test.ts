import {
  getInstagramLinkProperties,
  getInstagramLinkShape,
  getLatestProcessingReel,
  getReelProcessingStatus,
  saveContent,
  toReelStatus,
} from '../src/entities/content/api';
import {ReelApiError} from '../src/entities/content/errors';
import {ApiError} from '../src/lib/api/errors';
import {createSpringApiClient} from '../src/lib/api/spring-client';

jest.mock('../src/lib/api/spring-client', () => ({
  createSpringApiClient: jest.fn(() => ({request: jest.fn()})),
}));

const request = (createSpringApiClient as jest.Mock).mock.results[0].value
  .request as jest.Mock;

const share = (
  sharedMediaId: number,
  extractionStatus: string,
  failureReason: string | null = null,
) => ({
  sharedMediaId,
  createdAt: '2026-10-15T00:00:00Z',
  thumbnailUrl: `https://cdn.example.com/${sharedMediaId}.jpg`,
  caption: null,
  author: null,
  extractionStatus,
  failureReason,
  sharedUrl: 'https://www.instagram.com/reel/abc/',
});

beforeEach(() => {
  request.mockReset();
});

test('Spring 추출 상태를 화면 처리 상태로 바꾼다', () => {
  expect(toReelStatus('EXTRACTING')).toBe('PROCESSING');
  expect(toReelStatus('SUCCEEDED')).toBe('COMPLETED');
  expect(toReelStatus('FAILED')).toBe('FAILED');
});

test('일반 URL 저장은 정규화한 주소로 공유 API를 호출하고 응답을 변환한다', async () => {
  request.mockResolvedValue({sharedMediaId: 12, extractionStatus: 'EXTRACTING'});

  await expect(
    saveContent('https://www.instagram.com/reel/abc/?igsh=123', 'url_input', 'client-id'),
  ).resolves.toEqual({reelId: '12', status: 'PROCESSING', reused: false});
  expect(request).toHaveBeenCalledWith('/api/v1/shares', {
    method: 'POST',
    body: {instagramUrl: 'https://www.instagram.com/reel/abc/'},
  });
});

test('사용자가 입력한 릴스 링크의 l 쿼리도 제거해 저장한다', async () => {
  request.mockResolvedValue({sharedMediaId: 12, extractionStatus: 'SUCCEEDED'});
  await saveContent('https://www.instagram.com/reel/DeovQjAvwAB/?l=1', 'url_input');
  expect(request).toHaveBeenCalledWith('/api/v1/shares', {
    method: 'POST',
    body: {instagramUrl: 'https://www.instagram.com/reel/DeovQjAvwAB/'},
  });
});

test('이미 추출이 끝난 공유는 재사용 완료로 돌려준다', async () => {
  request.mockResolvedValue({sharedMediaId: 3, extractionStatus: 'SUCCEEDED'});

  await expect(
    saveContent('https://www.instagram.com/reel/abc/', 'instagram_share'),
  ).resolves.toEqual({reelId: '3', status: 'COMPLETED', reused: true});
});

test.each([
  'https://www.instagram.com/reels/DC6XqabNbND/?igsh=1',
  'https://www.instagram.com/share/reel/BAg-LHRSfV',
  'https://www.instagram.com/share/p/BAg-LHRSfV/',
  'https://www.instagram.com/share/BAg-LHRSfV?igsh=123',
])('/reels·/share 링크(%s)는 주소를 바꾸지 않고 그대로 보낸다', async url => {
  request.mockResolvedValue({sharedMediaId: 12, extractionStatus: 'EXTRACTING'});

  await saveContent(url, 'url_input');

  expect(request).toHaveBeenCalledWith('/api/v1/shares', {
    method: 'POST',
    body: {instagramUrl: url},
  });
});

test.each([
  'https://www.instagram.com/someone/reel/abc/',
  'https://www.instagram.com/explore/p/abc/',
  'https://www.instagram.com/reel/',
  'https://www.instagram.com/reels/',
  'https://www.instagram.com/someone/reels/',
  'https://www.instagram.com/reel/abc/extra/',
  'https://www.instagram.com/share/',
  'https://www.instagram.com/share/stories/abc/',
])('게시물 종류가 경로 맨 앞이 아닌 링크(%s)는 보내지 않는다', async url => {
  await expect(saveContent(url, 'url_input'))
    .rejects.toMatchObject({errorCode: 'REEL400_001'});
  expect(request).not.toHaveBeenCalled();
});

test('지원하지 않는 URL은 추출 요청을 보내지 않는다', async () => {
  await expect(saveContent('https://example.com/reel/abc', 'url_input'))
    .rejects.toMatchObject({errorCode: 'REEL400_001'});
  expect(request).not.toHaveBeenCalled();
});

test('서버 오류 코드와 문구를 유지하고 401은 로그인 필요로 바꾼다', async () => {
  request.mockRejectedValueOnce(new ApiError({
    kind: 'http',
    status: 400,
    errorCode: 'MEDIA400_010',
    message: '올바른 인스타그램 링크 형식이 아닙니다.',
  }));
  const invalid = saveContent('https://www.instagram.com/reel/abc/', 'url_input');
  await expect(invalid).rejects.toBeInstanceOf(ReelApiError);
  await expect(invalid).rejects.toMatchObject({
    errorCode: 'MEDIA400_010',
    message: '올바른 인스타그램 링크 형식이 아닙니다.',
    status: 400,
  });

  request.mockRejectedValueOnce(new ApiError({
    kind: 'http',
    status: 401,
    errorCode: 'AUTH401_004',
    message: '로그인이 필요한 요청입니다.',
  }));
  await expect(saveContent('https://www.instagram.com/reel/abc/', 'url_input'))
    .rejects.toMatchObject({errorCode: 'AUTH401_001'});

  request.mockRejectedValueOnce(new ApiError({kind: 'timeout', message: 'timeout'}));
  await expect(saveContent('https://www.instagram.com/reel/abc/', 'url_input'))
    .rejects.toMatchObject({errorCode: 'CLIENT000_002', retryable: true});

  request.mockRejectedValueOnce(new ApiError({kind: 'network', message: 'offline'}));
  await expect(saveContent('https://www.instagram.com/reel/abc/', 'url_input'))
    .rejects.toMatchObject({errorCode: 'CLIENT000_001', retryable: true});
});

test('상태 조회는 공유 목록에서 같은 ID를 찾아 화면 모델로 바꾼다', async () => {
  request.mockResolvedValue({
    sharedMedias: [share(13, 'EXTRACTING'), share(12, 'FAILED', 'PLACE_NOT_MATCHED')],
    nextCursor: null,
  });

  await expect(getReelProcessingStatus('12')).resolves.toEqual({
    id: '12',
    processing_status: 'FAILED',
    failure_reason: 'PLACE_NOT_MATCHED',
    instagram_thumbnail_url: 'https://cdn.example.com/12.jpg',
    created_at: '2026-10-15T00:00:00Z',
  });
  expect(request).toHaveBeenCalledWith('/api/v1/shares');
  await expect(getReelProcessingStatus('99')).resolves.toBeNull();
});

test('최신 처리중 릴스는 목록의 첫 EXTRACTING 공유다', async () => {
  request.mockResolvedValue({
    sharedMedias: [share(14, 'SUCCEEDED'), share(13, 'EXTRACTING'), share(12, 'EXTRACTING')],
    nextCursor: null,
  });

  await expect(getLatestProcessingReel()).resolves.toMatchObject({
    id: '13',
    processing_status: 'PROCESSING',
  });
});

test.each([
  ['https://www.instagram.com/reel/abc/extra/', 'reel'],
  ['https://www.instagram.com/reels/', 'reels'],
  ['https://instagram.com/p/', 'p'],
  ['https://www.instagram.com/share/', 'share'],
  ['https://www.instagram.com/share/reel/', 'share_reel'],
  ['https://www.instagram.com/share/p/', 'share_p'],
  ['https://www.instagram.com/stories/someone/123/', 'stories'],
  ['https://www.instagram.com/someone/', 'profile'],
  ['https://www.instagram.com/someone/reel/abc/', 'other_instagram'],
  ['https://www.instagram.com/', 'other_instagram'],
  ['https://example.com/reel/abc/', 'not_instagram'],
  ['맛집 저장', 'not_url'],
])('막힌 링크 %s의 모양은 %s다', (url, shape) => {
  expect(getInstagramLinkShape(url)).toBe(shape);
});

test.each([
  [
    'https://www.instagram.com/someone/reel/abc/?igsh=1',
    {link_shape: 'other_instagram', link_path_pattern: '/{x}/reel/{x}/'},
  ],
  [
    'https://www.instagram.com/',
    {link_shape: 'other_instagram', link_path_pattern: '/'},
  ],
  [
    'https://www.instagram.com/a/b/c/d/e/',
    {link_shape: 'other_instagram', link_path_pattern: '/{x}/{x}/{x}/{x}/.../'},
  ],
  ['https://www.instagram.com/stories/someone/123/', {link_shape: 'stories'}],
  ['맛집 저장', {link_shape: 'not_url'}],
])('막힌 링크 %s는 %o로 남긴다', (url, properties) => {
  expect(getInstagramLinkProperties(url)).toEqual(properties);
});
