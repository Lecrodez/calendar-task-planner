import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const GUTTER = 12;

export function TaskPopover({ anchor, children, className = '', label, onClose }) {
  const panel = useRef(null);
  const close = useRef(onClose);

  useLayoutEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const node = panel.current;
    const previousFocus = document.activeElement;

    function position() {
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft || 0;
      const top = viewport?.offsetTop || 0;
      const width = viewport?.width || window.innerWidth;
      const height = viewport?.height || window.innerHeight;
      node.style.maxHeight = Math.max(0, height - GUTTER * 2) + 'px';
      const box = node.getBoundingClientRect();
      let x = left + (width - box.width) / 2;
      let y = top + (height - box.height) / 2;
      if (anchor) {
        const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
        x = rect.right + GUTTER;
        y = rect.top;
        if (x + box.width > left + width - GUTTER) x = rect.left - box.width - GUTTER;
        if (x < left + GUTTER) {
          x = rect.left;
          y = rect.bottom + GUTTER;
          if (y + box.height > top + height - GUTTER) y = rect.top - box.height - GUTTER;
        }
      }
      node.style.left = Math.max(left + GUTTER, Math.min(x, left + width - box.width - GUTTER)) + 'px';
      node.style.top = Math.max(top + GUTTER, Math.min(y, top + height - box.height - GUTTER)) + 'px';
    }

    function outside(event) {
      if (!node.contains(event.target)) close.current();
    }

    function escape(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close.current();
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    }

    const viewport = window.visualViewport;
    const observer = new ResizeObserver(position);
    observer.observe(node);
    position();
    node.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [anchor]);

  return createPortal(
    <div ref={panel} className={'panel task-popover ' + className} role="dialog" aria-label={label}>{children}</div>,
    document.querySelector('#root'),
  );
}
