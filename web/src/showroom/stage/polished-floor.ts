import { Vector2 } from 'three';

/**
 * The shader of the floor, for Three.js's Reflector (Appendix B of PLAN.md). `tDiffuse` is the mirror image:
 * the hall drawn a second time, from below the floor. The farther a point of the floor is from the camera,
 * the more blurred the mirror image is there. It takes the blur from the smaller copies of the picture that
 * the graphics card keeps (mipmaps): each of the two nearest copies is sampled on its own grid of pixels, and
 * the two results are mixed. Every simpler way left a pattern: ladders, a weave or swirls.
 *
 * The usual last lines of a Three.js shader, tone mapping and colour space, are missing on purpose: the last
 * pass of the picture does that work for everything at once.
 */
export const POLISHED_FLOOR = {
  name: 'PolishedFloor',
  uniforms: {
    /** The colour of the floor itself, without what it mirrors. */
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    /** 1 draws the joints between the slabs, 0 leaves them out: a floor that only adds its mirror image has none. */
    joints: { value: 1 },
    /** The slabs are squares of this size, in metres. */
    slab: { value: 4 },
    /** A joint runs through this point. With 2 m across, no joint runs under the middle of the hall. */
    jointAt: { value: new Vector2(2, 0) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;

    void main() {
      vUv = textureMatrix * vec4(position, 1.);
      vec4 world = modelMatrix * vec4(position, 1.);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float joints;
    uniform float slab;
    uniform vec2 jointAt;
    varying vec4 vUv;
    varying vec3 vWorld;

    /** The width of a joint between two slabs, in metres. */
    const float JOINT = .015;

    vec4 cubic(float v) {
      vec4 n = vec4(1., 2., 3., 4.) - v;
      vec4 s = n * n * n;
      float x = s.x, y = s.y - 4. * s.x, z = s.z - 4. * s.y + 6. * s.x;
      return vec4(x, y, z, 6. - x - y - z) / 6.;
    }

    /** The mirror image at one level of blur, smoothed over four samples on that level's own grid. */
    vec3 oneLevel(vec2 uv, float lod) {
      vec2 size = vec2(textureSize(tDiffuse, int(lod)));
      uv = uv * size - .5;
      vec2 f = fract(uv);
      uv -= f;
      vec4 xc = cubic(f.x), yc = cubic(f.y), c = uv.xxyy + vec2(-.5, 1.5).xyxy;
      vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw), o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
      vec3 a = textureLod(tDiffuse, o.xz, lod).rgb, b = textureLod(tDiffuse, o.yz, lod).rgb;
      vec3 d = textureLod(tDiffuse, o.xw, lod).rgb, e = textureLod(tDiffuse, o.yw, lod).rgb;
      float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
      return mix(mix(e, d, sx), mix(b, a, sx), sy);
    }

    /** The mirror image, blurred more the farther away the point is. */
    vec3 mirrored(vec2 uv, float metresAway) {
      float lod = clamp(2. + metresAway * .04, 0., 5.);
      return mix(oneLevel(uv, floor(lod)), oneLevel(uv, ceil(lod)), fract(lod));
    }

    /**
     * 1 on a joint, 0 on a slab. A joint far away is thinner than a pixel: it then darkens a wider strip a
     * little instead of flickering.
     */
    float joint(vec2 place) {
      vec2 fromJoint = abs(fract((place - jointAt) / slab + .5) - .5) * slab;
      vec2 pixel = max(fwidth(place), vec2(1e-4));
      vec2 line = (1. - smoothstep(-pixel, pixel, fromJoint - JOINT * .5)) * min(vec2(1.), JOINT / pixel);
      return max(line.x, line.y);
    }

    void main() {
      vec3 toCamera = cameraPosition - vWorld;
      float metresAway = length(toCamera);
      vec3 V = toCamera / metresAway;
      float onJoint = joints * joint(vWorld.xz);
      // A floor mirrors more when it is seen at a flat angle.
      vec3 mirror = mirrored(vUv.xy / vUv.w, metresAway) * .62 * (.22 + .78 * pow(1. - V.y, 3.));
      gl_FragColor = vec4(color * (1. - .6 * onJoint) + mirror * (1. - .5 * onJoint), 1.);
    }
  `,
};
