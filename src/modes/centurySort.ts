import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatAnchorDate, randomShuffle, secondsSince } from '../lib/time';
import { outcomeFromTiming } from '../lib/progress';
import { categoryTag } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { record, verdictHtml } from './common';
import { century, centuryLabel, choiceButton, finishGame, gameFrame, markChoices, PLAYABLE, type SummaryRow } from './kit';

const SETS = 3;
const PER_SET = 5;

interface SortSet {
  centuries: [number, number, number];
  cards: HistoricalItem[];
}

const nextC = (c: number) => (c === -1 ? 1 : c + 1);

function buildSets(): SortSet[] {
  const byC = new Map<number, HistoricalItem[]>();
  for (const it of PLAYABLE) byC.set(century(it.year), [...(byC.get(century(it.year)) ?? []), it]);
  const starts = randomShuffle([...byC.keys()]);
  const out: SortSet[] = [];
  for (const c0 of starts) {
    if (out.length === SETS) break;
    const cs: [number, number, number] = [c0, nextC(c0), nextC(nextC(c0))];
    if (out.some((o) => o.centuries.some((c) => cs.includes(c)))) continue;
    const groups = cs.map((c) => randomShuffle(byC.get(c) ?? []));
    if (groups.some((g) => g.length === 0) || groups.reduce((n, g) => n + g.length, 0) < PER_SET) continue;
    const cards = [groups[0][0], groups[1][0], groups[2][0]];
    const rest = randomShuffle(groups.flatMap((g) => g.slice(1)));
    out.push({ centuries: cs, cards: randomShuffle([...cards, ...rest.slice(0, PER_SET - 3)]) });
  }
  return out.sort((a, b) => a.centuries[0] - b.centuries[0]);
}

export function mountCenturySort(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Century sort');
  let sets: SortSet[] = [];
  let s = 0;
  let k = 0;
  let rows: SummaryRow[] = [];
  let startedAt = 0;
  const total = () => sets.reduce((n, x) => n + x.cards.length, 0);
  const doneCount = () => rows.length;

  const newGame = () => {
    sets = buildSets();
    s = 0;
    k = 0;
    rows = [];
    ask();
  };

  const bucketsHtml = (set: SortSet) =>
    `<div class="buckets">${set.centuries
      .map((c) => {
        const inIt = set.cards.slice(0, k).filter((x) => century(x.year) === c);
        return `<div class="bucket"><span class="bucket-name">${escapeHtml(centuryLabel(c))}</span><span class="bucket-items">${inIt
          .map((x) => `<button type="button" class="bucket-chip" data-learn="${x.id}"><span class="bucket-thumb">${artHtml(x, { alt: false })}</span><span>${escapeHtml(x.title)}</span></button>`)
          .join('')}</span></div>`;
      })
      .join('')}</div>`;

  const ask = () => {
    const set = sets[s];
    const it = set.cards[k];
    startedAt = performance.now();
    frame.head.setProgress(`Card ${doneCount() + 1} of ${total()}`, doneCount() / total(), rows.filter((r) => r.ok).length);
    frame.body.innerHTML = `
      <div class="q-card fade-in">
        <span class="q-art">${artHtml(it, { alt: false })}</span>
        <span class="q-text">${categoryTag(it.category)}<span class="q-name">${escapeHtml(it.title)}</span></span>
      </div>
      <p class="game-q">Which century?</p>
      <div class="choices"></div>
      <div class="verdict-slot"></div>
      ${bucketsHtml(set)}`;
    const wrap = frame.body.querySelector('.choices') as HTMLElement;
    for (const c of set.centuries) wrap.append(choiceButton(`<span class="choice-name">${escapeHtml(centuryLabel(c))}</span>`, String(c)));
    wrap.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.choice') as HTMLButtonElement | null;
      if (b && !b.disabled) answer(Number(b.dataset.value));
    });
    ctx.actions.set(null);
  };

  const answer = (picked: number) => {
    const set = sets[s];
    const it = set.cards[k];
    const right = century(it.year);
    const ok = picked === right;
    record(it, outcomeFromTiming(ok, secondsSince(startedAt)), ok, ctx.onProgress);
    rows.push({ item: it, ok, note: `${formatAnchorDate(it)}, the ${centuryLabel(right)}` });
    markChoices(frame.body.querySelector('.choices') as HTMLElement, String(right), String(picked));
    (frame.body.querySelector('.q-card') as HTMLElement).dataset.learn = it.id;
    frame.body.querySelector('.verdict-slot')!.innerHTML = verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : `The ${centuryLabel(right)}`, formatAnchorDate(it));
    k++;
    frame.body.querySelector('.buckets')!.outerHTML = bucketsHtml(set);
    frame.head.setProgress(`Card ${doneCount()} of ${total()}`, doneCount() / total(), rows.filter((r) => r.ok).length);
    const last = s === sets.length - 1 && k === set.cards.length;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : k === set.cards.length ? 'Next three centuries' : 'Next card',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) {
            finishGame(ctx, frame, { gameId: 'sort', score: rows.filter((r) => r.ok).length, max: total(), caption: 'sorted into the right century', rows, onAgain: newGame });
            return;
          }
          if (k === set.cards.length) {
            s++;
            k = 0;
          }
          ask();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      },
    ]);
  };

  newGame();
  return {};
}
