import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { atTime, CATEGORIES, durationOf, localDate, minuteOfDay, schedule, timeLabel } from './calendar';

const TITLE_MAX_BYTES = 180;
const DESCRIPTION_MAX_BYTES = 1000;
const utf8 = new TextEncoder();

export function TaskDialog({ task, copyOf, initialDate, onClose, onSave, onDelete, onDuplicate }) {
  const dialog = useRef(null);
  const source = task || copyOf;
  const startingTime = source?.start_at ? new Date(source.start_at) : null;
  const initialSchedule = {
    date: localDate(startingTime || initialDate),
    time: startingTime ? timeLabel(minuteOfDay(startingTime)) : '09:00',
    duration: durationOf(source || {}),
  };
  const [scheduled, setScheduled] = useState(Boolean(startingTime));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const form = new FormData(event.currentTarget);
    const enteredTitle = form.get('title');
    const enteredDescription = form.get('description').replace(/\r\n?/g, '\n');
    const originalTitle = source?.title ?? '';
    const originalDescription = source?.description ?? '';
    // Text fields can normalize line endings before FormData reads their values.
    const title = enteredTitle === originalTitle.replace(/[\r\n]/g, '') ? originalTitle : enteredTitle.trim();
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
    const values = { details, category: form.get('category'), interval: null };
    if (scheduled) {
      try {
        const date = form.get('date');
        const time = form.get('time');
        const duration = Number(form.get('duration'));
        const sameSchedule = startingTime && source.end_at &&
          date === initialSchedule.date && time === initialSchedule.time && duration === initialSchedule.duration;
        values.interval = sameSchedule ? { start_at: source.start_at, end_at: source.end_at } : schedule(atTime(date, time), duration);
      } catch (failure) {
        setError(failure.message);
        return;
      }
    }
    setBusy(true);
    try {
      await onSave(values);
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await onDelete();
      onClose();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="panel task-dialog" aria-labelledby="dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <form className="form task-form" onSubmit={save}>
        <div className="dialog-heading">
          <h2 id="dialog-title">{task ? 'Редактировать задачу' : copyOf ? 'Копия задачи' : 'Новая задача'}</h2>
          <button type="button" className="button icon-only quiet" aria-label="Закрыть" disabled={busy} onClick={onClose}><X size={19} /></button>
        </div>
        <label>Название<input name="title" defaultValue={source?.title}
          placeholder="Что нужно сделать?" required autoFocus /></label>
        <label>Описание<textarea name="description" defaultValue={source?.description} rows={3}
          placeholder="Необязательно" /></label>
        <label>Категория<select name="category" defaultValue={source?.category || ''}>
          {CATEGORIES.map((category) => <option key={category.key} value={category.key}>{category.key ? category.title : 'Без категории'}</option>)}
        </select></label>
        <label className="check-field"><input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} /> Добавить в календарь</label>
        <div className="schedule-fields" hidden={!scheduled}>
          <label>Дата<input name="date" type="date" defaultValue={initialSchedule.date} required={scheduled} /></label>
          <label>Время<input name="time" type="time" defaultValue={initialSchedule.time} required={scheduled} /></label>
          <label>Длительность, мин<input name="duration" type="number" min={1} max={Math.max(10080, initialSchedule.duration)}
            defaultValue={initialSchedule.duration} required={scheduled} /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {confirmDelete && <p className="form-error" role="alert">Удалить задачу окончательно?</p>}
        <div className="dialog-actions">
          {task && <button type="button" className="button quiet danger" disabled={busy}
            onClick={confirmDelete ? remove : () => setConfirmDelete(true)}>{confirmDelete ? 'Да, удалить' : 'Удалить'}</button>}
          {task && !confirmDelete && <button type="button" className="button quiet" disabled={busy} onClick={onDuplicate}>Дублировать</button>}
          <button type={confirmDelete ? 'button' : 'submit'} className="button primary" disabled={busy}
            onClick={confirmDelete ? () => setConfirmDelete(false) : undefined}>
            {busy ? 'Подожди…' : confirmDelete ? 'Отмена' : task ? 'Сохранить' : copyOf ? 'Создать копию' : 'Создать'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
