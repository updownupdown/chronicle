import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { bearings } from '../lib/around';
import { clearlyApart, isExact, sureCentury } from '../lib/fair';
import { formatAnchorDate, formatYear, formatYearShort, lowerFirst, NOW_YEAR, randomShuffle } from '../lib/time';
import type { ModeContext } from '../components/shell';
import { showVerdict, verdictHtml } from './common';
import { answered, centuryLabel, finishGame, learnMore, nextButton, qCardHtml, showFact, type GameFrame, type SummaryRow } from './kit';

/**
 * Mixed questions about a given set of cards: slot it between dates you know, name its century,
 * or pick its year. Used by Second look, Journeys and "Try those again".
 */
export type Format = 'slot' | 'century' | 'year';
const FORMATS: Format[] = ['slot', 'century', 'year'];

export interface Beacon {
  item: HistoricalItem;
  name?: string;
}

export interface Question {
  item: HistoricalItem;
  format: Format;
  /** For a slot question, the dated cards to place it among, oldest first. */
  among?: Beacon[];
  /** For century and year questions, the choices, oldest first. */
  choices?: number[];
}

const nextC = (c: number, by: number): number => {
  let out = c;
  for (let k = 0; k < Math.abs(by); k++) {
    out += Math.sign(by);
    if (out === 0) out += Math.sign(by);
  }
  return out;
};

function centuryChoices(item: HistoricalItem): number[] | null {
  const c = sureCentury(item);
  if (c === null || item.year < -1000) return null;
  const left = Math.floor(Math.random() * 4);
  let cs = [0, 1, 2, 3].map((k) => nextC(c, k - left));
  const now = Math.ceil(NOW_YEAR / 100);
  while (cs.at(-1)! > now) cs = [nextC(cs[0], -1), ...cs.slice(0, 3)];
  return cs;
}

/** Three wrong years far enough off to be fair, nearer together for recent times. */
function yearChoices(item: HistoricalItem): number[] | null {
  if (!isExact(item)) return null;
  const y = item.year;
  const step = y >= 1900 ? 18 : y >= 1600 ? 40 : y >= 1000 ? 90 : 220;
  const left = Math.floor(Math.random() * 4);
  const out = [y];
  for (let k = 1; out.length < 4; k++) {
    if (k > 12) return null;
    // Uneven steps, so the answer isn't given away by a pattern.
    const by = Math.round(step * (k + (Math.random() - 0.5) * 0.5));
    const earlier = out.filter((v) => v < y).length < left;
    let v = earlier ? y - by : y + by;
    if (v > NOW_YEAR || v === 0) v = y - by - 3;
    if (!out.includes(v) && out.every((o) => Math.abs(o - v) >= step * 0.45)) out.push(v);
  }
  return out.sort((a, b) => a - b);
}

/** Build a question, starting from the wanted format and falling back when the date is too uncertain for it. */
export function makeQuestion(item: HistoricalItem, want: Format, among?: Beacon[]): Question {
  const order = [want, ...FORMATS.filter((f) => f !== want)];
  for (const format of order) {
    if (format === 'century') {
      const choices = centuryChoices(item);
      if (choices) return { item, format, choices };
    } else if (format === 'year') {
      const choices = yearChoices(item);
      if (choices) return { item, format, choices };
    } else {
      const fair = (among ?? bearings(item)).filter((b) => clearlyApart(b.item, item));
      if (fair.length >= 1) return { item, format, among: near(fair, item) };
    }
  }
  return { item, format: 'slot', among: bearings(item) };
}

/** At most four dated cards around the answer, so the list fits a phone. */
function near(list: Beacon[], item: HistoricalItem): Beacon[] {
  const sorted = [...list].sort((a, b) => a.item.year - b.item.year);
  if (sorted.length <= 4) return sorted;
  const at = sorted.filter((b) => b.item.year < item.year).length;
  const start = Math.max(0, Math.min(sorted.length - 4, at - Math.floor(Math.random() * 5)));
  return sorted.slice(start, start + 4);
}

const ASK: Record<Format, string> = {
  slot: 'Where does it go?',
  century: 'Which century was it?',
  year: 'Which year was it?',
};

const ends = (html: string) => `<p class="list-end">Older</p>${html}<p class="list-end">Newer</p>`;

/** A dated card in the list, or the card just placed among them. */
function beaconHtml(b: Beacon, extra = ''): string {
  return `<div class="slot-card${extra}"><span class="slot-art">${artHtml(b.item, { alt: false })}</span><span class="slot-name">${escapeHtml(b.item.title)}</span><span class="slot-date">${escapeHtml(formatYearShort(b.item.year))}</span></div>`;
}

