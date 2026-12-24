import { resourceAmount } from '../../rules/resources';
import { traitLabel } from '../../rules/speciesUnlocks';
import { useState } from 'react';
import { ABILITIES, ABILITY_NAMES, signed, titleCase } from '../../data/util';
import { characterToJson, downloadBlob, fileBaseName } from '../../io/json';
import type { PocketDesign } from '../../io/pocket';
import { useApp } from '../context';
import { focusChoice } from '../focus';
import { PortraitArt } from '../Summary';

/** The pocket booklet download is hidden for now; set to true to bring it back. */
const SHOW_POCKET: boolean = false;

export function ReviewStep() {
  const { char, sheet, goStep } = useApp();
  const [busy, setBusy] = useState<'sheet' | 'pocket' | null>(null);
  const [details, setDetails] = useState(true);
  const [insert, setInsert] = useState(true);
  const [design, setDesign] = useState<PocketDesign>('classic');
  const [err, setErr] = useState<string | null>(null);
  const s = sheet;
  const ordinal = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

  const pdf = async (kind: 'sheet' | 'pocket') => {
    setBusy(kind);
    setErr(null);
    try {
      const bytes =
        kind === 'pocket'
          ? await (await import('../../io/pocket')).exportPocket(char, sheet, { design, details, insert })
          : await (await import('../../io/pdf')).exportPdf(char, sheet, undefined, { details });
      downloadBlob(bytes as BlobPart, `${fileBaseName(char)}${kind === 'sheet' ? '' : design === 'field' ? '-field-notes' : '-pocket'}.pdf`, 'application/pdf');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="panel export">
        <div>
          <h2 style={{ fontSize: 21 }}>{s.warnings.length ? 'Almost there' : 'Ready to download'}</h2>
          <div className="muted small">
            {SHOW_POCKET
              ? 'Get a full-size sheet, or a pocket booklet to print and fold. Both have your full character inside, so you can upload them again.'
              : 'Your full character is saved inside the PDF and the JSON, so you can upload either one again.'}
          </div>
        </div>
        <div className="spacer" />
        <div className="export-opts">
          <div className="row wrap">
            <button className="btn secondary" onClick={() => downloadBlob(characterToJson(char, sheet), `${fileBaseName(char)}.json`, 'application/json')}>
              ⬇ JSON
            </button>
            {SHOW_POCKET && (
              <button className="btn secondary" onClick={() => pdf('pocket')} disabled={!!busy}>
                {busy === 'pocket' ? 'Building PDF…' : '⬇ Pocket booklet'}
              </button>
            )}
            <button className="btn" onClick={() => pdf('sheet')} disabled={!!busy}>
              {busy === 'sheet' ? 'Building PDF…' : '⬇ PDF character sheet'}
            </button>
          </div>
          <div className="row wrap">
            <label className="check xs">
              <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />
              Include feature &amp; spell details
            </label>
            {SHOW_POCKET && (
              <>
                <label className="check xs">
                  <input type="checkbox" checked={insert} onChange={(e) => setInsert(e.target.checked)} />
                  Pocket booklet: notes insert
                </label>
                <label className="check xs">
                  Pocket style
                  <select value={design} onChange={(e) => setDesign(e.target.value as PocketDesign)}>
                    <option value="classic">Classic</option>
                    <option value="field">Field notes</option>
                  </select>
                </label>
              </>
            )}
          </div>
        </div>
      </div>
      {SHOW_POCKET && (
        <details className="panel fold-help">
          <summary>How to fold the pocket booklet</summary>
          <ol>
            <li>Print on A4 landscape at 100% / Actual size, on one side. The top row is upside down on purpose.</li>
            <li>Crease every dashed line, then unfold and cut the red line.</li>
            <li>Fold in half the long way, push the two ends together so the cut opens into a +, and flatten with the cover on the front.</li>
            <li>Feature and spell details print as extra booklets that fold the same way.</li>
            <li>Notes insert: cut the red lines for two inserts (one is a spare) and fold one in a zigzag. Tape the bottom of the booklet's back cover shut, then slide the insert in at the top.</li>
          </ol>
        </details>
      )}
      {err && <div className="warnbox">PDF error: {err}</div>}
      {s.warnings.length > 0 && (
        <details className="warnbox" style={{ marginBottom: 16 }}>
          <summary style={{ cursor: 'pointer' }}>
            <b>{s.warnings.length} choices left</b>: you can still download now; unfinished choices are saved and you can finish them later. Show them
          </summary>
          <div style={{ marginTop: 6 }}>
            {s.warnings.map((w, i) => (
              <button
                key={i}
                onClick={() => {
                  goStep(w.step);
                  const { spec } = w;
                  if (spec) setTimeout(() => focusChoice(spec), 120);
                }}
              >
                • {w.text}
              </button>
            ))}
          </div>
        </details>
      )}

      <div className="panel sheet-hero">
        <PortraitArt className="" />
        <div className="info">
          <h1>{char.details.name || 'Unnamed hero'}</h1>
          <div className="idgrid five">
            <div>
              <small>Class &amp; level</small>
              <b>{s.classLine || '—'}</b>
            </div>
            <div>
              <small>Species</small>
              <b>{s.speciesLine || '—'}</b>
            </div>
            <div>
              <small>Background</small>
              <b>{s.backgroundLine || '—'}</b>
            </div>
            <div>
              <small>Alignment</small>
              <b>{char.details.alignment || '—'}</b>
            </div>
            <div>
              <small>Level</small>
              <b>
                {char.levels.length} · proficiency {signed(s.profBonus)}
              </b>
            </div>
          </div>
        </div>
      </div>

      <div className="csheet four">
        <div className="col abil-col">
          {ABILITIES.map((a) => (
            <div className="ab" key={a}>
              <small>{ABILITY_NAMES[a].toUpperCase()}</small>
              <span className="m">{signed(s.abilities[a].mod)}</span>
              <b>{s.abilities[a].score}</b>
            </div>
          ))}
        </div>
        <div className="col">
          <div className="panel pad">
            <div className="combat">
              <div className="vital" title={s.acNote}>
                <small>Armor class</small>
                <b>{s.ac}</b>
              </div>
              <div className="vital">
                <small>Initiative</small>
                <b>{signed(s.initiative)}</b>
              </div>
              <div className="vital">
                <small>Speed</small>
                <b>{s.speed.split(',')[0]}</b>
              </div>
              <div className="vital">
                <small>Hit points</small>
                <b>{s.hpMax}</b>
              </div>
              <div className="vital">
                <small>Hit dice</small>
                <b style={{ fontSize: 15 }}>{s.hitDice || '—'}</b>
              </div>
              <div className="vital">
                <small>Passive Perc.</small>
                <b>{s.passivePerception}</b>
              </div>
            </div>
          </div>
          <div className="panel pad">
            <h3 style={{ marginBottom: 8 }}>Saving throws</h3>
            <ul className="rows">
              {ABILITIES.map((a) => (
                <li key={a}>
                  <span className={`dot ${s.saves[a].prof ? 'p' : ''}`} />
                  <span className="v">{signed(s.saves[a].value)}</span>
                  {ABILITY_NAMES[a]}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="col">
          <div className="panel pad">
            <h3 style={{ marginBottom: 8 }}>Skills</h3>
            <ul className="rows">
              {s.skills.map((k) => (
                <li key={k.name}>
                  <span className={`dot ${k.expertise ? 'e' : k.prof ? 'p' : ''}`} />
                  <span className="v">{signed(k.value)}</span>
                  {titleCase(k.name)}
                  <span className="a">{k.ability.toUpperCase()}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="col">
          {s.attacks.length > 0 && (
            <div className="panel pad">
              <h3 style={{ marginBottom: 8 }}>Attacks</h3>
              <table className="atk">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Hit</th>
                    <th>Damage</th>
                  </tr>
                </thead>
                <tbody>
                  {s.attacks.map((a, i) => (
                    <tr key={i}>
                      <td>{a.name}</td>
                      <td>{a.bonus}</td>
                      <td>{a.damage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {s.resources.length > 0 && (
            <div className="panel pad">
              <h3 style={{ marginBottom: 8 }}>Class resources</h3>
              <table className="atk">
                <thead>
                  <tr>
                    <th>Feature</th>
                    <th>Amount</th>
                    <th>Recovers</th>
                  </tr>
                </thead>
                <tbody>
                  {s.resources.map((r) => (
                    <tr key={`${r.cls}|${r.name}`}>
                      <td>
                        {r.name}
                        {r.note && <div className="xs muted">{r.note}</div>}
                      </td>
                      <td>{resourceAmount(r)}</td>
                      <td>{r.count === undefined ? '—' : r.recovery}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(s.darkvision || s.senses.length > 0 || s.defenses.resist.length > 0 || s.defenses.immune.length > 0 || s.defenses.conditionImmune.length > 0) && (
            <div className="panel pad">
              <h3 style={{ marginBottom: 6 }}>Senses &amp; defenses</h3>
              <div className="small">
                {s.darkvision && <div>Darkvision {s.darkvision} ft</div>}
                {s.senses.length > 0 && <div>{s.senses.join(', ')}</div>}
                {s.defenses.resist.length > 0 && <div>Resistances: {s.defenses.resist.join(', ')}</div>}
                {s.defenses.immune.length > 0 && <div>Immunities: {s.defenses.immune.join(', ')}</div>}
                {s.defenses.conditionImmune.length > 0 && <div>Condition immunities: {s.defenses.conditionImmune.join(', ')}</div>}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="csheet-rest">
        {s.spellcasting.map((sc) => (
          <div className="panel pad" key={sc.ref}>
            <h3 style={{ marginBottom: 6 }}>Spellcasting · {sc.name}</h3>
            <div className="small muted" style={{ marginBottom: 8 }}>
              Save DC {sc.dc} · Attack {signed(sc.attack)} · {ABILITY_NAMES[sc.ability]}
            </div>
            {sc.cantrips.length > 0 && (
              <>
                <div className="spl">Cantrips</div>
                <div className="small">{sc.cantrips.map((x) => x.name).join(' · ')}</div>
              </>
            )}
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => {
              const list = sc.spells.filter((x) => x.level === lvl);
              if (!list.length) return null;
              return (
                <div key={lvl}>
                  <div className="spl">{ordinal[lvl - 1]} level</div>
                  <div className="small">
                    {list.map((x) => (sc.spellbook && sc.prepared.has(`${x.name}|${x.source}`) ? `${x.name} ●` : x.name)).join(' · ')}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {(s.slots.some(Boolean) || s.pact) && (
          <div className="panel pad">
            <h3 style={{ marginBottom: 6 }}>Spell slots</h3>
            <div className="slots">
              {s.slots.map((n, i) =>
                n ? (
                  <div className="slot" key={i}>
                    {ordinal[i]}
                    <b>{n}</b>
                  </div>
                ) : null,
              )}
              {s.pact && (
                <div className="slot">
                  Pact L{s.pact.level}
                  <b>{s.pact.count}</b>
                </div>
              )}
            </div>
          </div>
        )}
        <div className="panel pad">
          <h3 style={{ marginBottom: 6 }}>Features &amp; feats</h3>
          <div className="small">{[...new Set(s.features.map((f) => (f.source === 'Species' ? traitLabel(f.name, s.speciesNotes) : f.name)))].join(' · ') || '—'}</div>
          {s.speciesNotes.spellLines.map((l) => (
            <div key={l.trait} className="small" style={{ marginTop: 4 }}>
              <b>{l.trait}:</b> {l.text}
            </div>
          ))}
        </div>
        <div className="panel pad">
          <h3 style={{ marginBottom: 6 }}>Proficiencies</h3>
          <div className="small">
            {s.profs.armor.length > 0 && <div>Armor: {s.profs.armor.join(', ')}</div>}
            {s.profs.weapons.length > 0 && <div>Weapons: {s.profs.weapons.join(', ')}</div>}
            {s.masteries.length > 0 && <div>Weapon Mastery: {s.masteries.map((m) => `${m.weaponName} (${m.mastery})`).join(', ')}</div>}
            {s.profs.tools.length > 0 && <div>Tools: {s.profs.tools.join(', ')}</div>}
            {s.profs.languages.length > 0 && <div>Languages: {s.profs.languages.join(', ')}</div>}
          </div>
        </div>
        {s.inventory.length > 0 && (
          <div className="panel pad">
            <h3 style={{ marginBottom: 6 }}>Equipment</h3>
            <div className="small">{s.inventory.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join(', ')}</div>
            {s.inventory.map(
              (i, at) =>
                i.custom?.text && (
                  <p key={at} className="small" style={{ margin: '8px 0 0', whiteSpace: 'pre-line' }}>
                    <b>{i.name}.</b> {i.custom.text}
                  </p>
                ),
            )}
          </div>
        )}
        {s.applied.length > 0 && (
          <details className="panel pad">
            <summary style={{ cursor: 'pointer' }}>
              <b style={{ fontFamily: 'var(--font-head)' }}>Applied automatically</b> <span className="muted small">({s.applied.length} effects from the book data)</span>
            </summary>
            <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {s.applied.map((x, i) => (
                <li key={i}>
                  {x.text} <span className="muted">· {x.from}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}
