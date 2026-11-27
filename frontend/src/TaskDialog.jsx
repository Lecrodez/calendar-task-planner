import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { atTime, CATEGORIES, durationOf, localDate, minuteOfDay, schedule, timeLabel } from './calendar';

export function TaskDialog({ task, initialDate, onClose, onSave, onDelete }) {
  const dialog = useRef(null);
  const startingTime = task?.start_at ? new Date(task.start_at) : null;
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
    const values = { category: form.get('category'), interval: null };
    if (!task) {
      values.title = form.get('title').trim();
      values.description = form.get('description').trim();
      if (!values.title) {
        setError('Введи название задачи.');
        return;
      }
    }
    if (scheduled) {
      try {
        values.interval = schedule(atTime(form.get('date'), form.get('time')), Number(form.get('duration')));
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
          <h2 id="dialog-title">{task?.title || 'Новая задача'}</h2>
          <button type="button" className="button icon-only quiet" aria-label="Закрыть" disabled={busy} onClick={onClose}><X size={19} /></button>
        </div>
        {!task && <>
          <label>Название<input name="title" maxLength={180} placeholder="Что нужно сделать?" required autoFocus /></label>
          <label>Описание<textarea name="description" rows={3} maxLength={2000} placeholder="Необязательно" /></label>
        </>}
        {task?.description && <p className="task-description">{task.description}</p>}
        <label>Категория<select name="category" defaultValue={task?.category || ''}>
          {CATEGORIES.map((category) => <option key={category.key} value={category.key}>{category.key ? category.title : 'Без категории'}</option>)}
        </select></label>
        <label className="check-field"><input type="checkbox" checked={scheduled} onChange={(event) => setScheduled(event.target.checked)} /> Добавить в календарь</label>
        <div className="schedule-fields" hidden={!scheduled}>
          <label>Дата<input name="date" type="date" defaultValue={localDate(startingTime || initialDate)} required={scheduled} /></label>
          <label>Время<input name="time" type="time" defaultValue={startingTime ? timeLabel(minuteOfDay(startingTime)) : '09:00'} required={scheduled} /></label>
          <label>Длительность, мин<input name="duration" type="number" min={1} max={10080} defaultValue={durationOf(task || {})} required={scheduled} /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {confirmDelete && <p className="form-error" role="alert">Удалить задачу окончательно?</p>}
        <div className="dialog-actions">
          {task && <button type="button" className="button quiet danger" disabled={busy}
            onClick={confirmDelete ? remove : () => setConfirmDelete(true)}>{confirmDelete ? 'Да, удалить' : 'Удалить'}</button>}
          <button type={confirmDelete ? 'button' : 'submit'} className="button primary" disabled={busy}
            onClick={confirmDelete ? () => setConfirmDelete(false) : undefined}>
            {busy ? 'Подожди…' : confirmDelete ? 'Отмена' : task ? 'Сохранить' : 'Создать'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
