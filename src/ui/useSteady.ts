import { useLayoutEffect, useRef } from 'react';

/** What scrolls around `el`: the nearest box that does, or the page. */
function scroller(el: Element): Element | Window {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return window;
}

/**
 * For lists where opening a row shuts another. Call the result with the row's button on click:
 * the button stays where it is on screen even if the row above it shuts, and what opened is scrolled into sight.
 * `below`: how much of the screen's bottom is covered by bars.
 */
export function useSteady(below = 0) {
  const tapped = useRef<{ el: HTMLElement; top: number } | undefined>(undefined);
  useLayoutEffect(() => {
    if (!tapped.current) return;
    const { el, top } = tapped.current;
    tapped.current = undefined;
    if (!el.isConnected) return;
    const box = scroller(el);
    const moved = el.getBoundingClientRect().top - top;
    if (moved) box.scrollBy(0, moved);
    if (el.getAttribute('aria-expanded') !== 'true') return;
    const opened = el.closest('li')?.querySelector('[data-opened]');
    if (!opened) return;
    const edge = box instanceof Element ? box.getBoundingClientRect() : { top: 60, bottom: innerHeight - below };
    // No further than the row's own name.
    const by = Math.min(opened.getBoundingClientRect().bottom + 12 - edge.bottom, el.getBoundingClientRect().top - edge.top - 8);
    if (by > 0) box.scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  return (el: HTMLElement) => {
    tapped.current = { el, top: el.getBoundingClientRect().top };
  };
}
