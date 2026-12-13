import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { type Character, newCharacter } from '../model/character';
import { type Edition, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

interface Opts { edition?: Edition; sources?: string[]; subclass?: string; choices?: Character['choices']; background?: string; second?: [string, number] }

async function build(cls: string, level: number, o: Opts = {}) {
  const data = await realData();
  const settings = defaultSettings(o.edition ?? '2024');
  settings.sources.push(...(o.sources ?? []));
  const view = makeView(data, settings);
  const c = newCharacter(settings);
  c.classes = [{ ref: cls, subclass: o.subclass }];
  c.levels = Array.from({ length: level }, () => ({ cls }));
  if (o.second) {
    c.classes.push({ ref: o.second[0] });
    c.levels.push(...Array.from({ length: o.second[1] }, () => ({ cls: o.second![0] })));
  }
  c.background = o.background;
  c.choices = o.choices ?? {};
  c.abilities.base = { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 };
  const sheet = derive(c, view);
  const spec = (id: string) => sheet.analysis.specs.find((s) => s.id === id);
  const names = (id: string) => (spec(id)?.options ?? []).map((x) => x.label);
  return { sheet, spec, names, always: sheet.alwaysSpells.map((s) => `${s.spell.name}|${s.spell.source}`) };
}

describe.runIf(process.env.INTEGRATION)('spell selection', () => {
  it('always-prepared subclass spells are granted, not offered', async () => {
    const r = await build('Cleric|XPHB', 3, { subclass: 'War Domain|XPHB' });
    expect(r.always).toContain('Magic Weapon|XPHB');
    expect(r.names('spells:Cleric|XPHB:prepared')).not.toContain('Magic Weapon');
    expect(r.names('spells:Cleric|XPHB:prepared')).not.toContain('Guiding Bolt'); // also a War Domain spell
    expect(r.names('spells:Cleric|XPHB:prepared')).toContain('Cure Wounds');
    expect(r.spec('spells:Cleric|XPHB:prepared')?.count).toBe(6);
  });

  it('class features grant their spells', async () => {
    expect((await build('Ranger|XPHB', 1)).always).toContain("Hunter's Mark|XPHB");
    expect((await build('Ranger|XPHB', 1)).names('spells:Ranger|XPHB:prepared')).not.toContain("Hunter's Mark");
    expect((await build('Paladin|XPHB', 1)).always).toEqual([]);
    expect((await build('Paladin|XPHB', 5)).always.sort()).toEqual(['Divine Smite|XPHB', 'Find Steed|XPHB']);
    // Non-casters with spell-granting subclasses
    expect((await build('Monk|XPHB', 3, { subclass: 'Warrior of Shadow|XPHB' })).always).toContain('Minor Illusion|XPHB');
  });

  it('2024 Bard: own list until Magical Secrets; Lore adds Magical Discoveries only', async () => {
    const id = 'spells:Bard|XPHB:prepared';
    const lore = await build('Bard|XPHB', 6, { subclass: 'College of Lore|XPHB' });
    expect(lore.names(id)).not.toContain('Fireball');
    expect(lore.spec('sub:Bard|XPHB:spells:prepared:6:0')?.options.map((o) => o.label)).toContain('Fireball');
    expect((await build('Bard|XPHB', 9)).names(id)).not.toContain('Fireball');
    const ten = await build('Bard|XPHB', 10);
    expect(ten.names(id)).toContain('Fireball');
    expect(ten.names(id)).not.toContain('Disintegrate'); // 6th level
    expect(ten.names(id)).not.toContain('Eldritch Blast');
    expect(ten.spec(id)?.count).toBe(15);
  });

  it('2014 Bard: Magical Secrets count toward spells known', async () => {
    const r = await build('Bard|PHB', 10, { edition: '2014' });
    expect(r.spec('spells:Bard|PHB:known')?.count).toBe(12);
    expect(r.spec('spells:Bard|PHB:class:known:10:0')?.options.map((o) => o.label)).toContain('Fireball');
    expect((await build('Bard|PHB', 9, { edition: '2014' })).spec('spells:Bard|PHB:known')?.count).toBe(12);
  });

  it('Warlock: patron list (2014), pact level cap and Mystic Arcanum', async () => {
    const r = await build('Warlock|PHB', 13, { edition: '2014', subclass: 'The Fiend|PHB' });
    expect(r.names('spells:Warlock|PHB:known')).toContain('Fireball');
    expect((await build('Warlock|PHB', 3, { edition: '2014', subclass: 'The Fiend|PHB' })).names('spells:Warlock|PHB:known')).not.toContain('Fireball');
    expect(r.names('spells:Warlock|PHB:arcanum:6')).toContain('Circle of Death');
    expect(r.spec('spells:Warlock|PHB:arcanum:7')?.count).toBe(1);
    expect(r.spec('spells:Warlock|PHB:arcanum:8')).toBeUndefined();
    expect((await build('Warlock|XPHB', 10)).spec('spells:Warlock|XPHB:arcanum:6')).toBeUndefined();
    const x = await build('Warlock|XPHB', 11, { choices: { 'spells:Warlock|XPHB:arcanum:6': ['Eyebite|XPHB'] } });
    expect(x.always).toContain('Eyebite|XPHB');
  });

  it('invocations grant spells (Pact of the Tome: cantrips and rituals)', async () => {
    const inv = 'cls:Warlock|XPHB:of:Eldritch Invocations';
    const r = await build('Warlock|XPHB', 1, { choices: { [inv]: ['Pact of the Tome|XPHB'] } });
    const tome = r.sheet.analysis.specs.filter((s) => s.id.startsWith(`${inv}>Pact of the Tome`));
    expect(tome.map((s) => s.count)).toEqual([3, 2]);
    expect(tome[1].options.map((o) => o.label)).toContain('Find Familiar');
    expect(tome[1].options.map((o) => o.label)).not.toContain('Shield');
    expect((await build('Warlock|XPHB', 2, { choices: { [inv]: ['Armor of Shadows|XPHB'] } })).always).toContain('Mage Armor|XPHB');
  });

  it('Wizard Savant spells join the spellbook and can be prepared', async () => {
    const sav = 'sub:Wizard|XPHB:spells:known:3:0';
    const r = await build('Wizard|XPHB', 3, { subclass: 'Abjurer|XPHB', choices: { 'spells:Wizard|XPHB:book': ['Magic Missile|XPHB'], [sav]: ['Shield|XPHB'] } });
    expect(r.spec('spells:Wizard|XPHB:book')?.count).toBe(10);
    expect(r.spec(sav)?.options.every((o) => o.entity?.level > 0 && o.entity?.school === 'A')).toBe(true);
    expect(r.names('spells:Wizard|XPHB:prepared')).toEqual(['Magic Missile', 'Shield']);
    expect(r.names('spells:Wizard|XPHB:book')).not.toContain('Shield');
    expect(r.always).toEqual([]);
    expect(r.sheet.spellcasting[0].spells.map((s) => s.name)).toEqual(['Magic Missile', 'Shield']);
  });

  it("Wizard spellbook follows the book: each level's spells are of a level you could cast then", async () => {
    const id = 'spells:Wizard|XPHB:book';
    // Wizard 5: 8 spells from levels 1–2 (level 1), 4 from levels 3–4 (up to 2), 2 from level 5 (up to 3).
    const r = await build('Wizard|XPHB', 5, { choices: { [id]: ['Fireball|XPHB', 'Counterspell|XPHB', 'Misty Step|XPHB'] } });
    expect(r.spec(id)?.label).toBe('Spellbook: choose 14 spells (limit reached for level 3 spells)');
    const opt = (name: string) => r.spec(id)?.options.find((o) => o.label === name);
    expect(opt('Lightning Bolt')?.disabled).toBe(true);
    expect(opt('Invisibility')?.disabled).toBeFalsy();
    expect(opt('Shield')?.disabled).toBeFalsy();
    const over = await build('Wizard|XPHB', 5, { choices: { [id]: ['Fireball|XPHB', 'Counterspell|XPHB', 'Lightning Bolt|XPHB'] } });
    expect(over.sheet.warnings.some((w) => /only 2 spells of level 3 or higher/.test(w.text))).toBe(true);
  });

  it('Eldritch Knight: Wizard list, with 2014 school limits', async () => {
    const choices = { 'spells:Fighter|PHB:known': ['Shield|PHB', 'Sleep|PHB', 'Charm Person|PHB'] };
    const r = await build('Fighter|PHB', 3, { edition: '2014', subclass: 'Eldritch Knight|PHB', choices });
    expect(r.spec('spells:Fighter|PHB:known')?.count).toBe(3);
    expect(r.sheet.warnings.some((w) => /outside Abjuration or Evocation/.test(w.text))).toBe(true);
    const x = await build('Fighter|XPHB', 3, { subclass: 'Eldritch Knight|XPHB' });
    expect(x.names('spells:Fighter|XPHB:prepared')).toContain('Sleep');
    expect(x.names('spells:Fighter|XPHB:prepared')).not.toContain('Misty Step');
  });

  it('backgrounds can add to the spell list', async () => {
    const o: Opts = { edition: '2014', sources: ['GGR'] };
    const id = 'spells:Wizard|PHB:book';
    expect((await build('Wizard|PHB', 5, o)).names(id)).not.toContain('Guiding Bolt');
    expect((await build('Wizard|PHB', 5, { ...o, background: 'Boros Legionnaire|GGR' })).names(id)).toContain('Guiding Bolt');
  });

  it("an older class in 2024 uses the reprinted versions of its spells", async () => {
    const r = await build('Artificer|TCE', 3, { sources: ['TCE'], subclass: 'Artillerist|TCE' });
    expect(r.names('spells:Artificer|TCE:prepared')).toContain('Cure Wounds');
    expect(r.always).toContain('Shield|XPHB');
  });

  it('every subclass at 20 resolves its spells', async () => {
    const data = await realData();
    for (const edition of ['2014', '2024'] as const) {
      const sources = data.sources.map((x) => x.id).filter((x) => edition === '2024' || !['XPHB', 'XDMG', 'EFA', 'FRHoF', 'AU', 'WoW'].includes(x));
      const s = defaultSettings(edition);
      s.sources.push(...sources);
      const view = makeView(data, s);
      for (const cls of view.classes) {
        for (const sub of view.subclassesOf(cls)) {
          const r = await build(`${cls.name}|${cls.source}`, 20, { edition, sources, subclass: `${sub.name}|${sub.source}` });
          for (const x of r.sheet.analysis.specs) {
            expect(new Set(x.options.map((o) => o.value)).size, `${sub.name} ${x.id}`).toBe(x.options.length);
            if (x.kind === 'spell' && !/:prepared$/.test(x.id)) expect(x.options.length, `${edition} ${sub.name} ${x.id}`).toBeGreaterThanOrEqual(x.count);
          }
        }
      }
    }
  }, 60000);

  it('2014 prepared casters: level + ability modifier', async () => {
    expect((await build('Cleric|PHB', 3, { edition: '2014' })).spec('spells:Cleric|PHB:prepared')?.count).toBe(5);
    expect((await build('Paladin|PHB', 5, { edition: '2014' })).spec('spells:Paladin|PHB:prepared')?.count).toBe(4);
  });

  it('every class, level 1–20: each list has enough castable spells', async () => {
    const data = await realData();
    for (const edition of ['2014', '2024'] as const) {
      for (const cls of makeView(data, defaultSettings(edition)).classes.filter((c) => c.casterProgression && !/Sidekick/.test(c.name))) {
        for (let lvl = 1; lvl <= 20; lvl++) {
          const r = await build(`${cls.name}|${cls.source}`, lvl, { edition });
          for (const s of r.sheet.analysis.specs.filter((x) => x.id.startsWith('spells:') && !x.id.endsWith(':prepared'))) expect(s.options.length, `${cls.name} ${lvl} ${s.label}`).toBeGreaterThanOrEqual(s.count);
        }
      }
    }
  }, 60000);
});

describe.runIf(process.env.INTEGRATION)('weapon mastery options', () => {
  it('only weapons you are proficient with, counting every class', async () => {
    const id = 'cls:Rogue|XPHB:L1:Weapon Mastery:masteries';
    const rogue = await build('Rogue|XPHB', 1);
    expect(rogue.names(id)).toContain('Rapier');
    expect(rogue.names(id)).not.toContain('Greatsword');
    expect((await build('Rogue|XPHB', 1, { second: ['Fighter|XPHB', 1] })).names(id)).toContain('Greatsword');
  });
});
