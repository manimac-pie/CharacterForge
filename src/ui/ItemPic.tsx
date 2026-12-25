import { type CSSProperties, type ReactNode, useState } from 'react';
import { type BookArt, COIN_BAG, STAND_INS } from '../data/itemArt';
import { isArmor, isShield } from '../data/itemCatalog';
import { isMundane } from '../data/magicItems';
import type { Any } from '../data/util';
import type { DataView } from '../data/view';
import { imageUrl } from './Art';
import { useApp } from './context';

interface Pic {
  url: string;
  /** Width over height. */
  ratio: number;
  /** The 2014 book's black-and-white drawings on white paper. */
  drawing: boolean;
}

const inBooks = (view: DataView, [path, ratio]: BookArt): Pic | undefined => {
  const url = imageUrl(view, { type: 'internal', path });
  return url ? { url, ratio, drawing: false } : undefined;
};

/** An item's picture: its own, else its newer printing's, else the ordinary item a magic one is made from, else a stand-in. */
export function itemPic(view: DataView, i: Any | undefined): Pic | undefined {
  if (!i) return undefined;
  const split = (ref: string) => ({ name: ref.split('|')[0], source: ref.split('|')[1] ?? 'PHB' });
  const reprints = (e: Any) => (e.reprintedAs ?? []).map((r: Any | string) => split(typeof r === 'string' ? r : r.uid));
  const base = i._base ? view.findItem(i._base) : undefined;
  const own = i._variant ? split(i._variant) : i;
  // "+1 Longsword" looks like a longsword; a Flame Tongue has its own picture.
  const plain = i._variant && !i._group && /^\+\d/.test(i.name);
  const mine = [own, ...reprints(i)];
  const made = base ? [base, ...reprints(base)] : [];
  const from = [...(plain ? [...made, ...mine] : [...mine, ...made]), ...(i.rarity && i.rarity !== 'none' ? [] : [{ name: i.name, source: 'PHB' }])];
  for (const e of from) {
    const img = view.fluffOf('item', e)?.images?.[0];
    const url = imageUrl(view, img?.href);
    if (url) return { url, ratio: img.width && img.height ? img.width / img.height : 1, drawing: /(^|\/)items\/PHB\//.test(img.href.path ?? '') };
  }
  const like = isMundane(i) && STAND_INS[String(i.name).toLowerCase()];
  return like ? inBooks(view, like) : undefined;
}

// Most pictures are cut out, but a few have a background. Their corners tell, once loaded.
const backdrops = new Map<string, '' | 'solid' | 'solid white'>();
function backdrop(img: HTMLImageElement): '' | 'solid' | 'solid white' {
  const known = backdrops.get(img.src);
  if (known !== undefined) return known;
  let out: '' | 'solid' | 'solid white' = '';
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    const w = img.naturalWidth - 2;
    const h = img.naturalHeight - 2;
    const corners = [[1, 1], [w, 1], [1, h], [w, h]].map(([u, v]) => {
      x.clearRect(0, 0, 1, 1);
      x.drawImage(img, u, v, 1, 1, 0, 0, 1, 1);
      return x.getImageData(0, 0, 1, 1).data;
    });
    if (corners.every((p) => p[3] > 250)) out = corners.every((p) => p[0] > 235 && p[1] > 235 && p[2] > 235) ? 'solid white' : 'solid';
  } catch {
    // The image host doesn't let pages read its pictures; show it as it is.
  }
  backdrops.set(img.src, out);
  return out;
}

interface Look {
  /** Turns long, thin items corner to corner so they fill a small square. Armor and shields stay upright. */
  tilt?: boolean;
  /** Shown when there is no picture. */
  fallback?: ReactNode;
}

/** The picture straight on the page. */
export function ItemPic({ item, tilt, ...look }: Look & { item: Any | undefined }) {
  const { view } = useApp();
  return <CutOut pic={itemPic(view, item)} tilt={tilt && !isArmor(item) && !isShield(item)} {...look} />;
}

export function CoinBag(look: Look) {
  const { view } = useApp();
  return <CutOut pic={inBooks(view, COIN_BAG)} {...look} />;
}

function CutOut({ pic, tilt, fallback = null }: Look & { pic: Pic | undefined }) {
  const { ui } = useApp();
  const [state, setState] = useState<{ url: string; cls: string }>();
  if (!pic || !ui.showArt) return fallback;
  const seen = state?.url === pic.url ? state.cls : '';
  if (seen === 'broken') return fallback;
  const { ratio } = pic;
  const shape = ratio > 1.5 ? 'wide' : ratio < 0.62 ? 'tall' : '';
  const style = { '--k': (1.41 / (1 + Math.min(ratio, 1 / ratio))).toFixed(2) } as CSSProperties;
  // Only GitHub (the default) is known to let pages read pixels; asking other hosts could stop the picture loading.
  const readable = pic.url.startsWith('https://raw.githubusercontent.com/');
  return (
    <span className={`ipic ${tilt ? 'tilt' : ''} ${shape} ${ratio > 2.4 ? 'long' : ''} ${pic.drawing ? 'drawing' : seen}`} style={style}>
      <img
        key={pic.url}
        src={pic.url}
        alt=""
        loading="lazy"
        crossOrigin={readable ? 'anonymous' : undefined}
        onLoad={(e) => {
          const cls = readable ? backdrop(e.currentTarget) : '';
          if (cls !== seen) setState({ url: pic.url, cls });
        }}
        onError={() => setState({ url: pic.url, cls: 'broken' })}
      />
    </span>
  );
}
