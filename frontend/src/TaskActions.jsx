import { useState } from 'react';
import { ArrowLeft, CalendarPlus, CalendarX, Check, ChevronRight, ClipboardPaste, Copy, CopyPlus, Pencil, Tags, Trash2, X } from 'lucide-react';
import { atTime, CATEGORIES, localDate, schedule } from './calendar';
import { TaskPopover } from './TaskPopover';
import { ScheduleFields } from './TaskDialog';
import { useAnimatedHeight } from './useAnimatedHeight';

export function TaskActions({ task, colors, anchor, canPaste, onClose, onEdit, onCategory, onSchedule, onUnschedule,
  onDuplicate, onCopy, onPaste, onRemove, onComplete }) {
  const [section, setSection] = useState('main');
  const { frame, content } = useAnimatedHeight();

  function run(action) {
    onClose();
    action();
  }

  return (
    <TaskPopover anchor={anchor} className="task-menu" label={'Действия с задачей: ' + task.title} onClose={onClose}>
      <div ref={frame} className="animated-height menu-frame">
        <div ref={content}>
          <div key={section} className="menu-content" data-section={section}>
            <div className="menu-heading">
              {section !== 'main' && <button className="button icon-only quiet" type="button" aria-label="Назад" autoFocus
                onClick={() => setSection('main')}><ArrowLeft size={15} /></button>}
              <strong title={task.title}>{section === 'categories' ? 'Категория' : section === 'delete' ? 'Удалить задачу?' : task.title}</strong>
            </div>
            {section === 'main' && <div className="menu-items">
              <button data-autofocus type="button" onClick={onEdit}><Pencil size={16} /> Редактировать</button>
              <button type="button" onClick={() => setSection('categories')}>
                <Tags size={16} /> Категория <ChevronRight className="menu-trailing" size={15} />
              </button>
              {!task.start_at && <button type="button" onClick={onSchedule}><CalendarPlus size={16} /> Добавить в календарь</button>}
              {task.start_at && <button type="button" onClick={() => run(onUnschedule)}><CalendarX size={16} /> Убрать из календаря</button>}
              <button type="button" onClick={() => run(onComplete)}><Check size={16} />
                {task.completed ? 'Вернуть в работу' : 'Отметить выполненной'}
              </button>
              <button type="button" onClick={onDuplicate}><CopyPlus size={16} /> Дублировать</button>
              <button type="button" onClick={() => run(onCopy)}><Copy size={16} /> Скопировать</button>
              <button type="button" disabled={!canPaste} onClick={() => run(onPaste)}><ClipboardPaste size={16} /> Вставить</button>
              <button type="button" className="danger menu-delete" onClick={() => setSection('delete')}><Trash2 size={16} /> Удалить</button>
            </div>}
            {section === 'categories' && <div className="menu-items">
              {CATEGORIES.map((category) => <button key={category.key} type="button" onClick={() => run(() => onCategory(category.key))}>
                <span className="menu-dot" style={{ backgroundColor: colors[category.key] || category.defaultColor }} />
                {category.title}
                {task.category === category.key && <Check className="menu-trailing" size={15} aria-label="Выбрано" />}
              </button>)}
            </div>}
            {section === 'delete' && <div className="menu-confirm">
              <button type="button" className="button quiet" onClick={onClose}>Отмена</button>
              <button type="button" className="button danger" onClick={() => run(onRemove)}>Удалить</button>
            </div>}
          </div>
        </div>
      </div>
    </TaskPopover>
  );
}

export function PasteMenu({ anchor, title, canPaste, onClose, onPaste }) {
  return (
    <TaskPopover anchor={anchor} className="task-menu" label={title} onClose={onClose}>
      <div className="menu-heading"><strong>{title}</strong></div>
      <div className="menu-items">
        <button data-autofocus type="button" disabled={!canPaste} onClick={onPaste}><ClipboardPaste size={16} /> Вставить</button>
      </div>
    </TaskPopover>
  );
}

export function TaskSchedule({ anchor, day, onClose, onSave }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const title = 'Добавить в календарь';

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const date = form.get('date');
    const time = form.get('time');
    const minutes = Number(form.get('duration'));
    setPending(true);
    setError('');
    try {
      await onSave(schedule(atTime(date, time), minutes));
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <TaskPopover anchor={anchor} className="task-editor" label={title} onClose={onClose}>
      <form className="form task-form" onSubmit={submit}>
        <div className="dialog-heading">
          <h2>{title}</h2>
          <button type="button" className="button icon-only quiet" aria-label="Закрыть" onClick={onClose}><X size={17} /></button>
        </div>
        <ScheduleFields date={localDate(day)} time="09:00" duration={60} focusDate />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="submit" className="button primary" disabled={pending}>{pending ? 'Сохраняем…' : 'Сохранить'}</button>
        </div>
      </form>
    </TaskPopover>
  );
}
