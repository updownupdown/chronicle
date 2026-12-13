import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml, preloadArt } from '../lib/art';
import { formatYear, formatYearShort, randomShuffle } from '../lib/time';
import { icon } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml } from './common';
import { finishGame, gameFrame, learnMore, PEOPLE_WITH_SPAN, pick, type SummaryRow } from './kit';

const ROUNDS = 5;
const PEOPLE = PEOPLE_WITH_SPAN.filter((p) => p.spanEnd !== undefined);
const aliveIn = (p: HistoricalItem, y: number) => p.spanStart! <= y && y <= p.spanEnd!;

interface Q {
  year: number;
  people: HistoricalItem[];
}

function makeQuestion(): Q | null {
  const p = pick(PEOPLE);
  const life = p.spanEnd! - p.spanStart!;
  let year = Math.round(p.spanStart! + 12 + Math.random() * Math.max(1, life - 12));
  // Year 0 does not exist historically; bump to AD 1 so the displayed year and alive check always agree.
  if (year === 0) year = 1;
  const alive = randomShuffle(PEOPLE.filter((x) => aliveIn(x, year)));
  if (alive.length < 2) return null;
  const nAlive = Math.min(alive.length, 2 + Math.floor(Math.random() * 3));
  // The others lived near that time, so the guess is a real one.
  const dead = randomShuffle(PEOPLE.filter((x) => !aliveIn(x, year) && Math.min(Math.abs(x.spanStart! - year), Math.abs(x.spanEnd! - year)) < 350));
  const far = randomShuffle(PEOPLE.filter((x) => !aliveIn(x, year) && !dead.includes(x)));
  const others = [...dead, ...far].slice(0, 6 - nAlive);
  if (others.length < 6 - nAlive) return null;
  return { year, people: randomShuffle([...alive.slice(0, nAlive), ...others]) };
}

export function mountAlive(ctx: ModeContext): ModeHandle {
  const frame = gameFrame(ctx, 'Who was alive');
  let deck: Q[] = [];
  let i = 0;
  let points = 0;
  let rows: SummaryRow[] = [];
  let chosen = new Set<string>();

  const newGame = () => {
    deck = [];
    const years = new Set<number>();
    let guard = 0;
    while (deck.length < ROUNDS && guard++ < 400) {
      const q = makeQuestion();
      if (q && ![...years].some((y) => Math.abs(y - q.year) < 60)) {
        deck.push(q);
        years.add(q.year);
      }
    }
    i = 0;
    points = 0;
    rows = [];
    ask();
  };

  const ask = () => {
    const q = deck[i];
    chosen = new Set();
    if (deck[i + 1]) preloadArt(deck[i + 1].people);
    frame.head.setProgress(`Year ${i + 1} of ${deck.length}`, i / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points} points`;
    frame.body.innerHTML = `
      <div class="ask-area">
      <div class="alive-year fade-in"><span class="alive-label">The year is</span><span class="alive-num">${escapeHtml(formatYear(q.year))}</span></div>
      <div class="thumb-zone">
      <p class="game-q">Tap everyone who was alive</p>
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
      if (chosen.has(id)) chosen.delete(id);
      else chosen.add(id);
      b.setAttribute('aria-pressed', String(chosen.has(id)));
      ctx.actions.setEnabled(0, chosen.size > 0);
    });
    ctx.actions.set([{ label: 'Check my picks', icon: 'check', primary: true, disabled: true, onClick: check }]);
  };

  const check = () => {
    const q = deck[i];
    let right = 0;
    for (const p of q.people) {
      const truth = aliveIn(p, q.year);
      const picked = chosen.has(p.id);
      const ok = picked === truth;
      if (ok) right++;
      const b = frame.body.querySelector(`.alive-person[data-id="${p.id}"]`) as HTMLButtonElement;
      b.disabled = true;
      b.classList.add(ok ? 'is-right' : 'is-wrong', truth ? 'was-alive' : 'not-alive');
      // The badge says the truth: a tick for everyone alive, a cross on a wrong pick.
      const badge = b.querySelector('.alive-check');
      if (badge) badge.innerHTML = truth ? icon('check', 16) : picked ? icon('cross', 14) : '';
      // Include everyone who was alive AND anyone wrongly tapped, so summary dots match mistakes.
      if (truth || picked) {
        rows.push({
          item: p,
          ok,
          note: truth
            ? `Alive in ${formatYear(q.year)} (${formatYear(p.spanStart!)} – ${formatYear(p.spanEnd!)})`
            : `Not alive in ${formatYear(q.year)} (${formatYear(p.spanStart!)} – ${formatYear(p.spanEnd!)})`,
        });
      }
    }
    points += right;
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
    lives.innerHTML = `<div class="lives fade-in" aria-hidden="true">
      ${sorted
        .map(
          (p) => `<div class="life-row"><span class="life-bar ${aliveIn(p, q.year) ? 'is-alive' : ''}" style="left:${pct(p.spanStart!)}%;width:${(((p.spanEnd! - p.spanStart!) / span) * 100).toFixed(2)}%"></span>
          <span class="life-label">${escapeHtml(p.title)} · ${escapeHtml(formatYear(p.spanStart!))} – ${escapeHtml(formatYear(p.spanEnd!))}</span></div>`
        )
        .join('')}
      <span class="life-line" style="left:${pct(q.year)}%"><span>${escapeHtml(formatYearShort(q.year))}</span></span>
    </div>`;
    const alive = q.people.filter((p) => aliveIn(p, q.year)).length;
    showVerdict(
      frame.body,
      verdictHtml(right === q.people.length ? 'right' : right >= 4 ? 'near' : 'wrong', `${right} of ${q.people.length} right`, `${alive} ${alive === 1 ? 'was' : 'were'} alive. Tap a face to read more.`)
    );
    frame.body.querySelectorAll<HTMLButtonElement>('.alive-person').forEach((b) => {
      b.disabled = false;
      b.dataset.learn = b.dataset.id;
    });
    frame.body.querySelector('.learn-slot')!.append(lives, learnMore(sorted));
    frame.head.setProgress(`Year ${i + 1} of ${deck.length}`, (i + 1) / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points} points`;
    const last = i === deck.length - 1;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : 'Next year',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) finishGame(ctx, frame, { gameId: 'alive', score: points, max: deck.length * 6, caption: 'people placed right', rows, onAgain: newGame });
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
