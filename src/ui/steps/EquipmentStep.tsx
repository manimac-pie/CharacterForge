/**
 * The packing list: everything the character carries, starting equipment and added items together.
 * Weapons and armor come first with their numbers; a row opens in place to read about it.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { customEntity } from '../../data/customItem';
import { isArmor, isShield } from '../../data/itemCatalog';
import { type Any, rollDice } from '../../data/util';
import type { InventoryItem } from '../../model/character';
import { COIN_KINDS, startingCoins, wornAc } from '../../rules/derive';
import { type PackRow, packRows } from '../../rules/pack';
import { AcShield } from '../AcShield';
import { useApp } from '../context';
import { CoinBag, ItemPic } from '../ItemPic';
import { NumberField } from '../NumberField';
import { useSteady } from '../useSteady';
import { StepChoices } from './common';
import { CustomItemForm } from './CustomItemForm';
import { ItemBrowser, useExtraItems } from './ItemBrowser';
import { ItemFacts, ItemKind, ItemText } from './ItemDetails';
import { Qty } from './Qty';

const COIN_NAMES = { cp: 'Copper', sp: 'Silver', ep: 'Electrum', gp: 'Gold', pp: 'Platinum' };

/** Its numbers for this character: "AC 16", "+2 AC", "+7 · 1d8 + 4 slashing". Plain gear has none. */
function useNumbers() {
  const { sheet } = useApp();
  const ac = (i: Any) => wornAc(i, sheet.abilities.dex.mod, sheet.analysis.grants.mediumDexMax);
  return (i: Any | undefined): ReactNode => {
    if (!i) return null;
    if (isArmor(i))
      return (
        <>
          AC <b>{ac(i)}</b>
        </>
      );
    if (isShield(i))
      return (
        <>
          <b>+{ac(i)}</b> AC
        </>
      );
    const a = i.weaponCategory && sheet.attacks.find((x) => x.name === i.name);
    return a ? (
      <>
        <b>{a.bonus}</b>
        {a.damage && ` · ${a.damage}`}
      </>
    ) : null;
  };
}

/** Drawn when an item has no picture. */
function Symbol({ item }: { item?: Any }) {
  return (
    <svg className="pack-sym" viewBox="0 0 24 24" aria-hidden="true">
      {isArmor(item) || isShield(item) ? (
        <path d="M5 4H19V12C19 16.500 16 19.500 12 21C8 19.500 5 16.500 5 12Z" />
      ) : item?.weaponCategory ? (
        <path d="M20 4 9.500 14.500M20 4 19 8 11.500 15.500M20 4 16 5 8.500 12.500M6.500 11.500 12.500 17.500M8.500 15.500 4 20" />
      ) : (
        <path d="M9 7C6 10 4.500 12.500 4.500 15.500C4.500 18.500 7 20 12 20S19.500 18.500 19.500 15.500C19.500 12.500 18 10 15 7M8 7H16M9 7 7.500 4H16.500L15 7" />
      )}
    </svg>
  );
}

/** One row of the list: a button with the picture, the name and the numbers, and what it opens. */
function Row({ id, pic, name, count, numbers, open, onToggle, children }: { id: string; pic: ReactNode; name: string; count?: number; numbers?: ReactNode; open: boolean; onToggle: (at: HTMLElement) => void; children: ReactNode }) {
  return (
    <li className={open ? 'open' : undefined} data-key={id}>
      <button className="pack-hd" aria-expanded={open} onClick={(e) => onToggle(e.currentTarget)}>
        <span className="pack-pic">{pic}</span>
        <span className="nm">
          {name}
          {count !== undefined && count > 1 && <em> ×{count}</em>}
        </span>
        {numbers && <small>{numbers}</small>}
      </button>
      {open && (
        <div className="pack-in" data-opened>
          {children}
        </div>
      )}
    </li>
  );
}

const CUSTOM_KIND = { gear: 'Custom item', weapon: 'Custom weapon', armor: 'Custom armor', shield: 'Custom shield' };

