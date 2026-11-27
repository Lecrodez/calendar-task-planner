import { useEffect, useRef, useState } from 'react';
import { HOUR_HEIGHT, RESIZE_STEP, resizeEnd } from './calendar';

export function useCalendarResize(timeline, onResize) {
  const [draft, setDraft] = useState(null);
  const gesture = useRef(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function update(current) {
    const delta = current.y - current.startY + timeline.current.scrollTop - current.scrollTop;
    const minutes = Math.round(delta * 60 / HOUR_HEIGHT / RESIZE_STEP) * RESIZE_STEP;
    const end = resizeEnd(current.task, minutes);
    if (current.end !== end) {
      current.end = end;
      setDraft({ id: current.task.id, end_at: end });
    }
  }

  function scrollAtEdge() {
    const current = gesture.current;
    const viewport = timeline.current;
    if (!current || !viewport) return;
    if (Math.abs(current.y - current.startY) >= 4) {
      const bounds = viewport.getBoundingClientRect();
      const headerBottom = viewport.querySelector('.calendar-head').getBoundingClientRect().bottom;
      const before = viewport.scrollTop;
      if (current.y >= bounds.bottom - 28) viewport.scrollTop += 7;
      else if (current.y <= headerBottom + 28) viewport.scrollTop -= 7;
      if (viewport.scrollTop !== before) update(current);
    }
    frame.current = requestAnimationFrame(scrollAtEdge);
  }

  function start(task, event) {
    if (gesture.current || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    timeline.current.setPointerCapture(event.pointerId);
    gesture.current = {
      task, pointerId: event.pointerId, startY: event.clientY, y: event.clientY,
      scrollTop: timeline.current.scrollTop, end: task.end_at,
    };
    frame.current = requestAnimationFrame(scrollAtEdge);
  }

  function move(event) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.y = event.clientY;
    update(current);
  }

  function finish(event, save) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (save) move(event);
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    if (timeline.current.hasPointerCapture(event.pointerId)) timeline.current.releasePointerCapture(event.pointerId);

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
