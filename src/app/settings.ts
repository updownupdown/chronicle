import { el } from '../lib/dom';
import { exportProgressJson, importProgressJson, resetAllProgress } from '../lib/progress';
import { openSheet, showToast } from '../components/sheet';
import { icon, logoSvg } from '../components/icons';
import { buildLabel, checkForUpdate, reloadToUpdate } from '../lib/update';

let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as Event & { prompt: () => Promise<void> };
});

function row(label: string, desc: string, control: HTMLElement): HTMLElement {
  return el(
    'div',
    { class: 'setting-row' },
    el('div', { class: 'setting-text' }, el('div', { class: 'setting-label', text: label }), el('div', { class: 'muted', text: desc })),
    control
  );
}

export function openSettings(onProgressChanged: () => void) {
  const sheet = openSheet({ title: 'Settings' });

  const exportBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', html: `${icon('arrowDown', 20)}<span>Save</span>` });
  exportBtn.addEventListener('click', () => {
    const blob = new Blob([exportProgressJson()], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `chronicle-progress-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  const importBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', html: `${icon('refresh', 20)}<span>Load</span>` });
  const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  importBtn.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    const ok = importProgressJson(await f.text());
    file.value = '';
    showToast(ok ? 'Progress loaded.' : 'That file isn’t a Chronicle progress file.');
    if (ok) onProgressChanged();
  });

  const resetBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small btn-danger', text: 'Reset' });
  resetBtn.addEventListener('click', () => {
    if (confirm('Erase all your progress and collected cards? This can’t be undone.')) {
      resetAllProgress();
      onProgressChanged();
      showToast('Progress erased.');
    }
  });

  sheet.body.append(
    row('Save your progress', 'Download a file you can load on another device.', el('div', { class: 'btn-pair' }, exportBtn, importBtn, file)),
    row('Start over', 'Erase what you’ve played and collected.', resetBtn)
  );

  if (installPrompt) {
    const installBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', text: 'Install' });
    installBtn.addEventListener('click', async () => {
      await installPrompt?.prompt();
      installPrompt = null;
      installBtn.remove();
    });
    sheet.body.append(row('Install Chronicle', 'Add it to your home screen and play offline.', installBtn));
  }

  // Version and updates: check now, and reload when a newer version is on the site.
  const updText = el('span', { text: `Version of ${buildLabel()}` });
  const updBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', html: `${icon('refresh', 20)}<span>Check</span>` }) as HTMLButtonElement;
  let ready = false;
  const check = async () => {
    if (ready) {
      updBtn.disabled = true;
      updBtn.innerHTML = '<span>Reloading</span>';
      await reloadToUpdate();
      return;
    }
    updBtn.disabled = true;
    updText.textContent = 'Checking for a new version…';
    const state = await checkForUpdate();
    updBtn.disabled = false;
    if (state === 'available') {
      ready = true;
      updText.textContent = 'A new version is ready.';
      updBtn.className = 'btn btn-primary btn-small';
      updBtn.innerHTML = `${icon('refresh', 20)}<span>Reload</span>`;
    } else if (state === 'offline') {
      updText.textContent = 'Couldn’t reach the site. Try again when you’re online.';
    } else {
      updText.textContent = `You have the latest version, from ${buildLabel()}.`;
    }
  };
  updBtn.addEventListener('click', () => void check());
  sheet.body.append(
    el('div', { class: 'setting-row set-update' }, el('div', { class: 'set-update-text' }, el('strong', { text: 'Updates' }), updText), updBtn)
  );
  void check();

  sheet.body.append(
    el(
      'div',
      { class: 'about' },
      el('div', { class: 'about-logo', html: logoSvg(40) }),
      el('p', { class: 'muted', text: 'Chronicle: learn history by placing it in time. Articles and many pictures come from Wikipedia and Wikimedia Commons under their Creative Commons licences; each picture is credited where it appears. Maps use Natural Earth public-domain data.' })
    )
  );
}
