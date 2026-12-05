// VOIDLIGHT — game logic: state machine, expeditions, flares, raiders,
// scanning, derelicts, stations, collisions, fog charting, save.
'use strict';

import { CONFIG, EXPEDITIONS, PALETTE } from './config.js';
import { buildSector, planetPosition, inPlanetShadow } from './world.js';
import { makeShip, updateShip, makeProbe, updateProbe, makeParticles, spawnParticles, updateParticles } from './ship.js';
import { makeRenderer, resizeRenderer, buildBackground, revealFog, chartPercent, drawFrame } from './render.js';
import { makeInput, bindInput, pollInput } from './input.js';
import { makeAudio, initAudio, resumeAudio, playSfx, startMusic, setMuted } from './audio.js';
import { buildHud, makeUi, updateHud, addLog, showToast, showScreen, showEnd, formatTime } from './ui.js';

const SAVE_KEY = 'voidlight-best-v1';

export function makeGame() {
  const world = buildSector(CONFIG.seed);
  const start = world.stations[0];
  return {
    state: 'menu', // menu | playing | paused | event | over
    world,
    ship: makeShip(start.x + 140, start.y),
    particles: makeParticles(600),
    probes: [],
    raiders: [],
    timeSec: 0,
    playSec: 0,
    chartPct: 0,
    score: 0,
    expeditionIndex: 0,
    expedition: EXPEDITIONS[0],
    expeditionsDone: 0,
    flaresSurvived: 0,
    raidersEvaded: 0,
    boardedCount: 0,
    flare: null,           // {state: 'warning'|'active', timer, waveRadius}
    flareNextIn: 55,
    scanTarget: null,
    dockedStation: null,
    returnedHome: false,
    rating: 'D',
    revealAll: false,
    demo: false,
    _chartTimer: 0,
  };
}

export function objectiveProgress(game, objective) {
  const ship = game.ship;
  switch (objective.kind) {
    case 'chart': return game.chartPct;
    case 'scanPlanet': return game.world.planets.filter((p) => p.scanned).length;
    case 'scanAnomaly': return game.world.anomalies.filter((a) => a.scanned).length;
    case 'board': return game.boardedCount;
    case 'data': return ship.data;
    case 'surviveFlare': return game.flaresSurvived;
    case 'evadeRaider': return game.raidersEvaded;
    case 'return': return game.returnedHome ? 1 : 0;
    default: return 0;
  }
}

function expeditionComplete(game) {
  return game.expedition.objectives.every((o) => objectiveProgress(game, o) >= o.target);
}

function advanceExpedition(game, ui, audio) {
  game.expeditionsDone++;
  game.score += CONFIG.scorePerExpedition;
  addLog(ui, `Expedition ${game.expedition.id} complete: ${game.expedition.name} (+${CONFIG.scorePerExpedition})`, 'good');
  playSfx(audio, 'success');
  showToast(`Expedition complete: ${game.expedition.name}`);
  if (game.expeditionIndex + 1 >= EXPEDITIONS.length) {
    winGame(game, ui);
    return;
  }
  game.expeditionIndex++;
  game.expedition = EXPEDITIONS[game.expeditionIndex];
  addLog(ui, `New expedition: ${game.expedition.name}. ${game.expedition.brief}`);
  if (game.expeditionIndex === 3) spawnRaider(game, ui); // expedition 4: the raider
}

function computeRating(game) {
  const s = game.score;
  if (s >= 5200) return 'S';
  if (s >= 4200) return 'A';
  if (s >= 3200) return 'B';
  if (s >= 2200) return 'C';
  return 'D';
}

function winGame(game, ui) {
  game.state = 'over';
  game.rating = computeRating(game);
  saveBest(game);
  showEnd(ui, game, true);
}

function loseGame(game, ui, cause) {
  game.state = 'over';
  game.ship.dead = true;
  game.rating = computeRating(game);
  saveBest(game);
  showEnd(ui, game, false, cause);
}

function saveBest(game) {
  try {
    const prev = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') || {};
    const best = {
      chart: Math.max(prev.chart || 0, game.chartPct),
      score: Math.max(prev.score || 0, Math.floor(game.score)),
      expeditions: Math.max(prev.expeditions || 0, game.expeditionsDone),
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(best));
  } catch { /* private mode: the game still works, it just forgets */ }
}

export function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  } catch { return null; }
}

// --- hazards ----------------------------------------------------------------

function spawnRaider(game, ui) {
  const ship = game.ship;
  const angle = Math.random() * Math.PI * 2;
  game.raiders.push({
    x: ship.x + Math.cos(angle) * 1100,
    y: ship.y + Math.sin(angle) * 1100,
    vx: 0, vy: 0, angle: 0,
    speed: 250, evadeTimer: 0, hitCooldown: 0, backoff: 0,
  });
  addLog(ui, 'A raider has found you. Outrun it. It gives up after 18 seconds.', 'bad');
  playSfx(game.audio, 'alarm');
}

function updateRaiders(game, ui, audio, dt) {
  const ship = game.ship;
  for (let i = game.raiders.length - 1; i >= 0; i--) {
    const r = game.raiders[i];
    r.hitCooldown = Math.max(0, r.hitCooldown - dt);
    r.backoff = Math.max(0, r.backoff - dt);
    const dx = ship.x - r.x;
    const dy = ship.y - r.y;
    const d = Math.hypot(dx, dy) || 1;
    r.angle = Math.atan2(dy, dx);
    if (r.backoff <= 0) {
      const accel = 300;
      r.vx += (dx / d) * accel * dt;
      r.vy += (dy / d) * accel * dt;
      const sp = Math.hypot(r.vx, r.vy);
      if (sp > r.speed) { r.vx = (r.vx / sp) * r.speed; r.vy = (r.vy / sp) * r.speed; }
    } else {
      r.vx *= 0.94; r.vy *= 0.94;
    }
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    r.evadeTimer += dt;
    if (d < 34 && r.hitCooldown <= 0) {
      ship.hull = Math.max(0, ship.hull - CONFIG.raiderRamDamage);
      ship.crew = Math.max(0, ship.crew - 1);
      r.hitCooldown = 4.0;
      r.backoff = 1.5;
      r.evadeTimer = 0;
      ship.vx += (dx / d) * -260;
      ship.vy += (dy / d) * -260;
      spawnParticles(game.particles, ship.x, ship.y, { count: 26, color: PALETTE.raider, speed: 260, life: 0.9 });
      playSfx(audio, 'explosion');
      addLog(ui, `Raider rammed the skiff! Hull -${CONFIG.raiderRamDamage}, crew -1.`, 'bad');
    }
    if (r.evadeTimer >= CONFIG.raiderGiveUpSeconds) {
      game.raiders.splice(i, 1);
      game.raidersEvaded++;
      addLog(ui, 'The raider broke off. You outran it.', 'good');
      showToast('Raider evaded');
    }
  }
}

function updateFlare(game, ui, audio, dt) {
  const ship = game.ship;
  if (!game.flare) {
    game.flareNextIn -= dt;
    if (game.flareNextIn <= 0) {
      game.flare = { state: 'warning', timer: CONFIG.flareWarnSeconds, waveRadius: 0 };
      addLog(ui, 'WARNING: solar flare inbound. Hide behind a planet!', 'bad');
      playSfx(audio, 'alarm');
    }
    return;
  }
  const flare = game.flare;
  if (flare.state === 'warning') {
    flare.timer -= dt;
    if (flare.timer <= 0) {
      flare.state = 'active';
      flare.timer = CONFIG.flareDuration;
      flare.waveRadius = game.world.star.radius;
      playSfx(audio, 'explosion', 0.6);
    }
  } else {
    flare.timer -= dt;
    flare.waveRadius += 620 * dt;
    // Exposure: outside every planet shadow and not docked.
    let sheltered = !!game.dockedStation;
    if (!sheltered) {
      for (const p of game.world.planets) {
        const pos = p._pos || planetPosition(p, game.timeSec);
        if (inPlanetShadow(game.world.star, pos, p.radius, ship.x, ship.y)) { sheltered = true; break; }
      }
    }
    if (!sheltered) {
      ship.hull = Math.max(0, ship.hull - CONFIG.flareDps * dt);
      if (Math.random() < dt * 4) {
        spawnParticles(game.particles, ship.x, ship.y, { count: 2, color: PALETTE.emberHot, speed: 60, life: 0.5 });
      }
    }
    if (flare.timer <= 0) {
      game.flare = null;
      game.flareNextIn = CONFIG.flareGapMin + Math.random() * (CONFIG.flareGapMax - CONFIG.flareGapMin);
      if (ship.hull > 0) {
        game.flaresSurvived++;
        addLog(ui, 'The flare passed. You survived it.', 'good');
      }
    }
  }
  audio.danger = true;
}

