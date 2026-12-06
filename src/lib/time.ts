import type { HistoricalItem } from '../types';

export function formatYear(year: number): string {
  if (year < 0) return `${Math.abs(Math.round(year)).toLocaleString()} BCE`;
  return `${Math.round(year)} CE`;
}

export function formatYearShort(year: number): string {
  if (year < 0) return `${Math.abs(Math.round(year))} BCE`;
  return `${Math.round(year)}`;
}

export function formatItemDate(item: HistoricalItem): string {
  if (item.yearLabel) return item.yearLabel;
  return formatYear(item.year);
}

export function formatSpanLabel(item: HistoricalItem): string {
  if (typeof item.spanStart === 'number' && typeof item.spanEnd === 'number') {
    const endLabel = item.spanEnd >= 2025 ? 'Present' : formatYear(item.spanEnd);
    return `${formatYear(item.spanStart)} – ${endLabel}`;
  }
  return formatItemDate(item);
}

/**
 * Piecewise non-linear slider scale (0..1000) -> Year (-9500..2025)
 * Gives generous resolution to modern centuries while still reaching deep antiquity.
 */
interface ScaleStop {
  pos: number; // 0..1000
  year: number;
}

export const SLIDER_STOPS: ScaleStop[] = [
  { pos: 0, year: -9500 },
  { pos: 90, year: -3500 },
  { pos: 260, year: -500 },
  { pos: 450, year: 1000 },
  { pos: 680, year: 1750 },
  { pos: 1000, year: 2025 },
];

export const SLIDER_TICKS: Array<{ year: number; label: string }> = [
  { year: -9500, label: '9500 BCE' },
  { year: -1000, label: '1000 BCE' },
  { year: 1000, label: '1000 CE' },
  { year: 1750, label: '1750' },
  { year: 1920, label: '1920' },
  { year: 2025, label: '2025' },
];

export function sliderToYear(pos: number): number {
  const clamped = Math.max(0, Math.min(1000, pos));
  for (let i = 0; i < SLIDER_STOPS.length - 1; i++) {
    const a = SLIDER_STOPS[i];
    const b = SLIDER_STOPS[i + 1];
    if (clamped >= a.pos && clamped <= b.pos) {
      const t = (clamped - a.pos) / (b.pos - a.pos);
      const raw = a.year + t * (b.year - a.year);
      // Snap cleanly depending on era
      if (raw < -2000) return Math.round(raw / 50) * 50;
      if (raw < 0) return Math.round(raw / 10) * 10;
      if (raw < 1500) return Math.round(raw / 5) * 5;
      return Math.round(raw);
    }
  }
  return 2025;
}

export function yearToSlider(year: number): number {
  const clamped = Math.max(-9500, Math.min(2025, year));
  for (let i = 0; i < SLIDER_STOPS.length - 1; i++) {
    const a = SLIDER_STOPS[i];
    const b = SLIDER_STOPS[i + 1];
    if (clamped >= a.year && clamped <= b.year) {
      const t = (clamped - a.year) / (b.year - a.year);
      return Math.round(a.pos + t * (b.pos - a.pos));
    }
  }
  return 1000;
}

export interface YearGuessScore {
  points: number; // 0..1000
  diff: number;
  grade: 'bullseye' | 'great' | 'close' | 'miss';
  label: string;
}

/** Era-aware proximity scoring so antiquity and modern years both feel fair. */
export function scoreYearGuess(guess: number, actual: number): YearGuessScore {
  const diff = Math.abs(guess - actual);
  // Tolerance scales with how far back in time the event is
  const bullseyeTol = actual < -1500 ? 120 : actual < 500 ? 45 : actual < 1600 ? 18 : 6;
  const greatTol = actual < -1500 ? 350 : actual < 500 ? 150 : actual < 1600 ? 65 : 22;
  const closeTol = actual < -1500 ? 900 : actual < 500 ? 400 : actual < 1600 ? 180 : 60;

  if (diff === 0) {
    return { points: 1000, diff, grade: 'bullseye', label: 'Exact Year! Bullseye!' };
  }
  if (diff <= bullseyeTol) {
    const pts = Math.round(900 + (1 - diff / bullseyeTol) * 95);
    return { points: pts, diff, grade: 'bullseye', label: 'Bullseye!' };
  }
  if (diff <= greatTol) {
    const pts = Math.round(650 + (1 - (diff - bullseyeTol) / (greatTol - bullseyeTol)) * 240);
    return { points: pts, diff, grade: 'great', label: 'Sharp Intuition' };
  }
  if (diff <= closeTol) {
    const pts = Math.round(300 + (1 - (diff - greatTol) / (closeTol - greatTol)) * 340);
    return { points: pts, diff, grade: 'close', label: 'Same Era' };
  }
  const decay = Math.max(0, Math.round(280 * Math.exp(-(diff - closeTol) / (closeTol * 1.5))));
  return { points: decay, diff, grade: 'miss', label: 'Time Warp!' };
}

/** Deterministic daily seed YYYYMMDD */
export function getTodaySeed(): number {
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

export function seededShuffle<T>(arr: readonly T[], seed: number): T[] {
  const out = [...arr];
  let s = seed >>> 0;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomShuffle<T>(arr: readonly T[]): T[] {
  return seededShuffle(arr, Math.floor(Math.random() * 1e9) ^ Date.now());
}
