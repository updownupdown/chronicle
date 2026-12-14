import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { formatAnchorDate, randomShuffle } from '../lib/time';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { icon } from '../components/icons';
import { century, centuryLabel, finishGame, gameFrame, learnMore, type SummaryRow } from './kit';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

const ROUNDS = 8;

interface Q {
  cards: HistoricalItem[];
  odd: HistoricalItem;
  c: number;
}

function buildDeck(): Q[] {
  const byC = new Map<number, HistoricalItem[]>();
  for (const it of PLAYABLE) {
    const c = century(it.year);
    byC.set(c, [...(byC.get(c) ?? []), it]);
  }
  const centuries = randomShuffle([...byC.entries()].filter(([, v]) => v.length >= 3).map(([c]) => c));
  const out: Q[] = [];
  for (const c of centuries) {
    if (out.length === ROUNDS) break;
    const three = randomShuffle(byC.get(c)!).slice(0, 3);
    const lo = Math.min(...three.map((t) => t.year));
    const hi = Math.max(...three.map((t) => t.year));
    // Far enough to be fair, close enough to make you think.
    const odds = PLAYABLE.filter((p) => century(p.year) !== c && (p.year < lo - 150 || p.year > hi + 150));
    const near = odds.filter((p) => Math.min(Math.abs(p.year - lo), Math.abs(p.year - hi)) < 600);
    const odd = randomShuffle(near.length ? near : odds)[0];
    if (!odd) continue;
    out.push({ cards: randomShuffle([...three, odd]), odd, c });
  }
  return out;
}

export function mountOddOne(ctx: ModeContext): ModeHandle {
  PLAYABLE = poolFor(lastCategory('odd'));
  const frame = gameFrame(ctx, 'Odd one out');
  let deck: Q[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];

  const newGame = () => {
    deck = buildDeck();
    preloadArt(deck[0]?.cards ?? []);
    i = 0;
    rows = [];
    ask();
  };

  const ask = () => {
    const q = deck[i];
    frame.head.setProgress(`Set ${i + 1} of ${deck.length}`, i / deck.length, rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="ask-area">
      <p class="game-q">Three are from the same century. Tap the one that isn’t.</p>
      <div class="thumb-zone">
      <div class="odd-grid">
        ${q.cards
          .map(
            (c) => `<button type="button" class="odd-card" data-id="${c.id}">
              <span class="odd-art">${artHtml(c, { alt: false, eager: true })}</span><span class="photo-fade"></span>
              <span class="odd-date" hidden></span><span class="odd-badge" hidden></span>
              <span class="odd-text"><span class="odd-name">${escapeHtml(c.title)}</span></span></button>`
          )
          .join('')}
      </div>
      </div>
      </div>
      <div class="learn-slot"></div>`;
    // One tap answers: no confirm button.
    frame.body.querySelector('.odd-grid')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.odd-card') as HTMLButtonElement | null;
      if (!b || b.dataset.done) return;
      e.stopPropagation();
      answer(b.dataset.id!);
    });
    ctx.actions.set(null);
    // Fetch the next set's pictures while this one is played.
    if (deck[i + 1]) preloadArt(deck[i + 1].cards);
  };

  const answer = (picked: string) => {
    const q = deck[i];
    const ok = picked === q.odd.id;
    rows.push({ item: q.odd, ok, note: `${formatAnchorDate(q.odd)}, the others in the ${centuryLabel(q.c)}` });
    frame.body.querySelectorAll<HTMLButtonElement>('.odd-card').forEach((b) => {
      const it = q.cards.find((c) => c.id === b.dataset.id)!;
      b.dataset.done = '1';
      b.dataset.learn = it.id;
      const d = b.querySelector('.odd-date') as HTMLElement;
      d.hidden = false;
      d.textContent = formatAnchorDate(it);
      const badge = b.querySelector('.odd-badge') as HTMLElement;
      if (it.id === q.odd.id) {
        b.classList.add('is-odd');
        badge.innerHTML = icon('check', 16);
        badge.hidden = false;
      } else if (it.id === picked) {
        b.classList.add('is-wrong');
        badge.innerHTML = icon('cross', 16);
        badge.hidden = false;
      } else b.classList.add('is-dim');
      b.setAttribute('aria-label', `${it.title}, ${formatAnchorDate(it)}. Read about it.`);
    });
    showVerdict(frame.body, verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : 'Not quite', `The other three are from the ${centuryLabel(q.c)}.`));
    frame.body.querySelector('.learn-slot')!.append(learnMore([q.odd, ...q.cards.filter((c) => c.id !== q.odd.id)]));
    frame.head.setProgress(`Set ${i + 1} of ${deck.length}`, (i + 1) / deck.length, rows.filter((r) => r.ok).length);
    const last = i === deck.length - 1;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : 'Next set',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) finishGame(ctx, frame, { gameId: 'odd', score: rows.filter((r) => r.ok).length, max: deck.length, caption: 'odd ones found', rows, onAgain: newGame });
          else {
            i++;
            ask();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        },
      },
    ]);
  };

  newGame();
  return {};
}
