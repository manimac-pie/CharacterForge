// Lists class/subclass features whose book text suggests a sheet change but that have no
// structured Foundry data (candidates for a hand-written override table). Uses .cache/data.
import { readFileSync, readdirSync } from 'node:fs';
const dir = '.cache/data/class/';
const foundry = JSON.parse(readFileSync(dir + 'foundry.json', 'utf8'));
const key = (f) => [f.name, f.className, f.classSource, f.subclassShortName ?? '', f.subclassSource ?? '', f.level, f.source].join('|').toLowerCase();
const useful = (f) => f.entryData || (f.effects ?? []).some((e) => e.transfer === true && !e.disabled && !e.duration && (e.changes ?? []).some((c) => /movement|ac\.|hp\.|senses|traits\.(dr|di|ci)|abilities\.\w+\.value|init\.bonus/.test(c.key)));
const covered = new Set([...foundry.classFeature, ...foundry.subclassFeature].filter(useful).map(key));
// Keys from the hand-written override table (src/rules/featureEffects.ts)
const ovSrc = readFileSync('src/rules/featureEffects.ts', 'utf8');
const overrides = new Set([...ovSrc.matchAll(/^\s*'([^']+)': \{/gm)].map((m) => m[1]));
const ovKey = (f) => (f.subclassShortName ? [f.name, f.className, f.subclassShortName, f.subclassSource, f.level, f.source] : [f.name, f.className, f.level, f.source]).join('|').toLowerCase();
const RE = /(proficiency with|gain proficiency|Hit Point maximum increases|hit point maximum increases|Armor Class|AC equals|Speed increases|speed increases|walking speed|Resistance to|resistance to|immune to|Darkvision|darkvision)/;
let total = 0, cov = 0;
const gaps = [];
for (const f of readdirSync(dir).filter((x) => x.startsWith('class-'))) {
  const j = JSON.parse(readFileSync(dir + f, 'utf8'));
  for (const feat of [...(j.classFeature ?? []), ...(j.subclassFeature ?? [])]) {
    if (!['PHB', 'XPHB', 'XGE', 'TCE'].includes(feat.source)) continue;
    const text = JSON.stringify(feat.entries ?? '');
    if (!RE.test(text)) continue;
    total++;
    if (covered.has(key(feat)) || overrides.has(ovKey(feat))) cov++;
    else gaps.push(`${feat.className} ${feat.subclassShortName ? feat.subclassShortName + ' ' : ''}${feat.level}: ${feat.name} [${feat.source}]`);
  }
}
console.log(`Features whose text mentions a sheet change (PHB/XPHB/XGE/TCE): ${total}; with structured data or an override: ${cov}; gaps: ${gaps.length}`);
if (process.argv[2] === '--list') console.log(gaps.join('\n'));
