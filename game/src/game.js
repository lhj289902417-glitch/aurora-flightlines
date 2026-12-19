// game.js — Aurora Flightlines shell: screens (title, hangar with route
// cards and upgrade shop, briefing, flight, pause, results), keyboard /
// mouse / touch input, the main loop, scoring and saved progress.
// Flight itself lives in physics.js, the world in world.js, drawing in
// render.js and sound in audio.js.

import { W, H, ROUTES, UPGRADES, PALETTES, loadSave, storeSave } from './config.js';
import { makeWorld, RUNWAY_ELEV } from './world.js';
import { newFlight, stepFlight, clamp, DEG, say } from './physics.js';
import { drawScene, drawPlane, drawHUD, rr, panel, text } from './render.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new FlightAudio();
const save = loadSave();
audio.setMuted(save.muted);

const params = new URLSearchParams(location.search);
const FROZEN = params.has('freeze'); // screenshot staging: render, do not simulate
let screen = 'title';            // title | hangar | brief | fly | results | crashed
let paused = false;
let routeIndex = 0;
let world = makeWorld(ROUTES[0]);
let flight = newFlight(ROUTES[0], save.upgrades);
let particles = [];
let buttons = [];
let time = 0;
let result = null;
let savedThisFlight = false;
let touchMode = false;
const keys = {};
let drag = null;                 // mouse / touch steering drag
let attractT = 0;

function pal() { return PALETTES[world.route.palette]; }

function announce(msg) { if (statusEl) statusEl.textContent = msg; }

function setRoute(i, attract) {
  routeIndex = i;
  world = makeWorld(ROUTES[i]);
  flight = newFlight(ROUTES[i], save.upgrades);
  particles = [];
  savedThisFlight = false;
  if (attract) stageAttract();
}

// A gentle auto-flight used behind the title and hangar screens.
function stageAttract() {
  const r = world.rings[1] || world.rings[0];
  flight.x = r.x - Math.sin(r.heading) * 620;
  flight.z = r.z - Math.cos(r.heading) * 620;
  flight.y = Math.max(r.y + 46, world.height(flight.x, flight.z) + 190);
  flight.heading = r.heading / DEG;
  flight.pitch = 2; flight.roll = -9;
  flight.speed = 52; flight.throttle = 0.72; flight.airborne = true;
  flight.ringIndex = 1;
  if (world.rings[0]) world.rings[0].done = true;
  flight.ringsHit = 1; flight.score = 650;
}

function startFlight() {
  setRoute(routeIndex, false);
  screen = 'fly'; paused = false; result = null;
  say(flight, 'Throttle up with SHIFT — rotate at 55 kt with W');
  announce('Flight started: ' + world.route.name);
  audio.ensure(); audio.click();
}

function finishFlight() {
  const route = world.route;
  const landingPts = flight.landing ? flight.landing.total : 0;
  const timeBonus = flight.landed ? Math.max(0, Math.round((route.par - flight.time) * 6)) : 0;
  const hullBonus = flight.landed ? Math.round(flight.hull * 3) : 0;
  const total = flight.score + landingPts + timeBonus + hullBonus;
  const maxApprox = route.rings.length * 710 + route.stars * 120 + 2000 + 600;
  const frac = total / maxApprox;
  const stars = !flight.landed ? 0 : frac > 0.62 ? 3 : frac > 0.42 ? 2 : 1;
  const coins = flight.landed
    ? Math.round(route.pay * (0.45 + 0.55 * frac) + flight.starsGot * 18)
    : Math.round(flight.ringsHit * 35 + flight.starsGot * 10);
  result = { total, landingPts, timeBonus, hullBonus, stars, coins };
  if (!savedThisFlight) {
    savedThisFlight = true;
    save.coins += coins;
    if (flight.landed) {
      save.stars[routeIndex] = Math.max(save.stars[routeIndex] || 0, stars);
      save.best[routeIndex] = Math.max(save.best[routeIndex] || 0, total);
      save.unlocked = Math.max(save.unlocked, Math.min(ROUTES.length, routeIndex + 2));
    }
    storeSave(save);
  }
  screen = flight.landed ? 'results' : 'crashed';
  audio.fanfare(flight.landed && stars >= 2);
  announce(flight.landed ? 'Landed. Score ' + total : 'Crashed: ' + flight.crashWhy);
}

