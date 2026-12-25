import { useCallback, useEffect, useState } from 'react';
import { closedChoices } from './choiceProgress';

/**
 * Whether a choice is open. One rule for all of them: a choice is open, and nothing closes it but its own Close link,
 * which it has once it's finished. Change, a to-do jump or becoming unfinished (a level-up adds a pick) opens it again.
 */
export function useOpen(done: boolean, ids: string[]) {
  const key = ids.join('\n');
  const [id] = ids;
  const [closed, setClosed] = useState(() => closedChoices.has(id));
  if (closed && !done) setClosed(false);
  useEffect(() => {
    if (!done) closedChoices.delete(id);
  }, [done, id]);
  const setOpen = useCallback(
    (open: boolean) => {
      if (open) closedChoices.delete(id);
      else closedChoices.add(id);
      setClosed(!open);
    },
    [id],
  );
  useEffect(() => {
    const onFocus = (e: Event) => key.split('\n').includes((e as CustomEvent<string>).detail) && setOpen(true);
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  }, [key, setOpen]);
  return [!closed || !done, setOpen] as const;
}
