import type { HistoricalItem } from '../types';
import { el, escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { dateRange, sureCentury } from '../lib/fair';
import { dealFrom } from '../lib/familiarity';
import { keepRound, keptRound } from '../lib/rounds';
import { formatAnchorDate, randomShuffle } from '../lib/time';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { icon } from '../components/icons';
import { answered, centuryLabel, finishGame, gameFrame, learnMore, nextButton, showFact, type SummaryRow } from './kit';
import { nameFact, miniTimeline } from './play';

const ROUNDS = 6;
/** How far the odd one sits from the other three, from the first set to the last. */
const AWAY: [number, number][] = [
  [500, 2000],
  [350, 1200],
  [250, 800],
  [180, 500],
  [120, 350],
  [80, 220],
];

interface Q {
  cards: HistoricalItem[];
  odd: HistoricalItem;
  c: number;
  /** The least gap between the odd one and the others, rounded down. */
  away: number;
}

const step = (c: number, by: number): number => {
  let out = c;
  for (let k = 0; k < Math.abs(by); k++) {
    out += Math.sign(by);
    if (out === 0) out += Math.sign(by);
  }
  return out;
};
const startOf = (c: number) => (c > 0 ? (c - 1) * 100 + 1 : c * 100);
const endOf = (c: number) => (c > 0 ? c * 100 : (c + 1) * 100 - 1);

function buildDeck(pool: HistoricalItem[]): Q[] {
  const sure = pool.filter((i) => sureCentury(i) !== null);
  const byC = new Map<number, HistoricalItem[]>();
  for (const it of sure) {
    const c = sureCentury(it)!;
    byC.set(c, [...(byC.get(c) ?? []), it]);
  }
  const used = new Set<string>();
  const out: Q[] = [];
  const centuries = randomShuffle([...byC.keys()]);
  for (let tries = 0; out.length < ROUNDS && tries < 80; tries++) {
    const c = centuries[tries % centuries.length];
    if (tries < centuries.length && out.some((q) => q.c === c)) continue;
    const three = dealFrom(byC.get(c)!.filter((i) => !used.has(i.id)), 3, 'odd');
    if (three.length < 3) continue;
    const lo = Math.min(...three.map((t) => dateRange(t)[0]));
    const hi = Math.max(...three.map((t) => dateRange(t)[1]));
    const gapTo = (p: HistoricalItem) => Math.max(lo - dateRange(p)[1], dateRange(p)[0] - hi);
    const [min, max] = AWAY[out.length];
    const odds = sure.filter((p) => !used.has(p.id) && sureCentury(p) !== c && gapTo(p) >= min && gapTo(p) <= max * (tries > 40 ? 4 : 1));
    const odd = dealFrom(odds, 1, 'odd')[0];
    if (!odd) continue;
    const gap = gapTo(odd);
    const away = Math.floor(gap / (gap >= 200 ? 100 : 50)) * (gap >= 200 ? 100 : 50);
    out.push({ cards: randomShuffle([...three, odd]), odd, c, away });
    for (const x of [...three, odd]) used.add(x.id);
  }
  return out;
}

/** The century of the three and two others, older on the left. */
function centuryChoices(c: number): number[] {
  const left = Math.floor(Math.random() * 3);
  const cs = [0, 1, 2].map((k) => step(c, k - left));
  return cs[2] > 21 ? [step(c, -2), step(c, -1), c] : cs;
}

const clip = (t: string) => {
  const s = t.replace(/\s*\([^)]*\)/g, '');
  return s.length > 20 ? `${s.slice(0, 19).trimEnd()}…` : s;
};

