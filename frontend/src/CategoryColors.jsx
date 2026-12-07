import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CATEGORIES } from './calendar';

const PRIORITIES = CATEGORIES.slice(1);
const hexColor = /^#[0-9a-f]{6}$/i;

export function categoryStyle(category, colors) {
  const tint = colors?.[category];
  if (!tint) return undefined;
  return { '--tone': tint };
}

export function CategoryColors({ colors, loading, loadError, onRetry, onApply, onClose }) {
  const dialog = useRef(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const palette = draft ?? colors;
  useEffect(() => { dialog.current.showModal(); }, []);

  function close() {
    if (!saving) onClose();
  }

  function change(category, value) {
    if (!hexColor.test(value)) return;
    const hex = value.toLowerCase();
    setDraft((current) => {
      const next = { ...(current ?? colors) };
      if (hex === category.defaultColor) delete next[category.key];
      else next[category.key] = hex;
      return next;
    });
    setSaveError('');
  }

  async function apply() {
    if (saving) return;
    const patch = {};
    for (const { key } of PRIORITIES) {
      if (palette[key] !== colors[key]) patch[key] = palette[key] ?? null;
    }
    if (!Object.keys(patch).length) {
      onClose();
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await onApply(patch);
      onClose();
    } catch (failure) {
      setSaveError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="panel task-dialog color-dialog" aria-labelledby="colors-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className="dialog-heading">
        <h2 id="colors-title">Цвета категорий</h2>
        <button type="button" className="button icon-only quiet" aria-label="Закрыть" disabled={saving} onClick={close}><X size={19} /></button>
      </div>
      {loading && <p className="muted" role="status">Загружаем цвета…</p>}
      {loadError && <>
        <p className="form-error" role="alert">{loadError}</p>
        <div className="dialog-actions color-actions">
          <button type="button" className="button quiet" onClick={onRetry}>Повторить</button>
        </div>
      </>}
      {!loading && !loadError && <>
        <div className="color-settings">
          {PRIORITIES.map((category) => (
            <label key={category.key} className="color-setting">
              <span>{category.title}</span>
              <input type="color" value={palette[category.key] || category.defaultColor} disabled={saving}
                onChange={(event) => change(category, event.currentTarget.value)} />
            </label>
          ))}
        </div>
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        <div className="dialog-actions color-actions">
          <button type="button" className="button quiet" disabled={saving || !Object.keys(palette).length}
            onClick={() => { setDraft({}); setSaveError(''); }}>Сбросить цвета</button>
          <button type="button" className="button primary" disabled={saving} onClick={apply}>
            {saving ? 'Сохраняем…' : 'Применить'}
          </button>
        </div>
      </>}
    </dialog>
  );
}
