import type { HistoricalItem } from '../types';
import { CATALOG } from '../data/catalog';
import { escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { aliveIn, isExact } from '../lib/fair';
import { dealFrom, fame } from '../lib/familiarity';
import { keepRound, keptRound } from '../lib/rounds';
import { formatDuration, formatYear, formatYearShort, randomShuffle, yearsBetween } from '../lib/time';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml } from './common';
import { answeredAll, finishGame, gameFrame, learnMore, nextButton, PEOPLE_WITH_SPAN, showFact, type SummaryRow } from './kit';
import { nameFact, timeEnd } from './play';

const ROUNDS = 5;
const PEOPLE = PEOPLE_WITH_SPAN.filter((p) => p.spanEnd !== undefined && aliveIn(p, p.spanStart! + 1) !== null);
/** Well-known things with a sure date, to say what the world looked like in a year. */
const SCENES = CATALOG.filter((i) => (i.category === 'Event' || i.category === 'Invention' || i.category === 'Place') && fame(i) <= 2 && isExact(i));

interface Q {
  year: number;
  people: HistoricalItem[];
  /** Up to two things that happened around then. */
  scenes: HistoricalItem[];
}

const nameWords = (p: HistoricalItem) => p.title.split(/\s+/).filter((w) => w.length > 3);

/** What was going on then, leaving out anything that names one of the six people. */
function scenesFor(year: number, people: HistoricalItem[]): HistoricalItem[] {
  const words = people.flatMap(nameWords);
  return SCENES.filter((s) => yearsBetween(s.year, year) <= (year < 1000 ? 120 : 40) && !words.some((w) => `${s.title} ${s.who ?? ''}`.includes(w)))
    .sort((a, b) => yearsBetween(a.year, year) - yearsBetween(b.year, year))
    .slice(0, 2)
    .sort((a, b) => a.year - b.year);
}

function makeQuestion(): Q | null {
  const p = dealFrom(PEOPLE, 1, 'alive')[0];
  const life = p.spanEnd! - p.spanStart!;
  let year = Math.round(p.spanStart! + 12 + Math.random() * Math.max(1, life - 12));
  // Year 0 does not exist historically; bump to AD 1 so the displayed year and alive check always agree.
  if (year === 0) year = 1;
  const living = PEOPLE.filter((x) => aliveIn(x, year) === true);
  if (living.length < 2) return null;
  const nAlive = Math.min(living.length, 2 + Math.floor(Math.random() * 3));
  const alive = dealFrom(living, nAlive, 'alive');
  // The others lived near that time, so the guess is a real one.
  const away = (x: HistoricalItem) => Math.min(Math.abs(x.spanStart! - year), Math.abs(x.spanEnd! - year));
  const gone = PEOPLE.filter((x) => aliveIn(x, year) === false);
  const near = gone.filter((x) => away(x) < 350);
  const others = dealFrom(near.length >= 6 ? near : [...gone].sort((a, b) => away(a) - away(b)).slice(0, 12), 6 - alive.length, 'alive');
  if (alive.length + others.length < 6) return null;
  const people = randomShuffle([...alive, ...others]);
  return { year, people, scenes: scenesFor(year, people) };
}

/** "Aged 34", "Died 40 years before" or "Born 12 years later". With `full`, the year is named too. */
function lifeNote(p: HistoricalItem, year: number, full = false): string {
  const rough = isExact(p) ? '' : 'about ';
  const y = formatYear(year);
  if (year < p.spanStart!) return `Born ${rough}${formatDuration(yearsBetween(year, p.spanStart!))} ${full ? `after ${y}` : 'later'}`;
  if (year > p.spanEnd!) return `Died ${rough}${formatDuration(yearsBetween(year, p.spanEnd!))} before${full ? ` ${y}` : ''}`;
  if (year === p.spanStart) return full ? `Born in ${y}` : 'Born that year';
  return `Aged ${rough}${yearsBetween(year, p.spanStart!)}${full ? ` in ${y}` : ''}`;
}