// ---------- input ----------

addEventListener('keydown', e => {
  audio.ensure();
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'm') { save.muted = !save.muted; audio.setMuted(save.muted); storeSave(save); }
  if (screen === 'fly') {
    if (k === 'p' || k === 'escape') paused = !paused;
    if (k === 'c') cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
    if (k === 'r' && (flight.crashed || flight.landed)) startFlight();
  } else if (k === 'enter' || k === ' ') {
    if (screen === 'title') { screen = 'hangar'; setRoute(routeIndex, true); }
    else if (screen === 'brief') startFlight();
    else if (screen === 'results' || screen === 'crashed') { screen = 'hangar'; setRoute(routeIndex, true); }
  }
  if (screen === 'hangar' && k >= '1' && k <= '6') {
    const i = Number(k) - 1;
    if (i < save.unlocked) { setRoute(i, true); screen = 'brief'; }
  }
  if (k === 'escape' && (screen === 'brief' || screen === 'results' || screen === 'crashed')) {
    screen = 'hangar'; setRoute(routeIndex, true);
  }
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}

canvas.addEventListener('pointerdown', e => {
  audio.ensure();
  if (e.pointerType === 'touch') touchMode = true;
  const p = canvasPos(e);
  for (const b of buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h && !b.disabled) {
      b.action(); return;
    }
  }
  if (screen === 'fly' && !paused) drag = { x0: p.x, y0: p.y, x: p.x, y: p.y };
});
canvas.addEventListener('pointermove', e => {
  if (drag) { const p = canvasPos(e); drag.x = p.x; drag.y = p.y; }
});
addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', e => {
  if (screen === 'fly') { flight.throttle = clamp(flight.throttle - Math.sign(e.deltaY) * 0.07, 0, 1); e.preventDefault(); }
}, { passive: false });

let cameraMode = 'chase';

function readInput(dt) {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys['w'] || keys['arrowup']) pitch += 1;
  if (keys['s'] || keys['arrowdown']) pitch -= 1;
  if (keys['a'] || keys['arrowleft']) roll -= 1;
  if (keys['d'] || keys['arrowright']) roll += 1;
  if (keys['shift']) throttleDelta += 1;
  if (keys['control'] || keys['f']) throttleDelta -= 1;
  if (keys['r']) throttleDelta += 0.7;
  if (drag) {
    roll += clamp((drag.x - drag.x0) / 130, -1, 1);
    pitch += clamp((drag.y0 - drag.y) / 130, -1, 1);
  }
  return { pitch: clamp(pitch, -1, 1), roll: clamp(roll, -1, 1), throttleDelta, brake: !!keys[' '] };
}

// ---------- buttons & screens ----------

function button(x, y, w, h, label, action, opts) {
  const o = opts || {};
  buttons.push({ x, y, w, h, action, disabled: !!o.disabled });
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = o.disabled ? 'rgba(70,84,110,0.55)' : o.primary ? '#e85a3c' : 'rgba(14,28,54,0.82)';
  ctx.fill();
  ctx.strokeStyle = o.disabled ? 'rgba(160,180,210,0.25)' : o.primary ? '#ffb37a' : 'rgba(150,200,255,0.55)';
  ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, o.size || 17, o.disabled ? '#8fa3bd' : '#ffffff', 'center', 800);
}

