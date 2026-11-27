import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CATEGORIES } from './calendar';

const PRIORITIES = CATEGORIES.slice(1);
const hexColor = /^#[0-9a-f]{6}$/i;

export function categoryStyle(category, colors) {
  const tint = colors?.[category];
  if (!tint) return undefined;
  return { '--tone': tint, '--event-bg': 'color-mix(in srgb, ' + tint + ' 30%, #201b2b)' };
}

export function CategoryColors({ colors, onApply, onClose }) {
  const dialog = useRef(null);
  const [draft, setDraft] = useState(colors);
  useEffect(() => { dialog.current.showModal(); }, []);

  function change(category, value) {
    if (!hexColor.test(value)) return;
    const next = { ...draft };
    if (value.toLowerCase() === category.defaultColor) delete next[category.key];
    else next[category.key] = value.toLowerCase();
    setDraft(next);
  }

  return (
    <dialog ref={dialog} className="panel task-dialog color-dialog" aria-labelledby="colors-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="dialog-heading">
        <h2 id="colors-title">Цвета категорий</h2>
        <button type="button" className="button icon-only quiet" aria-label="Закрыть" onClick={onClose}><X size={19} /></button>
      </div>
      <div className="color-settings">
        {PRIORITIES.map((category) => (
          <label key={category.key} className="color-setting">
            <span>{category.title}</span>
            <input type="color" value={draft[category.key] || category.defaultColor}
              onChange={(event) => change(category, event.currentTarget.value)} />
          </label>
        ))}
      </div>
      <p className="muted">Цвета действуют до перезагрузки страницы.</p>
      <div className="dialog-actions color-actions">
        <button type="button" className="button quiet" disabled={!Object.keys(draft).length} onClick={() => setDraft({})}>
          Сбросить цвета
        </button>
        <button type="button" className="button primary" onClick={() => { onApply(draft); onClose(); }}>Применить</button>
      </div>
    </dialog>
  );
}
