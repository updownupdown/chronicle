import type { HistoricalItem } from '../types';
import { COLLECT_STREAK_TARGET, type PlayRecordResult } from '../lib/progress';
import { escapeHtml } from './cardArt';

/** Reusable 3-dot Collection streak indicator. */
export function renderStreakPips(streak: number, collected: boolean): string {
  if (collected) {
    return `<span class="tabular" style="color:var(--brass-bright);font-size:0.75rem;font-weight:700;" title="Collected">★ Collected</span>`;
  }
  const pips = Array.from({ length: COLLECT_STREAK_TARGET }, (_, i) =>
    `<span class="streak-pip ${i < streak ? 'filled' : ''}"></span>`
  ).join('');
  return `<span class="streak-pips" title="${streak}/${COLLECT_STREAK_TARGET} in a row to collect">${pips}</span>`;
}

/** Reusable compact in-game header bar (progress pill, score, End game / action button). */
export function renderGameBar(opts: {
  pillText: string;
  secondaryLabel: string;
  secondaryValue: string;
  actionId: string;
  actionLabel: string;
}): string {
  return `
    <div class="game-bar">
      <div class="game-meta">
        <span class="game-pill">${escapeHtml(opts.pillText)}</span>
        <span>${escapeHtml(opts.secondaryLabel)} <strong class="tabular" style="color:var(--ui-ink);">${escapeHtml(opts.secondaryValue)}</strong></span>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" id="${escapeHtml(opts.actionId)}">${escapeHtml(opts.actionLabel)}</button>
    </div>`;
}

/** Reusable compact Post-Guess Feedback Strip with Info, Wiki, and Next buttons. */
export function renderFeedbackPanel(opts: {
  verdict: 'good' | 'close' | 'miss';
  badgeText: string;
  title?: string;
  subtitle?: string;
  hookText: string;
  progress: PlayRecordResult;
  extraHtml?: string;
  leftActionsHtml: string;
  nextButtonId: string;
  nextButtonLabel: string;
}): string {
  return `
    <div class="result-strip ${opts.verdict}">
      <div class="result-head">
        <span class="result-badge ${opts.verdict}">${escapeHtml(opts.badgeText)}</span>
        ${
          opts.progress.newlyCollected
            ? `<span class="tabular" style="color:var(--brass-bright);font-size:0.78rem;font-weight:700;">★ Collected!</span>`
            : renderStreakPips(opts.progress.streak, opts.progress.collected)
        }
      </div>
      ${opts.title ? `<div class="result-title">${escapeHtml(opts.title)}</div>` : ''}
      ${opts.subtitle ? `<div style="font-size:0.82rem;color:var(--ui-ink-secondary);margin-top:0.2rem;">${opts.subtitle}</div>` : ''}
      ${opts.extraHtml ?? ''}
      <p class="result-hook">${escapeHtml(opts.hookText)}</p>
      <div class="result-actions">
        <div class="result-actions-left">${opts.leftActionsHtml}</div>
        <button type="button" class="btn btn-primary btn-sm" id="${escapeHtml(opts.nextButtonId)}">${escapeHtml(opts.nextButtonLabel)}</button>
      </div>
    </div>`;
}

/** Reusable End-of-Round Summary Card. */
export function renderSummaryCard(opts: {
  eyebrow: string;
  scoreHtml: string;
  subtitle: string;
  newlyCollected?: HistoricalItem[];
  secondaryBtnId: string;
  secondaryBtnLabel: string;
  primaryBtnId: string;
  primaryBtnLabel: string;
}): string {
  const unlocked = opts.newlyCollected ?? [];
  return `
    <div class="summary-card">
      <div style="font-size:0.74rem;text-transform:uppercase;letter-spacing:0.07em;color:var(--brass);font-weight:700;">
        ${escapeHtml(opts.eyebrow)}
      </div>
      <h2 class="serif tabular" style="font-size:2.3rem;margin:0.35rem 0 0.3rem;line-height:1.1;">
        ${opts.scoreHtml}
      </h2>
      <p style="margin:0 0 1.2rem;color:var(--ui-ink-secondary);font-size:0.9rem;">
        ${escapeHtml(opts.subtitle)}
      </p>
      ${
        unlocked.length > 0
          ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0.45rem;margin-bottom:1.2rem;">
              ${unlocked
                .map(
                  (it) =>
                    `<button type="button" class="game-pill" data-sum-info="${it.id}" style="border:none;background:var(--brass-soft);color:var(--brass-bright);">★ ${escapeHtml(it.title)}</button>`
                )
                .join('')}
            </div>`
          : ''
      }
      <div style="display:flex;justify-content:center;gap:0.6rem;">
        <button type="button" class="btn btn-ghost" id="${escapeHtml(opts.secondaryBtnId)}">${escapeHtml(opts.secondaryBtnLabel)}</button>
        <button type="button" class="btn btn-primary" id="${escapeHtml(opts.primaryBtnId)}">${escapeHtml(opts.primaryBtnLabel)}</button>
      </div>
    </div>`;
}
