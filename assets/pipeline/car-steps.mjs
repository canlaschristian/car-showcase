// What happens to a car between Blender's export and the website (section 3.5 of PLAN.md).
import {
  clearNodeParent,
  clearNodeTransform,
  dedup,
  join,
  meshopt,
  prune,
  simplify,
  textureCompress,
  weld,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

/**
 * The three files of a car. "hero" is the car that the visitor stands at, "lite" the same on a phone,
 * "far" all other cars and the mirror image in the floor. "error" is how far the surface may move when
 * triangles are removed, as a share of the car's size. "texture" is the longest side of a picture in pixels.
 */
export const LEVELS = {
  hero: { triangles: 150_000, error: 0.0005, texture: 1024 },
  lite: { triangles: 80_000, error: 0.002, texture: 512 },
  far: { triangles: 30_000, error: 0.006, texture: 128, outsideOnly: true },
};

/** Additions to the file format that the app never uses. */
const UNUSED = [
  'KHR_materials_variants',
  'KHR_materials_transmission',
  'KHR_materials_iridescence',
];

/** Parts that the app swaps, turns or hides. They stay objects of their own. */
const OWN_PART = /^(Wheel_(FL|FR|RL|RR)|Part_.+)$/;

const nodes = (doc) => doc.getRoot().listNodes();

/** The own part that an object is, or lies in. */
const ownPart = (node) => {
  for (let n = node; n; n = n.getParentNode()) {
    if (OWN_PART.test(n.getName())) return n;
  }
  return null;
};

export const countTriangles = (doc) =>
  nodes(doc).reduce((sum, n) => {
    // A part that the graphics card draws several times (EXT_mesh_gpu_instancing) counts each time.
    const copies = n.getExtension('EXT_mesh_gpu_instancing')?.listAttributes()[0]?.getCount() ?? 1;
    const own = (n.getMesh()?.listPrimitives() ?? []).reduce(
      (part, p) => part + (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3,
      0,
    );
    return sum + copies * own;
  }, 0);

/** Removes what the app never uses. Refracting glass alone made a frame about 2.5 times as expensive. */
const strip =
  ({ outsideOnly }) =>
  (doc) => {
    for (const extension of doc.getRoot().listExtensionsUsed()) {
      if (UNUSED.includes(extension.extensionName)) extension.dispose();
    }
    for (const material of doc.getRoot().listMaterials()) {
      if (material.getName() === 'Glass') {
        material
          .setAlphaMode(outsideOnly ? 'OPAQUE' : 'BLEND')
          .setMetallicFactor(0)
          .setRoughnessFactor(0.05)
          .setBaseColorFactor([0.02, 0.02, 0.025, outsideOnly ? 1 : 0.35]);
      }
    }
    if (outsideOnly) {
      for (const n of nodes(doc)) {
        if (n.getName().startsWith('Interior_')) n.setMesh(null);
      }
    }
  };

/** Puts each mesh directly under its part, or under one "Body" object. Only then is joining safe. */
const groupByPart =
  ({ outsideOnly }) =>
  (doc) => {
    const body = doc.createNode('Body');
    doc.getRoot().listScenes()[0].addChild(body);
    const meshNodes = nodes(doc).filter((n) => n.getMesh());
    const partOf = new Map(meshNodes.map((n) => [n, outsideOnly ? null : ownPart(n)]));
    const loose = meshNodes.filter((n) => !partOf.get(n));
    // Detach everything first, move it second: an object that is moved while it still has children
    // misplaces them (seen with version 4.5.1).
    for (const n of [...new Set(partOf.values()), ...loose]) {
      if (n) clearNodeParent(n);
    }
    for (const n of loose) {
      const mesh = n.getMesh();
      // Copies share one mesh. Each needs its own before its place is written into the points.
      if (mesh.listParents().filter((p) => p.propertyType === 'Node').length > 1) {
        n.setMesh(mesh.clone());
      }
      body.addChild(n.setName(''));
      clearNodeTransform(n);
    }
    for (const [n, part] of partOf) {
      if (part && part !== n) n.setName('');
    }
  };

/**
 * Turns Blender's export into one of the three files of a car.
 *
 * @param doc The export, read with glTF-Transform. It is changed.
 * @param level One of LEVELS.
 * @param encoder The "sharp" module, which makes the pictures smaller.
 */
export async function buildLevel(doc, level, encoder) {
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;
  await doc.transform(
    strip(level),
    // Without keepUniqueNames, materials with the same values become one, and the other names disappear.
    dedup({ keepUniqueNames: true }),
    groupByPart(level),
    prune({ keepLeaves: false }),
    join({ keepMeshes: false, keepNamed: false }),
    weld(),
  );
  const ratio = Math.min(1, level.triangles / countTriangles(doc));
  if (ratio < 1) {
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: level.error }));
  }
  return doc.transform(
    prune(),
    textureCompress({
      encoder,
      targetFormat: 'webp',
      resize: [level.texture, level.texture],
      quality: 80,
    }),
    // "high" keeps only 8-bit normals, which bends reflections. For the far car nobody sees that.
    meshopt({ encoder: MeshoptEncoder, level: level.outsideOnly ? 'high' : 'medium' }),
  );
}
