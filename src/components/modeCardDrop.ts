import type { HistoricalItem } from '../types';
import { CATALOG, filterCatalog } from '../data/catalog';
import { formatItemDate, formatYearShort } from '../lib/time';
import {
  drawWeightedCards,
  getSettings,
  recordPlayResult,
  type PlayRecordResult,
} from '../lib/progress';
import { escapeHtml } from './cardArt';
import { renderCategoryPicker, type PlayableCategory } from './categoryPicker';
import { openCardInfoModal, openConfirmDialog, openWikiModal } from './modals';
import { renderPlayingCard, renderStreakPips } from './playingCard';

const ROUND_CARDS = 10;

interface DropResult {
  item: HistoricalItem;
  correct: boolean;
  progress: PlayRecordResult;
}

export function mountCardDrop(root: HTMLElement, onProgressChanged: () => void): void {
  let phase: 'pick' | 'playing' | 'summary' = 'pick';
  let chosenCategory: PlayableCategory = 'all';
  let placed: HistoricalItem[] = [];
  let deck: HistoricalItem[] = [];
  let current: HistoricalItem | null = null;
  let cardNumber = 0; // 1..10
  let score = 0;
  let activeSlot = 1;
  let lastResult: DropResult | null = null;
  let newlyCollectedItems: HistoricalItem[] = [];

  function startCategoryGame(category: PlayableCategory) {
    chosenCategory = category;
    const pool =
      category === 'all'
        ? CATALOG.filter((i) => i.category !== 'Era')
        : filterCatalog([category]);

    const drawn = drawWeightedCards(pool, Math.min(pool.length, ROUND_CARDS + 3));
    // Pick 3 anchors spread across time from the first 5 drawn cards for a great starting board
    const seedCandidates = drawn.slice(0, Math.min(5, drawn.length)).sort((a, b) => a.year - b.year);
    const anchors =
      seedCandidates.length >= 5
        ? [seedCandidates[0], seedCandidates[2], seedCandidates[4]]
        : seedCandidates.slice(0, 3);

    const anchorIds = new Set(anchors.map((a) => a.id));
    const remaining = drawn.filter((d) => !anchorIds.has(d.id)).slice(0, ROUND_CARDS);

    placed = anchors.sort((a, b) => a.year - b.year);
    deck = remaining;
    current = deck.shift() ?? null;
    cardNumber = 1;
    score = 0;
    activeSlot = Math.min(1, placed.length);
    lastResult = null;
    newlyCollectedItems = [];
    phase = 'playing';
    render();
    requestAnimationFrame(() => scrollGapToCenter(activeSlot, 'instant'));
  }

  function pointerLabelForSlot(slot: number): string {
    if (!getSettings().showPointerRange) return 'Tap to place';
    const prev = slot > 0 ? placed[slot - 1] : null;
    const next = slot < placed.length ? placed[slot] : null;
    if (!prev && next) return `Before ${formatYearShort(next.year)}`;
    if (prev && !next) return `After ${formatYearShort(prev.year)}`;
    if (prev && next) return `${formatYearShort(prev.year)} – ${formatYearShort(next.year)}`;
    return 'Tap to place';
  }

  function scrollGapToCenter(slotIndex: number, behavior: ScrollBehavior = 'smooth') {
    const rail = root.querySelector<HTMLElement>('#cd-rail');
    const gap = root.querySelector<HTMLElement>(`.rail-gap[data-gap="${slotIndex}"]`);
    if (!rail || !gap) return;
    const targetLeft = gap.offsetLeft + gap.offsetWidth / 2 - rail.clientWidth / 2;
    rail.scrollTo({ left: Math.max(0, targetLeft), behavior });
    setActiveSlotUI(slotIndex);
  }

  function setActiveSlotUI(slotIndex: number) {
    activeSlot = Math.max(0, Math.min(placed.length, slotIndex));
    root.querySelectorAll<HTMLElement>('.rail-gap').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.gap) === activeSlot);
    });
    const pill = root.querySelector<HTMLElement>('#cd-pointer-text');
    if (pill) pill.textContent = pointerLabelForSlot(activeSlot);
  }

  function placeCurrentCard() {
    if (!current || lastResult) return;
    const card = current;
    const prevYear = activeSlot > 0 ? placed[activeSlot - 1].year : -Infinity;
    const nextYear = activeSlot < placed.length ? placed[activeSlot].year : Infinity;
    const correct = card.year >= prevYear && card.year <= nextYear;

    if (correct) score += 1;
    const progress = recordPlayResult(card.id, correct ? 'good' : 'miss');
    if (progress.newlyCollected) newlyCollectedItems.push(card);
    onProgressChanged();

    placed = [...placed, card].sort((a, b) => a.year - b.year);
    lastResult = { item: card, correct, progress };
    render();

    requestAnimationFrame(() => {
      const cardEl = root.querySelector<HTMLElement>(`.rail-card[data-placed-id="${card.id}"]`);
      const rail = root.querySelector<HTMLElement>('#cd-rail');
      if (cardEl && rail) {
        const left = cardEl.offsetLeft + cardEl.offsetWidth / 2 - rail.clientWidth / 2;
        rail.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      }
    });
  }

  function nextCard() {
    if (deck.length === 0) {
      phase = 'summary';
      lastResult = null;
      current = null;
      render();
      return;
    }
    lastResult = null;
    current = deck.shift() ?? null;
    cardNumber += 1;
    activeSlot = Math.floor(placed.length / 2);
    render();
    requestAnimationFrame(() => scrollGapToCenter(activeSlot, 'instant'));
  }

  function confirmEndGame() {
    openConfirmDialog({
      title: 'End this game?',
      message: 'Cards you already placed still count toward your Collection.',
      confirmLabel: 'End Game',
      danger: true,
      onConfirm: () => {
        phase = 'pick';
        lastResult = null;
        current = null;
        render();
      },
    });
  }

  function bindRailScroll() {
    const rail = root.querySelector<HTMLElement>('#cd-rail');
    if (!rail || lastResult) return;

    let rafId = 0;
    const updateClosestGap = () => {
      rafId = 0;
      const railRect = rail.getBoundingClientRect();
      const centerX = railRect.left + railRect.width / 2;
      const gaps = rail.querySelectorAll<HTMLElement>('.rail-gap');
      let bestIdx = activeSlot;
      let bestDist = Infinity;

      gaps.forEach((g) => {
        const r = g.getBoundingClientRect();
        const mid = r.left + r.width / 2;
        const d = Math.abs(mid - centerX);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = Number(g.dataset.gap);
        }
      });

      if (bestIdx !== activeSlot) {
        setActiveSlotUI(bestIdx);
      }
    };

    rail.addEventListener(
      'scroll',
      () => {
        if (!rafId) rafId = requestAnimationFrame(updateClosestGap);
      },
      { passive: true }
    );
  }

  function render() {
    if (phase === 'pick') {
      renderCategoryPicker(root, {
        title: 'Card Drop',
        subtitle: 'Place 10 cards in chronological order. Pick a deck to begin.',
        includeEras: false,
        onSelect: startCategoryGame,
      });
      return;
    }

    if (phase === 'summary') {
      root.innerHTML = `
        <div class="summary-card">
          <div style="font-size:0.75rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--brass);font-weight:700;">
            Card Drop Complete
          </div>
          <h2 style="font-family:var(--font-display);font-size:2.1rem;margin:0.35rem 0 0.25rem;" class="mono">
            ${score} / ${ROUND_CARDS}
          </h2>
          <p style="margin:0 0 1.1rem;color:var(--ui-ink-secondary);font-size:0.88rem;">
            ${
              newlyCollectedItems.length > 0
                ? `★ ${newlyCollectedItems.length} new ${newlyCollectedItems.length === 1 ? 'card' : 'cards'} added to your Collection!`
                : 'Keep placing cards right 3 times in a row to unlock them in your Collection.'
            }
          </p>
          ${
            newlyCollectedItems.length > 0
              ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0.4rem;margin-bottom:1.1rem;">
                  ${newlyCollectedItems
                    .map(
                      (it) =>
                        `<button type="button" class="game-pill" data-sum-info="${it.id}" style="border-color:var(--brass);color:var(--brass-bright);">★ ${escapeHtml(it.title)}</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          <div style="display:flex;justify-content:center;gap:0.55rem;">
            <button type="button" class="btn btn-ghost" id="cd-change-cat">Categories</button>
            <button type="button" class="btn btn-primary" id="cd-play-again">Play 10 More</button>
          </div>
        </div>`;

      root.querySelector('#cd-change-cat')?.addEventListener('click', () => {
        phase = 'pick';
        render();
      });
      root.querySelector('#cd-play-again')?.addEventListener('click', () => startCategoryGame(chosenCategory));
      root.querySelectorAll<HTMLButtonElement>('[data-sum-info]').forEach((b) => {
        b.addEventListener('click', () => {
          const it = newlyCollectedItems.find((x) => x.id === b.dataset.sumInfo);
          if (it) openCardInfoModal(it, { revealed: true });
        });
      });
      return;
    }

    // Playing phase
    const canPlace = Boolean(current && !lastResult);

    root.innerHTML = `
      <div class="game-bar">
        <div class="game-meta">
          <span class="game-pill">${cardNumber} / ${ROUND_CARDS}</span>
          <span>Score <strong class="mono" style="color:var(--ui-ink);">${score}</strong></span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="cd-end-btn">End game</button>
      </div>

      <div class="drop-arena">
        ${
          canPlace && current
            ? `<div class="active-card-zone">
                <div id="cd-active-card-wrap">
                  ${renderPlayingCard(current, {
                    showYear: false,
                    extraClass: 'active-play-card',
                    infoButtonAttr: `data-active-info="1"`,
                    cardAttr: `id="cd-active-card" role="button" tabindex="0" aria-label="Tap to place ${escapeHtml(current.title)}"`,
                  })}
                </div>

                <div class="pointer-bridge">
                  <div class="pointer-stem-top"></div>
                  <button type="button" class="pointer-pill" id="cd-place-btn">
                    <span id="cd-pointer-text">${escapeHtml(pointerLabelForSlot(activeSlot))}</span>
                  </button>
                  <div class="pointer-stem-bottom"></div>
                </div>
              </div>`
            : ''
        }

        ${
          lastResult
            ? `<div class="result-strip ${lastResult.correct ? 'good' : 'miss'}">
                <div class="result-head">
                  <span class="result-badge ${lastResult.correct ? 'good' : 'miss'}">
                    ${lastResult.correct ? 'Correct!' : 'Moved'} · ${escapeHtml(formatItemDate(lastResult.item))}
                  </span>
                  ${
                    lastResult.progress.newlyCollected
                      ? `<span class="mono" style="color:var(--brass-bright);font-size:0.78rem;font-weight:700;">★ Collected!</span>`
                      : renderStreakPips(lastResult.progress.streak, lastResult.progress.collected)
                  }
                </div>
                <div style="font-family:var(--font-display);font-weight:600;font-size:1rem;">${escapeHtml(lastResult.item.title)}</div>
                <p class="result-hook">${escapeHtml(lastResult.item.hook)}</p>
                <div class="result-actions">
                  <div class="result-actions-left">
                    <button type="button" class="btn btn-ghost btn-sm" id="cd-res-info">Info</button>
                    <button type="button" class="btn btn-ghost btn-sm" id="cd-res-wiki">Wiki</button>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="cd-next-btn">
                    ${deck.length === 0 ? 'Finish' : 'Next →'}
                  </button>
                </div>
              </div>`
            : ''
        }

        <div class="rail-shell">
          ${canPlace ? '<div class="rail-center-guide"></div>' : ''}
          ${
            canPlace
              ? `<button type="button" class="rail-nudge left" id="cd-nudge-left" aria-label="Scroll earlier">‹</button>
                 <button type="button" class="rail-nudge right" id="cd-nudge-right" aria-label="Scroll later">›</button>`
              : ''
          }
          <div class="rail-scroll" id="cd-rail">
            <div class="rail-spacer"></div>
            ${renderRailContents(canPlace)}
            <div class="rail-spacer"></div>
          </div>
        </div>
      </div>`;

    // Wire End Game
    root.querySelector('#cd-end-btn')?.addEventListener('click', confirmEndGame);

    // Wire Active Card & Pointer tap-to-place
    if (canPlace && current) {
      const activeItem = current;
      root.querySelector('#cd-active-card')?.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-active-info]')) return;
        placeCurrentCard();
      });
      root.querySelector('#cd-place-btn')?.addEventListener('click', placeCurrentCard);
      root.querySelector('[data-active-info]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openCardInfoModal(activeItem, { revealed: false });
      });

      root.querySelector('#cd-nudge-left')?.addEventListener('click', () => {
        scrollGapToCenter(Math.max(0, activeSlot - 1), 'smooth');
      });
      root.querySelector('#cd-nudge-right')?.addEventListener('click', () => {
        scrollGapToCenter(Math.min(placed.length, activeSlot + 1), 'smooth');
      });
      root.querySelectorAll<HTMLElement>('.rail-gap').forEach((g) => {
        g.addEventListener('click', () => scrollGapToCenter(Number(g.dataset.gap), 'smooth'));
      });

      bindRailScroll();
    }

    // Wire Post-Placement buttons
    if (lastResult) {
      const placedItem = lastResult.item;
      root.querySelector('#cd-res-info')?.addEventListener('click', () =>
        openCardInfoModal(placedItem, { revealed: true })
      );
      root.querySelector('#cd-res-wiki')?.addEventListener('click', () => openWikiModal(placedItem));
      root.querySelector('#cd-next-btn')?.addEventListener('click', nextCard);
    }

    // Wire Info buttons & clicks on placed cards on the rail
    root.querySelectorAll<HTMLElement>('[data-placed-id]').forEach((el) => {
      el.addEventListener('click', () => {
        const item = placed.find((p) => p.id === el.dataset.placedId);
        if (item) openCardInfoModal(item, { revealed: true });
      });
    });
  }

  function renderRailContents(canPlace: boolean): string {
    let html = '';
    for (let i = 0; i <= placed.length; i++) {
      if (canPlace) {
        html += `
          <div class="rail-gap ${i === activeSlot ? 'active' : ''}" data-gap="${i}">
            <div class="rail-gap-bar"></div>
          </div>`;
      } else if (i > 0 && i < placed.length) {
        html += `<div style="flex:0 0 10px;"></div>`;
      }

      if (i < placed.length) {
        const item = placed[i];
        const isJust = lastResult?.item.id === item.id;
        const justCls = isJust ? (lastResult?.correct ? 'just-good' : 'just-miss') : '';
        html += renderPlayingCard(item, {
          showYear: true,
          compact: true,
          extraClass: `rail-card ${justCls}`,
          cardAttr: `data-placed-id="${item.id}"`,
          infoButtonAttr: `data-rail-info="${item.id}"`,
        });
      }
    }
    return html;
  }

  render();
}