function drawTitle() {
  ctx.fillStyle = 'rgba(5,10,26,0.34)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'AURORA', W / 2, 118, 84, '#ffffff', 'center', 900);
  text(ctx, 'F L I G H T L I N E S', W / 2, 182, 40, '#ffd94a', 'center', 900);
  text(ctx, 'Thread the rings. Mind the fuel. Grease the landing.', W / 2, 228, 20, '#dfeaf5', 'center', 600);
  button(W / 2 - 150, 452, 300, 58, '▶   OPEN THE HANGAR', () => { screen = 'hangar'; setRoute(routeIndex, true); audio.click(); }, { primary: true, size: 19 });
  panel(ctx, W / 2 - 360, 540, 720, 118, 14);
  text(ctx, 'W / S  pitch      A / D  bank & turn      SHIFT / CTRL  throttle      SPACE  brake', W / 2, 572, 17, '#ffffff', 'center', 700);
  text(ctx, 'Mouse or touch drag steers · wheel sets throttle · C cockpit · P pause · M mute', W / 2, 602, 16, '#bfe3f5', 'center', 600);
  text(ctx, 'Six charter routes over meadows, coast, canyon, storm, night and aurora.', W / 2, 632, 16, '#ffe9a8', 'center', 600);
  text(ctx, 'Coins in the till: ' + save.coins + '   ·   Routes unlocked: ' + Math.min(save.unlocked, ROUTES.length) + ' / ' + ROUTES.length,
    W / 2, 418, 16.5, '#dfeaf5', 'center', 700);
}

function starRow(x, y, n, size) {
  for (let i = 0; i < 3; i++) {
    text(ctx, i < n ? '★' : '☆', x + i * (size + 4), y, size, i < n ? '#ffd94a' : 'rgba(200,220,245,0.45)', 'center', 900);
  }
}

function drawHangar() {
  ctx.fillStyle = 'rgba(5,10,26,0.52)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'THE HANGAR', 44, 52, 38, '#ffffff', 'left', 900);
  text(ctx, 'Pick a charter, spend your pay on the Lark, then fly.', 44, 88, 17, '#bfe3f5', 'left', 600);
  panel(ctx, W - 300, 26, 256, 52, 26);
  text(ctx, '◉  ' + save.coins + ' coins', W - 172, 53, 21, '#ffd94a', 'center', 900);

  // Route cards, two columns of three.
  ROUTES.forEach((route, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 44 + col * 386, y = 116 + row * 148, w = 368, h = 134;
    const locked = i >= save.unlocked;
    panel(ctx, x, y, w, h, 14);
    if (i === routeIndex && !locked) {
      rr(ctx, x, y, w, h, 14);
      ctx.strokeStyle = '#ffd94a'; ctx.lineWidth = 2.6; ctx.stroke();
    }
    // Palette swatch strip.
    const p = PALETTES[route.palette];
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, p.skyTop); g.addColorStop(0.55, p.skyMid); g.addColorStop(1, p.skyLow);
    rr(ctx, x + 12, y + 12, w - 24, 30, 8);
    ctx.fillStyle = g; ctx.fill();
    text(ctx, (i + 1) + '. ' + route.name, x + 20, y + 27, 19, '#ffffff', 'left', 900);
    rr(ctx, x + w - 92, y + 14, 80, 26, 13); ctx.fillStyle = 'rgba(8,16,34,0.72)'; ctx.fill();
    text(ctx, route.pay + ' ◉', x + w - 52, y + 27, 16, '#ffd94a', 'center', 900);
    text(ctx, locked ? 'Finish the route before this one to unlock.' : route.sub, x + 20, y + 62, 15.5, '#dfeaf5', 'left', 600);
    text(ctx, route.rings.length + ' rings · par ' + Math.floor(route.par / 60) + ':' + String(route.par % 60).padStart(2, '0')
      + ' · wind ' + Math.round(route.wind * 1.944) + ' kt', x + 20, y + 88, 14.5, '#9fc2e0', 'left', 600);
    starRow(x + 34, y + 114, save.stars[i] || 0, 19);
    if (save.best[i]) text(ctx, 'best ' + save.best[i].toLocaleString('en-US'), x + 118, y + 114, 14.5, '#ffe9a8', 'left', 700);
    if (locked) text(ctx, '🔒', x + w - 34, y + 108, 24, '#ffffff', 'center', 700);
    else buttons.push({ x, y, w, h, action: () => { setRoute(i, true); screen = 'brief'; audio.click(); } });
  });

  // Upgrade shop on the right.
  const sx = 856, sy = 116, sw = 380;
  panel(ctx, sx, sy, sw, 444, 14);
  text(ctx, 'UPGRADES — THE LARK', sx + 22, sy + 30, 19, '#ffd94a', 'left', 900);
  UPGRADES.forEach((up, i) => {
    const y = sy + 62 + i * 88;
    const lvl = save.upgrades[up.id];
    text(ctx, up.name, sx + 22, y + 12, 17.5, '#ffffff', 'left', 800);
    text(ctx, up.desc, sx + 22, y + 38, 14, '#9fc2e0', 'left', 600);
    for (let k = 0; k < 3; k++) {
      rr(ctx, sx + 22 + k * 34, y + 54, 28, 11, 5);
      ctx.fillStyle = k < lvl ? '#51e89a' : 'rgba(255,255,255,0.16)';
      ctx.fill();
    }
    if (lvl >= 3) {
      text(ctx, 'MAX', sx + sw - 62, y + 26, 16, '#51e89a', 'center', 900);
    } else {
      const cost = up.costs[lvl];
      button(sx + sw - 128, y + 4, 106, 44, cost + ' ◉', () => {
        if (save.coins >= cost) {
          save.coins -= cost; save.upgrades[up.id]++;
          storeSave(save); audio.ring(3);
          flight = newFlight(world.route, save.upgrades); stageAttract();
        }
      }, { disabled: save.coins < cost, size: 16 });
    }
  });
  text(ctx, 'Earn coins on every charter —', sx + 22, sy + 418, 14, '#9fc2e0', 'left', 600);
  text(ctx, 'even a bent landing pays something.', sx + 22, sy + 440, 14, '#9fc2e0', 'left', 600);

  button(44, H - 78, 240, 52, '←  TITLE', () => { screen = 'title'; setRoute(routeIndex, true); });
  text(ctx, 'Keys 1–6 jump straight to a route briefing.', 330, H - 52, 15, '#9fc2e0', 'left', 600);
}

