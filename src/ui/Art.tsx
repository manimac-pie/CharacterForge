/* eslint-disable @typescript-eslint/no-explicit-any */
import { type CSSProperties, useState } from 'react';
import type { DataView } from '../data/view';
import type { Any } from '../data/util';

export interface ArtRef {
  url: string;
  credit?: string;
}

export function imageUrl(view: DataView, href: Any | undefined): string | undefined {
  if (!href) return undefined;
  if (href.type === 'internal' && href.path) return view.imageUrl.replace(/\/+$/, '') + '/' + href.path;
  if (href.type === 'external' && href.url) return href.url;
  return undefined;
}

/** First fluff image for a race/background/class (falls back to the base race for subraces/lineages). */
export function fluffArt(view: DataView, kind: 'race' | 'background' | 'class' | 'subclass', e?: Any): ArtRef | undefined {
  const f = view.fluffOf(kind, e);
  const img = f?.images?.[0];
  const url = imageUrl(view, img?.href);
  return url ? { url, credit: img?.credit } : undefined;
}

export function pathArt(view: DataView, path: string, credit?: string): ArtRef {
  return { url: view.imageUrl.replace(/\/+$/, '') + '/' + path, credit };
}

// Whether a picture is cut out, torn along one side, or a full rectangle: its corners tell, once loaded.
const cornerCache = new Map<string, [number, number, number, number][]>();
/** The colour of a loaded picture's four corners (none if its host doesn't let pages read it). */
export function corners(img: HTMLImageElement, url: string): [number, number, number, number][] {
  const known = cornerCache.get(url);
  if (known) return known;
  let out: [number, number, number, number][] = [];
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    const w = img.naturalWidth - 2;
    const h = img.naturalHeight - 2;
    out = [[1, 1], [w, 1], [1, h], [w, h]].map(([u, v]) => {
      x.clearRect(0, 0, 1, 1);
      x.drawImage(img, u, v, 1, 1, 0, 0, 1, 1);
      return [...x.getImageData(0, 0, 1, 1).data] as [number, number, number, number];
    });
  } catch {
    // Shown as it is.
  }
  cornerCache.set(url, out);
  return out;
}
/** Only GitHub (the default) is known to let pages read pixels; asking other hosts could stop the picture loading. */
export const readable = (url: string) => url.startsWith('https://raw.githubusercontent.com/');

/** The part of a picture that's painted from edge to edge, as shares of its width and height: [left, top, right, bottom]. */
export type PaintedPart = [number, number, number, number];
const paintedCache = new Map<string, PaintedPart>();
export const paintedPartOf = (url: string) => paintedCache.get(url);
/** Finds the painted part of a loaded picture: many book pictures stand in a thin frame with nothing around it. */
export function paintedPart(img: HTMLImageElement, url: string): PaintedPart {
  let part: PaintedPart = [0, 0, 1, 1];
  try {
    const n = 100;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, n, n);
    const px = x.getImageData(0, 0, n, n).data;
    // A row or column counts once its middle stretch is painted almost throughout.
    const full = (at: (k: number) => number) => {
      let filled = 0;
      for (let k = 30; k < 80; k++) if (px[at(k) * 4 + 3] > 245) filled++;
      return filled > 46;
    };
    const ends = (test: (i: number) => boolean) => {
      let a = 0;
      let b = n - 1;
      while (a < 40 && !test(a)) a++;
      while (b > 60 && !test(b)) b--;
      return a < 40 && b > 60 ? [a, b + 1] : [0, n];
    };
    const [l, r] = ends((i) => full((k) => k * n + i));
    const [t, b] = ends((i) => full((k) => i * n + k));
    // A step further in where there is a frame, to leave its line out.
    const inset = (v: number, by: number) => (v > 0 && v < n ? v + by : v) / n;
    part = [inset(l, 3), inset(t, 3), inset(r, -3), inset(b, -3)];
  } catch {
    // Its host doesn't let pages read it: shown whole.
  }
  paintedCache.set(url, part);
  return part;
}

/** "solid": a rectangle that needs a painted edge; "half": straight along one side only; '' for a cut-out. */
const edgeOf = (px: [number, number, number, number][]) => {
  const n = px.filter((p) => p[3] > 250).length;
  return n > 2 ? 'solid' : n === 2 ? 'half' : '';
};

interface Props {
  art?: ArtRef;
  show: boolean;
  mono?: string;
  className?: string;
  fade?: boolean;
  credit?: boolean;
  style?: CSSProperties;
  children?: React.ReactNode;
}

export function Art({ art, show, mono, className = '', fade, credit, style, children }: Props) {
  const [broken, setBroken] = useState<string | null>(null);
  const [seen, setSeen] = useState<{ url: string; edge: string }>();
  const ok = show && art?.url && broken !== art.url;
  const known = art && cornerCache.get(art.url);
  const edge = !ok ? '' : known ? edgeOf(known) : seen?.url === art!.url ? seen.edge : '';
  return (
    <div className={`art ${fade ? 'fade' : ''} ${ok ? edge : 'noimg'} ${className}`} style={style}>
      {ok ? (
        <img
          key={art!.url}
          src={art!.url}
          alt=""
          loading="lazy"
          crossOrigin={readable(art!.url) ? 'anonymous' : undefined}
          onLoad={(e) => {
            const found = readable(art!.url) ? edgeOf(corners(e.currentTarget, art!.url)) : 'solid';
            if (found !== edge) setSeen({ url: art!.url, edge: found });
          }}
          onError={() => setBroken(art!.url)}
        />
      ) : (
        <span className="mono">{mono}</span>
      )}
      {ok && credit && art!.credit && <span className="credit">Art: {art!.credit}</span>}
      {children}
    </div>
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}
