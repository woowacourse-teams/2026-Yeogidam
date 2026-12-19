import {ApiError} from '../../lib/api/errors';
import {createSpringApiClient} from '../../lib/api/spring-client';
import type {
  ContentType,
  SaveInstagramReelResponse,
  SaveSource,
  ReelProcessingStatus,
} from './types';
import {ReelApiError, type ReelErrorCode} from './errors';

const client = createSpringApiClient();
/** 상태 폴링은 공유 목록 첫 페이지(서버 기본 50건)에서 찾습니다. */
const SHARE_STATUS_PAGE_PATH = '/api/v1/shares';

export type SpringExtractionStatus = 'EXTRACTING' | 'SUCCEEDED' | 'FAILED';

type SpringShareResponse = {
  sharedMediaId: number;
  extractionStatus: SpringExtractionStatus;
};

export type SpringShareHistoryItem = {
  sharedMediaId: number;
  createdAt: string;
  thumbnailUrl: string | null;
  caption: string | null;
  author: string | null;
  extractionStatus: SpringExtractionStatus;
  failureReason: string | null;
  sharedUrl: string | null;
  /** 서버가 제공하지 않는 이전 응답에서는 없을 수 있습니다. */
  reported?: boolean;
  /** 보관함에서 삭제된 시각. 서버가 이 필드를 내려주기 전에는 없을 수 있습니다. */
  deletedAt?: string | null;
};

type SpringShareHistoryResponse = {
  sharedMedias: SpringShareHistoryItem[];
};

export function toReelStatus(
  status: SpringExtractionStatus | string,
): SaveInstagramReelResponse['status'] {
  switch (status) {
    case 'SUCCEEDED':
      return 'COMPLETED';
    case 'FAILED':
      return 'FAILED';
    default:
      return 'PROCESSING';
  }
}

/** Spring 요청 실패를 화면이 쓰는 ReelApiError로 바꿉니다. 서버 errorCode와 문구는 유지합니다. */
export function toReelApiError(error: unknown): ReelApiError {
  if (error instanceof ReelApiError) return error;
  if (!(error instanceof ApiError)) {
    return new ReelApiError({
      errorCode: 'CLIENT000_003',
      message: '응답을 처리하지 못했어요.',
    });
  }

  if (error.status === 401 || error.kind === 'auth') {
    return new ReelApiError({
      errorCode: 'AUTH401_001',
      message: '로그인이 필요해요.',
      status: 401,
    });
  }
  if (error.kind === 'timeout') {
    return new ReelApiError({
      errorCode: 'CLIENT000_002',
      message: '응답이 늦어지고 있어요. 잠시 후 다시 시도해주세요.',
      retryable: true,
    });
  }
  if (error.kind === 'network' || error.kind === 'cancelled') {
    return new ReelApiError({
      errorCode: 'CLIENT000_001',
      message: '인터넷 연결을 확인해주세요.',
      retryable: true,
    });
  }
  if (error.kind === 'http') {
    const status = error.status ?? null;
    const serverError = status !== null && status >= 500;
    return new ReelApiError({
      errorCode: (error.errorCode ??
        (serverError ? 'COMMON500_001' : 'COMMON400_001')) as ReelErrorCode,
      message: error.message,
      retryable: serverError || status === 429,
      status,
      ...(error.errorCode?.startsWith('MEDIA400_') ? {field: 'instagramUrl'} : {}),
    });
  }
  return new ReelApiError({
    errorCode: 'CLIENT000_003',
    message: '응답을 처리하지 못했어요.',
  });
}

export function detectContentType(url: string): ContentType {
  return normalizeInstagramContentUrl(url) ? 'instagram_reel' : 'unsupported';
}

const INSTAGRAM_POST_TYPES = ['reel', 'p'];

