import { describe, expect, it } from 'vitest';
import { beastCr, beastLine, canFly, crValue } from '../data/beasts';
import { stripTags } from '../data/tags';
import type { Ability, Any } from '../data/util';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { CORE_SOURCES, defaultSettings } from '../model/settings';
import { buildReference } from '../io/reference';
import { derive } from '../rules/derive';
import { type ClassResource, resourceFor, resourceLine } from '../rules/resources';
import { shortNames } from '../rules/speciesUnlocks';
import { realData } from './realData';

type Ed = '2014' | '2024';
interface Setup {
  /** [class, level, subclass], in the order the levels were taken */
  classes?: [string, number, string?][];
  species?: string;
  variant?: string;
  background?: string;
  choices?: Record<string, string[]>;
  scores?: Partial<Record<Ability, number>>;
  books?: string[];
  items?: string[];
}

async function sheet(ed: Ed, o: Setup) {
  const settings = { ...defaultSettings(ed), startingGear: 'gold' as const, sources: [...CORE_SOURCES[ed], ...(o.books ?? [])] };
  const c = newCharacter(settings);
  c.classes = (o.classes ?? []).map(([ref, , subclass]) => ({ ref, ...(subclass ? { subclass } : {}) }));
  c.levels = (o.classes ?? []).flatMap(([cls, n]) => Array.from({ length: n }, () => ({ cls })));
  Object.assign(c, { species: o.species, speciesVariant: o.variant, background: o.background });
  c.abilities.base = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...o.scores };
  c.choices = { ...o.choices };
  c.equipment.extra = (o.items ?? []).map((ref) => ({ ref, name: ref.split('|')[0], qty: 1 }));
  const view = makeView(await realData(), settings);
  const s = derive(c, view);
  o.classes?.forEach(([, , sub], i) => sub && expect(s.analysis.classes[i].sub?.name).toBe(sub.split('|')[0]));
  const spec = (id: string) => s.analysis.specs.find((x) => x.id === id);
  return {
    s,
    view,
    spec,
    options: (id: string) => spec(id)?.options.map((x) => x.label),
    detail: (id: string, label: string) => spec(id)?.options.find((x) => x.label === label)?.detail,
    about: (id: string) => s.warnings.filter((w) => w.spec === id).map((w) => w.text),
    names: s.features.map((f) => f.name),
    attack: (name: string) => {
      const a = s.attacks.find((x) => x.name === name);
      return a && [a.bonus, a.damage, a.notes || ''];
    },
  };
}

const listedResources = (list: ClassResource[]) => list.filter((r) => !r.sharedWith);

describe('feature names in short', () => {
  it('put the picks behind the feature they belong to', () => {
    expect(shortNames(['Druidic', 'Wild Shape', 'Wild Shape: Rat', 'Wild Companion', 'Wild Shape: Wolf', 'Druidic'])).toEqual(['Druidic', 'Wild Shape (Rat, Wolf)', 'Wild Companion']);
    // Not a pick: no feature goes by that name.
    expect(shortNames(['Gift: Something'])).toEqual(['Gift: Something']);
  });
});

describe('stat block tags', () => {
  it('read like the book', () => {
    expect(stripTags('{@atk mw} {@hit 4} to hit, reach 5 ft.')).toBe('Melee Weapon Attack: +4 to hit, reach 5 ft.');
    expect(stripTags('{@atkr m,r} {@hit 4}')).toBe('Melee or Ranged Attack Roll: +4');
    expect(stripTags('{@atkr m} {@hitYourSpellAttack Bonus equals your spell attack modifier}, reach 5 ft.')).toBe('Melee Attack Roll: Bonus equals your spell attack modifier, reach 5 ft.');
    expect(stripTags('{@actSave str} {@dc 11}, one target. {@actSaveFail} Prone.')).toBe('Strength Saving Throw: DC 11, one target. Failure: Prone.');
    expect(stripTags('Rock {@recharge}, Web {@recharge 5}')).toBe('Rock (Recharge 6), Web (Recharge 5–6)');
  });
});

