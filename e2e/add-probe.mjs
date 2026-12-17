// Puts a stand-in for a 3D model into the finished build. With it the one-year cache can be tested
// before the first real model exists. The next build removes it again.
import { mkdirSync, writeFileSync } from 'node:fs';

const folder = new URL('../web/dist/longhall/browser/models/probe/v1/', import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('probe.glb', folder), 'not a real model');
