import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { sureCentury } from '../lib/fair';
import { dealFrom } from '../lib/familiarity';
import { keepRound, keptRound } from '../lib/rounds';
import { halves } from '../lib/score';
import { ITEM_BY_ID } from '../data/catalog';
import { LANDMARKS } from '../data/landmarks';
import { formatAnchorDate, formatYear, formatYearShort, randomShuffle } from '../lib/time';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { answered, century, centuryLabel, finishGame, gameFrame, learnMore, nextButton, qCardHtml, showFact, type SummaryRow } from './kit';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

const CARDS = 12;
const SPAN = 5;

/** The whole game is one shelf of five centuries in a row, with a dozen cards spread across them. */
interface Shelf {
  centuries: number[];
  cards: HistoricalItem[];
}

const nextC = (c: number) => (c === -1 ? 1 : c + 1);

/** "19th c." The years under it say BC where it matters, so the name always fits its column. */
const shelfLabel = (c: number) => centuryLabel(Math.abs(c)).replace(' century', ' c.');
/** "1801–1900" or "500–401 BC". */
const shelfYears = (c: number) => (c > 0 ? `${formatYearShort((c - 1) * 100 + 1)}–${c * 100}` : `${-c * 100}–${(-c - 1) * 100 + 1} BC`);

const MARKS = LANDMARKS.flatMap((l) => {
  const item = ITEM_BY_ID[l.id];
  const c = item && sureCentury(item);
  return item && c ? [{ ...l, item, c }] : [];
});

/** "Later than that. Gutenberg’s printing press (1450) belongs in the 15th century." */
function nudge(card: HistoricalItem, picked: number, right: number): string {
  const mark = MARKS.find((m) => m.c === picked && m.id !== card.id);
  const way = right > picked ? 'Later than that' : 'Earlier than that';
  return mark ? `${way}. For scale, the ${centuryLabel(picked)} had ${mark.name} (${formatYear(mark.item.year)}).` : `${way}. The ${centuryLabel(picked)} runs ${shelfYears(picked)}.`;
}

/** Five centuries in a row that hold all these cards, for trying the missed ones again. */
function shelfFor(cards: HistoricalItem[]): Shelf {
  const c0 = Math.min(...cards.map((i) => century(i.year)));
  const c1 = Math.max(...cards.map((i) => century(i.year)));
  const cs = [c0];
  while (cs.length < SPAN) {
    const down = cs[0] === 1 ? -1 : cs[0] - 1;
    if (cs[cs.length - 1] >= Math.max(c1, 21) || (cs[cs.length - 1] >= c1 && Math.random() < 0.5)) cs.unshift(down);
    else cs.push(nextC(cs[cs.length - 1]));
  }
  return { centuries: cs, cards: randomShuffle(cards) };
}

function buildShelf(): Shelf {
  const byC = new Map<number, HistoricalItem[]>();
  for (const it of PLAYABLE) {
    const c = sureCentury(it);
    if (c !== null) byC.set(c, [...(byC.get(c) ?? []), it]);
  }
  const windows: number[][] = [];
  for (const c0 of byC.keys()) {
    const cs = [c0];
    while (cs.length < SPAN) cs.push(nextC(cs[cs.length - 1]));
    if (cs.every((c) => (byC.get(c)?.length ?? 0) >= 2)) windows.push(cs);
  }
  const centuries = randomShuffle(windows)[0] ?? [16, 17, 18, 19, 20];
  // At least one card from each century, the rest at random.
  const groups = centuries.map((c) => dealFrom(byC.get(c) ?? [], 6, 'sort'));
  const firsts = groups.map((g) => g[0]).filter(Boolean);
  const rest = randomShuffle(groups.flatMap((g) => g.slice(1)));
  return { centuries, cards: randomShuffle([...firsts, ...rest.slice(0, CARDS - firsts.length)]) };
}

