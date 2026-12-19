// physics.js — the flight model. A forgiving arcade model with real
// decisions in it: throttle against drag and gravity, lift that fades
// into a stall, banked turns, wind drift, thermal lift, storm turbulence,
// fuel burn, bird strikes and a graded runway landing.

import { RUNWAY_ELEV, RUNWAY_LEN, RUNWAY_WID, runwayLocal } from './world.js';

export const DEG = Math.PI / 180;

export function newFlight(route, upgrades) {
  return {
    x: route.sx, y: RUNWAY_ELEV + 2.2, z: route.sz - 300,
    heading: route.sh, pitch: 0, roll: 0,
    speed: 0, throttle: 0, vy: 0,
    fuel: route.fuel * (1 + upgrades.tank * 0.22),
    fuelMax: route.fuel * (1 + upgrades.tank * 0.22),
    hull: 100 + upgrades.hull * 25, hullMax: 100 + upgrades.hull * 25,
    airborne: false, landed: false, crashed: false, crashWhy: '',
    ringIndex: 0, ringsHit: 0, starsGot: 0, score: 0, combo: 0,
    time: 0, shake: 0, stall: false, inThermal: false, inStorm: false,
    landing: null, message: '', messageT: 0, warnT: 0,
  };
}

export function stallSpeed(upgrades) { return 24 - upgrades.wings * 2.2; }
export function maxThrust(upgrades) { return 13.5 + upgrades.engine * 2.4; }

