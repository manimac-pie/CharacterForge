import { carryLine } from '../../rules/carry';
import { featureLabel, type Sheet } from '../../rules/derive';
import { resourceAmount } from '../../rules/resources';
import { shortNames } from '../../rules/speciesUnlocks';
import { type ReactNode, useState } from 'react';
import { ABILITIES, ABILITY_NAMES, signed, titleCase } from '../../data/util';
import { characterToJson, downloadBlob, fileBaseName } from '../../io/json';
import type { PocketDesign } from '../../io/pocket';
import { leftToChoose } from '../choiceProgress';
import { useApp } from '../context';
import { focusChoice } from '../focus';
import { MoreLabel } from '../MoreLabel';
import { PortraitArt } from '../Portrait';

/** The pocket booklet download is hidden for now; set to true to bring it back. */
const SHOW_POCKET: boolean = false;

type SpellClass = Sheet['spellcasting'][number];
/** Headings for the spells a class gives you. */
const GIVEN: Record<string, string> = { 'always prepared': 'Always prepared', known: 'Also known', innate: 'Innate', '1/long rest': 'Mystic Arcanum' };

type Pdf = 'sheet' | 'pages' | 'booklet' | 'pocket';
/** What makes each PDF, in io/pdf. */
const EXPORTS = { sheet: 'exportPdf', pages: 'exportFullPages', booklet: 'exportBooklet' } as const;

/** A download button's words. It stays as wide as it was while the PDF is being made, so the buttons next to it don't move. */
function PdfLabel({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <span className={`busy-lb${busy ? ' busy' : ''}`}>
      <span>{children}</span>
      <span>Building PDF…</span>
    </span>
  );
}