export function mountCenturySort(ctx: ModeContext): ModeHandle {
  const cat = lastCategory('sort');
  PLAYABLE = poolFor(cat);
  const frame = gameFrame(ctx, 'Century sort');
  let shelf: Shelf = { centuries: [], cards: [] };
  let k = 0;
  let rows: SummaryRow[] = [];
  let chosen: number | null = null;
  /** The first try, when it was wrong. The second is worth half. */
  let first: number | null = null;
  let counts = true;

  const score = () => rows.reduce((n, r) => n + (r.ok ? 1 : r.near ? 0.5 : 0), 0);
  const setHead = () => {
    const at = Math.min(k + 1, shelf.cards.length);
    frame.head.setProgress(`Card ${at} of ${shelf.cards.length}`, k / shelf.cards.length, 0);
    frame.head.node.querySelector('.progress-right')!.textContent = `${halves(score())} right`;
  };
  const keep = () => keepRound('sort', cat, { shelf, k, rows, counts, first });

  const newGame = (cards?: HistoricalItem[]) => {
    counts = !cards;
    shelf = cards ? shelfFor(cards) : buildShelf();
    k = 0;
    rows = [];
    first = null;
    preloadArt(shelf.cards);
    ask();
  };

  // Use a non-disabled container after answering so tapping sorted thumbnails can open Learn.
  const shelfHtml = (answer: { right: number; picked: number } | null, at = k) =>
    `<div class="shelf" role="radiogroup" aria-label="Which century">${shelf.centuries
      .map((c) => {
        const inIt = shelf.cards.slice(0, answer ? at + 1 : at).filter((x) => century(x.year) === c);
        const state = answer ? (c === answer.right ? ' is-right' : c === answer.picked ? ' is-wrong' : '') : '';
        const thumbs = inIt
          .map((x) =>
            answer
              ? `<button type="button" class="shelf-thumb" data-learn="${x.id}" aria-label="${escapeHtml(x.title)}. Read about it.">${artHtml(x, { alt: false })}</button>`
              : `<span class="shelf-thumb">${artHtml(x, { alt: false })}</span>`
          )
          .join('');
        if (answer) {
          return `<div class="shelf-slot${state}" aria-label="${escapeHtml(centuryLabel(c))}, ${inIt.length} so far">
            <span class="shelf-name">${escapeHtml(shelfLabel(c))}</span><span class="shelf-years">${escapeHtml(shelfYears(c))}</span>
            <span class="shelf-items">${thumbs}</span>
          </div>`;
        }
        return `<button type="button" class="shelf-slot${c === first ? ' is-out' : ''}" role="radio" aria-checked="${chosen === c}"${c === first ? ' disabled' : ''} data-c="${c}" aria-label="${escapeHtml(centuryLabel(c))}, ${inIt.length} so far">
          <span class="shelf-name">${escapeHtml(shelfLabel(c))}</span><span class="shelf-years">${escapeHtml(shelfYears(c))}</span>
          <span class="shelf-items">${thumbs}</span>
        </button>`;
      })
      .join('')}</div>`;

  const ask = () => {
    const it = shelf.cards[k];
    chosen = null;
    keep();
    setHead();
    frame.body.innerHTML = `
      <div class="ask-area">
        ${qCardHtml(it)}
        <div class="thumb-zone">
          <p class="game-q">Which century does it belong in?</p>
          <div class="nudge" role="status">${first === null ? '' : `<p>${escapeHtml(nudge(it, first, century(it.year)))} Try once more for half a point.</p>`}</div>
          <div class="shelf-ends" aria-hidden="true"><span>Older</span><span>Newer</span></div>
          <div class="shelf-slot-wrap">${shelfHtml(null)}</div>
        </div>
      </div>
      <div class="learn-slot"></div>`;
    frame.body.querySelector('.shelf-slot-wrap')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button.shelf-slot') as HTMLButtonElement | null;
      if (!b || b.disabled || chosen !== null) return;
      e.stopPropagation();
      const c = Number(b.dataset.c);
      if (first === null && c !== century(it.year)) {
        first = c;
        keep();
        frame.body.querySelector('.nudge')!.innerHTML = `<p class="fade-in">${escapeHtml(nudge(it, c, century(it.year)))} Try once more for half a point.</p>`;
        frame.body.querySelector('.shelf-slot-wrap')!.innerHTML = shelfHtml(null);
        return;
      }
      chosen = c;
      answer(c);
    });
    // One tap answers.
    ctx.actions.set(null);
  };

  const answer = (picked: number) => {
    const it = shelf.cards[k];
    const right = century(it.year);
    const ok = picked === right && first === null;
    const near = picked === right && first !== null;
    rows.push({ item: it, ok, near, note: `${formatAnchorDate(it)}, the ${centuryLabel(right)}` });
    answered('sort', it, ok, near);
    (frame.body.querySelector('.q-card') as HTMLElement).dataset.learn = it.id;
    frame.body.querySelector('.nudge')!.innerHTML = '';
    frame.body.querySelector('.shelf-slot-wrap')!.innerHTML = shelfHtml({ right, picked });
    showVerdict(frame.body, verdictHtml(ok ? 'right' : near ? 'near' : 'wrong', ok ? 'Right' : near ? 'Right on the second try' : 'Not quite', `${formatAnchorDate(it)}, the ${centuryLabel(right)}`));
    const learn = frame.body.querySelector('.learn-slot')!;
    showFact(frame.body, it);
    const fact = frame.body.querySelector('.fact-card');
    if (fact) learn.append(fact);
    learn.append(learnMore([it]));
    first = null;
    k++;
    setHead();
    keep();
    nextButton(ctx, { last: k === shelf.cards.length, label: 'Next card', onNext: ask, onFinish: finish });
  };

  /** The filled shelf, to look back over. */
  const endShelf = () => {
    const node = document.createElement('div');
    node.className = 'end-shelf';
    node.innerHTML = `<div class="shelf-ends" aria-hidden="true"><span>Older</span><span>Newer</span></div>${shelfHtml({ right: NaN, picked: NaN }, shelf.cards.length)}`;
    return node;
  };

  const finish = () =>
    finishGame(ctx, frame, { gameId: 'sort', cat, score: score(), scoreText: `${halves(score())} of ${shelf.cards.length}`, max: shelf.cards.length, caption: 'sorted into the right century', rows, extra: endShelf(), counts, onAgain: () => newGame(), onReplay: (items) => newGame(items) });

  const kept = keptRound<{ shelf: Shelf; k: number; rows: SummaryRow[]; counts: boolean; first: number | null }>('sort', cat);
  if (kept?.shelf?.cards.length) {
    ({ shelf, k, rows, counts, first } = kept);
    if (k < shelf.cards.length) ask();
    else finish();
  } else newGame();
  return {};
}
