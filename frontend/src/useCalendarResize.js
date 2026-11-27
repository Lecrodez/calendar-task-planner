import { useEffect, useRef, useState } from 'react';
import { HOUR_HEIGHT, RESIZE_STEP, resizeEnd } from './calendar';

export function useCalendarResize(scroll, onResize) {
  const [draft, setDraft] = useState(null);
  const gesture = useRef(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function update(current) {
    const delta = current.y - current.startY + scroll.current.scrollTop - current.scrollTop;
    const minutes = Math.round(delta * 60 / HOUR_HEIGHT / RESIZE_STEP) * RESIZE_STEP;
    const end = resizeEnd(current.task, minutes);
    if (current.end !== end) {
      current.end = end;
      setDraft({ id: current.task.id, end_at: end });
    }
  }

  function scrollAtEdge() {
    const current = gesture.current;
    const viewport = scroll.current;
    if (!current || !viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const header = viewport.querySelector('.calendar-head');
    const top = bounds.top + (header?.offsetHeight || 0);
    const edge = 32;
    if (current.moved) {
      const before = viewport.scrollTop;
      if (current.y >= bounds.bottom - edge) viewport.scrollTop += 7;
      else if (current.y <= top + edge) viewport.scrollTop -= 7;
      if (before !== viewport.scrollTop) update(current);
    }
    frame.current = requestAnimationFrame(scrollAtEdge);
  }

  function start(task, event) {
    if (gesture.current || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    scroll.current.setPointerCapture(event.pointerId);
    gesture.current = {
      task, pointerId: event.pointerId, startY: event.clientY, y: event.clientY,
      scrollTop: scroll.current.scrollTop, end: task.end_at, moved: false,
    };
    frame.current = requestAnimationFrame(scrollAtEdge);
  }

  function move(event) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.y = event.clientY;
    current.moved ||= Math.abs(current.y - current.startY) >= 4;
    update(current);
  }

  function finish(event, save) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (save) move(event);
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    if (scroll.current.hasPointerCapture(event.pointerId)) scroll.current.releasePointerCapture(event.pointerId);

    if (!save || current.end === current.task.end_at) {
      setDraft(null);
      return;
    }
    onResize(current.task, current.end).finally(() => {
      setDraft((value) => value?.id === current.task.id && value.end_at === current.end ? null : value);
    });
  }

  function keyboard(task, event) {
    const minutes = event.key === 'ArrowDown' ? RESIZE_STEP : event.key === 'ArrowUp' ? -RESIZE_STEP : 0;
    if (!minutes) return;
    event.preventDefault();
    const end = resizeEnd(task, minutes);
    if (end !== task.end_at) onResize(task, end);
  }

  return {
    draft, start, keyboard,
    handlers: {
      onPointerMove: move,
      onPointerUp: (event) => finish(event, true),
      onPointerCancel: (event) => finish(event, false),
      onLostPointerCapture: (event) => finish(event, false),
    },
  };
}
