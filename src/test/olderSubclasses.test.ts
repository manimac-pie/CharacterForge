import { describe, expect, it } from 'vitest';
import { bookSections } from '../data/homebrew';
import { processRaw, subclassFeatureKey } from '../data/loader';
import { makeView } from '../data/view';
import { type Any, refOf } from '../data/util';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { classSpellList, spellsWithoutClass } from '../rules/spellcasting';
import { subclassParts } from '../ui/steps/ClassSheet';
import { realData } from './realData';

/** A subclass of source HB with one feature per [name, level]. */
function sub(className: string, shortName: string, feats: [string, number][], more: Any = {}) {
  const cs = more.classSource ?? 'PHB';
  const source = more.source ?? 'HB';
  return {
    subclass: { name: `The ${shortName}`, shortName, source, className, classSource: cs, subclassFeatures: feats.map(([n, l]) => `${n}|${className}|${cs}|${shortName}|${source}|${l}`), ...more },
    features: feats.map(([name, level]) => ({ name, className, classSource: cs, subclassShortName: shortName, subclassSource: source, source, level, entries: [`${name} text`] })),
  };
}

function load(...subs: ReturnType<typeof sub>[]) {
  const cls = (name: string, source: string) => ({ name, source, classFeatures: [] });
  return processRaw({
    'class/class-official.json': { class: ['Cleric', 'Fighter', 'Wizard'].flatMap((n) => [cls(n, 'PHB'), cls(n, 'XPHB')]) },
    'class/class-homebrew-0.json': { subclass: subs.map((s) => s.subclass), subclassFeature: subs.flatMap((s) => s.features) },
  });
}
const of = (data: ReturnType<typeof load>, cls: string, source: string) => data.classes.find((c) => c.name === cls && c.source === source)!.subclasses as Any[];

describe('homebrew subclasses for 2014 classes, on the 2024 ones', () => {
  it('starts at level 3 and keeps the later levels, as the official data does', () => {
    const data = load(sub('Wizard', 'Tinker', [['Tinker', 2], ['Gears', 6]]));
    expect(of(data, 'Wizard', 'PHB')[0].subclassFeatures).toEqual(['Tinker|Wizard|PHB|Tinker|HB|2', 'Gears|Wizard|PHB|Tinker|HB|6']);
    const [s] = of(data, 'Wizard', 'XPHB');
    expect(s.subclassFeatures).toEqual(['Tinker|Wizard|XPHB|Tinker|HB|3|HB', 'Gears|Wizard|PHB|Tinker|HB|6']);
    expect(data.subclassFeatures.get(subclassFeatureKey('Tinker', 'Wizard', 'XPHB', 'Tinker', 'HB', 3, 'HB'))).toMatchObject({ level: 3, entries: ['Tinker text'] });
  });

  it('leaves out what the 2024 Cleric gets from the class at level 7, but nothing else', () => {
    const data = load(sub('Cleric', 'A', [['A', 1], ['Divine Strike', 8]]), sub('Cleric', 'B', [['B', 1], ['Divine Strike (Fire)', 8]]), sub('Cleric', 'C', [['C', 1], ['Veil of Dreams', 8]]));
    expect(of(data, 'Cleric', 'XPHB').map((s) => s.subclassFeatures.length)).toEqual([1, 1, 2]);
    expect(of(data, 'Cleric', 'PHB').map((s) => s.subclassFeatures.length)).toEqual([2, 2, 2]);
  });

  it("doesn't double a subclass that has its own 2024 version in the file", () => {
    const data = load(
      sub('Fighter', 'Guard', [['Guard', 3]]),
      sub('Fighter', 'Guard', [['Guard', 3]], { classSource: 'XPHB' }),
      sub('Fighter', 'Occultism', [['Occultism', 3]], { source: 'HB14', edition: 'classic' }),
      sub('Fighter', 'Occultist', [['Occultist', 3]], { source: 'HB24', edition: 'one', classSource: 'XPHB' }),
    );
    expect(of(data, 'Fighter', 'XPHB').map((s) => s.shortName)).toEqual(['Guard', 'Occultist']);
  });
});

