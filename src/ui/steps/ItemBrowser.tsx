/**
 * The item menu: categories and filters, the list, and the item you're reading, side by side.
 * On phones it fills the screen: an item opens right under its row, and the filters come up as a sheet.
 */
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  type CatalogItem,
  ITEM_CATEGORIES,
  type ItemCategory,
  type ItemFilter,
  filterItems,
  itemCatalog,
  itemCost,
  itemFacets,
  itemLine,
  itemType,
} from '../../data/itemCatalog';
import { type Any, refOf } from '../../data/util';
import type { InventoryItem } from '../../model/character';
import { isWeaponProficient } from '../../rules/weapons';
import { useApp } from '../context';
import { ItemPic } from '../ItemPic';
import { useSteady } from '../useSteady';
import { useIsPhone } from './ClassSheet';
import { sourceName } from './common';
import { ItemFacts, ItemKind, ItemText } from './ItemDetails';

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** The items the character has besides their starting equipment, and adding or taking one away. */
export function useExtraItems() {
  const { char, setChar } = useApp();
  const extra = char.equipment.extra;
  const setExtra = useCallback((fn: (e: InventoryItem[]) => InventoryItem[]) => setChar((c) => ({ ...c, equipment: { ...c.equipment, extra: fn(c.equipment.extra) } })), [setChar]);
  const setQty = useCallback((at: number, qty: number) => setExtra((e) => (qty > 0 ? e.map((x, i) => (i === at ? { ...x, qty } : x)) : e.filter((_, i) => i !== at))), [setExtra]);
  const add = useCallback(
    (ref: string, name: string) =>
      setExtra((e) => {
        const at = e.findIndex((x) => same(x.ref, ref));
        return at < 0 ? [...e, { name, ref, qty: 1 }] : e.map((x, i) => (i === at ? { ...x, qty: x.qty + 1 } : x));
      }),
    [setExtra],
  );
  const remove = useCallback(
    (ref: string) =>
      setExtra((e) => {
        const at = e.findIndex((x) => same(x.ref, ref));
        return at < 0 ? e : e.flatMap((x, i) => (i !== at ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []));
      }),
    [setExtra],
  );
  return { extra, setExtra, setQty, add, remove };
}

/** + adds one; once you have some it's − 2 +. */
const Count = memo(function Count({ n, name, itemRef, onAdd, onRemove }: { n: number; name: string; itemRef: string; onAdd: (ref: string, name: string) => void; onRemove: (ref: string) => void }) {
  return (
    <span className="ib-q" onClick={(e) => e.stopPropagation()}>
      {n > 0 && (
        <>
          <button onClick={() => onRemove(itemRef)} aria-label={`Remove one ${name}`}>
            −
          </button>
          <b>{n}</b>
        </>
      )}
      <button onClick={() => onAdd(itemRef, name)} aria-label={n ? `Add another ${name}` : `Add ${name}`}>
        +
      </button>
    </span>
  );
});

const Row = memo(function Row({ c, on, open, n, onRead, onAdd, onRemove, children }: { c: CatalogItem; on: boolean; /** Phones: whether it's unfolded. */ open?: boolean; children?: ReactNode; n: number; onRead: (ref: string, at?: HTMLElement) => void; onAdd: (ref: string, name: string) => void; onRemove: (ref: string) => void }) {
  const line = itemLine(c);
  const name = useRef<HTMLButtonElement>(null);
  const read = () => onRead(c.ref, name.current ?? undefined);
  const row = (
    <>
      <ItemPic item={c.item} tilt />
      <span className="tx">
        <button ref={name} className="nm" aria-pressed={open === undefined ? on : undefined} aria-expanded={open} onClick={(e) => (e.stopPropagation(), read())}>
          {c.name}
        </button>
        {line && <small>{line}</small>}
      </span>
      <span className="c">{itemCost(c.item)}</span>
      {c.bases ? (
        <span className="ib-q">
          <button className="ib-pick" onClick={(e) => (e.stopPropagation(), read())} aria-label={`Choose which ${c.name}`}>
            {n > 0 ? <b>{n}</b> : 'Choose'}
          </button>
        </span>
      ) : (
        <Count n={n} name={c.name} itemRef={c.ref} onAdd={onAdd} onRemove={onRemove} />
      )}
    </>
  );
  if (open === undefined)
    return (
      <li className={`ib-row ${on ? 'cur' : ''}`} onClick={read}>
        {row}
      </li>
    );
  return (
    <li className={open ? 'ib-open' : undefined}>
      <div className="ib-row" onClick={read}>
        {row}
      </div>
      {open && (
        <div className="ib-in" data-opened>
          {children}
        </div>
      )}
    </li>
  );
});

