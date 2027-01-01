import { subscribeAnalyticsToSession } from '../analytics/analytics';
import { subscribeRecentSharesToSession } from '../entities/content/recent-shares-poller';
import { subscribeReportedReelsToSession } from '../entities/content/reportedReelStore';
import { subscribeSavedLibraryCacheToSession } from '../entities/info/savedLibraryCache';
import { subscribeSavedLibraryToSession } from '../entities/info/savedLibraryStore';
import { subscribeSavedPlacesPrefetchToSession } from '../entities/info/savedPlacesPrefetch';

let isRegistered = false;

/**
 * 로그인 상태가 바뀔 때 각 모듈이 스스로 정리하도록 구독을 등록합니다.
 * 무엇을 정리할지는 각 모듈이 정하고, 여기는 등록 목록만 둡니다.
 * Metro inlineRequires 때문에 모듈은 처음 쓰일 때 로드되므로, 세션이 정해지기 전에 여기서 한 번에 불러 둡니다.
 */
export function registerSessionSubscriptions() {
  if (isRegistered) return;
  isRegistered = true;
  subscribeAnalyticsToSession();
  subscribeRecentSharesToSession();
  subscribeReportedReelsToSession();
  subscribeSavedPlacesPrefetchToSession();
  subscribeSavedLibraryCacheToSession();
  subscribeSavedLibraryToSession();
}
