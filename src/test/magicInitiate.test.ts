import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { spellGroups } from '../rules/spellGroups';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('Magic Initiate twice (Human + Acolyte)', () => {
  const setup = async () => {
    const settings = defaultSettings('2024');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.species = 'Human|XPHB';
    c.background = 'Acolyte|XPHB';
    c.classes = [{ ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Fighter|XPHB' }];
    const feat = derive(c, view).analysis.specs.find((s) => s.step === 'species' && s.kind === 'feat')!;
    c.choices[feat.id] = ['Magic Initiate|XPHB'];
    const get = () => derive(c, view);
    const alt = () => get().analysis.specs.find((s) => s.kind === 'alt' && s.id.includes('Magic Initiate|XPHB'))!;
    return { c, get, alt };
  };

  it('names both by their spell list', async () => {
    const { c, get, alt } = await setup();
    c.choices[alt().id] = [alt().options.find((o) => o.label === 'Wizard Spells')!.value];
    const labels = spellGroups(get(), c.choices).flatMap((g) => g.lists.map((l) => `${l.label} ${l.hint}`));
    expect(labels.sort()).toEqual([
      'Magic Initiate (Cleric) feat cantrips',
      'Magic Initiate (Cleric) feat level 1',
      'Magic Initiate (Wizard) feat cantrips',
      'Magic Initiate (Wizard) feat level 1',
    ]);
    expect(get().warnings.some((w) => /already chosen for your other Magic Initiate/.test(w.text))).toBe(false);
  });

  it('needs a different spell list each time', async () => {
    const { c, get, alt } = await setup();
    const cleric = () => alt().options.find((o) => o.label === 'Cleric Spells')!;
    expect(alt().options.filter((o) => o.disabled).map((o) => o.label)).toEqual(['Cleric Spells']);
    c.choices[alt().id] = [cleric().value];
    expect(cleric().problem).toContain('choose a different one');
    expect(get().warnings.some((w) => w.spec === alt().id && /already chosen for your other Magic Initiate/.test(w.text))).toBe(true);
    c.background = 'Sage|XPHB';
    expect(cleric().problem).toBeUndefined();
  });
});
