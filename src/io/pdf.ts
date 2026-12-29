/* eslint-disable @typescript-eslint/no-explicit-any */
import { PDFArray, PDFDict, PDFDocument, type PDFFont, PDFHexString, PDFName, type PDFPage, PDFRawStream, PDFString, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import type { DataView } from '../data/view';
import { ABILITIES, ABILITY_NAMES, type Ability, type Any, SKILLS, refOf, signed, titleCase } from '../data/util';
import type { Character } from '../model/character';
import { defaultSettings } from '../model/settings';
import { carryLine } from '../rules/carry';
import { type Sheet, featureLabel } from '../rules/derive';
import { shortNames } from '../rules/speciesUnlocks';
import { addBooklet } from './booklet';
import { ABILITY_FIELDS, COINS, COMBAT, HEADER, PDF_TEMPLATE, PORTRAIT_BUTTON, SAVE_FIELDS, SKILLS_KEY, SKILL_FIELDS, SPELL_HEADER, SPELL_LEVELS, TEXT_BLOCKS, WEAPON_ROWS } from './fieldMap';
import { ImportError, characterToJson, parseCharacter } from './json';
import { dataUrlToBytes } from './portrait';
import { CABIN, type FontFiles, loadFonts } from './pdfFonts';
import { drawKey, fillCircle, keepCirclesEmpty } from './pdfMarks';
import { addReferencePages } from './pdfReference';
import { MARGIN, drawnSize, lineHeight, makeRoom } from './pdfRoom';
import { pdfSafe } from './pdfText';
import { blocksText, carriedMasteries, entriesToBlocks } from './reference';
import { type Tracker, drawTrackers, trackersHeight, trackersOf } from './pdfTrackers';

const ATTACHMENT_NAME = 'character.json';
const INFO_KEY = 'CharacterForgeData';

export { pdfSafe };

/** Largest font size (4.5–8pt) at which the wrapped text fits the box. */
export function fitFontSize(font: PDFFont, text: string, width: number, height: number, max = 8, min = 4.5): number {
  for (let size = max; size > min; size -= 0.5) if (textHeight(font, text, width, size) <= height) return size;
  return min;
}

/** How high the wrapped text is at this font size. */
function textHeight(font: PDFFont, text: string, width: number, size: number, leading = 1.35): number {
  let lines = 0;
  for (const para of text.split('\n')) {
    let line = '';
    lines++;
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, drawnSize(size)) > width && line) {
        lines++;
        line = word;
      } else line = next;
    }
  }
  return lines * lineHeight(size, leading);
}

/**
 * How the Features & Traits box is shared: what's counted in play on top, with empty lines for what's gained later, and the
 * names under it. Everything gets the largest size at which it fits, with fewer empty lines when it's tight; what doesn't
 * fit even at the smallest goes to the second page.
 */
export function shareBox(trackers: Tracker[], blocks: string[], width: number, height: number, bold: PDFFont, font: PDFFont) {
  const list = [...trackers];
  const text = [...blocks];
  const later: string[] = [];
  const rule = 6;
  const top = (size: number, spare: number) => trackersHeight(list, spare, width, bold, font, size) + rule;
  const room = (size: number, spare: number) => top(size, spare) + (text.length ? textHeight(font, pdfSafe(text.join('\n\n')), width - MARGIN, size, 1.2) + MARGIN : 0) <= height;
  for (;;) {
    for (const [spare, least] of [[3, 7], [2, 7], [1, 6]]) for (let size = 8; size >= least; size -= 0.25) if (room(size, spare)) return { size, spare, trackers: list, text, later, below: top(size, spare) };
    // The longest lists of names first: their text is in the features & spells booklet anyway.
    if (text.length > 1) later.unshift(text.pop()!);
    else if (list.length) {
      const t = list.pop()!;
      later.unshift(`${t.name}: ${[t.boxes && `${t.boxes}x`, t.small].filter(Boolean).join(', ')}`);
    } else return { size: 6, spare: 0, trackers: list, text, later, below: 0 };
  }
}

