import { useEffect, useRef, type CSSProperties } from 'react';
import { edgeChooserLabel } from './mapEdgeChooser';
import type { MapLine } from './mapTypes';

export function EdgeChooserMenu({
  lines,
  x,
  y,
  onPick,
  onClose,
}: {
  lines: MapLine[];
  x: number;
  y: number;
  onPick: (line: MapLine) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    const first = el?.querySelector<HTMLButtonElement>('button[data-edge-choice]');
    first?.focus();
  }, [lines]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) onClose();
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [onClose]);

  // Keep the menu inside the viz host: deck x/y are canvas-local.
  const style: CSSProperties = {
    left: Math.max(8, x + 12),
    top: Math.max(8, y + 12),
  };

  return (
    <div
      ref={rootRef}
      className="edge-chooser"
      style={style}
      role="listbox"
      aria-label="Выбор связи"
    >
      <div className="edge-chooser-title">Несколько связей в точке</div>
      <ul className="edge-chooser-list">
        {lines.map((line) => {
          const key = `${line.src}\0${line.dst}`;
          return (
            <li key={key}>
              <button
                type="button"
                data-edge-choice
                className="edge-chooser-item"
                role="option"
                onClick={() => onPick(line)}
              >
                {edgeChooserLabel(line)}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="edge-chooser-cancel" onClick={onClose}>
        Отмена
      </button>
    </div>
  );
}
