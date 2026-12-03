/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import type { DataView } from '../data/view';
import type { Any } from '../data/util';

export interface ArtRef {
  url: string;
  credit?: string;
}

export function imageUrl(view: DataView, href: Any | undefined): string | undefined {
  if (!href) return undefined;
  if (href.type === 'internal' && href.path) return view.settings.imageUrl.replace(/\/+$/, '') + '/' + href.path;
  if (href.type === 'external' && href.url) return href.url;
  return undefined;
}

/** First fluff image for a race/background/class (falls back to the base race for subraces/lineages). */
export function fluffArt(view: DataView, kind: 'race' | 'background' | 'class', e?: Any): ArtRef | undefined {
  const f = view.fluffOf(kind, e);
  const img = f?.images?.[0];
  const url = imageUrl(view, img?.href);
  return url ? { url, credit: img?.credit } : undefined;
}

export function pathArt(view: DataView, path: string, credit?: string): ArtRef {
  return { url: view.settings.imageUrl.replace(/\/+$/, '') + '/' + path, credit };
}

interface Props {
  art?: ArtRef;
  show: boolean;
  mono?: string;
  className?: string;
  fade?: boolean;
  credit?: boolean;
  children?: React.ReactNode;
}

export function Art({ art, show, mono, className = '', fade, credit, children }: Props) {
  const [broken, setBroken] = useState<string | null>(null);
  const ok = show && art?.url && broken !== art.url;
  return (
    <div className={`art ${fade ? 'fade' : ''} ${ok ? '' : 'noimg'} ${className}`}>
      {ok ? <img src={art!.url} alt="" loading="lazy" onError={() => setBroken(art!.url)} /> : <span className="mono">{mono}</span>}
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
