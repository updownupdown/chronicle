import { NOW_YEAR } from './time';

/**
 * How many years off still counts as close. It grows a little with every year further
 * back, so there is no date where the scoring suddenly changes.
 */
export function slack(year: number): number {
  return 8 + Math.max(0, NOW_YEAR - year) * 0.07;
}

/** "4", "4½", "½": scores that can hold half points. */
export function halves(n: number): string {
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  if (!half) return whole.toLocaleString('en-US');
  return whole ? `${whole.toLocaleString('en-US')}½` : '½';
}

/** How many pairs are in the right order, oldest first. Six cards make 15 pairs. */
export function pairsInOrder(years: readonly number[]): number {
  let n = 0;
  for (let i = 0; i < years.length; i++) for (let j = i + 1; j < years.length; j++) if (years[i] <= years[j]) n++;
  return n;
}

/**
 * The most cards that are already in order as they lie; the rest are the ones out of place.
 * Between two equal answers it keeps the cards that also sit in exactly the right place.
 */
export function inOrder(years: readonly number[]): boolean[] {
  const sorted = [...years].sort((a, b) => a - b);
  const worth = years.map((y, i) => 1 + (y === sorted[i] ? 0.01 : 0));
  const best = [...worth];
  const from = years.map(() => -1);
  let end = 0;
  for (let i = 0; i < years.length; i++) {
    for (let j = 0; j < i; j++) {
      if (years[j] <= years[i] && best[j] + worth[i] > best[i]) {
        best[i] = best[j] + worth[i];
        from[i] = j;
      }
    }
    if (best[i] > best[end]) end = i;
  }
  const keep = years.map(() => false);
  for (let k = years.length ? end : -1; k >= 0; k = from[k]) keep[k] = true;
  return keep;
}
