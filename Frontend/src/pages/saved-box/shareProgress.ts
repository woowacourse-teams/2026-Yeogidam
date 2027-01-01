import type {
  HistoryReel,
  ReelProcessingStatus,
  SaveSource,
} from '../../entities/content/types';

// useShareProgress가 쓰는 계산입니다.

type ProcessingReelInput = {
  id: string;
  status: ReelProcessingStatus['processing_status'];
  failureReason?: string | null;
};

/** 서버의 공유 목록에 잡히기 전까지 최근 공유 줄에 보여 줄 공유를 만듭니다. 썸네일은 아직 없습니다. */
export function createProcessingReel({
  id,
  status,
  failureReason = null,
}: ProcessingReelInput): ReelProcessingStatus {
  return {
    id,
    processing_status: status,
    failure_reason: failureReason,
    instagram_thumbnail_url: null,
    created_at: new Date().toISOString(),
  };
}

/** 서버가 접수하기 전에 앱이 붙인 ID인지 봅니다. 서버에는 없는 ID라 상태를 물을 수 없습니다. */
export function isTemporaryShareId(id: string) {
  return id.startsWith('manual-') || id.startsWith('share-');
}

/** 공유 목록의 공유에서 장소 찾기 상태에 쓰는 값만 꺼냅니다. */
export function toProcessingReel(reel: HistoryReel): ReelProcessingStatus {
  return {
    id: reel.id,
    processing_status: reel.processing_status,
    failure_reason: reel.failure_reason,
    instagram_thumbnail_url: reel.instagram_thumbnail_url,
    created_at: reel.created_at,
  };
}

type RecentRowInput = {
  /** 서버에서 받은 공유 목록입니다. */
  sharedReels: HistoryReel[];
  /** 장소를 찾는 중이거나 방금 끝난 공유입니다. */
  processingReel: ReelProcessingStatus | null;
  /** processingReel을 링크로 저장했는지, 공유 시트로 보냈는지입니다. */
  saveSource: SaveSource | undefined;
};

/**
 * 최근 공유 줄에 보여 줄 공유를 정합니다. 방금 저장한 공유는 서버 목록에 잡히기 전에도 맨 앞에 보여 줍니다.
 * 서버가 접수한 실패 항목은 보여 주되, 요청 자체가 실패한 임시 카드는 숨깁니다.
 * 공유 확장의 실패 결과는 기기에 남아 앱을 켤 때 복원되므로 서버 목록에 있을 때만 보여 줍니다.
 */
export function getRecentRowReels({
  sharedReels,
  processingReel,
  saveSource,
}: RecentRowInput): HistoryReel[] {
  if (
    !processingReel ||
    (processingReel.processing_status === 'FAILED' &&
      (processingReel.id.startsWith('manual-failed-') ||
        saveSource !== 'url_input')) ||
    sharedReels.some(reel => reel.id === processingReel.id)
  ) {
    return sharedReels;
  }
  const pendingReel: HistoryReel = {
    id: processingReel.id,
    instagram_url: null,
    instagram_title: null,
    instagram_description: null,
    instagram_author_username: null,
    instagram_thumbnail_url: processingReel.instagram_thumbnail_url,
    processing_status: processingReel.processing_status,
    failure_reason: null,
    save_mode: null,
    created_at: processingReel.created_at,
  };
  return [pendingReel, ...sharedReels];
}

/** 두 공유 목록의 내용이 같은지 봅니다. */
export function isSameHistoryReels(current: HistoryReel[], next: HistoryReel[]) {
  return (
    current.length === next.length &&
    current.every((reel, index) => {
      const nextReel = next[index] as Record<string, unknown>;
      const keys = Object.keys(reel);
      return (
        keys.length === Object.keys(nextReel).length &&
        keys.every(key => (reel as Record<string, unknown>)[key] === nextReel[key])
      );
    })
  );
}
