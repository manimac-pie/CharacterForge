import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

let letGo: (() => void) | undefined;
/**
 * Keeps the page scrolled to `y` when it has become too short for that: it stays longer until you scroll back up.
 * `growing`: how much of the page's height is still to come (a choice that's opening). Call the result once it's there.
 */
function holdScroll(y: number, growing: number): (() => void) | undefined {
  const page = document.querySelector<HTMLElement>('.wiz');
  if (!page) return;
  if (letGo) removeEventListener('scroll', letGo);
  page.style.minHeight = '';
  const end = document.documentElement.scrollHeight;
  if (y + innerHeight <= end - growing) return;
  page.style.minHeight = `${page.offsetHeight + y + innerHeight - end}px`;
  scrollTo({ top: y, behavior: 'instant' });
  const release = () => {
    if (page.isConnected && scrollY + innerHeight > end) return;
    page.style.minHeight = '';
    removeEventListener('scroll', release);
  };
  letGo = release;
  return () => {
    if (letGo !== release) return;
    addEventListener('scroll', release, { passive: true });
    release();
  };
}

/** How long you see your last pick ticked before the choice closes. */
const LOOK_MS = 500;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Whether a choice is open. One rule for all of them: it's open until its last pick is made, then it closes by itself.
 * Change, a to-do jump or becoming unfinished (a level-up adds a pick) opens it again; Close shuts it without a new pick.
 * Returns whether it's open, a way to open or close it, and what to call after each pick.
 */
export function useOpen(done: boolean, ids: string[]) {
  const key = ids.join('\n');
  const [id] = ids;
  const [wanted, setWanted] = useState(!done);
  if (!wanted && !done) setWanted(true);
  const box = useCallback(() => document.querySelector<HTMLElement>(`[data-choice="${CSS.escape(id)}"]`), [id]);

  // Its heading stays where it is, what's below glides to its new place, and the keyboard stays on its Close or Change.
  const before = useRef<{ height: number; scroll: number; focus: boolean }>(undefined);
  useLayoutEffect(() => {
    if (before.current === undefined) return;
    const { height, scroll, focus } = before.current;
    before.current = undefined;
    const el = box();
    if (!el) return;
    const to = el.offsetHeight;
    // A long choice closed from further down: go up to its heading, or you'd end up past it.
    const heading = el.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
    const end = wanted ? scroll : Math.max(0, Math.min(scroll, heading));
    const growing = Math.max(0, to - height);
    if (focus) el.querySelector<HTMLElement>('.cnt .link, :scope > .link')?.focus({ preventScroll: true });
    if (calm()) {
      if (end < scroll) scrollTo({ top: end, behavior: 'instant' });
      return holdScroll(end, growing)?.();
    }
    // The page stays long enough for where you were until the movement is over.
    let settle = holdScroll(scroll, growing);
    const glide = el.animate([height, to].map((h) => ({ height: `${h}px`, overflow: 'clip' })), { duration: 280, easing: 'cubic-bezier(.3, 0, .1, 1)' });
    if (end < scroll) {
      const follow = () => {
        const at = glide.effect?.getComputedTiming().progress ?? 1;
        scrollTo({ top: scroll + (end - scroll) * at, behavior: 'instant' });
        if (at < 1) requestAnimationFrame(follow);
        else settle = holdScroll(end, 0);
      };
      follow();
    }
    const finish = () => requestAnimationFrame(() => settle?.());
    glide.finished.then(finish, finish);
  }, [wanted, box]);

  const setOpen = useCallback(
    (open: boolean) => {
      const el = box();
      const at = document.activeElement;
      if (el) before.current = { height: el.offsetHeight, scroll: scrollY, focus: !at || at === document.body || el.contains(at) };
      setWanted(open);
    },
    [box],
  );

  // After a pick: closes if that was the last one, unless you're already busy in it again.
  const finished = useRef(done);
  useEffect(() => {
    finished.current = done;
  }, [done]);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const picked = useCallback(() => {
    stop.current?.();
    const cancel = new AbortController();
    const timer = setTimeout(() => {
      stop.current?.();
      if (finished.current) setOpen(false);
    }, LOOK_MS);
    stop.current = () => {
      clearTimeout(timer);
      cancel.abort();
    };
    box()?.addEventListener('pointerdown', () => stop.current?.(), { signal: cancel.signal });
  }, [box, setOpen]);

  useEffect(() => {
    const onFocus = (e: Event) => key.split('\n').includes((e as CustomEvent<string>).detail) && setWanted(true);
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  }, [key]);
  return [wanted || !done, setOpen, picked] as const;
}
