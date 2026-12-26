import { type CSSProperties, useState } from 'react';
import { framedPart, framedPartOf, paintedPart, paintedPartOf, readable } from './Art';
import type { SubclassPic } from './subclassArt';

/** Width to height of the pictures seen so far, so one shown again is cropped right from the start. */
const ratios = new Map<string, number>();

/** A picture filling its place with the part that's painted, so torn edges and blank paper around it don't show. */
export function Pic({ pic, onFail }: { pic: SubclassPic; onFail?: () => void }) {
  const { url } = pic.art;
  const [, setLoaded] = useState<string>();
  const [l, t, r, b] = pic.part?.map((v) => v / 100) ?? (pic.face ? framedPartOf : paintedPartOf)(url) ?? [0, 0, 1, 1];
  const [x, y] = pic.face?.map((v) => v / 100) ?? (pic.pos ?? '50% 20%').split(' ').map((v) => parseFloat(v) / 100);
  const style = { '--l': l, '--t': t, '--w': r - l, '--h': b - t, '--x': x, '--y': y, '--ratio': ratios.get(url) ?? 0.75 } as CSSProperties;
  return (
    <span className={`scp-pic ${pic.generic ? 'generic' : ''} ${pic.face ? 'aimed' : ''}`} style={style} aria-hidden>
      <img
        key={url}
        src={url}
        alt=""
        crossOrigin={readable(url) ? 'anonymous' : undefined}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (readable(url) && !(pic.face ? framedPartOf : paintedPartOf)(url)) (pic.face ? framedPart : paintedPart)(img, url);
          ratios.set(url, img.naturalWidth / img.naturalHeight);
          setLoaded(url);
        }}
        onError={(e) => {
          e.currentTarget.style.visibility = 'hidden';
          onFail?.();
        }}
      />
    </span>
  );
}
