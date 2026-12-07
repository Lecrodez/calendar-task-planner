import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core';
import { CalendarDays, Check, ChevronLeft, ChevronRight, List, ListTodo, Menu, Palette, Plus } from 'lucide-react';
import { request } from './api';
import {
  atTime, capitalize, CATEGORIES, categoryFor, dayEvents, dayStart, durationOf, EVENT_MIN_HEIGHT, HOUR_HEIGHT,
  localDate, minuteOfDay, schedule, shiftDay, shortDate, timeLabel, timelineMinute, titleDate, weekday,
} from './calendar';
import { TaskDialog } from './TaskDialog';
import { PasteMenu, TaskActions, TaskSchedule } from './TaskActions';
import { CategoryColors, categoryStyle } from './CategoryColors';
import { useCalendarResize } from './useCalendarResize';

const compactQuery = '(max-width: 800px), (max-height: 630px)';
const minuteOffset = (minute) => minute * HOUR_HEIGHT / 60;

function pointerAnchor(event) {
  const { clientX, clientY } = event;
  return { left: clientX, right: clientX, top: clientY, bottom: clientY };
}

function visibleDropTargets(args) {
  const hits = pointerWithin(args);
  const y = args.pointerCoordinates?.y;
  if (y === undefined || hits.length === 0) return hits;
  const timeline = document.querySelector('.calendar-scroll:not([hidden])');
  const header = timeline?.querySelector('.calendar-head');
  const list = document.querySelector('.categories')?.getBoundingClientRect();
  return hits.filter(({ id }) => {
    if (String(id).startsWith('day:')) {
      return header && y >= header.getBoundingClientRect().bottom && y < timeline.getBoundingClientRect().bottom;
    }
    return list && y >= list.top && y < list.bottom;
  });
}