/**
 * 링크가 어떤 모양인지 PostHog에 남길 값입니다. 주소 전체나 게시물 코드는 남기지 않습니다.
 * 인스타그램이 링크 모양을 또 바꾸면 `other_instagram`이 늘어나는 것으로 알 수 있습니다.
 * PostHog에 남길 때는 `getInstagramLinkProperties`를 씁니다.
 * Android `ShareActivity.kt`, iOS `ShareIntentStorage.swift`의 같은 함수와 값을 맞춥니다.
 */
export type InstagramLinkShape =
  | 'reel'
  | 'reels'
  | 'p'
  | 'share'
  | 'share_p'
  | 'share_reel'
  | 'stories'
  | 'profile'
  | 'other_instagram'
  | 'not_instagram'
  | 'not_url';

export function getInstagramLinkShape(url: string): InstagramLinkShape {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url.trim());
  } catch {
    return 'not_url';
  }
  const hostname = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
  if (hostname !== 'instagram.com') return 'not_instagram';

  const [first, second, ...rest] = parsedUrl.pathname.split('/').filter(Boolean);
  if (first === 'reel' || first === 'reels' || first === 'p') return first;
  if (first === 'share') {
    if (second === 'reel') return 'share_reel';
    if (second === 'p') return 'share_p';
    return 'share';
  }
  if (first === 'stories') return 'stories';
  if (first && !second && rest.length === 0) return 'profile';
  return 'other_instagram';
}

/** 경로 틀에 그대로 남기는 단어입니다. 나머지 경로는 모두 `{x}`로 가립니다. */
const LINK_PATH_KEPT_WORDS = ['reel', 'reels', 'p', 'share', 'stories'];
/** 경로 틀에 남기는 경로 칸 수입니다. 더 있으면 끝에 `...`을 붙입니다. */
const LINK_PATH_MAX_PARTS = 4;

/**
 * 막힌 링크를 PostHog에 남길 속성으로 바꿉니다.
 * `other_instagram`이면 어떤 모양인지 알 수 있게 `link_path_pattern`을 함께 남깁니다.
 * 예: `https://www.instagram.com/someone/reel/abc/?igsh=1` → `/{x}/reel/{x}/`
 * 허용한 단어 외에는 모두 `{x}`로 가리고 쿼리는 버리므로 아이디나 게시물 코드는 남지 않습니다.
 * Android `ShareActivity.kt`, iOS `ShareIntentStorage.swift`의 같은 함수와 값을 맞춥니다.
 */
export function getInstagramLinkProperties(url: string): {
  link_shape: InstagramLinkShape;
  link_path_pattern?: string;
} {
  const linkShape = getInstagramLinkShape(url);
  if (linkShape !== 'other_instagram') return {link_shape: linkShape};

  const pathParts = new URL(url.trim()).pathname.split('/').filter(Boolean);
  return {
    link_shape: linkShape,
    link_path_pattern: toLinkPathPattern(pathParts),
  };
}

function toLinkPathPattern(pathParts: string[]): string {
  const keptParts = pathParts
    .slice(0, LINK_PATH_MAX_PARTS)
    .map(part => (LINK_PATH_KEPT_WORDS.includes(part) ? part : '{x}'));
  if (pathParts.length > LINK_PATH_MAX_PARTS) keptParts.push('...');
  return `/${keptParts.map(part => `${part}/`).join('')}`;
}

/**
 * 인스타그램 게시물 링크면 서버에 보낼 주소를, 아니면 null을 돌려줍니다.
 * - `/reel/{코드}`, `/p/{코드}`: 경로 맨 앞만 보고 `https://www.instagram.com/{종류}/{코드}/`로 정리합니다.
 * - `/reels/{코드}`, `/share/...`: 서버가 처리하므로 주소를 바꾸지 않고 그대로 보냅니다.
 *   `/share/` 뒤의 값은 게시물 코드가 아니라 공유용 값이고, 실제 게시물 주소로 바꾸는 일은 서버가 합니다.
 */
