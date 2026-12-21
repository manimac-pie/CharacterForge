import { describe, expect, it } from 'vitest';
import { spellCastingTime, spellComponentsText, spellDurationText, spellRangeText, spellShortLine, spellTypeLine } from '../data/spellText';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { type Edition, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { castingFeature, nextSpellLevel, slotRule, spellGroups, togglePick } from '../rules/spellGroups';
import type { ChoiceSpec } from '../rules/types';
import { realData } from './realData';

describe('togglePick', () => {
  const spec = (count: number): ChoiceSpec => ({ id: 'x', step: 'spells', section: '', label: '', kind: 'spell', count, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C', disabled: true }] });
  it('adds, removes, and stops at the limit', () => {
    expect(togglePick(spec(2), [], 'a')).toEqual(['a']);
    expect(togglePick(spec(2), ['a'], 'a')).toEqual([]);
    expect(togglePick({ ...spec(2), count: 2, options: [...spec(2).options, { value: 'd', label: 'D' }] }, ['a', 'b'], 'd')).toBeUndefined();
    expect(togglePick(spec(2), [], 'c')).toBeUndefined();
  });
  it('swaps when there is one to choose, and drops picks that no longer exist', () => {
    expect(togglePick(spec(1), ['a'], 'b')).toEqual(['b']);
    expect(togglePick(spec(2), ['gone', 'a'], 'b')).toEqual(['a', 'b']);
  });
});

async function build(edition: Edition, classes: [ref: string, level: number, subclass?: string][], more: { species?: string; choices?: Record<string, string[]> } = {}) {
  const data = await realData();
  const c = newCharacter(defaultSettings(edition));
  c.species = more.species;
  c.classes = classes.map(([ref, , subclass]) => ({ ref, subclass }));
  c.levels = classes.flatMap(([cls, n]) => Array.from({ length: n }, () => ({ cls })));
  c.abilities.base = { str: 14, dex: 14, con: 14, int: 16, wis: 16, cha: 16 };
  c.choices = more.choices ?? {};
  const view = makeView(data, c.settings);
  const sheet = derive(c, view);
  return { view, sheet, groups: spellGroups(sheet, c.choices), char: c };
}

describe.runIf(process.env.INTEGRATION)('spells step groups', () => {
  it('puts always-prepared spells in the list they belong to', async () => {
    const { groups } = await build('2024', [['Paladin|XPHB', 7, 'Oath of Devotion|XPHB']]);
    const [g] = groups;
    expect(g.lists.map((l) => l.role)).toEqual(['prepared']);
    const given = g.lists[0].given.map((x) => `${x.spell.name}: ${x.from}`);
    expect(given).toContain('Shield of Faith: Devotion');
    expect(given).toContain('Divine Smite: Paladin');
    expect(g.lists[0].given.every((x) => x.how === 'Always prepared')).toBe(true);
    expect(nextSpellLevel(g.st!)).toEqual({ spellLevel: 3, classLevel: 9 });
  });

  it('wizards fill three lists; warlocks get their arcanum', async () => {
    const wiz = await build('2024', [['Wizard|XPHB', 3]], { choices: { 'spells:Wizard|XPHB:book': ['Shield|XPHB'] } });
    expect(wiz.groups[0].lists.map((l) => l.label)).toEqual(['Cantrips', 'Spellbook', 'Prepared']);
    const lock = await build('2014', [['Warlock|PHB', 13]]);
    expect(lock.groups[0].lists.map((l) => [l.label, l.hint])).toEqual([['Cantrips', undefined], ['Known', undefined], ['Arcanum', 'level 6'], ['Arcanum', 'level 7']]);
  });

  it('keeps classes apart and collects the rest under Other spells', async () => {
    const { groups, sheet } = await build('2024', [['Paladin|XPHB', 3, 'Oath of Devotion|XPHB'], ['Wizard|XPHB', 2]], { species: 'Tiefling|XPHB' });
    expect(groups.slice(0, 2).map((g) => g.name)).toEqual(['Paladin', 'Wizard']);
    // Every spell choice and every given spell is somewhere, once.
    const specs = sheet.analysis.specs.filter((s) => s.step === 'spells').map((s) => s.id).sort();
    expect(groups.flatMap((g) => [...g.lists.flatMap((l) => (l.spec ? [l.id] : [])), ...g.questions.map((s) => s.id)]).sort()).toEqual(specs);
    expect(groups.flatMap((g) => g.lists.flatMap((l) => l.given)).length).toBe(sheet.alwaysSpells.length);
  });

  it("shows each caster's own rule about spell levels, in both editions", async () => {
    const names = ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard'];
    for (const [ed, src] of [['2024', 'XPHB'], ['2014', 'PHB']] as const)
      for (const n of names) {
        const { sheet, groups } = await build(ed, [[`${n}|${src}`, 5]]);
        const f = castingFeature(sheet, groups[0].st!);
        expect(f, `${n} ${src}`).toBeTruthy();
        for (const l of groups[0].lists.filter((x) => ['book', 'prepared', 'known'].includes(x.role))) {
          const rule = slotRule(f!.entries, l.role);
          expect(rule, `${n} ${src} ${l.role}`).toMatch(/of a level .*slot.*\.$/i);
          expect(rule, `${n} ${src} ${l.role}`).not.toMatch(/^(additionally|the new spell)|\{@/i);
        }
      }
    const ek = await build('2024', [['Fighter|XPHB', 4, 'Eldritch Knight|XPHB']]);
    expect(castingFeature(ek.sheet, ek.groups[0].st!)?.entries.length).toBeGreaterThan(0);
  });

  it("words a spell's facts like its own Player's Handbook", async () => {
    const { view } = await build('2024', [['Wizard|XPHB', 1]]);
    const sp = (r: string) => view.findSpell(r)!;
    expect(spellTypeLine(sp('Bless|XPHB'), ['Cleric', 'Paladin'])).toBe('Level 1 Enchantment (Cleric, Paladin)');
    expect(spellTypeLine(sp('Detect Magic|PHB'))).toBe('1st-level divination (ritual)');
    expect(spellTypeLine(sp('Fire Bolt|PHB'))).toBe('Evocation cantrip');
    expect(spellCastingTime(sp('Detect Magic|XPHB'))).toBe('Action or Ritual');
    expect(spellCastingTime(sp('Healing Word|PHB'))).toBe('1 bonus action');
    expect(spellCastingTime(sp('Shield|XPHB'))).toMatch(/^Reaction, which you take/);
    expect(spellRangeText(sp('Thunderwave|PHB'))).toBe('Self (15-foot cube)');
    expect(spellDurationText(sp('Bless|XPHB'))).toBe('Concentration, up to 1 minute');
    expect(spellComponentsText(sp('Alarm|XPHB'))).toBe('V, S, M (a bell and silver wire)');
    expect(spellShortLine(sp('Healing Word|XPHB'))).toBe('Bonus Action · 60 ft');
    for (const s of view.data.spells) expect(`${spellCastingTime(s)}|${spellRangeText(s)}|${spellRangeText(s, true)}|${spellDurationText(s)}|${spellComponentsText(s)}`, s.name).not.toMatch(/undefined|NaN|\[object|^\||\|\|/);
  });
});
