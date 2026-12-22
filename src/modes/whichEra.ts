import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { preloadArt } from '../lib/art';
import { bestEra } from '../data/eraAreas';
import { dateRange } from '../lib/fair';
import { dropRound, keepRound, keptRound } from '../lib/rounds';
import { formatAnchorDate, formatDuration, formatYearShort, randomShuffle, yearsBetween } from '../lib/time';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { dealFrom } from '../lib/familiarity';
import { timeEnd } from './play';
import { answered, ERAS_ONLY, finishGame, gameFrame, learnMore, nextButton, qCardHtml, showFact, type SummaryRow } from './kit';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

const ROUNDS = 8;

interface Q {
  item: HistoricalItem;
  right: HistoricalItem;
  options: HistoricalItem[];
}

/** True when no year the card could date from falls in the age, so it is certainly a wrong answer. */
const rulesOut = (e: HistoricalItem, [lo, hi]: [number, number]) => hi < e.spanStart! || lo > e.spanEnd!;

/** Why the age picked can't be right: "The Bronze Age ended about 1,200 years earlier." */
function whyNot(e: HistoricalItem, item: HistoricalItem): string {
  const [lo, hi] = dateRange(item);
  const name = withThe(e.title).replace(/^t/, 'T');
  const about = lo === hi && !/^c\./.test(e.yearLabel ?? '') ? '' : 'about ';
  return e.spanEnd! < lo ? `${name} ended ${about}${formatDuration(yearsBetween(e.spanEnd!, item.year))} earlier.` : `${name} began ${about}${formatDuration(yearsBetween(e.spanStart!, item.year))} later.`;
}

/** Prefix "the " unless the era name already starts with "The ". */
const withThe = (title: string) => (/^the\s+/i.test(title) ? `the ${title.slice(4)}` : `the ${title}`);

function buildRound(): Q[] {
  const out: Q[] = [];
  const used = new Set<string>();
  // Spares after the first deal, since some cards have no age that is sure to be right.
  for (const item of new Set([...dealFrom(PLAYABLE, ROUNDS, 'era'), ...dealFrom(PLAYABLE, 80, 'era')])) {
    if (out.length === ROUNDS) break;
    // Only cards with an age from their own part of the world, so the answer is always true.
    const right = bestEra(item, ERAS_ONLY);
    if (!right) continue;
    const range = dateRange(item);
    if (range[0] < right.spanStart! || range[1] > right.spanEnd!) continue;
    if (used.has(right.id) && Math.random() < 0.6) continue;
    // Wrong answers: ages that can't hold the year, mostly ones not too far away so it isn't a giveaway.
    const others = ERAS_ONLY.filter((e) => rulesOut(e, range));
    const near = randomShuffle(others.filter((e) => Math.min(Math.abs(e.spanStart! - item.year), Math.abs(e.spanEnd! - item.year)) < 900));
    // One from the same part of the world when there is one, so the place alone doesn't give it away.
    const local = near.filter((e) => e.region === right.region).slice(0, 1);
    const wrong = [...local, ...near, ...randomShuffle(others)].filter((e, i, a) => a.indexOf(e) === i).slice(0, 2);
    if (wrong.length < 2) continue;
    used.add(right.id);
    out.push({ item, right, options: [right, ...wrong].sort((a, b) => a.spanStart! - b.spanStart!) });
  }
  return out;
}

/**
 * The three eras as bars on one shared axis. While asking, each row is a button to pick;
 * once answered, a line marks the card's year and the right era is marked.
 */
