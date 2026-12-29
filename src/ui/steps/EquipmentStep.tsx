/**
 * The packing list: everything the character carries, starting equipment and added items together.
 * Weapons and armor come first with their numbers; a row opens in place to read about it.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { customEntity, customLine } from '../../data/customItem';
import { isArmor, isShield } from '../../data/itemCatalog';
import { type Any, rollDice } from '../../data/util';
import type { InventoryItem } from '../../model/character';
import { type Attack, COIN_KINDS, startingCoins, wornAc } from '../../rules/derive';
import { type PackRow, packRows } from '../../rules/pack';
import { AcShield } from '../AcShield';
import { Art, pathArt } from '../Art';
import { Choice } from '../Choice';
import { shownSpecs } from '../choiceProgress';
import { useApp } from '../context';
import { Entries } from '../Entries';
import { CoinBag, ItemPic } from '../ItemPic';
import { NumberField } from '../NumberField';
import { useSteady } from '../useSteady';
import { CustomItemForm } from './CustomItemForm';
import { ItemBrowser, useExtraItems } from './ItemBrowser';
import { ItemFacts, ItemKind, ItemText } from './ItemDetails';
import { Qty } from './Qty';

const COIN_NAMES = { cp: 'Copper', sp: 'Silver', ep: 'Electrum', gp: 'Gold', pp: 'Platinum' };

/** Its numbers for this character: "AC 16", "+2 AC", "+7 · 1d8 + 4 slashing". Plain gear has none. */
function useNumbers() {
  const { sheet } = useApp();
  const ac = (i: Any) => wornAc(i, sheet.abilities.dex.mod, sheet.analysis.grants.mediumDexMax);
  return (i: Any | undefined, a: Attack | undefined): ReactNode => {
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

/** One row of the list: a button with the picture, the name, the numbers and a line of notes, and what it opens. */
function Row({ id, pic, name, count, numbers, notes, open, onToggle, children }: { id: string; pic: ReactNode; name: string; count?: number; numbers?: ReactNode; notes?: string; open: boolean; onToggle: (at: HTMLElement) => void; children: ReactNode }) {
  return (
    <li className={open ? 'open' : undefined} data-key={id}>
      <button className="pack-hd" aria-expanded={open} onClick={(e) => onToggle(e.currentTarget)}>
        <span className="pack-pic">{pic}</span>
        <span className="nm">
          {name}
          {count !== undefined && count > 1 && <em> ×{count}</em>}
        </span>
        {numbers && <small>{numbers}</small>}
        {notes && <span className="ln">{notes}</span>}
      </button>
      {open && (
        <div className="pack-in" data-opened>
          {children}
        </div>
      )}
    </li>
  );
}

/** What your class gives beside what your background gives. Either can be chosen first; the other says where to choose it. */
function StartingGearParts() {
  const { view, sheet, char, goStep } = useApp();
  const gold = char.settings.startingGear === 'gold';
  const parts = sheet.analysis.gear.parts
    .map((p) => ({ ...p, specs: shownSpecs(sheet.analysis.specs.filter((s) => s.step === 'equipment' && s.id.startsWith(p.of === 'class' ? 'equip:class' : 'equip:bg'))) }))
    .filter((p) => !p.name || p.text || p.none || p.specs.length);
  if (!parts.length) return null;
  return (
    <div className="choices-block">
      {parts.map((p) => (
        <div key={p.of} className="choice-section">
          <h3>
            {p.name ?? (p.of === 'class' ? 'Class' : 'Background')} starting {gold && !p.name ? 'gold' : 'equipment'}
          </h3>
          {p.specs.map((s) => (
            <Choice key={s.id} spec={s} />
          ))}
          {p.text && (
            <div className="entries">
              <Entries entries={p.text} view={view} />
            </div>
          )}
          {p.text && <p className="small muted">The book has this as text only. Add what you choose with “Add items”.</p>}
          {p.none && <p className="small muted">The book lists no starting equipment for this {p.of}. Add what you carry with “Add items”.</p>}
          {!p.name && (
            <p className="small muted">
              Not chosen yet.{' '}
              <button className="link" onClick={() => goStep(p.of)}>
                Choose a {p.of}
              </button>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

const CUSTOM_KIND = { gear: 'Custom item', weapon: 'Custom weapon', armor: 'Custom armor', shield: 'Custom shield' };

/** `menu`: whether the item menu is open. The phone's bottom bar opens it too, so the wizard keeps it. */
export function EquipmentStep({ menu, setMenu }: { menu: boolean; setMenu: (open: boolean) => void }) {
  const { view, char, setChar, sheet, ui } = useApp();
  const { extra, setExtra, setQty } = useExtraItems();
  const numbersOf = useNumbers();
  const [open, setOpen] = useState<string>();
  // The custom item being changed, or 'new'. Kept as the item itself, since its place in the list can move.
  const [editing, setEditing] = useState<InventoryItem | 'new'>();
  // The item the menu opens at, when it's opened from one you have.
  const [start, setStart] = useState<string>();
  const steady = useSteady(150);
  const list = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => {
    setMenu(false);
    setStart(undefined);
  }, [setMenu]);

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

  // Two weapons can share a name; their attacks are in the same order as the list.
  const named = new Map<string, number>();
  const attackOf = (i: Any | undefined) => {
    if (!i?.weaponCategory) return undefined;
    const like = sheet.attacks.filter((a) => !a.cantrip && !a.unarmed && a.name === i.name);
    const nth = named.get(i.name) ?? 0;
    named.set(i.name, nth + 1);
    return like[nth] ?? like[0];
  };
  const rows = packRows(gear.items, extra).map((r) => {
    const item = r.own ? customEntity(r.own) : view.findItem(r.ref);
    const attack = attackOf(item);
    // The starting equipment sometimes writes the book's name without its capitals.
    const name = item && item.name.toLowerCase() === r.name.toLowerCase() ? String(item.name) : r.name;
    return { r: { ...r, name }, item, numbers: numbersOf(item, attack), notes: r.own ? customLine(r.own) : attack?.notes };
  });
  const fighting = rows.filter((x) => x.numbers);
  const other = rows.filter((x) => !x.numbers);
  // What you attack with that isn't in the pack.
  const others = sheet.attacks.filter((a) => a.cantrip || a.unarmed);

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
    closeMenu();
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

  const row = ({ r, item, numbers, notes }: (typeof rows)[number]) =>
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
        notes={notes}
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
          {item && !r.own && r.at !== undefined && (
            <button
              className="link"
              onClick={() => {
                setStart(r.ref);
                setMenu(true);
              }}
            >
              Open in item menu
            </button>
          )}
          {(r.ref || r.own) && <Qty item={r} min={r.start} onChange={(n) => setCount(r, n)} />}
        </div>
      </Row>
    );

  return (
    <div className="pack" ref={list}>
      {ui.showArt && <Art className="head-art" art={pathArt(view, 'book/XPHB/180-07-006.wizard-familiar-shopping.webp')} show />}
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
        <AcShield ac={sheet.ac} note={sheet.acNote} more={sheet.gearNotes} />
      </div>
      {!gear.goldAvailable && !gold && <p className="xs muted">{sheet.analysis.classes.length ? `${sheet.analysis.classes[0].cls.name} has no starting gold.` : 'Choose a class first to start with gold.'}</p>}
      {gear.notes.map((n, i) => (
        <p key={i} className="small muted">
          {n}
        </p>
      ))}
      {gold && gear.goldDice && (
        <button className="btn secondary sm" onClick={rollGold}>
          Roll {gear.goldDice.text} GP
        </button>
      )}
      <StartingGearParts />

      {fighting.length > 0 && <ul className="pack-list big">{fighting.map(row)}</ul>}
      {others.length > 0 && (
        <ul className="pack-cast" aria-label="Cantrips and unarmed strikes">
          {others.map((a, i) => (
            <li key={i}>
              <span className="nm">{a.name}</span> <b>{a.bonus}</b>
              {[a.damage, a.notes].filter(Boolean).map((t) => ` · ${t}`)}
            </li>
          ))}
        </ul>
      )}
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
            <i aria-hidden="true">+</i> Add items
          </button>
          <button className="btn secondary" onClick={addCustom}>
            Add custom item
          </button>
        </div>
      )}
      {menu && <ItemBrowser start={start} onClose={closeMenu} onCustom={addCustom} />}
    </div>
  );
}
