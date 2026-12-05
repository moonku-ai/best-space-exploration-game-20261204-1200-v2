// Audio: synthesized Web Audio music + real earshot sound effects.
// Music is a slow sequencer (pad + arpeggio + a danger layer). SFX come from
// the .ogg files in game/audio/ (earshot renders) played through HTML audio
// elements, which load fine from file:// as well as http://.
'use strict';

const SFX_FILES = {
  click: 'audio/click.ogg',
  pickup: 'audio/pickup.ogg',
  scan: 'audio/scan.ogg',
  alarm: 'audio/alarm.ogg',
  explosion: 'audio/explosion.ogg',
  success: 'audio/success.ogg',
  probe: 'audio/probe.ogg',
};

export function makeAudio() {
  return {
    ctx: null, master: null, musicGain: null, sfxGain: null,
    enabled: true, musicOn: true,
    elements: {},            // name -> HTMLAudioElement
    musicTimer: null, step: 0,
    danger: false,
    ready: false,
  };
}

export function initAudio(audio) {
  if (audio.ready) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);
    audio.musicGain = audio.ctx.createGain();
    audio.musicGain.gain.value = 0.34;
    audio.musicGain.connect(audio.master);
    audio.sfxGain = audio.ctx.createGain();
    audio.sfxGain.gain.value = 0.9;
    audio.sfxGain.connect(audio.master);
    for (const [name, file] of Object.entries(SFX_FILES)) {
      const el = new Audio(file);
      el.preload = 'auto';
      audio.elements[name] = el;
    }
    audio.ready = true;
  } catch {
    audio.ready = false;
  }
}

export function resumeAudio(audio) {
  if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
}

export function playSfx(audio, name, volume = 1) {
  if (!audio.enabled) return;
  const el = audio.elements[name];
  if (el) {
    try {
      const clone = el.cloneNode();
      clone.volume = Math.max(0, Math.min(1, volume));
      clone.play().catch(() => {});
    } catch { /* a missing file must never break the game */ }
  } else {
    blip(audio, name);
  }
}

// Fallback synth blips when an .ogg file is missing (keeps the game audible).
function blip(audio, name) {
  if (!audio.ctx || !audio.enabled) return;
  const ctx = audio.ctx;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const freq = { click: 880, pickup: 1320, scan: 660, alarm: 220, explosion: 90, success: 990, probe: 520 }[name] || 440;
  osc.type = name === 'explosion' ? 'sawtooth' : 'sine';
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.5), t + 0.18);
  gain.gain.setValueAtTime(0.25, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(gain); gain.connect(audio.sfxGain);
  osc.start(t); osc.stop(t + 0.25);
}

// Music: a slow minor arpeggio over a pad, scheduled ahead in 8th notes.
// The danger layer adds a low pulsing drone while a flare or raider is active.
const SCALE = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
const ARP = [0, 2, 4, 6, 4, 2, 5, 3];

export function startMusic(audio) {
  if (!audio.ctx || audio.musicTimer) return;
  const stepDur = 0.42;
  const scheduleStep = () => {
    if (!audio.musicOn || !audio.enabled) { audio.step++; return; }
    const ctx = audio.ctx;
    const t = ctx.currentTime + 0.05;
    const note = SCALE[ARP[audio.step % ARP.length]];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = note * (audio.step % 16 >= 8 ? 0.5 : 1);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 1.8);
    osc.connect(gain); gain.connect(audio.musicGain);
    osc.start(t); osc.stop(t + stepDur * 2);
    // Pad root every bar.
    if (audio.step % 8 === 0) {
      const pad = ctx.createOscillator();
      const pg = ctx.createGain();
      pad.type = 'sine';
      pad.frequency.value = SCALE[0] / 2;
      pg.gain.setValueAtTime(0.0001, t);
      pg.gain.exponentialRampToValueAtTime(0.07, t + 0.4);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 8);
      pad.connect(pg); pg.connect(audio.musicGain);
      pad.start(t); pad.stop(t + stepDur * 8);
    }
    // Danger drone: low pulse while danger is on.
    if (audio.danger && audio.step % 2 === 0) {
      const d = ctx.createOscillator();
      const dg = ctx.createGain();
      d.type = 'sawtooth';
      d.frequency.value = 55;
      dg.gain.setValueAtTime(0.0001, t);
      dg.gain.exponentialRampToValueAtTime(0.09, t + 0.1);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 1.6);
      d.connect(dg); dg.connect(audio.musicGain);
      d.start(t); d.stop(t + stepDur * 2);
    }
    audio.step++;
  };
  audio.musicTimer = setInterval(scheduleStep, stepDur * 1000);
}

export function setMusicEnabled(audio, on) {
  audio.musicOn = on;
  if (!on && audio.musicTimer) { /* keep the timer; steps no-op while off */ }
}

export function setMuted(audio, muted) {
  audio.enabled = !muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
}