function drawBrief() {
  const route = world.route;
  ctx.fillStyle = 'rgba(5,10,26,0.42)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 400, 92, 800, 470, 18);
  text(ctx, route.name.toUpperCase(), W / 2, 142, 40, '#ffffff', 'center', 900);
  text(ctx, route.sub, W / 2, 182, 19, '#ffd94a', 'center', 700);
  wrapText(route.brief, W / 2, 232, 690, 18.5, '#dfeaf5', 28);
  const facts = [
    ['Rings', route.rings.length + ' in order, gold one first'],
    ['Mail stars', route.stars + ' scattered — 120 pts each'],
    ['Wind', String((route.windDir + 180) % 360).padStart(3, '0') + '° at ' + Math.round(route.wind * 1.944) + ' kt'],
    ['Fuel', route.fuel + ' units' + (save.upgrades.tank ? ' (+tank)' : '') + ' — throttle discipline pays'],
    ['Landing', 'Runway ' + String(route.dh).padStart(3, '0') + '°, graded on centreline, sink and speed'],
    ['Pay', route.pay + ' coins for a clean charter, par ' + Math.floor(route.par / 60) + ':' + String(route.par % 60).padStart(2, '0')],
  ];
  facts.forEach(([k, v], i) => {
    const y = 306 + i * 34;
    text(ctx, k, W / 2 - 330, y, 16.5, '#ffd94a', 'left', 800);
    text(ctx, v, W / 2 - 170, y, 16.5, '#ffffff', 'left', 600);
  });
  button(W / 2 - 310, 492, 280, 54, '←  HANGAR', () => { screen = 'hangar'; });
  button(W / 2 + 30, 492, 280, 54, 'TAKE OFF  ▶', startFlight, { primary: true, size: 19 });
}