function eraPickHtml(q: Q, answered: { picked: string } | null): string {
  const lo = Math.min(q.item.year, ...q.options.map((o) => o.spanStart!));
  const hi = Math.max(q.item.year, ...q.options.map((o) => o.spanEnd!));
  const pad = (hi - lo) * 0.06 || 10;
  const a = lo - pad;
  const span = hi + pad - a;
  const pct = (y: number) => (((y - a) / span) * 100).toFixed(2);
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  // The axis runs inside the rows' 14px side padding, so the bars, ticks and marker line up with the labels.
  const pos = (y: number) => `calc(14px + (100% - 28px) * ${(Number(pct(y)) / 100).toFixed(4)})`;
  return `<div class="era-axis era-pick" role="radiogroup" aria-label="Which age">
    ${q.options
      .map((o) => {
        const state = answered ? (o.id === q.right.id ? ' is-right' : o.id === answered.picked ? ' is-wrong' : ' is-dim') : '';
        return `<button type="button" class="era-row era-opt${state}" role="radio" aria-checked="${answered?.picked === o.id}" data-value="${o.id}"${answered ? ' disabled' : ''}>
          <span class="era-row-label"><span class="era-row-name">${escapeHtml(o.title)}</span><span class="era-row-dates">${escapeHtml(formatYearShort(o.spanStart!))} to ${escapeHtml(formatYearShort(o.spanEnd!))}</span></span>
          <span class="era-track"><span class="era-bar" style="left:${pct(o.spanStart!)}%;width:${Math.max(1.5, ((o.spanEnd! - o.spanStart!) / span) * 100).toFixed(2)}%"></span></span>
        </button>`;
      })
      .join('')}
    <div class="era-ticks" aria-hidden="true">${ticks.map((t) => `<span style="left:${pos(t)}">${escapeHtml(formatYearShort(t))}</span>`).join('')}</div>
    ${answered ? `<span class="era-marker fade-in" style="left:${pos(q.item.year)}" aria-hidden="true"><span>${escapeHtml(formatYearShort(q.item.year))}</span></span>` : ''}
  </div>`;
}

export function mountWhichEra(ctx: ModeContext): ModeHandle {
  const cat = lastCategory('era');
  PLAYABLE = poolFor(cat);
  const frame = gameFrame(ctx, 'Which era');
  let deck: Q[] = [];
  let i = 0;
  let rows: SummaryRow[] = [];

  const right = () => rows.filter((r) => r.ok).length;
  const keep = () => keepRound('era', cat, { deck, i, rows });

  const newGame = () => {
    dropRound('era');
    deck = buildRound();
    i = 0;
    rows = [];
    ask();
  };

  let picked: string | null = null;

  const finish = () => finishGame(ctx, frame, { gameId: 'era', cat, score: right(), max: deck.length, caption: 'placed in the right age', rows, onAgain: newGame });

  const ask = () => {
    const q = deck[i];
    preloadArt(deck.slice(i, i + 2).map((d) => d.item));
    keep();
    picked = null;
    frame.head.setProgress(`Card ${i + 1} of ${deck.length}`, i / deck.length, right());
    frame.body.innerHTML = `
      <div class="ask-area">
        ${qCardHtml(q.item)}
        <div class="thumb-zone">
          <p class="game-q">Which age does it belong to?</p>
          ${timeEnd('older')}<div class="era-slot">${eraPickHtml(q, null)}</div>${timeEnd('newer')}
        </div>
      </div>
      <div class="learn-slot"></div>`;
    frame.body.querySelector('.era-slot')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.era-opt') as HTMLButtonElement | null;
      if (!b || b.disabled || picked) return;
      picked = b.dataset.value!;
      answer(picked);
    });
    // One tap answers.
    ctx.actions.set(null);
  };

  const answer = (choice: string) => {
    const q = deck[i];
    const ok = choice === q.right.id;
    rows.push({ item: q.item, ok, note: `${formatAnchorDate(q.item)}, in ${withThe(q.right.title)}` });
    (frame.body.querySelector('.q-card') as HTMLElement).dataset.learn = q.item.id;
    frame.body.querySelector('.era-slot')!.innerHTML = eraPickHtml(q, { picked: choice });
    showVerdict(frame.body, verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : 'Not quite', `${formatAnchorDate(q.item)}, in ${withThe(q.right.title)}.${ok ? '' : ` ${whyNot(q.options.find((o) => o.id === choice)!, q.item)}`}`));
    answered('era', q.item, ok);
    showFact(frame.body, q.item);
    // Learn more about the card, the age it belongs to, and the other two choices.
    frame.body.querySelector('.learn-slot')!.append(learnMore([q.item, q.right, ...q.options.filter((o) => o.id !== q.right.id)]));
    frame.head.setProgress(`Card ${i + 1} of ${deck.length}`, (i + 1) / deck.length, right());
    const last = i === deck.length - 1;
    const next = i + 1;
    // Saved as answered, so a refresh now moves on instead of asking the same card again.
    keepRound('era', cat, { deck, i: next, rows });
    nextButton(ctx, {
      last,
      label: 'Next card',
      onNext: () => {
        i = next;
        ask();
      },
      onFinish: finish,
    });
  };

  const kept = keptRound<{ deck: Q[]; i: number; rows: SummaryRow[] }>('era', cat);
  if (kept?.deck.length) {
    ({ deck, i, rows } = kept);
    if (i < deck.length) ask();
    else finish();
  } else newGame();
  return {};
}