describe.runIf(process.env.INTEGRATION)('origins from older books, 2024 rules', () => {
  const older = { background: 'Haunted One|VRGR', books: ['VRGR', 'MPMM', 'TCE'] };

  it('a background without ability scores gives +2 and +1, or +1 three times, and an Origin feat', async () => {
    const { spec, options, about } = await sheet('2024', older);
    expect(spec('bg:ability:alt')?.options.map((o) => o.label)).toEqual(['+2 and +1', '+1 to three abilities']);
    expect(about('bg:ability:alt')).toHaveLength(1);
    expect(options('bg:feats:feat:0')).toContain('Alert');
    expect(options('bg:feats:feat:0')).not.toContain('Grappler');
    const picked = await sheet('2024', { ...older, choices: { 'bg:ability:alt': ['0'], 'bg:ability:pick': ['str', 'con'], 'bg:feats:feat:0': ['Tough|XPHB'] } });
    expect([picked.s.abilities.str.score, picked.s.abilities.con.score]).toEqual([12, 11]);
    expect(picked.s.feats.map((f) => f.name)).toEqual(['Tough']);
  });

  it("a 2024 background keeps its own, and one that has a feat isn't asked for another", async () => {
    const sage = await sheet('2024', { background: 'Sage|XPHB' });
    expect(sage.spec('bg:feats:feat:0')).toBeUndefined();
    expect(sage.spec('bg:ability:alt')?.options[0].increase?.from).toEqual(['con', 'int', 'wis']);
  });

  it("an older species' own increases don't count", async () => {
    const elf = await sheet('2024', { species: 'Harengon|MPMM', books: ['MPMM'] });
    expect(elf.s.analysis.specs.filter((x) => x.id.startsWith('species:ability'))).toEqual([]);
    const lizard = await sheet('2024', { species: 'Lizardfolk|VGM', books: ['VGM'], background: 'Sage|XPHB' });
    expect(lizard.s.analysis.grants.abilityBonus).toEqual([]);
  });

  it('2014 stays as it was: from the species, not the background', async () => {
    const { spec, s } = await sheet('2014', { species: 'Lizardfolk|VGM', books: ['VGM'], background: 'Sage|PHB' });
    expect([spec('bg:ability:alt'), spec('bg:feats:feat:0')]).toEqual([undefined, undefined]);
    expect(s.abilities.con.score).toBe(12);
  });
});

describe.runIf(process.env.INTEGRATION)('what two classes both give', () => {
  const scores = { dex: 14, con: 12, wis: 18 };

  it('2014: Unarmored Defense comes only from the first class', async () => {
    const barb = await sheet('2014', { classes: [['Barbarian|PHB', 1], ['Monk|PHB', 1]], scores });
    expect(barb.s.ac).toBe(13);
    expect(barb.names.filter((n) => n === 'Unarmored Defense')).toHaveLength(1);
    expect(barb.s.applied).toContainEqual({ from: 'Monk 1: Unarmored Defense', text: "Unarmored Defense: you already have it from Barbarian, so you don't gain it again" });
    expect((await sheet('2014', { classes: [['Monk|PHB', 1], ['Barbarian|PHB', 1]], scores })).s.ac).toBe(16);
  });
  it('2024: the better one counts', async () => {
    expect((await sheet('2024', { classes: [['Barbarian|XPHB', 1], ['Monk|XPHB', 1]], scores })).s.ac).toBe(16);
  });

  const channel = async (ed: Ed, cleric: number, paladin: number) => {
    const src = ed === '2014' ? 'PHB' : 'XPHB';
    const { s } = await sheet(ed, { classes: [[`Cleric|${src}`, cleric], [`Paladin|${src}`, paladin]] });
    return s.resources;
  };
  it('2014: Channel Divinity is one feature, with the most uses either class gives', async () => {
    const list = await channel('2014', 6, 4);
    expect(listedResources(list).filter((r) => r.name === 'Channel Divinity').map(resourceLine)).toEqual(['Channel Divinity: 2 uses (shared with your Paladin levels; Short or Long Rest)']);
    expect(resourceFor(list, 'Paladin', 3, 'Channel Divinity')?.count).toBe(2);
    expect(listedResources(await channel('2014', 2, 3)).filter((r) => r.name === 'Channel Divinity').map((r) => [r.count, r.next])).toEqual([[1, { level: 6, count: 2 }]]);
  });
  it('2024: each class has its own uses', async () => {
    expect(listedResources(await channel('2024', 6, 4)).filter((r) => r.name === 'Channel Divinity').map((r) => [r.cls, r.count])).toEqual([['Cleric', 3], ['Paladin', 2]]);
  });
});

