import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { classFeatureKey } from '../data/loader';
import { makeView } from '../data/view';
import { defaultSettings } from '../model/settings';
import { Entries } from '../ui/Entries';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('options named inside a feature show their book text', () => {
  const render = async (edition: '2014' | '2024', name: string, cls: string, level: number) => {
    const src = edition === '2024' ? 'XPHB' : 'PHB';
    const view = makeView(await realData(), defaultSettings(edition));
    const f = view.data.classFeatures.get(classFeatureKey(name, cls, src, level));
    return renderToStaticMarkup(createElement(Entries, { entries: f?.entries, view })).replace(/<[^>]+>/g, '');
  };

  it('Primal Order: Magician and Warden', async () => {
    const t = await render('2024', 'Primal Order', 'Druid', 1);
    expect(t).toMatch(/Magician\. .*extra cantrip/);
    expect(t).toMatch(/Warden\. .*Martial weapons and training with Medium armor/);
  });
  it('Divine Order, 2014 Pact Boon and the Paladin’s Blessed Warrior', async () => {
    expect(await render('2024', 'Divine Order', 'Cleric', 1)).toMatch(/Protector\. .*Thaumaturge\. /);
    expect(await render('2014', 'Pact Boon', 'Warlock', 3)).toMatch(/Pact of the Chain\. /);
    expect(await render('2024', 'Fighting Style', 'Paladin', 2)).toMatch(/Blessed Warrior\. .*cantrips/);
  });
});