// input: { pitch: -1..1 (1 = climb), roll: -1..1, throttleDelta, brake }
// Returns a list of event strings the game layer turns into sound/score.
export function stepFlight(f, input, world, upgrades, dt) {
  const route = world.route;
  const events = [];
  if (f.crashed || f.landed) return events;
  f.time += dt;
  f.shake = Math.max(0, f.shake - dt * 2.2);
  if (f.messageT > 0) f.messageT -= dt;

  // --- controls ---
  f.throttle = clamp(f.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (f.fuel <= 0) f.throttle = 0;
  const authority = clamp(f.speed / 42, 0.25, 1);          // controls bite with airflow
  const targetRoll = input.roll * (52 + upgrades.wings * 5);
  f.roll += (targetRoll - f.roll) * Math.min(1, dt * 3.2);
  const pitchRate = input.pitch * 26 * authority;
  f.pitch = clamp(f.pitch + pitchRate * dt, -32, 30);
  if (!input.pitch) f.pitch += (0 - f.pitch) * Math.min(1, dt * 0.55); // gentle self-trim
  // Banked turn: heading change grows with bank, shrinks with speed.
  if (f.airborne) f.heading = (f.heading + Math.tan(f.roll * DEG) * 620 / Math.max(f.speed, 26) * dt * 0.95 + 360) % 360;

  // --- forces along the flight path ---
  const thrust = f.throttle * maxThrust(upgrades) * (f.fuel > 0 ? 1 : 0);
  const drag = 0.0038 * f.speed * f.speed + (input.brake ? 5.5 : 0);
  const gravityAlong = -9.81 * Math.sin(f.pitch * DEG) * 0.82;
  f.speed = Math.max(0, f.speed + (thrust - drag + gravityAlong) * dt);

  // --- lift, stall, vertical speed ---
  const stall = stallSpeed(upgrades);
  f.stall = f.airborne && f.speed < stall;
  const liftFactor = clamp((f.speed - stall * 0.55) / (stall * 0.9), 0, 1);
  let vy = Math.sin(f.pitch * DEG) * f.speed * liftFactor;
  if (f.stall) { vy -= (stall - f.speed) * 0.55; f.pitch -= dt * 14; }  // nose drops in a stall

  // Thermals: columns of rising air over sun-warmed ground.
  f.inThermal = false;
  for (const th of world.thermals) {
    const d = Math.hypot(f.x - th.x, f.z - th.z);
    if (d < th.r && f.y < 900) { vy += 7.5 * (1 - d / th.r); f.inThermal = true; }
  }
  // Storm cells: turbulence, sink and slow hull damage.
  f.inStorm = false;
  for (const st of world.storms) {
    const d = Math.hypot(f.x - st.x, f.z - st.z);
    if (d < st.r && Math.abs(f.y - st.y) < 260) {
      f.inStorm = true;
      vy += Math.sin(f.time * 7.3 + st.phase) * 6 - 2.5;
      f.roll += Math.sin(f.time * 5.1 + st.phase * 2) * dt * 26;
      f.hull -= dt * (2.6 - upgrades.hull * 0.5);
      f.shake = Math.max(f.shake, 0.45);
      if (Math.random() < dt * 0.25) events.push('thunder');
    }
  }
  f.vy = vy;

  // --- integrate position, with wind drift ---
  const hr = f.heading * DEG;
  const windR = route.windDir * DEG;
  const gust = 1 + 0.35 * Math.sin(f.time * 0.7) * (route.wind / 9);
  const wx = Math.sin(windR) * route.wind * gust;
  const wz = Math.cos(windR) * route.wind * gust;
  const groundSpeed = f.speed * Math.cos(f.pitch * DEG);
  const prevX = f.x, prevY = f.y, prevZ = f.z;
  if (f.airborne || f.speed > 1) {
    f.x += (Math.sin(hr) * groundSpeed + wx) * dt;
    f.z += (Math.cos(hr) * groundSpeed + wz) * dt;
  }
  f.y += vy * dt;

  // --- fuel ---
  if (f.fuel > 0) f.fuel = Math.max(0, f.fuel - dt * (0.09 + f.throttle * 0.40));

  // --- ground contact: take-off, landing, or crash ---
  const ground = Math.max(world.height(f.x, f.z), route.water);
  const gearY = ground + 2.2;
  if (!f.airborne) {
    f.y = gearY;
    if (f.speed > stall + 4 && input.pitch > 0.15) {
      f.airborne = true; f.y = gearY + 1.5;
      events.push('takeoff'); say(f, 'Airborne — climb to the first ring');
    } else if (f.speed > 58) { // ran out of runway at speed
      const l = runwayLocal(world.start, f.x, f.z);
      if (Math.abs(l.along) > RUNWAY_LEN / 2 + 60) crash(f, 'Ran off the end of the runway', events);
    }
  } else if (f.y <= gearY) {
    const dest = runwayLocal(world.dest, f.x, f.z);
    const start = runwayLocal(world.start, f.x, f.z);
    const onDest = Math.abs(dest.along) < RUNWAY_LEN / 2 && Math.abs(dest.across) < RUNWAY_WID / 2 + 6;
    const onStart = Math.abs(start.along) < RUNWAY_LEN / 2 && Math.abs(start.across) < RUNWAY_WID / 2 + 6;
    const align = Math.abs(angleDiff(f.heading, world.dest.heading));
    if (onDest && align < 38 && vy > -7.5 && f.speed < 62 && f.ringIndex >= world.rings.length) {
      f.y = RUNWAY_ELEV + 2.2;
      f.landing = gradeLanding(f, dest, align, vy);
      f.landed = true;
      events.push('landed');
    } else if (onDest && f.ringIndex < world.rings.length) {
      crash(f, 'Touched down before flying the rings', events);
    } else if (onStart && vy > -6 && f.speed < 58) {
      f.airborne = false; f.y = gearY; f.pitch = 0; say(f, 'Back on the home strip — go again');
      events.push('touchdown');
    } else if (ground <= route.water + 0.5 && route.water > -5) {
      crash(f, 'Ditched in the water', events);
    } else {
      crash(f, vy < -9 ? 'Hit the ground too hard' : 'Struck the terrain', events);
    }
  }
  if (f.y > 1500) { f.y = 1500; f.pitch = Math.min(f.pitch, 0); }

  // --- rings: pass through the hoop in order ---
  const ring = world.rings[f.ringIndex];
  if (ring && f.airborne) {
    const fx = Math.sin(ring.heading), fz = Math.cos(ring.heading);
    const before = (prevX - ring.x) * fx + (prevZ - ring.z) * fz;
    const after = (f.x - ring.x) * fx + (f.z - ring.z) * fz;
    if (before < 0 && after >= 0) {
      // Interpolate the crossing point and measure from the hoop centre.
      const t = before / (before - after);
      const cx = prevX + (f.x - prevX) * t, cy = prevY + (f.y - prevY) * t, cz = prevZ + (f.z - prevZ) * t;
      const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
      if (off < ring.r) {
        ring.done = true; f.ringsHit++; f.combo++;
        const pts = 500 + (f.combo - 1) * 60 + (off < ring.r * 0.4 ? 150 : 0);
        f.score += pts;
        say(f, off < ring.r * 0.4 ? `Dead centre! +${pts}` : `Ring ${f.ringsHit} threaded  +${pts}`);
        events.push('ring');
      } else {
        ring.missed = true; f.combo = 0;
        say(f, 'Ring missed — no points, keep flying');
        events.push('miss');
      }
      f.ringIndex++;
      if (f.ringIndex >= world.rings.length) say(f, 'All rings flown — line up for landing');
    }
  }

  // --- mail stars ---
  for (const s of world.stars) {
    if (!s.taken && Math.hypot(f.x - s.x, f.y - s.y, f.z - s.z) < 42) {
      s.taken = true; f.starsGot++; f.score += 120;
      say(f, `Mail star collected  +120  (${f.starsGot})`);
      events.push('star');
    }
  }

  // --- birds ---
  for (const b of world.birds) {
    if (b.hit) continue;
    const bx = b.cx + Math.cos(f.time * b.speed + b.phase) * b.r;
    const bz = b.cz + Math.sin(f.time * b.speed + b.phase) * b.r;
    const by = b.cy + Math.sin(f.time * 0.9 + b.phase) * 14;
    if (f.airborne && Math.hypot(f.x - bx, f.y - by, f.z - bz) < 26) {
      b.hit = true;
      const dmg = Math.max(4, 13 - upgrades.hull * 3);
      f.hull -= dmg; f.shake = 1; f.combo = 0;
      say(f, `Bird strike! Hull -${dmg}`);
      events.push('bird');
    }
  }

  if (f.hull <= 0 && !f.crashed) crash(f, 'The airframe gave up', events);
  return events;
}

function gradeLanding(f, dest, align, vy) {
  const centre = clamp(1 - Math.abs(dest.across) / (RUNWAY_WID / 2), 0, 1);
  const soft = clamp(1 - Math.abs(vy) / 7.5, 0, 1);
  const slow = clamp(1 - Math.max(0, f.speed - 30) / 32, 0, 1);
  const straight = clamp(1 - align / 38, 0, 1);
  const zone = clamp(1 - Math.abs(dest.along + 120) / (RUNWAY_LEN / 2), 0, 1);
  const total = Math.round(2000 * (centre * 0.3 + soft * 0.3 + slow * 0.15 + straight * 0.15 + zone * 0.1));
  const word = total > 1650 ? 'Greased it — a textbook landing'
    : total > 1250 ? 'Smooth arrival, passengers applaud'
    : total > 850 ? 'Firm but fair touchdown'
    : 'Any landing you walk away from…';
  return { total, centre, soft, slow, straight, zone, word, sink: vy, speed: f.speed, across: dest.across };
}

function crash(f, why, events) {
  if (f.crashed) return;
  f.crashed = true; f.crashWhy = why; f.shake = 1.4;
  events.push('crash');
}

export function say(f, text) { f.message = text; f.messageT = 3.4; }
export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function angleDiff(a, b) { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }
