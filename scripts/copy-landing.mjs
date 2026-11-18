// Copy the browser bundle next to the landing page (it is served from the same origin).
import { copyFileSync, existsSync } from 'node:fs';
const from = new URL('../dist/mutanafisoon.global.js', import.meta.url);
const to = new URL('../landing/mutanafisoon.global.js', import.meta.url);
if (existsSync(new URL('../landing/', import.meta.url))) copyFileSync(from, to);
