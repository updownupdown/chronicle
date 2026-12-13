import type { HistoricalItem } from '../types';
import { CATALOG, ITEM_BY_ID } from '../data/catalog';
import { artHtml, focusY, getArtEntry, getImageCredit, getLargeImageUrl } from '../lib/art';
import { el, escapeHtml } from '../lib/dom';
import { fetchArticle, fetchMedia, type WikiArticle, type WikiSection } from '../lib/wiki';
import { formatDuration, formatItemDate, formatSpanLabel, hasSpan, isOngoing, NOW_YEAR, yearsAgo } from '../lib/time';
import { relatedHtml, wikiUrl } from './card';
import { CATEGORY_LABEL, categoryTag, icon } from './icons';
import { getCardProgress } from '../lib/progress';
import { createMap } from './map';
import { Timeline, windowAround } from './timeline';
import { openSheet } from './sheet';

/**
 * The deep dive: everything about one card, laid out to be scrolled through
 * rather than opened from a small icon. Used below every answer and in a sheet
 * from the collection.
 */

export const CAT_COLOR: Record<HistoricalItem['category'], string> = {
  Invention: '#a4500f',
  Event: '#a72846',
  Person: '#4e3fb8',
  Place: '#11705f',
  Era: '#5f5f63',
};

const REGION_NAME: Record<HistoricalItem['region'], string> = {
  Americas: 'The Americas',
  Europe: 'Europe',
  MENA: 'North Africa and the Middle East',
  Africa: 'Africa',
  'South Asia': 'South Asia',
  'East Asia': 'East Asia',
  Global: 'Worldwide',
};