describe('spell lists homebrew classes write themselves', () => {
  const data = processRaw({
    'class/class-official.json': { class: [{ name: 'Wizard', source: 'PHB', casterProgression: 'full', classFeatures: [] }] },
    'class/class-homebrew-0.json': {
      class: [
        { name: 'Hexer', source: 'HB', casterProgression: 'full', classFeatures: [], classSpells: ['Bless', 'Hex Bolt|HB', 'Hex Ward'] },
        { name: 'Hexling', source: 'HB', casterProgression: 'full', classFeatures: [], classSpells: [{ className: 'Hexer', classSource: 'HB' }] },
      ],
    },
    'spells/spells-phb.json': { spell: [{ name: 'Bless', source: 'PHB', level: 1 }, { name: 'Bane', source: 'PHB', level: 1 }] },
    'spells/spells-hb.json': { spell: ['Hex Bolt', 'Hex Ward', 'Loose Spell'].map((name) => ({ name, source: 'HB', level: 1 })) },
    'items-base.json': { baseitem: [{ name: 'Breastplate', source: 'PHB', type: 'MA', ac: 14 }, { source: 'HB', _copy: { name: 'Breastplate', source: 'PHB' }, entries: ['Shiny.'] }, { source: 'HB', _copy: { name: 'Nothing', source: 'PHB' } }] },
  });
  data.sources = [{ id: 'PHB', name: 'PHB', group: 'core' }, { id: 'HB', name: 'HB', group: 'homebrew' }] as typeof data.sources;
  const view = makeView(data, { ...defaultSettings('2014'), sources: ['PHB', 'HB'] });
  const names = (cls: string) => classSpellList(view, view.findClass(cls)!).map((s) => s.name);

  it('reads names, names with a book, and "the same list as"', () => {
    expect(names('Hexer|HB')).toEqual(['Bless', 'Hex Bolt', 'Hex Ward']);
    expect(names('Hexling|HB')).toEqual(['Bless', 'Hex Bolt', 'Hex Ward']);
    expect(names('Wizard|PHB')).toEqual([]);
  });

  it('counts only spells no class has as without a class list, and no official ones', () => {
    expect(spellsWithoutClass(view).map((s) => s.name)).toEqual(['Loose Spell']);
  });

  it('gives a copied piece of armor the name and numbers of the original', () => {
    expect(data.items.map((i) => [i.name, i.source, i.ac])).toEqual([['Breastplate', 'PHB', 14], ['Breastplate', 'HB', 14]]);
  });
});

