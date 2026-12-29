import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { refOf } from '../data/util';
import { newCharacter } from '../model/character';
import { type Edition, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { parseGoldDice } from '../rules/equipment';
import { gearMissing } from '../ui/choiceProgress';
import { realData } from './realData';

const MODNAR = "collection/Modnar; Modnar's Manual of Multiple Métier.json";
const VALDA = "collection/Mage Hand Press; Valda's Spire of Secrets - 2014.json";

/** A level 1 character with only this class and this background, either of them left out. */
async function gearOf(edition: Edition, cls?: string, background?: string, more: { homebrew?: string[]; sources?: string[]; gold?: boolean } = {}) {
  const base = defaultSettings(edition);
  const settings = { ...base, sources: [...base.sources, ...(more.sources ?? [])], homebrew: more.homebrew ?? [], startingGear: more.gold ? ('gold' as const) : ('equipment' as const) };
  const c = newCharacter(settings);
  if (cls) {
    c.classes = [{ ref: cls }];
    c.levels = [{ cls }];
  }
  if (background) c.background = background;
  const sheet = derive(c, makeView(await realData(more.homebrew), settings));
  const { analysis } = sheet;
  const choices = (id: string) => analysis.specs.filter((s) => s.step === 'equipment' && s.id.startsWith(id)).length;
  return { gear: analysis.gear, missing: gearMissing(sheet, 'equipment'), class: choices('equip:class'), background: choices('equip:bg') };
}

it('writes starting gold dice one way, however the book does', () => {
  for (const t of ['{@dice 5d4 × 10|5d4 × 10|Starting Gold}', '{@dice 5d4*10}', '5d4 × 10 gp']) expect(parseGoldDice(t)?.text).toBe('5d4 × 10');
  expect(parseGoldDice('5d4')?.text).toBe('5d4');
});

describe.runIf(process.env.INTEGRATION)('starting equipment', () => {
  it.each(['2014', '2024'] as const)('needs only a class, for every class of the %s rules', async (edition) => {
    const settings = defaultSettings(edition);
    const classes = makeView(await realData(), settings).classes;
    expect(classes.length).toBeGreaterThan(11);
    for (const cls of classes) {
      const g = await gearOf(edition, refOf(cls));
      // Tasha's sidekicks are the only ones whose book gives them nothing.
      const none = / Sidekick$/.test(cls.name);
      expect(g.class > 0, cls.name).toBe(!none);
      expect(g.gear.parts).toEqual([{ of: 'class', name: cls.name, ...(none && { none }) }, { of: 'background', name: undefined }]);
    }
  });

  it('needs only a background too, and says what is missing', async () => {
    const g = await gearOf('2024', undefined, 'Soldier|XPHB');
    expect(g.background).toBeGreaterThan(0);
    expect(g.gear.parts).toEqual([{ of: 'class', name: undefined }, { of: 'background', name: 'Soldier' }]);
    expect(g.missing).toBe('class');
    expect((await gearOf('2024', 'Fighter|XPHB')).missing).toBe('background');
    expect((await gearOf('2024', 'Fighter|XPHB', 'Soldier|XPHB')).missing).toBeUndefined();
  });

  it('offers no empty choices when a homebrew book left them blank', async () => {
    const g = await gearOf('2014', 'Dirge|redditUA-modnar', undefined, { homebrew: [MODNAR], sources: ['redditUA-modnar'] });
    expect(g.class).toBe(0);
    expect(g.gear.parts[0].text?.[0].items).toContain('(a) a Dagger or (b) A Staff');
  });

  it("shows a homebrew class's equipment in the book's words when that's all there is", async () => {
    const brew = { homebrew: [VALDA], sources: ['VSS'] };
    const g = await gearOf('2014', 'Warden|VSS', undefined, brew);
    const [cls] = g.gear.parts;
    expect(cls).toMatchObject({ of: 'class', name: 'Warden' });
    expect(cls.text?.[0].items.length).toBeGreaterThan(2);
    expect(cls.none).toBeUndefined();
    // Its starting gold replaces the background's equipment, so nothing is missing.
    const gold = await gearOf('2014', 'Warden|VSS', undefined, { ...brew, gold: true });
    expect(gold.gear.goldDice?.text).toBe('5d4 × 10');
    expect(gold.gear.parts).toEqual([{ of: 'class', name: 'Warden' }]);
    expect(gold.missing).toBeUndefined();
  });
});
