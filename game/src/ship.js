// The survey skiff: inertia flight, gravity slingshots, probes, particles.
// Physics only — expeditions, flares and collisions live in main.js.
'use strict';

import { CONFIG } from './config.js';
import { mulberry32 } from './rng.js';

export function makeShip(x, y) {
  return {
    x, y, vx: 0, vy: 0, angle: -Math.PI / 2,
    radius: 16,
    hull: CONFIG.hullMax,
    power: CONFIG.powerMax,
    oxygen: CONFIG.oxygenMax,
    crew: CONFIG.crewMax,
    credits: 40,
    data: 0,
    probes: CONFIG.probeMax,
    pulseCooldown: 0,
    thrusting: false,
    dead: false,
  };
}

// Steer toward the pointer, thrust with W / Up / pointer-held, brake with S.
// Gravity from the star and nearby planets bends the flight path — flying
// close to a mass trades risk for free speed (slingshot).
export function updateShip(ship, input, world, timeSec, dt) {
  const cfg = CONFIG;
  // Aim: the ship turns toward the mouse (or the last touch direction).
  const targetAngle = Math.atan2(input.aimY - ship.y, input.aimX - ship.x);
  let diff = targetAngle - ship.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const turn = Math.max(-cfg.turnRate * dt, Math.min(cfg.turnRate * dt, diff));
  ship.angle += turn;

  ship.thrusting = false;
  if (input.thrust && ship.power > 1) {
    const ax = Math.cos(ship.angle) * cfg.thrustAccel;
    const ay = Math.sin(ship.angle) * cfg.thrustAccel;
    ship.vx += ax * dt;
    ship.vy += ay * dt;
    ship.power = Math.max(0, ship.power - cfg.powerThrustDrain * dt);
    ship.thrusting = true;
  }
  if (input.brake) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 1) {
      const k = Math.max(0, 1 - (cfg.brakeAccel / speed) * dt);
      ship.vx *= k;
      ship.vy *= k;
    }
  }
  // Pulse burst (Space): a hard shove, paid in power.
  if (input.pulse && ship.pulseCooldown <= 0 && ship.power >= cfg.pulseCost) {
    ship.vx += Math.cos(ship.angle) * cfg.pulseAccel * dt * 60 * 0.016;
    ship.vy += Math.sin(ship.angle) * cfg.pulseAccel * dt * 60 * 0.016;
    ship.power -= cfg.pulseCost;
    ship.pulseCooldown = cfg.pulseCooldown;
    ship.pulsed = true;
  } else {
    ship.pulsed = false;
  }
  ship.pulseCooldown = Math.max(0, ship.pulseCooldown - dt);

  // Gravity: the star pulls hard, planets pull a little. The pull grows as
  // 1/r^2, capped close in so a near miss is a slingshot, not a trap.
  const applyGravity = (cx, cy, strength) => {
    const dx = cx - ship.x;
    const dy = cy - ship.y;
    const d2 = dx * dx + dy * dy;
    const d = Math.sqrt(d2);
    if (d < 30 || d > 2600) return;
    const pull = Math.min(strength / Math.max(d2, 9000), 260);
    ship.vx += (dx / d) * pull * dt;
    ship.vy += (dy / d) * pull * dt;
  };
  applyGravity(world.star.x, world.star.y, cfg.starGravity);
  for (const p of world.planets) {
    const pos = p._pos || { x: p.orbitCenterX, y: p.orbitCenterY };
    applyGravity(pos.x, pos.y, cfg.planetGravity);
  }

  // Drag + speed cap, then integrate. The sector has soft walls.
  const dragK = Math.max(0, 1 - cfg.drag * dt);
  ship.vx *= dragK;
  ship.vy *= dragK;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > cfg.maxSpeed * 1.9) {
    ship.vx = (ship.vx / speed) * cfg.maxSpeed * 1.9;
    ship.vy = (ship.vy / speed) * cfg.maxSpeed * 1.9;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  const m = 60;
  if (ship.x < m) { ship.x = m; ship.vx = Math.abs(ship.vx) * 0.4; }
  if (ship.x > world.width - m) { ship.x = world.width - m; ship.vx = -Math.abs(ship.vx) * 0.4; }
  if (ship.y < m) { ship.y = m; ship.vy = Math.abs(ship.vy) * 0.4; }
  if (ship.y > world.height - m) { ship.y = world.height - m; ship.vy = -Math.abs(ship.vy) * 0.4; }

  // Passive regen: solar panels work harder near the star.
  const distStar = Math.hypot(ship.x - world.star.x, ship.y - world.star.y);
  const solar = distStar < 1100 ? cfg.powerSolarBonus : 0;
  ship.power = Math.min(cfg.powerMax, ship.power + (cfg.powerRegen + solar) * dt);
  ship.oxygen = Math.max(0, ship.oxygen - cfg.oxygenDrain * dt);
  if (ship.oxygen <= 0) ship.hull = Math.max(0, ship.hull - 4 * dt);
}

