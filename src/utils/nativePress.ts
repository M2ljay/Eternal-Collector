/**
 * The two dependency-free halves of the Windows look (`nativeLook.tsx` re-exports both): whether the page is drawn in
 * Core's Windows look, and the press de-duplication every Focusable control on it uses. Kept apart from Steam's class
 * maps so the Quick Access panel can use them without resolving those maps.
 */

export function nativeLook(): boolean {
  return navigator.userAgent.includes("Windows");
}

const nativePressAt = new WeakMap<object, number>();

/** Wrap `fn` so presses sharing `key` (or `fn` itself) within 500ms run it only once. */
export function pressOnce<A extends unknown[]>(
  fn: ((...args: A) => unknown) | undefined,
  key: object | null | undefined,
): (...args: A) => unknown {
  const k: object | null | undefined = key || fn;
  return (...args: A) => {
    if (!k) return fn?.(...args);
    const now = Date.now();
    if (now - (nativePressAt.get(k) || 0) < 500) return;
    nativePressAt.set(k, now);
    return fn?.(...args);
  };
}