function wrapText(str, cx, y, maxW, size, colour, lineH) {
  ctx.font = '600 ' + size + 'px system-ui, sans-serif';
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      text(ctx, line, cx, yy, size, colour, 'center', 600);
      line = ''; yy += lineH;
    }
    line += word + ' ';
  }
  if (line) text(ctx, line, cx, yy, size, colour, 'center', 600);
}

function objectiveText() {
  if (!flight.airborne) return 'Throttle up (SHIFT), rotate at 55 kt (W)';
  if (flight.ringIndex < world.rings.length)
    return 'Thread ring ' + (flight.ringIndex + 1) + ' of ' + world.rings.length + ' — follow the gold arrow';
  return 'Land on runway ' + String(world.route.dh).padStart(3, '0') + '° — slow, straight, gentle sink';
}

function drawPause() {
  ctx.fillStyle = 'rgba(5,10,26,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 240, 190, 480, 330, 18);
  text(ctx, 'PAUSED', W / 2, 244, 38, '#ffffff', 'center', 900);
  text(ctx, 'W/S pitch · A/D bank · SHIFT/CTRL throttle', W / 2, 292, 16, '#bfe3f5', 'center', 600);
  text(ctx, 'SPACE brake · C cockpit · M ' + (save.muted ? 'unmute' : 'mute'), W / 2, 320, 16, '#bfe3f5', 'center', 600);
  button(W / 2 - 150, 352, 300, 52, 'RESUME  (P)', () => { paused = false; }, { primary: true });
  button(W / 2 - 150, 420, 300, 52, 'RESTART ROUTE', startFlight);
  button(W / 2 - 150, 488 - 24, 300, 52, 'ABANDON TO HANGAR', () => { paused = false; screen = 'hangar'; setRoute(routeIndex, true); });
}

function drawResults() {
  const route = world.route;
  ctx.fillStyle = 'rgba(5,10,26,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 380, 66, 760, 560, 18);
  if (flight.landed) {
    text(ctx, 'CHARTER COMPLETE', W / 2, 116, 38, '#51e89a', 'center', 900);
    text(ctx, flight.landing.word, W / 2, 156, 19, '#ffe9a8', 'center', 700);
    starRow(W / 2 - 58, 202, result.stars, 44);
  } else {
    text(ctx, 'THE LARK IS BENT', W / 2, 116, 38, '#ff7a6a', 'center', 900);
    text(ctx, flight.crashWhy, W / 2, 158, 19, '#ffe9a8', 'center', 700);
    text(ctx, 'The mail, mostly, survived. So did you.', W / 2, 202, 17, '#bfe3f5', 'center', 600);
  }
  const rows = [
    ['Rings threaded', flight.ringsHit + ' / ' + route.rings.length],
    ['Mail stars', String(flight.starsGot)],
    ['Flight score', flight.score.toLocaleString('en-US')],
  ];
  if (flight.landed) {
    rows.push(['Landing grade', result.landingPts.toLocaleString('en-US') + ' / 2,000']);
    rows.push(['  centreline ' + Math.round(flight.landing.centre * 100) + '% · softness ' + Math.round(flight.landing.soft * 100)
      + '% · speed ' + Math.round(flight.landing.slow * 100) + '%', '']);
    rows.push(['Time bonus', result.timeBonus.toLocaleString('en-US')]);
    rows.push(['Hull bonus', result.hullBonus.toLocaleString('en-US')]);
  }
  rows.push(['TOTAL', result.total.toLocaleString('en-US')]);
  rows.push(['Pay earned', '+' + result.coins + ' coins  (till: ' + save.coins + ')']);
  rows.forEach(([k, v], i) => {
    const y = 258 + i * 36;
    const strong = k === 'TOTAL' || k === 'Pay earned';
    text(ctx, k, W / 2 - 320, y, strong ? 19 : 16.5, strong ? '#ffd94a' : '#dfeaf5', 'left', strong ? 900 : 600);
    text(ctx, v, W / 2 + 320, y, strong ? 19 : 16.5, '#ffffff', 'right', strong ? 900 : 700);
  });
  const by = 258 + rows.length * 36 + 18;
  button(W / 2 - 330, by, 200, 52, 'HANGAR', () => { screen = 'hangar'; setRoute(routeIndex, true); });
  button(W / 2 - 110, by, 220, 52, 'FLY IT AGAIN', startFlight, { primary: true });
  const next = routeIndex + 1;
  if (flight.landed && next < ROUTES.length) {
    button(W / 2 + 130, by, 200, 52, 'NEXT ROUTE ▶', () => { setRoute(next, true); screen = 'brief'; });
  } else {
    button(W / 2 + 130, by, 200, 52, 'UPGRADES', () => { screen = 'hangar'; setRoute(routeIndex, true); });
  }
}