export function ItemBrowser({ start, onClose, onCustom }: { start?: string; onClose: () => void; /** Closes the menu to make an item of your own. */ onCustom: () => void }) {
  const { view, sheet } = useApp();
  const phone = useIsPhone();
  const { extra, add, remove } = useExtraItems();
  const g = sheet.analysis.grants;
  const all = useMemo(() => itemCatalog(view), [view]);

  // Opened from an item you have: start there.
  const [first] = useState(() => {
    const own = view.findItem(start);
    const c = own && all.find((x) => same(x.ref, own._variant ?? refOf(own)));
    return { c, base: own?._base as string | undefined };
  });
  const [cat, setCat] = useState<ItemCategory>(first.c?.cat ?? 'Weapons');
  const [q, setQ] = useState('');
  const [picks, setPicks] = useState<ItemFilter['picks']>({});
  const [proficient, setProficient] = useState(false);
  const [cur, setCur] = useState<string | undefined>(first.c?.ref);
  const [filtering, setFiltering] = useState(false);
  const [baseOf, setBaseOf] = useState<Record<string, string>>(first.c?.bases && first.base ? { [first.c.ref]: first.base } : {});

  const isProficient = useCallback(
    (i: Any) => (i.weaponCategory ? isWeaponProficient(g.weapons, i) : g.armor.has({ LA: 'light', MA: 'medium', HA: 'heavy', S: 'shield' }[itemType(i)] ?? '')),
    [g],
  );
  const canProf = cat === 'Weapons' || cat === 'Armor';
  const filter: ItemFilter = { cat, q, picks, only: canProf && proficient ? (c) => isProficient(c.item) : undefined };
  const shown = filterItems(all, filter);
  const facets = itemFacets(all, filter);
  const nPicks = Object.values(picks).reduce((n, v) => n + (v?.length ?? 0), 0) + (filter.only ? 1 : 0);
  const elsewhere = !shown.length && q.trim() && (cat !== 'All' || nPicks > 0) ? filterItems(all, { cat: 'All', q, picks: {} }).length : 0;
  const reading = shown.find((c) => c.ref === cur) ?? (phone ? undefined : shown[0]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    const put = (ref: string, n: number) => m.set(ref.toLowerCase(), (m.get(ref.toLowerCase()) ?? 0) + n);
    for (const x of extra) {
      if (!x.ref) continue;
      put(x.ref, x.qty);
      const group = view.findItem(x.ref)?._variant;
      if (group) put(group, x.qty);
    }
    return m;
  }, [extra, view]);
  const have = (ref: string) => counts.get(ref.toLowerCase()) ?? 0;

  const openCat = (c: ItemCategory) => {
    setCat(c);
    setPicks({});
    setProficient(false);
    setCur(undefined);
  };
  const clear = () => {
    setPicks({});
    setProficient(false);
  };
  const steady = useSteady();
  const read = useCallback(
    (ref: string, at?: HTMLElement) => {
      if (phone && at) steady(at);
      setCur((was) => (phone && was === ref ? undefined : ref));
    },
    // `steady` only writes to a ref, so the first one will do; the rows rely on this not changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phone],
  );

  // Every list starts at its top; a new item starts at the top of its text.
  const list = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listKey = JSON.stringify([cat, q, picks, proficient]);
  const listed = useRef(listKey);
  useEffect(() => {
    // Still the list it opened with: go to the item it was opened from.
    if (listed.current !== listKey) (phone ? grid : list).current?.scrollTo({ top: 0 });
    else if (phone) grid.current?.querySelector('.ib-open')?.scrollIntoView({ block: 'start' });
    else list.current?.querySelector('.ib-row.cur')?.scrollIntoView({ block: 'center' });
    listed.current = listKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);
  useEffect(() => {
    reader.current?.scrollTo({ top: 0 });
  }, [reading?.ref]);
  useEffect(() => {
    if (!phone) search.current?.focus({ preventScroll: true });
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (phone && filtering) setFiltering(false);
      else if (phone && cur) setCur(undefined);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phone, filtering, cur, onClose]);

  const checks = (
    <>
      {(canProf || nPicks > 0) && (
        <div className="ib-fg">
          {canProf && (
            <label className="ib-ck">
              <input type="checkbox" checked={proficient} onChange={(e) => setProficient(e.target.checked)} />
              Proficient only
            </label>
          )}
          {nPicks > 0 && (
            <button className="sps-more" onClick={clear}>
              Clear filters
            </button>
          )}
        </div>
      )}
      {facets.map((f) => (
        <fieldset key={f.name} className="ib-fg">
          <legend>{f.name}</legend>
          {f.options.map((o) => {
            const now = picks[f.name] ?? [];
            const on = now.includes(o.value);
            return (
              <label key={o.value} className={`ib-ck ${o.count || on ? '' : 'none'}`}>
                <input type="checkbox" checked={on} onChange={() => setPicks({ ...picks, [f.name]: on ? now.filter((x) => x !== o.value) : [...now, o.value] })} />
                <span>{f.name === 'Book' ? sourceName(view, o.value) : o.value}</span>
                <i>{o.count}</i>
              </label>
            );
          })}
        </fieldset>
      ))}
    </>
  );

  const card = reading && (
    <Reader
      c={reading}
      base={baseOf[reading.ref]}
      onBase={(b) => setBaseOf({ ...baseOf, [reading.ref]: b })}
      suggest={(bases) => bases.find((b) => sheet.inventory.some((x) => same(x.ref, refOf(b)))) ?? bases.find(isProficient) ?? bases[0]}
      have={have}
      onAdd={add}
      onRemove={remove}
      inline={phone}
    />
  );

  const kinds = [...new Set(shown.map((c) => c.kind))];
  const total = extra.reduce((n, x) => n + x.qty, 0);
  return createPortal(
    <div className={`ib-back ${phone ? 'phone' : ''}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ib" role="dialog" aria-modal="true" aria-label="Items">
        <div className="ib-head">
          <h2>Items</h2>
          <input ref={search} className="sps-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${cat === 'All' ? 'all items' : cat.toLowerCase()}…`} aria-label="Search items" />
          <button className="ib-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {phone && (
          <div className="ib-bar">
            <div className="sps-levels" role="tablist">
              {ITEM_CATEGORIES.map((c) => (
                <button key={c} role="tab" aria-selected={c === cat} className={c === cat ? 'on' : ''} onClick={() => openCat(c)}>
                  {c}
                </button>
              ))}
            </div>
            <div className="ib-line">
              <button className={nPicks ? 'on' : ''} onClick={() => setFiltering(true)}>
                Filters{nPicks > 0 && ` (${nPicks})`} ▾
              </button>
              {nPicks > 0 && (
                <button className="sps-more" onClick={clear}>
                  Clear
                </button>
              )}
              <span>
                {shown.length} item{shown.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        )}
        <div className="ib-grid" ref={grid}>
          {!phone && (
            <div className="ib-side">
              <div className="ib-cats">
                {ITEM_CATEGORIES.map((c) => (
                  <button key={c} aria-pressed={c === cat} className={c === cat ? 'on' : ''} onClick={() => openCat(c)}>
                    {c}
                    <i>{c === 'All' ? all.length : all.filter((x) => x.cat === c).length}</i>
                  </button>
                ))}
              </div>
              {checks}
            </div>
          )}
          <div className="ib-list" ref={list}>
            {kinds.map((k) => (
              <section key={k}>
                <h3>{k}</h3>
                <ul>
                  {shown
                    .filter((c) => c.kind === k)
                    .map((c) => (
                      <Row key={c.ref} c={c} on={!phone && c === reading} open={phone ? c === reading : undefined} n={have(c.ref)} onRead={read} onAdd={add} onRemove={remove}>
                        {phone && c === reading && card}
                      </Row>
                    ))}
                </ul>
              </section>
            ))}
            {!shown.length && (
              <p className="ib-none">
                No items match.{' '}
                {elsewhere > 0 && (
                  <button className="sps-more" onClick={() => openCat('All')}>
                    Show {elsewhere} in all items
                  </button>
                )}
              </p>
            )}
          </div>
          {!phone && (
            <div className={`ib-reader ${card ? 'paper' : ''}`}>
              <i className="base" />
              <div className="ib-scroll" ref={reader}>
                {card}
              </div>
            </div>
          )}
        </div>
        <div className="ib-foot">
          <span>
            {total > 0 ? (
              <>
                <b>{total} added</b> · {extra.map((x) => (x.qty > 1 ? `${x.name} ×${x.qty}` : x.name)).join(', ')}
              </>
            ) : (
              'Nothing added yet'
            )}
          </span>
          {phone && (
            <button className="btn secondary" onClick={onCustom}>
              Add custom item
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Done
          </button>
        </div>
        {phone && filtering && (
          <>
            <div className="ib-dim" onClick={() => setFiltering(false)} />
            <div className="ib-sheet" role="dialog" aria-label="Filters">
              <button className="ib-x" onClick={() => setFiltering(false)} aria-label="Close">
                ✕
              </button>
              {checks}
              <button className="btn" onClick={() => setFiltering(false)}>
                Show {shown.length} item{shown.length === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.querySelector('.app') ?? document.body,
  );
}

/** The item's picture, numbers and book text. A variant ("+1 Weapon") first asks which item it's made from. */
function Reader({
  c,
  base,
  onBase,
  suggest,
  have,
  onAdd,
  onRemove,
  inline,
}: {
  c: CatalogItem;
  base?: string;
  onBase: (ref: string) => void;
  suggest: (bases: Any[]) => Any;
  have: (ref: string) => number;
  onAdd: (ref: string, name: string) => void;
  onRemove: (ref: string) => void;
  /** Under its own row, which already has the name and the + button. */
  inline?: boolean;
}) {
  const { view } = useApp();
  const variant = c.bases && view.data.magicVariants.find((v) => refOf(v) === c.ref);
  const from = c.bases && (c.bases.find((b) => refOf(b) === base) ?? suggest(c.bases));
  const i: Any = variant && from ? view.variantItem(variant, from) : c.item;
  const ref = refOf(i);
  const n = have(ref);
  return (
    <div className="ib-card">
      <ItemPic item={i} tilt={inline} />
      <div className="eyebrow">
        {sourceName(view, i.source)}
        {i.page ? ` p. ${i.page}` : ''}
      </div>
      {(!inline || variant) && <h2>{variant ? i.name : c.name}</h2>}
      <ItemKind item={i} kind={c.kind} />
      {c.bases && c.bases.length > 1 && (
        <label className="ib-base">
          Made from
          <select value={refOf(from!)} onChange={(e) => onBase(e.target.value)}>
            {c.bases.map((b) => (
              <option key={refOf(b)} value={refOf(b)}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {(!inline || c.bases) && (
        <div className="ib-act">
          {n > 0 ? (
            <Count n={n} name={i.name} itemRef={ref} onAdd={onAdd} onRemove={onRemove} />
          ) : (
            <button className="btn" onClick={() => onAdd(ref, i.name)}>
              Add to equipment
            </button>
          )}
        </div>
      )}
      <ItemFacts item={i} />
      <ItemText item={i} />
    </div>
  );
}
