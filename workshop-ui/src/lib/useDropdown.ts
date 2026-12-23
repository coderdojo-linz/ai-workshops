import { useEffect, useRef, useState } from 'react';

/** Menu that opens on hover or click. It closes when the mouse leaves it or on a click or tap outside. */
export function useDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const open = () => setIsOpen(true);
  const close = () => setIsOpen(false);

  // Touch devices send no reliable mouse leave event
  useEffect(() => {
    if (!isOpen) return;
    const closeIfOutside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', closeIfOutside);
    return () => document.removeEventListener('pointerdown', closeIfOutside);
  }, [isOpen]);

  return { isOpen, open, close, ref };
}
