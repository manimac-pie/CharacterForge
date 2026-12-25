/** The form to add or change an item the user makes up. */
import { type FormEvent, useState } from 'react';
import { ARMOR_TYPES, CUSTOM_KINDS, CUSTOM_PROPS, cleanCustom, hasRange, propName } from '../../data/customItem';
import { DMG } from '../../data/itemText';
import type { CustomItem, InventoryItem } from '../../model/character';
import { NumberField } from '../NumberField';

export function CustomItemForm({ item, onSave, onCancel }: { item?: InventoryItem; onSave: (i: InventoryItem) => void; onCancel: () => void }) {
  const [name, setName] = useState(item?.name ?? '');
  const [c, setC] = useState<CustomItem>(item?.custom ?? { kind: 'gear' });
  const set = (p: Partial<CustomItem>) => setC((old) => ({ ...old, ...p }));
  const props = c.props ?? [];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSave({ name: name.trim(), qty: item?.qty ?? 1, custom: cleanCustom(c) });
  };

  return (
    <form className="cf" onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onCancel()} aria-label={item ? `Edit ${item.name}` : 'New custom item'}>
      <label className="field">
        Name
        <input className="input" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="Grandmother’s compass" />
      </label>
      <div className="seg" role="group" aria-label="Kind of item">
        {CUSTOM_KINDS.map((k) => (
          // AC means something else for armor and shields, so it starts over.
          <button key={k.value} type="button" aria-pressed={c.kind === k.value} className={c.kind === k.value ? 'on' : ''} onClick={() => c.kind !== k.value && set({ kind: k.value, ac: undefined })}>
            {k.label}
          </button>
        ))}
      </div>

      {c.kind === 'weapon' && (
        <>
          <div className="cf-grid">
            <label className="field">
              Category
              <select className="input" value={c.category ?? 'simple'} onChange={(e) => set({ category: e.target.value as CustomItem['category'] })}>
                <option value="simple">Simple</option>
                <option value="martial">Martial</option>
              </select>
            </label>
            <label className="field">
              Melee or ranged
              <select className="input" value={c.ranged ? 'ranged' : 'melee'} onChange={(e) => set({ ranged: e.target.value === 'ranged' })}>
                <option value="melee">Melee</option>
                <option value="ranged">Ranged</option>
              </select>
            </label>
            <label className="field">
              Damage
              <input className="input" value={c.dmg ?? ''} onChange={(e) => set({ dmg: e.target.value })} placeholder="1d8" />
            </label>
            <label className="field">
              Damage type
              <select className="input" value={c.dmgType ?? 'S'} onChange={(e) => set({ dmgType: e.target.value })}>
                {Object.entries(DMG).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Magic bonus
              <NumberField className="input" min={-20} max={20} allowEmpty value={c.bonus} onChange={(n) => set({ bonus: n })} placeholder="0" />
            </label>
            {props.includes('V') && (
              <label className="field">
                Two-handed damage
                <input className="input" value={c.dmg2 ?? ''} onChange={(e) => set({ dmg2: e.target.value })} placeholder="1d10" />
              </label>
            )}
            {hasRange(c) && (
              <label className="field">
                Range (ft)
                <input className="input" value={c.range ?? ''} onChange={(e) => set({ range: e.target.value })} placeholder="20/60" />
              </label>
            )}
          </div>
          <div className="chips" role="group" aria-label="Properties">
            {CUSTOM_PROPS.map((p) => (
              <button key={p} type="button" className={`chip ${props.includes(p) ? 'on' : ''}`} aria-pressed={props.includes(p)} onClick={() => set({ props: props.includes(p) ? props.filter((x) => x !== p) : [...props, p] })}>
                {propName(p)}
              </button>
            ))}
          </div>
        </>
      )}

      {c.kind === 'armor' && (
        <div className="cf-grid">
          <label className="field">
            Armor type
            <select className="input" value={c.armor ?? 'LA'} onChange={(e) => set({ armor: e.target.value as CustomItem['armor'] })}>
              {ARMOR_TYPES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Base AC
            <NumberField className="input" max={30} allowEmpty value={c.ac} onChange={(n) => set({ ac: n })} placeholder="11" />
          </label>
        </div>
      )}
      {c.kind === 'shield' && (
        <div className="cf-grid">
          <label className="field">
            AC bonus
            <NumberField className="input" max={30} allowEmpty value={c.ac} onChange={(n) => set({ ac: n })} placeholder="2" />
          </label>
        </div>
      )}

      <label className="field">
        Description (optional)
        <textarea className="input" value={c.text ?? ''} onChange={(e) => set({ text: e.target.value })} placeholder="What it looks like, what it does" />
      </label>
      <div className="row">
        <button className="btn" type="submit" disabled={!name.trim()}>
          {item ? 'Save' : 'Add item'}
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
