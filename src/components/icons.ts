import type { Category } from '../types';

/** Stroke icons on a 24px grid. All use currentColor so CSS sets the colour. */
const PATHS = {
  info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.8" r="0.9" fill="currentColor"/>',
  book: '<path d="M3.5 5.5c2.8-1.2 5.6-1 8.5 1 2.9-2 5.7-2.2 8.5-1v13c-2.8-1.2-5.6-1-8.5 1-2.9-2-5.7-2.2-8.5-1z"/><path d="M12 6.5v13"/>',
  sliders: '<line x1="3" y1="8" x2="21" y2="8"/><line x1="3" y1="16" x2="21" y2="16"/><circle cx="9" cy="8" r="2.6" fill="currentColor"/><circle cx="15" cy="16" r="2.6" fill="currentColor"/>',
  close: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
  check: '<polyline points="5 12.5 10 17.5 19 7"/>',
  cross: '<line x1="7" y1="7" x2="17" y2="17"/><line x1="17" y1="7" x2="7" y2="17"/>',
  arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>',
  arrowDown: '<line x1="12" y1="5" x2="12" y2="19"/><polyline points="6 13 12 19 18 13"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11.2A6.5 6.5 0 0 1 18.5 9.8C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><line x1="4" y1="10" x2="20" y2="10"/><line x1="9" y1="3" x2="9" y2="7"/><line x1="15" y1="3" x2="15" y2="7"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  ripple: '<circle cx="12" cy="12" r="2.4"/><path d="M7.6 7.6a6.2 6.2 0 0 0 0 8.8M16.4 7.6a6.2 6.2 0 0 1 0 8.8M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15"/>',
  sparkle: '<path d="M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5z"/><path d="M18.5 15.5c.2 1.5.8 2.1 2.3 2.3-1.5.2-2.1.8-2.3 2.3-.2-1.5-.8-2.1-2.3-2.3 1.5-.2 2.1-.8 2.3-2.3z"/>',
  hourglass: '<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>',
  external: '<path d="M14 4h6v6"/><line x1="20" y1="4" x2="11" y2="13"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
  star: '<polygon points="12 3.5 14.6 9 20.5 9.6 16 13.6 17.3 19.5 12 16.5 6.7 19.5 8 13.6 3.5 9.6 9.4 9"/>',
  chevronDown: '<polyline points="6 9 12 15 18 9"/>',
  chevronLeft: '<polyline points="15 6 9 12 15 18"/>',
  chevronRight: '<polyline points="9 6 15 12 9 18"/>',
  flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.1 0-3.3 2.3-5.4 3.6-7.6.5 1.7 1.3 2.8 2.5 3.4C11.8 7.4 13 5 15.2 3c.2 3.2 3.3 5.7 3.3 10.4 0 4.6-2.7 7.6-6.5 7.6z"/>',
  expand: '<polyline points="4 9 4 4 9 4"/><polyline points="20 15 20 20 15 20"/><line x1="4" y1="4" x2="10" y2="10"/><line x1="20" y1="20" x2="14" y2="14"/>',
  age: '<path d="M7 21v-6a5 5 0 0 1 10 0v6"/><circle cx="12" cy="5.5" r="2.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  // Navigation
  navDrop: '<rect x="3" y="6" width="7" height="12" rx="1.6"/><rect x="14" y="6" width="7" height="12" rx="1.6"/><line x1="12" y1="3" x2="12" y2="21" stroke-dasharray="2 2.4"/>',
  navPin: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  navOverlap: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
  navCollection: '<rect x="3.5" y="3.5" width="7" height="9" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="6" rx="1.6"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.6"/><rect x="13.5" y="12.5" width="7" height="8" rx="1.6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><polyline points="20 5 20 11 14 11"/>',
  // Answer buttons
  overlap: '<rect x="2.5" y="6.5" width="12" height="5" rx="2.5"/><rect x="9.5" y="12.5" width="12" height="5" rx="2.5"/><line x1="9.5" y1="4" x2="9.5" y2="20" stroke-dasharray="2 2"/><line x1="14.5" y1="4" x2="14.5" y2="20" stroke-dasharray="2 2"/>',
  separate: '<rect x="2" y="6.5" width="8" height="5" rx="2.5"/><rect x="14" y="12.5" width="8" height="5" rx="2.5"/><line x1="12" y1="4" x2="12" y2="20"/>',
  // Games
  gDrop: '<rect x="6" y="3.5" width="12" height="9" rx="2"/><path d="M3.5 20.5h17M12 15v5.5M9.5 18l2.5 2.5 2.5-2.5"/>',
  gPin: '<path d="M3.5 18.5h17M7 18.5V16M12 18.5v-4M17 18.5V16"/><path d="M12 11.5s-3.5-3.2-3.5-5.6a3.5 3.5 0 0 1 7 0c0 2.4-3.5 5.6-3.5 5.6z"/>',
  gOverlap: '<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
  gWhere: '<path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
  gEra: '<path d="M3.5 20h17"/><rect x="4" y="13" width="6" height="3.5" rx="1"/><rect x="9" y="8" width="7" height="3.5" rx="1"/><rect x="14" y="3.5" width="6" height="3.5" rx="1"/>',
  gBeforeAfter: '<path d="M8 19V5M4.5 8.5L8 5l3.5 3.5"/><path d="M16 5v14M12.5 15.5L16 19l3.5-3.5"/>',
  gAlive: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M15.5 11.5l2 2 3.5-4"/>',
  gSix: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M8 13h1.5M11.25 13h1.5M14.5 13H16M8 16.5h1.5M11.25 16.5h1.5M14.5 16.5H16"/>',
  gOdd: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><circle cx="17" cy="17" r="3.6"/>',
  gApart: '<path d="M3.5 12h17"/><path d="M6.5 8.5 3.5 12l3 3.5M17.5 8.5l3 3.5-3 3.5"/><path d="M8 5v3M16 5v3M8 16v3M16 16v3"/>',
  gSort: '<path d="M4 4v16h16"/><rect x="7" y="11" width="3" height="6" rx=".8"/><rect x="12" y="7" width="3" height="10" rx=".8"/><rect x="17" y="13" width="3" height="4" rx=".8"/>',
  gClue: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/><path d="M8.5 9a2 2 0 1 1 2.8 1.8c-.6.3-.8.7-.8 1.3"/><circle cx="10.5" cy="14" r=".6" fill="currentColor"/>',
  home: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2"/>',
  explore: '<path d="M12 3v18"/><circle cx="12" cy="6.5" r="1.6"/><path d="M12 11h6.5M12 16h-6.5"/><rect x="15" y="9" width="5.5" height="4" rx="1.2"/><rect x="3.5" y="14" width="5.5" height="4" rx="1.2"/>',
  progress: '<path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5"/><path d="M12 7.5a4.5 4.5 0 1 1-4.5 4.5"/>',
  share: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  arrowUp: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/>',
  // Categories
  catInvention: '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
  catEvent: '<path d="M5 21V4"/><path d="M5 4.5c4-2 7 2 14 0v9c-7 2-10-2-14 0"/>',
  catPerson: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c.9-4.2 3.9-6.5 7.5-6.5s6.6 2.3 7.5 6.5"/>',
  catPlace: '<path d="M3 20h18"/><path d="M4 9.5 12 4l8 5.5"/><line x1="4" y1="9.5" x2="20" y2="9.5"/><line x1="7" y1="12" x2="7" y2="17.5"/><line x1="12" y1="12" x2="12" y2="17.5"/><line x1="17" y1="12" x2="17" y2="17.5"/>',
  catEra: '<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 16.5l9 5 9-5"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, size = 24, extraClass = ''): string {
  return `<svg class="icon ${extraClass}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
}

export const CATEGORY_ICON: Record<Category, IconName> = {
  Invention: 'catInvention',
  Event: 'catEvent',
  Person: 'catPerson',
  Place: 'catPlace',
  Era: 'catEra',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  Invention: 'Invention',
  Event: 'Event',
  Person: 'Person',
  Place: 'Place',
  Era: 'Era',
};

export const CATEGORY_PLURAL: Record<Category, string> = {
  Invention: 'Inventions',
  Event: 'Events',
  Person: 'People',
  Place: 'Places',
  Era: 'Eras',
};

/** A category name with its icon, on a soft pill (or a white one on a photo). */
export function categoryTag(cat: Category, onPhoto = false): string {
  return `<span class="tag cat-${cat}${onPhoto ? ' on-photo' : ''}">${icon(CATEGORY_ICON[cat], 14)}<span>${CATEGORY_LABEL[cat]}</span></span>`;
}

/** White icon on a coloured circle, labelled for screen readers. */
export function categoryBadge(cat: Category, size: 'sm' | 'md' | 'lg' = 'md'): string {
  const px = size === 'sm' ? 16 : size === 'lg' ? 24 : 20;
  return `<span class="cat-badge cat-badge-${size} cat-${cat}" role="img" aria-label="${CATEGORY_LABEL[cat]}" title="${CATEGORY_LABEL[cat]}">${icon(CATEGORY_ICON[cat], px)}</span>`;
}

/** Grains of years: an hourglass whose sand is counted grain by grain. */
export function logoSvg(size = 28): string {
  return `<svg class="logo" role="img" aria-label="Chronicle" width="${size}" height="${size}" viewBox="8 4 48 56"><path d="M17 8 H47 M17 56 H47" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><path d="M19.5 10 C19.5 22 30 26 30 32 C30 38 19.5 42 19.5 54 M44.5 10 C44.5 22 34 26 34 32 C34 38 44.5 42 44.5 54" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="23.50" cy="51.5" r="1.25" class="logo-grain"/><circle cx="26.90" cy="51.5" r="1.25" class="logo-grain"/><circle cx="30.30" cy="51.5" r="1.25" class="logo-grain"/><circle cx="33.70" cy="51.5" r="1.25" class="logo-grain"/><circle cx="37.10" cy="51.5" r="1.25" class="logo-grain"/><circle cx="40.50" cy="51.5" r="1.25" class="logo-grain"/><circle cx="25.20" cy="48" r="1.25" class="logo-grain" fill-opacity="0.83"/><circle cx="28.60" cy="48" r="1.25" class="logo-grain" fill-opacity="0.83"/><circle cx="32.00" cy="48" r="1.25" class="logo-grain" fill-opacity="0.83"/><circle cx="35.40" cy="48" r="1.25" class="logo-grain" fill-opacity="0.83"/><circle cx="38.80" cy="48" r="1.25" class="logo-grain" fill-opacity="0.83"/><circle cx="26.90" cy="44.5" r="1.25" class="logo-grain" fill-opacity="0.66"/><circle cx="30.30" cy="44.5" r="1.25" class="logo-grain" fill-opacity="0.66"/><circle cx="33.70" cy="44.5" r="1.25" class="logo-grain" fill-opacity="0.66"/><circle cx="37.10" cy="44.5" r="1.25" class="logo-grain" fill-opacity="0.66"/><circle cx="28.60" cy="41" r="1.25" class="logo-grain" fill-opacity="0.49"/><circle cx="32.00" cy="41" r="1.25" class="logo-grain" fill-opacity="0.49"/><circle cx="35.40" cy="41" r="1.25" class="logo-grain" fill-opacity="0.49"/><circle cx="32" cy="34.5" r="0.95" class="logo-grain"/><circle cx="32" cy="37.6" r="0.95" class="logo-grain"/><circle cx="28.6" cy="21" r="1.25" class="logo-grain"/><circle cx="32" cy="21" r="1.25" class="logo-grain"/><circle cx="35.4" cy="21" r="1.25" class="logo-grain"/><circle cx="30.3" cy="24.2" r="1.25" class="logo-grain"/><circle cx="33.7" cy="24.2" r="1.25" class="logo-grain"/><circle cx="32" cy="27.4" r="1.25" class="logo-grain"/></svg>`;
}
