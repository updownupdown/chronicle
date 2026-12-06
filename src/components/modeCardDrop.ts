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
import { renderPlayingCard } from './playingCard';
import { renderFeedbackPanel, renderGameBar, renderSummaryCard } from './ui';

const ROUND_CARDS = 10;

interface DropResult {
  item: HistoricalItem;
  correct: boolean;
  progress: PlayRecordResult;
}

function isPcHoverMode(): boolean {
  return window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 740px)').matches;
}

export function mountCardDrop(root: HTMLElement, onProgressChanged: () => void): void {
  let phase: 'pick' | 'playing' | 'summary' = 'pick';
  let chosenCategory: PlayableCategory = 'all';
  let placed: HistoricalItem[] = [];
  let deck: HistoricalItem[] = [];
  let current: HistoricalItem | null = null;
  let cardNumber = 0;
  let score = 0;
  let activeSlot = 1;
  let hoveredSlot: number | null = null;
  let lastResult: DropResult | null = null;
  let newlyCollectedItems: HistoricalItem[] = [];

  function startCategoryGame(category: PlayableCategory) {
    chosenCategory = category;
    const pool =
      category === 'all'
        ? CATALOG.filter((i) => i.category !== 'Era')
        : filterCatalog([category]);

    const drawn = drawWeightedCards(pool, Math.min(pool.length, ROUND_CARDS + 3));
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
    hoveredSlot = null;
    lastResult = null;
    newlyCollectedItems = [];
    phase = 'playing';
    render();
    if (!isPcHoverMode()) {
      requestAnimationFrame(() => scrollGapToCenter(activeSlot, 'instant'));
    }
  }

  function rangeLabelForSlot(slot: number): string {
    if (!getSettings().showPointerRange) return 'Drop here';
    const prev = slot > 0 ? placed[slot - 1] : null;
    const next = slot < placed.length ? placed[slot] : null;
    if (!prev && next) return `Before ${formatYearShort(next.year)}`;
    if (prev && !next) return `After ${formatYearShort(prev.year)}`;
    if (prev && next) return `${formatYearShort(prev.year)} – ${formatYearShort(next.year)}`;
    return 'Drop here';
  }

  function scrollGapToCenter(slotIndex: number, behavior: ScrollBehavior = 'smooth') {
    const rail = root.querySelector<HTMLElement>('#cd-rail');
    const gap = root.querySelector<HTMLElement>(`.rail-gap[data-gap="${slotIndex}"]`);
    if (!rail || !gap) return;
    const targetLeft = gap.offsetLeft + gap.offsetWidth / 2 - rail.clientWidth / 2;
    rail.scrollTo({ left: Math.max(0, targetLeft), behavior });
    setActiveSlotUI(slotIndex);
  }

  function setActiveSlotUI(slotIndex: number | null) {
    if (slotIndex !== null) {
      activeSlot = Math.max(0, Math.min(placed.length, slotIndex));
    }
    hoveredSlot = slotIndex;
    root.querySelectorAll<HTMLElement>('.rail-gap').forEach((el) => {
      const idx = Number(el.dataset.gap);
      const isActive = isPcHoverMode() ? hoveredSlot === idx : activeSlot === idx;
      el.classList.toggle('active', isActive);
    });
    const pill = root.querySelector<HTMLElement>('#cd-pointer-text');
    if (pill && slotIndex !== null) pill.textContent = rangeLabelForSlot(slotIndex);
  }

  function placeCurrentCard(slotOverride?: number) {
    if (!current || lastResult) return;
    const targetSlot = slotOverride ?? activeSlot;
    const card = current;
    const prevYear = targetSlot > 0 ? placed[targetSlot - 1].year : -Infinity;
    const nextYear = targetSlot < placed.length ? placed[targetSlot].year : Infinity;
    const correct = card.year >= prevYear && card.year <= nextYear;

    if (correct) score += 1;
    const progress = recordPlayResult(card.id, correct ? 'good' : 'miss');
    if (progress.newlyCollected) newlyCollectedItems.push(card);
    onProgressChanged();

    placed = [...placed, card].sort((a, b) => a.year - b.year);
    lastResult = { item: card, correct, progress };
    hoveredSlot = null;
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
    hoveredSlot = null;
    render();
    if (!isPcHoverMode()) {
      requestAnimationFrame(() => scrollGapToCenter(activeSlot, 'instant'));
    }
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

  function bindRailInteractions() {
    const rail = root.querySelector<HTMLElement>('#cd-rail');
    if (!rail || lastResult) return;

    if (isPcHoverMode()) {
      // Desktop: hover anywhere along the timeline rail (gaps OR left/right halves of cards!) to open the nearest gap
      rail.addEventListener('mousemove', (e) => {
        const target = e.target as HTMLElement;
        if (target.closest('.card-info-btn')) return;

        const gapEl = target.closest<HTMLElement>('.rail-gap');
        if (gapEl) {
          setActiveSlotUI(Number(gapEl.dataset.gap));
          return;
        }

        const cardEl = target.closest<HTMLElement>('.rail-card');
        if (cardEl) {
          const idx = Number(cardEl.dataset.placedIndex);
          const rect = cardEl.getBoundingClientRect();
          const slot = e.clientX < rect.left + rect.width / 2 ? idx : idx + 1;
          setActiveSlotUI(slot);
          return;
        }

        // Fallback: closest gap to cursor X
        const gaps = rail.querySelectorAll<HTMLElement>('.rail-gap');
        let best = 0;
        let bestDist = Infinity;
        gaps.forEach((g) => {
          const r = g.getBoundingClientRect();
          const d = Math.abs(r.left + r.width / 2 - e.clientX);
          if (d < bestDist) {
            bestDist = d;
            best = Number(g.dataset.gap);
          }
        });
        setActiveSlotUI(best);
      });

      rail.addEventListener('mouseleave', () => setActiveSlotUI(null));

      // Support smooth horizontal wheel scrolling on mouse when > 6 cards are placed
      rail.addEventListener(
        'wheel',
        (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && rail.scrollWidth > rail.clientWidth) {
            e.preventDefault();
            rail.scrollLeft += e.deltaY;
          }
        },
        { passive: false }
      );

      // Clicking any gap drops the card straight into that hovered slot!
      root.querySelectorAll<HTMLElement>('.rail-gap').forEach((g) => {
        g.addEventListener('click', () => placeCurrentCard(Number(g.dataset.gap)));
      });
      return;
    }

    // Mobile Touch: scroll the rail to align the target gap beneath the center brass vertical line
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
        const d = Math.abs(r.left + r.width / 2 - centerX);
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

    root.querySelectorAll<HTMLElement>('.rail-gap').forEach((g) => {
      g.addEventListener('click', () => scrollGapToCenter(Number(g.dataset.gap), 'smooth'));
    });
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
      root.innerHTML = renderSummaryCard({
        eyebrow: 'Card Drop Complete',
        scoreHtml: `${score} <span style="font-size:1.1rem;color:var(--ui-ink-muted);">/ ${ROUND_CARDS}</span>`,
        subtitle:
          newlyCollectedItems.length > 0
            ? `★ ${newlyCollectedItems.length} new ${newlyCollectedItems.length === 1 ? 'card' : 'cards'} unlocked in your Collection!`
            : 'Answer a card right 3 times in a row to unlock it in your Collection.',
        newlyCollected: newlyCollectedItems,
        secondaryBtnId: 'cd-change-cat',
        secondaryBtnLabel: 'Categories',
        primaryBtnId: 'cd-play-again',
        primaryBtnLabel: 'Play 10 More',
      });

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

    const canPlace = Boolean(current && !lastResult);
    const pcMode = isPcHoverMode();

    root.innerHTML = `
      ${renderGameBar({
        pillText: `${cardNumber} / ${ROUND_CARDS}`,
        secondaryLabel: 'Score',
        secondaryValue: String(score),
        actionId: 'cd-end-btn',
        actionLabel: 'End game',
      })}

      <div class="drop-arena ${pcMode ? 'pc-hover' : ''}">
        ${
          canPlace && current
            ? `<div class="active-card-zone">
                ${renderPlayingCard(current, {
                  showYear: false,
                  extraClass: 'active-play-card',
                  infoButtonAttr: `data-active-info="1"`,
                  cardAttr: `id="cd-active-card" role="button" tabindex="0" aria-label="Place ${escapeHtml(current.title)}"`,
                })}

                <div class="pointer-bridge">
                  <div class="pointer-stem-top"></div>
                  <button type="button" class="pointer-pill" id="cd-place-btn">
                    <span id="cd-pointer-text">${escapeHtml(rangeLabelForSlot(activeSlot))}</span>
                  </button>
                  <div class="pointer-stem-bottom"></div>
                </div>

                <div class="pc-hover-hint">Hover along the timeline below and click a gap to place</div>
              </div>`
            : ''
        }

        ${
          lastResult
            ? renderFeedbackPanel({
                verdict: lastResult.correct ? 'good' : 'miss',
                badgeText: `${lastResult.correct ? 'Correct' : 'Moved'} · ${formatItemDate(lastResult.item)}`,
                title: lastResult.item.title,
                hookText: lastResult.item.hook,
                progress: lastResult.progress,
                leftActionsHtml: `
                  <button type="button" class="btn btn-ghost btn-sm" id="cd-res-info">Info</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="cd-res-wiki">Wiki</button>`,
                nextButtonId: 'cd-next-btn',
                nextButtonLabel: deck.length === 0 ? 'Finish' : 'Next →',
              })
            : ''
        }

        <div class="rail-shell">
          ${canPlace ? '<div class="rail-center-guide"></div>' : ''}
          <div class="rail-scroll" id="cd-rail">
            <div class="rail-spacer"></div>
            ${renderRailContents(canPlace, pcMode)}
            <div class="rail-spacer"></div>
          </div>
        </div>
      </div>`;

    root.querySelector('#cd-end-btn')?.addEventListener('click', confirmEndGame);

    if (canPlace && current) {
      const activeItem = current;
      root.querySelector('#cd-active-card')?.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-active-info]')) return;
        if (!pcMode) placeCurrentCard();
      });
      root.querySelector('#cd-place-btn')?.addEventListener('click', () => placeCurrentCard());
      root.querySelector('[data-active-info]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openCardInfoModal(activeItem, { revealed: false });
      });

      bindRailInteractions();
    }

    if (lastResult) {
      const placedItem = lastResult.item;
      root.querySelector('#cd-res-info')?.addEventListener('click', () =>
        openCardInfoModal(placedItem, { revealed: true })
      );
      root.querySelector('#cd-res-wiki')?.addEventListener('click', () => openWikiModal(placedItem));
      root.querySelector('#cd-next-btn')?.addEventListener('click', nextCard);
    }

    root.querySelectorAll<HTMLElement>('[data-placed-id]').forEach((el) => {
      el.addEventListener('click', (e) => {
        // On PC while actively placing, clicking a placed card's left/right side drops it into that adjacent slot unless clicking the `i` info button!
        const isInfoClick = Boolean((e.target as HTMLElement).closest('.card-info-btn'));
        if (canPlace && pcMode && !isInfoClick) {
          const idx = Number(el.dataset.placedIndex);
          const rect = el.getBoundingClientRect();
          const slot = (e as MouseEvent).clientX < rect.left + rect.width / 2 ? idx : idx + 1;
          placeCurrentCard(slot);
          return;
        }
        const item = placed.find((p) => p.id === el.dataset.placedId);
        if (item) openCardInfoModal(item, { revealed: true });
      });
    });
  }

  function renderRailContents(canPlace: boolean, pcMode: boolean): string {
    let html = '';
    for (let i = 0; i <= placed.length; i++) {
      if (canPlace) {
        const isAct = pcMode ? hoveredSlot === i : activeSlot === i;
        html += `
          <div class="rail-gap ${isAct ? 'active' : ''}" data-gap="${i}">
            <div class="rail-gap-target">
              <span class="rail-gap-label">${escapeHtml(rangeLabelForSlot(i))}</span>
              <span class="rail-gap-label" style="font-weight:500;opacity:0.85;">Click to place</span>
            </div>
          </div>`;
      } else if (i > 0 && i < placed.length) {
        html += `<div style="flex:0 0 12px;"></div>`;
      }

      if (i < placed.length) {
        const item = placed[i];
        const isJust = lastResult?.item.id === item.id;
        const justCls = isJust ? (lastResult?.correct ? 'just-good' : 'just-miss') : '';
        html += renderPlayingCard(item, {
          showYear: true,
          compact: true,
          extraClass: `rail-card ${justCls}`,
          cardAttr: `data-placed-id="${item.id}" data-placed-index="${i}"`,
          infoButtonAttr: `data-rail-info="${item.id}"`,
        });
      }
    }
    return html;
  }

  render();
}
