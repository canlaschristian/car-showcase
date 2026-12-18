import { AdditiveBlending, BoxGeometry, FrontSide, Mesh, Vector3 } from 'three';
import { paintedGlow } from './glow';
import { HALL } from './layers';
import { LightBank } from './lights';

const strips = () => new LightBank([new Mesh(new BoxGeometry(16, 0.07, 0.07))], 3.2, 'Strips');
/** A hall that runs from the doors along -Z. */
const intoTheHall = new Vector3(0, 0, -1);

describe('paintedGlow', () => {
  it('draws the lamps a second time, from the same shape: no new memory, and a lamp that is off has none', () => {
    const bank = strips();

    const glow = paintedGlow(bank, intoTheHall);

    expect(glow.geometry).toBe(bank.mesh.geometry);
    // The brightness of each lamp is the colour of its corners.
    expect(glow.material.vertexColors).toBe(true);
    expect(glow.name).toBe('Strips_Glow');
  });

  it('adds light to the picture: it darkens nothing, covers nothing and is hidden by what stands in front', () => {
    const { material } = paintedGlow(strips(), intoTheHall);

    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.depthTest).toBe(true);
  });

  it('widens the lamps across the hall only: along it, the glow would only reach into the rib', () => {
    const { material } = paintedGlow(strips(), new Vector3(0, 0, -2));

    expect(material.uniforms['along'].value.toArray()).toEqual([0, 0, -1]);
    expect(material.vertexShader).toContain('normal - dot(normal, along) * along');
  });

  it('shows the side that faces the visitor, like every other surface', () => {
    expect(paintedGlow(strips(), intoTheHall).material.side).toBe(FrontSide);
  });

  it('stays out of the mirror image and out of the picture that lights the hall', () => {
    const glow = paintedGlow(strips(), intoTheHall);

    expect(glow.layers.mask).toBe(1 << HALL);
  });

  it('is hidden until it is asked for', () => {
    expect(paintedGlow(strips(), intoTheHall).visible).toBe(false);
  });
});