export function mountOddOne(ctx: ModeContext): ModeHandle {
  const cat = lastCategory('odd');
  const pool = poolFor(cat);
  const frame = gameFrame(ctx, 'Odd one out');
  let deck: Q[] = [];
  let i = 0;
  let points = 0;
  let rows: SummaryRow[] = [];

  const setHead = (done: number) => {
    frame.head.setProgress(`Set ${i + 1} of ${deck.length}`, done / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points} ${points === 1 ? 'point' : 'points'}`;
  };
  const keep = (at: number) => keepRound('odd', cat, { deck, i: at, points, rows });

  const newGame = () => {
    deck = buildDeck(pool);
    preloadArt(deck[0]?.cards ?? []);
    i = 0;
    points = 0;
    rows = [];
    ask();
  };

  const ask = () => {
    const q = deck[i];
    keep(i);
    setHead(i);
    frame.body.innerHTML = `
      <div class="ask-area">
      <p class="game-q">Three are from the same century. Tap the one that isn’t.${q.away >= 50 ? `<span class="q-stake">It is at least ${q.away.toLocaleString()} years away from the others.</span>` : ''}</p>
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
      if (!b || b.dataset.learn) return;
      e.stopPropagation();
      if (!b.dataset.done) answer(b.dataset.id!);
    });
    ctx.actions.set(null);
    // Fetch the next set's pictures while this one is played.
    if (deck[i + 1]) preloadArt(deck[i + 1].cards);
  };

  const card = (it: HistoricalItem) => frame.body.querySelector<HTMLButtonElement>(`.odd-card[data-id="${it.id}"]`)!;
  const showDate = (it: HistoricalItem) => {
    const b = card(it);
    b.dataset.learn = it.id;
    const d = b.querySelector<HTMLElement>('.odd-date')!;
    d.hidden = false;
    d.textContent = formatAnchorDate(it);
    b.setAttribute('aria-label', `${it.title}, ${formatAnchorDate(it)}. Read about it.`);
  };

  /** First half: the odd one is marked and dated. The other three keep their dates for the bonus. */
  const answer = (picked: string) => {
    const q = deck[i];
    const ok = picked === q.odd.id;
    if (ok) points++;
    for (const it of q.cards) {
      const b = card(it);
      b.dataset.done = '1';
      const badge = b.querySelector<HTMLElement>('.odd-badge')!;
      if (it === q.odd || it.id === picked) {
        b.classList.add(it === q.odd ? 'is-odd' : 'is-wrong');
        badge.innerHTML = icon(it === q.odd ? 'check' : 'cross', 16);
        badge.hidden = false;
      }
    }
    showDate(q.odd);
    setHead(i + 0.5);
    showVerdict(frame.body, verdictHtml(ok ? 'right' : 'wrong', ok ? 'Right' : `Not quite, it was ${q.odd.title}`, 'Now a bonus point: which century are the other three from?'));
    const choices = el('div', { class: 'bonus-row fade-in', role: 'group', 'aria-label': 'Which century are the other three from?' });
    for (const c of centuryChoices(q.c)) {
      const b = el('button', { type: 'button', class: 'bonus-btn', 'data-c': c, text: centuryLabel(c) });
      b.addEventListener('click', () => bonus(ok, c, choices));
      choices.append(b);
    }
    // Under the verdict, where the eye already is. The cards take a little less room to fit it.
    frame.body.querySelector('.verdict-in-place')!.after(choices);
  };

  const bonus = (ok: boolean, c: number, choices: HTMLElement) => {
    const q = deck[i];
    const got = c === q.c;
    if (got) points++;
    rows.push({ item: q.odd, ok, note: `${formatAnchorDate(q.odd)}, the others in the ${centuryLabel(q.c)}` });
    const three = q.cards.filter((x) => x !== q.odd);
    // The bonus is about the three together, so no single card of theirs is counted.
    answered('odd', q.odd, ok);
    for (const it of three) {
      showDate(it);
      card(it).classList.add('is-same');
    }
    choices.querySelectorAll<HTMLButtonElement>('.bonus-btn').forEach((b) => {
      b.disabled = true;
      const v = Number(b.dataset.c);
      b.classList.add(v === q.c ? 'is-right' : v === c ? 'is-wrong' : 'is-dim');
    });
    const slot = frame.body.querySelector('.verdict-in-place')!;
    slot.innerHTML = verdictHtml(ok && got ? 'right' : ok || got ? 'near' : 'wrong', ok && got ? 'Both right' : ok ? 'You found the odd one' : got ? 'You got the century' : 'Not quite', `The other three are from the ${centuryLabel(q.c)}.`);
    const line = miniTimeline(
      q.cards.map((x) => ({ item: x, tone: x === q.odd ? ('miss' as const) : ('good' as const), label: clip(x.title) })),
      { a: startOf(q.c), b: endOf(q.c), label: centuryLabel(q.c) }
    );
    const learn = frame.body.querySelector('.learn-slot')!;
    showFact(frame.body, q.odd);
    nameFact(frame.body, q.odd);
    // Under the bonus answers, which stay next to the verdict they belong to.
    const fact = frame.body.querySelector('.fact-card');
    if (fact) choices.after(fact);
    learn.append(line);
    learn.append(learnMore([q.odd, ...three]));
    setHead(i + 1);
    keep(i + 1);
    nextButton(ctx, {
      last: i === deck.length - 1,
      label: 'Next set',
      onNext: () => {
        i++;
        ask();
      },
      onFinish: finish,
    });
  };

  const finish = () => finishGame(ctx, frame, { gameId: 'odd', cat, score: points, max: deck.length * 2, caption: 'points: one for each odd one, one for each century', rows, onAgain: newGame });

  const kept = keptRound<{ deck: Q[]; i: number; points: number; rows: SummaryRow[] }>('odd', cat);
  if (kept?.deck.length) {
    ({ deck, i, points, rows } = kept);
    if (i < deck.length) ask();
    else finish();
  } else newGame();
  return {};
}
