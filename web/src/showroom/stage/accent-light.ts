import { Box3, Color, Mesh, Object3D, Path, ShaderMaterial, Shape, ShapeGeometry } from 'three';

/**
 * How brightly it glows, where white is 1. Inside the hall the exposure of 2 doubles it, and the tone mapping still
 * shows amber and blue in the colours of their swatches. At 2.6, the plan's first number, it turned them into pale
 * tints of white. It stays below the bloom of the level High, which begins at twice white: the outline is a bright
 * line with sharp edges, in every colour.
 */
export const ACCENT_BRIGHTNESS = 1;
/** How far the middle of the strip lies from the car, all around: the outline is half a metre longer and wider. */
const AROUND_M = 0.25;
/** The width of the strip. */
const WIDTH_M = 0.04;
/** The radius of its corners, along the middle of the strip. */
const CORNER_M = 0.3;
/** Each quarter of a corner. */
const CORNER_STEPS = 12;
/** 2 mm above the contact shadow, which lies 1 cm above the floor and would otherwise darken it. */
const LIFT_M = 0.012;
const NAME = 'Accent_Glow';

const VERTEX = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** The last pass of the picture turns this light into the colours of the screen (appendix B of PLAN.md). */
const FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float brightness;

  void main() {
    gl_FragColor = vec4(color * brightness, 1.0);
  }
`;

/**
 * The accent light (section 2.4 of PLAN.md): a thin glowing outline on the floor around a car, 4 cm wide and half
 * a metre longer and wider than the car, with rounded corners. The engine makes it, and it stands in the bay, not
 * in the car, so that it casts no shadow. It glows in the colour that the car's options give it: white, amber or
 * blue.
 */
export class AccentLight {
  /** The colour of its option, white until the options say otherwise. Glides change it, and the shader reads it. */
  readonly color = new Color(1, 1, 1);
  /**
   * How brightly it glows, as the intensity of a light, for an option that dims it or turns it off. The shader
   * reads it, so a glide changes only this number.
   */
  readonly glow: { intensity: number };
  readonly mesh: Mesh<ShapeGeometry, ShaderMaterial>;

  constructor() {
    const brightness = { value: ACCENT_BRIGHTNESS };
    this.glow = {
      get intensity() {
        return brightness.value;
      },
      set intensity(intensity: number) {
        brightness.value = intensity;
      },
    };
    const material = new ShaderMaterial({
      name: NAME,
      uniforms: { color: { value: this.color }, brightness },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.mesh = new Mesh(new ShapeGeometry(new Shape()), material);
    this.mesh.name = NAME;
    // A shape lies in its own X and Y and faces +Z. Laid down, it faces up.
    this.mesh.rotation.x = -Math.PI / 2;
  }

  /**
   * Lays the outline around a model of the car. Measured before the model stands in its bay, the model has the
   * bay's directions, as the contact shadow measures it: the outline then stands in the bay.
   */
  fit(car: Object3D): void {
    const box = new Box3().setFromObject(car);
    this.mesh.geometry.dispose();
    this.mesh.geometry = outline(
      (box.max.x - box.min.x) / 2 + AROUND_M,
      (box.max.z - box.min.z) / 2 + AROUND_M,
    );
    this.mesh.position.set((box.min.x + box.max.x) / 2, LIFT_M, (box.min.z + box.max.z) / 2);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * A strip of WIDTH_M along a rectangle with rounded corners, given by half its sides along the middle of the
 * strip. In the X and Y of a shape: laid down, its Y runs along the bay's Z.
 */
function outline(halfX: number, halfY: number): ShapeGeometry {
  const edge = WIDTH_M / 2;
  const outer = rounded(new Shape(), halfX + edge, halfY + edge, CORNER_M + edge);
  outer.holes.push(rounded(new Path(), halfX - edge, halfY - edge, CORNER_M - edge));
  return new ShapeGeometry(outer, CORNER_STEPS);
}

function rounded<T extends Path>(path: T, halfX: number, halfY: number, radius: number): T {
  path.moveTo(-halfX + radius, -halfY);
  path.lineTo(halfX - radius, -halfY);
  path.absarc(halfX - radius, -halfY + radius, radius, -Math.PI / 2, 0, false);
  path.lineTo(halfX, halfY - radius);
  path.absarc(halfX - radius, halfY - radius, radius, 0, Math.PI / 2, false);
  path.lineTo(-halfX + radius, halfY);
  path.absarc(-halfX + radius, halfY - radius, radius, Math.PI / 2, Math.PI, false);
  path.lineTo(-halfX, -halfY + radius);
  path.absarc(-halfX + radius, -halfY + radius, radius, Math.PI, Math.PI * 1.5, false);
  return path;
}
