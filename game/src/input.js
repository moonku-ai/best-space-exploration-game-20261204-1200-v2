// Input is state, not events: handlers write into this object, the update
// step reads it. Keyboard, mouse and touch all feed the same fields.
'use strict';

export function makeInput() {
  return {
    keys: new Set(),
    thrust: false, brake: false, pulse: false,
    aimX: 0, aimY: 0,          // world coordinates the ship steers toward
    mouseX: 0, mouseY: 0,      // screen coordinates of the pointer
    mouseDown: false,
    // Edge-triggered actions, consumed by the game loop each frame.
    pressed: new Set(),
    joystick: { active: false, dx: 0, dy: 0 },
  };
}

export function bindInput(input, canvas, callbacks) {
  const KEYMAP = {
    KeyW: 'thrust', ArrowUp: 'thrust',
    KeyS: 'brake', ArrowDown: 'brake',
    Space: 'pulse',
  };
  const ACTION_KEYS = {
    KeyE: 'interact', KeyQ: 'probe', KeyM: 'map', KeyP: 'pause',
    Escape: 'pause', Enter: 'confirm', KeyL: 'log',
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const held = KEYMAP[e.code];
    if (held) { input.keys.add(held); e.preventDefault(); }
    const action = ACTION_KEYS[e.code];
    if (action) {
      input.pressed.add(action);
      if (callbacks && callbacks[action]) callbacks[action]();
      if (e.code === 'Space') e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    const held = KEYMAP[e.code];
    if (held) input.keys.delete(held);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouseDown = false;
    input.joystick.active = false;
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - rect.left;
    input.mouseY = e.clientY - rect.top;
  });
  canvas.addEventListener('pointerdown', (e) => {
    input.mouseDown = true;
    const rect = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - rect.left;
    input.mouseY = e.clientY - rect.top;
  });
  window.addEventListener('pointerup', () => { input.mouseDown = false; });

  // Touch: left half is a virtual joystick (thrust + steer), right half aims.
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    for (const t of e.changedTouches) {
      const x = t.clientX - rect.left;
      const y = t.clientY - rect.top;
      if (x < rect.width * 0.45 && !input.joystick.active) {
        input.joystick = { active: true, id: t.identifier, ox: x, oy: y, dx: 0, dy: 0 };
      } else {
        input.mouseX = x; input.mouseY = y;
      }
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    for (const t of e.changedTouches) {
      const x = t.clientX - rect.left;
      const y = t.clientY - rect.top;
      if (input.joystick.active && t.identifier === input.joystick.id) {
        const dx = (x - input.joystick.ox) / 70;
        const dy = (y - input.joystick.oy) / 70;
        const len = Math.hypot(dx, dy) || 1;
        const cl = Math.min(1, len);
        input.joystick.dx = (dx / len) * cl;
        input.joystick.dy = (dy / len) * cl;
      } else {
        input.mouseX = x; input.mouseY = y;
      }
    }
  }, { passive: false });
  const endTouch = (e) => {
    for (const t of e.changedTouches) {
      if (input.joystick.active && t.identifier === input.joystick.id) {
        input.joystick = { active: false, dx: 0, dy: 0 };
      }
    }
  };
  canvas.addEventListener('touchend', endTouch);
  canvas.addEventListener('touchcancel', endTouch);
}

// Read the held keys into the frame's control fields. Called once per update.
export function pollInput(input, camera) {
  input.thrust = input.keys.has('thrust') || input.mouseDown || (input.joystick.active && Math.hypot(input.joystick.dx, input.joystick.dy) > 0.25);
  input.brake = input.keys.has('brake');
  input.pulse = input.keys.has('pulse');
  // Aim: mouse position in world space; with the joystick, aim along the stick.
  if (input.joystick.active && Math.hypot(input.joystick.dx, input.joystick.dy) > 0.25) {
    input.aimX = camera.x + input.joystick.dx * 300;
    input.aimY = camera.y + input.joystick.dy * 300;
  } else {
    input.aimX = camera.x + (input.mouseX - camera.viewW / 2) / camera.zoom;
    input.aimY = camera.y + (input.mouseY - camera.viewH / 2) / camera.zoom;
  }
  input.pressed.clear();
}