export function mountAlive(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Who was alive');
  let deck: Q[] = [];
  let i = 0;
  let points = 0;
  let rows: SummaryRow[] = [];
  /** Ids in the order they were tapped. */
  let chosen: string[] = [];

  const livingIn = (q: Q) => q.people.filter((p) => aliveIn(p, q.year) === true);
  const setHead = (done: number) => {
    frame.head.setProgress(`Year ${i + 1} of ${deck.length}`, done / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points} found`;
  };
  const keep = (at: number) => keepRound('alive', 'all', { deck, i: at, points, rows });

  const newGame = () => {
    deck = [];
    const years: number[] = [];
    const seen = new Set<string>();
    let guard = 0;
    while (deck.length < ROUNDS && guard++ < 400) {
      const q = makeQuestion();
      if (!q || years.some((y) => Math.abs(y - q.year) < 60)) continue;
      if (guard < 200 && q.people.some((p) => seen.has(p.id))) continue;
      deck.push(q);
      years.push(q.year);
      for (const p of q.people) seen.add(p.id);
    }
    i = 0;
    points = 0;
    rows = [];
    ask();
  };

  const ask = () => {
    const q = deck[i];
    const n = livingIn(q).length;
    chosen = [];
    keep(i);
    if (deck[i + 1]) preloadArt(deck[i + 1].people);
    setHead(i);
    frame.body.innerHTML = `
      <div class="ask-area">
      <div class="alive-year fade-in"><span class="alive-label">The year is</span><span class="alive-num">${escapeHtml(formatYear(q.year))}</span>
      ${q.scenes.length ? `<p class="alive-scene"><span>Around then:</span> ${q.scenes.map((s) => `${escapeHtml(s.title)} (${escapeHtml(formatYear(s.year))})`).join(', ')}</p>` : ''}</div>
      <div class="thumb-zone">
      <p class="game-q">${n === 6 ? 'All six' : ['', 'One', 'Two', 'Three', 'Four', 'Five'][n]} of these six ${n === 1 ? 'was' : 'were'} alive. Which ones?</p>
      <div class="alive-grid">
        ${q.people
          .map(
            (p) => `<button type="button" class="alive-person" data-id="${p.id}" aria-pressed="false">
              <span class="alive-art">${artHtml(p, { alt: false, eager: true })}</span>
              <span class="alive-name">${escapeHtml(p.title)}</span>
              <span class="alive-check">${icon('check', 16)}</span></button>`
          )
          .join('')}
      </div>
      </div>
      </div>
      <div class="learn-slot"></div>`;
    frame.body.querySelector('.alive-grid')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.alive-person') as HTMLButtonElement | null;
      if (!b || b.disabled || b.dataset.learn) return;
      const id = b.dataset.id!;
      if (chosen.includes(id)) chosen = chosen.filter((c) => c !== id);
      else {
        chosen.push(id);
        // One more than there is room for: the earliest pick makes way.
        if (chosen.length > n) chosen.shift();
      }
      frame.body.querySelectorAll<HTMLElement>('.alive-person').forEach((x) => x.setAttribute('aria-pressed', String(chosen.includes(x.dataset.id!))));
      ctx.actions.setLabel(0, label());
      ctx.actions.setEnabled(0, chosen.length === n);
    });
    const label = () => (chosen.length < n ? `Pick ${n - chosen.length}${chosen.length ? ' more' : ''}` : 'Check my picks');
    ctx.actions.set([{ label: label(), icon: 'check', primary: true, disabled: true, onClick: check }]);
  };

  const check = () => {
    const q = deck[i];
    const living = livingIn(q);
    const found = living.filter((p) => chosen.includes(p.id)).length;
    const cards: { item: HistoricalItem; ok: boolean }[] = [];
    for (const p of q.people) {
      const truth = living.includes(p);
      const picked = chosen.includes(p.id);
      const ok = picked === truth;
      const b = frame.body.querySelector(`.alive-person[data-id="${p.id}"]`) as HTMLButtonElement;
      b.classList.add(ok ? 'is-right' : 'is-wrong', truth ? 'was-alive' : 'not-alive');
      // The badge says the truth: a tick for everyone alive, a cross on a wrong pick.
      b.querySelector('.alive-check')!.innerHTML = truth ? icon('check', 16) : picked ? icon('cross', 14) : '';
      const note = lifeNote(p, q.year);
      b.querySelector('.alive-name')!.insertAdjacentHTML('afterend', `<span class="alive-note fade-in">${escapeHtml(note)}</span>`);
      b.dataset.learn = p.id;
      b.setAttribute('aria-label', `${p.title}. ${note}. Read more.`);
      // Everyone who was alive and anyone wrongly tapped, so the marks at the end match the mistakes.
      if (truth || picked) {
        cards.push({ item: p, ok });
        rows.push({ item: p, ok, note: lifeNote(p, q.year, true) });
      }
    }
    points += found;
    answeredAll('alive', cards);
    // Each life as a bar, with a line at the year asked.
    const lo = Math.min(q.year, ...q.people.map((p) => p.spanStart!));
    const hi = Math.max(q.year, ...q.people.map((p) => p.spanEnd!));
    const pad = (hi - lo) * 0.05 || 10;
    const a = lo - pad;
    const span = hi + pad - a;
    const pct = (y: number) => (((y - a) / span) * 100).toFixed(2);
    const sorted = [...q.people].sort((x, y) => x.spanStart! - y.spanStart!);
    // The lives chart goes under the game, so the faces and the question stay where they were.
    const lives = document.createElement('div');
    lives.className = 'alive-lives';
    lives.innerHTML = `${timeEnd('older')}<div class="lives fade-in" aria-hidden="true">
      ${sorted
        .map(
          (p) => `<div class="life-row"><span class="life-bar ${living.includes(p) ? 'is-alive' : ''}" style="left:${pct(p.spanStart!)}%;width:${(((p.spanEnd! - p.spanStart!) / span) * 100).toFixed(2)}%"></span>
          <span class="life-label">${escapeHtml(p.title)} · ${escapeHtml(formatYear(p.spanStart!))} – ${escapeHtml(formatYear(p.spanEnd!))}</span></div>`
        )
        .join('')}
      <span class="life-line" style="left:${pct(q.year)}%"><span>${escapeHtml(formatYearShort(q.year))}</span></span>
    </div>${timeEnd('newer')}`;
    showVerdict(
      frame.body,
      verdictHtml(found === living.length ? 'right' : found ? 'near' : 'wrong', found === living.length ? `You found all ${living.length}` : `${found} of ${living.length} found`, 'Tap a face to read more.')
    );
    // One fact: about someone you missed, or else the least known of those you found.
    const told = living.find((p) => !chosen.includes(p.id)) ?? [...living].sort((x, y) => fame(y) - fame(x))[0];
    showFact(frame.body, told);
    nameFact(frame.body, told);
    frame.body.querySelector('.learn-slot')!.append(lives, learnMore(living));
    setHead(i + 1);
    keep(i + 1);
    nextButton(ctx, {
      last: i === deck.length - 1,
      label: 'Next year',
      onNext: () => {
        i++;
        ask();
      },
      onFinish: finish,
    });
  };

  const finish = () => {
    const max = deck.reduce((n, q) => n + livingIn(q).length, 0);
    finishGame(ctx, frame, { gameId: 'alive', score: points, scoreText: `${points} of ${max}`, caption: 'people found', rows, onAgain: newGame });
  };

  const kept = keptRound<{ deck: Q[]; i: number; points: number; rows: SummaryRow[] }>('alive', 'all');
  if (kept?.deck.length) {
    ({ deck, i, points, rows } = kept);
    if (i < deck.length) ask();
    else finish();
  } else newGame();
  return {};
}