/** The mastery properties of the weapons you carry: each on a line with what it does ("Topple (Quarterstaff). If you hit…"), and all of them in one line. */
export function masteryLines(sheet: Pick<Sheet, 'masteries'>): { full: string[]; short: string } {
  const list = carriedMasteries(sheet);
  return {
    full: list.map((m, i) => `${i ? '' : 'Weapon Mastery: '}${m.mastery} (${m.weapons.join(', ')}). ${blocksText(entriesToBlocks(m.entries))}`),
    short: `Weapon Mastery: ${list.flatMap((m) => m.weapons.map((w) => `${w} (${m.mastery})`)).join(', ')}`,
  };
}

async function fetchTemplate(): Promise<ArrayBuffer> {
  const res = await fetch(`${import.meta.env.BASE_URL}${PDF_TEMPLATE}`);
  if (!res.ok) throw new Error('Could not load the character sheet template.');
  return res.arrayBuffer();
}

/** The character sheet, filled in. */
export async function exportPdf(char: Character, sheet: Sheet, template?: ArrayBuffer): Promise<Uint8Array> {
  const doc = await PDFDocument.load(template ?? (await fetchTemplate()));
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const text = (name: string, v: string | number | undefined, given?: number) => {
    try {
      const field = form.getTextField(name);
      const value = pdfSafe(String(v ?? ''));
      field.setText(value);
      if (field.isMultiline() && value) {
        const widgets = field.acroField.getWidgets();
        const rect = widgets[0]?.getRectangle();
        if (rect) {
          const size = given ?? fitFontSize(font, value, rect.width - MARGIN, rect.height - MARGIN);
          // The sheet's fields have no font size of their own (setFontSize() would throw), so write the DA directly.
          const da = `/Helv ${size} Tf 0 g`;
          field.acroField.setDefaultAppearance(da);
          for (const w of widgets) w.setDefaultAppearance(da);
        }
      }
    } catch {
      /* field missing in template */
    }
  };
  const check = (name: string, on: boolean) => {
    try {
      const cb = form.getCheckBox(name);
      if (on) cb.check();
      else cb.uncheck();
    } catch {
      /* ignore */
    }
  };
  const d = char.details;
  keepCirclesEmpty(doc, form);

  // Header
  text(HEADER.name, d.name);
  text(HEADER.name2, d.name);
  text(HEADER.classLevel, sheet.classLine);
  text(HEADER.background, sheet.backgroundLine);
  text(HEADER.playerName, d.playerName);
  text(HEADER.race, sheet.speciesLine);
  text(HEADER.alignment, d.alignment);
  text(HEADER.xp, d.xp);

  // Abilities, saves, skills
  const proficient = (name: string, on: boolean, expertise = false) => {
    check(name, on);
    try {
      fillCircle(doc, form.getCheckBox(name), expertise);
    } catch {
      /* field missing in template */
    }
  };
  for (const ab of ABILITIES) {
    text(ABILITY_FIELDS[ab].score, sheet.abilities[ab].score);
    text(ABILITY_FIELDS[ab].mod, signed(sheet.abilities[ab].mod));
    text(SAVE_FIELDS[ab].value, signed(sheet.saves[ab].value));
    proficient(SAVE_FIELDS[ab].check, sheet.saves[ab].prof);
  }
  for (const s of sheet.skills) {
    const f = SKILL_FIELDS[s.name];
    if (!f) continue;
    text(f.value, signed(s.value));
    proficient(f.check, s.prof, s.expertise);
  }
  drawKey(doc.getPage(0), font, SKILLS_KEY.x, SKILLS_KEY.y);

  // Combat
  text(COMBAT.profBonus, signed(sheet.profBonus));
  text(COMBAT.ac, sheet.ac);
  text(COMBAT.initiative, signed(sheet.initiative));
  // The box is small: other speeds (climb, swim…) are written under Features & Traits.
  text(COMBAT.speed, sheet.speed.split(',')[0].replace(' ft', ''));
  text(COMBAT.hpMax, sheet.hpMax);
  // Current HP is left blank for players to track themselves.
  text(COMBAT.hdTotal, sheet.hitDice);
  text(COMBAT.hd, sheet.hitDice);
  text(COMBAT.passive, sheet.passivePerception);

  // Attacks
  sheet.attacks.slice(0, 3).forEach((a, i) => {
    text(WEAPON_ROWS[i].name, a.name);
    text(WEAPON_ROWS[i].bonus, a.bonus);
    text(WEAPON_ROWS[i].damage, a.damage);
  });
  const attackLines: string[] = [];
  for (const a of sheet.attacks.slice(3)) attackLines.push(`${a.name}: ${a.bonus}, ${a.damage}${a.notes ? ` (${a.notes})` : ''}`);
  for (const a of sheet.attacks.slice(0, 3)) if (a.notes) attackLines.push(`${a.name}: ${a.notes}`);
  if (sheet.pact) attackLines.push(`Pact Magic: ${sheet.pact.count} slot${sheet.pact.count > 1 ? 's' : ''} of level ${sheet.pact.level} (short rest)`);
  for (const sc of sheet.spellcasting) attackLines.push(`${sc.name} spells: DC ${sc.dc}, attack ${signed(sc.attack)} (${sc.ability.toUpperCase()})`);
  text(TEXT_BLOCKS.attacks, attackLines.join('\n'));

  // Proficiencies & languages
  const p = sheet.profs;
  text(
    TEXT_BLOCKS.proficiencies,
    [
      p.armor.length ? `Armor: ${p.armor.join(', ')}` : '',
      p.weapons.length ? `Weapons: ${p.weapons.join(', ')}` : '',
      sheet.masteries.length ? `Weapon Mastery: ${sheet.masteries.map((m) => `${m.weaponName} (${m.mastery})`).join(', ')}` : '',
      p.tools.length ? `Tools: ${p.tools.join(', ')}` : '',
      p.languages.length ? `Languages: ${p.languages.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
  );

  // Equipment & coins
  text(TEXT_BLOCKS.equipment, sheet.inventory.map((i) => (i.qty > 1 ? `${i.name} (${i.qty})` : i.name)).concat(`Carrying ${carryLine(sheet.carry)}`).join('\n'));
  for (const [k, f] of Object.entries(COINS)) {
    const v = sheet.coins[k as keyof typeof COINS];
    if (v) text(f, v);
  }

  // Personality
  text(TEXT_BLOCKS.personality, d.personality);
  text(TEXT_BLOCKS.ideals, d.ideals);
  text(TEXT_BLOCKS.bonds, d.bonds);
  text(TEXT_BLOCKS.flaws, d.flaws);

  // Features & Traits: what's counted in play first (Lay on Hands, Channel Divinity, Luck Points), then every name
  const traitLines: string[] = [];
  const groups = new Map<string, string[]>();
  for (const f of sheet.features) {
    if (f.source === 'Feat') continue;
    const key = /^\D+ \d+$/.test(f.source) ? f.source.replace(/ \d+$/, '') : f.source;
    groups.set(key, [...(groups.get(key) ?? []), featureLabel(sheet, f)]);
  }
  traitLines.push([sheet.darkvision ? `Darkvision ${sheet.darkvision} ft.` : '', ...sheet.senses.map((x) => `${x}.`), `Size: ${sheet.size}.`, sheet.speed.includes(',') ? `Speed: ${sheet.speed}.` : ''].filter(Boolean).join(' '));
  const { resist, immune, conditionImmune } = sheet.defenses;
  const defenses = [resist.length && `Resistances: ${resist.join(', ')}`, immune.length && `Immunities: ${immune.join(', ')}`, conditionImmune.length && `Condition immunities: ${conditionImmune.join(', ')}`].filter(Boolean);
  if (defenses.length) traitLines.push(defenses.join('\n'));
  if (sheet.feats.length) traitLines.push(`Feats: ${sheet.feats.map((f) => f.name).join(', ')}`);
  // Weapon mastery with what it does when there's room, otherwise which weapon has which.
  const mastery = masteryLines(sheet);
  const masteryAt = traitLines.length;
  for (const [k, names] of groups) {
    traitLines.push(`${k}: ${shortNames(names).join(', ')}`);
    // Species spells that come later, in short: "Fiendish Legacy (Infernal): Hellish Rebuke (once per Long Rest without a spell slot)"
    if (k === 'Species') for (const l of sheet.speciesNotes.spellLines) traitLines.push(`${l.trait}: ${l.text}`);
  }
  const page2: string[] = [];
  try {
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const widget = form.getTextField(TEXT_BLOCKS.features).acroField.getWidgets()[0];
    const r = widget.getRectangle();
    const share = (lines: string[]) => shareBox(trackersOf(sheet), lines, r.width - 4, r.height - 2, bold, font);
    const withMastery = (lines: string[]) => traitLines.toSpliced(masteryAt, 0, ...(lines.length ? [lines.join('\n')] : []));
    let box = share(withMastery(mastery.full));
    const short = mastery.full.length > 0 && (box.later.length > 0 || box.size < 6.5);
    if (short) box = share(withMastery([mastery.short]));
    if (box.below) {
      const page = doc.getPage(0);
      drawTrackers(page, form, box.trackers, box.spare, { x: r.x + 1, y: r.y + r.height - 1, width: r.width - 4 }, bold, font, box.size);
      widget.setRectangle({ ...r, height: r.height - box.below });
    }
    text(TEXT_BLOCKS.features, box.text.join('\n\n'), box.size);
    page2.push(...box.later, ...(short ? [mastery.full.join('\n')] : []));
  } catch {
    // A template without this box
  }

  // Details page
  text(TEXT_BLOCKS.age, d.age);
  text(TEXT_BLOCKS.height, d.height);
  text(TEXT_BLOCKS.weight, d.weight);
  text(TEXT_BLOCKS.eyes, d.eyes);
  text(TEXT_BLOCKS.skin, d.skin);
  text(TEXT_BLOCKS.hair, d.hair);
  text(TEXT_BLOCKS.allies, d.allies);
  text(TEXT_BLOCKS.faction, d.faction);
  text(TEXT_BLOCKS.backstory, d.backstory);
  text(TEXT_BLOCKS.treasure, d.notes);

  // Spells
  if (sheet.spellcasting.length || sheet.alwaysSpells.length) {
    const sc = sheet.spellcasting;
    text(SPELL_HEADER.className, sc.map((c) => c.name).join(' / ') || 'Innate');
    text(SPELL_HEADER.ability, sc.map((c) => c.ability.toUpperCase()).join(' / '));
    text(SPELL_HEADER.dc, sc.map((c) => c.dc).join(' / '));
    text(SPELL_HEADER.attack, sc.map((c) => signed(c.attack)).join(' / '));
    const multi = sc.length > 1;
    const byLevel = new Map<number, { name: string; prepared: boolean }[]>();
    const add = (s: Any, prepared: boolean, tag?: string) => {
      const list = byLevel.get(s.level) ?? [];
      const existing = list.find((x) => x.name === s.name || x.name.startsWith(`${s.name} (`));
      if (existing) {
        existing.prepared ||= prepared;
        return;
      }
      list.push({ name: tag ? `${s.name} (${tag})` : s.name, prepared });
      byLevel.set(s.level, list);
    };
    for (const c of sc) {
      const tag = multi ? c.name.slice(0, 3) : undefined;
      c.cantrips.forEach((s) => add(s, true, tag));
      c.spells.forEach((s) => add(s, c.prepared.has(refOf(s)), tag));
    }
    for (const a of sheet.alwaysSpells) add(a.spell, true, a.note === 'innate' ? 'innate' : undefined);
    const overflow: string[] = [];
    for (let lvl = 0; lvl <= 9; lvl++) {
      const slots = SPELL_LEVELS[lvl];
      const list = byLevel.get(lvl) ?? [];
      list.forEach((s, i) => {
        if (i < slots.spells.length) {
          text(slots.spells[i], s.name);
          if (slots.prepared[i]) check(slots.prepared[i], s.prepared);
        } else overflow.push(`${s.name} (${lvl === 0 ? 'cantrip' : `level ${lvl}`})`);
      });
      if (lvl > 0 && slots.total) {
        const n = sheet.slots[lvl - 1] + (sheet.pact?.level === lvl ? sheet.pact.count : 0);
        if (n) text(slots.total, n);
      }
    }
    if (overflow.length) page2.push(`More spells: ${overflow.join(', ')}`);
  }
  text(TEXT_BLOCKS.moreFeatures, page2.join('\n\n'));

  // Portrait
  if (d.portrait) {
    try {
      const img = await doc.embedJpg(dataUrlToBytes(d.portrait));
      form.getButton(PORTRAIT_BUTTON).setImage(img);
    } catch {
      /* ignore */
    }
  }

  await embedCharacter(doc, char, sheet);
  form.updateFieldAppearances(font);
  makeRoom(form, font);
  return doc.save();
}

/** A PDF of its own next to the sheet: what matters in play of features, traits and feats, and the full text of spells. */
async function detailsPdf(char: Character, sheet: Sheet, template: ArrayBuffer | undefined, addPages: (doc: PDFDocument, sheetPages: PDFPage[]) => Promise<unknown>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const pages = (await PDFDocument.load(template ?? (await fetchTemplate()))).getPages();
  // Only the sheet's artwork is used; its form fields would be copied along with it.
  for (const p of pages) p.node.delete(PDFName.of('Annots'));
  await addPages(doc, pages);
  if (!doc.getPageCount()) throw new Error('There are no features or spells to show yet.');
  await embedCharacter(doc, char, sheet, 'features & spells');
  return doc.save();
}

/** Features & spells on full pages, the size of the sheet. */
export const exportFullPages = (char: Character, sheet: Sheet, template?: ArrayBuffer) => detailsPdf(char, sheet, template, (doc, pages) => addReferencePages(doc, pages, sheet, char));

/** Features & spells as a booklet to print and fold. */
export const exportBooklet = (char: Character, sheet: Sheet, template?: ArrayBuffer, fontFiles?: FontFiles) =>
  detailsPdf(char, sheet, template, async (doc, pages) => addBooklet(doc, pages, await loadFonts(doc, CABIN, fontFiles), sheet, char));

/** Puts the full character inside the PDF, so re-uploading it restores every choice. */
export async function embedCharacter(doc: PDFDocument, char: Character, sheet: Sheet, part?: string) {
  const json = characterToJson(char, sheet);
  await doc.attach(new TextEncoder().encode(json), ATTACHMENT_NAME, {
    mimeType: 'application/json',
    description: 'Character Forge character data',
    creationDate: new Date(),
    modificationDate: new Date(),
  });
  try {
    // A second copy for readers that drop attachments. Written as hex, uploaded homebrew would add about twice its size, so it's left out here.
    const lean = char.settings.homebrewFiles ? characterToJson({ ...char, settings: { ...char.settings, homebrewFiles: undefined } }, sheet) : json;
    (doc as any).getInfoDict().set(PDFName.of(INFO_KEY), PDFHexString.fromText(lean));
  } catch {
    /* ignore */
  }
  doc.setTitle([char.details.name || 'D&D Character', part].filter(Boolean).join(': '));
  doc.setSubject(`D&D 5e ${part ?? 'character sheet'} made with Character Forge`);
  doc.setCreator('Character Forge');
}

function readAttachments(doc: PDFDocument): { name: string; data: Uint8Array }[] {
  const out: { name: string; data: Uint8Array }[] = [];
  const names = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const ef = names?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  const walk = (node: PDFDict) => {
    const arr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
    if (arr) {
      for (let i = 0; i + 1 < arr.size(); i += 2) {
        const nm = arr.lookup(i);
        const spec = arr.lookup(i + 1);
        if (!(spec instanceof PDFDict)) continue;
        const efd = spec.lookupMaybe(PDFName.of('EF'), PDFDict);
        const stream = efd?.lookup(PDFName.of('F'));
        if (stream instanceof PDFRawStream) {
          const name = nm instanceof PDFString || nm instanceof PDFHexString ? nm.decodeText() : '';
          out.push({ name, data: decodePDFRawStream(stream).decode() });
        }
      }
    }
    const kids = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
    if (kids) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i, PDFDict));
  };
  if (ef) walk(ef);
  return out;
}

export interface PdfImportResult {
  char: Character;
  /** True when the character was rebuilt from form fields only (no embedded data). */
  fromFields: boolean;
  notes: string[];
}

export async function importPdf(bytes: ArrayBuffer, view: DataView): Promise<PdfImportResult> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    throw new ImportError('That PDF could not be read.');
  }
  // 1) Embedded attachment
  const att = readAttachments(doc).find((a) => a.name === ATTACHMENT_NAME);
  if (att) return { char: parseCharacter(JSON.parse(new TextDecoder().decode(att.data))), fromFields: false, notes: [] };
  // 2) Info dictionary copy
  try {
    const v = (doc as any).getInfoDict().lookup(PDFName.of(INFO_KEY));
    if (v instanceof PDFHexString || v instanceof PDFString) return { char: parseCharacter(JSON.parse(v.decodeText())), fromFields: false, notes: [] };
  } catch {
    /* fall through */
  }
  // 3) Best effort from form fields
  return fromFormFields(doc, view);
}

function fromFormFields(doc: PDFDocument, view: DataView): PdfImportResult {
  let form;
  try {
    form = doc.getForm();
  } catch {
    throw new ImportError('This PDF has no character data or form fields.');
  }
  const get = (name: string): string => {
    try {
      return form.getTextField(name).getText() ?? '';
    } catch {
      return '';
    }
  };
  const notes: string[] = ['This PDF has no Character Forge data inside, so it was rebuilt from the sheet fields. Please review every step.'];
  const settings = { ...defaultSettings(view.settings.edition), sources: view.settings.sources };
  const char: Character = {
    ...parseCharacter({ app: 'dnd-character-creator', schemaVersion: 1, settings }),
  };
  const d = char.details;
  d.name = get(HEADER.name) || get(HEADER.name2);
  d.playerName = get(HEADER.playerName);
  d.alignment = get(HEADER.alignment);
  d.xp = get(HEADER.xp);
  d.personality = get(TEXT_BLOCKS.personality);
  d.ideals = get(TEXT_BLOCKS.ideals);
  d.bonds = get(TEXT_BLOCKS.bonds);
  d.flaws = get(TEXT_BLOCKS.flaws);
  d.age = get(TEXT_BLOCKS.age);
  d.height = get(TEXT_BLOCKS.height);
  d.weight = get(TEXT_BLOCKS.weight);
  d.eyes = get(TEXT_BLOCKS.eyes);
  d.skin = get(TEXT_BLOCKS.skin);
  d.hair = get(TEXT_BLOCKS.hair);
  d.allies = get(TEXT_BLOCKS.allies);
  d.faction = get(TEXT_BLOCKS.faction);
  d.backstory = get(TEXT_BLOCKS.backstory);
  d.notes = get(TEXT_BLOCKS.treasure);

  // Species / background by name
  const byName = (list: Any[], name: string) => {
    const n = name.trim().toLowerCase();
    if (!n) return undefined;
    return list.find((e) => e.name.toLowerCase() === n) ?? list.find((e) => n.startsWith(e.name.toLowerCase()));
  };
  const raceText = get(HEADER.race);
  const race = byName(view.races, raceText.replace(/\(.*\)/, ''));
  if (race) char.species = refOf(race);
  else if (raceText) notes.push(`Species "${raceText}" was not found; please choose it again.`);
  const bgText = get(HEADER.background);
  const bg = byName(view.backgrounds, bgText);
  if (bg) char.background = refOf(bg);
  else if (bgText) notes.push(`Background "${bgText}" was not found; please choose it again.`);

  // Classes: "Wizard 3 (Evoker) / Fighter 2" or "Fighter 5"
  const clsText = get(HEADER.classLevel);
  for (const part of clsText.split(/[/,]/)) {
    const m = /([A-Za-z' ]+?)\s+(\d+)/.exec(part);
    if (!m) continue;
    const cls = byName(view.classes, m[1]);
    if (!cls) {
      notes.push(`Class "${m[1].trim()}" was not found.`);
      continue;
    }
    const ref = refOf(cls);
    const sub = /\(([^)]+)\)/.exec(part)?.[1];
    const subE = sub ? view.subclassesOf(cls).find((s) => [s.name, s.shortName].some((n) => n?.toLowerCase() === sub.toLowerCase())) : undefined;
    char.classes.push({ ref, subclass: subE ? `${subE.name}|${subE.source}` : undefined });
    for (let i = 0; i < Math.min(20, Number(m[2])); i++) char.levels.push({ cls: ref });
  }

  // Ability scores: stored as totals; the app subtracts known bonuses after import.
  char.abilities.method = 'manual';
  char.settings = { ...char.settings, abilityMethod: 'manual' };
  for (const ab of ABILITIES) {
    const v = Number(get(ABILITY_FIELDS[ab].score));
    if (v) char.abilities.base[ab as Ability] = v;
  }

  // Spells by name → all caster lists (unused keys are ignored by the rules engine)
  const spellNames = Object.values(SPELL_LEVELS)
    .flatMap((l) => l.spells.map(get))
    .map((s) => s.replace(/\s*\(.*\)$/, '').trim())
    .filter(Boolean);
  const spells = spellNames.map((n) => view.spells.find((s) => s.name.toLowerCase() === n.toLowerCase())).filter(Boolean) as Any[];
  for (const p of char.classes) {
    const cantrips = spells.filter((s) => s.level === 0).map(refOf);
    const leveled = spells.filter((s) => s.level > 0).map(refOf);
    char.choices[`spells:${p.ref}:cantrips`] = cantrips;
    char.choices[`spells:${p.ref}:known`] = leveled;
    char.choices[`spells:${p.ref}:book`] = leveled;
    char.choices[`spells:${p.ref}:prepared`] = leveled;
  }

  // Equipment lines → extra items
  const eq = get(TEXT_BLOCKS.equipment);
  char.equipment.extra = eq
    .split(/\n|,/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(.*?)\s*\((\d+)\)$/.exec(line);
      const name = m ? m[1] : line;
      const lc = name.toLowerCase();
      // Magic items too, and ones made from a variant ("+1 Longsword") from any of the books in use.
      const it = [...view.items, ...view.magicItems].find((i) => i.name.toLowerCase() === lc) ?? [...new Set(view.magicVariants.map((v) => v.source))].map((src) => view.findItem(`${name}|${src}`)).find(Boolean);
      return { name, ref: it ? refOf(it) : undefined, qty: m ? Number(m[2]) : 1 };
    });
  for (const [k, f] of Object.entries(COINS)) char.equipment.coins[k as keyof typeof COINS] = Number(get(f)) || 0;

  const skillsMarked = SKILLS.filter((s) => {
    try {
      return form.getCheckBox(SKILL_FIELDS[s.name].check).isChecked();
    } catch {
      return false;
    }
  }).map((s) => titleCase(s.name));
  if (skillsMarked.length) notes.push(`Skills marked on the sheet: ${skillsMarked.join(', ')}. Pick them again in the wizard.`);
  notes.push(`Ability scores were taken from the sheet (${ABILITIES.map((a) => `${ABILITY_NAMES[a].slice(0, 3)} ${char.abilities.base[a]}`).join(', ')}).`);
  return { char, fromFields: true, notes };
}
