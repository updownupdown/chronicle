import { el } from '../lib/dom';
import { exportSaveJson, importSaveJson, resetAllSaves } from '../lib/gameStats';
import { openSheet, showToast } from '../components/sheet';
import { icon, logoSvg } from '../components/icons';
import { buzz, buzzOn, canBuzz, setBuzz } from '../lib/feedback';
import { canDownload, downloadPack, missingFrom, packInfo } from '../lib/offline';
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

function confirmReset(onConfirm: () => void) {
  const dialog = openSheet({ title: 'Reset scores?' });
  const cancelBtn = el('button', { type: 'button', class: 'btn btn-quiet', text: 'Cancel' });
  const eraseBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-danger', text: 'Erase scores' });
  cancelBtn.addEventListener('click', () => dialog.close());
  eraseBtn.addEventListener('click', () => {
    dialog.close();
    onConfirm();
  });
  dialog.body.append(
    el('p', { class: 'muted', text: 'This erases your best scores, today’s Daily six result and the cards waiting for a second look. It can’t be undone.' }),
    el('div', { class: 'btn-pair', style: 'margin-top:16px' }, cancelBtn, eraseBtn)
  );
}

/** Downloads every picture for playing without a connection, only when asked. */
function offlineRow(): HTMLElement {
  const text = el('span', { text: 'Checking what is saved…' });
  const btn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', html: `${icon('arrowDown', 20)}<span>Download</span>`, hidden: true }) as HTMLButtonElement;
  const mb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;
  const refresh = async () => {
    const pack = await packInfo();
    if (!pack) {
      text.textContent = 'The games work offline. Go online to download the pictures too.';
      return;
    }
    const missing = await missingFrom(pack);
    if (!missing.length) {
      btn.hidden = true;
      text.textContent = 'Every picture is saved on this device.';
      return;
    }
    text.textContent = `Save a small copy of every picture, about ${mb((pack.bytes * missing.length) / pack.files.length)}.`;
    btn.hidden = false;
    btn.disabled = false;
    btn.onclick = async () => {
      btn.disabled = true;
      const ok = await downloadPack(pack, (done, total) => {
        text.textContent = `Saving pictures, ${Math.floor((done / total) * 100)}%`;
      });
      if (ok) return refresh();
      btn.disabled = false;
      text.textContent = 'The download stopped early. What was saved is kept, so you can carry on.';
    };
  };
  refresh().catch(() => (text.textContent = 'This browser can’t save pictures.'));
  return el('div', { class: 'setting-row set-update' }, el('div', { class: 'set-update-text' }, el('strong', { text: 'Play offline' }), text), btn);
}

export function openSettings(onDataChanged: () => void) {
  const sheet = openSheet({ title: 'Settings' });

  const exportBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', html: `${icon('arrowDown', 20)}<span>Save</span>` });
  exportBtn.addEventListener('click', () => {
    const blob = new Blob([exportSaveJson()], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `chronicle-scores-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  const importBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', html: `${icon('refresh', 20)}<span>Load</span>` });
  const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  importBtn.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    const ok = importSaveJson(await f.text());
    file.value = '';
    showToast(ok ? 'Scores loaded.' : 'That file isn’t a Chronicle save file.');
    if (ok) onDataChanged();
  });

  const resetBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small btn-danger', text: 'Reset' });
  resetBtn.addEventListener('click', () => {
    confirmReset(() => {
      resetAllSaves();
      onDataChanged();
      showToast('Scores erased.');
    });
  });

  sheet.body.append(
    row('Save your scores', 'Download a file you can load on another device.', el('div', { class: 'btn-pair' }, exportBtn, importBtn, file)),
    row('Start over', 'Erase your best scores, today’s Daily six and the cards you missed.', resetBtn)
  );

  // Only phones whose browser can vibrate get the switch; iPhone browsers can't.
  if (canBuzz()) {
    const toggle = el('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': 'Vibration', 'aria-checked': String(buzzOn()) });
    toggle.addEventListener('click', () => {
      setBuzz(!buzzOn());
      toggle.setAttribute('aria-checked', String(buzzOn()));
      buzz('right');
    });
    sheet.body.append(row('Vibration', 'A short buzz when you answer.', toggle));
  }

  if (installPrompt) {
    const installBtn = el('button', { type: 'button', class: 'btn btn-quiet btn-small', text: 'Install' });
    installBtn.addEventListener('click', async () => {
      await installPrompt?.prompt();
      installPrompt = null;
      installBtn.remove();
    });
    sheet.body.append(row('Install Chronicle', 'Add it to your home screen and play offline.', installBtn));
  }

  if (canDownload()) sheet.body.append(offlineRow());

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
      el('p', { class: 'muted', text: 'Chronicle: learn history by placing it in time. Articles and many pictures come from Wikipedia and Wikimedia Commons under their Creative Commons licences; each picture is credited where it appears. Maps use public-domain data from Natural Earth and NASA.' })
    )
  );
}
