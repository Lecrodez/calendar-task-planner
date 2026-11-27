import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core';
import { CalendarDays, Check, GripVertical, Inbox, Layers3, Palette, Plus } from 'lucide-react';
import { request } from './api';
import {
  atTime, capitalize, CATEGORIES, categoryFor, DAY_MINUTES, dayEvents, dayStart, durationOf, HOUR_HEIGHT,
  localDate, minuteOfDay, schedule, shiftDay, shortDate, timeLabel, titleDate, weekday, zoneLabel,
} from './calendar';
import { TaskDialog } from './TaskDialog';
import { CategoryColors, categoryStyle } from './CategoryColors';
import { useCalendarResize } from './useCalendarResize';

function visibleDropTargets(arguments_) {
  const hits = pointerWithin(arguments_);
  const y = arguments_.pointerCoordinates?.y;
  if (y === undefined || !hits.some(({ id }) => String(id).startsWith('day:'))) return hits;
  const header = document.querySelector('.calendar-head')?.getBoundingClientRect();
  const scroll = document.querySelector('.calendar-scroll')?.getBoundingClientRect();
  return hits.filter(({ id }) => !String(id).startsWith('day:') || (header && scroll && y >= header.bottom && y < scroll.bottom));
}

function TaskCard({ task, lane, label, style, colors, busy, onOpen, onComplete, resize }) {
  const drag = useDraggable({
    id: 'task:' + task.id + ':' + lane,
    data: { task },
    disabled: busy,
  });
  const event = lane !== 'list';

  return (
    <article ref={drag.setNodeRef} style={{ ...style, ...categoryStyle(task.category, colors) }} data-task={task.id}
      className={'task-card ' + (event ? 'calendar-event ' : '') + (resize ? 'can-resize ' : '') +
        (task.completed ? 'is-complete ' : '') + (drag.isDragging ? 'is-dragging' : '')}
      data-tone={categoryFor(task.category).color}>
      <button type="button" className="task-grip" aria-label={'Перетащить ' + task.title} ref={drag.setActivatorNodeRef}
        {...drag.attributes} {...drag.listeners} tabIndex={-1} disabled={busy}><GripVertical size={15} /></button>
      <button type="button" className="task-open" disabled={busy} onClick={() => onOpen(task.id)} title={task.title}>
        <span className="task-name">{task.title}</span>
        {label && <span className="event-time">{label}</span>}
      </button>
      <button type="button" className="task-check" disabled={busy} aria-pressed={task.completed}
        aria-label={task.completed ? 'Вернуть в работу: ' + task.title : 'Выполнить: ' + task.title} onClick={() => onComplete(task)}>
        {task.completed && <Check size={12} strokeWidth={3} aria-hidden="true" />}
      </button>
      {resize && <button type="button" className="task-resize" disabled={busy}
        title="Потяни нижний край или используй ↑ и ↓" aria-label={'Изменить длительность: ' + task.title}
        aria-keyshortcuts="ArrowUp ArrowDown"
        onPointerDown={(event) => resize.start(task, event)}
        onKeyDown={(event) => resize.keyboard(task, event)}
        onClick={(event) => { if (event.detail === 0) onOpen(task.id); }} />}
    </article>
  );
}

function TaskZone({ category, tasks, inbox = false, colors, busy, onOpen, onComplete, onCreate, loading }) {
  const drop = useDroppable({ id: 'zone:' + category.key, data: { kind: 'zone', category: category.key } });
  const cards = tasks.map((task) => <TaskCard key={task.id} task={task} lane="list" colors={colors}
    busy={busy.has(task.id)} onOpen={onOpen} onComplete={onComplete} />);

  if (inbox) {
    return (
      <section className={'panel inbox-panel' + (drop.isOver ? ' drop-active' : '')}
        ref={drop.setNodeRef} aria-labelledby="inbox-heading" data-zone="inbox">
        <div className="section-heading">
          <span className="section-icon"><Inbox size={17} aria-hidden="true" /></span>
          <h2 id="inbox-heading">Входящие</h2>
          <span className="counter">{tasks.length}</span>
        </div>
        <button type="button" className="button primary wide" disabled={loading} onClick={onCreate}>
          <Plus size={18} aria-hidden="true" /> Создать задачу
        </button>
        <div className="task-list">
          {cards.length ? cards : <p className="empty-inbox">{loading ? 'Загружаем задачи…' : 'Здесь будут задачи без категории и даты'}</p>}
        </div>
      </section>
    );
  }

  return (
    <section ref={drop.setNodeRef} className={'category' + (drop.isOver ? ' drop-active' : '')}
      data-tone={category.color} data-zone={category.key} aria-label={category.title} style={categoryStyle(category.key, colors)}>
      <div className="category-heading"><span className="category-dot" /><h3>{category.title}</h3><span className="counter">{tasks.length}</span></div>
      <div className="task-list">{cards.length ? cards : <div className="empty-category" aria-hidden="true" />}</div>
    </section>
  );
}