function answersHtml(q: Question): string {
  if (q.format === 'slot') {
    const list = q.among!;
    const gap = (i: number) => {
      const before = list[i - 1]?.item.title;
      const after = list[i]?.item.title;
      const label = before && after ? `Between ${before} and ${after}` : after ? `Before ${after}` : `After ${before}`;
      return `<button type="button" class="slot-gap" data-v="${i}" aria-label="${escapeHtml(label)}"><span>Here</span></button>`;
    };
    return ends(`<div class="slot-list">${gap(0)}${list.map((b, i) => beaconHtml(b) + gap(i + 1)).join('')}</div>`);
  }
  const text = q.format === 'century' ? centuryLabel : formatYear;
  return ends(`<div class="choices">${q.choices!.map((c) => `<button type="button" class="choice" data-v="${c}"><span class="choice-name">${escapeHtml(text(c))}</span></button>`).join('')}</div>`);
}

const centuryOf = (y: number) => (y > 0 ? Math.ceil(y / 100) : -Math.ceil(-y / 100));

export function rightAnswer(q: Question): number {
  if (q.format === 'slot') return q.among!.filter((b) => b.item.year < q.item.year).length;
  return q.format === 'century' ? centuryOf(q.item.year) : q.item.year;
}

/** The year a wrong answer stands for, to say which landmark would have ruled it out. */
function guessYear(q: Question, v: number): number | undefined {
  if (q.format === 'year') return v;
  if (q.format === 'century') return v > 0 ? v * 100 - 50 : v * 100 + 50;
  return undefined;
}

/** Draw one question and call back once with whether it was right. The game sets the buttons after that. */
export function askQuestion(ctx: ModeContext, frame: GameFrame, q: Question, onAnswer: (ok: boolean) => void): void {
  frame.body.innerHTML = `
    <div class="ask-area practice">
      ${qCardHtml(q.item)}
      <div class="thumb-zone">
        <p class="game-q">${q.item.category === 'Person' && q.format !== 'slot' ? (q.format === 'century' ? 'In which century were they born?' : 'In which year were they born?') : ASK[q.format]}</p>
        <div class="practice-answers">${answersHtml(q)}</div>
      </div>
    </div>
    <div class="learn-slot"></div>`;
  ctx.actions.set(null);
  const area = frame.body.querySelector<HTMLElement>('.practice-answers')!;
  let done = false;
  area.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
    if (!b || done) return;
    done = true;
    const v = Number(b.dataset.v);
    const right = rightAnswer(q);
    const ok = v === right;
    area.querySelectorAll<HTMLButtonElement>('button[data-v]').forEach((x) => {
      x.disabled = true;
      const mine = Number(x.dataset.v);
      if (q.format !== 'slot') {
        x.classList.add(mine === right ? 'is-right' : mine === v ? 'is-wrong' : 'is-dim');
        return;
      }
      if (mine === right) x.outerHTML = beaconHtml({ item: q.item }, ` is-placed ${ok ? 'is-right' : 'is-wrong'}`);
      else if (mine === v) x.outerHTML = '<div class="slot-gap is-wrong"><span>Your pick</span></div>';
      else x.remove();
    });
    frame.body.querySelector<HTMLElement>('.q-card')!.dataset.learn = q.item.id;
    showVerdict(frame.body, verdictHtml(ok ? 'right' : 'wrong', `${ok ? 'Right' : 'Not quite'}, ${lowerFirst(formatAnchorDate(q.item))}`, ''));
    showFact(frame.body, q.item, ok ? {} : { guess: guessYear(q, v) });
    frame.body.querySelector('.learn-slot')!.append(learnMore([q.item]));
    onAnswer(ok);
  });
}

export interface PractiseOptions {
  items: HistoricalItem[];
  /** The game the answers count for in the memory of missed cards. */
  gameId: string;
  /** Which kind of question each card starts from. */
  formatFor?: (item: HistoricalItem, i: number) => Format;
  /** After the last question, "New game" goes here. */
  onDone: () => void;
  /** Replaces the usual results screen. */
  onFinish?: (rows: SummaryRow[]) => void;
}

/** Ask about each card once, in mixed formats, then show how it went. */
export function practise(ctx: ModeContext, frame: GameFrame, o: PractiseOptions): void {
  const items = randomShuffle(o.items);
  const shift = Math.floor(Math.random() * FORMATS.length);
  const rows: SummaryRow[] = [];
  preloadArt(items.slice(0, 2));
  const ask = (i: number) => {
    const item = items[i];
    if (items[i + 1]) preloadArt([items[i + 1]]);
    const q = makeQuestion(item, o.formatFor?.(item, i) ?? FORMATS[(i + shift) % FORMATS.length]);
    const head = (done: number) => frame.head.setProgress(`Card ${i + 1} of ${items.length}`, done / items.length, rows.filter((r) => r.ok).length);
    head(i);
    askQuestion(ctx, frame, q, (ok) => {
      answered(o.gameId, item, ok);
      rows.push({ item, ok, note: formatAnchorDate(item) });
      head(i + 1);
      nextButton(ctx, {
        last: i === items.length - 1,
        label: 'Next card',
        onNext: () => ask(i + 1),
        onFinish: () =>
          o.onFinish
            ? o.onFinish(rows)
            : finishGame(ctx, frame, { gameId: o.gameId, counts: false, score: rows.filter((r) => r.ok).length, max: rows.length, caption: 'right this time', rows, onAgain: o.onDone }),
      });
    });
  };
  ask(0);
}
