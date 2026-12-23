import { createStageKit } from './stage-kit';

describe('createStageKit', () => {
  it('gives High everything: bloom, the detailed car, and light on the car that follows a new wall colour', () => {
    expect(createStageKit('high', false)).toEqual({
      bloom: true,
      paintedGlow: false,
      car: 'hero',
      relightEveryMs: 250,
    });
  });

  it('gives Low what a weak phone can draw: no bloom, a painted glow instead, the lighter car', () => {
    expect(createStageKit('low', false)).toEqual({
      bloom: false,
      paintedGlow: true,
      car: 'lite',
      relightEveryMs: null,
    });
  });

  it('paints a glow on the lamps exactly when there is no bloom to make one', () => {
    for (const level of ['high', 'medium', 'low'] as const) {
      const kit = createStageKit(level, false);

      expect(kit.paintedGlow, level).toBe(!kit.bloom);
    }
  });

  it('gives Medium the same as High on a computer: only its pixels are fewer', () => {
    expect(createStageKit('medium', false)).toEqual(createStageKit('high', false));
  });

  it('gives Medium the lighter car on a touch device, and light on it that follows only at the end', () => {
    expect(createStageKit('medium', true)).toEqual({
      bloom: true,
      paintedGlow: false,
      car: 'lite',
      relightEveryMs: null,
    });
  });

  it('gives High and Low the same on every device', () => {
    expect(createStageKit('high', true)).toEqual(createStageKit('high', false));
    expect(createStageKit('low', true)).toEqual(createStageKit('low', false));
  });
});
