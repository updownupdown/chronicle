import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { artHtml, cleanCredit, focusY, getPortraitUrl, largeImageUrl, loadArtMeta } from '../lib/art';
import { el, escapeHtml } from '../lib/dom';
import { fetchArticle, fetchMedia, type WikiArticle, type WikiSection } from '../lib/wiki';
import { formatAnchorDate, formatDuration, formatItemDate, formatSpanLabel, hasSpan, isOngoing, MIN_YEAR, NOW_YEAR, yearsAgo, yearsBetween } from '../lib/time';
import { relatedHtml, wikiUrl } from './card';
import { CATEGORY_LABEL, icon } from './icons';
import { createMap } from './map';
import { Timeline, windowAround } from './timeline';
import { openSheet } from './sheet';

/**
 * The deep dive: everything about one card, laid out to be scrolled through
 * rather than opened from a small icon. Used below every answer and in a sheet.
 */

export const CAT_COLOR: Record<HistoricalItem['category'], string> = {
  Invention: '#6E7F8F',
  Event: '#5C6B78',
  Person: '#3E5C76',
  Place: '#6A7A72',
  Era: '#9AA0A6',
};

const REGION_NAME: Record<HistoricalItem['region'], string> = {
  Americas: 'The Americas',
  Europe: 'Europe',
  MENA: 'North Africa and the Middle East',
  Africa: 'Africa',
  'South Asia': 'South Asia',
  'East Asia': 'East and Southeast Asia',
  Oceania: 'Australia and the Pacific',
  Global: 'Worldwide',
};