function drawTouchControls() {
  if (!touchMode || screen !== 'fly') return;
  button(W - 120, H - 330, 84, 64, 'THR +', () => { flight.throttle = clamp(flight.throttle + 0.15, 0, 1); }, { size: 16 });
  button(W - 120, H - 256, 84, 64, 'THR −', () => { flight.throttle = clamp(flight.throttle - 0.15, 0, 1); }, { size: 16 });
  text(ctx, 'drag to steer', 150, H - 150, 15, 'rgba(255,255,255,0.75)', 'center', 700);
}

// ---------- demo staging for screenshots ----------

function stageShot(name) {
  save.unlocked = ROUTES.length;
  save.coins = 860;
  save.stars = { 0: 3, 1: 2, 2: 2, 3: 1, 4: 0, 5: 0 };
  save.best = { 0: 4210, 1: 3980, 2: 3650, 3: 3100 };
  if (name === 'flight') {
    setRoute(0, false);
    const r = world.rings[2];
    flight.x = r.x - Math.sin(r.heading) * 440 + Math.cos(r.heading) * 175;
    flight.z = r.z - Math.cos(r.heading) * 440 - Math.sin(r.heading) * 175;
    flight.y = r.y + 30; flight.heading = r.heading / DEG + 3; flight.roll = -8; flight.pitch = 3;
    flight.speed = 54; flight.throttle = 0.78; flight.airborne = true;
    flight.ringIndex = 2; flight.ringsHit = 2; flight.starsGot = 3; flight.score = 1540; flight.time = 64;
    world.rings[0].done = world.rings[1].done = true;
    say(flight, 'Ring 2 threaded  +560');
    screen = 'fly';
  } else if (name === 'night') {
    setRoute(4, false);
    const r = world.rings[2];
    flight.x = r.x - Math.sin(r.heading) * 480 - Math.cos(r.heading) * 185;
    flight.z = r.z - Math.cos(r.heading) * 480 + Math.sin(r.heading) * 185;
    flight.y = r.y + 34; flight.heading = r.heading / DEG - 3; flight.roll = 11; flight.pitch = 2;
    flight.speed = 57; flight.throttle = 0.82; flight.airborne = true;
    flight.ringIndex = 2; flight.ringsHit = 2; flight.starsGot = 5; flight.score = 1910; flight.time = 82;
    world.rings[0].done = world.rings[1].done = true;
    say(flight, 'Mail star collected  +120  (5)');
    screen = 'fly';
  } else if (name === 'hangar') {
    setRoute(2, true);
    screen = 'hangar';
  } else if (name === 'landing') {
    setRoute(1, false);
    const d = world.dest;
    flight.x = d.x - d.fx * 560 + d.rx * 46; flight.z = d.z - d.fz * 560 + d.rz * 46;
    flight.y = RUNWAY_ELEV + 74; flight.heading = d.heading + 2; flight.roll = -4; flight.pitch = -3;
    flight.speed = 36; flight.throttle = 0.34; flight.airborne = true;
    flight.ringIndex = world.rings.length; flight.ringsHit = 5; flight.starsGot = 7;
    flight.score = 3480; flight.time = 141; flight.fuel = flight.fuelMax * 0.42;
    world.rings.forEach(r => { r.done = true; });
    say(flight, 'All rings flown — line up for landing');
    screen = 'fly';
  } else if (name === 'title') {
    setRoute(0, true);
    screen = 'title';
  }
}

