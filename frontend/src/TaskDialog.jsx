import { useEffect, useId, useRef, useState } from 'react';
import { AlignLeft, ChevronDown, X } from 'lucide-react';
import { atTime, copyIntervals, durationOf, localDate, minuteOfDay, schedule, timeLabel } from './calendar';
import { TaskPopover } from './TaskPopover';

const TITLE_MAX_BYTES = 180;
const DESCRIPTION_MAX_BYTES = 1000;
const utf8 = new TextEncoder();

export function TaskDialog({ task, copyOf, startAt, day, anchor, onClose, onSave, onCopiesCreated }) {
  const source = task || copyOf;
  const firstTime = source?.start_at || startAt;
  const start = firstTime ? new Date(firstTime) : null;
  const date = localDate(start || day);
  const time = start ? timeLabel(minuteOfDay(start)) : '09:00';
  const duration = source ? durationOf(source) : 30;
  const [copyScheduled, setCopyScheduled] = useState(true);
  const [frequency, setFrequency] = useState('once');
  const [copyDate, setCopyDate] = useState(date);
  const [copiedCount, setCopiedCount] = useState(0);
  const batch = useRef(null);
  const mounted = useRef(false);
  const descriptionId = useId();
  const [editingTitle, setEditingTitle] = useState(false);
  const [descriptionOpen, setDescriptionOpen] = useState(Boolean(source?.description));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = task ? 'Редактировать задачу' : copyOf ? 'Копия задачи' : 'Новая задача';

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function finishCopies(run) {
    while (mounted.current && !run.next.done) {
      await onSave(run.details, run.next.value);
      run.count++;
      run.next = run.intervals.next();
      if (mounted.current) setCopiedCount(run.count);
    }
    if (mounted.current) onCopiesCreated(run.count, run.firstStart);
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (batch.current) {
      setBusy(true);
      try {
        await finishCopies(batch.current);
        onClose();
      } catch (failure) {
        setError(failure.message);
      } finally {
        setBusy(false);
      }
      return;
    }
    const form = new FormData(event.currentTarget);
    const enteredTitle = form.get('title');
    const enteredDescription = form.get('description').replace(/\r\n?/g, '\n');
    const originalTitle = source?.title ?? '';
    const originalDescription = source?.description ?? '';
    // Text fields can normalize line endings before FormData reads their values.
    const title = enteredTitle === null || enteredTitle === originalTitle.replace(/[\r\n]/g, '')
      ? originalTitle : enteredTitle.trim();
    const description = enteredDescription === originalDescription.replace(/\r\n?/g, '\n') ? originalDescription : enteredDescription.trim();
    const details = {};
    if (!task || title !== originalTitle) {
      if (!title.trim()) {
        setError('Введи название задачи.');
        return;
      }
      if (utf8.encode(title).length > TITLE_MAX_BYTES) {
        setError('Сократи название задачи. Максимум — 180 байт в UTF-8.');
        return;
      }
      details.title = title;
    }
    if (!task || description !== originalDescription) {
      if (utf8.encode(description).length > DESCRIPTION_MAX_BYTES) {
        setError('Сократи описание задачи. Максимум — 1000 байт в UTF-8.');
        return;
      }
      details.description = description;
    }
    setBusy(true);
    try {
      let interval;
      if (copyOf) {
        const first = copyScheduled ? atTime(form.get('date'), form.get('time')) : null;
        const intervals = copyIntervals(first, Number(form.get('duration')), frequency, form.get('through'));
        const next = intervals.next();
        batch.current = { intervals, next, details: { ...details, category: copyOf.category }, count: 0, firstStart: next.value?.start_at };
        await finishCopies(batch.current);
      } else if (start) {
        const enteredDate = form.get('date');
        const enteredTime = form.get('time');
        const minutes = Number(form.get('duration'));
        if (!task || enteredDate !== date || enteredTime !== time || minutes !== duration) {
          interval = schedule(atTime(enteredDate, enteredTime), minutes);
        }
      }
      if (!copyOf) await onSave(details, interval);
      onClose();
    } catch (failure) {
      if (batch.current?.count === 0) batch.current = null;
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <TaskPopover anchor={anchor} className="task-editor" label={label} onClose={() => { if (!busy) onClose(); }}>
      <form className="form task-form" onSubmit={save}>
        <div className="dialog-heading">
          {task && editingTitle
            ? <input className="task-title-input" name="title" defaultValue={task.title} aria-label="Название задачи" required autoFocus />
            : <h2 className="task-editor-title">
                {task ? <button data-autofocus type="button" className="task-title-button" title="Изменить название"
                  onClick={() => setEditingTitle(true)}>{task.title}</button> : label}
              </h2>}
          <button type="button" className="button icon-only quiet" aria-label="Закрыть" disabled={busy} onClick={onClose}><X size={17} /></button>
        </div>
        <fieldset className="task-fields" disabled={busy || copiedCount > 0}>
          {!task && <label>Название<input data-autofocus name="title" defaultValue={source?.title}
            placeholder="Что нужно сделать?" required /></label>}
          {copyOf && <label className="copy-schedule-toggle">
            <input type="checkbox" checked={copyScheduled} onChange={(event) => setCopyScheduled(event.target.checked)} />
            Назначить дату и время
          </label>}
          {(copyOf ? copyScheduled : start) && <ScheduleFields date={copyOf ? copyDate : date}
            time={time} duration={duration} onDateChange={copyOf ? setCopyDate : undefined} />}
          {copyOf && copyScheduled && <div className="copy-frequency">
            <label>Повторять<select name="frequency" value={frequency} onChange={(event) => setFrequency(event.target.value)}>
              <option value="once">Один раз</option>
              <option value="daily">Каждый день</option>
              <option value="weekly">Каждую неделю</option>
              <option value="monthly">Каждый месяц</option>
            </select></label>
            {frequency !== 'once' && <label>До даты включительно
              <input name="through" type="date" min={copyDate} defaultValue={copyDate} required />
            </label>}
          </div>}
          <div className="description-section">
            <button type="button" className="button quiet description-toggle" aria-expanded={descriptionOpen}
              aria-controls={descriptionId} onClick={() => setDescriptionOpen((open) => !open)}>
              <AlignLeft size={15} /> {descriptionOpen ? 'Описание' : 'Добавить описание'} <ChevronDown size={14} className="description-chevron" />
            </button>
            <div id={descriptionId} className="description-reveal" data-open={descriptionOpen} inert={!descriptionOpen}>
              <div className="description-field">
                <textarea aria-label="Описание" name="description" defaultValue={source?.description} rows={3} placeholder="Необязательно" />
              </div>
            </div>
          </div>
        </fieldset>
        {copiedCount > 0 && <p className="hint" role="status">Создано копий: {copiedCount}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'Сохраняем…' : copiedCount ? 'Продолжить' : task ? 'Сохранить' : copyOf ? 'Дублировать' : 'Создать'}
          </button>
        </div>
      </form>
    </TaskPopover>
  );
}

export function ScheduleFields({ date, time, duration, focusDate = false, onDateChange }) {
  return (
    <div className="schedule-fields">
      <label>Дата<input data-autofocus={focusDate ? true : undefined} name="date" type="date" defaultValue={date}
        onChange={onDateChange && ((event) => onDateChange(event.target.value))} required /></label>
      <label>Время<input name="time" type="time" defaultValue={time} required /></label>
      <label>Минуты<input name="duration" type="number" min={1} max={Math.max(10080, duration)} defaultValue={duration} required /></label>
    </div>
  );
}
