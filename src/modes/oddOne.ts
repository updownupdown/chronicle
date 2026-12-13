import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, randomShuffle, secondsSince } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { century, centuryLabel, finishGame, gameFrame, learnMore, PLAYABLE, type SummaryRow } from './kit';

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
  const frame = gameFrame(ctx, 'Odd one out');
  let deck: Q[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];
  let startedAt = 0;

  const newGame = () => {
    deck = buildDeck();
    i = 0;
    rows = [];
    ask();
  };

  const ask = () => {
    const q = deck[i];
    startedAt = performance.now();
    frame.head.setProgress(`Set ${i + 1} of ${deck.length}`, i / deck.length, rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="ask-area">
      <p class="game-q">Three are from the same century. Which one isn't?</p>
      <div class="verdict-slot"></div>
      <div class="thumb-zone">
      <div class="odd-grid">
        ${q.cards
          .map(
            (c) => `<button type="button" class="odd-card" data-id="${c.id}">
              <span class="odd-art">${artHtml(c, { alt: false })}</span><span class="photo-fade"></span>
              <span class="odd-text"><span class="odd-date" hidden></span><span class="odd-name">${escapeHtml(c.title)}</span></span></button>`
          )
          .join('')}
      </div>
      </div>
      </div>
      <div class="learn-slot"></div>`;
    let picked: string | null = null;
    frame.body.querySelector('.odd-grid')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.odd-card') as HTMLButtonElement | null;
      if (!b || b.dataset.done) return;
      e.stopPropagation();
      picked = b.dataset.id!;
      frame.body.querySelectorAll('.odd-card').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
      ctx.actions.setLabel(0, `Lock in ${q.cards.find((c) => c.id === picked)!.title.replace(/\s*\([^)]*\)/g, '')}`);
      ctx.actions.setEnabled(0, true);
    });
    ctx.actions.set([{ label: 'Pick the odd one out', icon: 'check', primary: true, disabled: true, onClick: () => picked && answer(picked) }]);
  };

  const answer = (picked: string) => {
    const q = deck[i];
    const ok = picked === q.odd.id;
    const secs = secondsSince(startedAt);
    record(q.odd, outcomeFromTiming(ok, secs), ok, ctx.onProgress);
    rows.push({ item: q.odd, ok, note: `${formatAnchorDate(q.odd)}, the others in the ${centuryLabel(q.c)}` });
    frame.body.querySelectorAll<HTMLButtonElement>('.odd-card').forEach((b) => {
      const it = q.cards.find((c) => c.id === b.dataset.id)!;
      b.dataset.done = '1';
      b.removeAttribute('aria-pressed');
      b.dataset.learn = it.id;
      const d = b.querySelector('.odd-date') as HTMLElement;
      d.hidden = false;
      d.textContent = formatAnchorDate(it);
      if (it.id === q.odd.id) b.classList.add('is-odd');
      else if (it.id === picked) b.classList.add('is-wrong');
      else b.classList.add('is-dim');
      b.setAttribute('aria-label', `${it.title}, ${formatAnchorDate(it)}. Read about it.`);
    });
    frame.body.querySelector('.verdict-slot')!.innerHTML = verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : `It was ${q.odd.title}`, `The other three are from the ${centuryLabel(q.c)}`);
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
