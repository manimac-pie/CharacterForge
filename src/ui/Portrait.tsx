import { type CSSProperties, useRef } from 'react';
import type { DataView } from '../data/view';
import { loadPortrait } from '../io/portrait';
import type { Character } from '../model/character';
import type { Sheet } from '../rules/derive';
import { Art, fluffArt, initials } from './Art';
import { useApp } from './context';

/** Where a face is in the 2024 species pictures, which show several people: centre across, centre down, and how much of the width to show. */
const FACES: Record<string, [x: number, y: number, w: number]> = {
  Aasimar: [0.585, 0.37, 0.22],
  Dragonborn: [0.805, 0.3, 0.25],
  Dwarf: [0.375, 0.55, 0.22],
  Elf: [0.325, 0.39, 0.17],
  Gnome: [0.862, 0.17, 0.17],
  Goliath: [0.225, 0.22, 0.24],
  Halfling: [0.25, 0.33, 0.23],
  Human: [0.605, 0.27, 0.2],
  Orc: [0.665, 0.29, 0.18],
  Tiefling: [0.505, 0.19, 0.22],
};

/** The character's own picture, or a face from their species' artwork, cut to a hexagon. */
export function Portrait({ char, view, sheet, showArt }: { char: Character; view: DataView; sheet: Sheet; showArt: boolean }) {
  const own = char.details.portrait;
  const { species, speciesBase } = sheet.analysis;
  const art = own ? { url: own } : (fluffArt(view, 'race', species) ?? fluffArt(view, 'race', speciesBase));
  const face = own ? undefined : FACES[/races\/XPHB\/([A-Za-z]+)\.webp/.exec(art?.url ?? '')?.[1] ?? ''];
  const style = face && ({ '--fx': face[0], '--fy': face[1], '--fw': face[2] } as CSSProperties);
  return <Art art={art} show={!!own || showArt} mono={initials(char.details.name) || '?'} className={`face ${own ? 'own' : ''} ${face ? 'crop' : ''}`} style={style} />;
}

export function PortraitArt() {
  const { char, view, sheet, ui } = useApp();
  return <Portrait char={char} view={view} sheet={sheet} showArt={ui.showArt} />;
}

/** "Upload portrait" / "Change portrait". */
export function PortraitButton() {
  const { char, setChar } = useApp();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="link change" onClick={() => input.current?.click()}>
        {char.details.portrait ? 'Change portrait' : 'Upload portrait'}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const url = await loadPortrait(f);
          setChar((c) => ({ ...c, details: { ...c.details, portrait: url } }));
          e.target.value = '';
        }}
      />
    </>
  );
}
