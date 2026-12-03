import { useState } from 'react';
import { refOf } from '../../data/util';
import { useApp } from '../context';
import { StepChoices } from './common';

export function EquipmentStep() {
  const { view, char, setChar, sheet } = useApp();
  const [q, setQ] = useState('');
  const gear = sheet.analysis.gear;
  const extra = char.equipment.extra;
  const matches = q.length >= 2 ? view.items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())).slice(0, 12) : [];
  const setExtra = (fn: (e: typeof extra) => typeof extra) => setChar((c) => ({ ...c, equipment: { ...c.equipment, extra: fn(c.equipment.extra) } }));
  const coins = char.equipment.coins;

  return (
    <div className="stack">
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
        <p className="small muted">Added on top of the coins in your starting equipment. Total: {sheet.coins.gp} GP, {sheet.coins.sp} SP, {sheet.coins.cp} CP{sheet.coins.ep ? `, ${sheet.coins.ep} EP` : ''}{sheet.coins.pp ? `, ${sheet.coins.pp} PP` : ''}.</p>
        <div className="coins">
          {(['cp', 'sp', 'ep', 'gp', 'pp'] as const).map((k) => (
            <label className="field" key={k}>
              {k.toUpperCase()}
              <input
                className="input"
                type="number"
                min={0}
                value={coins[k]}
                onChange={(e) => setChar((c) => ({ ...c, equipment: { ...c.equipment, coins: { ...c.equipment.coins, [k]: Math.max(0, Number(e.target.value) || 0) } } }))}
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