/** `menu`: whether the item menu is open. The phone's bottom bar opens it too, so the wizard keeps it. */
export function EquipmentStep({ menu, setMenu }: { menu: boolean; setMenu: (open: boolean) => void }) {
  const { view, char, setChar, sheet } = useApp();
  const { extra, setExtra, setQty } = useExtraItems();
  const numbersOf = useNumbers();
  const [open, setOpen] = useState<string>();
  // The custom item being changed, or 'new'. Kept as the item itself, since its place in the list can move.
  const [editing, setEditing] = useState<InventoryItem | 'new'>();
  // Once the starting choices are made they fold away; this brings them back until something else is picked.
  const [changing, setChanging] = useState<string>();
  const steady = useSteady(130);
  const list = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenu(false), [setMenu]);

  const gear = sheet.analysis.gear;
  const gold = char.settings.startingGear === 'gold';
  const setMode = (m: 'equipment' | 'gold') => setChar((c) => ({ ...c, settings: { ...c.settings, startingGear: m } }));
  // The boxes show what you have; the character keeps the difference from the starting equipment.
  const setCoin = (k: (typeof COIN_KINDS)[number], total: number) =>
    setChar((c) => ({ ...c, equipment: { ...c.equipment, coins: { ...c.equipment.coins, [k]: total - startingCoins(gear.cp)[k] } } }));
  const rollGold = () => {
    const d = gear.goldDice;
    if (!d) return;
    const total = rollDice(d.count, d.faces).reduce((a, b) => a + b, 0) * d.mult;
    setChar((c) => ({ ...c, equipment: { ...c.equipment, coins: { ...c.equipment.coins, gp: total } } }));
  };

  const specs = sheet.analysis.specs.filter((s) => s.step === 'equipment');
  const picked = JSON.stringify(specs.map((s) => char.choices[s.id]));
  const unfinished = sheet.warnings.some((w) => w.step === 'equipment');
  const reopened = changing === picked;

  const rows = packRows(gear.items, extra).map((r) => {
    const item = r.own ? customEntity(r.own) : view.findItem(r.ref);
    // The starting equipment sometimes writes the book's name without its capitals.
    const name = item && item.name.toLowerCase() === r.name.toLowerCase() ? String(item.name) : r.name;
    return { r: { ...r, name }, item, numbers: numbersOf(item) };
  });
  const fighting = rows.filter((x) => x.numbers);
  const other = rows.filter((x) => !x.numbers);

  const toggle = (key: string) => (at: HTMLElement) => {
    steady(at);
    setEditing(undefined);
    setOpen((was) => (was === key ? undefined : key));
  };
  const setCount = (r: PackRow, n: number) => {
    const more = n - r.start;
    if (n <= 0) setOpen(undefined);
    if (r.at !== undefined) setQty(r.at, more);
    else if (more > 0) setExtra((e) => [...e, { name: r.name, ref: r.ref, qty: more }]);
  };

  const addCustom = () => {
    setMenu(false);
    setOpen(undefined);
    setEditing('new');
  };
  const saved = useRef<string>(undefined);
  const save = (item: InventoryItem) => {
    const at = editing !== 'new' && editing ? extra.indexOf(editing) : -1;
    setExtra((ex) => (at >= 0 ? ex.map((x, i) => (i === at ? item : x)) : [...ex, item]));
    saved.current = `own:${at >= 0 ? at : extra.length}`;
    setEditing(undefined);
    setOpen(undefined);
  };
  // Back to the item just saved, which can be anywhere in the list.
  useEffect(() => {
    if (!saved.current) return;
    const el = list.current?.querySelector<HTMLElement>(`[data-key="${saved.current}"] .pack-hd`);
    saved.current = undefined;
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  });
  const cancel = () => setEditing(undefined);
  // The whole form in sight, clear of the bars.
  useEffect(() => {
    if (editing) list.current?.querySelector('.pack-form')?.scrollIntoView({ block: 'nearest' });
  }, [editing]);

  const coins = [...COIN_KINDS].reverse().filter((k) => sheet.coins[k]);
  const purse = coins.map((k) => `${sheet.coins[k].toLocaleString('en-US')} ${k.toUpperCase()}`).join(', ') || '0 GP';
  const inCoins = (cp: number) => {
    const c = startingCoins(cp);
    return [...COIN_KINDS]
      .reverse()
      .filter((k) => c[k])
      .map((k) => `${c[k]} ${k.toUpperCase()}`)
      .join(', ');
  };

  const row = ({ r, item, numbers }: (typeof rows)[number]) =>
    r.own && r.own === editing ? (
      <li key={r.key} className="pack-form">
        <CustomItemForm item={r.own} onSave={save} onCancel={cancel} />
      </li>
    ) : (
      <Row
        key={r.key}
        id={r.key}
        pic={<ItemPic item={item ?? { name: r.name, source: 'Custom' }} tilt fallback={<Symbol item={item} />} />}
        name={r.name}
        count={r.qty}
        numbers={numbers}
        open={open === r.key}
        onToggle={toggle(r.key)}
      >
        <ItemPic item={item ?? { name: r.name, source: 'Custom' }} tilt />
        {r.own ? <div className="type">{CUSTOM_KIND[r.own.custom?.kind ?? 'gear']}</div> : item && <ItemKind item={item} />}
        {item && <ItemFacts item={item} />}
        {r.own?.custom?.text && (
          <div className="entries">
            {r.own.custom.text.split(/\n+/).map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </div>
        )}
        {item && !r.own && <ItemText item={item} />}
        <div className="pack-ft">
          {r.from.length > 0 && <span className="from">From {r.from.join(' and ')}</span>}
          {r.own && (
            <button className="link" onClick={() => setEditing(r.own)}>
              Edit
            </button>
          )}
          {(r.ref || r.own) && <Qty item={r} min={r.start} onChange={(n) => setCount(r, n)} />}
        </div>
      </Row>
    );

  return (
    <div className="pack" ref={list}>
      <div className="pack-top">
        <div className="radios" role="radiogroup" aria-label="How do you want to start?">
          <label>
            <input type="radio" name="starting-gear" checked={!gold} onChange={() => setMode('equipment')} />
            Starting equipment
          </label>
          <label>
            <input type="radio" name="starting-gear" checked={gold} onChange={() => setMode('gold')} disabled={!gear.goldAvailable && !gold} />
            Starting gold
          </label>
        </div>
        <AcShield ac={sheet.ac} note={sheet.acNote} />
      </div>
      {!gear.goldAvailable && !gold && <p className="xs muted">Choose a class and background first to see the gold option.</p>}
      {gear.notes.map((n, i) => (
        <p key={i} className="small muted">
          {n}
        </p>
      ))}
      {gold && gear.goldDice && (
        <button className="btn secondary sm" onClick={rollGold}>
          🎲 Roll {gear.goldDice.text} GP
        </button>
      )}
      {(unfinished || reopened) && <StepChoices step="equipment" />}
      {specs.length > 0 && !unfinished && (
        <button className="link pack-start" aria-expanded={reopened} onClick={() => setChanging(reopened ? undefined : picked)}>
          {reopened ? 'Done' : 'Change starting equipment'}
        </button>
      )}
      {!gold && !specs.length && !rows.length && <p className="muted small">Choose a class and background to see starting equipment.</p>}

      {fighting.length > 0 && <ul className="pack-list big">{fighting.map(row)}</ul>}
      <ul className="pack-list">
        {other.map(row)}
        <Row id="coins" pic={<CoinBag fallback={<Symbol />} />} name={purse} open={open === 'coins'} onToggle={toggle('coins')}>
          {gear.cpFrom.length > 0 && <div className="type">{gear.cpFrom.map((x) => `${inCoins(x.cp)} from ${x.from}`).join(', ')}</div>}
          <div className="pack-coins">
            {[...COIN_KINDS].reverse().map((k) => (
              <label key={k} title={`${COIN_NAMES[k]} pieces`}>
                <i className={k} />
                <NumberField value={sheet.coins[k]} emptyValue={0} onChange={(n) => setCoin(k, n ?? 0)} aria-label={`${COIN_NAMES[k]} pieces`} />
                {k.toUpperCase()}
              </label>
            ))}
          </div>
        </Row>
        {editing === 'new' && (
          <li className="pack-form">
            <CustomItemForm onSave={save} onCancel={cancel} />
          </li>
        )}
      </ul>
      {editing !== 'new' && (
        <div className="pack-add">
          <button className="btn wide-only" onClick={() => setMenu(true)}>
            + Add items
          </button>
          <button className="btn secondary" onClick={addCustom}>
            Add custom item
          </button>
        </div>
      )}
      {menu && <ItemBrowser onClose={closeMenu} onCustom={addCustom} />}
    </div>
  );
}
