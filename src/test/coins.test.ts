import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive, startingCoins } from '../rules/derive';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('coins', () => {
  it('total the starting equipment and what the player changes', async () => {
    const settings = defaultSettings('2024');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.background = 'Acolyte|XPHB';
    c.classes = [{ ref: 'Wizard|XPHB' }];
    c.levels = [{ cls: 'Wizard|XPHB' }];
    c.choices['equip:class:0'] = ['A'];
    c.choices['equip:bg:0'] = ['A'];
    const start = derive(c, view);
    expect(start.coins).toEqual(startingCoins(start.analysis.gear.cp));
    expect(start.coins.gp).toBeGreaterThan(0);
    // Typing 3 GP in the box keeps the difference: spent gold is less than the starting amount.
    c.equipment.coins.gp = 3 - start.coins.gp;
    expect(derive(c, view).coins.gp).toBe(3);
    c.equipment.coins.gp = -1000;
    expect(derive(c, view).coins.gp).toBe(0);
  });
});
