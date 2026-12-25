import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/** Something that packs well, as the shapes in a model do. */
const model = Buffer.from('glTF '.repeat(2_000));

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'longhall-'));
});

afterEach(() => rmSync(folder, { recursive: true }));

/** Puts a file into the finished page. */
const put = (path: string, content: string | Buffer = model) => {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
};
const read = (path: string) => readFileSync(join(folder, path));
const files = () =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ name }) => name)
    .sort();
const run = () =>
  new Promise<{ code: number; said: string }>((ended) =>
    execFile('node', ['tools/pack-models.mjs', folder], (error, out, problem) =>
      ended({ code: error ? Number(error.code) : 0, said: out + problem }),
    ),
  );

describe('pack-models.mjs', () => {
  it('puts a packed copy beside each model, and leaves everything else as it is', async () => {
    put('models/hall/v3/hall.glb');
    put('models/hall/v3/light.webp');
    put('models/rims/mesh/v1/rim.glb');

    const { code, said } = await run();

    expect(code, said).toBe(0);
    expect(files()).toEqual(['hall.glb', 'hall.glb.gz', 'light.webp', 'rim.glb', 'rim.glb.gz']);
    const packed = read('models/hall/v3/hall.glb.gz');
    expect(packed.length).toBeLessThan(model.length / 10);
    expect(gunzipSync(packed)).toEqual(model);
    expect(read('models/hall/v3/hall.glb')).toEqual(model);
    expect(said).toContain('2 models');
  });

  it('writes into the catalogue file how much of each file travels, for the loading bar', async () => {
    put('models/hall/v3/hall.glb');
    put('models/hall/v3/light.webp', 'RIFF');
    put('models/bmw-m3-1986/v1/far.glb');
    put('catalogue/catalogue.json', '{"showroom":{"bays":[]},"cars":[],"credits":[]}');

    const { code, said } = await run();

    expect(code, said).toBe(0);
    const packed = read('models/hall/v3/hall.glb.gz').length;
    expect(read('catalogue/catalogue.json').toString()).toBe(
      `{"showroom":{"bays":[]},"cars":[],"credits":[],"sizes":{"bmw-m3-1986/v1/far.glb":${packed},` +
        `"hall/v3/hall.glb":${packed},"hall/v3/light.webp":4}}`,
    );
  });

  it('builds a page without a catalogue file too, as GitHub does before its browser tests', async () => {
    put('models/hall/v3/hall.glb');

    const { code, said } = await run();

    expect(code, said).toBe(0);
    expect(files()).toEqual(['hall.glb', 'hall.glb.gz']);
  });

  it('makes the same files each time, because GitHub compares the pages that its machines build', async () => {
    put('models/hall/v3/hall.glb');
    put('catalogue/catalogue.json', '{"cars":[]}');
    const made = () => [read('models/hall/v3/hall.glb.gz'), read('catalogue/catalogue.json')];

    await run();
    const first = made();
    await run();

    expect(made()).toEqual(first);
    expect(files()).toEqual(['catalogue.json', 'hall.glb', 'hall.glb.gz']);
  });

  it('fails when it finds no model, or the page would ask for copies that nobody made', async () => {
    put('models/hall/v3/light.webp');

    const { code, said } = await run();

    expect(code).toBe(1);
    expect(said).toContain('No models in');
  });
});