describe.runIf(process.env.INTEGRATION)('what an invocation asks for', () => {
  const old = 'cls:Warlock|PHB:of:Eldritch Invocations';
  const now = 'cls:Warlock|XPHB:of:Eldritch Invocations';

  it('2014: a pact, a spell or a curse', async () => {
    const none = await sheet('2014', { classes: [['Warlock|PHB', 5]] });
    expect(none.detail(old, 'Thirsting Blade')).toBe('Requires Pact of the Blade');
    expect(none.detail(old, 'Eldritch Smite')).toBe('Requires Pact of the Blade');
    expect(none.detail(old, 'Agonizing Blast')).toBe('Requires Eldritch Blast');
    expect(none.detail(old, 'Maddening Hex')).toBe('Requires Hex or a warlock feature that curses');
    expect(none.detail(old, "Devil's Sight")).toBe('PHB');
    const all = await sheet('2014', {
      classes: [['Warlock|PHB', 5, 'The Hexblade|XGE']],
      choices: { 'cls:Warlock|PHB:of:Pact Boon': ['Pact of the Blade|PHB'], 'spells:Warlock|PHB:cantrips': ['Eldritch Blast|PHB'] },
    });
    expect(['Thirsting Blade', 'Eldritch Smite', 'Agonizing Blast', 'Maddening Hex'].map((n) => all.detail(old, n))).toEqual(['PHB', 'XGE', 'PHB', 'XGE']);
  });
  it('2024: another invocation, or a damaging cantrip', async () => {
    const none = await sheet('2024', { classes: [['Warlock|XPHB', 12]] });
    expect(none.detail(now, 'Thirsting Blade')).toBe('Requires Pact of the Blade');
    expect(none.detail(now, 'Devouring Blade')).toBe('Requires Thirsting Blade');
    expect(none.detail(now, 'Agonizing Blast')).toBe('Requires a Warlock cantrip that deals damage');
    const all = await sheet('2024', { classes: [['Warlock|XPHB', 12]], choices: { [now]: ['Pact of the Blade|XPHB', 'Thirsting Blade|XPHB'], 'spells:Warlock|XPHB:cantrips': ['Eldritch Blast|XPHB'] } });
    expect(['Thirsting Blade', 'Devouring Blade', 'Agonizing Blast'].map((n) => all.detail(now, n))).toEqual(['XPHB', 'XPHB', 'XPHB']);
  });
  it('maneuvers and the like ask for nothing', async () => {
    const { s } = await sheet('2014', { classes: [['Fighter|PHB', 3, 'Battle Master|PHB'], ['Artificer|TCE', 2]] });
    expect(s.analysis.specs.filter((x) => x.kind === 'optfeature').flatMap((x) => x.options.filter((o) => o.detail?.startsWith('Requires')))).toEqual([]);
  });
});