// A survey probe: launched toward a target, scans it on arrival, then
// returns its data. One probe is spent per launch.
export function makeProbe(ship, targetX, targetY) {
  const angle = Math.atan2(targetY - ship.y, targetX - ship.x);
  return {
    x: ship.x, y: ship.y,
    vx: Math.cos(angle) * 420, vy: Math.sin(angle) * 420,
    targetX, targetY, state: 'out', // out -> scanning -> home -> done
    scanTimer: 0, data: 0, life: 30,
  };
}

export function updateProbe(probe, ship, dt) {
  probe.life -= dt;
  if (probe.state === 'out') {
    probe.x += probe.vx * dt;
    probe.y += probe.vy * dt;
    const d = Math.hypot(probe.targetX - probe.x, probe.targetY - probe.y);
    if (d < 40) { probe.state = 'scanning'; probe.scanTimer = 1.6; }
  } else if (probe.state === 'scanning') {
    probe.scanTimer -= dt;
    // A probe only brings data home when it scanned a real target. A blind
    // sweep returns empty: otherwise probes would print infinite credits.
    if (probe.scanTimer <= 0) { probe.state = 'home'; probe.data = probe.targetRef ? 30 : 0; }
  } else if (probe.state === 'home') {
    const angle = Math.atan2(ship.y - probe.y, ship.x - probe.x);
    probe.vx = Math.cos(angle) * 460;
    probe.vy = Math.sin(angle) * 460;
    probe.x += probe.vx * dt;
    probe.y += probe.vy * dt;
    if (Math.hypot(ship.x - probe.x, ship.y - probe.y) < 36) probe.state = 'done';
  }
  return probe.state !== 'done' && probe.life > 0;
}

// Pooled particles: thruster sparks, explosions, pickups, flare embers.
export function makeParticles(capacity) {
  return { items: [], capacity, seed: mulberry32(99) };
}

export function spawnParticles(pool, x, y, opts) {
  const count = opts.count || 10;
  for (let i = 0; i < count; i++) {
    if (pool.items.length >= pool.capacity) pool.items.shift();
    const a = opts.angle !== undefined ? opts.angle + (pool.seed() - 0.5) * (opts.spread || 0.9) : pool.seed() * Math.PI * 2;
    const speed = (opts.speed || 120) * (0.4 + pool.seed() * 0.8);
    pool.items.push({
      x, y,
      vx: Math.cos(a) * speed + (opts.vx || 0),
      vy: Math.sin(a) * speed + (opts.vy || 0),
      life: (opts.life || 0.7) * (0.6 + pool.seed() * 0.7),
      maxLife: opts.life || 0.7,
      size: (opts.size || 3) * (0.6 + pool.seed() * 0.8),
      color: opts.color || '#f59e0b',
      drag: opts.drag !== undefined ? opts.drag : 0.92,
    });
  }
}

export function updateParticles(pool, dt) {
  for (let i = pool.items.length - 1; i >= 0; i--) {
    const p = pool.items[i];
    p.life -= dt;
    if (p.life <= 0) { pool.items.splice(i, 1); continue; }
    const k = Math.pow(p.drag, dt * 60);
    p.vx *= k;
    p.vy *= k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}
