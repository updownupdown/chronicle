import { el } from './dom';

export type UpdateState = 'current' | 'available' | 'offline';

/** This build's name and when it was made. */
export const BUILD_ID = __BUILD_ID__;
export const BUILD_TIME = __BUILD_TIME__;

/** When this build was made, for Settings, like "13 Dec 2026, 8:40 PM". */
export function buildLabel(): string {
  const d = new Date(BUILD_TIME);
  if (Number.isNaN(d.getTime())) return 'Development build';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Asks the site which build is live and compares it with this one. Also nudges the offline worker to look for itself. */
export async function checkForUpdate(): Promise<UpdateState> {
  if (!import.meta.env.PROD) return 'current';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    reg?.update().catch(() => {});
  } catch {
    /* ignore */
  }
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return 'offline';
    const live = (await res.json()) as { id?: unknown };
    return typeof live.id === 'string' && live.id !== BUILD_ID ? 'available' : 'current';
  } catch {
    return 'offline';
  }
}

/** Loads the newest version. Pages come from the network first, so a reload picks up the new build. */
export async function reloadToUpdate(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
  } catch {
    /* ignore */
  }
  window.location.reload();
}

/** On launch: if a newer version is on the site, offer a reload at the top of the screen. */
export async function checkOnLaunch(): Promise<void> {
  if ((await checkForUpdate()) !== 'available') return;
  if (document.querySelector('.update-toast')) return;
  const btn = el('button', { type: 'button', text: 'Reload' });
  const note = el('div', { class: 'update-toast', role: 'status' }, el('span', { text: 'A new version of Chronicle is ready.' }), btn);
  btn.addEventListener('click', () => {
    btn.disabled = true;
    btn.textContent = 'Reloading';
    void reloadToUpdate();
  });
  document.body.append(note);
}
