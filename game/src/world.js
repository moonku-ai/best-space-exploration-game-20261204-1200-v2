// The Ember Veil sector: one star, seven planets on real orbits, two
// asteroid belts, four derelicts, five anomalies, six beacons, two stations.
// Everything derives from the seed, so the sector is identical every run.
'use strict';

import { CONFIG } from './config.js';
import { mulberry32, range, pick } from './rng.js';

const PLANET_NAMES = ['Pyrrha', 'Sable', 'Ianthe', 'Morrow', 'Thessaly', 'Vireo', 'Ostran'];
const PLANET_COLORS = ['#c96f4a', '#8a7f8d', '#5b8c7a', '#b0a06a', '#7a6fb0', '#4a7a9e', '#9e5a6e'];
const DERELICT_NAMES = ['SS Meridian', 'KSV Hollow', 'The Pale Saint', 'MV Brine'];
const ANOMALY_NAMES = ['The Choir', 'Glass Storm', 'The Long Echo', 'Widow Light', 'The Hollow Note'];
const STATION_NAMES = ['Haven Station', 'Gallowglass Dock'];

export function planetPosition(planet, timeSec) {
  const a = planet.orbitAngle + timeSec * planet.orbitSpeed;
  return {
    x: planet.orbitCenterX + Math.cos(a) * planet.orbitRadius,
    y: planet.orbitCenterY + Math.sin(a) * planet.orbitRadius,
  };
}

export function buildSector(seed) {
  const rng = mulberry32(seed);
  const W = CONFIG.sectorWidth;
  const H = CONFIG.sectorHeight;
  const star = {
    x: W * 0.42, y: H * 0.46, radius: 190,
    name: 'Ember', kind: 'star',
  };

  const planets = PLANET_NAMES.map((name, i) => {
    const orbitRadius = 520 + i * 235 + range(rng, -30, 30);
    return {
      id: `planet-${i}`, kind: 'planet', name,
      color: PLANET_COLORS[i % PLANET_COLORS.length],
      radius: range(rng, 46, 88),
      orbitCenterX: star.x, orbitCenterY: star.y,
      orbitRadius,
      orbitAngle: range(rng, 0, Math.PI * 2),
      // Outer planets drift slower; direction alternates for variety.
      orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.028 / Math.sqrt(orbitRadius / 520)),
      scanned: false, scanProgress: 0,
      // A small deterministic surface seed for the renderer's bands.
      surfaceSeed: Math.floor(rng() * 1e9),
    };
  });

  // Two asteroid belts: rings of rocks between planet orbits.
  const asteroids = [];
  for (let belt = 0; belt < 2; belt++) {
    const beltRadius = belt === 0 ? 1060 : 1750;
    for (let i = 0; i < CONFIG.asteroidCount / 2; i++) {
      const a = rng() * Math.PI * 2;
      const r = beltRadius + range(rng, -90, 90);
      asteroids.push({
        x: star.x + Math.cos(a) * r,
        y: star.y + Math.sin(a) * r,
        radius: range(rng, 7, 20),
        spin: range(rng, -1.2, 1.2),
        angle: range(rng, 0, Math.PI * 2),
        vx: 0, vy: 0,
      });
    }
  }

  const derelicts = DERELICT_NAMES.map((name, i) => {
    const a = range(rng, 0, Math.PI * 2);
    const r = range(rng, 900, 2100);
    return {
      id: `derelict-${i}`, kind: 'derelict', name,
      x: Math.min(Math.max(star.x + Math.cos(a) * r, 160), W - 160),
      y: Math.min(Math.max(star.y + Math.sin(a) * r, 160), H - 160),
      radius: 34, boarded: false, angle: range(rng, 0, Math.PI * 2),
    };
  });

  const anomalies = ANOMALY_NAMES.map((name, i) => {
    const a = range(rng, 0, Math.PI * 2);
    const r = range(rng, 700, 2300);
    return {
      id: `anomaly-${i}`, kind: 'anomaly', name,
      x: Math.min(Math.max(star.x + Math.cos(a) * r, 200), W - 200),
      y: Math.min(Math.max(star.y + Math.sin(a) * r, 200), H - 200),
      radius: 46, scanned: false, scanProgress: 0,
      hue: pick(rng, ['#7dd3fc', '#c084fc', '#f472b6', '#a3e635']),
    };
  });

  const beacons = [];
  for (let i = 0; i < 6; i++) {
    beacons.push({
      id: `beacon-${i}`, kind: 'beacon', name: `Beacon ${String.fromCharCode(65 + i)}`,
      x: range(rng, 300, W - 300),
      y: range(rng, 300, H - 300),
      radius: 26, claimed: false,
    });
  }

  const stations = STATION_NAMES.map((name, i) => ({
    id: `station-${i}`, kind: 'station', name,
    x: i === 0 ? W * 0.12 : W * 0.88,
    y: i === 0 ? H * 0.2 : H * 0.82,
    radius: 64,
  }));

  return { seed, width: W, height: H, star, planets, asteroids, derelicts, anomalies, beacons, stations };
}

// Distance from a point to the line star->planet shadow cone is handled by
// the flare logic in main.js; this helper only answers "is the point within
// the shadow cast by this planet from the star" (planet blocks the flare).
export function inPlanetShadow(star, planetPos, planetRadius, px, py) {
  const dx = planetPos.x - star.x;
  const dy = planetPos.y - star.y;
  const distStarPlanet = Math.hypot(dx, dy);
  if (distStarPlanet < 1) return false;
  // Project the point onto the star->planet axis.
  const ux = dx / distStarPlanet;
  const uy = dy / distStarPlanet;
  const along = (px - star.x) * ux + (py - star.y) * uy;
  if (along < distStarPlanet) return false; // not past the planet
  const perpX = px - star.x - ux * along;
  const perpY = py - star.y - uy * along;
  const perp = Math.hypot(perpX, perpY);
  // The shadow widens slightly with distance (the star is big, not a point).
  const shadowHalfWidth = planetRadius + along * 0.12;
  return perp < shadowHalfWidth && along < distStarPlanet + 900;
}
