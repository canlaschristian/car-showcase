import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/** Something that packs well, as the shapes in a model do. */
const model = Buffer.from('glTF '.repeat(2_000));

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'longhall-'));
});

afterEach(() => rmSync(folder, { recursive: true }));

const put = (...path: string[]) => {
  mkdirSync(join(folder, ...path.slice(0, -1)), { recursive: true });
  writeFileSync(join(folder, ...path), model);
};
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
    put('hall', 'v3', 'hall.glb');
    put('hall', 'v3', 'light.webp');
    put('rims', 'mesh', 'v1', 'rim.glb');

    const { code, said } = await run();

    expect(code, said).toBe(0);
    expect(files()).toEqual(['hall.glb', 'hall.glb.gz', 'light.webp', 'rim.glb', 'rim.glb.gz']);
    const packed = readFileSync(join(folder, 'hall', 'v3', 'hall.glb.gz'));
    expect(packed.length).toBeLessThan(model.length / 10);
    expect(gunzipSync(packed)).toEqual(model);
    expect(readFileSync(join(folder, 'hall', 'v3', 'hall.glb'))).toEqual(model);
    expect(said).toContain('2 models');
  });

  it('makes the same copy each time, because GitHub compares the pages that its machines build', async () => {
    put('hall', 'v3', 'hall.glb');
    const copy = () => readFileSync(join(folder, 'hall', 'v3', 'hall.glb.gz'));

    await run();
    const first = copy();
    await run();

    expect(copy()).toEqual(first);
    expect(files()).toEqual(['hall.glb', 'hall.glb.gz']);
  });

  it('fails when it finds no model, or the page would ask for copies that nobody made', async () => {
    put('hall', 'v3', 'light.webp');

    const { code, said } = await run();

    expect(code).toBe(1);
    expect(said).toContain('No models in');
  });
});
