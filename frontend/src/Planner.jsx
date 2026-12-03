import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core';
import { CalendarDays, Check, ChevronLeft, ChevronRight, GripVertical, List, ListTodo, Palette, Plus } from 'lucide-react';
import { request } from './api';
import {
  atTime, capitalize, CATEGORIES, categoryFor, DAY_MINUTES, dayEvents, dayStart, durationOf, HOUR_HEIGHT,
  localDate, minuteOfDay, schedule, shiftDay, shortDate, timeLabel, titleDate, weekday,
} from './calendar';
import { TaskDialog } from './TaskDialog';
import { CategoryColors, categoryStyle } from './CategoryColors';
import { useCalendarResize } from './useCalendarResize';

const compactQuery = '(max-width: 800px), (max-height: 630px)';
const minuteOffset = (minute) => minute * HOUR_HEIGHT / 60;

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

function TaskCard({ task, lane, label, style, colors, busy, onOpen, onComplete, resize }) {
  const drag = useDraggable({
    id: 'task:' + task.id + ':' + lane,
    data: { task },
    disabled: busy,
  });
  const event = Boolean(style);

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

function TaskZone({ category, tasks, colors, busy, onOpen, onComplete, loading }) {
  const drop = useDroppable({ id: 'zone:' + category.key, data: { kind: 'zone', category: category.key } });
  const cards = tasks.map((task) => <TaskCard key={task.id} task={task} lane="list" colors={colors}
    busy={busy.has(task.id)} onOpen={onOpen} onComplete={onComplete} />);

  return (
    <section ref={drop.setNodeRef} className={'category' + (drop.isOver ? ' drop-active' : '')}
      data-tone={category.color} data-zone={category.key || 'inbox'} aria-label={category.title} style={categoryStyle(category.key, colors)}>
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

function CalendarDay({ day, events, colors, busy, onOpen, onComplete, preview, now, resize, laneLimit }) {
  const key = localDate(day);
  const drop = useDroppable({ id: 'day:' + key, data: { kind: 'day', date: key } });
  const isToday = key === localDate(now);
  const nowAt = minuteOfDay(now);

  return (
    <div ref={drop.setNodeRef} id={'day-' + key} className={'day-column' + (drop.isOver ? ' day-target' : '')}
      data-day={key} aria-label={titleDate.format(day)}>
      {isToday && <span className="now-marker" aria-hidden="true" style={{ top: minuteOffset(nowAt) }} />}
      {events.filter(({ lane }) => lane < laneLimit).map(({ task, from, to, label, lane, columns, endsHere }) => <TaskCard key={task.id} task={task} lane={key} label={label}
        colors={colors} busy={busy.has(task.id)} onOpen={onOpen} onComplete={onComplete}
        resize={endsHere ? resize : undefined}
        style={{ top: Math.min(minuteOffset(from) + 2, minuteOffset(DAY_MINUTES) - 30), height: Math.max(30, minuteOffset(to - from) - 3),
          left: `calc(${lane * 100 / Math.min(columns, laneLimit)}% + 3px)`,
          width: `calc(${100 / Math.min(columns, laneLimit)}% - 6px)` }} />)}
      {preview?.date === key && <span className="time-drop-preview" style={{ top: minuteOffset(preview.minutes) }}>
        {timeLabel(preview.minutes)}
      </span>}
    </div>
  );
}

function Agenda({ days, tasks, colors, busy, onOpen, onComplete }) {
  const events = days.flatMap((day) => dayEvents(tasks, day).map((event) => ({ ...event, day })));
  return <div className="agenda" tabIndex={0} role="region" aria-label="Задачи по времени">
    <div className="task-list">
      {events.map(({ task, label, day }) => (
        <TaskCard key={localDate(day) + task.id} task={task} lane={'agenda:' + localDate(day)} label={shortDate.format(day) + ', ' + label}
          colors={colors} busy={busy.has(task.id)} onOpen={onOpen} onComplete={onComplete} />
      ))}
      {!events.length && <p className="empty-category">На эти даты нет задач</p>}
    </div>
  </div>;
}

function Calendar({ days, now, tasks, colors, busy, preview, onOpen, onComplete, onResize, setDay, focus, focusTime, hidden }) {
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
  const laneLimit = 2;

  return (
    <section className="panel calendar" aria-labelledby="calendar-heading" hidden={hidden}
      style={{ '--days': days.length, '--hour': HOUR_HEIGHT + 'px' }}>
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
          {days.map((day, index) => {
            const today = localDate(day) === localDate(now);
            const more = periods[index].filter(({ lane }) => lane >= laneLimit).length;
            return <div className={'day-heading' + (today ? ' is-today' : '')} key={localDate(day)} aria-current={today ? 'date' : undefined}>
              <strong>{shortDate.format(day)}</strong> <span>{capitalize(weekday.format(day))}</span>
              {more > 0 && <button type="button" className="button quiet" onClick={() => setAgenda(true)} aria-label={'Открыть список, ещё задач: ' + more}>+{more}</button>}
            </div>;
          })}
        </div>
        <div className="calendar-body">
          <div className="hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, hour) => <span key={hour} style={{ top: hour * HOUR_HEIGHT }}>{timeLabel(hour * 60)}</span>)}
          </div>
          {days.map((day, index) => <CalendarDay key={localDate(day)} day={day} events={periods[index]} colors={colors} busy={busy}
            onOpen={onOpen} onComplete={onComplete} preview={preview} now={now} resize={resize} laneLimit={laneLimit} />)}
        </div>
      </div>
      {agenda && <Agenda key={localDate(days[0])} days={days} tasks={tasks} colors={colors} busy={busy} onOpen={onOpen} onComplete={onComplete} />}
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
  const [dialog, setDialog] = useState(null);
  const [colorsDialog, setColorsDialog] = useState(false);
  const [colors, setColors] = useState({});
  const [activeTask, setActiveTask] = useState(null);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const point = useRef(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const days = compact ? [firstDay] : [firstDay, shiftDay(firstDay, 1), shiftDay(firstDay, 2)];
  const editing = dialog?.id ? tasks.find((task) => task.id === dialog.id) : null;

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

  function focusTime(minute) {
    setFocus({ minute: Math.max(0, minute) });
  }

  async function save(values) {
    if (!editing) {
      upsert(await call('/tasks', { method: 'POST', body: {
        title: values.title, description: values.description, category: values.category, ...values.interval,
      } }));
    } else {
      await withTask(editing.id, async () => {
        if (values.title !== editing.title || values.description !== editing.description) {
          await taskChange(editing.id, '/details', 'PATCH', { title: values.title, description: values.description });
        }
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
    if (values.interval && (!editing || +new Date(editing.start_at) !== +new Date(values.interval.start_at))) {
      const begins = new Date(values.interval.start_at);
      const date = dayStart(begins);
      if (date < firstDay || date >= shiftDay(firstDay, days.length)) setFirstDay(date);
      focusTime(minuteOfDay(begins) - 30);
      setView('calendar');
    }
    notify(editing ? 'Задача обновлена' : dialog.copyOf ? 'Копия создана' : 'Задача создана');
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
    const bounds = column.getBoundingClientRect();
    const minute = Math.floor((y - bounds.top) * 60 / HOUR_HEIGHT / 15) * 15;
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
      <div className="page-title"><div className="workspace-title">
        <h1>Планировщик</h1>
        <time dateTime={localDate(now)}>{capitalize(titleDate.format(now))}</time>
      </div>
        <button type="button" className="button primary" disabled={loading} onClick={() => setDialog({ id: null })}>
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
        point.current = { x: event.activatorEvent.clientX, y: event.activatorEvent.clientY };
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
            setDay={setFirstDay} focus={focus} focusTime={focusTime} onResize={resizeTask} {...dropProps} />
        </div>
        <DragOverlay dropAnimation={null}>
          {activeTask && <div className="drag-ghost" data-tone={categoryFor(activeTask.category).color}
            style={categoryStyle(activeTask.category, colors)}>
            <GripVertical size={16} aria-hidden="true" /> <span>{activeTask.title}</span>
          </div>}
        </DragOverlay>
      </DndContext>
      {dialog && (!dialog.id || editing) && <TaskDialog key={dialog.copyOf ? 'copy-' + dialog.copyOf.id : dialog.id || 'new'}
        task={editing} copyOf={dialog.copyOf} initialDate={firstDay} onDuplicate={() => setDialog({ copyOf: editing })}
        onClose={() => setDialog(null)} onSave={save} onDelete={remove} />}
      {colorsDialog && <CategoryColors colors={colors} onApply={setColors} onClose={() => setColorsDialog(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
