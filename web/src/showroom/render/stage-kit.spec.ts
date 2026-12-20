import { createStageKit } from './stage-kit';

describe('createStageKit', () => {
  it('gives High everything: bloom, the detailed car, and light on the car that follows a new wall colour', () => {
    expect(createStageKit('high')).toEqual({
      bloom: true,
      paintedGlow: false,
      car: 'hero',
      relightEveryMs: 250,
    });
  });

  it('gives Low what a weak phone can draw: no bloom, a painted glow instead, the lighter car', () => {
    expect(createStageKit('low')).toEqual({
      bloom: false,
      paintedGlow: true,
      car: 'lite',
      relightEveryMs: null,
    });
  });

  it('paints a glow on the lamps exactly when there is no bloom to make one', () => {
    for (const level of ['high', 'medium', 'low'] as const) {
      const kit = createStageKit(level);

      expect(kit.paintedGlow, level).toBe(!kit.bloom);
    }
  });

  it('treats Medium like High until milestone 10', () => {
    expect(createStageKit('medium')).toEqual(createStageKit('high'));
  });
});
