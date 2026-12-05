// Canvas rendering for VOIDLIGHT: nebula, starfield, planets, ship, fog of
// war, minimap. Static layers are pre-rendered once to offscreen canvases.
'use strict';

import { CONFIG, PALETTE } from './config.js';
import { mulberry32, makeNoise } from './rng.js';
import { planetPosition } from './world.js';

export function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  return {
    canvas, ctx,
    dpr: 1, viewW: 0, viewH: 0,
    nebula: null, stars: [],
    fogCanvas: null, fogCtx: null,
    camX: 0, camY: 0, zoom: 1,
    shake: 0,
  };
}

export function resizeRenderer(r, cssW, cssH, dpr) {
  r.dpr = Math.min(dpr || 1, 2);
  r.viewW = cssW;
  r.viewH = cssH;
  r.canvas.width = Math.round(cssW * r.dpr);
  r.canvas.height = Math.round(cssH * r.dpr);
  r.ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
}

// Pre-render the nebula + starfield for the whole sector once.
export function buildBackground(r, world) {
  const rng = mulberry32(world.seed + 7);
  const noise = makeNoise(world.seed + 11);
  const neb = document.createElement('canvas');
  neb.width = 1400; neb.height = 1000;
  const nctx = neb.getContext('2d');
  nctx.fillStyle = PALETTE.bgDeep;
  nctx.fillRect(0, 0, neb.width, neb.height);
  // Nebula blobs: a few dozen soft radial gradients in indigo/violet/rose.
  const blobColors = [PALETTE.nebulaIndigo, PALETTE.nebulaViolet, PALETTE.nebulaRose, '#3a2a6e'];
  for (let i = 0; i < 46; i++) {
    const x = rng() * neb.width;
    const y = rng() * neb.height;
    const rad = 90 + rng() * 260;
    const color = blobColors[Math.floor(rng() * blobColors.length)];
    const g = nctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, color + 'cc');
    g.addColorStop(1, color + '00');
    nctx.fillStyle = g;
    nctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Fine dust: noise-driven speckles.
  for (let i = 0; i < 2600; i++) {
    const x = rng() * neb.width;
    const y = rng() * neb.height;
    const v = noise(x * 0.01, y * 0.01);
    if (v > 0.55) {
      nctx.fillStyle = `rgba(255, 220, 170, ${(v - 0.55) * 0.5})`;
      nctx.fillRect(x, y, 1.4, 1.4);
    }
  }
  r.nebula = neb;
  // Parallax stars: three layers, each a list of {x, y, size, depth}.
  r.stars = [];
  for (let layer = 0; layer < 3; layer++) {
    const layerStars = [];
    const count = 90 + layer * 60;
    for (let i = 0; i < count; i++) {
      layerStars.push({
        x: rng() * world.width, y: rng() * world.height,
        size: 0.6 + rng() * (1.1 + layer * 0.5),
        twinkle: rng() * Math.PI * 2,
      });
    }
    r.stars.push(layerStars);
  }
  // Fog canvas: one pixel per chart cell; revealed cells are punched clear.
  const cols = Math.ceil(world.width / CONFIG.chartCell);
  const rows = Math.ceil(world.height / CONFIG.chartCell);
  r.fogCanvas = document.createElement('canvas');
  r.fogCanvas.width = cols;
  r.fogCanvas.height = rows;
  r.fogCtx = r.fogCanvas.getContext('2d');
  r.fogCtx.fillStyle = 'rgba(4, 6, 15, 0.92)';
  r.fogCtx.fillRect(0, 0, cols, rows);
}

export function revealFog(r, x, y, radius) {
  if (!r.fogCtx) return;
  const cell = CONFIG.chartCell;
  r.fogCtx.save();
  r.fogCtx.globalCompositeOperation = 'destination-out';
  r.fogCtx.beginPath();
  r.fogCtx.arc(x / cell, y / cell, radius / cell, 0, Math.PI * 2);
  r.fogCtx.fill();
  r.fogCtx.restore();
}

export function chartPercent(r, world) {
  if (!r.fogCtx) return 0;
  const cols = r.fogCanvas.width;
  const rows = r.fogCanvas.height;
  const data = r.fogCtx.getImageData(0, 0, cols, rows).data;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 40) clear++;
  return (clear / (cols * rows)) * 100;
}

// --- drawing ---------------------------------------------------------------