export function normalizeInstagramContentUrl(url: string): string | null {
  try {
    const trimmedUrl = url.trim();
    const parsedUrl = new URL(trimmedUrl);
    const hostname = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    if (hostname !== 'instagram.com') return null;

    const [first, second, third, ...rest] = parsedUrl.pathname
      .split('/')
      .filter(Boolean);

    if (INSTAGRAM_POST_TYPES.includes(first) && second && !third) {
      return `https://www.instagram.com/${first}/${second}/`;
    }

    const isReelsLink = first === 'reels' && Boolean(second) && !third;
    const isShareLink =
      first === 'share' &&
      rest.length === 0 &&
      ((second && !third) ||
        (INSTAGRAM_POST_TYPES.includes(second) && Boolean(third)));
    if (isReelsLink || isShareLink) return trimmedUrl;
  } catch {
    // The caller handles unsupported or malformed URLs uniformly.
  }

  return null;
}

/**
 * 링크를 서버에 공유합니다. 서버에는 멱등키가 없어 매 요청마다 새 공유가 생기므로
 * source와 clientRequestId는 화면 호환을 위해서만 받고 보내지 않습니다.
 */
export async function saveInstagramReel(
  instagramUrl: string,
  _source: SaveSource,
  _clientRequestId?: string,
): Promise<SaveInstagramReelResponse> {
  let response: SpringShareResponse;
  try {
    response = await client.request<SpringShareResponse>('/api/v1/shares', {
      method: 'POST',
      body: {instagramUrl},
    });
  } catch (error) {
    throw toReelApiError(error);
  }

  if (response?.sharedMediaId == null || !response.extractionStatus) {
    throw new ReelApiError({
      errorCode: 'CLIENT000_003',
      message: '응답을 처리하지 못했어요.',
    });
  }

  return {
    reelId: String(response.sharedMediaId),
    status: toReelStatus(response.extractionStatus),
    reused: response.extractionStatus === 'SUCCEEDED',
  };
}

export async function saveContent(
  url: string,
  source: SaveSource,
  clientRequestId?: string,
): Promise<SaveInstagramReelResponse> {
  const normalizedUrl = normalizeInstagramContentUrl(url);

  if (!normalizedUrl) {
    throw new ReelApiError({
      errorCode: 'REEL400_001',
      message: '지원하지 않는 링크입니다. Instagram 게시물 링크를 입력해주세요.',
      retryable: false,
      field: 'instagramUrl',
    });
  }

  return saveInstagramReel(normalizedUrl, source, clientRequestId);
}

function toReelProcessingStatus(item: SpringShareHistoryItem): ReelProcessingStatus {
  return {
    id: String(item.sharedMediaId),
    processing_status: toReelStatus(item.extractionStatus),
    failure_reason: item.failureReason,
    instagram_thumbnail_url: item.thumbnailUrl,
    created_at: item.createdAt,
  };
}

async function getRecentShares(): Promise<SpringShareHistoryItem[]> {
  try {
    const response = await client.request<SpringShareHistoryResponse>(
      SHARE_STATUS_PAGE_PATH,
    );
    return response?.sharedMedias ?? [];
  } catch (error) {
    throw toReelApiError(error);
  }
}

/**
 * 서버에 단건 상태 조회 API가 없어 최근 공유 목록 첫 페이지에서 찾습니다.
 * 목록에 없으면 null을 돌려줍니다.
 */
export async function getReelProcessingStatus(
  reelId: string,
): Promise<ReelProcessingStatus | null> {
  const shares = await getRecentShares();
  const item = shares.find(share => String(share.sharedMediaId) === reelId);
  return item ? toReelProcessingStatus(item) : null;
}

/** 현재 로그인한 사용자의 최신 처리중 릴스를 복원합니다. */
export async function getLatestProcessingReel(): Promise<ReelProcessingStatus | null> {
  const shares = await getRecentShares();
  const item = shares.find(share => share.extractionStatus === 'EXTRACTING');
  return item ? toReelProcessingStatus(item) : null;
}