function CalendarDay({ day, tasks, colors, busy, onOpen, onComplete, preview, now, resize }) {
  const key = localDate(day);
  const drop = useDroppable({ id: 'day:' + key, data: { kind: 'day', date: key } });
  const isToday = key === localDate(now);
  const events = dayEvents(tasks, day);
  const tomorrow = shiftDay(day, 1);

  return (
    <div ref={drop.setNodeRef} id={'day-' + key} className={'day-column' + (drop.isOver ? ' day-target' : '')}
      data-day={key} aria-label={titleDate.format(day)}>
      {isToday && <span className="now-marker" aria-hidden="true" style={{ top: minuteOfDay(now) * HOUR_HEIGHT / 60 }} />}
      {events.map(({ task, from, to, label, lane, columns }) => <TaskCard key={task.id} task={task} lane={key} label={label}
        colors={colors} busy={busy.has(task.id)} onOpen={onOpen} onComplete={onComplete}
        resize={new Date(task.end_at) <= tomorrow ? resize : undefined}
        style={{ top: from * HOUR_HEIGHT / 60 + 2, height: Math.max(44, (to - from) * HOUR_HEIGHT / 60 - 4),
          left: 'calc(' + (lane * 100 / columns) + '% + 5px)', width: 'calc(' + (100 / columns) + '% - 10px)' }} />)}
      {preview?.date === key && <span className="time-drop-preview" style={{ top: preview.minutes * HOUR_HEIGHT / 60 }}>
        {timeLabel(preview.minutes)}
      </span>}
    </div>
  );
}

function Calendar({ days, now, tasks, colors, busy, preview, onOpen, onComplete, onResize, setDay }) {
  const scroll = useRef(null);
  const resize = useCalendarResize(scroll, onResize);
  const visibleTasks = resize.draft
    ? tasks.map((task) => task.id === resize.draft.id ? { ...task, end_at: resize.draft.end_at } : task)
    : tasks;
  useLayoutEffect(() => { scroll.current.scrollTop = 8 * HOUR_HEIGHT; }, []);
  const period = shortDate.format(days[0]) + ' — ' + shortDate.format(days[2]);

  return (
    <section className="panel calendar" aria-labelledby="calendar-heading">
      <header className="calendar-toolbar">
        <div className="calendar-title">
          <span className="section-icon"><CalendarDays size={18} aria-hidden="true" /></span>
          <div><h2 id="calendar-heading">Календарь</h2><p className="muted" aria-live="polite">{period}</p></div>
        </div>
        <nav className="calendar-nav" aria-label="Период календаря">
          <button className="button quiet" type="button" onClick={() => setDay(shiftDay(days[0], -3))}>Раньше</button>
          <button className="button quiet today-button" type="button" onClick={() => {
            setDay(dayStart(new Date()));
            scroll.current.scrollTop = 8 * HOUR_HEIGHT;
          }}>Сегодня</button>
          <button className="button quiet" type="button" onClick={() => setDay(shiftDay(days[0], 3))}>Позже</button>
        </nav>
      </header>
      <div className={'calendar-scroll' + (resize.draft ? ' is-resizing' : '')} ref={scroll}
        tabIndex={0} aria-label="Расписание по часам" {...resize.handlers}>
        <div className="calendar-grid">
          <div className="calendar-head">
            <div className="timezone" title="Часовой пояс браузера">{zoneLabel}</div>
            {days.map((day) => {
              const today = localDate(day) === localDate(now);
              return <div className={'day-heading' + (today ? ' is-today' : '')} key={localDate(day)}>
                <strong>{capitalize(weekday.format(day))}</strong><span>{shortDate.format(day)}{today && <i aria-label="Сегодня" />}</span>
              </div>;
            })}
          </div>
          <div className="calendar-body">
            <div className="hours" aria-hidden="true">
              {Array.from({ length: 24 }, (_, hour) => <span key={hour} style={{ top: HOUR_HEIGHT * hour }}>{timeLabel(hour * 60)}</span>)}
            </div>
            {days.map((day) => <CalendarDay key={localDate(day)} day={day} tasks={visibleTasks} colors={colors} busy={busy}
              onOpen={onOpen} onComplete={onComplete} preview={preview} now={now} resize={resize} />)}
          </div>
        </div>
      </div>
      <footer className="calendar-footer"><GripVertical size={15} aria-hidden="true" />
        <span>Перетащи задачу, чтобы сменить время. Потяни за нижний край, чтобы изменить длительность.</span>
      </footer>
    </section>
  );
}

