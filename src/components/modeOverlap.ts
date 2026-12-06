import { buildOverlapDeck, getItemSpan, type OverlapQuestion } from '../data/catalog';
import { formatSpanLabel, formatYear, randomShuffle } from '../lib/time';
import { getCardWeight, loadProgress, recordPlayResult, type PlayRecordResult } from '../lib/progress';
import { escapeHtml } from './cardArt';
import { openCardInfoModal, openWikiModal } from './modals';
import { renderPlayingCard } from './playingCard';
import { renderFeedbackPanel, renderGameBar } from './ui';

export function mountOverlapMode(root: HTMLElement, onProgressChanged: () => void): void {
  function buildWeightedOverlapDeck(): OverlapQuestion[] {
    const store = loadProgress();
    const raw = randomShuffle(buildOverlapDeck());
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
    const isCloser = q.kind === 'closer' && Boolean(q.itemC);
    const allItems = isCloser && q.itemC ? [q.itemA, q.itemB, q.itemC] : [q.itemA, q.itemB];

    root.innerHTML = `
      ${renderGameBar({
        pillText: isCloser ? 'Closer in Time' : 'Overlap?',
        secondaryLabel: 'Streak',
        secondaryValue: String(streak),
        actionId: 'ov-skip',
        actionLabel: 'Skip',
      })}

      <div class="overlap-wrap">
        ${
          isCloser && q.itemC
            ? renderCloserLayout(q, q.itemC, revealed)
            : renderOverlapLayout(q, revealed)
        }

        ${
          answered
            ? `
              ${renderBars(q)}
              ${renderFeedbackPanel({
                verdict: answered.correct ? 'good' : 'miss',
                badgeText: answered.correct ? 'Spot on!' : 'Time Warp',
                hookText: q.explanation,
                progress: answered.progress,
                leftActionsHtml: `
                  <button type="button" class="btn btn-ghost btn-sm" id="ov-wiki-a">Wiki · ${escapeHtml(q.itemA.title.split(' ')[0])}</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="ov-wiki-b">Wiki · ${escapeHtml(q.itemB.title.split(' ')[0])}</button>`,
                nextButtonId: 'ov-next',
                nextButtonLabel: 'Next →',
              })}`
            : ''
        }
      </div>`;

    root.querySelector('#ov-skip')?.addEventListener('click', next);
    root.querySelector('#ov-yes')?.addEventListener('click', () => choose(true));
    root.querySelector('#ov-no')?.addEventListener('click', () => choose(false));
    root.querySelector('#ov-next')?.addEventListener('click', next);
    root.querySelector('#ov-wiki-a')?.addEventListener('click', () => openWikiModal(q.itemA));
    root.querySelector('#ov-wiki-b')?.addEventListener('click', () => openWikiModal(q.itemB));

    // Direct card click for Closer in Time candidate cards!
    if (isCloser && !revealed) {
      root.querySelector('#closer-pick-b')?.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.card-info-btn')) return;
        choose(true);
      });
      root.querySelector('#closer-pick-c')?.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.card-info-btn')) return;
        choose(false);
      });
    }

    // Corner `i` info buttons work both pre-answer (spoiler-free) and post-answer!
    root.querySelectorAll<HTMLButtonElement>('[data-ov-info]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const found = allItems.find((x) => x.id === b.dataset.ovInfo);
        if (found) openCardInfoModal(found, { revealed });
      });
    });

    if (revealed) {
      root.querySelectorAll<HTMLElement>('[data-ov-card]').forEach((c) => {
        c.addEventListener('click', () => {
          const found = allItems.find((x) => x.id === c.dataset.ovCard);
          if (found) openCardInfoModal(found, { revealed: true });
        });
      });
    }
  }

  /** Closer in Time: Distinct Reference Anchor Card on top + two directly clickable candidate cards below (no duplicate buttons!). */
  function renderCloserLayout(
    q: OverlapQuestion,
    itemC: OverlapQuestion['itemA'],
    revealed: boolean
  ): string {
    const bCls = !revealed
      ? 'pickable-card'
      : q.answer
        ? 'picked-right'
        : answered?.choice === true
          ? 'picked-wrong'
          : '';
    const cCls = !revealed
      ? 'pickable-card'
      : !q.answer
        ? 'picked-right'
        : answered?.choice === false
          ? 'picked-wrong'
          : '';

    return `
      <div class="closer-anchor-zone">
        <div class="closer-anchor-label">Which was closer in time to</div>
        ${renderPlayingCard(q.itemA, {
          showYear: revealed,
          compact: true,
          extraClass: 'closer-anchor-card',
          infoButtonAttr: `data-ov-info="${q.itemA.id}"`,
          cardAttr: revealed ? `data-ov-card="${q.itemA.id}" style="cursor:pointer;"` : '',
        })}
      </div>

      <div class="closer-vs-divider">${revealed ? 'Result' : 'Tap the closer card'}</div>

      <div class="duel-grid">
        ${renderPlayingCard(q.itemB, {
          showYear: revealed,
          compact: true,
          extraClass: bCls,
          pickCtaText: revealed ? undefined : 'Closer in time',
          infoButtonAttr: `data-ov-info="${q.itemB.id}"`,
          cardAttr: revealed
            ? `data-ov-card="${q.itemB.id}" style="cursor:pointer;"`
            : `id="closer-pick-b" role="button" tabindex="0"`,
        })}
        ${renderPlayingCard(itemC, {
          showYear: revealed,
          compact: true,
          extraClass: cCls,
          pickCtaText: revealed ? undefined : 'Closer in time',
          infoButtonAttr: `data-ov-info="${itemC.id}"`,
          cardAttr: revealed
            ? `data-ov-card="${itemC.id}" style="cursor:pointer;"`
            : `id="closer-pick-c" role="button" tabindex="0"`,
        })}
      </div>`;
  }

  /** Overlap or Not?: Two equal span cards side-by-side + Yes/No decision pills. */
  function renderOverlapLayout(q: OverlapQuestion, revealed: boolean): string {
    return `
      <h2 class="overlap-q">${escapeHtml(q.prompt)}</h2>
      <div class="duel-grid">
        ${[q.itemA, q.itemB]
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
        !revealed
          ? `<div class="choice-grid">
              <button type="button" class="choice-btn" id="ov-yes">Yes · Overlapped</button>
              <button type="button" class="choice-btn" id="ov-no">No · Separate</button>
            </div>`
          : ''
      }`;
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
            <div style="display:flex;justify-content:space-between;font-size:0.8rem;">
              <span class="serif">${escapeHtml(q.itemA.title)} ↔ ${escapeHtml(q.itemB.title)}</span>
              <span class="tabular" style="font-weight:600;">${dB.toLocaleString()} yrs</span>
            </div>
            <div class="span-track">
              <div class="span-fill a" style="left:${Math.min(pct(q.itemA.year), pct(q.itemB.year)).toFixed(1)}%;width:${Math.max(2, Math.abs(pct(q.itemA.year) - pct(q.itemB.year))).toFixed(1)}%;"></div>
            </div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:0.8rem;">
              <span class="serif">${escapeHtml(q.itemA.title)} ↔ ${escapeHtml(q.itemC.title)}</span>
              <span class="tabular" style="font-weight:600;">${dC.toLocaleString()} yrs</span>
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
        <div style="display:flex;justify-content:space-between;font-size:0.74rem;color:var(--ui-ink-muted);" class="tabular">
          <span>${formatYear(minY)}</span>
          <span>${formatYear(maxY)}</span>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.82rem;">
            <strong class="serif">${escapeHtml(q.itemA.title)}</strong>
            <span class="tabular" style="color:var(--ui-ink-secondary);">${escapeHtml(formatSpanLabel(q.itemA))}</span>
          </div>
          <div class="span-track">
            <div class="span-fill a" style="left:${pct(a0).toFixed(1)}%;width:${Math.max(2, pct(a1) - pct(a0)).toFixed(1)}%;"></div>
          </div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.82rem;">
            <strong class="serif">${escapeHtml(q.itemB.title)}</strong>
            <span class="tabular" style="color:var(--ui-ink-secondary);">${escapeHtml(formatSpanLabel(q.itemB))}</span>
          </div>
          <div class="span-track">
            <div class="span-fill b" style="left:${pct(b0).toFixed(1)}%;width:${Math.max(2, pct(b1) - pct(b0)).toFixed(1)}%;"></div>
          </div>
        </div>
      </div>`;
  }

  render();
}
