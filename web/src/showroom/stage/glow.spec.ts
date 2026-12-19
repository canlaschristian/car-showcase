import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  FrontSide,
  Mesh,
  PlaneGeometry,
  Triangle,
  Vector3,
} from 'three';
import { paintedGlow } from './glow';
import { LightBank } from './lights';

// "+ 0" turns the -0 that rounding can give into 0.
const round = (numbers: number[]) => numbers.map((number) => Math.round(number * 1000) / 1000 + 0);

/**
 * Two of the long lamps of the hall: flat, 0.14 m wide and 3.94 m long along the hall, facing down from 8.3 m,
 * one on each side of the middle. The second is half as bright as the first.
 */
function longLamps(): LightBank {
  const lamps = [-3.6, 3.6].map((x) => {
    const lamp = new Mesh(new PlaneGeometry(0.14, 3.94));
    // A plane faces +Z. Turned a quarter about X it faces down, and its length runs along the hall.
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(x, 8.3, -20);
    return lamp;
  });
  return new LightBank(lamps, [2.2, 1.1], 'Lamps');
}

describe('paintedGlow', () => {
  it('draws each lamp once more with a rim around it, all in one mesh: 8 corners and 10 triangles a lamp', () => {
    const glow = paintedGlow(longLamps());

    expect(glow.name).toBe('Lamps_Glow');
    expect(glow.geometry.getAttribute('position').count).toBe(16);
    expect(glow.geometry.getIndex()?.count).toBe(60);
  });

  it('lies in the plane of each lamp, and reaches 0.12 m beyond it on every side, as far as bloom', () => {
    const { geometry } = paintedGlow(longLamps());

    const box = new Box3().setFromBufferAttribute(
      geometry.getAttribute('position') as BufferAttribute,
    );
    expect(round(box.min.toArray())).toEqual([-3.79, 8.3, -22.09]);
    expect(round(box.max.toArray())).toEqual([3.79, 8.3, -17.91]);
  });

  it('glows around a lens only where its light goes, as the lamp does: each corner has the beam of its lamp', () => {
    const lamps = longLamps();
    const glow = paintedGlow(lamps);
    const axes = glow.geometry.getAttribute('lampAxis');
    const centres = glow.geometry.getAttribute('lampCentre');

    expect(glow.material.vertexShader).toContain('vLevel = color.r * lampBeam()');
    // The 8 corners of the second lamp carry its middle, where its beam starts.
    expect(round(new Vector3().fromBufferAttribute(centres, 8 + 3).toArray())).toEqual(
      round(lamps.beamOf(1).centre.toArray()),
    );
    expect(axes.count).toBe(16);
  });

  it('fades from the edge of the lamp, at full strength, to nothing at the edge of the rim', () => {
    const { geometry } = paintedGlow(longLamps());
    const places = geometry.getAttribute('position');
    const reach = geometry.getAttribute('reach');

    // The first lamp hangs at x -3.6 and z -20, 0.07 m to each side and 1.97 m to each end.
    const beyond = Array.from({ length: 8 }, (_, corner) => {
      const at = new Vector3().fromBufferAttribute(places, corner);
      return Math.max(Math.abs(at.x + 3.6) - 0.07, Math.abs(at.z + 20) - 1.97);
    });
    const reaches = Array.from({ length: 8 }, (_, corner) => reach.getX(corner));
    expect(round(beyond)).toEqual(reaches.map((out) => out * 0.12));
    expect([...new Set(reaches)].sort()).toEqual([0, 1]);
  });

  it('faces the way its lamp faces, so that it shows only where the lamp shows', () => {
    const { geometry } = paintedGlow(longLamps());
    const order = geometry.getIndex()!;
    const places = geometry.getAttribute('position');
    const triangle = new Triangle();
    const facing = new Vector3();

    for (let first = 0; first < order.count; first += 3) {
      triangle.setFromAttributeAndIndices(
        places,
        order.getX(first),
        order.getX(first + 1),
        order.getX(first + 2),
      );
      expect(round(triangle.getNormal(facing).toArray())).toEqual([0, -1, 0]);
    }
  });

  it('carries the brightness of each lamp, and a lamp that is off has none', () => {
    const lamps = longLamps();
    const glow = paintedGlow(lamps);
    const colours = glow.geometry.getAttribute('color');
    // Eight corners of three numbers each.
    const levelOf = (lamp: number) => [
      ...new Set(Array.from(colours.array.slice(lamp * 24, lamp * 24 + 24))),
    ];
    expect([levelOf(0), levelOf(1)]).toEqual([[1], [0.5]]);

    lamps.set(0, 0);

    expect([levelOf(0), levelOf(1)]).toEqual([[0], [0.5]]);
    expect(glow.material.vertexColors).toBe(true);
  });

  it('adds light to the picture: it darkens nothing, covers nothing and is hidden by what stands in front', () => {
    const { material } = paintedGlow(longLamps());

    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.depthTest).toBe(true);
  });

  it('is drawn in front of its lamp, in whose plane it lies, instead of flickering against it', () => {
    const { material } = paintedGlow(longLamps());

    // Towards the camera in the depth test, without moving a corner.
    expect(material.polygonOffset).toBe(true);
    expect(material.polygonOffsetFactor).toBeLessThan(0);
    expect(material.polygonOffsetUnits).toBeLessThan(0);
  });

  it('shows the side that faces the visitor, like every other surface', () => {
    expect(paintedGlow(longLamps()).material.side).toBe(FrontSide);
  });

  it('is hidden until it is asked for', () => {
    expect(paintedGlow(longLamps()).visible).toBe(false);
  });
});