describe.runIf(process.env.INTEGRATION)('sidekicks', () => {
  const role = 'cls:Spellcaster Sidekick|TCE:L1:Spellcasting:fd:choose';
  const make = (level: number, pick?: string) => sheet('2014', { classes: [['Spellcaster Sidekick|TCE', level]], scores: { int: 16, wis: 14, cha: 12 }, choices: pick ? { [role]: [pick], 'spells:Spellcaster Sidekick|TCE:cantrips': ['Sacred Flame|PHB', 'Guidance|PHB'] } : {} });

  it("the Spellcaster's role decides its spell list and ability", async () => {
    const none = await make(1);
    expect(none.spec(role)?.options.map((o) => [o.label, o.detail])).toEqual([['Mage', 'Wizard spells, INT'], ['Healer', 'Cleric and Druid spells, WIS'], ['Prodigy', 'Bard and Warlock spells, CHA']]);
    expect(none.spec('spells:Spellcaster Sidekick|TCE:cantrips')).toBeUndefined();
    const healer = await make(6, 'Healer');
    const [cantrips, known] = ['cantrips', 'known'].map((x) => healer.spec(`spells:Spellcaster Sidekick|TCE:${x}`)!);
    expect([cantrips.count, known.count]).toEqual([3, 4]);
    expect(cantrips.options.map((o) => o.label)).toEqual(expect.arrayContaining(['Sacred Flame', 'Druidcraft']));
    expect(cantrips.options.map((o) => o.label)).not.toContain('Eldritch Blast');
    expect(Math.max(...known.options.map((o) => o.entity!.level))).toBe(2);
    expect(healer.s.spellcasting.map((x) => [x.ability, x.dc])).toEqual([['wis', 13]]);
    // Potent Cantrips at 6th level
    expect(healer.attack('Sacred Flame')).toEqual(['DC 13', '2d8 + 2 radiant', 'Dexterity save']);
    expect((await make(5, 'Healer')).attack('Sacred Flame')?.[1]).toBe('2d8 radiant');
    expect(healer.names).toContain('Spellcasting: Healer');
  });
  it('Martial Role, Sharp Mind and Empowered Spells', async () => {
    const attacker = await sheet('2014', { classes: [['Warrior Sidekick|TCE', 1]], items: ['Longsword|PHB'], choices: { 'cls:Warrior Sidekick|TCE:L1:Martial Role:fd:choose': ['Attacker'] } });
    expect(attacker.attack('Longsword')?.[0]).toBe('+4');
    expect(attacker.attack('Unarmed Strike')?.[0]).toBe('+4');
    const saves = await sheet('2014', { classes: [['Expert Sidekick|TCE', 18]] });
    expect(saves.options('cls:Expert Sidekick|TCE:L18:Sharp Mind:fd:saves:save:0')).toEqual(['Intelligence', 'Wisdom', 'Charisma']);
    expect((await sheet('2014', { classes: [['Spellcaster Sidekick|TCE', 14]] })).options('cls:Spellcaster Sidekick|TCE:L14:Empowered Spells:fd:choose')).toHaveLength(8);
  });
});