function factHtml(iconName: Parameters<typeof icon>[0], label: string, value: string): string {
  return `<div class="fact">${icon(iconName, 21)}<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function factsHtml(item: HistoricalItem): string {
  const out: string[] = [];
  const when = hasSpan(item) ? formatSpanLabel(item) : formatItemDate(item);
  out.push(factHtml('calendar', item.category === 'Person' ? 'Lived' : 'When', when));
  out.push(factHtml('hourglass', 'How long ago', yearsAgo(item.year).replace(/ years ago$/, ' years').replace(/^About /, 'About ')));
  if (hasSpan(item)) {
    const len = (isOngoing(item) ? NOW_YEAR : (item.spanEnd as number)) - (item.spanStart as number);
    const label = item.category === 'Person' ? 'Lifetime' : isOngoing(item) ? 'Standing for' : 'Lasted';
    out.push(factHtml(item.category === 'Person' ? 'age' : 'clock', label, formatDuration(len)));
  }
  out.push(factHtml('pin', 'Where', item.place ?? REGION_NAME[item.region]));
  if (item.who && item.category !== 'Person') out.push(factHtml('user', 'Who', item.who));
  return `<dl class="facts panel">${out.join('')}</dl>`;
}

function relatedItems(item: HistoricalItem): Array<{ item: HistoricalItem; why: string }> {
  const out: Array<{ item: HistoricalItem; why: string }> = [];
  const used = new Set([item.id]);
  // The person behind an invention or event, when we have their card.
  if (item.who) {
    for (const p of CATALOG) {
      if (p.category === 'Person' && !used.has(p.id) && item.who.includes(p.title.split(' (')[0])) {
        out.push({ item: p, why: 'The person behind it' });
        used.add(p.id);
      }
    }
  }
  // Things this person made or led.
  if (item.category === 'Person') {
    const name = item.title.split(' (')[0];
    for (const c of CATALOG) {
      if (!used.has(c.id) && c.who && c.who.includes(name)) {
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
  if (before) out.push({ item: before, why: `Previous ${kind}, ${formatDuration(item.year - before.year)} earlier` });
  if (after) out.push({ item: after, why: `Next ${kind}, ${formatDuration(after.year - item.year)} later` });
  return out.slice(0, 4);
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
  const count = chapter.reduce((n, s) => n + s.paragraphs.length, 0);
  det.append(
    el('summary', {
      html: `<span class="chapter-title">${escapeHtml(chapter[0].title)}</span><span class="chapter-meta">${count} paragraph${count === 1 ? '' : 's'}</span>${icon('chevronDown', 22)}`,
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
  const short = item.category === 'Person' ? words[words.length - 1] : words.slice(0, 2).join(' ');
  return [...new Set([item.title, plain, short, words[0]])].concat(['']);
}

export interface LearnOptions {
  inline?: boolean;
}

export function createLearn(item: HistoricalItem, opts: LearnOptions = {}): HTMLElement {
  const root = el('section', { class: 'learn', 'aria-label': `About ${item.title}` });
  const credit = getImageCredit(item);

  if (opts.inline) {
    const cue = el('button', { class: 'learn-cue', type: 'button', html: `<span>The story of ${escapeHtml(item.title)}</span>${icon('arrowDown', 20)}` });
    cue.addEventListener('click', () => {
      const top = hero.getBoundingClientRect().top + window.scrollY - 64;
      window.scrollTo({ top, behavior: 'smooth' });
    });
    root.append(cue);
  }

  const hero = el('figure', { class: 'learn-hero' });
  const creditText = escapeHtml(credit.credit ? `Picture: ${credit.credit}` : 'Picture: Wikimedia Commons');
  const creditHtml = credit.sourcePage
    ? `<a href="${escapeHtml(credit.sourcePage)}" target="_blank" rel="noopener">${creditText}</a>`
    : creditText;
  const meta = [formatSpanLabel(item), item.place?.split(',')[0]].filter(Boolean).join(' · ');
  const collected = Boolean(getCardProgress(item.id)?.collected);
  hero.innerHTML = `<div class="learn-photo">${artHtml(item, { eager: true })}<span class="poster-fade"></span>
      ${collected ? `<span class="collected-pill">${icon('star', 15)}Collected</span>` : ''}
      <div class="poster-text">${categoryTag(item.category, true)}<h2 class="learn-name">${escapeHtml(item.title)}</h2><p class="learn-meta">${escapeHtml(meta)}</p></div>
    </div><figcaption>${creditHtml}</figcaption>`;
  root.append(hero);

  root.append(
    el('div', {
      class: 'chips learn-chips',
      html: `<a class="chip" href="${escapeHtml(wikiUrl(item))}" target="_blank" rel="noopener">${icon('external', 17)}<span>Open in Wikipedia</span></a>`,
    })
  );

  root.append(el('h3', { class: 'section-head', text: 'At a glance' }), el('div', { html: factsHtml(item) }));

  root.append(
    el('h3', { class: 'section-head', text: item.whyItMattered ? 'Why it matters' : 'Did you know?' }),
    el('div', {
      class: 'panel blurbs',
      html: item.whyItMattered
        ? `<p class="blurb-why">${escapeHtml(item.whyItMattered)}</p><p class="blurb-hook"><strong>Did you know?</strong> ${escapeHtml(item.hook)}</p>`
        : `<p class="blurb-hook">${escapeHtml(item.hook)}</p>`,
    })
  );

  // Where
  if (item.coords && (item.coords[0] !== 0 || item.coords[1] !== 0)) {
    const where = el('div', { class: 'learn-section' }, el('h3', { class: 'section-head', text: 'Where' }));
    where.append(createMap({ lat: item.coords[0], lon: item.coords[1], label: item.place?.split(',')[0] ?? item.title.replace(/\s*\([^)]*\)/g, '') }));
    root.append(where);
  }

  // When
  const when = el('div', { class: 'learn-section' }, el('h3', { class: 'section-head', text: 'When' }));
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

  // Story from Wikipedia
  const storyState = el('span', { class: 'story-state', text: 'Reading the article…' });
  const storyBar = el('div', { class: 'story-bar', 'aria-hidden': 'true' }, el('i'));
  const story = el('div', { class: 'learn-section' }, el('h3', { class: 'section-head' }, el('span', { text: 'From Wikipedia' }), storyState), storyBar);
  const storyBody = el('div', { class: 'panel story' });
  storyBody.innerHTML = `<p class="story-lede">${escapeHtml(item.clue)}</p><div class="skeleton" style="width:100%"></div><div class="skeleton" style="width:96%"></div><div class="skeleton" style="width:99%"></div><div class="skeleton" style="width:90%"></div><div class="skeleton" style="width:55%"></div>`;
  story.append(storyBody);
  root.append(story);
  const storyDone = (text: string) => {
    storyState.textContent = text;
    storyBar.remove();
  };

  const gallery = el('div', { class: 'learn-section', hidden: true }, el('h3', { class: 'section-head', text: 'Pictures' }));
  root.append(gallery);

  const related = relatedItems(item);
  if (related.length) {
    const rel = el('div', { class: 'learn-section' }, el('h3', { class: 'section-head', text: 'Keep exploring' }));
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

  // A sharper copy of the card picture when it was chosen by hand; otherwise the article's lead picture.
  const curatedLarge = (getArtEntry(item))?.v === 4 ? getLargeImageUrl(item) : null;
  function swapHero(url: string, caption?: string) {
    const img = new Image();
    img.alt = item.title;
    img.decoding = 'async';
    img.style.objectPosition = `50% ${focusY(item)}%`;
    img.onload = () => {
      const portrait = img.naturalHeight > img.naturalWidth * 1.05;
      hero.classList.toggle('is-portrait', portrait);
      const old = hero.querySelector('.learn-photo > img, .learn-photo > svg, .learn-photo > .art-pf');
      if (old) old.replaceWith(img);
      img.classList.add('fade-in');
      const cap = hero.querySelector('figcaption');
      if (cap && caption) cap.textContent = caption;
    };
    img.src = url;
  }
  if (curatedLarge) swapHero(curatedLarge);

  // Load the article and pictures in the background.
  void fetchArticle(item.wikiSlug).then((article) => {
    if (!article) {
      storyDone('Not available');
      storyBody.innerHTML = `<p class="muted">The Wikipedia article could not be loaded just now. You can still open it on Wikipedia.</p>`;
      return;
    }
    storyDone('');
    renderStory(storyBody, article);
    if (!curatedLarge && article.image) swapHero(article.image.url, 'Picture from the Wikipedia article');
  });
  void fetchMedia(item.wikiSlug).then((media) => {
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
  const sheet = openSheet({ title: item.title, full: true });
  sheet.body.append(createLearn(item));
}

