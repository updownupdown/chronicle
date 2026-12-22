import type { HistoricalItem } from '../types';

/** South, north, west, east, and the years it applies when an age gained or lost that land part-way. */
type Box = [s: number, n: number, w: number, e: number, from?: number, to?: number];

const WORLD: Box[] = [[-90, 90, -180, 180]];
const BRITAIN: Box[] = [[49.9, 61, -10.8, 1.8]];
const ITALY: Box[] = [[38.5, 46.8, 6.7, 14], [36.5, 42.6, 12.3, 18.6]];
const LATIN_EUROPE: Box[] = [...BRITAIN, ...ITALY, [36, 44, -10, 4.5], [42.3, 71, -5, 19], [45.8, 60, 19, 24.5], [63, 67, -25, -13]];
const EGYPT: Box[] = [[22, 31.7, 25, 36]];
const IRAQ: Box[] = [[29.5, 37.5, 40, 48]];
const ANATOLIA: Box[] = [[36, 41.8, 26, 43.5]];
const GREECE: Box[] = [[34.5, 42, 19.3, 28.5]];
const CHINA: Box[] = [[22.3, 42, 97, 108], [18, 42, 108, 123], [41, 50, 117, 130]];
const JAPAN: Box[] = [[30, 34.2, 129.3, 142], [34.2, 45.6, 131, 146]];
const KOREA: Box[] = [[33, 43, 124.3, 129.2], [34.9, 38.5, 128, 130]];
const INDIA_NORTH: Box[] = [[20, 35.5, 66, 80], [20, 27, 80, 92]];
const INDIA: Box[] = [[8, 35.5, 66, 92]];
const USA: Box[] = [[25, 49, -125, -67]];
const USA_EAST: Box[] = [[25, 47.5, -90, -67]];
const SPANISH_AMERICA: Box[] = [[14, 32, -118, -86], [7, 14, -92, -77], [-56, 12.5, -81.5, -68], [-56, -17, -70, -56], [0, 12, -70, -60], [19.5, 23.5, -85, -74]];
const BRAZIL: Box[] = [[-33, 4, -53, -34]];

/**
 * Where each age held sway, as rough boxes on the map. Which era uses it so that a card is only
 * ever matched with an age from its own part of the world: Cleopatra is never "in the Han Dynasty".
 */
