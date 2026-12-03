import { useSyncExternalStore } from 'react';

/**
 * 앱 전체가 함께 보는 로그인 상태입니다.
 * 실제 저장은 Keychain(spring-session)이 하고, 여기는 확인된 결과를 메모리에 들고 있습니다.
 * - loading: 앱 시작 후 아직 Keychain을 확인하지 않음
 * - guest: 로그인하지 않은 비회원
 * - member: 로그인한 회원. 오래된 세션은 회원 ID가 없을 수 있습니다.
 */
export type Session =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'member'; memberId: string | null };

/**
 * 로그인 상태가 바뀔 때 부릅니다. 첫 화면 전에 끝나야 하는 준비(캐시 읽기 등)는 Promise를 돌려주면
 * `setSession`을 기다리는 쪽이 끝날 때까지 기다립니다.
 */
type SessionListener = (
  next: Session,
  previous: Session,
) => void | Promise<unknown>;

const LOADING_SESSION: Session = { status: 'loading' };

let currentSession: Session = LOADING_SESSION;
const listeners = new Set<SessionListener>();

function isSameSession(a: Session, b: Session) {
  if (a.status !== b.status) return false;
  return a.status !== 'member' || a.memberId === (b as typeof a).memberId;
}

export function getSession(): Session {
  return currentSession;
}

/** 회원이면 회원 ID, 아니면 null입니다. */
export function getSessionMemberId(): string | null {
  return currentSession.status === 'member' ? currentSession.memberId : null;
}

export function onSessionChange(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * 로그인 상태를 바꾸고, 구독한 모듈들의 준비 작업이 모두 끝나면 resolve합니다.
 * 한 모듈이 실패해도 나머지는 진행합니다.
 * 지금은 App의 로그인 흐름에서만 부릅니다. 로그인 흐름을 이 모듈로 옮기면 외부 export를 없앱니다.
 */
export async function setSession(next: Session): Promise<void> {
  const previous = currentSession;
  if (isSameSession(previous, next)) return;
  currentSession = next;
  const pending = [...listeners].map(listener => {
    try {
      return listener(next, previous);
    } catch {
      return undefined;
    }
  });
  await Promise.allSettled(pending);
}

/**
 * 테스트마다 앱을 새로 띄우는 것처럼 처음 상태로 돌립니다.
 * 모듈이 로드될 때 등록한 구독은 유지해야 해서 listener는 지우지 않고, 알림도 보내지 않습니다.
 */
export function resetSessionForTesting() {
  currentSession = LOADING_SESSION;
}

function subscribe(onStoreChange: () => void) {
  return onSessionChange(() => {
    onStoreChange();
  });
}

/** 회원 ID가 바뀌었는지(비회원 → 회원, 회원 → 다른 회원, 회원 → 비회원) 확인합니다. */
export function isMemberChanged(next: Session, previous: Session) {
  const nextId = next.status === 'member' ? next.memberId : null;
  const previousId = previous.status === 'member' ? previous.memberId : null;
  return nextId !== previousId;
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession);
}

export function useIsGuest(): boolean {
  return useSession().status === 'guest';
}
