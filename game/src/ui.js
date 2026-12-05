// DOM interface for VOIDLIGHT: HUD, screens, event cards, log.
// The canvas draws the world; this module owns everything the player reads.
'use strict';

import { PALETTE } from './config.js';

function barHtml(id, label, value, max, color) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="bar-row"><span class="bar-label">${label}</span>
    <div class="bar"><div id="${id}" class="bar-fill" style="width:${pct}%;background:${color}"></div></div>
    <span class="bar-num" id="${id}-num">${Math.ceil(value)}</span></div>`;
}

export function buildHud() {
  return `
  <div id="hud" class="hidden">
    <div id="hud-top">
      <div id="hud-bars"></div>
      <div id="hud-stats"></div>
    </div>
    <div id="objectives"></div>
    <div id="log"></div>
    <div id="hint">W / mouse: fly &nbsp;·&nbsp; Space: pulse &nbsp;·&nbsp; E: scan / interact &nbsp;·&nbsp; Q: probe &nbsp;·&nbsp; P: pause</div>
    <div id="banner" class="hidden"></div>
    <div id="toast" class="hidden"></div>
  </div>
  <div id="menu" class="screen">
    <div class="panel">
      <h1>VOIDLIGHT</h1>
      <p class="tagline">Charting the Ember Veil</p>
      <p class="brief">One skiff. One red giant. A whole nebula nobody has mapped.
      Chart the Veil, board its derelicts, outrun its raiders, and bring the
      survey home before your oxygen runs out.</p>
      <div class="menu-buttons">
        <button id="btn-play" class="primary">Begin expedition</button>
        <button id="btn-how">How to play</button>
        <button id="btn-mute">Sound: on</button>
      </div>
      <div id="howto" class="hidden">
        <p><b>Fly:</b> hold W or the mouse button to thrust toward the pointer. S brakes. Space fires a pulse burst.</p>
        <p><b>Chart:</b> flying reveals the map. Beacons reveal a wide area. Chart 100% to finish.</p>
        <p><b>Survey:</b> press E near a planet or anomaly to scan it. Q launches a probe at the nearest unscanned object.</p>
        <p><b>Survive:</b> oxygen always drains. Dock at a station to refill. Solar flares burn everything not hidden behind a planet. Raiders ram; outrun them.</p>
        <p><b>Stations:</b> dock to repair hull, refill oxygen and power, and restock probes. It costs credits. Sell survey data there too.</p>
      </div>
      <p id="best-line" class="best"></p>
    </div>
  </div>
  <div id="pause-screen" class="screen hidden">
    <div class="panel">
      <h2>Paused</h2>
      <p>Paused. The Veil waits, and so does your oxygen.</p>
      <div class="menu-buttons">
        <button id="btn-resume" class="primary">Resume</button>
        <button id="btn-restart">Restart expedition</button>
        <button id="btn-quit">Quit to menu</button>
      </div>
    </div>
  </div>
  <div id="event-screen" class="screen hidden">
    <div class="panel">
      <h2 id="event-title"></h2>
      <p id="event-text"></p>
      <div id="event-choices" class="menu-buttons"></div>
    </div>
  </div>
  <div id="end-screen" class="screen hidden">
    <div class="panel">
      <h2 id="end-title"></h2>
      <p id="end-text"></p>
      <div id="end-stats"></div>
      <div class="menu-buttons">
        <button id="btn-again" class="primary">Fly again</button>
        <button id="btn-end-menu">Menu</button>
      </div>
    </div>
  </div>`;
}

export function makeUi() {
  return {
    logEntries: [],
    lastHud: '',
  };
}

export function updateHud(ui, game) {
  const ship = game.ship;
  const bars = document.getElementById('hud-bars');
  if (!bars) return;
  bars.innerHTML =
    barHtml('bar-power', 'PWR', ship.power, 100, '#7dd3fc') +
    barHtml('bar-hull', 'HULL', ship.hull, 100, ship.hull < 30 ? PALETTE.bad : '#7ddba3') +
    barHtml('bar-oxy', 'O2', ship.oxygen, 100, ship.oxygen < 25 ? PALETTE.bad : '#e8e4d8');
  const stats = document.getElementById('hud-stats');
  stats.innerHTML = `
    <span>Crew <b>${ship.crew}</b></span>
    <span>Probes <b>${ship.probes}</b></span>
    <span>Data <b>${Math.floor(ship.data)}</b></span>
    <span>Credits <b>${Math.floor(ship.credits)} cr</b></span>
    <span>Chart <b>${game.chartPct.toFixed(0)}%</b></span>
    <span>Score <b>${Math.floor(game.score)}</b></span>`;
  // Objectives.
  const obj = document.getElementById('objectives');
  const exp = game.expedition;
  if (exp) {
    const rows = exp.objectives.map((o) => {
      const done = game.objectiveProgress(o) >= o.target;
      const raw = Math.min(o.target, game.objectiveProgress(o));
      const prog = Math.floor(raw);
      return `<div class="obj ${done ? 'done' : ''}">${done ? '✓' : '○'} ${o.label} <span>${prog}/${o.target}</span></div>`;
    }).join('');
    obj.innerHTML = `<div class="obj-title">Expedition ${exp.id}: ${exp.name}</div>${rows}`;
  }
  // Flare banner.
  const banner = document.getElementById('banner');
  if (game.flare && game.flare.state === 'warning') {
    banner.classList.remove('hidden');
    banner.textContent = `SOLAR FLARE IN ${Math.ceil(game.flare.timer)}s. Hide behind a planet!`;
  } else if (game.flare && game.flare.state === 'active') {
    banner.classList.remove('hidden');
    banner.textContent = 'SOLAR FLARE. Stay in shadow!';
  } else {
    banner.classList.add('hidden');
  }
}

export function addLog(ui, message, kind) {
  const log = document.getElementById('log');
  if (!log) return;
  ui.logEntries.unshift({ message, kind: kind || '' });
  if (ui.logEntries.length > 6) ui.logEntries.pop();
  log.innerHTML = ui.logEntries.map((e) =>
    `<div class="log-line ${e.kind}">${e.message}</div>`).join('');
}

export function showToast(text, ms) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = text;
  toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add('hidden'), ms || 2600);
}

export function showScreen(id) {
  for (const name of ['menu', 'pause-screen', 'event-screen', 'end-screen']) {
    const el = document.getElementById(name);
    if (el) el.classList.toggle('hidden', name !== id);
  }
  const hud = document.getElementById('hud');
  if (hud) hud.classList.toggle('hidden', id === 'menu' || id === 'end-screen');
}

export function showEnd(ui, game, won, cause) {
  const title = document.getElementById('end-title');
  const text = document.getElementById('end-text');
  const stats = document.getElementById('end-stats');
  if (won) {
    title.textContent = 'The Veil, Charted';
    text.textContent = 'Every corner of the Ember Veil is on the map, and you brought the survey home. The Cartographers\' Guild raises a glass to you.';
  } else {
    title.textContent = 'Lost in the Veil';
    text.textContent = cause || 'The skiff is gone, and the map stays blank.';
  }
  stats.innerHTML = `
    <div>Charted <b>${game.chartPct.toFixed(1)}%</b></div>
    <div>Survey data <b>${Math.floor(game.ship.data)}</b></div>
    <div>Expeditions done <b>${game.expeditionsDone}</b> / 5</div>
    <div>Time <b>${formatTime(game.timeSec)}</b></div>
    <div>Score <b>${Math.floor(game.score)}</b></div>
    <div>Rating <b>${game.rating}</b></div>`;
  showScreen('end-screen');
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