// --- interactions -----------------------------------------------------------

function nearestScannable(game, x, y, maxDist) {
  let best = null;
  let bestD = maxDist;
  for (const p of game.world.planets) {
    if (p.scanned) continue;
    const pos = p._pos || planetPosition(p, game.timeSec);
    const d = Math.hypot(pos.x - x, pos.y - y) - p.radius;
    if (d < bestD) { bestD = d; best = p; }
  }
  for (const a of game.world.anomalies) {
    if (a.scanned) continue;
    const d = Math.hypot(a.x - x, a.y - y) - a.radius;
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}

function tryInteract(game, ui, audio) {
  const ship = game.ship;
  // Derelict first: boarding opens an event card.
  for (const d of game.world.derelicts) {
    if (d.boarded) continue;
    if (Math.hypot(d.x - ship.x, d.y - ship.y) < 130) {
      openDerelictEvent(game, ui, audio, d);
      return;
    }
  }
  // Otherwise start (or continue) a scan.
  const target = nearestScannable(game, ship.x, ship.y, CONFIG.scanRange);
  if (target) {
    game.scanTarget = target;
    addLog(ui, `Scanning ${target.name}… hold position.`);
    playSfx(audio, 'scan', 0.7);
  } else {
    showToast('Nothing to scan or board in range');
  }
}

function completeScan(game, ui, audio) {
  const t = game.scanTarget;
  if (!t) return;
  t.scanned = true;
  t.scanProgress = 0;
  const gained = t.kind === 'planet' ? CONFIG.scanDataPlanet : CONFIG.scanDataAnomaly;
  game.ship.data += gained;
  game.score += gained * CONFIG.scorePerData;
  spawnParticles(game.particles, t._pos ? t._pos.x : t.x, t._pos ? t._pos.y : t.y,
    { count: 18, color: '#7dd3fc', speed: 140, life: 0.8 });
  addLog(ui, `${t.name} surveyed: +${gained} data.`, 'good');
  playSfx(audio, 'pickup');
  game.scanTarget = null;
}

function openDerelictEvent(game, ui, audio, derelict) {
  game.state = 'event';
  const title = document.getElementById('event-title');
  const text = document.getElementById('event-text');
  const choices = document.getElementById('event-choices');
  title.textContent = derelict.name;
  text.textContent = 'The derelict drifts dead, its hull split open to the stars. Frost coats the airlock. Something inside is still warm.';
  choices.innerHTML = '';
  const addChoice = (label, run) => {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.className = 'primary';
    btn.addEventListener('click', () => {
      initAudio(audio); resumeAudio(audio);
      run();
      document.getElementById('event-screen').classList.add('hidden');
      document.getElementById('hud').classList.remove('hidden');
      game.state = 'playing';
    });
    choices.appendChild(btn);
  };
  addChoice('Salvage the hold', () => {
    derelict.boarded = true;
    game.boardedCount++;
    const loot = Math.floor(CONFIG.derelictSalvageMin + Math.random() * (CONFIG.derelictSalvageMax - CONFIG.derelictSalvageMin));
    game.ship.data += loot;
    game.ship.credits += Math.floor(loot / 2);
    game.score += loot * CONFIG.scorePerData;
    if (Math.random() < 0.25) {
      game.ship.hull = Math.max(0, game.ship.hull - 10);
      addLog(ui, `Salvage rigged. A trapped charge blew. +${loot} data, hull -10.`, 'bad');
      playSfx(audio, 'explosion');
    } else {
      addLog(ui, `Salvaged ${derelict.name}: +${loot} data, +${Math.floor(loot / 2)} credits.`, 'good');
      playSfx(audio, 'pickup');
    }
  });
  addChoice('Search for survivors', () => {
    derelict.boarded = true;
    game.boardedCount++;
    if (Math.random() < 0.4 && game.ship.crew < CONFIG.crewMax) {
      game.ship.crew++;
      addLog(ui, `You found a survivor in the cryo bay. Crew +1.`, 'good');
      playSfx(audio, 'success');
    } else {
      game.ship.data += 30;
      addLog(ui, 'No survivors. Only a flight recorder. +30 data.');
      playSfx(audio, 'pickup');
    }
  });
  addChoice('Leave it drifting', () => {
    addLog(ui, `You left ${derelict.name} to the dark.`);
  });
  document.getElementById('event-screen').classList.remove('hidden');
  document.getElementById('hud').classList.add('hidden');
}

function launchProbe(game, ui, audio) {
  const ship = game.ship;
  if (ship.probes <= 0) { showToast('No probes left. Restock at a station'); return; }
  const target = nearestScannable(game, ship.x, ship.y, 1400);
  ship.probes--;
  const tx = target ? (target._pos ? target._pos.x : target.x) : game.input.aimX;
  const ty = target ? (target._pos ? target._pos.y : target.y) : game.input.aimY;
  const probe = makeProbe(ship, tx, ty);
  probe.targetRef = target;
  game.probes.push(probe);
  addLog(ui, target ? `Probe away toward ${target.name}.` : 'Probe away on a survey sweep.');
  playSfx(audio, 'probe');
}

function updateProbes(game, ui, audio, dt) {
  for (let i = game.probes.length - 1; i >= 0; i--) {
    const pr = game.probes[i];
    const alive = updateProbe(pr, game.ship, dt);
    if (pr.state === 'home' && pr.data && !pr.counted) {
      pr.counted = true;
    }
    if (!alive) {
      if (pr.state === 'done') {
        if (pr.data > 0) {
          game.ship.data += pr.data;
          game.score += pr.data * CONFIG.scorePerData;
          addLog(ui, `Probe returned: +${pr.data} data.`, 'good');
          playSfx(audio, 'pickup', 0.7);
        } else {
          addLog(ui, 'Probe returned empty. Aim it at an unscanned planet or anomaly.');
        }
      }
      game.probes.splice(i, 1);
    }
  }
}

// --- stations ---------------------------------------------------------------

function updateDocking(game, ui, audio, dt) {
  const ship = game.ship;
  let docked = null;
  for (const s of game.world.stations) {
    if (Math.hypot(s.x - ship.x, s.y - ship.y) < CONFIG.stationDockRange) { docked = s; break; }
  }
  const wasDocked = game.dockedStation;
  game.dockedStation = docked;
  if (docked && !wasDocked) {
    addLog(ui, `Docked at ${docked.name}. Use the station panel to repair, refill and sell.`);
    playSfx(audio, 'click');
  }
  // Homecoming is checked whenever docked, not only on the docking
  // transition: the skiff starts docked at Haven, so a player who never
  // undocked would otherwise never trigger it.
  if (docked && docked.id === 'station-0' && game.chartPct >= 100 && game.expeditionIndex === 4) {
    game.returnedHome = true;
  }
  const panel = document.getElementById('station-panel');
  if (panel) panel.classList.toggle('hidden', !docked);
  if (docked) {
    const repairBtn = document.getElementById('btn-repair');
    const refillBtn = document.getElementById('btn-refill');
    const sellBtn = document.getElementById('btn-sell');
    if (repairBtn) {
      const missing = Math.ceil(CONFIG.hullMax - ship.hull);
      const cost = missing * CONFIG.repairCostPerHull;
      repairBtn.textContent = `Repair hull (${missing} pts, ${cost} cr)`;
      repairBtn.disabled = missing <= 0 || ship.credits < cost;
    }
    if (refillBtn) {
      refillBtn.textContent = `Refill O2 + power + probes (${CONFIG.refuelCost} cr)`;
      refillBtn.disabled = ship.credits < CONFIG.refuelCost ||
        (ship.oxygen >= 99 && ship.power >= 99 && ship.probes >= CONFIG.probeMax);
    }
    if (sellBtn) {
      sellBtn.textContent = `Sell ${Math.floor(ship.data)} data (${Math.floor(ship.data)} cr)`;
      sellBtn.disabled = ship.data < 1;
    }
  }
}

function bindStationButtons(game, ui, audio) {
  const repair = document.getElementById('btn-repair');
  const refill = document.getElementById('btn-refill');
  const sell = document.getElementById('btn-sell');
  if (repair) repair.addEventListener('click', () => {
    const ship = game.ship;
    const missing = Math.ceil(CONFIG.hullMax - ship.hull);
    const cost = missing * CONFIG.repairCostPerHull;
    if (missing <= 0 || ship.credits < cost) return;
    ship.credits -= cost;
    ship.hull = CONFIG.hullMax;
    addLog(ui, `Hull repaired to full (-${cost} cr).`, 'good');
    playSfx(audio, 'success', 0.8);
  });
  if (refill) refill.addEventListener('click', () => {
    const ship = game.ship;
    if (ship.credits < CONFIG.refuelCost) return;
    ship.credits -= CONFIG.refuelCost;
    ship.oxygen = CONFIG.oxygenMax;
    ship.power = CONFIG.powerMax;
    ship.probes = CONFIG.probeMax;
    addLog(ui, 'Oxygen, power and probes refilled.', 'good');
    playSfx(audio, 'success', 0.8);
  });
  if (sell) sell.addEventListener('click', () => {
    const ship = game.ship;
    if (ship.data < 1) return;
    const earned = Math.floor(ship.data);
    ship.credits += earned;
    ship.data = 0;
    addLog(ui, `Sold survey data: +${earned} credits.`, 'good');
    playSfx(audio, 'pickup');
  });
}

// --- collisions -------------------------------------------------------------

function updateCollisions(game, ui, audio, dt) {
  const ship = game.ship;
  // Asteroids: damage + bounce, with a short per-rock immunity.
  for (const a of game.world.asteroids) {
    const dx = ship.x - a.x;
    const dy = ship.y - a.y;
    const d = Math.hypot(dx, dy);
    const minD = a.radius + ship.radius;
    if (d < minD && d > 0.01) {
      if (!a._cool || game.timeSec - a._cool > 1.2) {
        a._cool = game.timeSec;
        ship.hull = Math.max(0, ship.hull - CONFIG.asteroidDamage);
        ship.vx = (dx / d) * 220;
        ship.vy = (dy / d) * 220;
        spawnParticles(game.particles, ship.x, ship.y, { count: 20, color: '#c9b18a', speed: 200, life: 0.7 });
        playSfx(audio, 'explosion', 0.7);
        addLog(ui, `Asteroid strike! Hull -${CONFIG.asteroidDamage}.`, 'bad');
      }
      // Push out of the rock either way.
      const push = (minD - d) + 1;
      ship.x += (dx / d) * push;
      ship.y += (dy / d) * push;
    }
  }
  // Planets are solid: bounce off gently, no damage.
  for (const p of game.world.planets) {
    const pos = p._pos || planetPosition(p, game.timeSec);
    const dx = ship.x - pos.x;
    const dy = ship.y - pos.y;
    const d = Math.hypot(dx, dy);
    const minD = p.radius + ship.radius;
    if (d < minD && d > 0.01) {
      ship.x = pos.x + (dx / d) * minD;
      ship.y = pos.y + (dy / d) * minD;
      const dot = ship.vx * (dx / d) + ship.vy * (dy / d);
      if (dot < 0) {
        ship.vx -= 2 * dot * (dx / d);
        ship.vy -= 2 * dot * (dy / d);
        ship.vx *= 0.6; ship.vy *= 0.6;
      }
    }
  }
  // The star burns inside its heat radius.
  const star = game.world.star;
  const distStar = Math.hypot(ship.x - star.x, ship.y - star.y);
  if (distStar < star.radius + CONFIG.starHeatRadius * 0.4) {
    ship.hull = Math.max(0, ship.hull - CONFIG.starHeatDps * dt);
    if (Math.random() < dt * 3) {
      spawnParticles(game.particles, ship.x, ship.y, { count: 2, color: PALETTE.emberHot, speed: 80, life: 0.5 });
    }
  }
  // Beacons: fly close to claim.
  for (const b of game.world.beacons) {
    if (b.claimed) continue;
    if (Math.hypot(b.x - ship.x, b.y - ship.y) < 70) {
      b.claimed = true;
      game.ship.data += CONFIG.beaconData;
      game.score += CONFIG.beaconData * CONFIG.scorePerData;
      revealFog(game.renderer, b.x, b.y, CONFIG.beaconRevealRadius);
      spawnParticles(game.particles, b.x, b.y, { count: 24, color: '#7ddba3', speed: 180, life: 0.9 });
      addLog(ui, `${b.name} claimed: +${CONFIG.beaconData} data, wide area revealed.`, 'good');
      playSfx(audio, 'pickup');
    }
  }
}

// --- main update ------------------------------------------------------------

function updatePlaying(game, ui, audio, renderer, input, dt) {
  game.timeSec += dt;
  game.playSec += dt;
  pollInput(input, { x: renderer.camX, y: renderer.camY, viewW: renderer.viewW, viewH: renderer.viewH, zoom: renderer.zoom });
  updateShip(game.ship, input, game.world, game.timeSec, dt);

  // Fog reveal around the ship; chart% recomputed twice a second.
  revealFog(renderer, game.ship.x, game.ship.y, CONFIG.revealRadius);
  game._chartTimer += dt;
  if (game._chartTimer > 0.5) {
    game._chartTimer = 0;
    game.chartPct = chartPercent(renderer, game.world);
    game.score = Math.max(game.score, game.chartPct * CONFIG.scorePerChartPoint +
      game.ship.data * CONFIG.scorePerData + game.expeditionsDone * CONFIG.scorePerExpedition);
  }

  // Scanning.
  if (game.scanTarget) {
    const t = game.scanTarget;
    const pos = t._pos || { x: t.x, y: t.y };
    const inRange = Math.hypot(pos.x - game.ship.x, pos.y - game.ship.y) - (t.radius || 40) < CONFIG.scanRange;
    if (inRange) {
      t.scanProgress = (t.scanProgress || 0) + dt / CONFIG.scanSeconds;
      if (t.scanProgress >= 1) completeScan(game, ui, audio);
    } else {
      t.scanProgress = Math.max(0, (t.scanProgress || 0) - dt / CONFIG.scanSeconds);
      if (t.scanProgress <= 0) game.scanTarget = null;
    }
  }

  updateProbes(game, ui, audio, dt);
  updateRaiders(game, ui, audio, dt);
  updateFlare(game, ui, audio, dt);
  updateCollisions(game, ui, audio, dt);
  updateDocking(game, ui, audio, dt);
  updateParticles(game.particles, dt);

  // Thruster particles + sound cues.
  const ship = game.ship;
  if (ship.thrusting && Math.random() < dt * 40) {
    spawnParticles(game.particles, ship.x - Math.cos(ship.angle) * 14, ship.y - Math.sin(ship.angle) * 14,
      { count: 1, angle: ship.angle + Math.PI, spread: 0.5, color: PALETTE.ember, speed: 90, life: 0.4, size: 2.5 });
  }
  if (ship.pulsed) {
    spawnParticles(game.particles, ship.x, ship.y, { count: 14, color: '#7dd3fc', speed: 200, life: 0.5 });
    playSfx(audio, 'probe', 0.5);
  }

  // Death checks.
  if (ship.hull <= 0) loseGame(game, ui, 'The skiff broke apart in the dark. The Veil keeps its secrets.');
  else if (ship.crew <= 0) loseGame(game, ui, 'No crew left to fly her. The skiff drifts, silent.');

  // Expedition progress.
  if (game.state === 'playing' && expeditionComplete(game)) advanceExpedition(game, ui, audio);
  audio.danger = !!(game.flare || game.raiders.length > 0);
  updateHud(ui, game);
}

// --- boot -------------------------------------------------------------------

export function startGame(game, ui, audio, renderer, opts) {
  const demo = !!(opts && opts.demo);
  game.demo = demo;
  // Fresh run.
  const fresh = makeGame();
  Object.assign(game, fresh);
  game.audio = audio;
  game.renderer = renderer;
  renderer.camX = game.ship.x;
  renderer.camY = game.ship.y;
  renderer.shake = 0;
  game.state = 'playing';
  initAudio(audio);
  resumeAudio(audio);
  startMusic(audio);
  showScreen('playing');
  document.getElementById('hud').classList.remove('hidden');
  document.getElementById('station-panel').classList.add('hidden');
  ui.logEntries = [];
  addLog(ui, 'Expedition 1: First Light. Chart 15% and scan two planets.');
  addLog(ui, 'Haven Station is behind you. Oxygen drains. Plan your route.');
  if (demo) {
    // Mid-action demo state for screenshots: part-charted, expedition 3,
    // a flare warning already running, a raider on the hunt.
    game.expeditionIndex = 2;
    game.expedition = EXPEDITIONS[2];
    game.expeditionsDone = 2;
    game.ship.data = 186;
    game.ship.credits = 240;
    game.ship.x = game.world.star.x + 1150;
    game.ship.y = game.world.star.y - 420;
    game.ship.vx = 180; game.ship.vy = 60;
    const spots = [
      [game.world.star.x, game.world.star.y],
      [game.ship.x, game.ship.y],
      [game.world.stations[0].x, game.world.stations[0].y],
      [game.world.planets[1]._pos ? game.world.planets[1]._pos.x : game.world.star.x + 700, game.world.star.y],
      [game.world.planets[3].orbitCenterX + 900, game.world.planets[3].orbitCenterY - 500],
    ];
    for (const [x, y] of spots) {
      for (let i = 0; i < 5; i++) revealFog(renderer, x + (Math.random() - 0.5) * 900, y + (Math.random() - 0.5) * 900, 700);
    }
    game.world.planets[0].scanned = true;
    game.world.planets[1].scanned = true;
    game.world.anomalies[0].scanned = true;
    game.flare = { state: 'warning', timer: 7, waveRadius: 0 };
    game.flareNextIn = 90;
    spawnRaider(game, ui);
    game.chartPct = chartPercent(renderer, game.world);
    addLog(ui, 'Expedition 3: Ember\'s Teeth. Survive the flare, chart 45%.');
  }
  updateHud(ui, game);
}

export function boot() {
  document.getElementById('app').innerHTML = buildHud() + `
    <div id="station-panel" class="hidden">
      <div class="station-title">Docked: station services</div>
      <button id="btn-repair">Repair hull</button>
      <button id="btn-refill">Refill</button>
      <button id="btn-sell">Sell data</button>
    </div>`;
  const canvas = document.getElementById('game');
  const game = makeGame();
  // ui.js reads progress through this method; attach it once here.
  game.objectiveProgress = (o) => objectiveProgress(game, o);
  const ui = makeUi();
  const audio = makeAudio();
  const renderer = makeRenderer(canvas);
  const input = makeInput();
  game.audio = audio;
  game.renderer = renderer;
  game.input = input;

  const doResize = () => {
    resizeRenderer(renderer, window.innerWidth, window.innerHeight, window.devicePixelRatio);
    renderer.zoom = Math.max(0.62, Math.min(1, window.innerWidth / 1500));
  };
  doResize();
  window.addEventListener('resize', doResize);
  buildBackground(renderer, game.world);
  renderer.camX = game.ship.x;
  renderer.camY = game.ship.y;

  bindInput(input, canvas, {
    interact: () => { if (game.state === 'playing') tryInteract(game, ui, audio); },
    probe: () => { if (game.state === 'playing') launchProbe(game, ui, audio); },
    pause: () => {
      if (game.state === 'playing') {
        game.state = 'paused';
        showScreen('pause-screen');
      } else if (game.state === 'paused') {
        game.state = 'playing';
        showScreen('playing');
        document.getElementById('hud').classList.remove('hidden');
      }
    },
    map: () => { showToast(`Charted ${game.chartPct.toFixed(0)}%. The minimap (top right) shows what you know`); },
  });
  bindStationButtons(game, ui, audio);

  // Menu buttons.
  document.getElementById('btn-play').addEventListener('click', () => {
    initAudio(audio); resumeAudio(audio);
    startGame(game, ui, audio, renderer, {});
  });
  document.getElementById('btn-how').addEventListener('click', () => {
    document.getElementById('howto').classList.toggle('hidden');
  });
  document.getElementById('btn-mute').addEventListener('click', (e) => {
    initAudio(audio);
    setMuted(audio, audio.enabled);
    e.target.textContent = audio.enabled ? 'Sound: on' : 'Sound: off';
  });
  document.getElementById('btn-resume').addEventListener('click', () => {
    game.state = 'playing';
    showScreen('playing');
    document.getElementById('hud').classList.remove('hidden');
  });
  document.getElementById('btn-restart').addEventListener('click', () => {
    startGame(game, ui, audio, renderer, {});
  });
  document.getElementById('btn-quit').addEventListener('click', () => {
    game.state = 'menu';
    showScreen('menu');
    refreshBestLine();
  });
  document.getElementById('btn-again').addEventListener('click', () => {
    startGame(game, ui, audio, renderer, {});
  });
  document.getElementById('btn-end-menu').addEventListener('click', () => {
    game.state = 'menu';
    showScreen('menu');
    refreshBestLine();
  });

  const refreshBestLine = () => {
    const best = loadBest();
    const el = document.getElementById('best-line');
    if (el) {
      el.textContent = best
        ? `Best run: ${best.chart.toFixed(0)}% charted · ${best.score} points · ${best.expeditions}/5 expeditions`
        : 'No expeditions flown yet. The Veil is waiting.';
    }
  };
  refreshBestLine();

  // ?shot=play auto-starts the demo state for screenshots.
  const params = new URLSearchParams(location.search);
  if (params.get('shot') === 'play') {
    initAudio(audio);
    startGame(game, ui, audio, renderer, { demo: true });
  } else {
    showScreen('menu');
  }

  // Fixed-timestep loop (60 Hz), interpolated rendering via rAF.
  let last = performance.now();
  let acc = 0;
  const STEP = 1000 / 60;
  const frame = (now) => {
    requestAnimationFrame(frame);
    let elapsed = now - last;
    last = now;
    if (elapsed > 250) elapsed = 250; // a backgrounded tab never avalanches
    if (game.state === 'playing') {
      acc += elapsed;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        updatePlaying(game, ui, audio, renderer, input, STEP / 1000);
        acc -= STEP;
        steps++;
      }
      if (steps === 5) acc = 0;
    }
    if (game.state === 'playing' || game.state === 'paused' || game.state === 'event' || game.state === 'over') {
      drawFrame(renderer, game);
    }
  };
  requestAnimationFrame(frame);

  // Debug hooks for automated QA (not part of the game surface).
  window.__VOIDLIGHT__ = {
    game, startGame: (opts) => startGame(game, ui, audio, renderer, opts || {}),
    // QA hook: clear the fog so the chart reads 100% (win-path test only).
    revealAll: () => { if (renderer.fogCtx) renderer.fogCtx.clearRect(0, 0, renderer.fogCanvas.width, renderer.fogCanvas.height); },
    state: () => ({
      state: game.state,
      chart: game.chartPct,
      hull: game.ship.hull,
      power: game.ship.power,
      oxygen: game.ship.oxygen,
      crew: game.ship.crew,
      data: game.ship.data,
      credits: game.ship.credits,
      expedition: game.expeditionIndex + 1,
      x: game.ship.x, y: game.ship.y,
      raiders: game.raiders.length,
      flare: game.flare ? game.flare.state : null,
    }),
  };
  return game;
}
