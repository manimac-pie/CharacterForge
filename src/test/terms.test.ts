import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { defaultSettings } from '../model/settings';
import { termEntity } from '../ui/terms';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('linked words in book text', () => {
  it('find the rule, condition, action or spell they name', async () => {
    const view = makeView(await realData(), defaultSettings('2024'));
    expect(termEntity(view, { tag: 'variantrule', name: 'Short Rest', source: 'XPHB' })?.page).toBe(373);
    // No book given means the 2014 Player's Handbook, as in 5etools.
    expect(termEntity(view, { tag: 'condition', name: 'Prone' })?.source).toBe('PHB');
    expect(termEntity(view, { tag: 'condition', name: 'Prone', source: 'XPHB' })?.source).toBe('XPHB');
    expect(termEntity(view, { tag: 'action', name: 'Magic', source: 'XPHB' })?.entries.length).toBeGreaterThan(0);
    expect(termEntity(view, { tag: 'spell', name: 'Fireball', source: 'XPHB' })?.level).toBe(3);
    // Links with nothing to show stay plain text.
    expect(termEntity(view, { tag: 'creature', name: 'Goblin' })).toBeUndefined();
  });
});
