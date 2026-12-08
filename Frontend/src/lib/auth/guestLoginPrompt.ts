import { useSyncExternalStore } from 'react';

import { getSession, onSessionChange } from './session';

/**
 * 비회원이 회원 기능을 누르면 띄우는 로그인 안내(GuestLoginPrompt)의 표시 여부입니다.
 * 어느 화면·컴포넌트에서든 `showGuestLoginPrompt()`를 부르면 App이 구독해서 안내창을 띄웁니다.
 * 콜백을 props로 내려보내지 않으려고 세션 모듈처럼 모듈에 둡니다.
 */
let isVisible = false;
const listeners = new Set<() => void>();

function setVisible(next: boolean) {
  if (isVisible === next) return;
  isVisible = next;
  listeners.forEach(listener => listener());
}

/** 비회원일 때만 띄웁니다. 회원이거나 아직 로그인 상태를 모르면 아무것도 하지 않습니다. */
export function showGuestLoginPrompt() {
  if (getSession().status !== 'guest') return;
  setVisible(true);
}

export function hideGuestLoginPrompt() {
  setVisible(false);
}

export function isGuestLoginPromptVisible() {
  return isVisible;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useGuestLoginPromptVisible(): boolean {
  return useSyncExternalStore(subscribe, isGuestLoginPromptVisible);
}

// 로그인하면 떠 있던 안내는 필요 없으므로 닫습니다.
onSessionChange(next => {
  if (next.status !== 'guest') hideGuestLoginPrompt();
});

/** 테스트마다 안내가 닫힌 처음 상태로 돌립니다. */
export function resetGuestLoginPromptForTesting() {
  isVisible = false;
}
