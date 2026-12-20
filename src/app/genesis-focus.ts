/** Preserve keyboard focus when a periodically rendered panel replaces its controls. */
export function rememberFocus(root: HTMLElement): () => void {
  const active = document.activeElement as HTMLElement | null;
  const key = active?.dataset.focusKey;
  if (!key || !root.contains(active)) return () => undefined;
  return () => {
    if (active.isConnected) return;
    const replacement = Array.from(root.querySelectorAll<HTMLElement>('[data-focus-key]')).find(
      (node) => node.dataset.focusKey === key && node.getClientRects().length > 0,
    );
    replacement?.focus({ preventScroll: true });
  };
}