// ---------- main loop ----------

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  time += dt;
  buttons = [];

  if (screen === 'fly' && !paused && !FROZEN) {
    const input = readInput(dt);
    // Two physics substeps keep ring crossings honest at low frame rates.
    let events = [];
    events = events.concat(stepFlight(flight, input, world, save.upgrades, dt / 2));
    events = events.concat(stepFlight(flight, input, world, save.upgrades, dt / 2));
    for (const ev of events) {
      if (ev === 'ring') audio.ring(flight.combo);
      else if (ev === 'star') audio.star();
      else if (ev === 'bird' || ev === 'crash') audio.thud();
      else if (ev === 'thunder') audio.thunder();
      else if (ev === 'takeoff' || ev === 'touchdown') audio.click();
      else if (ev === 'miss') audio.warn();
    }
    // Exhaust vapour from the tail, wingtip trails in hard turns.
    if (flight.throttle > 0.25 && Math.random() < 0.85) {
      const hr = flight.heading * DEG;
      particles.push({
        x: flight.x - Math.sin(hr) * 7 + (Math.random() - 0.5) * 2,
        y: flight.y - 0.6, z: flight.z - Math.cos(hr) * 7 + (Math.random() - 0.5) * 2,
        life: 0.9, size: 2.6 + Math.random() * 2.4,
      });
    }
    if (Math.abs(flight.roll) > 34 && flight.airborne) {
      const hr = flight.heading * DEG, rx = Math.cos(hr), rz = -Math.sin(hr);
      for (const side of [-1, 1]) particles.push({
        x: flight.x + rx * side * 8.5, y: flight.y, z: flight.z + rz * side * 8.5, life: 0.55, size: 2,
      });
    }
    if ((flight.landed || flight.crashed) && screen === 'fly') {
      // Let the moment read for a beat, then show the card.
      if (!frame.endT) frame.endT = time + 1.15;
      if (time >= frame.endT) { frame.endT = 0; finishFlight(); }
    }
    audio.updateFlight(flight.throttle, flight.speed, true);
  } else {
    // Attract flight drifts gently behind menus.
    attractT += dt;
    if (screen === 'title' || screen === 'hangar' || screen === 'brief') {
      const r = world.rings[1] || world.rings[0];
      flight.roll = Math.sin(attractT * 0.5) * 13;
      flight.pitch = 2 + Math.sin(attractT * 0.8) * 2.4;
      flight.y = Math.max(r.y + 46, world.height(flight.x, flight.z) + 190) + Math.sin(attractT * 0.6) * 9;
      flight.x += Math.sin(flight.heading * DEG) * dt * 9;
      flight.z += Math.cos(flight.heading * DEG) * dt * 9;
      if (Math.hypot(flight.x - r.x, flight.z - r.z) < 260) stageAttract();
    }
    audio.updateFlight(0, 0, false);
  }
  particles = particles.filter(p => (p.life -= dt) > 0);
  for (const p of particles) { p.y += dt * 2.2; p.size += dt * 5; }

  drawScene(ctx, world, flight, pal(), time, screen === 'fly' ? cameraMode : 'chase', particles);
  drawPlane(ctx, flight, time, screen === 'fly' ? cameraMode : 'chase');

  if (screen === 'title') drawTitle();
  else if (screen === 'hangar') drawHangar();
  else if (screen === 'brief') drawBrief();
  else if (screen === 'fly') {
    drawHUD(ctx, world, flight, time, objectiveText());
    drawTouchControls();
    if (paused) drawPause();
  } else if (screen === 'results' || screen === 'crashed') {
    drawResults();
  }
}

const shot = params.get('shot');
if (shot) stageShot(shot);
else if (params.get('route')) { setRoute(clamp(Number(params.get('route')) || 0, 0, ROUTES.length - 1), true); screen = 'hangar'; }
else setRoute(0, true); // dawn meadows backdrop for the title

requestAnimationFrame(frame);
