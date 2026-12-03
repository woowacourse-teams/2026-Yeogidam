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

type SessionListener = (next: Session, previous: Session) => void;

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
 * 로그인 상태를 바꿉니다. 지금은 App의 로그인 흐름에서만 부릅니다.
 * 로그인 흐름을 이 모듈로 옮기면 외부 export를 없앱니다.
 */
export function setSession(next: Session) {
  const previous = currentSession;
  if (isSameSession(previous, next)) return;
  currentSession = next;
  listeners.forEach(listener => listener(next, previous));
}

/**
 * 테스트마다 앱을 새로 띄우는 것처럼 처음 상태로 돌립니다.
 * 모듈이 로드될 때 등록한 구독은 유지해야 해서 listener는 지우지 않고, 알림도 보내지 않습니다.
 */
export function resetSessionForTesting() {
  currentSession = LOADING_SESSION;
}

function subscribe(onStoreChange: () => void) {
  return onSessionChange(() => onStoreChange());
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession);
}

export function useIsGuest(): boolean {
  return useSession().status === 'guest';
}
