// world.js — terrain heightfield and route scenery generation.
// The world is a height function h(x, z) (metres, x east, z north) built
// from seeded value noise, flattened around both runways, with a carved
// canyon on the dusk route and a shoreline slope on the day route.
// Rings, mail stars, birds, storm cells, thermals, clouds and trees are
// placed deterministically from the route seed, so every pilot flies the
// same sky.

export function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 974634211);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Bilinear value noise in [0, 1).
export function noise2(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  const u = smooth(xf), v = smooth(zf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const RUNWAY_ELEV = 20;
export const RUNWAY_LEN = 760;
export const RUNWAY_WID = 48;

function runwayFrame(x, z, headingDeg) {
  const r = headingDeg * Math.PI / 180;
  return { x, z, fx: Math.sin(r), fz: Math.cos(r), rx: Math.cos(r), rz: -Math.sin(r), heading: headingDeg };
}

// Signed along-track / cross-track of a point in a runway frame.
export function runwayLocal(frame, x, z) {
  const dx = x - frame.x, dz = z - frame.z;
  return { along: dx * frame.fx + dz * frame.fz, across: dx * frame.rx + dz * frame.rz };
}

function distToRunway(frame, x, z) {
  const l = runwayLocal(frame, x, z);
  const da = Math.max(0, Math.abs(l.along) - RUNWAY_LEN / 2);
  const dc = Math.max(0, Math.abs(l.across) - RUNWAY_WID / 2);
  return Math.hypot(da, dc);
}

export function makeWorld(route) {
  const start = runwayFrame(route.sx, route.sz, route.sh);
  const dest = runwayFrame(route.dx, route.dz, route.dh);
  const seed = route.seed * 7919;

  function rawHeight(x, z) {
    const n1 = noise2(x / 1500, z / 1500, seed);
    const n2 = noise2(x / 620, z / 620, seed + 5);
    const n3 = noise2(x / 240, z / 240, seed + 9);
    // Ridged mountains where the big noise crests.
    const ridge = Math.pow(Math.max(0, n1 - 0.42) / 0.58, 1.7);
    let h = -26 + route.relief * (ridge * 430 + n2 * 95 + n3 * 22);
    if (route.palette === 'day') h += (x + 500) * 0.055;           // shoreline: sea to the west
    if (route.palette === 'dusk') {                                  // canyon carved along a sine valley
      const valleyX = 260 * Math.sin(z / 1150) + 60 * Math.sin(z / 430);
      const d = Math.abs(x - valleyX);
      const wall = smooth(Math.min(1, Math.max(0, (d - 330) / 850)));
      h = -8 + n3 * 16 + wall * route.relief * (210 + n2 * 190);
    }
    if (route.palette === 'aurora') h += 36 + ridge * 55;           // high summit country
    return h;
  }

  function height(x, z) {
    let h = rawHeight(x, z);
    // Flatten an apron around each runway so take-off and landing are fair.
    for (const frame of [start, dest]) {
      const d = distToRunway(frame, x, z);
      if (d < 620) {
        const t = smooth(Math.min(1, d / 620));
        h = RUNWAY_ELEV + (h - RUNWAY_ELEV) * t;
      }
    }
    return h;
  }

  // ---- scenery and hazards, all seeded ----
  const rnd = mulberry(seed);
  const path = [{ x: route.sx, y: 150, z: route.sz + 700 },
    ...route.rings.map(r => ({ x: r[0], y: r[1], z: r[2] })),
    { x: route.dx, y: 150, z: route.dz - 800 }];

  const rings = route.rings.map((r, i) => {
    const prev = path[i], next = path[i + 2];
    const heading = Math.atan2(next.x - prev.x, next.z - prev.z);
    return { x: r[0], y: r[1], z: r[2], r: 34, heading, done: false, missed: false };
  });

  const stars = [];
  for (let i = 0; i < route.stars; i++) {
    const seg = Math.floor(rnd() * (path.length - 1));
    const t = 0.25 + rnd() * 0.6;
    const a = path[seg], b = path[seg + 1];
    stars.push({
      x: a.x + (b.x - a.x) * t + (rnd() - 0.5) * 260,
      y: a.y + (b.y - a.y) * t + (rnd() - 0.5) * 90,
      z: a.z + (b.z - a.z) * t, taken: false, phase: rnd() * 6.28,
    });
  }

  const birds = [];
  for (let i = 0; i < route.birds; i++) {
    const seg = 1 + Math.floor(rnd() * (path.length - 2));
    birds.push({
      cx: path[seg].x + (rnd() - 0.5) * 500, cy: path[seg].y + (rnd() - 0.5) * 70,
      cz: path[seg].z + (rnd() - 0.5) * 500, r: 90 + rnd() * 130,
      speed: (0.25 + rnd() * 0.3) * (rnd() < 0.5 ? -1 : 1), phase: rnd() * 6.28, hit: false,
    });
  }

  const storms = [];
  for (let i = 0; i < route.storms; i++) {
    const seg = 1 + Math.floor(rnd() * (path.length - 2));
    const side = rnd() < 0.5 ? -1 : 1;
    storms.push({
      x: path[seg].x + side * (330 + rnd() * 420), y: path[seg].y + 60 + rnd() * 90,
      z: path[seg].z + (rnd() - 0.5) * 700, r: 240 + rnd() * 130, phase: rnd() * 6.28,
    });
  }

  const thermals = [];
  for (let i = 0; i < route.thermals; i++) {
    const seg = Math.floor(rnd() * (path.length - 1));
    const a = path[seg], b = path[seg + 1], t = 0.3 + rnd() * 0.5;
    thermals.push({ x: a.x + (b.x - a.x) * t + (rnd() - 0.5) * 300, z: a.z + (b.z - a.z) * t, r: 150, phase: rnd() * 6.28 });
  }

  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 7000, y: 560 + rnd() * 460, z: rnd() * (route.dz + 2600) - 900,
      s: 130 + rnd() * 260, puffs: 4 + Math.floor(rnd() * 4), seed: rnd() * 100,
      dark: route.palette === 'storm' && rnd() < 0.55,
    });
  }

  // Trees, rocks and farmhouses scattered along the corridor; the renderer
  // only draws those near the camera.
  const decor = [];
  for (let i = 0; i < 520; i++) {
    const z = rnd() * (route.dz + 1800) - 700;
    const x = (rnd() - 0.5) * 5600;
    const h = height(x, z);
    if (h < route.water + 2) continue;
    if (distToRunway(start, x, z) < 90 || distToRunway(dest, x, z) < 90) continue;
    decor.push({ x, z, h, kind: rnd() < 0.78 ? 'tree' : 'rock', s: 0.7 + rnd() * 1.1, tone: rnd() });
  }
  for (const frame of [start, dest]) {
    for (let i = 0; i < 7; i++) {
      const along = (rnd() - 0.5) * 900, across = (rnd() < 0.5 ? -1 : 1) * (150 + rnd() * 260);
      const x = frame.x + frame.fx * along + frame.rx * across;
      const z = frame.z + frame.fz * along + frame.rz * across;
      decor.push({ x, z, h: height(x, z), kind: 'house', s: 0.9 + rnd() * 0.7, tone: rnd(), rot: rnd() * 6.28 });
    }
  }

  return { route, start, dest, height, rings, stars, birds, storms, thermals, clouds, decor, path };
}
