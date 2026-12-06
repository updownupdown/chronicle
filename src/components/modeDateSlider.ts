import type { HistoricalItem } from '../types';
import { CATALOG, filterCatalog } from '../data/catalog';
import {
  formatItemDate,
  formatYear,
  scoreYearGuess,
  SLIDER_TICKS,
  sliderToYear,
  yearToSlider,
  type YearGuessScore,
} from '../lib/time';
import {
  drawWeightedCards,
  recordPlayResult,
  type PlayRecordResult,
} from '../lib/progress';
import { escapeHtml } from './cardArt';
import { renderCategoryPicker, type PlayableCategory } from './categoryPicker';
import { openCardInfoModal, openConfirmDialog, openWikiModal } from './modals';
import { renderPlayingCard, renderStreakPips } from './playingCard';

const TOTAL_ROUNDS = 5;

export function mountDateSlider(root: HTMLElement, onProgressChanged: () => void): void {
  let phase: 'pick' | 'playing' | 'summary' = 'pick';
  let chosenCategory: PlayableCategory = 'all';
  let deck: HistoricalItem[] = [];
  let roundIdx = 0;
  let totalScore = 0;
  let sliderPos = 550;
  let guessYear = sliderToYear(sliderPos);
  let locked: { guess: number; score: YearGuessScore; progress: PlayRecordResult } | null = null;
  let newlyCollected: HistoricalItem[] = [];

  function startCategory(cat: PlayableCategory) {
    chosenCategory = cat;
    const pool = cat === 'all' ? CATALOG : filterCatalog([cat]);
    deck = drawWeightedCards(pool, TOTAL_ROUNDS);
    roundIdx = 0;
    totalScore = 0;
    newlyCollected = [];
    resetDial();
    phase = 'playing';
    render();
  }

  function resetDial() {
    sliderPos = 560;
    guessYear = sliderToYear(sliderPos);
    locked = null;
  }

  function nudge(delta: number) {
    if (locked) return;
    guessYear = Math.max(-9500, Math.min(2025, guessYear + delta));
    sliderPos = yearToSlider(guessYear);
    const out = root.querySelector<HTMLElement>('#pin-year-out');
    const rng = root.querySelector<HTMLInputElement>('#pin-range');
    const lockBtn = root.querySelector<HTMLButtonElement>('#pin-lock-btn');
    if (out) out.textContent = formatYear(guessYear);
    if (rng) rng.value = String(sliderPos);
    if (lockBtn) lockBtn.textContent = `Lock In ${formatYear(guessYear)}`;
  }

  function lockIn() {
    const item = deck[roundIdx];
    if (!item || locked) return;
    const score = scoreYearGuess(guessYear, item.year);
    totalScore += score.points;
    const outcome =
      score.grade === 'bullseye'
        ? 'perfect'
        : score.grade === 'great'
          ? 'good'
          : score.grade === 'close'
            ? 'close'
            : 'miss';

    const progress = recordPlayResult(item.id, outcome);
    if (progress.newlyCollected) newlyCollected.push(item);
    onProgressChanged();

    locked = { guess: guessYear, score, progress };
    render();
  }

  function nextRound() {
    if (roundIdx + 1 >= deck.length) {
      phase = 'summary';
      locked = null;
      render();
      return;
    }
    roundIdx += 1;
    resetDial();
    render();
  }

  function confirmEnd() {
    openConfirmDialog({
      title: 'End this game?',
      message: 'Any rounds already completed still count toward your Collection.',
      confirmLabel: 'End Game',
      danger: true,
      onConfirm: () => {
        phase = 'pick';
        locked = null;
        render();
      },
    });
  }

  function render() {
    if (phase === 'pick') {
      renderCategoryPicker(root, {
        title: 'Pin the Year',
        subtitle: 'Dial in the exact year across 5 cards. Pick a deck to begin.',
        includeEras: true,
        onSelect: startCategory,
      });
      return;
    }

    if (phase === 'summary') {
      root.innerHTML = `
        <div class="summary-card">
          <div style="font-size:0.75rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--brass);font-weight:700;">
            Pin the Year Complete
          </div>
          <h2 style="font-family:var(--font-display);font-size:2.1rem;margin:0.35rem 0 0.25rem;" class="mono">
            ${totalScore.toLocaleString()} <span style="font-size:1rem;color:var(--ui-ink-muted);">/ ${(TOTAL_ROUNDS * 1000).toLocaleString()}</span>
          </h2>
          <p style="margin:0 0 1.1rem;color:var(--ui-ink-secondary);font-size:0.88rem;">
            ${
              newlyCollected.length > 0
                ? `★ ${newlyCollected.length} new ${newlyCollected.length === 1 ? 'card' : 'cards'} unlocked in your Collection!`
                : 'Dial within Sharp Intuition or Bullseye 3 times in a row to collect a card.'
            }
          </p>
          <div style="display:flex;justify-content:center;gap:0.55rem;">
            <button type="button" class="btn btn-ghost" id="pin-cats">Categories</button>
            <button type="button" class="btn btn-primary" id="pin-again">Play 5 More</button>
          </div>
        </div>`;

      root.querySelector('#pin-cats')?.addEventListener('click', () => {
        phase = 'pick';
        render();
      });
      root.querySelector('#pin-again')?.addEventListener('click', () => startCategory(chosenCategory));
      return;
    }

    const item = deck[roundIdx];
    const verdictCls = locked
      ? locked.score.grade === 'bullseye' || locked.score.grade === 'great'
        ? 'good'
        : locked.score.grade === 'close'
          ? 'close'
          : 'miss'
      : 'good';

    root.innerHTML = `
      <div class="game-bar">
        <div class="game-meta">
          <span class="game-pill">${roundIdx + 1} / ${TOTAL_ROUNDS}</span>
          <span>Score <strong class="mono" style="color:var(--ui-ink);">${totalScore.toLocaleString()}</strong></span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="pin-end-btn">End game</button>
      </div>

      <div class="pin-stage">
        ${renderPlayingCard(item, {
          showYear: Boolean(locked),
          extraClass: 'pin-card',
          infoButtonAttr: `id="pin-card-info"`,
          cardAttr: locked ? `id="pin-card-el" style="cursor:pointer;"` : '',
        })}

        ${
          !locked
            ? `<div class="dial-box">
                <div class="dial-top">
                  <span style="font-size:0.74rem;text-transform:uppercase;letter-spacing:0.04em;color:var(--ui-ink-muted);">${escapeHtml(item.anchorVerb)}</span>
                  <span class="dial-year" id="pin-year-out">${escapeHtml(formatYear(guessYear))}</span>
                </div>

                <input id="pin-range" class="year-slider" type="range" min="0" max="1000" value="${sliderPos}" aria-label="Guess year" />
                <div class="slider-ticks">
                  ${SLIDER_TICKS.map((t) => `<span class="slider-tick" style="left:${(yearToSlider(t.year) / 10).toFixed(1)}%;">${t.label}</span>`).join('')}
                </div>

                <div class="nudge-row">
                  <button type="button" class="nudge-btn" data-nudge="-50">-50</button>
                  <button type="button" class="nudge-btn" data-nudge="-10">-10</button>
                  <button type="button" class="nudge-btn" data-nudge="-1">-1</button>
                  <button type="button" class="nudge-btn" data-nudge="1">+1</button>
                  <button type="button" class="nudge-btn" data-nudge="10">+10</button>
                  <button type="button" class="nudge-btn" data-nudge="50">+50</button>
                </div>

                <button type="button" class="btn btn-primary" id="pin-lock-btn" style="width:100%;margin-top:0.8rem;">
                  Lock In ${escapeHtml(formatYear(guessYear))}
                </button>
              </div>`
            : `<div class="result-strip ${verdictCls}" style="width:100%;margin-bottom:0;">
                <div class="result-head">
                  <span class="result-badge ${verdictCls}">
                    ${escapeHtml(locked.score.label)} · +${locked.score.points}
                  </span>
                  ${
                    locked.progress.newlyCollected
                      ? `<span class="mono" style="color:var(--brass-bright);font-size:0.78rem;font-weight:700;">★ Collected!</span>`
                      : renderStreakPips(locked.progress.streak, locked.progress.collected)
                  }
                </div>
                <div style="font-size:0.82rem;color:var(--ui-ink-secondary);margin-bottom:0.35rem;">
                  ${locked.score.diff === 0 ? 'Exact year!' : `Off by ${locked.score.diff.toLocaleString()} year${locked.score.diff === 1 ? '' : 's'}`} · Actual: <strong class="mono" style="color:var(--ui-ink);">${escapeHtml(formatItemDate(item))}</strong>
                </div>
                ${renderProxBar(locked.guess, item.year)}
                <p class="result-hook" style="margin-top:0.5rem;">${escapeHtml(item.hook)}</p>
                <div class="result-actions">
                  <div class="result-actions-left">
                    <button type="button" class="btn btn-ghost btn-sm" id="pin-res-info">Info</button>
                    <button type="button" class="btn btn-ghost btn-sm" id="pin-res-wiki">Wiki</button>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="pin-next-btn">
                    ${roundIdx + 1 >= TOTAL_ROUNDS ? 'Finish' : 'Next →'}
                  </button>
                </div>
              </div>`
        }
      </div>`;

    root.querySelector('#pin-end-btn')?.addEventListener('click', confirmEnd);
    root.querySelector('#pin-card-info')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openCardInfoModal(item, { revealed: Boolean(locked) });
    });
    if (locked) {
      root.querySelector('#pin-card-el')?.addEventListener('click', () => openCardInfoModal(item, { revealed: true }));
      root.querySelector('#pin-res-info')?.addEventListener('click', () => openCardInfoModal(item, { revealed: true }));
      root.querySelector('#pin-res-wiki')?.addEventListener('click', () => openWikiModal(item));
      root.querySelector('#pin-next-btn')?.addEventListener('click', nextRound);
    } else {
      const rng = root.querySelector<HTMLInputElement>('#pin-range');
      rng?.addEventListener('input', () => {
        sliderPos = Number(rng.value);
        guessYear = sliderToYear(sliderPos);
        const out = root.querySelector<HTMLElement>('#pin-year-out');
        const btn = root.querySelector<HTMLButtonElement>('#pin-lock-btn');
        if (out) out.textContent = formatYear(guessYear);
        if (btn) btn.textContent = `Lock In ${formatYear(guessYear)}`;
      });
      root.querySelectorAll<HTMLButtonElement>('[data-nudge]').forEach((b) => {
        b.addEventListener('click', () => nudge(Number(b.dataset.nudge)));
      });
      root.querySelector('#pin-lock-btn')?.addEventListener('click', lockIn);
    }
  }

  function renderProxBar(guess: number, actual: number): string {
    const gPct = yearToSlider(guess) / 10;
    const aPct = yearToSlider(actual) / 10;
    const left = Math.min(gPct, aPct);
    const width = Math.max(0.6, Math.abs(gPct - aPct));

    return `
      <div class="prox-bar">
        <div class="prox-gap" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%;"></div>
        <div class="prox-pin guess" style="left:${Math.max(13, Math.min(87, gPct)).toFixed(1)}%;">You: ${escapeHtml(formatYear(guess))}</div>
        <div class="prox-pin actual" style="left:${Math.max(13, Math.min(87, aPct)).toFixed(1)}%;">Actual: ${escapeHtml(formatYear(actual))}</div>
      </div>`;
  }

  render();
}
