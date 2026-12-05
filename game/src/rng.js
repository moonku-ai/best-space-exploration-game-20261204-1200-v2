// Deterministic randomness for VOIDLIGHT: seeded RNG + value noise.
// The same seed always builds the same sector, so a run can be reproduced.
'use strict';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function range(rng, min, max) {
  return min + rng() * (max - min);
}

export function pick(rng, array) {
  return array[Math.floor(rng() * array.length)];
}

// Smooth 2D value noise in [0, 1), deterministic per seed.
export function makeNoise(seed) {
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  const rng = mulberry32(seed);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = base[i]; base[i] = base[j]; base[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];
  const fade = (t) => t * t * (3 - 2 * t);
  const grad = (h, x, y) => {
    switch (h & 3) {
      case 0: return x + y;
      case 1: return -x + y;
      case 2: return x - y;
      default: return -x - y;
    }
  };
  return function noise(x, y) {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const aa = grad(perm[perm[xi] + yi], xf, yf);
    const ab = grad(perm[perm[xi] + yi + 1], xf, yf - 1);
    const ba = grad(perm[perm[xi + 1] + yi], xf - 1, yf);
    const bb = grad(perm[perm[xi + 1] + yi + 1], xf - 1, yf - 1);
    const top = aa + (ba - aa) * u;
    const bottom = ab + (bb - ab) * u;
    return (top + (bottom - top) * v) * 0.5 + 0.5;
  };
}
