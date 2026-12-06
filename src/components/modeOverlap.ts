import { buildOverlapDeck, getItemSpan, type OverlapQuestion } from '../data/catalog';
import { formatSpanLabel, formatYear, randomShuffle } from '../lib/time';
import { getCardWeight, loadProgress, recordPlayResult, type PlayRecordResult } from '../lib/progress';
import { escapeHtml } from './cardArt';
import { openCardInfoModal, openWikiModal } from './modals';
import { renderPlayingCard, renderStreakPips } from './playingCard';

export function mountOverlapMode(root: HTMLElement, onProgressChanged: () => void): void {
  function buildWeightedOverlapDeck(): OverlapQuestion[] {
    const store = loadProgress();
    const raw = randomShuffle(buildOverlapDeck());
    // Sort softly by combined familiarity weight + slight randomness so less-known pairs appear earlier
    return raw.sort((a, b) => {
      const wa = getCardWeight(a.itemA.id, store) + getCardWeight(a.itemB.id, store) + Math.random() * 4;
      const wb = getCardWeight(b.itemA.id, store) + getCardWeight(b.itemB.id, store) + Math.random() * 4;
      return wb - wa;
    });
  }

  let deck = buildWeightedOverlapDeck();
  let idx = 0;
  let answered: { choice: boolean; correct: boolean; progress: PlayRecordResult } | null = null;
  let streak = 0;

  function choose(choice: boolean) {
    if (answered) return;
    const q = deck[idx];
    const correct = choice === q.answer;
    streak = correct ? streak + 1 : 0;

    // Automatically record familiarity on the primary pair
    const progress = recordPlayResult(q.itemA.id, correct ? 'good' : 'miss');
    recordPlayResult(q.itemB.id, correct ? 'good' : 'miss');
    onProgressChanged();

    answered = { choice, correct, progress };
    render();
  }

  function next() {
    answered = null;
    idx += 1;
    if (idx >= deck.length) {
      deck = buildWeightedOverlapDeck();
      idx = 0;
    }
    render();
  }

  function render() {
    const q = deck[idx];
    const revealed = Boolean(answered);
    const items = q.kind === 'closer' && q.itemC ? [q.itemA, q.itemB, q.itemC] : [q.itemA, q.itemB];

    root.innerHTML = `
      <div class="game-bar">
        <div class="game-meta">
          <span class="game-pill">${q.kind === 'overlap' ? 'Overlap?' : 'Closer in Time?'}</span>
          <span>Streak <strong class="mono" style="color:var(--ui-ink);">${streak}</strong></span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="ov-skip">Skip</button>
      </div>

      <div class="overlap-wrap">
        <h2 class="overlap-q">${escapeHtml(q.prompt)}</h2>

        <div class="duel-grid ${items.length === 3 ? 'triple' : ''}">
          ${items
            .map((it) =>
              renderPlayingCard(it, {
                showYear: revealed,
                showSpan: true,
                compact: true,
                infoButtonAttr: `data-ov-info="${it.id}"`,
                cardAttr: revealed ? `data-ov-card="${it.id}" style="cursor:pointer;"` : '',
              })
            )
            .join('')}
        </div>

        ${
          !answered
            ? `<div class="choice-grid">
                <button type="button" class="choice-btn" id="ov-yes">
                  ${q.kind === 'overlap' ? 'Yes · Overlapped' : escapeHtml(q.itemB.title)}
                </button>
                <button type="button" class="choice-btn" id="ov-no">
                  ${q.kind === 'overlap' ? 'No · Separate' : escapeHtml(q.itemC?.title ?? '')}
                </button>
              </div>`
            : `
              ${renderBars(q)}
              <div class="result-strip ${answered.correct ? 'good' : 'miss'}" style="width:100%;margin-bottom:0;">
                <div class="result-head">
                  <span class="result-badge ${answered.correct ? 'good' : 'miss'}">
                    ${answered.correct ? 'Spot on!' : 'Time Warp!'}
                  </span>
                  ${
                    answered.progress.newlyCollected
                      ? `<span class="mono" style="color:var(--brass-bright);font-size:0.78rem;font-weight:700;">★ Collected!</span>`
                      : renderStreakPips(answered.progress.streak, answered.progress.collected)
                  }
                </div>
                <p class="result-hook" style="margin-top:0.2rem;">${escapeHtml(q.explanation)}</p>
                <div class="result-actions">
                  <div class="result-actions-left">
                    <button type="button" class="btn btn-ghost btn-sm" id="ov-wiki-a">Wiki · ${escapeHtml(q.itemA.title.split(' ')[0])}</button>
                    <button type="button" class="btn btn-ghost btn-sm" id="ov-wiki-b">Wiki · ${escapeHtml(q.itemB.title.split(' ')[0])}</button>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="ov-next">Next →</button>
                </div>
              </div>`
        }
      </div>`;

    root.querySelector('#ov-skip')?.addEventListener('click', next);
    root.querySelector('#ov-yes')?.addEventListener('click', () => choose(true));
    root.querySelector('#ov-no')?.addEventListener('click', () => choose(false));
    root.querySelector('#ov-next')?.addEventListener('click', next);
    root.querySelector('#ov-wiki-a')?.addEventListener('click', () => openWikiModal(q.itemA));
    root.querySelector('#ov-wiki-b')?.addEventListener('click', () => openWikiModal(q.itemB));

    root.querySelectorAll<HTMLButtonElement>('[data-ov-info]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const found = items.find((x) => x.id === b.dataset.ovInfo);
        if (found) openCardInfoModal(found, { revealed });
      });
    });

    if (revealed) {
      root.querySelectorAll<HTMLElement>('[data-ov-card]').forEach((c) => {
        c.addEventListener('click', () => {
          const found = items.find((x) => x.id === c.dataset.ovCard);
          if (found) openCardInfoModal(found, { revealed: true });
        });
      });
    }
  }

  function renderBars(q: OverlapQuestion): string {
    if (q.kind === 'closer' && q.itemC) {
      const years = [q.itemA.year, q.itemB.year, q.itemC.year];
      const minY = Math.min(...years) - 80;
      const maxY = Math.max(...years) + 80;
      const pct = (y: number) => ((y - minY) / (maxY - minY)) * 100;
      const dB = Math.abs(q.itemA.year - q.itemB.year);
      const dC = Math.abs(q.itemA.year - q.itemC.year);

      return `
        <div class="span-box">
          <div>
            <div style="display:flex;justify-content:space-between;font-size:0.78rem;">
              <span>${escapeHtml(q.itemA.title)} ↔ ${escapeHtml(q.itemB.title)}</span>
              <span class="mono">${dB.toLocaleString()}y</span>
            </div>
            <div class="span-track">
              <div class="span-fill a" style="left:${Math.min(pct(q.itemA.year), pct(q.itemB.year)).toFixed(1)}%;width:${Math.max(2, Math.abs(pct(q.itemA.year) - pct(q.itemB.year))).toFixed(1)}%;"></div>
            </div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:0.78rem;">
              <span>${escapeHtml(q.itemA.title)} ↔ ${escapeHtml(q.itemC.title)}</span>
              <span class="mono">${dC.toLocaleString()}y</span>
            </div>
            <div class="span-track">
              <div class="span-fill b" style="left:${Math.min(pct(q.itemA.year), pct(q.itemC.year)).toFixed(1)}%;width:${Math.max(2, Math.abs(pct(q.itemA.year) - pct(q.itemC.year))).toFixed(1)}%;"></div>
            </div>
          </div>
        </div>`;
    }

    const [a0, a1] = getItemSpan(q.itemA);
    const [b0, b1] = getItemSpan(q.itemB);
    const finiteMax = Math.max(
      a1 >= 2025 ? Math.max(a0 + 400, b1) : a1,
      b1 >= 2025 ? Math.max(b0 + 400, a1) : b1
    );
    const minY = Math.min(a0, b0) - 60;
    const maxY = Math.min(2026, finiteMax + 60);
    const pct = (y: number) => Math.max(0, Math.min(100, ((Math.min(y, maxY) - minY) / (maxY - minY)) * 100));

    return `
      <div class="span-box">
        <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:var(--ui-ink-muted);" class="mono">
          <span>${formatYear(minY)}</span>
          <span>${formatYear(maxY)}</span>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;">
            <strong>${escapeHtml(q.itemA.title)}</strong>
            <span class="mono">${escapeHtml(formatSpanLabel(q.itemA))}</span>
          </div>
          <div class="span-track">
            <div class="span-fill a" style="left:${pct(a0).toFixed(1)}%;width:${Math.max(2, pct(a1) - pct(a0)).toFixed(1)}%;"></div>
          </div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;">
            <strong>${escapeHtml(q.itemB.title)}</strong>
            <span class="mono">${escapeHtml(formatSpanLabel(q.itemB))}</span>
          </div>
          <div class="span-track">
            <div class="span-fill b" style="left:${pct(b0).toFixed(1)}%;width:${Math.max(2, pct(b1) - pct(b0)).toFixed(1)}%;"></div>
          </div>
        </div>
      </div>`;
  }

  render();
}