export function Planner({ token, onExpired }) {
  const [tasks, setTasks] = useState([]);
  const [now, setNow] = useState(new Date());
  const [firstDay, setFirstDay] = useState(() => dayStart(new Date()));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(new Set());
  const busyRef = useRef(new Set());
  const [dialog, setDialog] = useState(null);
  const [colorsDialog, setColorsDialog] = useState(false);
  const [colors, setColors] = useState({});
  const [activeTask, setActiveTask] = useState(null);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const point = useRef(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const days = [firstDay, shiftDay(firstDay, 1), shiftDay(firstDay, 2)];
  const editing = dialog?.id ? tasks.find((task) => task.id === dialog.id) : null;

  const call = useCallback(async (path, options = {}) => {
    try {
      return await request(path, { ...options, token });
    } catch (failure) {
      if (failure.status === 401) onExpired();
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

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    const track = (event) => { point.current = { x: event.clientX, y: event.clientY }; };
    window.addEventListener('pointermove', track, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointermove', track, true);
      clearInterval(timer);
      clearTimeout(toastTimer.current);
    };
  }, []);

  function notify(message) {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(''), 4200);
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

  function open(id) {
    setDialog({ id });
  }

  async function save(values) {
    if (!editing) {
      upsert(await call('/tasks', { method: 'POST', body: {
        title: values.title, description: values.description, category: values.category, ...values.interval,
      } }));
    } else {
      await withTask(editing.id, async () => {
        if (values.category !== editing.category) {
          await taskChange(editing.id, '/category', 'PATCH', { category: values.category });
        }
        if (values.interval) {
          if (+new Date(values.interval.start_at) !== +new Date(editing.start_at) ||
            +new Date(values.interval.end_at) !== +new Date(editing.end_at)) {
            await taskChange(editing.id, '/schedule', 'PATCH', values.interval);
          }
        } else if (editing.start_at) {
          await taskChange(editing.id, '/schedule', 'DELETE');
        }
      });
    }
    if (values.interval) {
      const date = dayStart(new Date(values.interval.start_at));
      if (date < firstDay || date >= shiftDay(firstDay, 3)) setFirstDay(date);
    }
    notify(editing ? 'Задача обновлена' : 'Задача создана');
  }

  function remove() {
    return withTask(editing.id, async () => {
      await call('/tasks/' + editing.id, { method: 'DELETE' });
      setTasks((previous) => previous.filter((task) => task.id !== editing.id));
      notify('Задача удалена');
    });
  }

  function dayMinutes(date, event) {
    const column = document.getElementById('day-' + date);
    if (!column) return 0;
    const y = point.current?.y ?? (event.activatorEvent.clientY + event.delta.y);
    const minute = Math.floor((y - column.getBoundingClientRect().top) * 60 / HOUR_HEIGHT / 15) * 15;
    return Math.max(0, Math.min(DAY_MINUTES - 15, minute));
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
  const dropProps = { colors, busy, onOpen: open, onComplete: complete };

  return (
    <main className="shell planner">
      <div className="page-title"><div><h1>Планировщик</h1><p className="muted">{capitalize(titleDate.format(now))}</p></div></div>
      {loadError && <div className="notice" role="alert">
        <span>{loadError}</span><button type="button" className="button quiet" onClick={() => load()}>Повторить</button>
      </div>}
      <DndContext sensors={sensors} collisionDetection={visibleDropTargets} onDragStart={(event) => {
        point.current = { x: event.activatorEvent.clientX, y: event.activatorEvent.clientY };
        setActiveTask(event.active.data.current?.task);
      }} onDragMove={showDrop} onDragOver={showDrop} onDragCancel={() => {
        setActiveTask(null); setPreview(null);
      }} onDragEnd={endDrag}>
        <div className="board" aria-busy={loading}>
          <aside className="sidebar" aria-label="Список задач">
            <TaskZone category={CATEGORIES[0]} tasks={unscheduled.filter((task) => !task.category)} inbox
              loading={loading} onCreate={() => setDialog({ id: null })} {...dropProps} />
            <section className="panel category-panel" aria-labelledby="categories-heading">
              <div className="section-heading">
                <span className="section-icon"><Layers3 size={17} aria-hidden="true" /></span>
                <h2 id="categories-heading">Приоритеты</h2>
                <button type="button" className="button quiet icon-only colors-button" aria-label="Цвета категорий"
                  title="Цвета категорий" onClick={() => setColorsDialog(true)}><Palette size={17} aria-hidden="true" /></button>
              </div>
              <div className="categories">
                {CATEGORIES.slice(1).map((category) => <TaskZone key={category.key} category={category}
                  tasks={unscheduled.filter((task) => task.category === category.key)} {...dropProps} />)}
              </div>
            </section>
          </aside>
          <Calendar days={days} now={now} tasks={tasks} preview={preview} setDay={setFirstDay} onResize={resizeTask} {...dropProps} />
        </div>
        <DragOverlay dropAnimation={null}>
          {activeTask && <div className="drag-ghost" data-tone={categoryFor(activeTask.category).color}
            style={categoryStyle(activeTask.category, colors)}>
            <GripVertical size={16} aria-hidden="true" /> <span>{activeTask.title}</span>
          </div>}
        </DragOverlay>
      </DndContext>
      {dialog && (!dialog.id || editing) && <TaskDialog key={dialog.id || 'new'} task={editing} initialDate={firstDay}
        onClose={() => setDialog(null)} onSave={save} onDelete={remove} />}
      {colorsDialog && <CategoryColors colors={colors} onApply={setColors} onClose={() => setColorsDialog(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
