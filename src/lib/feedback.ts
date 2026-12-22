/** A short buzz on right and wrong, on phones whose browser allows it. iPhone browsers don't. */
const KEY = 'chronicle_buzz';

export const canBuzz = (): boolean => typeof navigator.vibrate === 'function' && window.matchMedia('(pointer: coarse)').matches;

export function buzzOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setBuzz(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'off');
  } catch {
    /* ignore */
  }
}

export function buzz(result: 'right' | 'near' | 'wrong'): void {
  if (!canBuzz() || !buzzOn()) return;
  try {
    navigator.vibrate(result === 'right' ? 18 : result === 'near' ? 12 : [28, 60, 28]);
  } catch {
    /* ignore */
  }
}
