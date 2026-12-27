import { describe, expect, it } from 'vitest';
import { type Ability, type Any, lcKey } from '../data/util';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { CORE_SOURCES, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { CLASS_FEATURE_OVERRIDES, FEAT_OVERRIDES, OPTIONAL_FEATURE_OVERRIDES, SPECIES_TRAIT_OVERRIDES, SUBCLASS_FEATURE_OVERRIDES } from '../rules/featureEffects';
import { itemEffects } from '../rules/itemEffects';
import { traitStrikes } from '../rules/speciesText';
import { realData } from './realData';

type Ed = '2014' | '2024';
interface Setup {
  /** [class, level, subclass] */
  classes: [string, number, string?][];
  species?: string;
  variant?: string;
  background?: string;
  items?: string[];
  choices?: Record<string, string[]>;
  scores?: Partial<Record<Ability, number>>;
  books?: string[];
}
const SCORES = { str: 13, dex: 16, con: 14, int: 12, wis: 15, cha: 17 };

async function sheet(ed: Ed, o: Setup) {
  const settings = { ...defaultSettings(ed), sources: [...CORE_SOURCES[ed], ...(ed === '2014' ? ['DMG'] : ['XDMG']), ...(o.books ?? [])] };
  const c = newCharacter(settings);
  c.settings = { ...c.settings, startingGear: 'gold' };
  c.classes = o.classes.map(([ref, , subclass]) => ({ ref, ...(subclass ? { subclass } : {}) }));
  c.levels = o.classes.flatMap(([cls, n]) => Array.from({ length: n }, () => ({ cls })));
  c.species = o.species;
  c.speciesVariant = o.variant;
  c.background = o.background;
  c.abilities.base = { ...SCORES, ...o.scores };
  c.choices = { ...o.choices };
  c.equipment.extra = (o.items ?? []).map((ref) => ({ ref, name: ref.split('|')[0], qty: 1 }));
  const view = makeView(await realData(), settings);
  for (const i of c.equipment.extra) expect(view.findItem(i.ref!)?.name, i.ref).toBe(i.name);
  const s = derive(c, view);
  o.classes.forEach(([, , sub], i) => sub && expect(s.analysis.classes[i].sub?.name).toBe(sub.split('|')[0]));
  const attack = (name: string) => {
    const a = s.attacks.find((x) => x.name === name);
    return a && [a.bonus, a.damage, a.notes || ''];
  };
  const spec = (id: string) => s.analysis.specs.find((x) => x.id === id);
  return { s, attack, spec, saves: Object.values(s.saves).map((x) => x.value), c, view };
}

describe('natural weapons in a trait', () => {
  const read = (...entries: string[]) => traitStrikes({ name: 'Claws', entries });
  it('reads the ways the books write them', () => {
    expect(read('Your claws are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal slashing damage equal to 1d4 + your Strength modifier, instead of the bludgeoning damage normal for an unarmed strike.')).toEqual([{ name: 'Claws', dice: '1d4', types: ['slashing'] }]);
    expect(read('You have claws that you can use to make unarmed strikes. When you hit with them, the strike deals 1d6 + your Strength modifier slashing damage.')).toEqual([{ name: 'Claws', dice: '1d6', types: ['slashing'] }]);
  });
  it('leaves out what only lasts a while', () => {
    expect(read('While shifted, you can use your claws to make an unarmed strike as a bonus action. You deal slashing damage equal to 1d6 + your Strength modifier.')).toEqual([]);
  });
});

describe.runIf(process.env.INTEGRATION)('the effect tables', () => {
  it('only name features that are in the books', async () => {
    const d = await realData();
    const lower = (keys: Iterable<string>) => new Set([...keys].map((k) => k.toLowerCase()));
    const cls = lower([...d.classFeatures.values()].map((f: Any) => [f.name, f.className, f.level, f.source].join('|')));
    const sub = lower([...d.subclassFeatures.values()].map((f: Any) => [f.name, f.className, f.subclassShortName, f.subclassSource, f.level, f.source].join('|')));
    expect(Object.keys(CLASS_FEATURE_OVERRIDES).filter((k) => !cls.has(k))).toEqual([]);
    expect(Object.keys(SUBCLASS_FEATURE_OVERRIDES).filter((k) => !sub.has(k))).toEqual([]);
    const feats = lower(d.feats.map((f: Any) => lcKey(f.name, f.source)));
    // Altered is from an optional homebrew book (altered.test.ts).
    expect(Object.keys(FEAT_OVERRIDES).filter((k) => !feats.has(k))).toEqual(['altered|crookedmoon24']);
    const opts = lower(d.optionalFeatures.map((f: Any) => lcKey(f.name, f.source)));
    expect(Object.keys(OPTIONAL_FEATURE_OVERRIDES).filter((k) => !opts.has(k))).toEqual([]);
    const traits = lower(d.races.flatMap((r: Any) => [r, ...(r.subraces ?? []), ...(r.versions ?? [])].flatMap((x: Any) => (x.entries ?? []).map((e: Any) => [e?.name, r.name, r.source].join('|')))));
    expect(Object.keys(SPECIES_TRAIT_OVERRIDES).filter((k) => !traits.has(k))).toEqual([]);
  });
});

describe.runIf(process.env.INTEGRATION)('saving throws, skills and initiative', () => {
  it('Aura of Protection adds Charisma to every save, at least +1', async () => {
    expect((await sheet('2014', { classes: [['Paladin|PHB', 5]] })).saves).toEqual([1, 3, 2, 1, 5, 6]);
    expect((await sheet('2014', { classes: [['Paladin|PHB', 6]] })).saves).toEqual([4, 6, 5, 4, 8, 9]);
    expect((await sheet('2024', { classes: [['Paladin|XPHB', 6]], scores: { cha: 8 } })).saves).toEqual([2, 4, 3, 2, 6, 3]);
    expect((await sheet('2024', { classes: [['Paladin|XPHB', 10]] })).s.defenses.conditionImmune).toEqual(['Frightened']);
  });

  it.each<[string, Ed, Setup, number]>([
    ['2014 Alert: +5', '2014', { classes: [['Fighter|PHB', 1]], species: 'Human|PHB', variant: 'Variant|PHB', choices: { 'species:feats:feat:0': ['Alert|PHB'] } }, 8],
    ['2024 Alert: proficiency', '2024', { classes: [['Fighter|XPHB', 4]], choices: { 'cls:Fighter|XPHB:L4:Ability Score Improvement:feat': ['Alert|XPHB'] } }, 5],
    ['2014 Jack of All Trades: half of it', '2014', { classes: [['Bard|PHB', 9]] }, 5],
    ['2024 Jack of All Trades is for skills', '2024', { classes: [['Bard|XPHB', 9]] }, 3],
    ['2014 Champion: half of it, rounded up', '2014', { classes: [['Fighter|PHB', 9, 'Champion|PHB']] }, 5],
    ['Harengon', '2024', { classes: [['Fighter|XPHB', 1]], species: 'Harengon|MPMM', books: ['MPMM'] }, 5],
    ['Harengon with Alert: proficiency counts once', '2024', { classes: [['Fighter|XPHB', 4]], species: 'Harengon|MPMM', books: ['MPMM'], choices: { 'cls:Fighter|XPHB:L4:Ability Score Improvement:feat': ['Alert|XPHB'] } }, 5],
    ['Swashbuckler: Charisma', '2014', { classes: [['Rogue|PHB', 3, 'Swashbuckler|XGE']], books: ['XGE'] }, 6],
    ['Swashbuckler: never a penalty', '2014', { classes: [['Rogue|PHB', 3, 'Swashbuckler|XGE']], books: ['XGE'], scores: { cha: 8 } }, 3],
    ['Stone of Good Luck: every ability check', '2024', { classes: [['Fighter|XPHB', 1]], items: ['Stone of Good Luck|XDMG'] }, 4],
  ])('initiative: %s', async (_name, ed, o, want) => {
    expect((await sheet(ed, o)).s.initiative).toBe(want);
  });

  it('Observant, Scout and the Magician', async () => {
    const seen = await sheet('2014', { classes: [['Fighter|PHB', 1]], species: 'Human|PHB', variant: 'Variant|PHB', choices: { 'species:feats:feat:0': ['Observant|PHB'] } });
    expect(seen.s.passivePerception).toBe(17);
    const scout = await sheet('2014', { classes: [['Rogue|PHB', 3, 'Scout|XGE']], books: ['XGE'] });
    expect(['nature', 'survival'].map((n) => scout.s.skills.find((x) => x.name === n)).map((x) => [x!.expertise, x!.value])).toEqual([[true, 5], [true, 6]]);
    const wild = await sheet('2024', { classes: [['Druid|XPHB', 1]], scores: { wis: 18 }, choices: { 'cls:Druid|XPHB:L1:Primal Order:opt0': ['Magician'] } });
    // Not proficient: Intelligence +1 and Wisdom +4.
    expect(wild.s.skills.find((x) => x.name === 'arcana')?.value).toBe(5);
  });
});

describe.runIf(process.env.INTEGRATION)('weapons', () => {
  const PHB = ['Longsword|PHB', 'Greatsword|PHB', 'Handaxe|PHB', 'Quarterstaff|PHB', 'Shortsword|PHB', 'Longbow|PHB'];

  it('2014 monk: Dexterity and the martial arts die with monk weapons only', async () => {
    const { attack } = await sheet('2014', { classes: [['Monk|PHB', 5]], items: [...PHB, 'Dagger|PHB'] });
    expect(attack('Shortsword')).toEqual(['+6', '1d6 + 3 piercing', '']);
    expect(attack('Dagger')).toEqual(['+6', '1d6 + 3 piercing', 'range 20/60']);
    expect(attack('Quarterstaff')).toEqual(['+6', '1d6 + 3 bludgeoning', 'versatile 1d8']);
    expect(attack('Longsword')).toEqual(['+1', '1d8 + 1 slashing', 'versatile 1d10']);
    expect(attack('Unarmed Strike')).toEqual(['+6', '1d6 + 3 bludgeoning', '']);
  });

  it('a monk in armor fights like anyone else', async () => {
    const { s, attack } = await sheet('2014', { classes: [['Fighter|PHB', 1], ['Monk|PHB', 5]], items: ['Plate Armor|PHB', 'Quarterstaff|PHB'], scores: { str: 15 } });
    expect([s.ac, s.speed]).toEqual([18, '30 ft']);
    expect(attack('Quarterstaff')).toEqual(['+5', '1d6 + 2 bludgeoning', 'versatile 1d8']);
    expect(attack('Unarmed Strike')).toEqual(['+5', '3 bludgeoning', '']);
  });

  it('Kensei: the weapons picked are monk weapons', async () => {
    const base = 'cls:Monk|PHB:L3:Path of the Kensei:weapon';
    const { attack, s } = await sheet('2014', { classes: [['Monk|PHB', 6, 'Way of the Kensei|XGE']], books: ['XGE'], items: PHB, choices: { [`${base}0`]: ['Longsword|PHB'], [`${base}1`]: ['Longbow|PHB'] } });
    expect(attack('Longsword')).toEqual(['+6', '1d8 + 3 slashing', 'versatile 1d10']);
    expect(attack('Longbow')?.[0]).toBe('+6');
    expect(s.analysis.specs.filter((x) => /:weapon\d$/.test(x.id)).map((x) => x.id.match(/L\d+/)![0])).toEqual(['L3', 'L3', 'L6']);
  });

  it('fighting styles: Dueling, Thrown Weapon Fighting, Unarmed Fighting', async () => {
    const style = (n: string) => ({ 'cls:Fighter|PHB:of:Fighting Style': [n] });
    const duel = await sheet('2014', { classes: [['Fighter|PHB', 1]], items: PHB, choices: style('Dueling|PHB') });
    expect(duel.attack('Longsword')).toEqual(['+3', '1d8 + 3 slashing', 'versatile 1d10 + 1']);
    expect(duel.attack('Greatsword')).toEqual(['+3', '2d6 + 1 slashing', '']);
    const thrown = await sheet('2014', { classes: [['Fighter|PHB', 1]], items: [...PHB, 'Dart|PHB'], books: ['TCE'], choices: style('Thrown Weapon Fighting|TCE') });
    expect(thrown.attack('Handaxe')).toEqual(['+3', '1d6 + 1 slashing', 'range 20/60, +2 damage when thrown']);
    expect(thrown.attack('Dart')).toEqual(['+5', '1d4 + 5 piercing', 'range 20/60']);
    const fists = await sheet('2014', { classes: [['Fighter|PHB', 1]], books: ['TCE'], choices: style('Unarmed Fighting|TCE') });
    expect(fists.attack('Unarmed Strike')).toEqual(['+3', '1d6 + 1 bludgeoning', '1d8 with empty hands']);
  });

  it('pact weapons and Hex Warrior use Charisma', async () => {
    const pact = await sheet('2024', { classes: [['Warlock|XPHB', 1]], items: ['Longsword|XPHB', 'Longbow|XPHB', '+1 Longbow|XDMG'], choices: { 'cls:Warlock|XPHB:of:Eldritch Invocations': ['Pact of the Blade|XPHB'] } });
    expect(pact.attack('Longsword')).toEqual(['+5', '1d8 + 3 slashing', 'versatile 1d10, as your pact weapon']);
    expect(pact.attack('Longbow')?.[0]).toBe('+3');
    expect(pact.attack('+1 Longbow')?.[0]).toBe('+6');
    const hex = { classes: [['Warlock|PHB', 3, 'The Hexblade|XGE']] as Setup['classes'], books: ['XGE'], items: [...PHB, '+1 Longsword|DMG'] };
    const warrior = await sheet('2014', hex);
    expect(warrior.attack('Longsword')).toEqual(['+5', '1d8 + 3 slashing', 'versatile 1d10, with Hex Warrior']);
    expect(warrior.attack('Greatsword')?.[0]).toBe('+3');
    const blade = await sheet('2014', { ...hex, choices: { 'cls:Warlock|PHB:of:Pact Boon': ['Pact of the Blade|PHB'], 'cls:Warlock|PHB:of:Eldritch Invocations': ['Improved Pact Weapon|XGE'] } });
    expect(blade.attack('Greatsword')).toEqual(['+6', '2d6 + 4 slashing', 'as your pact weapon']);
    // It has a bonus of its own already.
    expect(blade.attack('+1 Longsword')?.slice(0, 2)).toEqual(['+6', '1d8 + 4 slashing']);
  });

  it('Battle Ready: Intelligence with magic weapons', async () => {
    const { attack } = await sheet('2014', { classes: [['Artificer|TCE', 3, 'Battle Smith|TCE']], books: ['TCE'], items: ['Longsword|PHB', '+1 Longsword|DMG'], scores: { int: 20 } });
    expect([attack('Longsword')?.[0], attack('+1 Longsword')?.[0]]).toEqual(['+3', '+8']);
  });
});

describe.runIf(process.env.INTEGRATION)('unarmed strikes, claws and cantrips', () => {
  it('everyone can throw a punch, listed last', async () => {
    const { s } = await sheet('2024', { classes: [['Wizard|XPHB', 1]], choices: { 'spells:Wizard|XPHB:cantrips': ['Fire Bolt|XPHB'] } });
    expect(s.attacks.map((a) => a.name)).toEqual(['Fire Bolt', 'Unarmed Strike']);
    expect(s.attacks[1]).toMatchObject({ bonus: '+3', damage: '2 bludgeoning', unarmed: true });
  });

  it('College of Dance: the Bardic Inspiration die and Dexterity', async () => {
    expect((await sheet('2024', { classes: [['Bard|XPHB', 5, 'College of Dance|XPHB']] })).attack('Unarmed Strike')).toEqual(['+6', '1d8 + 3 bludgeoning', '']);
  });

  it('claws and bites take the place of a punch', async () => {
    const cat = await sheet('2014', { classes: [['Fighter|PHB', 1]], species: 'Tabaxi|VGM', books: ['VGM'] });
    expect(cat.s.attacks.map((a) => a.name)).toEqual(["Cat's Claws"]);
    // A dhampir bites with Constitution; a monk's die replaces a smaller one.
    const bite = { species: 'Dhampir|VRGR', books: ['VRGR'], scores: { con: 18 } };
    expect((await sheet('2014', { classes: [['Fighter|PHB', 1]], ...bite })).attack('Vampiric Bite')).toEqual(['+6', '1d4 + 4 piercing', '']);
    expect((await sheet('2014', { classes: [['Monk|PHB', 5]], ...bite })).attack('Vampiric Bite')).toEqual(['+7', '1d6 + 4 piercing', '']);
  });

  it('cantrips of a species are cast with its ability', async () => {
    const { attack } = await sheet('2024', { classes: [['Fighter|XPHB', 5]], species: 'Tiefling|XPHB', variant: 'Tiefling; Infernal Legacy' });
    expect(attack('Fire Bolt')).toEqual(['+6', '2d10 fire', '']);
  });

  it('Potent Spellcasting and Elemental Affinity add to the damage', async () => {
    const cleric = await sheet('2014', { classes: [['Cleric|PHB', 8, 'Knowledge Domain|PHB']], choices: { 'spells:Cleric|PHB:cantrips': ['Sacred Flame|PHB'] } });
    expect(cleric.attack('Sacred Flame')?.[1]).toBe('2d8 + 2 radiant');
    const cantrips = { 'spells:Sorcerer|PHB:cantrips': ['Fire Bolt|PHB', 'Ray of Frost|PHB'] };
    const red = await sheet('2014', { classes: [['Sorcerer|PHB', 6, 'Draconic Bloodline|PHB']], choices: { ...cantrips, 'cls:Sorcerer|PHB:L1:Dragon Ancestor:fd:choose': ['Red (Fire)'] } });
    expect([red.attack('Fire Bolt')?.[1], red.attack('Ray of Frost')?.[1]]).toEqual(['2d10 + 3 fire', '2d8 cold']);
    expect((await sheet('2014', { classes: [['Sorcerer|PHB', 5, 'Draconic Bloodline|PHB']], choices: { ...cantrips, 'cls:Sorcerer|PHB:L1:Dragon Ancestor:fd:choose': ['Red (Fire)'] } })).attack('Fire Bolt')?.[1]).toBe('2d10 fire');
  });
});

describe.runIf(process.env.INTEGRATION)('armor and speed', () => {
  it('heavy armor slows whoever is too weak for it, but no dwarf', async () => {
    const plate = { classes: [['Fighter|PHB', 1]] as Setup['classes'], items: ['Plate Armor|PHB'] };
    const weak = await sheet('2014', plate);
    expect([weak.s.ac, weak.s.speed, weak.s.gearNotes]).toEqual([18, '20 ft', ["Plate Armor needs Strength 15: you're 10 feet slower in it."]]);
    expect((await sheet('2014', { ...plate, scores: { str: 15 } })).s).toMatchObject({ speed: '30 ft', gearNotes: [] });
    expect((await sheet('2014', { ...plate, species: 'Dwarf|PHB', variant: 'Hill|PHB' })).s).toMatchObject({ speed: '25 ft', gearNotes: [] });
    expect((await sheet('2014', { ...plate, items: ['Plate Armor|PHB', 'Boots of Striding and Springing|DMG'] })).s.speed).toBe('30 ft');
  });

  it("armor and shields you aren't trained with don't count", async () => {
    const { s } = await sheet('2024', { classes: [['Wizard|XPHB', 1]], items: ['Leather Armor|XPHB', 'Shield|XPHB'] });
    expect([s.ac, s.acNote]).toEqual([13, 'Unarmored']);
    expect(s.gearNotes).toEqual(["Leather Armor doesn't count: you aren't trained with light armor.", "Shield doesn't count: you aren't trained with shields."]);
  });

  it('Fast Movement and Unarmored Movement depend on what you wear', async () => {
    const barbarian = (items: string[]) => sheet('2014', { classes: [['Fighter|PHB', 1], ['Barbarian|PHB', 5]], items, scores: { dex: 10, con: 10 } });
    expect((await barbarian(['Half Plate Armor|PHB'])).s.speed).toBe('40 ft');
    expect((await barbarian(['Chain Mail|PHB'])).s.speed).toBe('30 ft');
    const monk = (items: string[], wis: number) => sheet('2014', { classes: [['Cleric|PHB', 1], ['Monk|PHB', 5]], items, scores: { wis } });
    // The shield helps this monk more than Unarmored Defense does.
    expect((await monk(['Shield|PHB'], 10)).s).toMatchObject({ ac: 15, speed: '30 ft' });
    expect((await monk(['Shield|PHB'], 16)).s).toMatchObject({ ac: 16, speed: '40 ft' });
  });

  it('a Thief climbs, a Sea druid swims', async () => {
    expect((await sheet('2024', { classes: [['Rogue|XPHB', 3, 'Thief|XPHB']] })).s.speed).toBe('30 ft, climb 30 ft');
    expect((await sheet('2024', { classes: [['Druid|XPHB', 6, 'Circle of the Sea|XPHB']] })).s.speed).toBe('30 ft, swim 30 ft');
  });
});

describe.runIf(process.env.INTEGRATION)('magic items', () => {
  const fighter = [['Fighter|XPHB', 5]] as Setup['classes'];
  const wizard = [['Wizard|XPHB', 5]] as Setup['classes'];

  it('Cloak and Ring of Protection: armor class and saves', async () => {
    const { s, saves } = await sheet('2024', { classes: fighter, items: ['Chain Mail|XPHB', 'Cloak of Protection|XDMG', 'Ring of Protection|XDMG'] });
    expect([s.ac, s.acNote]).toEqual([18, 'Chain Mail + Cloak of Protection + Ring of Protection']);
    expect(saves).toEqual([6, 5, 7, 3, 4, 5]);
  });

  it('items that set or raise an ability score', async () => {
    const ogre = await sheet('2024', { classes: fighter, items: ['Gauntlets of Ogre Power|XDMG', 'Longsword|XPHB'] });
    expect([ogre.s.abilities.str.score, ogre.attack('Longsword')?.[0]]).toEqual([19, '+7']);
    expect(ogre.s.abilities.str.sources).toContainEqual({ from: 'Gauntlets of Ogre Power', amount: 6 });
    expect((await sheet('2024', { classes: fighter, items: ['Gauntlets of Ogre Power|XDMG'], scores: { str: 20 } })).s.abilities.str.score).toBe(20);
    const tough = await sheet('2024', { classes: fighter, items: ['Belt of Dwarvenkind|XDMG'], scores: { con: 19 } });
    expect(tough.s.abilities.con.score).toBe(20);
    // More hit points, and more prepared spells for a cleverer wizard.
    expect((await sheet('2024', { classes: fighter, items: ['Amulet of Health|XDMG'] })).s.hpMax - (await sheet('2024', { classes: fighter })).s.hpMax).toBe(10);
  });

  it("don't count for a feat's requirement", async () => {
    const o = { classes: [['Fighter|XPHB', 4]] as Setup['classes'], scores: { str: 10, dex: 10 } };
    const open = async (items: string[]) => {
      const spec = (await sheet('2024', { ...o, items })).spec('cls:Fighter|XPHB:L4:Ability Score Improvement:feat')!;
      return !spec.options.find((x) => x.value === 'Heavy Armor Master|XPHB')?.disabled;
    };
    expect(await open([])).toBe(await open(['Gauntlets of Ogre Power|XDMG']));
  });

  it('Bracers of Defense need you to go without armor and shield', async () => {
    expect((await sheet('2024', { classes: wizard, items: ['Bracers of Defense|XDMG'] })).s).toMatchObject({ ac: 15, acNote: 'Unarmored + Bracers of Defense' });
    expect((await sheet('2024', { classes: fighter, items: ['Bracers of Defense|XDMG', 'Chain Mail|XPHB'] })).s).toMatchObject({ ac: 16, acNote: 'Chain Mail' });
    expect((await sheet('2024', { classes: wizard, items: ['Robe of the Archmagi|XDMG'] })).s).toMatchObject({ ac: 18, acNote: 'Robe of the Archmagi' });
  });

  it('spell attacks and save DCs, only for the class the item is made for', async () => {
    const cast = async (cls: string, items: string[]) => {
      const { spellcasting: [x] } = (await sheet('2024', { classes: [[cls, 1]], items, choices: { [`spells:${cls}:cantrips`]: ['Mind Sliver|TCE'] }, books: ['TCE'], scores: { int: 16, cha: 16 } })).s;
      return [x.dc, x.attack];
    };
    expect(await cast('Wizard|XPHB', ['+2 Wand of the War Mage|XDMG'])).toEqual([13, 7]);
    expect(await cast('Warlock|XPHB', ['+1 Rod of the Pact Keeper|XDMG'])).toEqual([14, 6]);
    expect(await cast('Wizard|XPHB', ['+1 Rod of the Pact Keeper|XDMG'])).toEqual([13, 5]);
  });

  it('attunement stops at three', async () => {
    const { s } = await sheet('2024', { classes: fighter, items: ['Cloak of Protection|XDMG', 'Ring of Protection|XDMG', 'Gauntlets of Ogre Power|XDMG', 'Belt of Dwarvenkind|XDMG'] });
    expect(s.gearNotes).toEqual(["You can attune to 3 magic items, so Belt of Dwarvenkind doesn't count."]);
    expect(s.abilities.con.score).toBe(14);
  });

  it('resistances, speeds and fists', async () => {
    const { s, attack } = await sheet('2024', { classes: fighter, items: ['Ring of Fire Resistance|XDMG', 'Ring of Swimming|XDMG', '+1 Wraps of Unarmed Power|XDMG'] });
    expect(s.defenses.resist).toEqual(['Fire']);
    expect(s.speed).toBe('30 ft, swim 40 ft');
    expect(attack('Unarmed Strike')).toEqual(['+5', '3 bludgeoning', '']);
  });

  it('nothing from what is used up, activated or only sometimes true', async () => {
    const d = await realData();
    const find = (name: string, source: string) => d.magicItems.find((i: Any) => i.name === name && i.source === source)!;
    for (const [n, s] of [['Potion of Fire Resistance', 'DMG'], ['Boots of Speed', 'DMG'], ['Wings of Flying', 'XDMG'], ['Manual of Bodily Health', 'DMG'], ['Ghost Step Tattoo', 'TCE'], ['Deck of Many Things', 'DMG'], ['Ring of Air Elemental Command', 'DMG'], ['Amethyst Lodestone', 'FTD']]) {
      expect(find(n, s), n).toBeDefined();
      expect(itemEffects(find(n, s)), n).toBeNull();
    }
    expect(itemEffects(find('Netherese Ring of Protection', 'PaBTSO'))?.saves[0].amount).toBe(1);
  });
});

describe.runIf(process.env.INTEGRATION)('choices the books ask for', () => {
  it("Tasha's replacements: one or the other", async () => {
    const o = { classes: [['Ranger|PHB', 6]] as Setup['classes'], };
    const id = 'cls:Ranger|PHB:L1:Natural Explorer or Deft Explorer:replace';
    const names = (x: Awaited<ReturnType<typeof sheet>>) => x.s.features.map((f) => f.name);
    const first = await sheet('2014', o);
    expect(first.spec(id)?.options.map((x) => x.value)).toEqual(['Natural Explorer', 'Deft Explorer']);
    expect(names(first)).toContain('Natural Explorer');
    expect(names(first)).not.toContain('Deft Explorer');
    expect(first.s.speed).toBe('30 ft');
    const deft = await sheet('2014', { ...o, choices: { [id]: ['Deft Explorer'] } });
    expect(names(deft)).toContain('Deft Explorer');
    expect(names(deft)).not.toContain('Natural Explorer');
    expect(deft.s.speed).toBe('35 ft, climb 35 ft, swim 35 ft');
    // Without Tasha's there's nothing to choose.
    first.c.settings = { ...first.c.settings, sources: ['PHB'] };
    const plain = derive(first.c, makeView(await realData(), first.c.settings));
    expect(plain.analysis.specs.some((x) => x.id === id)).toBe(false);
    expect(plain.features.some((f) => f.name === 'Natural Explorer')).toBe(true);
  });

  it("Primal Knowledge comes back at 10th level", async () => {
    const ids = async (level: number) => (await sheet('2014', { classes: [['Barbarian|PHB', level]], books: ['TCE'] })).s.analysis.specs.filter((x) => x.id.includes('Primal Knowledge')).map((x) => x.id.match(/:L(\d+):/)![1]);
    expect([await ids(9), await ids(10)]).toEqual([['3'], ['3', '10']]);
  });

  it('Replicate Magic Item: a number of plans that grows', async () => {
    const plans = async (level: number) => (await sheet('2024', { classes: [['Artificer|EFA', level]], books: ['EFA'] })).spec('cls:Artificer|EFA:L2:Replicate Magic Item:plans');
    expect(await plans(1)).toBeUndefined();
    expect([(await plans(2))!.count, (await plans(6))!.count, (await plans(18))!.count]).toEqual([4, 5, 8]);
    expect(JSON.stringify((await plans(6))!.options.find((x) => x.label === '+1 Armor')?.entity?.entries)).toContain('+1 bonus to AC');
    expect((await plans(2))!.options.length).toBeLessThan((await plans(6))!.options.length);
  });

  it('Spell Mastery and Signature Spells come from the spellbook', async () => {
    const o = { classes: [['Wizard|XPHB', 20]] as Setup['classes'], choices: { 'spells:Wizard|XPHB:book': ['Shield|XPHB', 'Sleep|XPHB', 'Misty Step|XPHB', 'Invisibility|XPHB', 'Fireball|XPHB', 'Fly|XPHB', 'Haste|XPHB'], 'spells:Wizard|XPHB:mastery:2': ['Invisibility|XPHB'], 'spells:Wizard|XPHB:signature': ['Fireball|XPHB', 'Fly|XPHB'] } };
    const { spec, s } = await sheet('2024', o);
    // Shield is cast as a Reaction and Misty Step as a Bonus Action; Spell Mastery asks for a casting time of an action.
    expect(spec('spells:Wizard|XPHB:mastery:1')?.options.map((x) => x.value)).toEqual(['Sleep|XPHB']);
    expect(spec('spells:Wizard|XPHB:mastery:2')?.options.map((x) => x.value)).toEqual(['Invisibility|XPHB']);
    expect(spec('spells:Wizard|XPHB:signature')).toMatchObject({ count: 2 });
    expect(s.alwaysSpells.map((x) => x.spell.name)).toEqual(expect.arrayContaining(['Invisibility', 'Fireball', 'Fly']));
  });

  it('Elemental Affinity, Bladesinging, Weapon Master, Superior Technique, Strike of the Giants', async () => {
    const dragon = await sheet('2024', { classes: [['Sorcerer|XPHB', 6, 'Draconic Sorcery|XPHB']], choices: { 'cls:Sorcerer|XPHB:L6:Elemental Affinity:fd:choose': ['Cold'] } });
    expect(dragon.s.defenses.resist).toEqual(['Cold']);
    const blade = await sheet('2014', { classes: [['Wizard|PHB', 2, 'Bladesinging|TCE']], books: ['TCE'], items: ['Rapier|PHB'], choices: { 'cls:Wizard|PHB:L2:Training in War and Song (Bladesinging):weapon0': ['Rapier|PHB'] } });
    expect(blade.attack('Rapier')?.[0]).toBe('+5');
    const master = await sheet('2014', { classes: [['Wizard|PHB', 1]], species: 'Human|PHB', variant: 'Variant|PHB', choices: { 'species:feats:feat:0': ['Weapon Master|PHB'] } });
    expect(master.s.analysis.specs.find((x) => x.id.endsWith('Weapon Master|PHB:weapons'))?.count).toBe(4);
    const technique = await sheet('2014', { classes: [['Fighter|PHB', 1]], books: ['TCE'], choices: { 'cls:Fighter|PHB:of:Fighting Style': ['Superior Technique|TCE'] } });
    expect(technique.s.analysis.specs.find((x) => x.id.includes('Superior Technique'))).toMatchObject({ count: 1, label: 'Choose 1 Maneuver' });
    const giant = await sheet('2014', { classes: [['Fighter|PHB', 1]], species: 'Human|PHB', variant: 'Variant|PHB', books: ['BGG'], choices: { 'species:feats:feat:0': ['Strike of the Giants|BGG'] } });
    expect(giant.s.analysis.specs.find((x) => x.id.includes('Strike of the Giants'))?.options).toHaveLength(6);
  });

  it('Simic Hybrid: one enhancement, and another from 5th level', async () => {
    const at = async (level: number) => (await sheet('2014', { classes: [['Fighter|PHB', level]], species: 'Simic Hybrid|GGR', books: ['GGR'], choices: { 'species:fd:Animal Enhancement:fd:choose1': ['Carapace'] } })).s;
    const picks = (s: Awaited<ReturnType<typeof at>>) => s.analysis.specs.filter((x) => x.id.startsWith('species:fd:Animal Enhancement')).length;
    expect([picks(await at(4)), picks(await at(5))]).toEqual([1, 2]);
    expect([(await at(4)).ac, (await at(5)).ac]).toEqual([13, 14]);
  });

  it('an Ability Score Improvement can be any feat you qualify for', async () => {
    const at = async (cls: string, level: number, id = `L${level}:Ability Score Improvement:feat`, o: Partial<Setup> = {}) => {
      const { spec } = await sheet(cls.endsWith('XPHB') ? '2024' : '2014', { classes: [[cls, level]], ...o });
      return Object.fromEntries(spec(`cls:${cls}:${id}`)!.options.map((x) => [x.label, x.detail]));
    };
    const fighter = await at('Fighter|XPHB', 4);
    expect(fighter).toMatchObject({ Alert: 'XPHB', Tough: 'XPHB', Archery: 'XPHB', Sentinel: 'XPHB', 'War Caster': 'Requires spellcasting' });
    expect(fighter).not.toHaveProperty('Boon of Fate');
    expect(fighter).not.toHaveProperty('Blessed Warrior');
    const wizard = await at('Wizard|XPHB', 4);
    expect(wizard).toMatchObject({ Alert: 'XPHB', 'War Caster': 'XPHB' });
    expect(wizard).not.toHaveProperty('Archery');
    const boons = Object.keys(await at('Wizard|XPHB', 19, 'fp:Epic Boon'));
    expect(boons[0]).toMatch(/^Boon of/);
    expect(boons).toContain('Alert');
    const old = await at('Wizard|PHB', 4, undefined, { choices: { 'cls:Wizard|PHB:L4:Ability Score Improvement': ['feat'] }, books: ['BGG'] });
    expect(old).toMatchObject({ 'War Caster': 'PHB', 'Ember of the Fire Giant': 'Requires Strike of the Giants', 'Strike of the Giants': 'Requires martial weapon proficiency or the Giant Foundling background' });
  });

  it('a list without a number is not a choice', async () => {
    const opts = async (cls: string, level: number, sub: string) => (await sheet('2014', { classes: [[cls, level, sub]] })).s.analysis.specs.filter((x) => /:opt\d+$/.test(x.id)).map((x) => x.id.split(':')[3]);
    // All of them, or one each time you use it.
    expect(await opts('Monk|PHB', 6, 'Way of the Kensei|XGE')).toEqual([]);
    expect(await opts('Fighter|PHB', 7, 'Psi Warrior|TCE')).toEqual([]);
    expect(await opts('Wizard|PHB', 14, 'School of Divination|PHB')).toEqual([]);
    // "You gain one of the following features of your choice."
    expect(await opts('Ranger|PHB', 7, 'Hunter|PHB')).toEqual(["Hunter's Prey", 'Defensive Tactics']);
  });

  it("asks for a version only when the species says to pick one", async () => {
    const asks = async (species: string, level: number, books: string[]) => (await sheet('2014', { classes: [['Fighter|PHB', level]], species, books })).s.warnings.some((w) => /variant\/lineage/.test(w.text));
    expect(await asks('Kobold|MPMM', 1, ['MPMM'])).toBe(true);
    expect([await asks('Aasimar|MPMM', 2, ['MPMM']), await asks('Aasimar|MPMM', 3, ['MPMM'])]).toEqual([false, true]);
    expect(await asks('Aetherborn|PSK', 5, ['PSK'])).toBe(false);
  });

  it('half-elf descents: skills or what the elf side gives, not both', async () => {
    const base = 'species:fd:Variant Feature (Choose 1):fd:choose';
    const half = (pick?: string) => sheet('2014', { classes: [['Fighter|PHB', 1]], species: 'Half-Elf|PHB', variant: 'Variant; Drow Descent|SCAG', books: ['SCAG'], choices: pick ? { [base]: [pick] } : {} });
    const drow = await half('Drow Magic');
    expect(drow.s.alwaysSpells.map((x) => x.spell.name)).toEqual(['Dancing Lights']);
    expect(drow.s.analysis.specs.some((x) => x.profCat === 'skill' && x.step === 'species')).toBe(false);
    const skills = await half('Skill Versatility');
    expect(skills.s.alwaysSpells).toEqual([]);
    expect(skills.s.analysis.specs.find((x) => x.profCat === 'skill' && x.step === 'species')?.count).toBe(2);
  });
});

/* What a check against the books' own text turned up (December 2026). The quotes are the books'. */
describe.runIf(process.env.INTEGRATION)('effects the book gives', () => {
  it('Body and Mind: "Your Dexterity and Wisdom scores increase by 4, to a maximum of 25."', async () => {
    const monk = async (level: number, scores: Setup['scores'] = {}) => (await sheet('2024', { classes: [['Monk|XPHB', level]], scores })).s.abilities;
    const before = await monk(19);
    const after = await monk(20);
    expect([after.dex.score - before.dex.score, after.wis.score - before.wis.score]).toEqual([4, 4]);
    const high = await monk(20, { dex: 22, wis: 25 });
    expect([high.dex.score, high.wis.score]).toEqual([25, 25]);
  });

  it('2024 Thieves\' Cant: "and one other language of your choice"', async () => {
    const id = "cls:Rogue|XPHB:L1:Thieves' Cant:fd:langs:language:0";
    const { s, spec } = await sheet('2024', { classes: [['Rogue|XPHB', 1]], choices: { [id]: ['Elvish'] } });
    expect(spec(id)).toMatchObject({ count: 1, profCat: 'language' });
    expect(s.profs.languages).toEqual(expect.arrayContaining(["Thieves' Cant", 'Elvish']));
    const old = await sheet('2014', { classes: [['Rogue|PHB', 1]] });
    expect(old.s.analysis.specs.filter((x) => /Thieves/.test(x.id))).toEqual([]);
  });

  it('Beguiling Influence: "You gain proficiency in the Deception and Persuasion skills."', async () => {
    const id = 'cls:Warlock|PHB:of:Eldritch Invocations';
    const { s } = await sheet('2014', { classes: [['Warlock|PHB', 2]], choices: { [id]: ['Beguiling Influence|PHB'] } });
    expect(s.skills.filter((x) => x.prof).map((x) => x.name)).toEqual(['deception', 'persuasion']);
  });

  it.each(['Fighter', 'Paladin', 'Ranger'])('%s, Blind Fighting: "You have blindsight with a range of 10 feet."', async (cls) => {
    const { s } = await sheet('2014', { classes: [[`${cls}|PHB`, 2]], choices: { [`cls:${cls}|PHB:of:Fighting Style`]: ['Blind Fighting|TCE'] } });
    expect(s.senses).toEqual(['Blindsight 10 ft']);
  });

  it("College of Dance: 10 plus Dexterity and Charisma, \"while you aren't wearing armor or wielding a Shield\"", async () => {
    const dance = async (items: string[] = [], more: Setup['classes'] = []) => (await sheet('2024', { classes: [['Bard|XPHB', 3, 'College of Dance|XPHB'], ...more], scores: { dex: 16, cha: 18 }, items })).s;
    expect(await dance()).toMatchObject({ ac: 17, acNote: 'Unarmored Defense' });
    expect(await dance(['Leather Armor|XPHB'])).toMatchObject({ ac: 17, acNote: 'Unarmored Defense' });
    // With a shield it's 10 + 3 + 2, so the dancer is better off without.
    expect(await dance(['Shield|XPHB'], [['Fighter|XPHB', 1]])).toMatchObject({ ac: 17, acNote: 'Unarmored Defense' });
  });

  it('Draconic Resilience goes by its own name, and works with a shield', async () => {
    const { s } = await sheet('2024', { classes: [['Fighter|XPHB', 1], ['Sorcerer|XPHB', 3, 'Draconic Sorcery|XPHB']], scores: { dex: 14, cha: 18 }, items: ['Shield|XPHB'] });
    expect([s.ac, s.acNote]).toEqual([18, 'Draconic Resilience + Shield']);
  });

  it.each([
    ['Monk|XPHB', 'Warrior of Shadow|XPHB'],
    ['Ranger|XPHB', 'Gloom Stalker|XPHB'],
  ])('%s %s: Darkvision of 60 feet, or 60 feet more', async (cls, sub) => {
    const dark = async (species: string, variant?: string) => (await sheet('2024', { classes: [[cls, 3, sub]], species, variant })).s.darkvision;
    expect(await dark('Human|XPHB')).toBe(60);
    expect(await dark('Orc|XPHB')).toBe(180);
  });

  it("the Amonkhet Knowledge Domain has the Player's Handbook's Blessings of Knowledge", async () => {
    const base = 'cls:Cleric|PHB:L1:Blessings of Knowledge:fd';
    const { spec, s } = await sheet('2014', { classes: [['Cleric|PHB', 1, 'Knowledge Domain (PSA)|PSA']], books: ['PSA'], choices: { [`${base}:skills:skill:0`]: ['arcana', 'nature'] } });
    expect(spec(`${base}:langs:language:0`)?.count).toBe(2);
    expect(s.skills.filter((x) => x.expertise).map((x) => x.name)).toEqual(['arcana', 'nature']);
  });

  it('Wind Soul: "a magical flying speed of 60 feet"', async () => {
    const storm = async (level: number) => (await sheet('2014', { classes: [['Sorcerer|PHB', level, 'Storm Sorcery|XGE']] })).s.speed;
    expect([await storm(17), await storm(18)]).toEqual(['30 ft', '30 ft, fly 60 ft']);
  });

  it('Stormborn: as fast as you walk, "whenever you are not underground or indoors"', async () => {
    const tempest = async (o: Partial<Setup> = {}) => (await sheet('2014', { classes: [['Cleric|PHB', 17, 'Tempest Domain|PHB']], ...o })).s.speed;
    expect(await tempest()).toBe('30 ft, fly 30 ft (outdoors)');
    expect(await tempest({ species: 'Dwarf|PHB', variant: 'Hill|PHB' })).toBe('25 ft, fly 25 ft (outdoors)');
  });

  it('Saint of Forge and Fire: "While wearing heavy armor, you have resistance"', async () => {
    const forge = async (items: string[]) => (await sheet('2014', { classes: [['Cleric|PHB', 17, 'Forge Domain|XGE']], scores: { str: 15 }, items })).s.defenses;
    expect((await forge(['Plate Armor|PHB'])).resist).toEqual(['Nonmagical Bludgeoning', 'Nonmagical Piercing', 'Nonmagical Slashing']);
    expect((await forge(['Scale Mail|PHB'])).resist).toEqual([]);
    expect((await forge([])).immune).toEqual(['Fire']);
  });

  it('Emissary of Redemption: "resistance to all damage dealt by other creatures"', async () => {
    const redeemer = async (level: number) => (await sheet('2014', { classes: [['Paladin|PHB', level, 'Oath of Redemption|XGE']] })).s.defenses.resist;
    expect([await redeemer(19), await redeemer(20)]).toEqual([[], ['All Damage Dealt By Other Creatures']]);
  });
});

/* 2014: "If a character would gain the same proficiency from two different sources, he or she can choose a different proficiency of the same kind (skill or tool) instead." */
describe.runIf(process.env.INTEGRATION)('the same proficiency from two sources', () => {
  const open = (x: { options: { value: string; disabled?: boolean }[] } | undefined) => x!.options.filter((o) => !o.disabled).map((o) => o.value);
  const todos = (s: Awaited<ReturnType<typeof sheet>>['s'], id: string) => s.warnings.filter((w) => w.spec === id).map((w) => w.text);

  it('Boon of Skill undoes no earlier pick and leaves nothing to choose', async () => {
    const skills = 'cls:Rogue|XPHB:start:skills:skill:0';
    const boon = { 'cls:Rogue|XPHB:fp:Epic Boon': ['Boon of Skill|XPHB'] };
    for (const picks of [['stealth', 'insight', 'deception', 'acrobatics'], []]) {
      const { s, spec } = await sheet('2024', { classes: [['Rogue|XPHB', 20]], background: 'Sage|XPHB', choices: { ...boon, [skills]: picks } });
      expect(s.skills.every((x) => x.prof)).toBe(true);
      expect(todos(s, skills)).toEqual([]);
      expect(spec(skills)!.options.filter((o) => o.problem)).toEqual([]);
      expect(s.analysis.specs.filter((x) => x.id.startsWith('dup:'))).toEqual([]);
    }
  });

  it('a skill picked before a feature gives it: another one in 2014, nothing to correct in either', async () => {
    const mercy = (ed: Ed, cls: string, sub: string) => sheet(ed, { classes: [[cls, 3, sub]], choices: { [`cls:${cls}:start:skills:skill:0`]: ['insight', 'stealth'], 'dup:skill:insight': ['arcana'] } });
    const old = await mercy('2014', 'Monk|PHB', 'Way of Mercy|TCE');
    expect(todos(old.s, 'cls:Monk|PHB:start:skills:skill:0')).toEqual([]);
    expect(old.spec('dup:skill:insight')?.optional).toBe(true);
    expect(old.s.skills.filter((x) => x.prof).map((x) => x.name)).toEqual(['arcana', 'insight', 'medicine', 'stealth']);
    const now = await mercy('2024', 'Monk|XPHB', 'Warrior of Mercy|XPHB');
    expect(todos(now.s, 'cls:Monk|XPHB:start:skills:skill:0')).toEqual([]);
    expect(now.spec('dup:skill:insight')).toBeUndefined();
  });

  it("a replacement can't be a skill you have or pick elsewhere", async () => {
    const skills = 'cls:Fighter|PHB:start:skills:skill:0';
    const o: Setup = { classes: [['Fighter|PHB', 1]], species: 'Half-Orc|PHB', background: 'Soldier|PHB', choices: { 'dup:skill:intimidation': ['perception'] } };
    const { spec } = await sheet('2014', o);
    expect(open(spec(skills))).not.toContain('perception');
    expect(open(spec('dup:skill:intimidation'))).not.toContain('athletics');
  });

  it('Arcane Archer with Arcana and Nature: any other skill', async () => {
    const id = 'cls:Fighter|PHB:L3:Arcane Archer Lore:fd:skills:skill:0';
    const archer: Setup['classes'][number] = ['Fighter|PHB', 3, 'Arcane Archer|XGE'];
    const one = await sheet('2014', { classes: [archer], background: 'Sage|PHB' });
    expect([open(one.spec(id)), one.spec(`${id}:instead`)]).toEqual([['nature'], undefined]);
    // Nature as well, from a cleric level; perception from being a wood elf
    const s = await sheet('2014', { classes: [['Cleric|PHB', 1, 'Nature Domain|PHB'], archer], background: 'Sage|PHB', species: 'Elf|PHB', variant: 'Wood|PHB', choices: { 'cls:Cleric|PHB:L1:Acolyte of Nature:fd:skills:skill:0': ['nature'] } });
    expect(open(s.spec(id))).toEqual([]);
    expect(todos(s.s, id)).toEqual([]);
    expect(s.spec(`${id}:instead`)?.count).toBe(1);
    expect(open(s.spec(`${id}:instead`))).toContain('stealth');
    expect(open(s.spec(`${id}:instead`))).not.toContain('perception');
    expect(todos(s.s, `${id}:instead`).length).toBe(1);
  });

  it('Blessings of Knowledge: a skill you already had is doubled, and another takes its place', async () => {
    const id = 'cls:Cleric|PHB:L1:Blessings of Knowledge:fd:skills:skill:0';
    const o: Setup = { classes: [['Cleric|PHB', 1, 'Knowledge Domain|PHB']], background: 'Sage|PHB' };
    const start = { 'cls:Cleric|PHB:start:skills:skill:0': ['religion', 'insight'] };
    const none = await sheet('2014', { ...o, choices: start });
    expect(open(none.spec(id))).toEqual(['arcana', 'history', 'nature', 'religion']);
    expect(none.spec(`${id}:instead`)).toBeUndefined();
    const one = await sheet('2014', { ...o, choices: { ...start, [id]: ['arcana', 'nature'], [`${id}:instead`]: ['stealth'] } });
    expect(todos(one.s, id)).toEqual([]);
    expect(one.spec(`${id}:instead`)?.count).toBe(1);
    expect(one.s.skills.filter((x) => x.expertise).map((x) => x.name)).toEqual(['arcana', 'nature']);
    expect(one.s.skills.filter((x) => x.prof).map((x) => x.name)).toEqual(['arcana', 'history', 'insight', 'nature', 'religion', 'stealth']);
  });
});
