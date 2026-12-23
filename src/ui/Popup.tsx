import { type ReactNode, useEffect } from 'react';
import { useIsPhone } from './steps/ClassSheet';

interface Props {
  title: string;
  onClose: () => void;
  foot: ReactNode;
  children: ReactNode;
  className?: string;
  /** Shows "‹ title" as a way back instead of the heading. */
  onBack?: () => void;
  /** The content lays itself out (its own scrolling panes) instead of sitting in one scrolling body. */
  bare?: boolean;
}

/** A centred popup on laptops/PCs, a slide-up sheet on phones (same look as the class and species pickers). */
export function Popup({ title, onClose, foot, children, className = '', onBack, bare }: Props) {
  const phone = useIsPhone();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className={`sheet-back ${phone ? '' : 'popup'}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet set-pop ${phone ? '' : 'popup'} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="set-pop-h">
          {onBack ? (
            <button className="hb-back" onClick={onBack}>
              ‹ {title}
            </button>
          ) : (
            <h2>{title}</h2>
          )}
          <button className="ts-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {bare ? children : <div className="sheet-body set-pop-b">{children}</div>}
        <div className="sheet-foot">{foot}</div>
      </div>
    </div>
  );
}
