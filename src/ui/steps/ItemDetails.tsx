/** What there is to read about an item: its kind, its numbers and its book text. Used by the item menu and the packing list. */
import { classify, itemAc, itemCost, itemDamage, itemMastery, itemPropsLong, itemRarity, itemRules, itemWeight, kindName } from '../../data/itemCatalog';
import { isMundane } from '../../data/magicItems';
import { masteryEntries } from '../../data/itemText';
import type { Any } from '../../data/util';
import { useApp } from '../context';
import { Entries, InlineText } from '../Entries';

/** "Martial Melee Weapon", "Wondrous Item, Rare (Requires Attunement)". */
export function ItemKind({ item: i, kind }: { item: Any; kind?: string }) {
  const { view } = useApp();
  return (
    <div className="type">
      {kindName(kind ?? classify(i).kind)}
      {!isMundane(i) && `, ${itemRarity(i)}`}
      {i.reqAttune && (
        <>
          {' '}
          {i.reqAttune === 'optional' ? (
            '(Attunement Optional)'
          ) : (
            <>
              (Requires Attunement
              {typeof i.reqAttune === 'string' && (
                <>
                  {' '}
                  <InlineText text={i.reqAttune} view={view} />
                </>
              )}
              )
            </>
          )}
        </>
      )}
    </div>
  );
}

export function ItemFacts({ item: i }: { item: Any }) {
  const facts: [string, string][] = [
    ['Damage', itemDamage(i)],
    ['Armor Class', itemAc(i)],
    ['Strength', i.strength ? `Str ${i.strength}` : ''],
    ['Stealth', i.stealth ? 'Disadvantage' : ''],
    ['Properties', itemPropsLong(i)],
    ['Mastery', itemMastery(i).join(', ')],
    ['Weight', itemWeight(i)],
    ['Cost', isMundane(i) ? itemCost(i) : ''],
  ];
  const real = facts.filter(([, v]) => v);
  if (!real.length) return null;
  return (
    <div className="sps-facts">
      {real.map(([k, v]) => (
        <div key={k}>
          <b>{k}:</b> {v}
        </div>
      ))}
    </div>
  );
}

export function ItemText({ item: i }: { item: Any }) {
  const { view } = useApp();
  const src = view.settings.edition === '2024' ? 'XPHB' : 'PHB';
  return (
    <div className="entries">
      {i.entries && <Entries entries={i.entries} view={view} />}
      <Entries entries={[...masteryEntries(i, view.data.itemMasteries, src), ...itemRules(view, i)]} view={view} />
    </div>
  );
}
