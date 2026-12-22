import type { HistoricalItem } from '../types';
import { ITEM_BY_ID } from '../data/catalog';
import { el } from '../lib/dom';
import { dueCards, forgetCards, readMemory, type Missed } from '../lib/memory';
import type { ModeContext, ModeHandle } from '../components/shell';
import { finishGame, gameFrame, type GameFrame } from './kit';
import { practise, type Format } from './practice';

const BATCH = 6;

/** The kind of question each game already asks, so a missed card comes back asked another way. */
const SAME_AS: Record<string, Format> = {
  six: 'slot',
  drop: 'slot',
  beforeafter: 'slot',
  journeys: 'slot',
  sort: 'century',
  era: 'century',
  odd: 'century',
  pin: 'year',
  apart: 'year',
};

/** A new kind of question each time the card returns. */
function formatFor(m: Missed): Format {
  const kinds = (['slot', 'century', 'year'] as Format[]).filter((f) => f !== SAME_AS[m.game]);
  return kinds[m.step % kinds.length];
}

/** Missed cards whose day has come, a few at a time. A card leaves after four right answers, days apart. */
export function mountSecondLook(ctx: ModeContext): ModeHandle {
  const frame: GameFrame = gameFrame(ctx, 'Second look');
  let playing = false;

  const start = () => {
    const due = dueCards();
    // Cards taken out of the app since they were missed.
    forgetCards(due.filter((d) => !ITEM_BY_ID[d.id]).map((d) => d.id));
    const batch = due.filter((d) => ITEM_BY_ID[d.id]).slice(0, BATCH);
    if (!batch.length) {
      empty();
      return;
    }
    playing = true;
    const formats = new Map(batch.map((d) => [d.id, formatFor(d.missed)]));
    practise(ctx, frame, {
      gameId: 'second',
      items: batch.map((d) => ITEM_BY_ID[d.id] as HistoricalItem),
      formatFor: (item) => formats.get(item.id)!,
      onDone: start,
      onFinish: (rows) => {
        playing = false;
        const more = dueCards().length;
        const right = rows.filter((r) => r.ok).length;
        finishGame(ctx, frame, {
          gameId: 'second',
          counts: false,
          score: right,
          max: rows.length,
          caption: right ? 'right. Those come back later, further apart each time.' : 'right. They come back tomorrow.',
          rows,
          againLabel: more ? 'Next cards' : 'Back to games',
          onAgain: more ? start : ctx.home,
        });
      },
    });
  };

  const empty = () => {
    playing = false;
    frame.head.hide();
    const waiting = Object.keys(readMemory().missed).length;
    frame.body.innerHTML = '';
    frame.body.append(
      el(
        'div',
        { class: 'start fade-in' },
        el('h2', { class: 'question', text: 'Nothing to look at again today' }),
        el('p', { class: 'muted', text: waiting ? `${waiting === 1 ? 'One card you missed is' : `${waiting} cards you missed are`} on the way back, a day or more after you last saw ${waiting === 1 ? 'it' : 'them'}.` : 'Cards you miss in any game come back here a day later.' })
      )
    );
    ctx.actions.set([{ label: 'Back to games', primary: true, onClick: ctx.home }]);
  };

  start();
  // Coming back after a finished look starts the next one, if more cards are due.
  return { onShow: () => !playing && start() };
}
