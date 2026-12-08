import { ABILITY_NAMES, type Ability, signed } from '../../data/util';
import { ChoiceList } from '../Choice';
import { preparesOwn } from '../../rules/analyze';
import { useApp } from '../context';

export function SpellsStep() {
  const { sheet, char, setChoice } = useApp();
  const specs = sheet.analysis.specs.filter((s) => s.step === 'spells');
  const classRefs = sheet.analysis.classes.filter((c) => c.caster).map((c) => c.ref);
  const otherSpecs = specs.filter((s) => !classRefs.some((r) => s.id.startsWith(`spells:${r}:`) || s.id.startsWith(`sub:${r}:`)));
  const ordinal = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

  if (!specs.length && !sheet.alwaysSpells.length)
    return (
      <div className="panel pad">
        <p className="muted">
          {char.levels.length ? 'Your character has no spells to choose right now.' : 'Choose a class first.'} Spellcasting classes, some species and feats like Magic Initiate add choices here.
        </p>
      </div>
    );

  return (
    <div className="stack">
      {(sheet.slots.some(Boolean) || sheet.pact) && (
        <div className="panel pad">
          <h3>Spell slots</h3>
          <div className="slots" style={{ marginTop: 8 }}>
            {sheet.slots.map((n, i) =>
              n ? (
                <div className="slot" key={i}>
                  {ordinal[i]}
                  <b>{n}</b>
                </div>
              ) : null,
            )}
            {sheet.pact && (
              <div className="slot">
                Pact (level {sheet.pact.level})<b>{sheet.pact.count}</b>
              </div>
            )}
          </div>
        </div>
      )}
      {sheet.analysis.classes
        .filter((c) => c.caster)
        .map((st) => {
          const sc = sheet.spellcasting.find((x) => x.ref === st.ref);
          const own = specs.filter((s) => s.id.startsWith(`spells:${st.ref}:`) || s.id.startsWith(`sub:${st.ref}:`));
          if (!own.length && !sc) return null;
          const ab = st.caster?.ability as Ability | undefined;
          return (
            <div className="panel pad" key={st.ref}>
              <div className="row wrap">
                <h3>{st.cls.name} spells</h3>
                {ab && (
                  <span className="muted small">
                    {ABILITY_NAMES[ab]} · Save DC {sc?.dc ?? 8 + sheet.profBonus + sheet.abilities[ab].mod} · Attack {signed(sc?.attack ?? sheet.profBonus + sheet.abilities[ab].mod)}
                  </span>
                )}
              </div>
              <ChoiceList specs={own} emptyText="No spells to choose at this level." />
              {sc?.spellbook && (
                <label className="check small" style={{ marginTop: 10 }}>
                  <input
                    type="checkbox"
                    checked={preparesOwn(char, st.ref)}
                    onChange={(e) => setChoice(`spells:${st.ref}:prepared-manual`, e.target.checked ? ['1'] : [])}
                  />
                  Leave prepared spells for me to fill in (your spellbook spells are left unticked on the sheet)
                </label>
              )}
            </div>
          );
        })}
      {otherSpecs.length > 0 && (
        <div className="panel pad">
          <h3>Spells from species, background, feats and features</h3>
          <ChoiceList specs={otherSpecs} />
        </div>
      )}
      {sheet.alwaysSpells.length > 0 && (
        <div className="panel pad">
          <h3>Always prepared &amp; innate spells</h3>
          <ul className="rows" style={{ marginTop: 8 }}>
            {sheet.alwaysSpells.map((a, i) => (
              <li key={i}>
                <b>{a.spell.name}</b>
                <span className="muted small">
                  {a.spell.level === 0 ? 'cantrip' : `level ${a.spell.level}`} · {a.from}
                  {a.note ? ` · ${a.note}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
