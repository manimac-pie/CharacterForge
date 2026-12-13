import { useState } from 'react';
import { refOf, rollDice } from '../../data/util';
import { COIN_KINDS, startingCoins } from '../../rules/derive';
import { useApp } from '../context';
import { StepChoices } from './common';

export function EquipmentStep() {
  const { view, char, setChar, sheet } = useApp();
  const [q, setQ] = useState('');
  const gear = sheet.analysis.gear;
  const extra = char.equipment.extra;
  const matches = q.length >= 2 ? view.items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())).slice(0, 12) : [];
  const setExtra = (fn: (e: typeof extra) => typeof extra) => setChar((c) => ({ ...c, equipment: { ...c.equipment, extra: fn(c.equipment.extra) } }));
  const mode = char.settings.startingGear;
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

  return (
    <div className="stack">
      <div className="panel pad">
        <h3>How do you want to start?</h3>
        <p className="small muted" style={{ margin: '6px 0 10px' }}>
          Take the equipment your class and background give you, or start with gold and buy your own gear.
        </p>
        <div className="seg">
          <button className={mode !== 'gold' ? 'on' : ''} onClick={() => setMode('equipment')}>
            Starting equipment
          </button>
          <button className={mode === 'gold' ? 'on' : ''} onClick={() => setMode('gold')} disabled={!gear.goldAvailable && mode !== 'gold'}>
            Starting gold
          </button>
        </div>
        {!gear.goldAvailable && mode !== 'gold' && <p className="xs muted">Choose a class and background first to see the gold option.</p>}
        {mode === 'gold' && gear.goldDice && (
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn sm" onClick={rollGold}>
              🎲 Roll {gear.goldDice.text} GP
            </button>
            <span className="small">
              Gold: <b>{sheet.coins.gp} GP</b> <span className="muted">(you can also type it under Coins)</span>
            </span>
          </div>
        )}
        {mode === 'gold' && !gear.goldDice && gear.cp > 0 && (
          <p className="small" style={{ marginTop: 12 }}>
            You take the gold option from your class and background: <b>{gear.cp / 100} GP</b>.
          </p>
        )}
      </div>

      {(mode !== 'gold' || gear.items.length > 0 || sheet.analysis.specs.some((x) => x.step === 'equipment')) && (
      <div className="panel pad">
        <h3>Starting equipment</h3>
        {gear.notes.map((n, i) => (
          <p key={i} className="small muted" style={{ marginTop: 8 }}>
            {n}
          </p>
        ))}
        <StepChoices step="equipment" emptyText="Choose a class and background to see starting equipment." />
        {gear.items.length > 0 && (
          <>
            <h4 style={{ marginTop: 16 }}>You start with</h4>
            <p className="small" style={{ marginTop: 6 }}>
              {gear.items.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join(', ')}
              {gear.cp > 0 && ` · ${gear.cp / 100} GP`}
            </p>
          </>
        )}
      </div>

      )}

      <div className="panel pad">
        <h3>More items</h3>
        <input className="input" style={{ marginTop: 10 }} placeholder="Search gear, weapons, armor…" value={q} onChange={(e) => setQ(e.target.value)} />
        {matches.length > 0 && (
          <div className="chips" style={{ marginTop: 8 }}>
            {matches.map((i) => (
              <button
                key={refOf(i)}
                className="chip"
                onClick={() => {
                  setExtra((e) => [...e, { name: i.name, ref: refOf(i), qty: 1 }]);
                  setQ('');
                }}
              >
                ＋ {i.name}
                <small>{i.source}</small>
              </button>
            ))}
          </div>
        )}
        <ul className="inv" style={{ marginTop: 10 }}>
          {extra.map((it, idx) => (
            <li key={idx}>
              <span style={{ flex: 1 }}>{it.name}</span>
              <input
                className="input"
                type="number"
                min={1}
                value={it.qty}
                onChange={(e) => setExtra((ex) => ex.map((x, j) => (j === idx ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))}
                aria-label={`${it.name} quantity`}
              />
              <button className="btn xs secondary" onClick={() => setExtra((ex) => ex.filter((_, j) => j !== idx))}>
                Remove
              </button>
            </li>
          ))}
          {!extra.length && <li className="muted small">No extra items.</li>}
        </ul>
        <div className="row" style={{ marginTop: 10 }}>
          <input
            className="input"
            placeholder="Add a custom item and press Enter"
            onKeyDown={(e) => {
              const v = (e.target as HTMLInputElement).value.trim();
              if (e.key === 'Enter' && v) {
                setExtra((ex) => [...ex, { name: v, qty: 1 }]);
                (e.target as HTMLInputElement).value = '';
              }
            }}
          />
        </div>
      </div>

      <div className="panel pad">
        <h3>Coins</h3>
        <p className="small muted">Includes the coins from your starting equipment.</p>
        <div className="coins">
          {COIN_KINDS.map((k) => (
            <label className="field" key={k}>
              {k.toUpperCase()}
              <input
                className="input"
                type="number"
                min={0}
                value={sheet.coins[k]}
                onChange={(e) => setCoin(k, Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="panel pad">
        <h3>Armor class &amp; attacks</h3>
        <p className="small" style={{ marginTop: 6 }}>
          AC <b>{sheet.ac}</b> <span className="muted">({sheet.acNote})</span>
        </p>
        {sheet.attacks.length > 0 && (
          <table className="atk">
            <thead>
              <tr>
                <th>Name</th>
                <th>Hit / DC</th>
                <th>Damage</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {sheet.attacks.map((a, i) => (
                <tr key={i}>
                  <td>{a.name}</td>
                  <td>{a.bonus}</td>
                  <td>{a.damage}</td>
                  <td className="muted small">{a.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
