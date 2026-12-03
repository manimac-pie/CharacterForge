/** Scrolls to a choice (opening a collapsed choice or timeline row first) and flashes it. */
export function focusChoice(specId: string) {
  window.dispatchEvent(new CustomEvent('cf-focus', { detail: specId }));
  setTimeout(() => {
    const el = document.querySelector(`[data-choice="${CSS.escape(specId)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('focus-flash');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('focus-flash');
  }, 80);
}
