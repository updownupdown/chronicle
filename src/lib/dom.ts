/** Tiny DOM helpers so screens can be built once and updated in place. */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type Attrs = Record<string, string | number | boolean | undefined | null>;

/** Create an element from a tag name, attributes and children (strings are text, not HTML). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = String(value);
    else if (key === 'html') node.innerHTML = String(value);
    else if (key === 'text') node.textContent = String(value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

/** Parse a trusted HTML snippet (our own templates) into one element. */
export function fromHtml<T extends Element = HTMLElement>(html: string): T {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild as T;
}

export function prefersReducedMotion(): boolean {
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Animate an element and resolve when done (resolves at once when motion is reduced). */
export function animate(
  node: Element,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  options: KeyframeAnimationOptions
): Promise<void> {
  if (prefersReducedMotion() || typeof (node as HTMLElement).animate !== 'function') {
    return Promise.resolve();
  }
  const anim = (node as HTMLElement).animate(keyframes, options);
  return anim.finished.then(
    () => undefined,
    () => undefined
  );
}

/** Measure positions, run a DOM change, then animate every element from old to new place. */
export function flip(nodes: HTMLElement[], change: () => void, duration = 420): Promise<void> {
  const before = new Map(nodes.map((n) => [n, n.getBoundingClientRect()]));
  change();
  const runs: Promise<void>[] = [];
  for (const [n, rect] of before) {
    if (!n.isConnected) continue;
    const after = n.getBoundingClientRect();
    const dx = rect.left - after.left;
    const dy = rect.top - after.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    runs.push(
      animate(n, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], {
        duration,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      })
    );
  }
  return Promise.all(runs).then(() => undefined);
}

export function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, prefersReducedMotion() ? 0 : ms));
}

/** Smoothly scroll the window so a node's top sits just under the header. */
export function scrollToNode(node: Element, offset = 72): void {
  const top = node.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}
