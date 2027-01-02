import { useEffect, useState } from 'react';

const MOVES = ['scroll', 'wheel', 'touchmove', 'keydown', 'pointerdown'];
let hasMoved = false;

/** For a visitor who comes back to further down */
export const countAsMoved = () => {
  document.documentElement.dataset.moved = '';
  window.dispatchEvent(new Event('scroll'));
};

/** Whether the visitor has done anything yet. Until then a page asks for no more than it was opened with. */
export const useHasMoved = () => {
  const [moved, setMoved] = useState(hasMoved);

  useEffect(() => {
    if (moved) return;
    const onMove = () => {
      hasMoved = true;
      setMoved(true);
    };
    // index.html listens from the start
    if ('moved' in document.documentElement.dataset) return onMove();
    MOVES.forEach((type) => window.addEventListener(type, onMove, { passive: true }));
    return () => MOVES.forEach((type) => window.removeEventListener(type, onMove));
  }, [moved]);

  return moved;
};