function drawPlanet(ctx, planet, timeSec, seedRng) {
  const pos = planetPosition(planet, timeSec);
  planet._pos = pos;
  const pulse = 1 + Math.sin(timeSec * 0.8 + planet.surfaceSeed % 10) * 0.02;
  // Atmosphere glow.
  const glow = ctx.createRadialGradient(pos.x, pos.y, planet.radius * 0.7, pos.x, pos.y, planet.radius * 1.9);
  glow.addColorStop(0, planet.color + '44');
  glow.addColorStop(1, planet.color + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(pos.x, pos.y, planet.radius * 1.9, 0, Math.PI * 2); ctx.fill();
  // Body with procedural bands (seeded per planet).
  ctx.save();
  ctx.beginPath(); ctx.arc(pos.x, pos.y, planet.radius * pulse, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = planet.color;
  ctx.fillRect(pos.x - planet.radius, pos.y - planet.radius, planet.radius * 2, planet.radius * 2);
  const bandRng = mulberry32(planet.surfaceSeed);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = bandRng() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)';
    const bandY = pos.y - planet.radius + bandRng() * planet.radius * 2;
    ctx.fillRect(pos.x - planet.radius, bandY, planet.radius * 2, 4 + bandRng() * 12);
  }
  // Terminator: the night side.
  const grad = ctx.createLinearGradient(pos.x - planet.radius, pos.y, pos.x + planet.radius, pos.y);
  grad.addColorStop(0, 'rgba(0,0,0,0.45)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(pos.x - planet.radius, pos.y - planet.radius, planet.radius * 2, planet.radius * 2);
  ctx.restore();
  // Ring for one planet, orbit path, name label.
  ctx.strokeStyle = 'rgba(232, 228, 216, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(planet.orbitCenterX, planet.orbitCenterY, planet.orbitRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e8e4d8';
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(planet.name + (planet.scanned ? ' ✓' : ''), pos.x, pos.y - planet.radius - 10);
}

function drawShip(ctx, ship, timeSec) {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  // Engine flame while thrusting.
  if (ship.thrusting) {
    const flick = 14 + Math.sin(timeSec * 40) * 5;
    const fg = ctx.createLinearGradient(-12, 0, -12 - flick - 14, 0);
    fg.addColorStop(0, 'rgba(255, 180, 80, 0.95)');
    fg.addColorStop(1, 'rgba(255, 107, 53, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(-12 - flick - 14, 0);
    ctx.lineTo(-12, 5);
    ctx.closePath(); ctx.fill();
  }
  // Hull: a slim survey skiff, cream with an amber stripe.
  ctx.fillStyle = PALETTE.ship;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-10, -9);
  ctx.lineTo(-14, -4);
  ctx.lineTo(-14, 4);
  ctx.lineTo(-10, 9);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.shipAccent;
  ctx.fillRect(-2, -2.5, 12, 5);
  ctx.fillStyle = '#0a0e1e';
  ctx.beginPath(); ctx.arc(8, 0, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // Shield ring while the pulse is ready (subtle).
  if (ship.pulseCooldown <= 0) {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ship.x, ship.y, 24, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawMinimap(r, world, ship, game) {
  const mw = 210, mh = 146;
  const x0 = r.viewW - mw - 14, y0 = 14;
  const ctx = r.ctx;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 30, 0.82)';
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x0, y0, mw, mh, 8); ctx.fill(); ctx.stroke();
  const sx = mw / world.width, sy = mh / world.height;
  // Fog on the minimap: draw the fog canvas scaled, then the known objects.
  if (r.fogCanvas) ctx.drawImage(r.fogCanvas, x0, y0, mw, mh);
  ctx.fillStyle = PALETTE.ember;
  ctx.beginPath(); ctx.arc(x0 + world.star.x * sx, y0 + world.star.y * sy, 4, 0, Math.PI * 2); ctx.fill();
  for (const p of world.planets) {
    const pos = p._pos || planetPosition(p, game.timeSec);
    ctx.fillStyle = p.scanned ? '#7ddba3' : '#e8e4d8';
    ctx.beginPath(); ctx.arc(x0 + pos.x * sx, y0 + pos.y * sy, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  for (const s of world.stations) {
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(x0 + s.x * sx - 3, y0 + s.y * sy - 3, 6, 6);
  }
  for (const d of world.derelicts) {
    if (d.boarded) continue;
    ctx.fillStyle = '#ffb454';
    ctx.beginPath(); ctx.arc(x0 + d.x * sx, y0 + d.y * sy, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  for (const a of world.anomalies) {
    if (a.scanned) continue;
    ctx.fillStyle = a.hue;
    ctx.beginPath(); ctx.arc(x0 + a.x * sx, y0 + a.y * sy, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  // Ship marker with a white ring.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x0 + ship.x * sx, y0 + ship.y * sy, 4.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x0 + ship.x * sx, y0 + ship.y * sy, 2, 0, Math.PI * 2); ctx.fill();
  // Viewport rectangle.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.strokeRect(x0 + (r.camX - r.viewW / 2 / r.zoom) * sx, y0 + (r.camY - r.viewH / 2 / r.zoom) * sy,
    (r.viewW / r.zoom) * sx, (r.viewH / r.zoom) * sy);
  ctx.restore();
}

export function drawFrame(r, game) {
  const { ctx, viewW, viewH } = r;
  const { world, ship, timeSec } = game;
  // Camera: follow the ship with a little lead in the direction of travel.
  const leadX = ship.vx * 0.35, leadY = ship.vy * 0.35;
  r.camX += ((ship.x + leadX) - r.camX) * 0.12;
  r.camY += ((ship.y + leadY) - r.camY) * 0.12;
  if (r.shake > 0) r.shake = Math.max(0, r.shake - 0.03);
  const shX = (Math.random() - 0.5) * r.shake * 14;
  const shY = (Math.random() - 0.5) * r.shake * 14;
  const zoom = r.zoom;

  ctx.clearRect(0, 0, viewW, viewH);
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, viewW, viewH);

  const camLeft = r.camX - viewW / 2 / zoom;
  const camTop = r.camY - viewH / 2 / zoom;

  // Nebula backdrop (screen-space, slow parallax).
  if (r.nebula) {
    const nx = -((r.camX * 0.08) % 1400);
    const ny = -((r.camY * 0.08) % 1000);
    ctx.save();
    ctx.globalAlpha = 0.9;
    for (let tx = nx - 1400; tx < viewW; tx += 1400) {
      for (let ty = ny - 1000; ty < viewH; ty += 1000) {
        ctx.drawImage(r.nebula, tx, ty);
      }
    }
    ctx.restore();
  }
  // Parallax stars.
  r.stars.forEach((layer, li) => {
    const depth = 0.25 + li * 0.22;
    ctx.fillStyle = `rgba(232, 228, 216, ${0.5 + li * 0.2})`;
    for (const s of layer) {
      const sx = (s.x * depth - camLeft * depth) % viewW;
      const sy = (s.y * depth - camTop * depth) % viewH;
      const px = sx < 0 ? sx + viewW : sx;
      const py = sy < 0 ? sy + viewH : sy;
      const tw = 0.7 + 0.3 * Math.sin(timeSec * 2 + s.twinkle);
      ctx.globalAlpha = tw;
      ctx.fillRect(px, py, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  });

  ctx.save();
  ctx.translate(viewW / 2 + shX, viewH / 2 + shY);
  ctx.scale(zoom, zoom);
  ctx.translate(-r.camX, -r.camY);

  // The Ember star: hot core + halo.
  const star = world.star;
  const halo = ctx.createRadialGradient(star.x, star.y, star.radius * 0.4, star.x, star.y, star.radius * 3.2);
  halo.addColorStop(0, 'rgba(255, 150, 60, 0.55)');
  halo.addColorStop(0.5, 'rgba(245, 158, 11, 0.18)');
  halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(star.x, star.y, star.radius * 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.starCore;
  ctx.beginPath(); ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff8c42';
  ctx.beginPath(); ctx.arc(star.x, star.y, star.radius * 0.82, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Ember', star.x, star.y - star.radius - 12);

  // Asteroids.
  ctx.fillStyle = '#8d8578';
  for (const a of world.asteroids) {
    if (Math.abs(a.x - r.camX) > viewW / 2 + 80 || Math.abs(a.y - r.camY) > viewH / 2 + 80) continue;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.angle);
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const rr = a.radius * (0.75 + ((i * 37) % 10) / 28);
      if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  for (const p of world.planets) drawPlanet(ctx, p, timeSec);

  // Stations: ring + spokes.
  for (const s of world.stations) {
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + timeSec * 0.15;
      ctx.beginPath();
      ctx.moveTo(s.x + Math.cos(a) * s.radius * 0.4, s.y + Math.sin(a) * s.radius * 0.4);
      ctx.lineTo(s.x + Math.cos(a) * s.radius, s.y + Math.sin(a) * s.radius);
      ctx.stroke();
    }
    ctx.fillStyle = '#e8f6ff';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(s.name, s.x, s.y - s.radius - 10);
  }

  // Derelicts: broken hulls, amber.
  for (const d of world.derelicts) {
    if (d.boarded) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.strokeStyle = '#ffb454';
    ctx.lineWidth = 2;
    ctx.strokeRect(-26, -8, 52, 16);
    ctx.beginPath(); ctx.moveTo(26, -8); ctx.lineTo(40, 0); ctx.lineTo(26, 8); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 180, 84, 0.25)';
    ctx.fillRect(-26, -8, 52, 16);
    ctx.restore();
    ctx.fillStyle = '#ffb454';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(d.name, d.x, d.y - 30);
  }

  // Anomalies: pulsing diamonds.
  for (const a of world.anomalies) {
    if (a.scanned) continue;
    const pulse = 1 + Math.sin(timeSec * 2.2) * 0.18;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = a.hue;
    ctx.lineWidth = 2;
    ctx.strokeRect(-16 * pulse, -16 * pulse, 32 * pulse, 32 * pulse);
    ctx.fillStyle = a.hue + '33';
    ctx.fillRect(-16 * pulse, -16 * pulse, 32 * pulse, 32 * pulse);
    ctx.restore();
    ctx.fillStyle = a.hue;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(a.name, a.x, a.y - 30);
  }

  // Beacons.
  for (const b of world.beacons) {
    if (b.claimed) continue;
    const pulse = 1 + Math.sin(timeSec * 3 + b.x) * 0.25;
    ctx.strokeStyle = '#7ddba3';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, 12 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#7ddba3';
    ctx.beginPath(); ctx.arc(b.x, b.y, 3.5, 0, Math.PI * 2); ctx.fill();
  }

  // Probes.
  for (const pr of game.probes) {
    ctx.fillStyle = PALETTE.probe;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
    ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo(pr.targetX, pr.targetY); ctx.stroke();
  }

  // Raiders.
  for (const raider of game.raiders) {
    ctx.save();
    ctx.translate(raider.x, raider.y);
    ctx.rotate(raider.angle);
    ctx.fillStyle = PALETTE.raider;
    ctx.beginPath();
    ctx.moveTo(18, 0); ctx.lineTo(-12, -10); ctx.lineTo(-6, 0); ctx.lineTo(-12, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = PALETTE.raider;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RAIDER', raider.x, raider.y - 24);
  }

  // Particles.
  for (const p of game.particles.items) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Scan ring around the current scan target.
  if (game.scanTarget) {
    const t = game.scanTarget;
    const prog = t.scanProgress || 0;
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(t._pos ? t._pos.x : t.x, t._pos ? t._pos.y : t.y, (t.radius || 40) + 14, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
    ctx.stroke();
  }

  drawShip(ctx, ship, timeSec);

  // Flare wave: an expanding ring from the star while a flare is active.
  if (game.flare && game.flare.state === 'active') {
    const r0 = game.flare.waveRadius;
    ctx.strokeStyle = 'rgba(255, 107, 53, 0.7)';
    ctx.lineWidth = 26;
    ctx.beginPath(); ctx.arc(star.x, star.y, r0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 217, 160, 0.5)';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(star.x, star.y, r0, 0, Math.PI * 2); ctx.stroke();
  }

  ctx.restore();

  // Fog of war over the world view (screen-space, scaled to the sector).
  if (r.fogCanvas && !game.revealAll) {
    ctx.save();
    ctx.translate(viewW / 2 + shX, viewH / 2 + shY);
    ctx.scale(zoom, zoom);
    ctx.translate(-r.camX, -r.camY);
    ctx.drawImage(r.fogCanvas, 0, 0, world.width, world.height);
    ctx.restore();
  }

  // Flare warning banner tint.
  if (game.flare && game.flare.state === 'warning') {
    ctx.fillStyle = 'rgba(255, 107, 53, 0.08)';
    ctx.fillRect(0, 0, viewW, viewH);
  }

  drawMinimap(r, world, ship, game);
}