const AREAS: Record<string, Box[]> = {
  'era-old-kingdom': EGYPT,
  'era-indus': [[20, 36, 60, 78]],
  'era-shang': [[30, 41, 104, 122]],
  'era-olmec': [[14, 21.5, -100, -88]],
  'era-achaemenid': [[24, 42, 28, 66], ...EGYPT.map(([s, n, w, e]): Box => [s, n, w, e, -525, -404])],
  'era-classical-greece': [...GREECE, [36.5, 41, 12, 18.5]],
  'era-roman-republic': [[40.3, 45.5, 7, 18.6], [36.5, 40.3, 12, 18.6, -200]],
  'era-maurya': [[12, 35, 66, 89]],
  'era-han': [[20, 42, 97, 124]],
  'era-roman-empire': [[36, 51, -10, 7], [36, 47.5, 7, 19], [35, 45.5, 19, 30], [50, 55.2, -6, 1.8, 43, 410], ...ANATOLIA, [29.5, 37, 34, 40], ...EGYPT, [30, 38, -10, 25]],
  'era-aksum': [[8, 18, 34, 45]],
  'era-classic-maya': [[13.5, 21.7, -93.5, -87]],
  'era-gupta': [[17, 32, 70, 90]],
  'era-byzantine': [[36, 42.5, 20, 31]],
  'era-tang': [[20, 42, 95, 123]],
  'era-abbasid': [[12, 37.5, 40, 66], [37.5, 45, 52, 72]],
  'era-viking': [[55, 71, 4, 25], [59.5, 67, -52, -6], [50, 53, -58, -54], [55.5, 56, -2.2, -1], [53, 53.6, -6.6, -6]],
  'era-song': CHINA,
  'era-mongol': [[41, 53, 85, 122]],
  'era-mali': [[10, 20, -17, 1]],
  'era-ottoman': [...ANATOLIA, [39.5, 45, 21, 30, 1400, 1878], [29.5, 37, 34, 48, 1517], ...EGYPT.map(([s, n, w, e]): Box => [s, n, w, e, 1517, 1882]), [34.5, 39.5, 19.5, 26.5, 1460, 1821]],
  'era-ming': CHINA,
  'era-renaissance': LATIN_EUROPE,
  'era-aztec': [[16, 21.5, -103, -95]],
  'era-inca': [[-36, 1, -81.5, -62]],
  'era-songhai': [[11, 20, -8, 5]],
  'era-mughal': INDIA_NORTH,
  'era-tokugawa': JAPAN,
  'era-qing': [...CHINA, [28, 36, 80, 97, 1720]],
  'era-industrial': BRITAIN,
  'era-cold-war': WORLD,
  'era-neolithic': [[29, 61, -11, 48]],
  'era-bronze-age': [...GREECE, [30, 41.8, 26, 48]],
  'era-early-islam': [[12, 37.5, 34, 56]],
  'era-crusades': [[29, 37.5, 34, 38]],
  'era-mamluk': [...EGYPT, [29.5, 37, 34, 38.5]],
  'era-asuka-nara': JAPAN,
  'era-concert-of-europe': [[36, 49.9, -10, 24], [49, 56, 2, 19], [55, 71, 4, 25]],
  'era-early-dynastic-sumer': IRAQ,
  'era-akkadian': IRAQ,
  'era-old-babylonian': IRAQ,
  'era-new-kingdom': EGYPT,
  'era-neo-assyrian': [[33, 37.8, 40, 45]],
  'era-archaic-greece': [...GREECE, [36.5, 41, 12, 18.5], [37, 40, 26, 28.5]],
  'era-hellenistic': [...GREECE, ...EGYPT, ...ANATOLIA, ...IRAQ, [29.5, 37, 34, 40], [36.5, 38.5, 12, 15.8, undefined, -212]],
  'era-kush': [[15, 22, 30, 38]],
  'era-zhou': [[28, 41, 103, 122.5]],
  'era-vedic': [[24, 35, 70, 86]],
  'era-sasanian': [[26, 38, 43.5, 63]],
  'era-umayyad': [[12, 37.5, 34, 66], ...EGYPT, [30, 38, -10, 12, 700]],
  'era-early-middle-ages': LATIN_EUROPE,
  'era-high-middle-ages': LATIN_EUROPE,
  'era-late-middle-ages': LATIN_EUROPE,
  'era-kievan-rus': [[48.5, 60.5, 25, 41]],
  'era-scientific-revolution': LATIN_EUROPE,
  'era-enlightenment': LATIN_EUROPE,
  'era-napoleonic': [[36, 55.5, -10, 24]],
  'era-victorian': BRITAIN,
  'era-belle-epoque': [[36, 49.9, -10, 19], [49, 56, 2, 19], [55, 71, 4, 25]],
  'era-russian-empire': [[44, 70, 27, 180], [55, 60.5, 22, 27], [51, 54.5, 19, 27, 1815]],
  'era-spanish-america': SPANISH_AMERICA,
  'era-colonial-brazil': BRAZIL,
  'era-thirteen-colonies': [...USA_EAST, [43, 52, -80, -52]],
  'era-american-revolution': USA_EAST,
  'era-westward': USA,
  'era-civil-war-reconstruction': USA,
  'era-gilded-age': USA,
  'era-latin-independence': [...SPANISH_AMERICA, ...BRAZIL],
  'era-heian': JAPAN,
  'era-medieval-japan': JAPAN,
  'era-meiji': JAPAN,
  'era-joseon': KOREA,
  'era-yuan': CHINA,
  'era-khmer': [[10, 18, 100, 107]],
  'era-republic-of-china': CHINA,
  'era-delhi-sultanate': [[22, 33, 72, 90]],
  'era-chola': [[8, 14, 76, 81]],
  'era-british-raj': INDIA,
  'era-safavid': [[26, 39.5, 45, 61]],
  'era-ethiopian-empire': [[4, 15, 35, 45]],
  'era-colonial-africa': [[-22, 4, 8, 42], [4, 16, -17.5, 34], [16, 37.5, -17, 11], [-35, -22, 14, 33]],
  'era-apartheid': [[-35, -22, 16, 33]],
  'era-colonial-australia': [[-44, -10, 112, 154], [-48, -34, 166, 179]],
  'era-world-wars': WORLD,
  'era-post-cold-war': WORLD,
};

/** Every age needs its place on the map; the card checks use this. */
export const hasArea = (eraId: string): boolean => eraId in AREAS;

/** True when an age held the card's place in the card's own year. */
export function eraHolds(era: HistoricalItem, item: HistoricalItem): boolean {
  if (era.spanStart === undefined || era.spanEnd === undefined) return false;
  if (item.year < era.spanStart || item.year > era.spanEnd) return false;
  const [lat, lon] = item.coords;
  if (lat === 0 && lon === 0) return false;
  return (AREAS[era.id] ?? []).some(([s, n, w, e, from, to]) => lat >= s && lat <= n && lon >= w && lon <= e && (from === undefined || item.year >= from) && (to === undefined || item.year <= to));
}

/** The age to name for a card: the shortest that held its place and year, or null when none did. */
export function bestEra(item: HistoricalItem, eras: readonly HistoricalItem[]): HistoricalItem | null {
  const held = eras.filter((e) => eraHolds(e, item)).sort((a, b) => a.spanEnd! - a.spanStart! - (b.spanEnd! - b.spanStart!));
  const renaissance = held.find((e) => e.id === 'era-renaissance');
  if (renaissance) {
    // Italy leaves the Middle Ages first, and only inventions are better known by the Scientific Revolution.
    const [lat, lon] = item.coords;
    const italian = lat < 46 && lon > 7 && lon < 18.6;
    const best = held[0].id;
    if ((best === 'era-late-middle-ages' && italian) || (best === 'era-scientific-revolution' && item.category !== 'Invention')) return renaissance;
  }
  return held[0] ?? null;
}
