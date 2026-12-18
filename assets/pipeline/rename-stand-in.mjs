// Prepares the car that stands in for a real one in milestone 3: the Khronos Car Concept.
//
//   node assets/pipeline/rename-stand-in.mjs
//
// It reads assets/source/stand-in/CarConcept.glb and writes assets/source/stand-in/export.glb, with the names
// of section 3.3 of PLAN.md and without the logos. The licence of the car does not cover those.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WHEELS = {
  WheelFrontL: 'Wheel_FL',
  WheelFrontR: 'Wheel_FR',
  WheelRearL: 'Wheel_RL',
  WheelRearR: 'Wheel_RR',
};

/** The paint, the lamps and the calipers are what the options of a car change. */
const MATERIALS = {
  'Paint 1 Carmine': 'Body_Paint',
  Headlight: 'Headlight_Glow',
  Brakelight: 'Taillight_Glow',
  Brake: 'Caliper_Paint',
};

/** Nobody sees these from 10 m away, so the far level leaves out everything called "Interior_…". */
const INSIDE = /^(Interior(?!_)|Engine$|Axles$)/;

const GONE = /^(License Plate|BodyWindshieldWipers.*)$/;

const TYRE_GREY = [0.02, 0.02, 0.02, 1];

/**
 * @param doc The download, read with glTF-Transform. It is changed.
 * @returns The same document.
 */
export function prepare(doc) {
  const root = doc.getRoot();
  const material = (name) => {
    const found = root.listMaterials().find((one) => one.getName() === name);
    if (!found)
      throw new Error(`The material "${name}" is missing. Is this the Khronos Car Concept?`);
    return found;
  };

  // The logos sit in three pictures without names, so their use has to find them. The tyre side has them twice:
  // printed in its colour, and raised in its bump picture.
  const glow = material('Rim1').getEmissiveTexture();
  const tyreSide = material('Tireside').getBaseColorTexture();
  const tyreBumps = material('Tireside').getNormalTexture();
  if (!glow || !tyreSide || !tyreBumps) {
    throw new Error(
      'The logos are not where they were: the glow picture of "Rim1", and the colour and bump pictures of "Tireside".',
    );
  }
  for (const one of root.listMaterials()) {
    // Without its picture a glow of full strength would shine white.
    if (one.getEmissiveTexture() === glow) one.setEmissiveFactor([0, 0, 0]);
  }
  material('Tireside').setBaseColorFactor(TYRE_GREY);
  // This also takes the pictures out of every material that used them, the number plate included.
  glow.dispose();
  tyreSide.dispose();
  tyreBumps.dispose();

  for (const node of root.listNodes()) {
    if (GONE.test(node.getName())) node.dispose();
  }

  for (const [oldName, newName] of Object.entries(WHEELS)) {
    const wheel = root.listNodes().find((node) => node.getName() === oldName);
    if (!wheel)
      throw new Error(`The wheel "${oldName}" is missing. Is this the Khronos Car Concept?`);
    wheel.setName(newName);
  }
  for (const node of root.listNodes()) {
    if (INSIDE.test(node.getName())) {
      node.setName(`Interior_${node.getName().replace(/^Interior/, '')}`);
    }
  }
  for (const [oldName, newName] of Object.entries(MATERIALS)) {
    material(oldName).setName(newName);
  }
  return doc;
}

// Only when this file is the program that was started, not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = new URL('../source/stand-in/', import.meta.url);
  const download = fileURLToPath(new URL('CarConcept.glb', folder));
  if (!existsSync(download)) {
    console.error(`${download} is missing. assets/SOURCES.md says where it comes from.`);
    process.exit(1);
  }
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  try {
    const car = prepare(await io.read(download));
    await io.write(fileURLToPath(new URL('export.glb', folder)), car);
    console.log('Saved assets/source/stand-in/export.glb');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
