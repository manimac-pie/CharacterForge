import type { InventoryItem } from '../../model/character';
import { NumberField } from '../NumberField';

/** How many of an item you have: − 2 +, or ✕ to take away the last one. */
export function Qty({ item, onChange }: { item: InventoryItem; onChange: (qty: number) => void }) {
  const { name, qty } = item;
  return (
    <span className="ib-q">
      <button onClick={() => onChange(qty - 1)} aria-label={qty > 1 ? `Remove one ${name}` : `Remove ${name}`}>
        {qty > 1 ? '−' : '✕'}
      </button>
      <NumberField min={1} value={qty} onChange={(n) => n !== undefined && onChange(n)} aria-label={`${name} quantity`} />
      <button onClick={() => onChange(qty + 1)} aria-label={`Add another ${name}`}>
        +
      </button>
    </span>
  );
}
