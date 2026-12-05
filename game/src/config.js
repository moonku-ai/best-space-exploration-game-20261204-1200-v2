// VOIDLIGHT — Charting the Ember Veil. All tunable numbers live here.
// One sector, one ship, five expeditions: chart the nebula, survive it.
'use strict';

export const CONFIG = {
  // Sector (world units are pixels)
  sectorWidth: 5200,
  sectorHeight: 3600,
  seed: 20261204,

  // Ship flight
  thrustAccel: 320,
  brakeAccel: 420,
  maxSpeed: 300,
  pulseAccel: 900,        // Space: short burst
  pulseCost: 14,          // power
  pulseCooldown: 2.2,
  turnRate: 4.4,          // radians per second toward the pointer
  drag: 0.35,             // gentle space drag so the ship settles

  // Resources
  powerMax: 100,
  powerThrustDrain: 5.5,  // per second while thrusting
  powerRegen: 2.6,        // per second, always
  powerSolarBonus: 4.0,   // extra regen while close to the star
  hullMax: 100,
  oxygenMax: 100,
  oxygenDrain: 0.42,      // per second, always
  crewMax: 6,
  probeMax: 6,

  // Charting (fog of war)
  revealRadius: 480,      // px revealed around the ship
  beaconRevealRadius: 760,
  chartCell: 80,          // fog grid cell size; chart% = revealed cells

  // Gravity wells (slingshot)
  starGravity: 52000,     // strength of the Ember star's pull
  starHeatRadius: 620,    // inside this, hull burns
  starHeatDps: 6,
  planetGravity: 9000,

  // Hazards
  asteroidDamage: 8,
  asteroidCount: 150,
  flareWarnSeconds: 9,
  flareDuration: 12,
  flareDps: 3.5,          // while exposed (not in a planet shadow)
  flareGapMin: 55,        // seconds between flares
  flareGapMax: 95,
  raiderRamDamage: 12,
  raiderGiveUpSeconds: 18,

  // Economy / survey
  scanRange: 340,
  scanSeconds: 2.5,
  scanDataPlanet: 40,
  scanDataAnomaly: 60,
  beaconData: 25,
  derelictSalvageMin: 70,
  derelictSalvageMax: 150,
  repairCostPerHull: 2,   // credits per hull point at a station
  refuelCost: 20,         // credits: full power + oxygen + probes
  stationDockRange: 190,

  // Scoring
  scorePerChartPoint: 12,
  scorePerData: 2,
  scorePerExpedition: 500,
};

// The expedition chain: each unlocks when the previous one completes.
// objectives: {kind, target, count} — kinds: chart, scanPlanet, board,
// data, surviveFlare, evadeRaider, scanAnomaly, return.
export const EXPEDITIONS = [
  {
    id: 1, name: 'First Light',
    brief: 'Chart 15% of the Veil and scan two planets.',
    objectives: [
      { kind: 'chart', target: 15, label: 'Chart 15% of the sector' },
      { kind: 'scanPlanet', target: 2, label: 'Scan 2 planets' },
    ],
  },
  {
    id: 2, name: 'The Long Silence',
    brief: 'Board a derelict and bring home 150 survey data.',
    objectives: [
      { kind: 'board', target: 1, label: 'Board 1 derelict' },
      { kind: 'data', target: 150, label: 'Hold 150 survey data' },
    ],
  },
  {
    id: 3, name: "Ember's Teeth",
    brief: 'Ride out a solar flare, then chart 45% of the Veil.',
    objectives: [
      { kind: 'surviveFlare', target: 1, label: 'Survive a solar flare' },
      { kind: 'chart', target: 45, label: 'Chart 45% of the sector' },
    ],
  },
  {
    id: 4, name: "The Raider's Wake",
    brief: 'A raider is hunting you. Evade it, and scan two anomalies.',
    objectives: [
      { kind: 'evadeRaider', target: 1, label: 'Evade the raider' },
      { kind: 'scanAnomaly', target: 2, label: 'Scan 2 anomalies' },
    ],
  },
  {
    id: 5, name: 'Full Cartography',
    brief: 'Chart the whole Veil, then bring the survey home to Haven.',
    objectives: [
      { kind: 'chart', target: 100, label: 'Chart 100% of the sector' },
      { kind: 'return', target: 1, label: 'Dock at Haven Station' },
    ],
  },
];

export const PALETTE = {
  bg: '#070a18',
  bgDeep: '#04060f',
  nebulaIndigo: '#2c2a72',
  nebulaViolet: '#6b3fa0',
  nebulaRose: '#8a3b6e',
  ember: '#f59e0b',
  emberHot: '#ff6b35',
  starCore: '#ffd9a0',
  ship: '#f5ead6',
  shipAccent: '#f59e0b',
  hudPanel: 'rgba(8, 12, 30, 0.82)',
  hudBorder: 'rgba(245, 158, 11, 0.45)',
  hudText: '#e8e4d8',
  hudDim: '#9a94a8',
  good: '#7ddba3',
  warn: '#ffb454',
  bad: '#ff6b6b',
  probe: '#7dd3fc',
  raider: '#ff5470',
};
