// What happens to a car between Blender's export and the website (section 3.5 of PLAN.md).
import { Primitive } from '@gltf-transform/core';
import {
  clearNodeParent,
  clearNodeTransform,
  cloneDocument,
  compactPrimitive,
  dedup,
  join,
  meshopt,
  prune,
  simplify,
  simplifyPrimitive,
  textureCompress,
  weld,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { KEEP, markSkins } from './skins.mjs';

/**
 * The three files of a car. "hero" is the car that the visitor stands at, "lite" the same on a phone,
 * "far" all other cars and the mirror image in the floor. "error" is how far the surface may move when
 * triangles are removed, as a share of the car's size. "texture" is the longest side of a picture in pixels.
 * "normals" lets a turn of the normals count against removing a triangle as well, with meshoptimizer's weight:
 * at 1, normals that turn by 1 over a distance count as much as a surface that moves by that distance. "far" is
 * too small on the screen for that. "skin" leaves a part as it is where it lies on the paint, no further above
 * it than this in metres, and the paint under it too. "hero" does without, because it moves a surface by 2 mm at most.
 */
export const LEVELS = {
  hero: { triangles: 150_000, error: 0.0005, texture: 1024, normals: 1 },
  lite: { triangles: 80_000, error: 0.002, texture: 512, normals: 1, skin: 0.0015 },
  far: { triangles: 30_000, error: 0.006, texture: 128, outsideOnly: true },
};

/**
 * The one file of a rim that other cars can wear: as detailed as "lite", and within the rim's budget of 12,000. Its
 * one object is called Rim, where a car's is called Body.
 */
export const RIM = { triangles: 11_000, error: 0.002, texture: 512, holder: 'Rim' };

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
        if (/^(Interior|LampGlass)_/.test(n.getName())) n.setMesh(null);
      }
    }
  };

/** Puts each mesh directly under its part, or under one "Body" object. Only then is joining safe. */
const groupByPart =
  ({ outsideOnly, holder = 'Body' }) =>
  (doc) => {
    const body = doc.createNode(holder);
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
 * Removes triangles as simplify() does, and weighs the normals too. Where paint folds into a gap, its normals turn
 * within a few millimetres. By position alone, the simplifier stretched the triangles along such a fold far into
 * the lid, and the turn of the light with them: dark streaks on the Porsche's front lid. The wheels keep the old
 * way. With their normals weighed, the Porsche's rims and tyres kept 12,400 more triangles in "lite", over its
 * budget, although their small shapes showed no streaks.
 */
const simplifyKeepingTheLight =
  (ratio, { error, normals: weight }) =>
  (doc) => {
    for (const mesh of doc.getRoot().listMeshes()) {
      const onWheel = mesh
        .listParents()
        .some(
          (parent) =>
            parent.propertyType === 'Node' && ownPart(parent)?.getName().startsWith('Wheel_'),
        );
      for (const piece of mesh.listPrimitives()) {
        if (onWheel || !weighable(piece)) {
          simplifyPrimitive(piece, { simplifier: MeshoptSimplifier, ratio, error });
        } else {
          simplifyWithNormals(piece, ratio, error, weight);
        }
        if (piece.getIndices().getCount() === 0) piece.dispose();
      }
      if (mesh.listPrimitives().length === 0) mesh.dispose();
    }
  };

/** Triangles with positions and normals as plain numbers, as Blender exports them. */
const weighable = (piece) =>
  piece.getMode() === Primitive.Mode.TRIANGLES &&
  ['POSITION', 'NORMAL'].every((name) => {
    const values = piece.getAttribute(name);
    return values?.getArray() instanceof Float32Array && !values.getNormalized();
  });

/**
 * Marks where a part lies closely on the paint, and where the lens of a lamp lies so on a second layer of its own, as
 * the orange ones of the Porsche do. The wheels, which turn, and what an option hides do not count.
 */
const keepSkins =
  ({ skin }) =>
  (doc) => {
    const pieces = nodes(doc)
      .filter((node) => node.getMesh() && !ownPart(node))
      .flatMap((node) => node.getMesh().listPrimitives())
      .filter(weighable);
    const of = (...names) =>
      pieces.filter((piece) => names.includes(piece.getMaterial()?.getName()));
    const [paint, lamps, glass] = [of('Body_Paint'), of('Lamp_Lens'), of('Glass')];
    const parts = pieces.filter((piece) => !paint.includes(piece) && !glass.includes(piece));
    markSkins(
      doc,
      [
        [paint, parts],
        [lamps, lamps],
      ],
      skin,
    );
  };

/** Takes the marks away again, because the website needs none. */
const forgetSkins = (doc) => {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const piece of mesh.listPrimitives()) piece.setAttribute(KEEP, null);
  }
};

/** simplifyPrimitive() of glTF-Transform 4.5.1, with meshoptimizer's simplifyWithAttributes in place of simplify. */
function simplifyWithNormals(piece, ratio, error, weight) {
  // As glTF-Transform does: a piece that uses few of its points first loses the others.
  if (piece.getIndices().getCount() < piece.getAttribute('POSITION').getCount() / 2) {
    compactPrimitive(piece);
  }
  const indices = piece.getIndices();
  const before = Uint32Array.from(indices.getArray());
  const [after] = MeshoptSimplifier.simplifyWithAttributes(
    before,
    piece.getAttribute('POSITION').getArray(),
    3,
    piece.getAttribute('NORMAL').getArray(),
    3,
    [weight, weight, weight],
    piece.getAttribute(KEEP)?.getArray() ?? null,
    Math.floor((ratio * before.length) / 3) * 3,
    error,
  );
  piece.setIndices(indices.clone().setArray(after));
  if (indices.listParents().length === 1) indices.dispose();
  compactPrimitive(piece);
  if (piece.getAttribute('POSITION').getCount() <= 65_534) {
    piece.getIndices().setArray(new Uint16Array(piece.getIndices().getArray()));
  }
}

/** Asks every piece to keep this share of its triangles, as far as the level's error allows. */
const removeTriangles = (share, level) =>
  level.normals
    ? simplifyKeepingTheLight(share, level)
    : simplify({ simplifier: MeshoptSimplifier, ratio: share, error: level.error });

/** How often shareToKeep() tries a share on a copy of the car. */
const TRIES = 5;

/**
 * The share of its triangles that each piece of a car is asked to keep, so that the car comes down to its level's
 * number. A piece whose surface would move more than the level allows keeps more than its share: the fine spokes
 * of the BMW's rims in "far" kept so many that the car had 33,541 triangles instead of 30,000. So each share is
 * tried on a copy, and the next one asks the others for what was kept beyond the aim. It finds a line through the
 * last two tries, the first of them the whole car, and follows it to the aim.
 */
async function shareToKeep(doc, level) {
  let before = { share: 1, kept: countTriangles(doc) };
  let share = Math.min(1, level.triangles / before.kept);
  for (let tried = 0; share < 1 && tried < TRIES; tried++) {
    const copy = cloneDocument(doc);
    await copy.transform(removeTriangles(share, level));
    const kept = countTriangles(copy);
    if (kept <= level.triangles) break;
    const next = share - ((kept - level.triangles) * (before.share - share)) / (before.kept - kept);
    before = { share, kept };
    share = next > 0 && next < share ? next : share * (level.triangles / kept);
  }
  return share;
}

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
  if (level.skin) await doc.transform(keepSkins(level));
  const share = await shareToKeep(doc, level);
  if (share < 1) await doc.transform(removeTriangles(share, level));
  await doc.transform(forgetSkins);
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