function factHtml(iconName: Parameters<typeof icon>[0], label: string, value: string): string {
  return `<div class="fact">${icon(iconName, 21)}<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function factsHtml(item: HistoricalItem): string {
  const out: string[] = [];
  let whenLabel = 'When';
  let whenValue = hasSpan(item) ? formatSpanLabel(item) : formatItemDate(item);
  if (item.category === 'Person') {
    if (hasSpan(item)) {
      whenLabel = 'Lived';
    } else if (item.year >= 1920) {
      whenLabel = 'Born';
      whenValue = `${formatItemDate(item)} (living)`;
    } else {
      whenLabel = 'Flourished';
    }
  }
  out.push(factHtml('calendar', whenLabel, whenValue));
  out.push(factHtml('hourglass', 'How long ago', yearsAgo(item.year).replace(/ years ago$/, ' years')));
  if (hasSpan(item)) {
    const len = yearsBetween(isOngoing(item) ? NOW_YEAR : (item.spanEnd as number), item.spanStart as number);
    const label = item.category === 'Person' ? 'Lifetime' : isOngoing(item) ? 'Standing for' : 'Lasted';
    out.push(factHtml(item.category === 'Person' ? 'age' : 'clock', label, formatDuration(len)));
  }
  out.push(factHtml('pin', 'Where', item.place ?? REGION_NAME[item.region]));
  if (item.who && item.category !== 'Person') out.push(factHtml('user', 'Who', item.who));
  return `<dl class="facts panel">${out.join('')}</dl>`;
}

function matchesPerson(who: string, person: HistoricalItem, itemYear: number): boolean {
  const name = person.title.split(' (')[0].trim();
  // A plain search first: building a pattern for every card made opening this page slow.
  if (!name || !who.includes(name)) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Require word boundaries and temporal plausibility so "Muhammad" (570) never matches "Muhammad Ali Jinnah" (1947).
  if (!new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(who)) return false;
  // Single-word names need an exact segment match (e.g. "Muhammad" in "Askia Muhammad" is a different person).
  if (!name.includes(' ')) {
    const segments = who.split(/[;,/&]|\band\b/i).map((s) => s.trim());
    if (!segments.some((s) => s === name)) return false;
  }
  const start = (person.spanStart ?? person.year) - 10;
  const end = (person.spanEnd ?? person.year + 80) + 15;
  return itemYear >= start && itemYear <= end;
}

function relatedItems(item: HistoricalItem): Array<{ item: HistoricalItem; why: string }> {
  const out: Array<{ item: HistoricalItem; why: string }> = [];
  const used = new Set([item.id]);
  // The person behind an invention or event, when we have their card.
  if (item.who) {
    for (const p of CATALOG) {
      if (p.category === 'Person' && !used.has(p.id) && matchesPerson(item.who, p, item.year)) {
        out.push({ item: p, why: 'The person behind it' });
        used.add(p.id);
      }
    }
  }
  // Things this person made or led.
  if (item.category === 'Person') {
    const name = item.title.split(' (')[0];
    for (const c of CATALOG) {
      if (!used.has(c.id) && c.who && matchesPerson(c.who, item, c.year)) {
        out.push({ item: c, why: `${CATEGORY_LABEL[c.category]} by ${name.split(' ').slice(-1)[0]}` });
        used.add(c.id);
      }
    }
  }
  // The nearest cards of the same kind, before and after: what led to it and what came next.
  const same = CATALOG.filter((c) => c.category === item.category && !used.has(c.id));
  const before = same.filter((c) => c.year <= item.year).sort((a, b) => b.year - a.year)[0];
  const after = same.filter((c) => c.year > item.year).sort((a, b) => a.year - b.year)[0];
  const kind = CATEGORY_LABEL[item.category].toLowerCase();
  const gap = (a: number, b: number, word: string) => {
    const y = yearsBetween(a, b);
    return y === 0 ? 'the same year' : `${formatDuration(y)} ${word}`;
  };
  if (before) out.push({ item: before, why: `Previous ${kind}, ${gap(item.year, before.year, 'earlier')}` });
  if (after) out.push({ item: after, why: `Next ${kind}, ${gap(after.year, item.year, 'later')}` });
  return out.slice(0, 4);
}

/** Up to six cards from the same years, the best known first in line when two are as close. Oldest on the left. */
function sameTime(item: HistoricalItem): HistoricalItem[] {
  const reach = Math.max(30, Math.abs(NOW_YEAR - item.year) * 0.08);
  return CATALOG.filter((c) => c.id !== item.id && c.category !== 'Era' && Math.abs(c.year - item.year) <= reach)
    .sort((a, b) => a.tier - b.tier || Math.abs(a.year - item.year) - Math.abs(b.year - item.year))
    .slice(0, 6)
    .sort((a, b) => a.year - b.year);
}

function nearHtml(item: HistoricalItem): string {
  return `<button type="button" class="near-card" data-item="${escapeHtml(item.id)}">
    <span class="near-art">${artHtml(item, { alt: false })}</span>
    <span class="near-name">${escapeHtml(item.title)}</span>
    <span class="near-year">${escapeHtml(formatAnchorDate(item))}</span>
  </button>`;
}

function sectionHtml(s: WikiSection, top: boolean): string {
  const head = top ? '' : `<h4 class="eyebrow">${escapeHtml(s.title)}</h4>`;
  const body = s.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  return `${head}${body}`;
}

const CLAMP = 5;

function chapterNode(chapter: WikiSection[], open: boolean): HTMLElement {
  const det = el('details', { class: 'chapter' });
  det.open = open;
  det.append(
    el('summary', {
      html: `<span class="chapter-title">${escapeHtml(chapter[0].title)}</span>${icon('chevronDown', 18)}`,
    })
  );
  const prose = el('div', { class: 'prose' });
  prose.innerHTML = chapter.map((s, i) => sectionHtml(s, i === 0)).join('');
  det.append(prose);
  // Long chapters show their start, then continue on request.
  const blocks = [...prose.children];
  let paras = 0;
  const cut = blocks.findIndex((b) => b.tagName === 'P' && ++paras > CLAMP);
  if (cut > 0) {
    const hidden = blocks.slice(cut);
    hidden.forEach((b) => ((b as HTMLElement).hidden = true));
    const more = el('button', { type: 'button', class: 'btn btn-quiet btn-small more-btn', html: `<span>Continue reading</span>${icon('chevronDown', 20)}` });
    more.addEventListener('click', () => {
      hidden.forEach((b) => ((b as HTMLElement).hidden = false));
      more.remove();
    });
    det.append(more);
  }
  return det;
}

function renderStory(target: HTMLElement, article: WikiArticle) {
  target.innerHTML = '';
  target.append(el('div', { class: 'prose story-lead', html: article.lead.map((p) => `<p>${escapeHtml(p)}</p>`).join('') }));

  // Group subsections under their chapter.
  const chapters: WikiSection[][] = [];
  for (const s of article.sections) {
    if (s.level <= 2 || chapters.length === 0) chapters.push([s]);
    else chapters[chapters.length - 1].push(s);
  }
  const nonEmpty = chapters.filter((c) => c.some((s) => s.paragraphs.length > 0));
  if (!nonEmpty.length) return;
  const list = el('div', { class: 'chapters' });
  nonEmpty.forEach((c, i) => list.append(chapterNode(c, i === 0)));
  target.append(list);
}

/** Names for a timeline pill, longest first; the first that fits is shown. */
export function timelineNames(item: HistoricalItem): string[] {
  const plain = item.title.replace(/\s*\([^)]*\)/g, '').trim();
  const words = plain.replace(/^The\s+/i, '').split(/\s+/);
  // "Henry VIII" keeps both words: the number alone names nobody.
  const last = /^[IVX]+$/.test(words[words.length - 1]) ? 2 : 1;
  const short = item.category === 'Person' ? words.slice(-last).join(' ') : words.slice(0, 2).join(' ');
  return [...new Set([item.title, plain, short, words[0]])].concat(['']);
}

export interface LearnOptions {
  inline?: boolean;
}

export function createLearn(item: HistoricalItem, opts: LearnOptions = {}): HTMLElement {
  const root = el('section', { class: 'learn', 'aria-label': `About ${item.title}` });

  if (opts.inline) {
    const cue = el('button', { class: 'learn-cue', type: 'button', html: `<span>The story of ${escapeHtml(item.title)}</span>${icon('arrowDown', 20)}` });
    cue.addEventListener('click', () => {
      const top = hero.getBoundingClientRect().top + window.scrollY - 64;
      window.scrollTo({ top, behavior: 'smooth' });
    });
    root.append(cue);
  }

  // The picture runs edge to edge, then the name and why the card matters, then the facts.
  const hero = el('figure', { class: 'learn-hero' });
  hero.innerHTML = `<div class="learn-photo">${artHtml(item, { eager: true })}</div><figcaption>Picture: Wikimedia Commons</figcaption>`;
  root.append(hero);

  root.append(
    el('header', {
      class: 'learn-intro',
      html: `<h2 class="learn-name">${escapeHtml(item.title)}</h2>
        <p class="learn-why">${escapeHtml(item.whyItMattered || item.hook)}</p>
        ${item.whyItMattered ? `<p class="learn-hook">${icon('sparkle', 18, 'fact-icon')}<span>${escapeHtml(item.hook)}</span></p>` : ''}`,
    })
  );
  root.append(el('div', { html: factsHtml(item) }));

  const near = sameTime(item);
  if (near.length) {
    const block = el('div', { class: 'learn-block' }, el('h3', { class: 'section-head', text: 'Around the same time' }));
    const strip = el('div', { class: 'near-strip', html: near.map(nearHtml).join('') });
    strip.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
      const next = btn ? ITEM_BY_ID[btn.dataset.item ?? ''] : null;
      if (next) openLearnSheet(next);
    });
    block.append(strip);
    root.append(block);
  }

  // Where
  if (item.coords && (item.coords[0] !== 0 || item.coords[1] !== 0)) {
    // The map on its own, no heading or frame: it shows where.
    const where = el('div', { class: 'learn-block learn-where' });
    where.append(createMap({ lat: item.coords[0], lon: item.coords[1], label: item.place?.split(',')[0] ?? item.title.replace(/\s*\([^)]*\)/g, '') }));
    root.append(where);
  }

  // When (only for items inside the 10,000 BC – present timeline scale)
  if (item.year >= MIN_YEAR) {
    const when = el('div', { class: 'learn-block' }, el('h3', { class: 'section-head', text: 'When' }));
    const color = CAT_COLOR[item.category];
    const content = hasSpan(item)
      ? {
          bars: [
            {
              a: item.spanStart as number,
              b: Math.min(NOW_YEAR, item.spanEnd as number),
              color,
              names: timelineNames(item),
              row: 0,
            },
          ],
          markers: [
            { year: item.spanStart as number, color: 'var(--ink)' },
            ...(isOngoing(item) ? [] : [{ year: item.spanEnd as number, color: 'var(--ink)' }]),
          ],
          rows: 1,
        }
      : { markers: [{ year: item.year, color: 'var(--brass)' }], rows: 0 };
    const span = hasSpan(item) ? ((item.spanEnd as number) - (item.spanStart as number)) * 1.6 + 20 : undefined;
    const mid = hasSpan(item) ? ((item.spanStart as number) + Math.min(NOW_YEAR, item.spanEnd as number)) / 2 : item.year;
    const tl = new Timeline({ window: windowAround(mid, span), ...content });
    when.append(tl.el);
    root.append(when);
  }

  // Story from Wikipedia
  const storyState = el('span', { class: 'story-state', text: 'Reading the article…' });
  const storyBar = el('div', { class: 'story-bar', 'aria-hidden': 'true' }, el('i'));
  const story = el('div', { class: 'learn-block' }, el('h3', { class: 'section-head' }, el('span', { text: 'From Wikipedia' }), storyState), storyBar);
  const storyBody = el('div', { class: 'panel story' });
  storyBody.innerHTML = `<p class="story-lede">${escapeHtml(item.clue)}</p><div class="skeleton" style="width:100%"></div><div class="skeleton" style="width:96%"></div><div class="skeleton" style="width:99%"></div><div class="skeleton" style="width:90%"></div><div class="skeleton" style="width:55%"></div>`;
  story.append(storyBody);
  root.append(story);
  story.append(
    el('div', {
      class: 'chips learn-chips',
      html: `<a class="chip" href="${escapeHtml(wikiUrl(item))}" target="_blank" rel="noopener">${icon('external', 17)}<span>Open in Wikipedia</span></a>`,
    })
  );
  const storyDone = (text: string) => {
    storyState.textContent = text;
    storyBar.remove();
  };

  const gallery = el('div', { class: 'learn-block', hidden: true }, el('h3', { class: 'section-head', text: 'Pictures' }));
  root.append(gallery);

  const related = relatedItems(item);
  if (related.length) {
    const rel = el('div', { class: 'learn-block' }, el('h3', { class: 'section-head', text: 'Keep exploring' }));
    const list = el('div', { class: 'related', html: related.map((r) => relatedHtml(r.item, r.why)).join('') });
    list.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
      const next = btn ? ITEM_BY_ID[btn.dataset.item ?? ''] : null;
      if (next) openLearnSheet(next);
    });
    rel.append(list);
    root.append(rel);
  }

  root.append(el('p', { class: 'credit', text: 'Text and pictures from Wikipedia and Wikimedia Commons, under Creative Commons licences.' }));

  const hasPortrait = Boolean(getPortraitUrl(item));
  function swapHero(url: string) {
    // Keep whole-face portraits intact instead of cropping them into a wide cover frame.
    if (hasPortrait) return;
    const img = new Image();
    img.alt = item.title;
    img.decoding = 'async';
    img.style.objectPosition = `50% ${focusY(item)}%`;
    img.dataset.art = item.id;
    img.onload = () => {
      if (!hero.isConnected) return;
      const portrait = img.naturalHeight > img.naturalWidth * 1.05;
      hero.classList.toggle('is-portrait', portrait);
      const old = hero.querySelector('.learn-photo > img, .learn-photo > svg');
      if (old) old.replaceWith(img);
      img.classList.add('fade-in');
    };
    img.src = url;
  }

  // Lazy-load attribution credit & high-res Commons URL.
  void loadArtMeta(item).then((artMeta) => {
    if (!artMeta || !hero.isConnected) return;
    const cap = hero.querySelector('figcaption');
    if (cap) {
      const creditText = escapeHtml(artMeta.credit ? `Picture: ${cleanCredit(artMeta.credit)}` : 'Picture: Wikimedia Commons');
      cap.innerHTML = artMeta.sourcePage
        ? `<a href="${escapeHtml(artMeta.sourcePage)}" target="_blank" rel="noopener">${creditText}</a>`
        : creditText;
    }
    const large = largeImageUrl(artMeta);
    if (large) swapHero(large);
  });

  // Load the article and pictures in the background.
  void fetchArticle(item.wikiSlug).then((article) => {
    if (!hero.isConnected) return;
    if (!article) {
      storyDone('Not available');
      storyBody.innerHTML = `<p class="muted">The Wikipedia article could not be loaded just now. You can still open it on Wikipedia.</p>`;
      return;
    }
    storyDone('');
    renderStory(storyBody, article);
  });
  void fetchMedia(item.wikiSlug).then((media) => {
    if (!hero.isConnected) return;
    const pics = media.slice(1, 11);
    if (pics.length < 2) return;
    const strip = el('div', { class: 'gallery' });
    strip.innerHTML = pics
      .map(
        (m) =>
          `<figure><img src="${escapeHtml(m.url)}" alt="${escapeHtml(m.caption || item.title)}" loading="lazy" decoding="async" />${m.caption ? `<figcaption>${escapeHtml(m.caption)}</figcaption>` : ''}</figure>`
      )
      .join('');
    strip.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.closest('figure')?.remove()));
    gallery.append(strip);
    gallery.hidden = false;
  });

  return root;
}

export function openLearnSheet(item: HistoricalItem) {
  const sheet = openSheet({ title: item.title, full: true, story: true });
  sheet.body.append(createLearn(item));
}