describe.runIf(process.env.INTEGRATION)('Wild Shape forms, 2024', () => {
  const id = 'cls:Druid|XPHB:L2:Wild Shape:forms';
  const at = (level: number, sub?: string, books?: string[]) => sheet('2024', { classes: [['Druid|XPHB', level, sub]], books });

  it('as many and as strong as the Beast Shapes table says', async () => {
    const got = await Promise.all([2, 3, 4, 7, 8, 20].map(async (l) => {
      const spec = (await at(l)).spec(id)!;
      return [l, spec.count, Math.max(...spec.options.map((o) => crValue(beastCr(o.entity!)))), spec.options.some((o) => canFly(o.entity!))];
    }));
    expect(got).toEqual([[2, 4, 0.25, false], [3, 4, 0.25, false], [4, 6, 0.5, false], [7, 6, 0.5, false], [8, 8, 1, true], [20, 8, 1, true]]);
    expect((await at(1)).spec(id)).toBeUndefined();
    expect((await at(2)).options(id)).toEqual(expect.arrayContaining(['Rat', 'Riding Horse', 'Spider', 'Wolf']));
  });
  it('Circle of the Moon: up to a third of the druid level', async () => {
    const max = async (l: number) => Math.max(...(await at(l, 'Circle of the Moon|XPHB', ['XMM'])).spec(id)!.options.map((o) => crValue(beastCr(o.entity!))));
    expect([await max(3), await max(6), await max(9), await max(18)]).toEqual([1, 2, 3, 6]);
  });
  it("the Player's Handbook's beasts, and the Monster Manual's only when it's on", async () => {
    const own = (await at(8)).options(id)!;
    const more = (await at(8, undefined, ['XMM'])).options(id)!;
    expect(own).not.toContain('Baboon');
    expect(more).toEqual(expect.arrayContaining([...own, 'Baboon']));
    expect(more.length).toBe(64);
    expect(more.some((n) => /swarm/i.test(n))).toBe(false);
  });
  it('a chosen form goes on the sheet with its stat block', async () => {
    const { s } = await sheet('2024', { classes: [['Druid|XPHB', 2]], choices: { [id]: ['Wolf|XMM'] } });
    expect(s.features.find((f) => f.name === 'Wild Shape: Wolf')?.pick).toBe(true);
    const text = buildReference(s).featureGroups.flatMap((g) => g.items).find((i) => i.name === 'Wild Shape: Wolf')!.blocks.map((b) => b.runs.map((r) => r.t).join('')).join('\n');
    expect(text).toContain('Medium beast, unaligned; CR 1/4');
    expect(text).toContain('HP 11 (2d8 + 2)');
    expect(text).toContain('14  |  15  |  12  |  3  |  12  |  6\n+2  |  +2  |  +1  |  -4  |  +1  |  -2');
    expect(text).toContain('Bite. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Piercing damage.');
    expect(text).not.toMatch(/undefined|NaN|\{@/);
  });
  it('the 2014 druid has no list to choose', async () => {
    expect((await sheet('2014', { classes: [['Druid|PHB', 8]] })).s.analysis.specs.filter((x) => x.kind === 'beast')).toEqual([]);
  });
});

describe.runIf(process.env.INTEGRATION)('stat blocks', () => {
  it('every beast has a complete one', async () => {
    const { beasts } = await realData();
    expect(beasts.length).toBeGreaterThan(150);
    const text = (n: unknown): string => (typeof n === 'string' ? stripTags(n) : Array.isArray(n) ? n.map(text).join('\n') : n && typeof n === 'object' ? Object.values(n).map(text).join('\n') : '');
    const bad = beasts.filter((b: Any) => /undefined|NaN|\[object|\{@/.test(`${text(b.entries)} ${beastLine(b)}`) || !/HP [\d(]|HP \d/.test(text(b.entries)));
    expect(bad.map((b: Any) => `${b.name}|${b.source}`)).toEqual([]);
  });
  it('linked beasts open theirs', async () => {
    const { view } = await sheet('2024', {});
    expect(view.findTerm('creature', 'Rat', 'XMM')?.entries?.length).toBeGreaterThan(4);
    expect(view.findTerm('creature', 'wolf')?.source).toBe('XMM');
  });
});

describe.runIf(process.env.INTEGRATION)('rangers', () => {
  const R = 'cls:Ranger|PHB';
  it('2014: favored enemies and terrains at 1st, 6th, 10th and 14th level', async () => {
    const asked = async (l: number) => (await sheet('2014', { classes: [['Ranger|PHB', l]] })).s.analysis.specs.filter((x) => /Favored Enemy|Natural Explorer/.test(x.id) && /favored/.test(x.label)).map((x) => `${/:L(\d+):/.exec(x.id)![1]} ${x.label}`);
    expect(await asked(1)).toEqual(['1 Choose a favored enemy', '1 Choose a favored terrain']);
    expect(await asked(14)).toEqual(['1 Choose a favored enemy', '1 Choose a favored terrain', '6 Choose another favored enemy', '6 Choose another favored terrain', '10 Choose another favored terrain', '14 Choose another favored enemy']);
  });
  it('they show under the feature they belong to, and no two are the same', async () => {
    const six = `${R}:L6:Favored Enemy and Natural Explorer improvements:fd:choose`;
    const first = `${R}:L1:Favored Enemy:fd:choose`;
    const { names, spec, about } = await sheet('2014', { classes: [['Ranger|PHB', 6]], choices: { [first]: ['Undead'], [`${R}:L1:Natural Explorer:fd:choose`]: ['Forest'], [six]: ['Undead'], [`${six}1`]: ['Swamp'] } });
    expect(names).toEqual(expect.arrayContaining(['Favored Enemy: Undead', 'Natural Explorer: Forest', 'Natural Explorer: Swamp']));
    expect(about(six)[0]).toContain('You already have Undead');
    expect(spec(`${six}1`)?.options.find((o) => o.label === 'Forest')?.disabled).toBe(true);
    const men = await sheet('2014', { classes: [['Ranger|PHB', 1]], choices: { [first]: ['Humanoids (two races)'], [`${first}:Humanoids (two races):fd:choose`]: ['Gnolls'], [`${first}:Humanoids (two races):fd:choose1`]: ['Orcs'] } });
    expect(men.names.filter((n) => n.startsWith('Favored Enemy: '))).toEqual(['Favored Enemy: Gnolls', 'Favored Enemy: Orcs']);
  });
  it("Tasha's Favored Foe takes the enemies away, and their languages, but not the terrain", async () => {
    const { s } = await sheet('2014', { classes: [['Ranger|PHB', 6]], choices: { [`${R}:L1:Favored Enemy or Favored Foe:replace`]: ['Favored Foe'] } });
    expect(s.analysis.specs.filter((x) => x.id.startsWith(`${R}:L6:`)).map((x) => x.label)).toEqual(['Choose another favored terrain']);
  });
  it('the 2014 Beast Master picks a small, weak beast', async () => {
    const id = `${R}:L3:Ranger's Companion:beast`;
    const old = await sheet('2014', { classes: [['Ranger|PHB', 3, 'Beast Master|PHB']], choices: { [id]: ['Panther|MM'] } });
    expect(old.options(id)).toEqual(expect.arrayContaining(['Wolf', 'Panther', 'Giant Badger']));
    expect(['Riding Horse', 'Black Bear', 'Lion'].some((n) => old.options(id)!.includes(n))).toBe(false);
    expect(old.names).toContain("Ranger's Companion: Panther");
  });
  it('primal beasts come from the book the feature is in', async () => {
    const beasts = async (ed: Ed, id: string, cls: string, sub: string, choices = {}) => (await sheet(ed, { classes: [[cls, 3, sub]], choices })).spec(id)?.options.map((o) => o.value);
    expect(await beasts('2024', 'cls:Ranger|XPHB:L3:Primal Companion:beast', 'Ranger|XPHB', 'Beast Master|XPHB')).toEqual(['Beast of the Land|XPHB', 'Beast of the Sea|XPHB', 'Beast of the Sky|XPHB']);
    expect(await beasts('2014', `${R}:L3:Primal Companion:beast`, 'Ranger|PHB', 'Beast Master|PHB', { [`${R}:L3:Ranger's Companion or Primal Companion:replace`]: ['Primal Companion'] })).toEqual(['Beast of the Land|TCE', 'Beast of the Sea|TCE', 'Beast of the Sky|TCE']);
  });
  it('the 2024 Hunter picks its options', async () => {
    const id = 'cls:Ranger|XPHB:L3:Hunter\'s Prey:fd:choose';
    const { options, spec, names } = await sheet('2024', { classes: [['Ranger|XPHB', 7, 'Hunter|XPHB']], choices: { [id]: ['Horde Breaker'] } });
    expect(options(id)).toEqual(['Colossus Slayer', 'Horde Breaker']);
    expect(spec(id)?.options.every((o) => o.entity?.entries?.length)).toBe(true);
    expect(options('cls:Ranger|XPHB:L7:Defensive Tactics:fd:choose')).toEqual(['Escape the Horde', 'Multiattack Defense']);
    expect(names).toContain("Hunter's Prey: Horde Breaker");
  });
});

describe.runIf(process.env.INTEGRATION)('Armorers', () => {
  const model = (src: string) => `cls:Artificer|${src}:L3:Armor Model:fd:choose`;
  const make = (src: string, level: number, pick: string, choices = {}) =>
    sheet(src === 'EFA' ? '2024' : '2014', { classes: [[`Artificer|${src}`, level, `Armorer|${src}`]], books: [src], scores: { int: 18, str: 12, dex: 14 }, choices: { [model(src)]: [pick], ...choices } });

  it("the model's weapon is an attack with Intelligence", async () => {
    expect((await make('TCE', 3, 'Guardian')).attack('Thunder Gauntlets')).toEqual(['+6', '1d8 + 4 thunder', '']);
    const spy = await make('TCE', 3, 'Infiltrator');
    expect(spy.attack('Lightning Launcher')).toEqual(['+6', '1d6 + 4 lightning', 'range 90/300, +1d6 lightning once a turn']);
    expect(spy.s.speed).toBe('35 ft');
    expect(spy.spec(model('TCE'))?.options.map((o) => [o.label, !!o.entity?.entries])).toEqual([['Guardian', true], ['Infiltrator', true]]);
  });
  it('and gets better in 2024, at 9th and 15th level', async () => {
    expect((await make('EFA', 3, 'Dreadnaught')).attack('Force Demolisher')).toEqual(['+6', '1d10 + 4 force', 'reach']);
    expect((await make('EFA', 9, 'Dreadnaught')).attack('Force Demolisher')).toEqual(['+9', '1d10 + 5 force', 'reach']);
    expect((await make('EFA', 15, 'Guardian')).attack('Thunder Pulse')).toEqual(['+10', '1d10 + 5 thunder', '']);
    expect((await make('EFA', 15, 'Infiltrator')).attack('Lightning Launcher')?.[1]).toBe('2d6 + 5 lightning');
  });
  it('Improved Armorer adds a plan for armor', async () => {
    const id = 'cls:Artificer|EFA:L9:Improved Armorer:plan';
    const plans = 'cls:Artificer|EFA:L2:Replicate Magic Item:plans';
    const nine = await make('EFA', 9, 'Guardian', { [plans]: ['+1 Shield|XDMG'], [id]: ['+1 Armor|XDMG'] });
    expect(nine.options(id)).toEqual(expect.arrayContaining(['+1 Armor', 'Sentinel Shield', 'Repulsion Shield']));
    expect(['Bag of Holding', 'Helm of Awareness', '+1 Weapon'].some((n) => nine.options(id)!.includes(n))).toBe(false);
    expect(nine.spec(id)?.options.filter((o) => o.disabled).map((o) => o.label)).toEqual(['+1 Shield']);
    expect(nine.names).toContain('Replicate Magic Item: +1 Armor');
    expect((await make('EFA', 8, 'Guardian')).spec(id)).toBeUndefined();
  });
});

describe.runIf(process.env.INTEGRATION)('older Fighting Styles with the 2024 rules are feats', () => {
  it('College of Swords', async () => {
    const id = 'cls:Bard|XPHB:of:Fighting Style';
    const { options, attack } = await sheet('2024', { classes: [['Bard|XPHB', 3, 'College of Swords|XGE']], books: ['XGE'], items: ['Rapier|XPHB'], scores: { dex: 16 }, choices: { [id]: ['Dueling|XPHB'] } });
    expect(options(id)).toEqual(['Dueling', 'Two-Weapon Fighting']);
    expect(attack('Rapier')?.[1]).toBe('1d8 + 5 piercing');
  });
  it('Fighting Initiate', async () => {
    const asi = 'cls:Fighter|XPHB:L4:Ability Score Improvement:feat';
    const id = `${asi}>Fighting Initiate|TCE:of:Fighting Style`;
    const own = 'cls:Fighter|XPHB:fp:Fighting Style';
    const { options, spec, names } = await sheet('2024', { classes: [['Fighter|XPHB', 4]], books: ['TCE'], choices: { [asi]: ['Fighting Initiate|TCE'], [id]: ['Archery|XPHB'], [own]: ['Defense|XPHB'] } });
    expect(options(id)).toEqual(expect.arrayContaining(['Archery', 'Dueling', 'Great Weapon Fighting', 'Superior Technique', 'Unarmed Fighting']));
    expect(options(id)).not.toContain('Druidic Warrior');
    // "If you already have a style, the one you choose must be different."
    expect(spec(id)?.options.find((o) => o.label === 'Defense')?.disabled).toBe(true);
    expect(names).toContain('Archery');
  });
  it('2014 is unchanged', async () => {
    const { options } = await sheet('2014', { classes: [['Fighter|PHB', 1]] });
    expect(options('cls:Fighter|PHB:of:Fighting Style')).toHaveLength(11);
  });
});

describe.runIf(process.env.INTEGRATION)('damage types picked once', () => {
  it('Divine Fury (2014) and Fiendish Resilience (2024)', async () => {
    expect((await sheet('2014', { classes: [['Barbarian|PHB', 3, 'Path of the Zealot|XGE']] })).options('cls:Barbarian|PHB:L3:Divine Fury:fd:choose')).toEqual(['Necrotic', 'Radiant']);
    const id = 'cls:Warlock|XPHB:L10:Fiendish Resilience:fd:resist:0';
    const fiend = await sheet('2024', { classes: [['Warlock|XPHB', 10, 'Fiend Patron|XPHB']], choices: { [id]: ['fire'] } });
    expect(fiend.options(id)).toHaveLength(12);
    expect(fiend.options(id)).not.toContain('Force');
    expect(fiend.s.defenses.resist).toContain('Fire');
  });
});