function useCompactLayout() {
  const [compact, setCompact] = useState(() => matchMedia(compactQuery).matches);
  useEffect(() => {
    const query = matchMedia(compactQuery);
    const update = () => setCompact(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return compact;
}

function TaskCard({ task, lane, label, style, colors, busy, selected, onOpen, onMenu, onComplete, resize }) {
  const drag = useDraggable({
    id: 'task:' + task.id + ':' + lane,
    data: { task },
    disabled: busy,
  });
  const calendarEvent = Boolean(style);

  function stopDrag(event) {
    event.stopPropagation();
  }

  return (
    <article ref={drag.setNodeRef} style={{ ...style, ...categoryStyle(task.category, colors) }} data-task={task.id}
      className={'task-card ' + (calendarEvent ? 'calendar-event ' : '') + (resize ? 'can-resize ' : '') +
        (task.completed ? 'is-complete ' : '') + (selected ? 'is-selected ' : '') + (drag.isDragging ? 'is-dragging' : '')}
      data-tone={categoryFor(task.category).color} {...drag.listeners}
      onContextMenu={(event) => {
        event.preventDefault();
        if (busy || drag.isDragging) return;
        event.currentTarget.querySelector('.task-open')?.focus({ preventScroll: true });
        const { clientX, clientY } = event;
        onMenu(task.id, event.button === 2 || clientX || clientY ? pointerAnchor(event) : event.currentTarget);
      }}
      onKeyDown={(event) => {
        if ((event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) && !busy) {
          event.preventDefault();
          onMenu(task.id, event.currentTarget);
        }
      }}>
      <button type="button" className="task-open" disabled={busy}
        onClick={(event) => onOpen(task.id, event.currentTarget.closest('.task-card'))} title={label ? task.title + ' · ' + label : task.title}>
        <span className="task-name">{task.title}</span>
        {label && <span className="event-time">{calendarEvent
          ? <>{label.slice(0, 5)}<span className="event-until">{label.slice(5)}</span></>
          : label}</span>}
      </button>
      <div className="task-controls" onMouseDown={stopDrag} onTouchStart={stopDrag}>
        <button type="button" className="task-check" disabled={busy} aria-pressed={task.completed}
          aria-label={task.completed ? 'Вернуть в работу: ' + task.title : 'Выполнить: ' + task.title} onClick={() => onComplete(task)}>
          {task.completed && <Check size={12} strokeWidth={3} aria-hidden="true" />}
        </button>
        <button type="button" className="task-more" disabled={busy} aria-label={'Действия: ' + task.title}
          title="Действия с задачей" onClick={(event) => onMenu(task.id, event.currentTarget.closest('.task-card'))}>
          <Menu size={14} aria-hidden="true" />
        </button>
      </div>
      {resize && <button type="button" className="task-resize" disabled={busy}
        title="Потяни нижний край или используй ↑ и ↓" aria-label={'Изменить длительность: ' + task.title}
        aria-keyshortcuts="ArrowUp ArrowDown" onMouseDown={stopDrag} onTouchStart={stopDrag}
        onPointerDown={(event) => resize.start(task, event)} onKeyDown={(event) => resize.keyboard(task, event)} />}
    </article>
  );
}

function TaskZone({ category, tasks, colors, busy, selectedId, onOpen, onMenu, onComplete, onPasteMenu, loading }) {
  const drop = useDroppable({ id: 'zone:' + category.key, data: { kind: 'zone', category: category.key } });
  const cards = tasks.map((task) => <TaskCard key={task.id} task={task} lane="list" colors={colors}
    busy={busy.has(task.id)} selected={task.id === selectedId} onOpen={onOpen} onMenu={onMenu} onComplete={onComplete} />);

  return (
    <section ref={drop.setNodeRef} className={'category' + (drop.isOver ? ' drop-active' : '')}
      data-tone={category.color} data-zone={category.key || 'inbox'} aria-label={category.title} style={categoryStyle(category.key, colors)}
      onContextMenu={(event) => {
        if (event.defaultPrevented || event.target.closest('.task-card') || !onPasteMenu) return;
        event.preventDefault();
        onPasteMenu(pointerAnchor(event), { category: category.key }, category.title);
      }}>
      <div className="category-heading">
        <span className="category-dot" /><h3>{category.title}</h3><span className="counter" aria-label={tasks.length + ' задач'}>{tasks.length}</span>
      </div>
      <div className="task-list" tabIndex={cards.length ? 0 : undefined}
        aria-label={cards.length ? 'Карточки: ' + category.title : undefined} role={cards.length ? 'region' : undefined}>
        {cards.length ? cards : <p className="empty-category">{loading ? 'Загрузка…' : 'Нет задач'}</p>}
      </div>
    </section>
  );
}

function CalendarDay({ day, events, colors, busy, selectedId, onOpen, onMenu, onComplete, onCreate,
  onPasteMenu, preview, now, resize }) {
  const key = localDate(day);
  const drop = useDroppable({ id: 'day:' + key, data: { kind: 'day', date: key } });
  const isToday = key === localDate(now);
  const nowAt = minuteOfDay(now);

  return (
    <div ref={drop.setNodeRef} id={'day-' + key} className={'day-column' + (drop.isOver ? ' day-target' : '')}
      data-day={key} aria-label={titleDate.format(day)}
      onClick={(event) => {
        if (event.target !== event.currentTarget || event.button !== 0 || !onCreate) return;
        const minutes = timelineMinute(event.clientY - event.currentTarget.getBoundingClientRect().top);
        onCreate(key, minutes, pointerAnchor(event));
      }}
      onContextMenu={(event) => {
        if (event.defaultPrevented || event.target !== event.currentTarget || !onPasteMenu) return;
        event.preventDefault();
        const minutes = timelineMinute(event.clientY - event.currentTarget.getBoundingClientRect().top);
        onPasteMenu(pointerAnchor(event), { date: key, minutes }, shortDate.format(day) + ', ' + timeLabel(minutes));
      }}>
      {isToday && <span className="now-marker" aria-hidden="true" style={{ top: minuteOffset(nowAt) }} />}
      {events.map(({ task, from, to, layoutFrom, label, lane, columns, endsHere }) => <TaskCard key={task.id}
        task={task} lane={key} label={label} colors={colors} busy={busy.has(task.id)} selected={task.id === selectedId} onOpen={onOpen} onMenu={onMenu}
        onComplete={onComplete} resize={endsHere ? resize : undefined}
        style={{ top: minuteOffset(layoutFrom) + 1, height: Math.max(EVENT_MIN_HEIGHT, minuteOffset(to - from) - 2),
          left: `calc(${lane * 100 / columns}% + 2px)`, width: `calc(${100 / columns}% ${lane < columns - 1 ? '+ 5px' : '- 4px'})` }} />)}
      {preview?.date === key && <span className="time-drop-preview" style={{ top: minuteOffset(preview.minutes) }}>
        {timeLabel(preview.minutes)}
      </span>}
    </div>
  );
}

function Agenda({ days, tasks, colors, busy, selectedId, onOpen, onMenu, onComplete }) {
  const events = days.flatMap((day) => dayEvents(tasks, day).map((event) => ({ ...event, day })));
  return <div className="agenda" tabIndex={0} role="region" aria-label="Задачи по времени">
    <div className="task-list">
      {events.map(({ task, label, day }) => (
        <TaskCard key={localDate(day) + task.id} task={task} lane={'agenda:' + localDate(day)} label={shortDate.format(day) + ', ' + label}
          colors={colors} busy={busy.has(task.id)} selected={task.id === selectedId} onOpen={onOpen} onMenu={onMenu} onComplete={onComplete} />
      ))}
      {!events.length && <p className="empty-category">На эти даты нет задач</p>}
    </div>
  </div>;
}

function Calendar({ days, now, tasks, colors, busy, selectedId, preview, onOpen, onMenu, onComplete,
  onCreate, onPasteMenu, onResize, setDay, focus, focusTime, hidden }) {
  const timeline = useRef(null);
  const appliedFocus = useRef(null);
  const resize = useCalendarResize(timeline, onResize);
  const [agenda, setAgenda] = useState(false);
  useLayoutEffect(() => {
    if (hidden || agenda || appliedFocus.current === focus) return;
    timeline.current.scrollTop = minuteOffset(focus.minute);
    appliedFocus.current = focus;
  }, [agenda, focus, hidden]);
  const visibleTasks = resize.draft
    ? tasks.map((task) => task.id === resize.draft.id ? { ...task, end_at: resize.draft.end_at } : task)
    : tasks;
  const periods = days.map((day) => dayEvents(visibleTasks, day));
  const columns = periods.map((events) => {
    const lanes = events.reduce((max, event) => Math.max(max, event.columns), 1);
    return `minmax(${Math.max(112, lanes * 62)}px, 1fr)`;
  });

  return (
    <section className="panel calendar" aria-labelledby="calendar-heading" hidden={hidden}
      style={{ '--day-columns': columns.join(' '), '--hour': HOUR_HEIGHT + 'px' }}>
      <header className="calendar-toolbar">
        <div className="pane-title"><CalendarDays size={18} aria-hidden="true" /><h2 id="calendar-heading">Календарь</h2></div>
        <nav className="calendar-nav" aria-label="Период календаря">
          <button className="button quiet icon-only" type="button" aria-label="Предыдущие даты"
            onClick={() => setDay(shiftDay(days[0], -days.length))}><ChevronLeft size={18} aria-hidden="true" /></button>
          <button className="button quiet today-button" type="button" onClick={() => {
            const today = new Date();
            setDay(dayStart(today));
            focusTime(minuteOfDay(today) - 60);
          }}>Сегодня</button>
          <button className="button quiet icon-only" type="button" aria-label="Следующие даты"
            onClick={() => setDay(shiftDay(days[0], days.length))}><ChevronRight size={18} aria-hidden="true" /></button>
        </nav>
      </header>
      <div className="calendar-options">
        <span className="muted">{days.length === 1 ? shortDate.format(days[0]) : shortDate.format(days[0]) + ' — ' + shortDate.format(days.at(-1))}</span>
        <button type="button" className="button quiet" aria-pressed={agenda} onClick={() => setAgenda(!agenda)}>
          <List size={15} aria-hidden="true" /> Список
        </button>
      </div>
      <div className={'calendar-scroll' + (resize.draft ? ' is-resizing' : '')} ref={timeline} hidden={agenda}
        tabIndex={0} role="region" aria-label="Расписание по часам" {...resize.handlers}>
        <div className="calendar-head">
        <span aria-hidden="true" />
          {days.map((day) => {
            const today = localDate(day) === localDate(now);
            return <div className={'day-heading' + (today ? ' is-today' : '')} key={localDate(day)} aria-current={today ? 'date' : undefined}>
              <strong>{shortDate.format(day)}</strong> <span>{capitalize(weekday.format(day))}</span>
            </div>;
          })}
        </div>
        <div className="calendar-body">
          <div className="hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, hour) => <span key={hour} style={{ top: hour * HOUR_HEIGHT }}>{timeLabel(hour * 60)}</span>)}
          </div>
          {days.map((day, index) => <CalendarDay key={localDate(day)} day={day} events={periods[index]} colors={colors} busy={busy}
            selectedId={selectedId} onOpen={onOpen} onMenu={onMenu} onComplete={onComplete} onCreate={onCreate}
            onPasteMenu={onPasteMenu}
            preview={preview} now={now} resize={resize} />)}
        </div>
      </div>
      {agenda && <Agenda key={localDate(days[0])} days={days} tasks={tasks} colors={colors} busy={busy} selectedId={selectedId} onOpen={onOpen} onMenu={onMenu} onComplete={onComplete} />}
    </section>
  );
}

export function Planner({ token, onExpired }) {
  const [tasks, setTasks] = useState([]);
  const [now, setNow] = useState(new Date());
  const [firstDay, setFirstDay] = useState(() => dayStart(new Date()));
  const [focus, setFocus] = useState({ minute: 8 * 60 });
  const [view, setView] = useState('calendar');
  const compact = useCompactLayout();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(new Set());
  const busyRef = useRef(new Set());
  const [popup, setPopup] = useState(null);
  const [clipboard, setClipboard] = useState(null);
  const [colorsDialog, setColorsDialog] = useState(false);
  const [colors, setColors] = useState({});
  const [colorLoad, setColorLoad] = useState({ pending: true, error: '' });
  const [activeTask, setActiveTask] = useState(null);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const point = useRef(null);
  const dragOffset = useRef(0);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const days = compact ? [firstDay] : [firstDay, shiftDay(firstDay, 1), shiftDay(firstDay, 2)];
  const selected = popup?.id ? tasks.find((task) => task.id === popup.id) : null;
  const closePopup = () => setPopup((current) => current === popup ? null : current);

  const call = useCallback(async (path, options = {}) => {
    try {
      return await request(path, { ...options, token });
    } catch (failure) {
      if (failure.status === 401) onExpired(token);
      throw failure;
    }
  }, [token, onExpired]);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setLoadError('');
    try {
      setTasks(await call('/tasks', { signal }));
    } catch (failure) {
      if (failure.name !== 'AbortError') setLoadError(failure.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [call]);

  const loadColors = useCallback(async (signal) => {
    setColorLoad({ pending: true, error: '' });
    try {
      const saved = await call('/me/category-colors', { signal });
      if (signal?.aborted) return;
      setColors(saved);
      setColorLoad({ pending: false, error: '' });
    } catch (failure) {
      if (!signal?.aborted) setColorLoad({ pending: false, error: failure.message });
    }
  }, [call]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    loadColors(controller.signal);
    return () => controller.abort();
  }, [load, loadColors]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    const track = (event) => {
      const cursor = event.touches?.[0] || event;
      point.current = { x: cursor.clientX, y: cursor.clientY };
    };
    window.addEventListener('pointermove', track, { capture: true, passive: true });
    window.addEventListener('touchmove', track, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointermove', track, true);
      window.removeEventListener('touchmove', track, true);
      clearInterval(timer);
      clearTimeout(toastTimer.current);
    };
  }, []);

  function notify(message) {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(''), 4200);
  }

  async function saveColors(patch) {
    await call('/me/category-colors', { method: 'PATCH', body: patch });
    setColors((current) => {
      const next = { ...current };
      for (const [category, color] of Object.entries(patch)) {
        if (color === null) delete next[category];
        else next[category] = color;
      }
      return next;
    });
    notify('Цвета сохранены');
  }

  function upsert(updated) {
    setTasks((previous) => previous.some((task) => task.id === updated.id)
      ? previous.map((task) => task.id === updated.id ? updated : task)
      : [...previous, updated]);
    return updated;
  }

  async function withTask(id, action) {
    if (busyRef.current.has(id)) return;
    busyRef.current.add(id);
    setBusy(new Set(busyRef.current));
    try {
      await action();
    } finally {
      busyRef.current.delete(id);
      setBusy(new Set(busyRef.current));
    }
  }

  function taskChange(id, suffix, method, body) {
    return call('/tasks/' + id + suffix, { method, body }).then(upsert);
  }

  function complete(task) {
    withTask(task.id, async () => {
      await taskChange(task.id, '', 'PATCH', { completed: !task.completed });
    }).catch((failure) => notify(failure.message));
  }

  function resizeTask(task, endAt) {
    return withTask(task.id, async () => {
      await taskChange(task.id, '/schedule', 'PATCH', { start_at: task.start_at, end_at: endAt });
      notify('Длительность обновлена');
    }).catch((failure) => notify(failure.message));
  }

  function focusTime(minute) {
    setFocus({ minute: Math.max(0, minute) });
  }

  function showScheduled(startAt) {
    const begins = new Date(startAt);
    const date = dayStart(begins);
    if (date < firstDay || date >= shiftDay(firstDay, days.length)) setFirstDay(date);
    focusTime(minuteOfDay(begins) - 30);
    setView('calendar');
  }

  async function saveDetails(details, interval) {
    if (popup.mode === 'edit') {
      const detailsChanged = Object.keys(details).length > 0;
      if (!detailsChanged && !interval) return;
      await withTask(selected.id, async () => {
        if (detailsChanged) await taskChange(selected.id, '/details', 'PATCH', details);
        if (interval) await taskChange(selected.id, '/schedule', 'PATCH', interval);
      });
      if (interval) showScheduled(interval.start_at);
      notify('Задача обновлена');
      return;
    }
    const body = { category: '', ...details, ...interval };
    upsert(await call('/tasks', { method: 'POST', body }));
    if (popup.mode === 'copy') return;
    if (body.start_at) showScheduled(body.start_at);
    else if (compact) setView('tasks');
    notify('Задача создана');
  }

  function copiesCreated(count, firstStart) {
    if (firstStart) showScheduled(firstStart);
    else if (compact) setView('tasks');
    notify(count === 1 ? 'Копия создана' : 'Создано копий: ' + count);
  }

  function copyTask(task) {
    setClipboard({
      title: task.title, description: task.description, category: task.category, duration: durationOf(task),
    });
    notify('Задача скопирована');
  }

  async function pasteTask(destination) {
    if (!clipboard) return;
    try {
      const start = destination.startAt ? new Date(destination.startAt)
        : destination.date ? atTime(destination.date, timeLabel(destination.minutes)) : null;
      const body = {
        title: clipboard.title,
        description: clipboard.description,
        category: destination.category ?? clipboard.category,
        ...(start && schedule(start, clipboard.duration)),
      };
      upsert(await call('/tasks', { method: 'POST', body }));
      if (start) showScheduled(body.start_at);
      else if (compact) setView('tasks');
      notify('Задача вставлена');
    } catch (failure) {
      notify(failure.message);
    }
  }

  function createAtTime(date, minutes, anchor) {
    try {
      setPopup({ mode: 'new', startAt: atTime(date, timeLabel(minutes)).toISOString(), anchor });
    } catch (failure) {
      notify(failure.message);
    }
  }

  function updateSchedule(task, interval) {
    return withTask(task.id, async () => {
      await taskChange(task.id, '/schedule', 'PATCH', interval);
      showScheduled(interval.start_at);
      notify('Расписание обновлено');
    });
  }

  function remove(task) {
    return withTask(task.id, async () => {
      await call('/tasks/' + task.id, { method: 'DELETE' });
      setTasks((previous) => previous.filter((item) => item.id !== task.id));
      notify('Задача удалена');
    });
  }

  function dayMinutes(date, event) {
    const column = document.getElementById('day-' + date);
    if (!column) return 0;
    const y = point.current?.y ?? ((event.activatorEvent.touches?.[0] || event.activatorEvent).clientY + event.delta.y);
    return timelineMinute(y - dragOffset.current - column.getBoundingClientRect().top);
  }

  function showDrop(event) {
    const target = event.over?.data.current;
    if (target?.kind !== 'day') {
      setPreview(null);
      return;
    }
    const minutes = dayMinutes(target.date, event);
    setPreview((old) => old?.date === target.date && old.minutes === minutes ? old : { date: target.date, minutes });
  }

  function endDrag(event) {
    setActiveTask(null);
    setPreview(null);
    const target = event.over?.data.current;
    const dragged = event.active.data.current?.task;
    const task = dragged && tasks.find((item) => item.id === dragged.id);
    if (!task || !target) return;
    if (target.kind === 'zone' && task.category === target.category && !task.start_at) return;

    withTask(task.id, async () => {
      if (target.kind === 'day') {
        const minutes = dayMinutes(target.date, event);
        const start = atTime(target.date, timeLabel(minutes));
        await taskChange(task.id, '/schedule', 'PATCH', schedule(start, durationOf(task)));
        notify('Задача в календаре • ' + timeLabel(minutes));
        return;
      }
      if (task.category !== target.category) {
        await taskChange(task.id, '/category', 'PATCH', { category: target.category });
      }
      if (task.start_at) await taskChange(task.id, '/schedule', 'DELETE');
      notify(target.category ? 'Категория обновлена' : 'Задача во входящих');
    }).catch((failure) => notify(failure.message));
  }

  const unscheduled = tasks.filter((task) => !task.start_at || !task.end_at);
  const dropProps = {
    colors, busy, selectedId: popup?.id, onComplete: complete,
    onOpen: (id, anchor) => setPopup({ mode: 'edit', id, anchor }),
    onMenu: (id, anchor) => setPopup({ mode: 'menu', id, anchor }),
    onPasteMenu: loading ? undefined : (anchor, destination, title) => setPopup({ mode: 'paste', anchor, destination, title }),
  };

  return (
    <main className="shell planner">
      <div className="page-title"><div className="workspace-title">
        <h1>Планировщик</h1>
        <time dateTime={localDate(now)}>{capitalize(titleDate.format(now))}</time>
      </div>
        <button type="button" className="button primary" disabled={loading} onClick={(event) => setPopup({ mode: 'new', anchor: event.currentTarget })}>
          <Plus size={17} aria-hidden="true" /> Создать задачу
        </button>
      </div>
      {compact && <nav className="view-switch switcher" aria-label="Разделы планировщика">
        <button type="button" aria-pressed={view === 'tasks'} onClick={() => setView('tasks')}>Задачи</button>
        <button type="button" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Календарь</button>
      </nav>}
      {loadError && <div className="notice" role="alert">
        <span>{loadError}</span><button type="button" className="button quiet" onClick={() => load()}>Повторить</button>
      </div>}
      <DndContext sensors={sensors} collisionDetection={visibleDropTargets} onDragStart={(event) => {
        const cursor = event.activatorEvent.touches?.[0] || event.activatorEvent;
        const originalCard = event.activatorEvent.target.closest('.calendar-event');
        dragOffset.current = originalCard ? Math.max(0, cursor.clientY - originalCard.getBoundingClientRect().top) : 0;
        point.current = { x: cursor.clientX, y: cursor.clientY };
        setPopup(null);
        setActiveTask(event.active.data.current?.task);
      }} onDragMove={showDrop} onDragOver={showDrop} onDragCancel={() => {
        setActiveTask(null); setPreview(null);
      }} onDragEnd={endDrag}>
        <div className="board" aria-busy={loading}>
          <aside className="panel sidebar" aria-label="Список задач" hidden={compact && view !== 'tasks'}>
              <div className="section-heading">
                <div className="pane-title"><ListTodo size={18} aria-hidden="true" /><h2>Задачи</h2></div>
                <button type="button" className="button quiet icon-only colors-button" aria-label="Цвета категорий"
                  title="Цвета категорий" onClick={() => setColorsDialog(true)}><Palette size={17} aria-hidden="true" /></button>
              </div>
              <div className="categories" tabIndex={0} role="region" aria-label="Карточки задач">
                <TaskZone category={CATEGORIES[0]} tasks={unscheduled.filter((task) => !task.category)}
                  loading={loading} {...dropProps} />
                <div className="priority-matrix" role="group" aria-label="Матрица приоритетов">
                  {CATEGORIES.slice(1).map((item) => <TaskZone key={item.key} category={item}
                    tasks={unscheduled.filter((task) => task.category === item.key)} loading={loading} {...dropProps} />)}
                </div>
              </div>
          </aside>
          <Calendar days={days} now={now} tasks={tasks} preview={preview} hidden={compact && view !== 'calendar'}
            setDay={setFirstDay} focus={focus} focusTime={focusTime} onResize={resizeTask}
            onCreate={loading || activeTask ? undefined : createAtTime} {...dropProps} />
        </div>
        <DragOverlay dropAnimation={null}>
          {activeTask && <div className="drag-ghost" data-tone={categoryFor(activeTask.category).color}
            style={categoryStyle(activeTask.category, colors)}>
            <span>{activeTask.title}</span>
          </div>}
        </DragOverlay>
      </DndContext>
      {popup?.mode === 'paste' && <PasteMenu anchor={popup.anchor} title={popup.title} canPaste={Boolean(clipboard)}
        onClose={closePopup} onPaste={() => { closePopup(); pasteTask(popup.destination); }} />}
      {popup?.mode === 'menu' && selected && <TaskActions key={'menu-' + selected.id} task={selected} colors={colors}
        anchor={popup.anchor} canPaste={Boolean(clipboard)} onClose={closePopup}
        onCopy={() => copyTask(selected)}
        onPaste={() => pasteTask(selected.start_at ? { startAt: selected.start_at } : { category: selected.category })}
        onEdit={() => setPopup({ ...popup, mode: 'edit' })}
        onDuplicate={() => setPopup({ ...popup, mode: 'copy' })}
        onSchedule={() => setPopup({ ...popup, mode: 'schedule' })}
        onComplete={() => complete(selected)}
        onCategory={(category) => {
          if (category === selected.category) return;
          withTask(selected.id, () => taskChange(selected.id, '/category', 'PATCH', { category }))
            .catch((failure) => notify(failure.message));
        }}
        onUnschedule={() => withTask(selected.id, async () => {
          await taskChange(selected.id, '/schedule', 'DELETE');
          setView('tasks');
          notify('Задача убрана из календаря');
        }).catch((failure) => notify(failure.message))}
        onRemove={() => remove(selected).catch((failure) => notify(failure.message))} />}
      {popup?.mode === 'schedule' && selected && <TaskSchedule key={'schedule-' + selected.id} day={firstDay}
        anchor={popup.anchor} onClose={closePopup} onSave={(interval) => updateSchedule(selected, interval)} />}
      {(popup?.mode === 'new' || (selected && (popup?.mode === 'edit' || popup?.mode === 'copy'))) &&
        <TaskDialog key={popup.mode + '-' + (popup.id ?? popup.startAt)} anchor={popup.anchor} startAt={popup.startAt} day={firstDay}
          task={popup.mode === 'edit' ? selected : null} copyOf={popup.mode === 'copy' ? selected : null}
          onClose={closePopup} onSave={saveDetails} onCopiesCreated={copiesCreated} />}
      {colorsDialog && <CategoryColors colors={colors} loading={colorLoad.pending} loadError={colorLoad.error}
        onRetry={() => loadColors()} onApply={saveColors} onClose={() => setColorsDialog(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