export function ReviewStep() {
  const { char, sheet, goStep } = useApp();
  const [busy, setBusy] = useState<Pdf | null>(null);
  const [details, setDetails] = useState(true);
  const [insert, setInsert] = useState(true);
  const [design, setDesign] = useState<PocketDesign>('classic');
  const [err, setErr] = useState<string | null>(null);
  const s = sheet;
  // Spells you have without choosing them: a class's go with its own, the rest by where they come from (species traits have their own lines).
  const given = (sc: SpellClass, cantrips: boolean) => s.alwaysSpells.filter((x) => x.cls === sc.ref && (x.spell.level === 0) === cantrips && ![...sc.cantrips, ...sc.spells].includes(x.spell));
  const others = s.alwaysSpells.filter((x) => !s.spellcasting.some((sc) => sc.ref === x.cls) && !s.speciesNotes.spellLines.some((l) => l.text.includes(x.spell.name)));
  const names = (list: Sheet['alwaysSpells']) => [...list].sort((x, y) => x.spell.level - y.spell.level || x.spell.name.localeCompare(y.spell.name)).map((x) => x.spell.name).join(' · ');
  const ordinal = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

  const pdf = async (kind: Pdf) => {
    setBusy(kind);
    setErr(null);
    try {
      const bytes =
        kind === 'pocket'
          ? await (await import('../../io/pocket')).exportPocket(char, sheet, { design, details, insert })
          : await (await import('../../io/pdf'))[EXPORTS[kind]](char, sheet);
      const ending = { sheet: '', pages: '-features-and-spells', booklet: '-features-and-spells-booklet', pocket: design === 'field' ? '-field-notes' : '-pocket' }[kind];
      downloadBlob(bytes as BlobPart, `${fileBaseName(char)}${ending}.pdf`, 'application/pdf');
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
          <h3>{s.warnings.length ? 'Almost there' : 'Ready to download'}</h3>
          <div className="muted small">
            {SHOW_POCKET
              ? 'Get a full-size sheet, or a pocket booklet to print and fold. Every file has your full character inside, so you can upload any of them again.'
              : 'Every file has your full character inside, so you can upload any of them again.'}
          </div>
        </div>
        <div className="spacer" />
        <div className="export-opts">
          <div className="row wrap">
            {SHOW_POCKET && (
              <button className="btn secondary" onClick={() => pdf('pocket')} disabled={!!busy}>
                <PdfLabel busy={busy === 'pocket'}>Pocket booklet</PdfLabel>
              </button>
            )}
            <button className="btn secondary" onClick={() => pdf('pages')} disabled={!!busy}>
              <PdfLabel busy={busy === 'pages'}>PDF features &amp; spells</PdfLabel>
            </button>
            <button className="btn secondary" onClick={() => pdf('booklet')} disabled={!!busy}>
              <PdfLabel busy={busy === 'booklet'}>PDF features &amp; spells booklet</PdfLabel>
            </button>
            <button className="btn secondary" onClick={() => downloadBlob(characterToJson(char, sheet), `${fileBaseName(char)}.json`, 'application/json')}>
              JSON
            </button>
            <button className="btn" onClick={() => pdf('sheet')} disabled={!!busy}>
              <PdfLabel busy={busy === 'sheet'}>PDF character sheet</PdfLabel>
            </button>
          </div>
          {SHOW_POCKET && (
            <div className="row wrap">
              <label className="check xs">
                <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />
                Pocket booklet: feature &amp; spell details
              </label>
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
            </div>
          )}
        </div>
      </div>
      <details className="panel fold-help">
        <summary>How to print the features &amp; spells booklet</summary>
        <ol>
          <li>Print on A4 paper, on both sides, and choose to flip on the short edge. The pages look out of order on screen; they're right once folded.</li>
          <li>If your printer can't do both sides: print the odd pages, put the stack back in, and print the even pages on the back.</li>
          <li>Fold the whole stack in half with the cover outside, and staple it in the fold.</li>
        </ol>
      </details>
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
          <summary>
            <b>{leftToChoose(s, char)} to choose</b>: you can still download now; unfinished choices are saved and you can finish them later. Show them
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

      <div className="sheet-hero">
        <PortraitArt />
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

      <div className="cs-ab">
        {ABILITIES.map((a) => (
          <div key={a}>
            <small>{ABILITY_NAMES[a]}</small>
            <b>{signed(s.abilities[a].mod)}</b>
            <i>{s.abilities[a].score}</i>
          </div>
        ))}
      </div>

      <div className="csheet">
        <div>
          <section className="combat">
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
              <b>{s.hitDice || '—'}</b>
            </div>
            <div className="vital">
              <small>Passive Perc.</small>
              <b>{s.passivePerception}</b>
            </div>
          </section>
          <section>
            <h3>Saving throws</h3>
            <ul className="rows">
              {ABILITIES.map((a) => (
                <li key={a}>
                  <span className={`dot ${s.saves[a].prof ? 'p' : ''}`} />
                  <span className="v">{signed(s.saves[a].value)}</span>
                  {ABILITY_NAMES[a]}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3>Skills</h3>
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
          </section>
        </div>
        <div>
          {s.attacks.length > 0 && (
            <section>
              <h3>Attacks</h3>
              <table className="etable atk">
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
                      <td>
                        {a.name}
                        {a.notes && <div className="xs muted">{a.notes}</div>}
                      </td>
                      <td>{a.bonus}</td>
                      <td>{a.damage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {s.limited.length > 0 && (
            <section>
              <h3>Limited uses</h3>
              <table className="etable atk">
                <thead>
                  <tr>
                    <th>Feature</th>
                    <th>Amount</th>
                    <th>Recovers</th>
                  </tr>
                </thead>
                <tbody>
                  {s.limited.map((r, i) => (
                    <tr key={i}>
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
            </section>
          )}
          <section>
            <h3>Features &amp; feats</h3>
            <div className="small">{shortNames(s.features.map((f) => featureLabel(s, f))).join(' · ') || '—'}</div>
            {s.speciesNotes.spellLines.map((l) => (
              <div key={l.trait} className="small" style={{ marginTop: 4 }}>
                <b>{l.trait}:</b> {l.text}
              </div>
            ))}
          </section>
          {s.spellcasting.map((sc) => (
            <section key={sc.ref}>
              <h3>Spellcasting · {sc.name}</h3>
              <div className="small muted">
                Save DC {sc.dc} · Attack {signed(sc.attack)} · {ABILITY_NAMES[sc.ability]}
              </div>
              {sc.cantrips.length + given(sc, true).length > 0 && (
                <>
                  <div className="spl">Cantrips</div>
                  <div className="small">{[...sc.cantrips, ...given(sc, true).map((x) => x.spell)].map((x) => x.name).join(' · ')}</div>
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
              {[...new Set(given(sc, false).map((x) => x.note ?? ''))].map((note) => (
                <div key={note}>
                  <div className="spl">{GIVEN[note] ?? note}</div>
                  <div className="small">{names(given(sc, false).filter((x) => (x.note ?? '') === note))}</div>
                </div>
              ))}
            </section>
          ))}
          {others.length > 0 && (
            <section>
              <h3>{s.spellcasting.length ? 'Other spells' : 'Spells'}</h3>
              {[...new Set(others.map((x) => x.from))].map((from) => (
                <div key={from}>
                  <div className="spl">{from}</div>
                  <div className="small">{names(others.filter((x) => x.from === from))}</div>
                </div>
              ))}
            </section>
          )}
          {(s.slots.some(Boolean) || s.pact) && (
            <section>
              <h3>Spell slots</h3>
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
            </section>
          )}
          <section>
            <h3>Proficiencies</h3>
            <div className="small">
              {s.profs.armor.length > 0 && <div>Armor: {s.profs.armor.join(', ')}</div>}
              {s.profs.weapons.length > 0 && <div>Weapons: {s.profs.weapons.join(', ')}</div>}
              {s.masteries.length > 0 && <div>Weapon Mastery: {s.masteries.map((m) => `${m.weaponName} (${m.mastery})`).join(', ')}</div>}
              {s.profs.tools.length > 0 && <div>Tools: {s.profs.tools.join(', ')}</div>}
              {s.profs.languages.length > 0 && <div>Languages: {s.profs.languages.join(', ')}</div>}
            </div>
          </section>
          <section>
            <h3>Equipment</h3>
            <div className="small">{s.inventory.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join(', ') || '—'}</div>
            <div className="small muted">Carrying {carryLine(s.carry)}</div>
            {s.inventory.map(
              (i, at) =>
                i.custom?.text && (
                  <p key={at} className="small" style={{ margin: '8px 0 0', whiteSpace: 'pre-line' }}>
                    <b>{i.name}.</b> {i.custom.text}
                  </p>
                ),
            )}
          </section>
          {(s.speed.includes(',') || s.darkvision || s.senses.length > 0 || s.defenses.resist.length > 0 || s.defenses.immune.length > 0 || s.defenses.conditionImmune.length > 0) && (
            <section>
              <h3>Senses &amp; defenses</h3>
              <div className="small">
                {/* The box above has room for the walking speed only. */}
                {s.speed.includes(',') && <div>Speed {s.speed}</div>}
                {s.darkvision && <div>Darkvision {s.darkvision} ft</div>}
                {s.senses.length > 0 && <div>{s.senses.join(', ')}</div>}
                {s.defenses.resist.length > 0 && <div>Resistances: {s.defenses.resist.join(', ')}</div>}
                {s.defenses.immune.length > 0 && <div>Immunities: {s.defenses.immune.join(', ')}</div>}
                {s.defenses.conditionImmune.length > 0 && <div>Condition immunities: {s.defenses.conditionImmune.join(', ')}</div>}
              </div>
            </section>
          )}
          {s.applied.length > 0 && (
            <details className="more">
              <summary>
                <MoreLabel more="Applied automatically" less="Applied automatically" /> <span className="muted small">({s.applied.length} effects from the book data)</span>
              </summary>
              <ul className="small">
                {s.applied.map((x, i) => (
                  <li key={i}>
                    {x.text} <span className="muted">· {x.from}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </>
  );
}
