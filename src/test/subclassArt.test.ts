import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { defaultSettings } from '../model/settings';
import { fluffArt } from '../ui/Art';
import { subclassPic } from '../ui/subclassArt';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('subclass art', () => {
  it('finds a picture for every 2024 Paladin oath, and none for a 2014 subclass without one', async () => {
    const view = makeView(await realData(), defaultSettings('2024'));
    const oaths = view.subclassesOf(view.findClass('Paladin|XPHB')).filter((s) => s.source === 'XPHB');
    expect(oaths).toHaveLength(4);
    for (const s of oaths) expect(fluffArt(view, 'subclass', s)?.url, s.name).toMatch(/classes\/XPHB\/.+ Paladin\.webp$/);
    expect(fluffArt(view, 'subclass', { name: 'Way of Shadow', source: 'PHB' })).toBeUndefined();
  });

  it('fills in for 2014 subclasses without a picture of their own', async () => {
    const view = makeView(await realData(), defaultSettings('2014'));
    const pic = (cls: string, short: string, source: string) => {
      const c = view.findClass(`${cls}|PHB`)!;
      return subclassPic(view, c, c.subclasses.find((s: { shortName: string; source: string }) => s.shortName === short && s.source === source));
    };
    // Xanathar's group picture, then the 2024 reprint's picture (under its new name), then the class's.
    expect(pic('Fighter', 'Samurai', 'XGE')?.art.url).toMatch(/classes\/XGE\/Fighter\.webp$/);
    expect(pic('Fighter', 'Samurai', 'XGE')?.pos).not.toBe(pic('Fighter', 'Cavalier', 'XGE')?.pos);
    expect(pic('Wizard', 'Abjuration', 'PHB')?.art.url).toMatch(/classes\/XPHB\/Abjurer Wizard\.webp$/);
    expect(pic('Wizard', 'Abjuration', 'PHB')?.generic).toBeUndefined();
    expect(pic('Cleric', 'Tempest', 'PHB')?.generic).toBe(true);
  });
});
