import type { InventoryItem } from '../../model/character';
import { NumberField } from '../NumberField';

/** How many of an item you have: − 2 +, or ✕ to take away the last one. `min`: the ones that can't be taken away here. */
export function Qty({ item, min = 0, onChange }: { item: Pick<InventoryItem, 'name' | 'qty'>; min?: number; onChange: (qty: number) => void }) {
  const { name, qty } = item;
  const last = qty <= 1 && !min;
  return (
    <span className="ib-q">
      <button onClick={() => onChange(qty - 1)} disabled={qty <= min} aria-label={last ? `Remove ${name}` : `Remove one ${name}`}>
        {last ? '✕' : '−'}
      </button>
      <NumberField min={Math.max(1, min)} value={qty} onChange={(n) => n !== undefined && onChange(n)} aria-label={`${name} quantity`} />
      <button onClick={() => onChange(qty + 1)} aria-label={`Add another ${name}`}>
        +
      </button>
    </span>
  );
}
