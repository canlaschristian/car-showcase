import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

/** Lints one line as if it stood in this file. The file does not have to exist. */
async function bordersCrossed(filePath: string, line: string): Promise<string[]> {
  const [result] = await eslint.lintText(`${line}\n`, { filePath });
  return result.messages
    .filter(({ fatal, ruleId }) => fatal || ruleId?.startsWith('no-restricted-'))
    .map(({ message }) => message);
}

describe('the border between Angular and the engine', () => {
  it.each([
    `import { signal } from '@angular/core';`,
    `import type { Signal } from '@angular/core';`,
    `export { toSignal } from '@angular/core/rxjs-interop';`,
    `const core = await import('@angular/core');`,
    `import { CatalogueStore } from '../../app/data/catalogue-store';`,
    `const store = await import('../../app/data/catalogue-store');`,
  ])('the engine may not write: %s', async (line) => {
    expect(await bordersCrossed('src/showroom/stage/hall.ts', line)).toHaveLength(1);
  });

  it.each([
    `import { Mesh } from 'three';`,
    `import type { Mesh } from 'three';`,
    `export * from 'three';`,
    `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';`,
    `const three = await import('three');`,
    `const loader = await import('three/addons/loaders/GLTFLoader.js');`,
    // Written like this, Three.js would be part of the first download.
    `import { ThreeShowroom } from '../../showroom/three-showroom';`,
    `import type { ThreeShowroom } from '../../showroom/three-showroom';`,
    `import { FrameLoop } from '../../showroom/render/frame-loop';`,
    `const loop = await import('../../showroom/render/frame-loop');`,
  ])('Angular code may not write: %s', async (line) => {
    expect(await bordersCrossed('src/app/core/canvas-host.ts', line)).toHaveLength(1);
  });

  it.each([
    ['src/showroom/stage/hall.ts', `import { Mesh } from 'three';`],
    ['src/showroom/stage/hall.ts', `import type { CarView } from '../contract';`],
    ['src/app/core/canvas-host.ts', `import { signal } from '@angular/core';`],
    [
      'src/app/core/canvas-host.ts',
      `import type { ShowroomEngine } from '../../showroom/contract';`,
    ],
    [
      'src/app/core/canvas-host.ts',
      `const engine = await import('../../showroom/three-showroom');`,
    ],
    ['src/app/core/canvas-host.ts', `import { NullShowroom } from '../../showroom/null-showroom';`],
    [
      'src/app/core/scene-bridge.spec.ts',
      `import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';`,
    ],
  ])('%s may write: %s', async (filePath, line) => {
    expect(await bordersCrossed(filePath, line)).toEqual([]);
  });
});
