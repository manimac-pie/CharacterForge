/* What the app gives a spellcaster, against the tables printed in the books. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { stripTags } from '../data/tags';
import { type Any, refOf } from '../data/util';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { CORE_SOURCES, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

type Ed = '2014' | '2024';
const MORE: Record<Ed, string[]> = { '2014': ['XGE', 'TCE', 'SCAG', 'FTD', 'VRGR', 'EGW', 'GGR', 'MOT', 'ERLW', 'SCC'], '2024': ['EFA', 'FRHoF'] };

async function sheet(ed: Ed, classes: [string, number, string?][], choices: Record<string, string[]> = {}) {
  const settings = { ...defaultSettings(ed), sources: [...CORE_SOURCES[ed], ...MORE[ed]] };
  const c = newCharacter(settings);
  c.classes = classes.map(([ref, , subclass]) => ({ ref, ...(subclass ? { subclass } : {}) }));
  c.levels = classes.flatMap(([cls, n]) => Array.from({ length: n }, () => ({ cls })));
  c.choices = choices;
  const view = makeView(await realData(), settings);
  return { view, s: derive(c, view) };
}

const run = process.env.INTEGRATION ? describe : describe.skip;

run('spell tables', () => {
  it('cantrips, spells and slots of every class at every level', async () => {
    let rows = 0;
    for (const ed of ['2014', '2024'] as const) {
      const { view } = await sheet(ed, []);
      for (const cls of view.classes.filter((c) => c.casterProgression && !/Sidekick/.test(c.name)))
        for (let l = 1; l <= 20; l++) {
          const { s } = await sheet(ed, [[refOf(cls), l]]);
          const asked = (id: string) => s.analysis.specs.find((x) => x.id === `spells:${refOf(cls)}:${id}`)?.count ?? 0;
          // Magical Secrets (2014 Bard) are spells known you choose on their own.
          const secrets = s.analysis.specs.filter((x) => x.id.startsWith(`spells:${refOf(cls)}:class:known:`)).reduce((n, x) => n + x.count, 0);
          const at = `${ed} ${cls.name} ${l}`;
          for (const g of cls.classTableGroups as Any[]) {
            if (g.rowsSpellProgression) expect(s.slots.slice(0, g.rowsSpellProgression[l - 1].length), `${at} slots`).toEqual(g.rowsSpellProgression[l - 1]);
            (g.colLabels ?? []).forEach((label: string, i: number) => {
              const n = Number(g.rows?.[l - 1]?.[i]);
              if (/^Cantrips/.test(stripTags(label))) expect(asked('cantrips'), `${at} cantrips`).toBe(n);
              // A Wizard prepares from the spellbook, which is empty here.
              if (/^(Prepared Spells|Spells Known)$/.test(stripTags(label)) && cls.name !== 'Wizard') expect(asked('prepared') + asked('known') + secrets, `${at} spells`).toBe(n);
              if (stripTags(label) === 'Spell Slots') expect(s.pact?.count, `${at} pact slots`).toBe(n);
            });
          }
          rows++;
        }
    }
    expect(rows).toBeGreaterThan(300);
  }, 60000);

  it('every subclass gives the spells in its table, at the level it says', async () => {
    let tables = 0;
    for (const ed of ['2014', '2024'] as const) {
      const { view } = await sheet(ed, []);
      for (const cls of view.classes)
        for (const sub of view.subclassesOf(cls)) {
          // 2014 patrons and lands: a table of spell levels to choose from, and one table per land.
          if (cls.edition !== 'one' && (cls.name === 'Warlock' || sub.additionalSpells?.length !== 1)) continue;
          if (sub.additionalSpells?.length !== 1) continue;
          const { s: full } = await sheet(ed, [[refOf(cls), 20, refOf(sub)]]);
          const rows: { level: number; spells: string[] }[] = [];
          const walk = (n: any): void => {
            if (Array.isArray(n)) return n.forEach(walk);
            if (!n || typeof n !== 'object') return;
            if (n.type === 'table' && /spells/i.test(JSON.stringify(n.colLabels ?? [])))
              for (const r of n.rows ?? []) {
                const spells = [...JSON.stringify(r).matchAll(/\{@spell ([^}|]+)/g)].map((m) => m[1].toLowerCase());
                const level = parseInt(stripTags(String((r.row ?? r)[0])));
                if (level && spells.length) rows.push({ level, spells });
              }
            Object.values(n).forEach(walk);
          };
          full.analysis.grants.features.filter((f) => f.source.startsWith(`${sub.shortName} `) || f.source.startsWith(`${sub.name} `)).forEach((f) => walk(f.entries));
          if (!rows.length) continue;
          tables++;
          for (const { level } of rows)
            for (const l of [level - 1, level]) {
              const { s } = await sheet(ed, [[refOf(cls), l, refOf(sub)]]);
              const has = new Set(s.alwaysSpells.map((a) => a.spell.name.toLowerCase()));
              for (const r of rows) for (const n of r.spells) expect(has.has(n) || r.level > l, `${ed} ${sub.name} ${l}: has ${n}`).toBe(true);
              for (const r of rows) for (const n of r.spells) expect(has.has(n) && r.level > l && !rows.some((x) => x.level <= l && x.spells.includes(n)), `${ed} ${sub.name} ${l}: ${n} too early`).toBe(false);
            }
        }
    }
    expect(tables).toBeGreaterThan(35);
  }, 60000);

  it("a class that can't cast yet doesn't change the slots of one that can (2014)", async () => {
    const slots = async (...c: [string, number][]) => (await sheet('2014', c)).s.slots.filter(Boolean);
    expect(await slots(['Paladin|PHB', 1], ['Ranger|PHB', 5])).toEqual([4, 2]);
    expect(await slots(['Paladin|PHB', 2], ['Ranger|PHB', 5])).toEqual([4, 2]);
    expect(await slots(['Paladin|PHB', 3], ['Ranger|PHB', 3])).toEqual([3]);
  });
});

run('spells you can no longer have', () => {
  it('leave the sheet when you go down a level, and come back with it', async () => {
    const ref = 'Cleric|XPHB';
    const choices = { [`spells:${ref}:cantrips`]: ['Guidance|XPHB'], [`spells:${ref}:prepared`]: ['Shield of Faith|XPHB', 'Animate Dead|XPHB'] };
    const names = async (l: number) => (await sheet('2024', [[ref, l]], choices)).s.spellcasting[0].spells.map((x) => x.name);
    expect(await names(5)).toEqual(['Shield of Faith', 'Animate Dead']);
    expect(await names(1)).toEqual(['Shield of Faith']);
  });
});
