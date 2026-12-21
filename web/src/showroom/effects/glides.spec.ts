import { Color } from 'three';
import { atOnce, Glides } from './glides';

const RED = new Color('#B5121B');
const WHITE = new Color('#F2F1EC');

describe('Glides', () => {
  it('takes a colour to its new value over 0.6 s, slowly at first and at the end', () => {
    const glides = new Glides();
    const paint = RED.clone();

    glides.color(paint, WHITE);
    glides.advance(150);
    const quarter = paint.r;
    glides.advance(150);
    const half = paint.r;

    // Halfway in time, halfway in colour. After a quarter of the time, less than a quarter of the way.
    expect(half).toBeCloseTo((RED.r + WHITE.r) / 2, 5);
    expect(quarter - RED.r).toBeLessThan((WHITE.r - RED.r) / 4);
    expect(glides.moving).toBe(true);
  });

  it('ends exactly on the new value, and then rests', () => {
    const glides = new Glides();
    const paint = RED.clone();

    glides.color(paint, WHITE);
    glides.advance(400);
    glides.advance(400);

    expect(paint.equals(WHITE)).toBe(true);
    expect(glides.moving).toBe(false);
  });

  it('starts from where the colour is when it is asked to go elsewhere on the way', () => {
    const glides = new Glides();
    const paint = RED.clone();
    glides.color(paint, WHITE);
    glides.advance(300);
    const between = paint.clone();

    glides.color(paint, RED);
    glides.advance(0);

    expect(paint.equals(between)).toBe(true);
    glides.advance(600);
    expect(paint.equals(RED)).toBe(true);
  });

  it('keeps going when it is asked again for the value it is heading to', () => {
    const glides = new Glides();
    const paint = RED.clone();
    glides.color(paint, WHITE);
    glides.advance(300);

    glides.color(paint, WHITE);
    glides.advance(300);

    expect(paint.equals(WHITE)).toBe(true);
  });

  it('has nothing to do for a colour that is there already', () => {
    const glides = new Glides();

    glides.color(RED.clone(), RED);

    expect(glides.moving).toBe(false);
  });

  it('moves several colours at the same time', () => {
    const glides = new Glides();
    const body = RED.clone();
    const callipers = WHITE.clone();

    glides.color(body, WHITE);
    glides.color(callipers, RED);
    glides.advance(600);

    expect([body.equals(WHITE), callipers.equals(RED)]).toEqual([true, true]);
  });

  describe('numbers', () => {
    it('takes a number to its new value over 0.6 s, as a colour', () => {
      const glides = new Glides();
      const paint = { roughness: 0.35 };

      glides.number(paint, 'roughness', 0.62);
      glides.advance(300);
      const halfway = paint.roughness;
      glides.advance(300);

      expect(halfway).toBeCloseTo((0.35 + 0.62) / 2, 5);
      expect(paint.roughness).toBe(0.62);
      expect(glides.moving).toBe(false);
    });

    it('starts from where the number is when it is asked to go elsewhere on the way', () => {
      const glides = new Glides();
      const lamp = { emissiveIntensity: 6 };
      glides.number(lamp, 'emissiveIntensity', 0);
      glides.advance(300);
      const between = lamp.emissiveIntensity;

      glides.number(lamp, 'emissiveIntensity', 6);
      glides.advance(0);

      expect(lamp.emissiveIntensity).toBe(between);
      glides.advance(600);
      expect(lamp.emissiveIntensity).toBe(6);
    });

    it('moves two numbers of one thing apart from each other', () => {
      const glides = new Glides();
      const paint = { roughness: 0.35, metalness: 0 };

      glides.number(paint, 'roughness', 0.4);
      glides.advance(300);
      glides.number(paint, 'metalness', 0.7);
      glides.advance(300);

      expect(paint.roughness).toBe(0.4);
      expect(paint.metalness).toBeCloseTo(0.35, 5);
      expect(glides.moving).toBe(true);
    });

    it('has nothing to do for a number that is there already', () => {
      const glides = new Glides();

      glides.number({ clearcoat: 1 }, 'clearcoat', 1);

      expect(glides.moving).toBe(false);
    });
  });
});

describe('atOnce', () => {
  it('sets the new value without a glide, for a car that has just come', () => {
    const paint = RED.clone();

    atOnce.color(paint, WHITE);

    expect(paint.equals(WHITE)).toBe(true);
  });

  it('sets a number without a glide too', () => {
    const paint = { roughness: 0.35 };

    atOnce.number(paint, 'roughness', 0.62);

    expect(paint.roughness).toBe(0.62);
  });
});
