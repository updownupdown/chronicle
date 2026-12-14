import type { HistoricalItem } from '../types';
import { escapeHtml } from '../lib/dom';
import { artHtml } from '../lib/art';
import { formatItemDate, randomShuffle } from '../lib/time';
import { CATEGORY_LABEL } from '../components/icons';
import type { ModeContext, ModeHandle } from '../components/shell';
import { showVerdict, verdictHtml, lastCategory, poolFor } from './common';
import { choiceButton, finishGame, gameFrame, learnMore, markChoices, type SummaryRow } from './kit';

/** The cards this game deals from, set each time it opens from the category the player picked. */
let PLAYABLE: HistoricalItem[] = [];

const ROUNDS = 6;
const MAX_HINTS = 4;

const REGION_TEXT: Record<string, string> = {
  Americas: 'the Americas',
  Europe: 'Europe',
  MENA: 'the Middle East or North Africa',
  Africa: 'Africa',
  'South Asia': 'South Asia',
  'East Asia': 'East or Southeast Asia',
  Global: 'many places at once',
};

const STOP_WORDS = new Set([
  'the', 'and', 'with', 'from', 'first', 'of', 'in', 'on', 'at', 'to', 'by', 'an', 'as', 'or', 'for',
  'de', 'la', 'le', 'el', 'al', 'da', 'di', 'du', 'van', 'von', 'st', 'ii', 'iii', 'iv', 'vi', 'vii', 'viii',
  'new', 'old', 'war', 'age', 'era', 'day', 'man', 'men', 'one', 'two',
]);

/** The clue with the card's own name hidden (including short key words like Qin, Han, Ur, Tea, Air). */
function maskedClue(item: HistoricalItem): string {
  let text = item.clue;
  const words = item.title
    .replace(/\(.*?\)/g, '')
    .split(/[\s\-–,.'’]+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w.toLowerCase()));
  for (const w of words) text = text.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\w*`, 'gi'), '▁▁▁');
  return text;
}

interface Q {
  item: HistoricalItem;
  options: HistoricalItem[];
}

function buildDeck(): Q[] {
  const items = randomShuffle(PLAYABLE.filter((p) => p.clue && p.clue.length > 30)).slice(0, ROUNDS);
  return items.map((item) => {
    const same = PLAYABLE.filter((p) => p.id !== item.id && p.category === item.category);
    // The first clue names the kind and the region, so wrong answers share both where they can;
    // otherwise that clue alone gives the answer away.
    const local = same.filter((p) => p.region === item.region);
    const near = randomShuffle(same.filter((p) => Math.abs(p.year - item.year) < 400));
    const others = [...randomShuffle(local), ...near, ...randomShuffle(same)].filter((p, i, a) => a.indexOf(p) === i).slice(0, 3);
    return { item, options: randomShuffle([item, ...others]) };
  });
}

export function mountClueLadder(ctx: ModeContext): ModeHandle {
  PLAYABLE = poolFor(lastCategory('clue'));
  const frame = gameFrame(ctx, 'Clue ladder');
  let deck: Q[] = [];
  let i = 0;
  let hints = 1;
  let points = 0;
  let rows: SummaryRow[] = [];

  const newGame = () => {
    deck = buildDeck();
    i = 0;
    points = 0;
    rows = [];
    ask();
  };

  const hintHtml = (q: Q, n: number): string => {
    const it = q.item;
    const list: string[] = [
      `<span class="clue-text">${escapeHtml(CATEGORY_LABEL[it.category])} from ${escapeHtml(REGION_TEXT[it.region] ?? it.region)}</span>`,
      `<span class="clue-text">${escapeHtml(formatItemDate(it))}</span>`,
      `<span class="clue-text">${escapeHtml(maskedClue(it))}</span>`,
    ];
    // Each rung shows what a right guess is worth once it's open; the rungs still to come wait below.
    const worth = (k: number) => `<span class="clue-pts">${MAX_HINTS - k} ${MAX_HINTS - k === 1 ? 'pt' : 'pts'}</span>`;
    let html = list
      .slice(0, Math.min(n, 3))
      .map((h, k) => `<li class="clue-step fade-in"><span class="clue-n">${k + 1}</span>${h}${worth(k)}</li>`)
      .join('');
    if (n >= 4) html += `<li class="clue-step clue-photo fade-in"><span class="clue-n">4</span><span class="clue-art">${artHtml(it, { alt: false })}</span>${worth(3)}</li>`;
    for (let k = n; k < MAX_HINTS; k++) html += `<li class="clue-step is-locked" aria-hidden="true"><span class="clue-n">${k + 1}</span><span>${k === 3 ? 'A picture' : 'Another clue'}</span>${worth(k)}</li>`;
    return html;
  };

  const ask = () => {
    const q = deck[i];
    hints = 1;
    frame.body.innerHTML = `
      <div class="ask-area">
        <ol class="clue-list"></ol>
        <div class="thumb-zone">
          <p class="game-q">What is it?</p>
          <div class="choices clue-guesses"></div>
        </div>
      </div>
      <div class="learn-slot"></div>`;
    const wrap = frame.body.querySelector('.choices') as HTMLElement;
    for (const o of q.options) wrap.append(choiceButton(`<span class="choice-name">${escapeHtml(o.title)}</span>`, o.id));
    wrap.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('.choice') as HTMLButtonElement | null;
      if (b && !b.disabled) answer(b.dataset.value!);
    });
    showHints();
  };

  const showHints = () => {
    const q = deck[i];
    frame.body.querySelector('.clue-list')!.innerHTML = hintHtml(q, hints);
    frame.head.setProgress(`Card ${i + 1} of ${deck.length}`, i / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points} points`;
    const worth = MAX_HINTS + 1 - hints;
    ctx.actions.set(
      hints < MAX_HINTS
        ? [{ label: `Another clue, for ${worth - 1} ${worth - 1 === 1 ? 'point' : 'points'}`, icon: 'plus', onClick: () => { hints++; showHints(); } }]
        : null
    );
  };

  const answer = (picked: string) => {
    const q = deck[i];
    const ok = picked === q.item.id;
    const got = ok ? MAX_HINTS + 1 - hints : 0;
    points += got;
    rows.push({ item: q.item, ok, note: ok ? `${got} ${got === 1 ? 'point' : 'points'}, after ${hints} ${hints === 1 ? 'clue' : 'clues'}` : 'Missed' });
    markChoices(frame.body.querySelector('.choices') as HTMLElement, q.item.id, picked);
    const list = frame.body.querySelector('.clue-list') as HTMLElement;
    list.dataset.learn = q.item.id;
    showVerdict(frame.body, verdictHtml(ok ? 'right' : 'wrong', ok ? `Right, ${got} ${got === 1 ? 'point' : 'points'}` : 'Not quite', formatItemDate(q.item)));
    frame.body.querySelector('.learn-slot')!.append(learnMore([q.item]));
    frame.head.setProgress(`Card ${i + 1} of ${deck.length}`, (i + 1) / deck.length, points);
    frame.head.node.querySelector('.progress-right')!.textContent = `${points} points`;
    const last = i === deck.length - 1;
    ctx.actions.set([
      {
        label: last ? 'See how you did' : 'Next card',
        icon: 'arrowRight',
        dark: true,
        onClick: () => {
          if (last) finishGame(ctx, frame, { gameId: 'clue', score: points, max: deck.length * MAX_HINTS, caption: 'points', rows, onAgain: newGame });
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
