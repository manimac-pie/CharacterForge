import { ABILITIES, ABILITY_NAMES, type Ability, rollDice, signed } from '../../data/util';
import { ABILITY_METHOD_LABELS, type AbilityMethod } from '../../model/settings';
import { POINT_BUY_COST, STANDARD_ARRAY, pointBuySpent } from '../../rules/derive';
import { ChoiceList } from '../Choice';
import { useApp } from '../context';

function roll4d6(): number {
  const d = rollDice(4, 6).sort((a, b) => a - b);
  return d[1] + d[2] + d[3];
}

export function AbilitiesStep() {
  const { char, setChar, sheet } = useApp();
  const { method, base, rolls } = char.abilities;
  const methods = char.settings.abilityMethods;
  const setBase = (b: Record<Ability, number>) => setChar((c) => ({ ...c, abilities: { ...c.abilities, base: b } }));
  const setMethod = (m: AbilityMethod) =>
    setChar((c) => {
      let b = c.abilities.base;
      if (m === 'pointbuy') b = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
      if (m === 'standard') b = Object.fromEntries(ABILITIES.map((a, i) => [a, STANDARD_ARRAY[i]])) as Record<Ability, number>;
      if (m === 'roll' && c.abilities.rolls?.length === 6) b = Object.fromEntries(ABILITIES.map((a, i) => [a, c.abilities.rolls![i]])) as Record<Ability, number>;
      return { ...c, abilities: { ...c.abilities, method: m, base: b } };
    });

  /** Assign a pool value to an ability, swapping with whichever ability currently holds it. */
  const assign = (ab: Ability, value: number, pool: number[]) => {
    const next = { ...base };
    const takenByOthers = ABILITIES.filter((a) => a !== ab && base[a] === value).length;
    const copies = pool.filter((v) => v === value).length;
    if (takenByOthers >= copies) {
      const holder = ABILITIES.find((a) => a !== ab && base[a] === value);
      if (holder) next[holder] = base[ab];
    }
    next[ab] = value;
    setBase(next);
  };

  const spent = pointBuySpent(base);
  const bonusSpecs = sheet.analysis.specs.filter((s) => s.kind === 'ability' || (s.kind === 'alt' && /ability/.test(s.id)));

  return (
    <>
      <div className="panel pad">
        <div className="seg" role="tablist">
          {methods.map((m) => (
            <button key={m} className={method === m ? 'on' : ''} onClick={() => setMethod(m)}>
              {ABILITY_METHOD_LABELS[m].split(' (')[0]}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ margin: '10px 0 14px' }}>
          {method === 'pointbuy' && (
            <>
              Spend 27 points; scores range from 8 to 15.{' '}
              <b style={{ color: spent > 27 ? 'var(--warn)' : 'var(--ink)' }}>{27 - spent} points left.</b>
            </>
          )}
          {method === 'standard' && 'Assign 15, 14, 13, 12, 10 and 8 to your abilities.'}
          {method === 'roll' && (
            <>
              Roll 4d6 six times, dropping the lowest die each time, then assign the totals.{' '}
              <button
                className="btn xs"
                onClick={() => {
                  const r = Array.from({ length: 6 }, roll4d6);
                  setChar((c) => ({ ...c, abilities: { ...c.abilities, rolls: r, base: Object.fromEntries(ABILITIES.map((a, i) => [a, r[i]])) as Record<Ability, number> } }));
                }}
              >
                🎲 {rolls?.length ? 'Roll again' : 'Roll'}
              </button>{' '}
              {rolls?.length ? <span>Rolled: {rolls.join(', ')}</span> : null}
            </>
          )}
          {method === 'manual' && 'Type in any scores your table agreed on.'}
        </p>
        <table className="abil-table">
          <thead>
            <tr>
              <th>Ability</th>
              <th style={{ textAlign: 'center' }}>Base</th>
              <th style={{ textAlign: 'center' }}>Bonuses</th>
              <th style={{ textAlign: 'center' }}>Score</th>
              <th style={{ textAlign: 'center' }}>Modifier</th>
            </tr>
          </thead>
          <tbody>
            {ABILITIES.map((ab) => {
              const line = sheet.abilities[ab];
              return (
                <tr key={ab}>
                  <td>
                    <b>{ABILITY_NAMES[ab]}</b>
                  </td>
                  <td className="num">
                    {method === 'pointbuy' && (
                      <span className="pb-ctl">
                        <button aria-label={`Lower ${ab}`} disabled={base[ab] <= 8} onClick={() => setBase({ ...base, [ab]: base[ab] - 1 })}>
                          −
                        </button>
                        <span>{base[ab]}</span>
                        <button
                          aria-label={`Raise ${ab}`}
                          disabled={base[ab] >= 15 || spent + (POINT_BUY_COST[base[ab] + 1] - POINT_BUY_COST[base[ab]]) > 27}
                          onClick={() => setBase({ ...base, [ab]: base[ab] + 1 })}
                        >
                          +
                        </button>
                      </span>
                    )}
                    {(method === 'standard' || (method === 'roll' && rolls?.length === 6)) && (
                      <select className="input" value={base[ab]} onChange={(e) => assign(ab, Number(e.target.value), method === 'standard' ? STANDARD_ARRAY : rolls!)}>
                        {[...new Set(method === 'standard' ? STANDARD_ARRAY : rolls!)].map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    )}
                    {method === 'roll' && rolls?.length !== 6 && <span className="muted">—</span>}
                    {method === 'manual' && (
                      <input
                        className="input"
                        type="number"
                        min={1}
                        max={30}
                        value={base[ab]}
                        onChange={(e) => setBase({ ...base, [ab]: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })}
                      />
                    )}
                  </td>
                  <td className="num small" title={line.sources.map((s) => `${signed(s.amount)} ${s.from}`).join('\n')}>
                    {line.bonus ? signed(line.bonus) : '—'}
                    {line.sources.length > 0 && <div className="xs muted">{line.sources.map((s) => s.from).join(', ')}</div>}
                  </td>
                  <td className="total">{line.score}</td>
                  <td className="num">
                    <b>{signed(line.mod)}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {bonusSpecs.length > 0 && (
        <div className="panel pad" style={{ marginTop: 16 }}>
          <h3>Ability score increases</h3>
          <p className="small muted">These come from your {char.settings.edition === '2024' ? 'background' : 'species'}, feats and class levels. You can also set them on those steps.</p>
          <ChoiceList specs={bonusSpecs} />
        </div>
      )}
    </>
  );
}
