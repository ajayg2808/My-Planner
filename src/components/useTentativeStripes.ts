import { useEffect, type RefObject } from 'react';
import { tentativeEntryStyle } from '../domain/color';

export function useTentativeStripes(root: RefObject<HTMLElement>): void {
  useEffect(() => {
    const cells = root.current?.querySelectorAll<HTMLElement>('[data-stripe-color]');
    if (!cells?.length) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cell = entry.target as HTMLElement;
        const { width, height } = entry.contentRect;
        if (width <= 0 || height <= 0) continue;
        const style = tentativeEntryStyle(cell.dataset.stripeColor!, cell.classList.contains('is-half'), cell.dataset.stripeSecondary, width, height);
        cell.style.background = style.background;
      }
    });
    cells.forEach((cell) => observer.observe(cell));
    return () => observer.disconnect();
  });
}