const MH = 'collection/Aeron Drake; Modern Handbook.json';
describe.runIf(process.env.INTEGRATION)('homebrew: Modern Handbook, a 2014 book', () => {
  const build = async (edition: '2014' | '2024', cls: string, subclass: string, level: number) => {
    const base = defaultSettings(edition);
    const view = makeView(await realData([MH]), { ...base, sources: [...base.sources, 'MH'], homebrew: [MH] });
    const c = newCharacter(view.settings);
    c.classes = [{ ref: cls, subclass }];
    c.levels = Array.from({ length: level }, () => ({ cls }));
    return { view, d: derive(c, view) };
  };

  it.each(['2014', '2024'] as const)('has a subclass for all twelve %s classes', async (edition) => {
    const { view } = await build(edition, 'Fighter|XPHB', '', 1);
    const classes = view.classes.filter((c) => ['PHB', 'XPHB'].includes(c.source));
    expect(classes).toHaveLength(12);
    for (const c of classes) expect(view.subclassesOf(c).filter((s) => s.source === 'MH'), refOf(c)).toHaveLength(1);
  });

  it('gives its features and spells to a 2024 character from level 3', async () => {
    const at = async (level: number) => (await build('2024', 'Cleric|XPHB', 'Technology Domain|MH', level)).d.features.filter((f) => f.source.startsWith('Technology')).map((f) => `${f.source.split(' ').pop()} ${f.name}`);
    expect(await at(2)).toEqual([]);
    expect(await at(3)).toEqual(['3 Bonus Cantrip', '3 Channel Divinity: Recharge']);
    expect(await at(20)).toEqual(['3 Bonus Cantrip', '3 Channel Divinity: Recharge', '6 Urban Builder', '17 Techpriest']);
    const { view, d } = await build('2024', 'Cleric|XPHB', 'Technology Domain|MH', 5);
    const always = JSON.stringify([...d.analysis.grants.alwaysSpells]).toLowerCase();
    for (const s of ['haywire', 'power device', 'relay text', 'electromagnetic pulse']) expect(always).toContain(s);
    // The subclass's page doesn't say "Cleric level 1" either.
    const sc = view.subclassesOf(view.findClass('Cleric|XPHB')!).find((s) => s.source === 'MH')!;
    expect(subclassParts(view, sc).items.map((x) => x.level)).toEqual([3, 3, 6, 17]);
    expect(classSpellList(view, view.findClass('Cleric|XPHB')!).length).toBeGreaterThan(50);
  });

  it("shows the tables the file keeps apart from the subclass's text", async () => {
    const { view } = await build('2024', 'Cleric|XPHB', 'Technology Domain|MH', 3);
    const sc = view.subclassesOf(view.findClass('Cleric|XPHB')!).find((s) => s.source === 'MH')!;
    expect(subclassParts(view, sc).intro.find((e) => e.type === 'table')).toMatchObject({ caption: 'Technology Domain Spells', colLabels: ['Cleric Level', 'Spells'] });
  });

  it('offers spells without a class to every spellcaster, marked as such', async () => {
    const own = ['Arcane Graffiti', "Burglar's Buddy", 'Dataread', 'Degauss', 'Electromagnetic Pulse', 'Haywire', 'Instant Connectivity', 'Machine Invisibility', 'Magic ID', 'Power Device', 'Relay Text', 'Shutdown', 'Synchronicity', 'Wire Walk'];
    const marked = (d: Awaited<ReturnType<typeof build>>['d']) => [...new Set(d.analysis.specs.flatMap((x) => x.options.filter((o) => o.noClassList).map((o) => o.label)))].sort();
    for (const [edition, src] of [['2014', 'PHB'], ['2024', 'XPHB']] as const)
      for (const cls of ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard']) {
        const { d } = await build(edition, `${cls}|${src}`, '', 20);
        // Half casters have no cantrips.
        const wanted = ['Paladin', 'Ranger'].includes(cls) ? own.filter((n) => !['Arcane Graffiti', 'Haywire', 'Magic ID'].includes(n)) : own;
        expect(marked(d), `${cls} ${edition}`).toEqual([...wanted].sort());
      }
    // Classes that borrow a list (the Eldritch Knight's Wizard spells) are spellcasters too; a plain Fighter isn't.
    expect(marked((await build('2024', 'Fighter|XPHB', 'Eldritch Knight|XPHB', 20)).d)).toContain('Wire Walk');
    expect(marked((await build('2024', 'Fighter|XPHB', 'Champion|XPHB', 20)).d)).toEqual([]);
    // Only the levels you can cast, and nothing marked that is on a list or comes from the subclass.
    expect(marked((await build('2024', 'Cleric|XPHB', '', 1)).d)).toEqual(['Arcane Graffiti', 'Degauss', 'Haywire', 'Machine Invisibility', 'Magic ID', 'Power Device']);
    const warlock = (await build('2024', 'Warlock|XPHB', 'The Superintelligence|MH', 20)).d;
    expect(marked(warlock)).toEqual(['Arcane Graffiti', "Burglar's Buddy", 'Haywire', 'Magic ID', 'Power Device']);
    const degauss = warlock.analysis.specs.find((x) => x.id === 'spells:Warlock|XPHB:prepared')!.options.find((o) => o.label === 'Degauss');
    expect(degauss).toBeDefined();
    expect(degauss!.noClassList).toBeUndefined();
  });

  it("lists a book's contents for its page", async () => {
    const count = (list: { label: string; count: number }[]) => Object.fromEntries(list.map((s) => [s.label, s.count]));
    const data = await realData([MH]);
    expect(count(bookSections(data, 'MH'))).toMatchObject({ Subclasses: 13, Feats: 7, Spells: 14 });
    expect(count(bookSections(data, 'XPHB'))).toMatchObject({ Classes: 12, Subclasses: 48, Species: 10, Backgrounds: 16 });
  });
});
