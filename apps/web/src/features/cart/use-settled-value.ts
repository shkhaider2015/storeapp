import { useCallback, useEffect, useRef, useState } from 'react';

/** Long enough to click a stepper several times, short enough not to be noticed. */
const SETTLE_MS = 400;

/**
 * A value that changes at once on the page and is saved when it stops changing. After
 * saving, or failing to, it shows `saved` again. What is still waiting when the component
 * goes away is saved then.
 */
export function useSettledValue(
  saved: number,
  save: (value: number) => Promise<unknown>,
): [value: number, change: (value: number) => void] {
  const [draft, setDraft] = useState<number | null>(null);
  const latestSave = useRef(save);
  useEffect(() => {
    latestSave.current = save;
  });
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; value: number } | null>(null);

  const flush = useCallback(async () => {
    const current = waiting.current;
    if (!current) return;
    clearTimeout(current.timer);
    waiting.current = null;
    await latestSave.current(current.value).catch(() => undefined);
    // Keep a newer value that was chosen meanwhile.
    setDraft((now) => (now === current.value ? null : now));
  }, []);

  const change = useCallback(
    (value: number) => {
      if (waiting.current) clearTimeout(waiting.current.timer);
      waiting.current = { value, timer: setTimeout(() => void flush(), SETTLE_MS) };
      setDraft(value);
    },
    [flush],
  );

  useEffect(() => () => void flush(), [flush]);

  return [draft ?? saved, change];
}
