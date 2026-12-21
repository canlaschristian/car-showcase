import {
  Box3,
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Triangle,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { ACCENT_BRIGHTNESS, AccentLight } from './accent-light';

/** A car of 1.8 m by 4.5 m, a little off the middle of its bay, as its model stands before it is put there. */
function car(): Group {
  const body = new Mesh(new BoxGeometry(1.8, 1.2, 4.5), new MeshStandardMaterial());
  body.position.set(0, 0.6, 0.1);
  return new Group().add(body);
}

/** The area of a shape lying on the floor, in square metres. */
function areaOf(mesh: Mesh): number {
  const positions = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex()!;
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  let area = 0;
  for (let first = 0; first < index.count; first += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(positions, index.getX(first + k)));
    area += new Triangle(...corners).getArea();
  }
  return area;
}

const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);

/**
 * The colour of the outline on the screen inside the hall: what its shader draws, times the exposure there of 2,
 * through the NEUTRAL tone mapping of Three.js (Khronos PBR Neutral). Edge on the graphics card showed the same
 * colours: amber came out as #FAB881 at the brightness 1 and as #FED2B4 at 2.6.
 */
function onScreenInside(accent: AccentLight): Color {
  const brightness = accent.mesh.material.uniforms['brightness'].value as number;
  const exposed = accent.color.toArray().map((channel) => channel * brightness * 2);
  const lowest = Math.min(...exposed);
  const offset = lowest < 0.08 ? lowest - 6.25 * lowest * lowest : 0.04;
  const shifted = exposed.map((channel) => channel - offset);
  const peak = Math.max(...shifted);
  const start = 0.76;
  const knee = 1 - start;
  const newPeak = peak < start ? peak : 1 - (knee * knee) / (peak + knee - start);
  // Brightness above the knee is pressed together, and the brightest colours drift towards white.
  const towardsWhite = peak < start ? 0 : 1 - 1 / (0.15 * (peak - newPeak) + 1);
  const [r, g, b] = shifted.map((channel) => {
    const pressed = (channel * newPeak) / peak;
    return pressed + towardsWhite * (newPeak - pressed);
  });
  return new Color(r, g, b);
}

/** How far apart two colours are on the screen: the largest difference in red, green or blue, in steps of 0 to 255. */
function stepsApart(one: Color, other: Color): number {
  const [a, b] = [one, other].map((color) => {
    const { r, g, b } = color.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
    return [r, g, b].map((channel) => Math.round(channel * 255));
  });
  return Math.max(...a.map((channel, k) => Math.abs(channel - b[k])));
}

describe('the accent light', () => {
  it('lies on the floor around the car as a strip 4 cm wide, half a metre longer and wider than the car', () => {
    const accent = new AccentLight();

    accent.fit(car());

    const { mesh } = accent;
    mesh.updateMatrixWorld();
    const box = new Box3().setFromObject(mesh);
    // 25 cm around the car to the middle of the strip, and 2 cm more to its outer edge.
    expect(round(box.min.toArray())).toEqual([-1.17, 0.012, -2.42]);
    expect(round(box.max.toArray())).toEqual([1.17, 0.012, 2.62]);
    // As long as the middle of the strip, a rectangle of 2.3 m by 5 m with corners of 30 cm, times its width.
    expect(areaOf(mesh)).toBeCloseTo((2 * (2.3 + 5) + (2 * Math.PI - 8) * 0.3) * 0.04, 2);
  });

  it('glows in the colour that the car gives it, white at first', () => {
    const { mesh, color } = new AccentLight();

    expect(mesh.name).toBe('Accent_Glow');
    expect(mesh.material.name).toBe('Accent_Glow');
    expect(color.getHexString()).toBe('ffffff');
    // The shader reads the colour itself, so a colour that glides there shows at once.
    expect(mesh.material.uniforms['color'].value).toBe(color);
    expect(mesh.material.uniforms['brightness'].value).toBe(ACCENT_BRIGHTNESS);
  });

  it('glows as brightly as an option says, as the intensity of a light, and the shader reads it at once', () => {
    const accent = new AccentLight();

    const before = accent.glow.intensity;
    accent.glow.intensity = 0.5;

    expect(before).toBe(ACCENT_BRIGHTNESS);
    expect(accent.glow.intensity).toBe(0.5);
    expect(accent.mesh.material.uniforms['brightness'].value).toBe(0.5);
  });

  it('shows amber and blue inside the hall in the colours of their swatches, not as pale tints of white', () => {
    const accent = new AccentLight();

    for (const swatch of ['#FFB066', '#6FB7FF']) {
      accent.color.set(swatch);
      // At most an eighth of the way from black to white, in each of red, green and blue.
      expect(stepsApart(onScreenInside(accent), new Color(swatch)), swatch).toBeLessThanOrEqual(32);
    }
  });

  it('lies above the contact shadow, which would otherwise darken it', () => {
    const accent = new AccentLight();

    accent.fit(car());

    expect(accent.mesh.position.y).toBeGreaterThan(0.01);
    expect(accent.mesh.material.depthWrite).toBe(true);
  });

  it('fits itself to another model of the car, and frees the shape that it had', () => {
    const accent = new AccentLight();
    accent.fit(car());
    const before = accent.mesh.geometry;
    let freed = false;
    before.addEventListener('dispose', () => (freed = true));
    const longer = car();
    longer.scale.set(1, 1, 1.2);

    accent.fit(longer);

    expect(freed).toBe(true);
    expect(accent.mesh.geometry).not.toBe(before);
    expect(new Box3().setFromObject(accent.mesh).max.z).toBeGreaterThan(2.62);
  });

  it('frees its shape and its material', () => {
    const accent = new AccentLight();
    accent.fit(car());
    const freed: string[] = [];
    accent.mesh.geometry.addEventListener('dispose', () => freed.push('shape'));
    accent.mesh.material.addEventListener('dispose', () => freed.push('material'));

    accent.dispose();

    expect(freed.sort()).toEqual(['material', 'shape']);
  });
});
