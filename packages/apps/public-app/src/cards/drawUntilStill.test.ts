import { describe, expect, it } from 'vitest';
import { drawUntilStill } from './drawUntilStill';

describe('drawUntilStill', () => {
  it('redraws until a draw matches the one before it', async () => {
    const looks = ['blank', 'photo', 'photo', 'never reached'];
    let draws = 0;
    await drawUntilStill(() => looks[draws++], { waitMs: 0 });
    expect(draws).toBe(3);
  });

  it('stops after its tries when the draws never settle', async () => {
    let draws = 0;
    await drawUntilStill(() => String(draws++), { tries: 5, waitMs: 0 });
    expect(draws).toBe(5);
  });
});
