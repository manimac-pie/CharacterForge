import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { defaultSettings } from '../model/settings';
import { fluffArt } from '../ui/Art';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('subclass art', () => {
  it('finds a picture for every 2024 Paladin oath, and none for a 2014 subclass without one', async () => {
    const view = makeView(await realData(), defaultSettings('2024'));
    const oaths = view.subclassesOf(view.findClass('Paladin|XPHB')).filter((s) => s.source === 'XPHB');
    expect(oaths).toHaveLength(4);
    for (const s of oaths) expect(fluffArt(view, 'subclass', s)?.url, s.name).toMatch(/classes\/XPHB\/.+ Paladin\.webp$/);
    expect(fluffArt(view, 'subclass', { name: 'Way of Shadow', source: 'PHB' })).toBeUndefined();
  });
});
