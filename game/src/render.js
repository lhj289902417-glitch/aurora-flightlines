// render.js — pseudo-3D chase camera over a projected heightfield.
// Everything is Canvas 2D: sky gradient with sun, moon, stars or aurora;
// terrain quads coloured by height, slope and field pattern with distance
// fog; runways with markings and lights; glowing rings, mail stars,
// birds, storm cells, thermals and clouds; a hand-drawn prop plane in
// frame; and a lit instrument HUD (compass, speed and altitude tapes,
// attitude ball, fuel / throttle / hull, minimap).

import { W, H } from './config.js';
import { hash2, noise2, RUNWAY_ELEV, RUNWAY_LEN, RUNWAY_WID } from './world.js';
import { clamp, DEG, angleDiff } from './physics.js';

export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function panel(ctx, x, y, w, h, r) {
  rr(ctx, x, y, w, h, r || 12);
  ctx.fillStyle = 'rgba(8, 16, 34, 0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(150, 200, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px system-ui, sans-serif';
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color || '#fff';
  ctx.fillText(str, x, y);
}

// Camera sits behind and above the plane, looking along its heading with
// a touch of pitch so climbs and dives read on screen.
export function makeCamera(f, mode, shake, time) {
  const hr = f.heading * DEG;
  const fx = Math.sin(hr), fz = Math.cos(hr);
  const back = mode === 'cockpit' ? -2 : 30;
  const up = mode === 'cockpit' ? 2.4 : 10.5;
  const shX = shake ? (Math.random() - 0.5) * shake * 14 : 0;
  const shY = shake ? (Math.random() - 0.5) * shake * 10 : 0;
  const cam = {
    x: f.x - fx * back, y: f.y + up, z: f.z - fz * back,
    fx, fz, rx: Math.cos(hr), rz: -Math.sin(hr),
    pitch: f.pitch * 0.45 * DEG, f: 780, shX, shY, time,
  };
  cam.cosP = Math.cos(cam.pitch); cam.sinP = Math.sin(cam.pitch);
  return cam;
}

export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const right = dx * cam.rx + dz * cam.rz;
  const fwdFlat = dx * cam.fx + dz * cam.fz;
  const depth = fwdFlat * cam.cosP + dy * cam.sinP;
  if (depth < 6) return null;
  const up = -fwdFlat * cam.sinP + dy * cam.cosP;
  const s = cam.f / depth;
  return { x: W / 2 + right * s + cam.shX, y: H * 0.52 - up * s + cam.shY, s, depth };
}

function fogMix(rgb, fog, t) {
  return 'rgb(' + Math.round(rgb[0] + (fog[0] - rgb[0]) * t) + ',' +
    Math.round(rgb[1] + (fog[1] - rgb[1]) * t) + ',' +
    Math.round(rgb[2] + (fog[2] - rgb[2]) * t) + ')';
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export function drawSky(ctx, pal, route, f, time) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, pal.skyTop); g.addColorStop(0.45, pal.skyMid);
  g.addColorStop(0.78, pal.skyLow); g.addColorStop(1, pal.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const night = route.palette === 'night' || route.palette === 'aurora';
  if (night) {
    for (let i = 0; i < 170; i++) {
      const sx = hash2(i, 7, route.seed) * W;
      const sy = hash2(i, 13, route.seed) * H * 0.55;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(time * 1.4 + i));
      ctx.fillStyle = 'rgba(255,255,255,' + (0.75 * tw).toFixed(2) + ')';
      ctx.fillRect(sx, sy, hash2(i, 21, 3) > 0.85 ? 2.4 : 1.4, 1.4);
    }
  }
  if (route.palette === 'aurora') drawAurora(ctx, time);

  // Sun or moon with a soft halo, drifting slowly against heading.
  const sunX = W * pal.sunX - angleDiff(f.heading, 0) * 1.1;
  const sunY = H * pal.sunY;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, night ? 105 : 190);
  halo.addColorStop(0, night ? 'rgba(220,232,255,0.5)' : 'rgba(255,240,190,0.75)');
  halo.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.beginPath(); ctx.arc(sunX, sunY, night ? 26 : 34, 0, 6.29);
  ctx.fillStyle = pal.sun; ctx.fill();
  if (night) { // crescent shadow + craters
    ctx.beginPath(); ctx.arc(sunX + 15, sunY - 6, 21, 0, 6.29);
    ctx.fillStyle = pal.skyMid; ctx.globalAlpha = 0.88; ctx.fill(); ctx.globalAlpha = 1;
  }
}

function drawAurora(ctx, time) {
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = -40; x <= W + 40; x += 32) {
      const y = 66 + band * 44 + Math.sin(x / 260 + time * 0.35 + band * 1.7) * 30
        + Math.sin(x / 97 - time * 0.22) * 12;
      if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let x = W + 40; x >= -40; x -= 32) {
      const y = 150 + band * 44 + Math.sin(x / 260 + time * 0.35 + band * 1.7) * 30;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 40, 0, 260);
    g.addColorStop(0, 'rgba(90,255,190,' + (0.20 - band * 0.05) + ')');
    g.addColorStop(1, 'rgba(90,200,255,0)');
    ctx.fillStyle = g; ctx.fill();
  }
}

// Distant ridge silhouette so the horizon is never a flat line.
function drawFarRidge(ctx, pal, route, f) {
  ctx.beginPath();
  ctx.moveTo(0, H * 0.62);
  for (let x = 0; x <= W; x += 26) {
    const n = noise2((x + f.heading * 14) / 210, route.seed, 99);
    const n2 = noise2((x + f.heading * 14) / 70, route.seed + 4, 99);
    ctx.lineTo(x, H * 0.60 - n * 118 * Math.min(route.relief, 1.6) - n2 * 26);
  }
  ctx.lineTo(W, H * 0.62); ctx.closePath();
  ctx.fillStyle = fogMix(hexRgb(pal.rock), pal.fog, 0.62);
  ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
}

function terrainColor(pal, route, h, slope, cellHash, dist) {
  let rgb;
  if (h <= route.water + 0.4 && route.water > -5) {
    rgb = hexRgb(cellHash > 0.6 ? pal.waterHi : pal.water);
  } else if (h > 330) rgb = hexRgb(pal.snow);
  else if (h > 235 || slope > 0.85) rgb = hexRgb(pal.rock);
  else if (cellHash < 0.30) rgb = hexRgb(pal.field[Math.floor(cellHash * 40) % 3]);
  else if (cellHash < 0.52) rgb = hexRgb(pal.tree);
  else rgb = hexRgb(pal.grass[clamp(Math.floor(h / 70) + (cellHash > 0.8 ? 1 : 0), 0, 3)]);
  const shade = clamp(1 - slope * 0.28, 0.62, 1.08);
  rgb = rgb.map(v => clamp(v * shade, 0, 255));
  const fogT = clamp((dist - 650) / 2100, 0, 0.96);
  return fogMix(rgb, pal.fog, fogT);
}

function drawTerrain(ctx, world, pal, cam, f) {
  const route = world.route;
  const cell = 115, range = 2650;
  const gx0 = Math.floor((f.x - range) / cell), gx1 = Math.ceil((f.x + range) / cell);
  const gz0 = Math.floor((f.z - range) / cell), gz1 = Math.ceil((f.z + range) / cell);
  const heights = new Map();
  const hAt = (gx, gz) => {
    const key = gx * 100000 + gz;
    if (!heights.has(key)) heights.set(key, world.height(gx * cell, gz * cell));
    return heights.get(key);
  };
  const quads = [];
  for (let gx = gx0; gx < gx1; gx++) {
    for (let gz = gz0; gz < gz1; gz++) {
      const x0 = gx * cell, z0 = gz * cell, x1 = x0 + cell, z1 = z0 + cell;
      const cx = x0 + cell / 2, cz = z0 + cell / 2;
      const dist = Math.hypot(cx - f.x, cz - f.z);
      if (dist > range) continue;
      const hs = [hAt(gx, gz), hAt(gx + 1, gz), hAt(gx + 1, gz + 1), hAt(gx, gz + 1)];
      const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z], i) =>
        project(cam, x, Math.max(hs[i], route.water), z));
      if (pts.some(p => !p)) continue;
      const slope = (Math.max(...hs) - Math.min(...hs)) / cell;
      const avgH = (hs[0] + hs[1] + hs[2] + hs[3]) / 4;
      quads.push({ pts, depth: dist, color: terrainColor(pal, route, avgH, slope, hash2(gx, gz, route.seed), dist) });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    ctx.beginPath();
    ctx.moveTo(q.pts[0].x, q.pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(q.pts[i].x, q.pts[i].y);
    ctx.closePath();
    ctx.fillStyle = q.color;
    ctx.fill();
    ctx.strokeStyle = q.color; ctx.lineWidth = 1; ctx.stroke(); // hide seams
  }
}

function poly(ctx, cam, points, fill) {
  const pts = points.map(p => project(cam, p[0], p[1], p[2]));
  if (pts.some(p => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  return true;
}

function drawRunway(ctx, world, pal, cam, frame, isDest, time) {
  const L = RUNWAY_LEN / 2, Wd = RUNWAY_WID / 2, y = RUNWAY_ELEV + 0.4;
  const P = (along, across, yy) => [
    frame.x + frame.fx * along + frame.rx * across,
    yy === undefined ? y : yy,
    frame.z + frame.fz * along + frame.rz * across,
  ];
  poly(ctx, cam, [P(-L - 26, -Wd - 16), P(L + 26, -Wd - 16), P(L + 26, Wd + 16), P(-L - 26, Wd + 16)], 'rgba(60,64,58,0.85)');
  poly(ctx, cam, [P(-L, -Wd), P(L, -Wd), P(L, Wd), P(-L, Wd)], '#33373f');
  // Threshold piano keys + centreline dashes + touchdown zone.
  for (let i = -3; i <= 3; i++) {
    if (!i) continue;
    poly(ctx, cam, [P(-L + 8, i * 6 - 2), P(-L + 52, i * 6 - 2), P(-L + 52, i * 6 + 2), P(-L + 8, i * 6 + 2)], '#e8ecf2');
  }
  for (let a = -L + 90; a < L - 60; a += 92) {
    poly(ctx, cam, [P(a, -1.6), P(a + 44, -1.6), P(a + 44, 1.6), P(a, 1.6)], '#f2f5f9');
  }
  poly(ctx, cam, [P(-L + 130, -13), P(-L + 190, -13), P(-L + 190, -7), P(-L + 130, -7)], '#e8ecf2');
  poly(ctx, cam, [P(-L + 130, 7), P(-L + 190, 7), P(-L + 190, 13), P(-L + 130, 13)], '#e8ecf2');
  // Edge lights and green threshold bar; destination lights pulse.
  for (let a = -L; a <= L; a += 76) {
    for (const side of [-1, 1]) {
      const p = project(cam, ...P(a, side * (Wd + 5), y + 1.6));
      if (!p) continue;
      const glow = isDest ? 0.65 + 0.35 * Math.sin(time * 4 + a / 40) : 0.8;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 2.6 * p.s * 0.14), 0, 6.29);
      ctx.fillStyle = 'rgba(255,224,150,' + glow + ')'; ctx.fill();
    }
  }
  for (let i = -4; i <= 4; i++) {
    const p = project(cam, ...P(-L - 4, i * 6, y + 1.6));
    if (!p) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 3 * p.s * 0.14), 0, 6.29);
    ctx.fillStyle = '#51ff9a'; ctx.fill();
  }
  // PAPI lights beside the touchdown zone: two white, two red when on slope.
  for (let i = 0; i < 4; i++) {
    const p = project(cam, ...P(-L + 150, -Wd - 14 - i * 7, y + 2));
    if (!p) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, 4.4 * p.s * 0.14), 0, 6.29);
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4a4a'; ctx.fill();
  }
  // Control tower + hangar boxes.
  const tower = P(-L + 210, -Wd - 95);
  drawBox(ctx, cam, tower[0], RUNWAY_ELEV, tower[2], 16, 42, 16, '#8a93a5', '#5d6577');
  drawBox(ctx, cam, tower[0], RUNWAY_ELEV + 42, tower[2], 24, 11, 24, '#bfe3f5', '#7fb6d4');
  const hangar = P(-L + 320, Wd + 85);
  drawBox(ctx, cam, hangar[0], RUNWAY_ELEV, hangar[2], 58, 20, 42, '#9c6b4f', '#7a5138');
}

function drawBox(ctx, cam, x, yBase, z, w, h, d, face, side) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  // Simple axis-aligned box: draw the three faces that can face a pilot.
  const top = c.map(([sx, sz]) => [x + sx * w / 2, yBase + h, z + sz * d / 2]);
  poly(ctx, cam, top, face);
  poly(ctx, cam, [[x - w / 2, yBase, z - d / 2], [x + w / 2, yBase, z - d / 2],
    [x + w / 2, yBase + h, z - d / 2], [x - w / 2, yBase + h, z - d / 2]], side);
  poly(ctx, cam, [[x - w / 2, yBase, z - d / 2], [x - w / 2, yBase, z + d / 2],
    [x - w / 2, yBase + h, z + d / 2], [x - w / 2, yBase + h, z - d / 2]], face);
  poly(ctx, cam, [[x + w / 2, yBase, z - d / 2], [x + w / 2, yBase, z + d / 2],
    [x + w / 2, yBase + h, z + d / 2], [x + w / 2, yBase + h, z - d / 2]], side);
}

function drawDecor(ctx, world, pal, cam, item, time) {
  const p = project(cam, item.x, item.h, item.z);
  if (!p || p.depth > 2400) return;
  const s = p.s * item.s;
  if (item.kind === 'tree') {
    const th = 17 * s;
    if (th < 3) return;
    ctx.fillStyle = '#5a4230';
    ctx.fillRect(p.x - 0.8 * s, p.y - th * 0.32, 1.6 * s, th * 0.32);
    for (let i = 0; i < 3; i++) {
      const wdt = (15 - i * 3.6) * s, yy = p.y - th * (0.3 + i * 0.24);
      ctx.beginPath();
      ctx.moveTo(p.x - wdt / 2, yy); ctx.lineTo(p.x, yy - th * 0.42); ctx.lineTo(p.x + wdt / 2, yy);
      ctx.closePath();
      ctx.fillStyle = i === 2 ? pal.tree : shade(pal.tree, 0.82 + i * 0.1);
      ctx.fill();
    }
  } else if (item.kind === 'rock') {
    const wdt = 15 * s, hgt = 9 * s;
    if (wdt < 3) return;
    ctx.beginPath();
    ctx.moveTo(p.x - wdt / 2, p.y); ctx.lineTo(p.x - wdt * 0.18, p.y - hgt);
    ctx.lineTo(p.x + wdt * 0.3, p.y - hgt * 0.75); ctx.lineTo(p.x + wdt / 2, p.y);
    ctx.closePath(); ctx.fillStyle = shade(pal.rock, 0.9); ctx.fill();
  } else { // farmhouse with lit windows at dusk / night
    const wdt = 26 * s, hgt = 13 * s;
    if (wdt < 4) return;
    ctx.fillStyle = item.tone > 0.5 ? '#e6dbc8' : '#cbb59a';
    ctx.fillRect(p.x - wdt / 2, p.y - hgt, wdt, hgt);
    ctx.beginPath();
    ctx.moveTo(p.x - wdt * 0.58, p.y - hgt); ctx.lineTo(p.x, p.y - hgt * 1.65); ctx.lineTo(p.x + wdt * 0.58, p.y - hgt);
    ctx.closePath(); ctx.fillStyle = '#8a4a3a'; ctx.fill();
    ctx.fillStyle = 'rgba(255,214,120,0.95)';
    ctx.fillRect(p.x - wdt * 0.3, p.y - hgt * 0.66, Math.max(1.5, wdt * 0.14), Math.max(1.5, hgt * 0.3));
    ctx.fillRect(p.x + wdt * 0.16, p.y - hgt * 0.66, Math.max(1.5, wdt * 0.14), Math.max(1.5, hgt * 0.3));
  }
}

function shade(hex, k) {
  const [r, g, b] = hexRgb(hex);
  return 'rgb(' + Math.round(clamp(r * k, 0, 255)) + ',' + Math.round(clamp(g * k, 0, 255)) + ',' + Math.round(clamp(b * k, 0, 255)) + ')';
}

function drawRing(ctx, cam, ring, state, time) {
  const rx = Math.cos(ring.heading), rz = -Math.sin(ring.heading);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = i / 40 * Math.PI * 2;
    const p = project(cam,
      ring.x + rx * Math.cos(a) * ring.r,
      ring.y + Math.sin(a) * ring.r,
      ring.z + rz * Math.cos(a) * ring.r);
    if (!p) return;
    pts.push(p);
  }
  const centre = project(cam, ring.x, ring.y, ring.z);
  const colour = state === 'next' ? '#ffd94a' : state === 'done' ? '#51e89a' : state === 'missed' ? '#ff6a6a' : 'rgba(190,225,255,0.85)';
  // Light pillar so the next ring is findable from far away.
  if (state === 'next' && centre) {
    const base = project(cam, ring.x, ring.y - 320, ring.z);
    if (base) {
      const g = ctx.createLinearGradient(0, centre.y, 0, base.y);
      g.addColorStop(0, 'rgba(255,217,74,0.30)'); g.addColorStop(1, 'rgba(255,217,74,0)');
      ctx.strokeStyle = g; ctx.lineWidth = Math.max(3, 10 * centre.s * 0.12);
      ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(base.x, base.y); ctx.stroke();
    }
  }
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = state === 'next' ? 'rgba(255,217,74,0.10)' : 'rgba(160,210,255,0.05)';
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = clamp(3.4 * (centre ? centre.s : 1) * 0.16, 2, 15);
  if (state === 'next') { ctx.shadowColor = '#ffd94a'; ctx.shadowBlur = 18 + Math.sin(time * 5) * 7; }
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Chevrons on the hoop, marching around it.
  if (centre && centre.depth < 1500) {
    ctx.fillStyle = colour;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + time * (state === 'next' ? 0.7 : 0.15);
      const p = project(cam, ring.x + rx * Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, ring.z + rz * Math.cos(a) * ring.r);
      if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, clamp(1.8 * p.s * 0.16, 1.4, 6), 0, 6.29); ctx.fill(); }
    }
  }
}

function drawStar(ctx, cam, star, time) {
  const bob = Math.sin(time * 2.2 + star.phase) * 5;
  const p = project(cam, star.x, star.y + bob, star.z);
  if (!p || p.depth > 2200) return;
  const r = clamp(11 * p.s * 0.16, 2, 30);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(time * 1.6 + star.phase);
  ctx.shadowColor = '#ffe27a'; ctx.shadowBlur = 14;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 ? r * 0.45 : r;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffd94a'; ctx.fill();
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
}

function drawBirdFlock(ctx, cam, bird, time) {
  const bx = bird.cx + Math.cos(time * bird.speed + bird.phase) * bird.r;
  const bz = bird.cz + Math.sin(time * bird.speed + bird.phase) * bird.r;
  const by = bird.cy + Math.sin(time * 0.9 + bird.phase) * 14;
  const heading = Math.atan2(-Math.sin(time * bird.speed + bird.phase) * Math.sign(bird.speed),
    Math.cos(time * bird.speed + bird.phase) * Math.sign(bird.speed));
  for (let i = 0; i < 7; i++) {
    const row = Math.ceil(i / 2), side = i === 0 ? 0 : (i % 2 ? 1 : -1);
    const ox = -Math.sin(heading) * row * 13 + Math.cos(heading) * side * row * 11;
    const oz = -Math.cos(heading) * row * 13 - Math.sin(heading) * side * row * 11;
    const p = project(cam, bx + ox, by + Math.sin(time * 3 + i) * 2, bz + oz);
    if (!p || p.depth > 1800) continue;
    const s = clamp(3.4 * p.s * 0.16, 1.2, 15);
    const flap = Math.sin(time * 11 + i * 1.3 + bird.phase) * 0.75;
    ctx.strokeStyle = 'rgba(24,30,44,0.92)';
    ctx.lineWidth = Math.max(1.2, s * 0.34);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x - s * 1.7, p.y - flap * s);
    ctx.quadraticCurveTo(p.x - s * 0.5, p.y + s * 0.32, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.5, p.y + s * 0.32, p.x + s * 1.7, p.y - flap * s);
    ctx.stroke();
  }
}

function drawCloud(ctx, cam, cloud, pal, time) {
  const drift = (time * 6) % 400;
  const p = project(cam, cloud.x + drift * 0.2, cloud.y, cloud.z);
  if (!p || p.depth > 5200 || p.depth < 60) return;
  const s = cloud.s * p.s * 0.16;
  if (s < 6) return;
  const darkSky = (pal.fog[0] + pal.fog[1] + pal.fog[2]) / 3 < 125;
  const base = cloud.dark ? 'rgba(52,60,78,' : darkSky ? 'rgba(165,185,225,' : 'rgba(255,255,255,';
  const alpha = clamp(1.15 - p.depth / 5200, 0.25, 0.92);
  for (let i = 0; i < cloud.puffs; i++) {
    const ox = (hash2(i, 3, cloud.seed) - 0.5) * s * 2.4;
    const oy = (hash2(i, 5, cloud.seed) - 0.5) * s * 0.55;
    const r = s * (0.55 + hash2(i, 9, cloud.seed) * 0.6);
    const g = ctx.createRadialGradient(p.x + ox, p.y + oy - r * 0.3, r * 0.1, p.x + ox, p.y + oy, r);
    g.addColorStop(0, base + alpha + ')');
    g.addColorStop(1, base + '0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x + ox, p.y + oy, r, 0, 6.29); ctx.fill();
  }
}

function drawStorm(ctx, cam, storm, time) {
  const p = project(cam, storm.x, storm.y, storm.z);
  if (!p || p.depth > 4200) return;
  const s = storm.r * p.s * 0.16;
  for (let i = 0; i < 9; i++) {
    const ox = (hash2(i, 17, storm.phase * 100) - 0.5) * s * 2.1;
    const oy = (hash2(i, 19, storm.phase * 100) - 0.5) * s * 0.6;
    const r = s * (0.5 + hash2(i, 23, storm.phase * 100) * 0.55);
    const g = ctx.createRadialGradient(p.x + ox, p.y + oy - r * 0.35, r * 0.1, p.x + ox, p.y + oy, r);
    g.addColorStop(0, 'rgba(38,44,60,0.95)');
    g.addColorStop(0.75, 'rgba(58,66,86,0.75)');
    g.addColorStop(1, 'rgba(58,66,86,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x + ox, p.y + oy, r, 0, 6.29); ctx.fill();
  }
  // Rain shaft under the cell.
  ctx.strokeStyle = 'rgba(170,200,235,0.30)';
  ctx.lineWidth = 1.2;
  const rainH = s * 1.9;
  for (let i = 0; i < 26; i++) {
    const rx = p.x + (hash2(i, Math.floor(time * 9), storm.phase * 50) - 0.5) * s * 1.9;
    const ry = p.y + hash2(i, 31, storm.phase * 50) * rainH;
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 15); ctx.stroke();
  }
  // Occasional lightning fork.
  if (hash2(Math.floor(time * 2.4), 41, storm.phase * 77) > 0.93) {
    ctx.strokeStyle = 'rgba(255,246,190,0.95)';
    ctx.lineWidth = 2.4; ctx.shadowColor = '#fff2a8'; ctx.shadowBlur = 16;
    ctx.beginPath();
    let lx = p.x + (hash2(3, Math.floor(time * 2.4), 9) - 0.5) * s, ly = p.y + s * 0.3;
    ctx.moveTo(lx, ly);
    for (let i = 0; i < 6; i++) { lx += (hash2(i, Math.floor(time * 2.4), 13) - 0.5) * 34; ly += rainH / 6; ctx.lineTo(lx, ly); }
    ctx.stroke(); ctx.shadowBlur = 0;
  }
}

function drawThermal(ctx, cam, th, groundY, time) {
  for (let i = 0; i < 4; i++) {
    const t = ((time * 0.16 + i / 4 + th.phase) % 1);
    const y = groundY + 30 + t * 400;
    const r = th.r * (0.32 + t * 0.4);
    const pts = [];
    let ok = true;
    for (let k = 0; k <= 28; k++) {
      const a = k / 28 * Math.PI * 2 + time * 0.9;
      const p = project(cam, th.x + Math.cos(a) * r, y, th.z + Math.sin(a) * r);
      if (!p) { ok = false; break; }
      pts.push(p);
    }
    if (!ok) continue;
    ctx.beginPath();
    pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,236,170,' + (0.22 * (1 - t)).toFixed(2) + ')';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
}

// Full scene behind the plane and HUD.
export function drawScene(ctx, world, f, pal, time, mode, particles) {
  drawSky(ctx, pal, world.route, f, time);
  drawFarRidge(ctx, pal, world.route, f);
  const cam = makeCamera(f, mode, f.shake, time);
  drawTerrain(ctx, world, pal, cam, f);
  drawRunway(ctx, world, pal, cam, world.start, false, time);
  drawRunway(ctx, world, pal, cam, world.dest, true, time);

  // Plane shadow on the ground below.
  const gy = Math.max(world.height(f.x, f.z), world.route.water);
  const sh = project(cam, f.x, gy + 0.6, f.z);
  if (sh && f.y - gy < 420) {
    const r = clamp(26 * sh.s * 0.16, 3, 60) * clamp(1 - (f.y - gy) / 500, 0.3, 1);
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, r * 1.9, r * 0.5, 0, 0, 6.29);
    ctx.fillStyle = 'rgba(10,20,16,' + clamp(0.42 - (f.y - gy) / 900, 0.05, 0.42) + ')';
    ctx.fill();
  }

  // Everything with a position, far to near.
  const items = [];
  for (const d of world.decor) items.push({ d: Math.hypot(d.x - f.x, d.z - f.z), fn: () => drawDecor(ctx, world, pal, cam, d, time) });
  for (const c of world.clouds) items.push({ d: Math.hypot(c.x - f.x, c.z - f.z), fn: () => drawCloud(ctx, cam, c, pal, time) });
  for (const s of world.storms) items.push({ d: Math.hypot(s.x - f.x, s.z - f.z), fn: () => drawStorm(ctx, cam, s, time) });
  for (const th of world.thermals) { const td = Math.hypot(th.x - f.x, th.z - f.z); if (td > 300) items.push({ d: td, fn: () => drawThermal(ctx, cam, th, world.height(th.x, th.z), time) }); }
  world.rings.forEach((ring, i) => {
    const state = ring.done ? 'done' : ring.missed ? 'missed' : i === f.ringIndex ? 'next' : 'future';
    items.push({ d: Math.hypot(ring.x - f.x, ring.z - f.z), fn: () => drawRing(ctx, cam, ring, state, time) });
  });
  for (const s of world.stars) if (!s.taken) items.push({ d: Math.hypot(s.x - f.x, s.z - f.z), fn: () => drawStar(ctx, cam, s, time) });
  for (const b of world.birds) if (!b.hit) items.push({ d: Math.hypot(b.cx - f.x, b.cz - f.z), fn: () => drawBirdFlock(ctx, cam, b, time) });
  items.sort((a, b) => b.d - a.d);
  for (const it of items) if (it.d < 5400) it.fn();

  // Exhaust / wingtip vapour particles in world space.
  if (particles) {
    for (const p of particles) {
      const pr = project(cam, p.x, p.y, p.z);
      if (!pr) continue;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, clamp(p.size * pr.s * 0.16, 1, 16), 0, 6.29);
      ctx.fillStyle = 'rgba(255,255,255,' + clamp(p.life * 0.4, 0, 0.4) + ')';
      ctx.fill();
    }
  }
  return cam;
}

// The aircraft, seen from behind and slightly above: tapered wings with
// stripes and nav lights, teardrop fuselage, glass canopy, tail feathers
// and a blurred prop disc at the nose.
export function drawPlane(ctx, f, time, mode) {
  if (mode === 'cockpit') { drawCockpit(ctx, f, time); return; }
  const cx = W / 2, cy = H * 0.665 - f.pitch * 2.1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.roll * DEG * 0.92);
  const bob = Math.sin(time * 2.1) * 2.2;
  ctx.translate(0, bob);
  const span = 392;

  // Main wing (behind fuselage), slight dihedral and taper.
  const wingGrad = ctx.createLinearGradient(-span / 2, 0, span / 2, 0);
  wingGrad.addColorStop(0, '#c8402e'); wingGrad.addColorStop(0.5, '#e85a3c'); wingGrad.addColorStop(1, '#c8402e');
  ctx.beginPath();
  ctx.moveTo(-span / 2, -34); ctx.lineTo(-span / 2 + 16, -52);
  ctx.lineTo(-46, -30); ctx.lineTo(46, -30);
  ctx.lineTo(span / 2 - 16, -52); ctx.lineTo(span / 2, -34);
  ctx.lineTo(span / 2 - 10, -8); ctx.lineTo(52, 8); ctx.lineTo(-52, 8); ctx.lineTo(-span / 2 + 10, -8);
  ctx.closePath();
  ctx.fillStyle = wingGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(90,20,12,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Cream wing stripes + aileron hinge lines.
  ctx.fillStyle = '#f7ead2';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 158, -44); ctx.lineTo(side * 186, -48); ctx.lineTo(side * 184, -16); ctx.lineTo(side * 156, -12);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,20,12,0.4)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(side * 92, -6); ctx.lineTo(side * (span / 2 - 22), -18); ctx.stroke();
  }
  text(ctx, 'AURORA', -102, -26, 15, 'rgba(255,244,220,0.9)', 'center', 800);
  text(ctx, 'LARK', 102, -26, 15, 'rgba(255,244,220,0.9)', 'center', 800);
  // Nav lights: red left, green right, white strobe.
  const blink = (time * 1.4) % 1 < 0.12;
  navLight(ctx, -span / 2 + 4, -36, '#ff3b30', true);
  navLight(ctx, span / 2 - 4, -36, '#2eff7a', true);
  if (blink) navLight(ctx, 0, 96, '#ffffff', true);

  // Fuselage teardrop, nose away (up-screen), tail toward camera.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#b63a28'); body.addColorStop(0.38, '#f0684a');
  body.addColorStop(0.62, '#f7ead2'); body.addColorStop(1, '#b63a28');
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.bezierCurveTo(26, -104, 34, -58, 30, -6);
  ctx.bezierCurveTo(27, 44, 18, 82, 9, 104);
  ctx.lineTo(-9, 104);
  ctx.bezierCurveTo(-18, 82, -27, 44, -30, -6);
  ctx.bezierCurveTo(-34, -58, -26, -104, 0, -118);
  ctx.closePath();
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(90,20,12,0.5)'; ctx.stroke();
  // Cheatline stripe along the spine.
  ctx.beginPath();
  ctx.moveTo(0, -116); ctx.bezierCurveTo(7, -60, 7, 30, 3, 102);
  ctx.lineTo(-3, 102); ctx.bezierCurveTo(-7, 30, -7, -60, 0, -116);
  ctx.closePath(); ctx.fillStyle = 'rgba(247,234,210,0.85)'; ctx.fill();

  // Glass canopy with a sky reflection streak.
  const canopy = ctx.createLinearGradient(-18, -86, 18, -30);
  canopy.addColorStop(0, '#bfe9ff'); canopy.addColorStop(0.5, '#3d7ea8'); canopy.addColorStop(1, '#173d5c');
  ctx.beginPath();
  ctx.ellipse(0, -58, 19, 34, 0, 0, 6.29);
  ctx.fillStyle = canopy; ctx.fill();
  ctx.strokeStyle = 'rgba(20,40,60,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-6, -70, 6, 17, -0.35, 0, 6.29);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-19, -58); ctx.lineTo(19, -58);
  ctx.strokeStyle = 'rgba(20,40,60,0.55)'; ctx.lineWidth = 2.4; ctx.stroke();

  // Tail feathers.
  ctx.beginPath();
  ctx.moveTo(-86, 88); ctx.lineTo(-80, 72); ctx.lineTo(80, 72); ctx.lineTo(86, 88);
  ctx.lineTo(78, 98); ctx.lineTo(-78, 98); ctx.closePath();
  ctx.fillStyle = '#d84c34'; ctx.fill();
  ctx.strokeStyle = 'rgba(90,20,12,0.5)'; ctx.stroke();
  ctx.beginPath(); // vertical fin rising toward camera
  ctx.moveTo(-5, 104); ctx.lineTo(0, 46); ctx.lineTo(7, 60); ctx.lineTo(9, 104);
  ctx.closePath(); ctx.fillStyle = '#c8402e'; ctx.fill();
  ctx.beginPath(); ctx.arc(1.5, 72, 6.5, 0, 6.29);
  ctx.fillStyle = '#f7ead2'; ctx.fill();
  text(ctx, 'A', 1.5, 72.5, 10, '#c8402e', 'center', 900);

  // Prop disc at the nose, blurred by throttle.
  if (f.throttle > 0.02 || f.speed > 4) {
    ctx.save();
    ctx.translate(0, -122);
    ctx.scale(1, 0.30);
    ctx.beginPath(); ctx.arc(0, 0, 62, 0, 6.29);
    ctx.fillStyle = 'rgba(30,34,44,' + (0.10 + f.throttle * 0.13) + ')'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,244,250,0.35)'; ctx.lineWidth = 3; ctx.stroke();
    const a = time * (14 + f.throttle * 46);
    ctx.strokeStyle = 'rgba(30,34,44,0.55)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * -58, Math.sin(a) * -58); ctx.lineTo(Math.cos(a) * 58, Math.sin(a) * 58); ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, -120, 8, 0, 6.29);
  ctx.fillStyle = '#f7ead2'; ctx.fill();
  ctx.strokeStyle = 'rgba(90,20,12,0.5)'; ctx.stroke();

  // Fixed gear legs when slow and low.
  if (f.speed < 46) {
    ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 26, 6); ctx.lineTo(side * 44, 40); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(side * 46, 48, 9, 13, 0, 0, 6.29);
      ctx.fillStyle = '#22262e'; ctx.fill();
      ctx.beginPath(); ctx.arc(side * 46, 48, 4, 0, 6.29); ctx.fillStyle = '#c8cfda'; ctx.fill();
    }
  }
  ctx.restore();
}

function navLight(ctx, x, y, colour, on) {
  if (!on) return;
  ctx.save();
  ctx.shadowColor = colour; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.arc(x, y, 4.6, 0, 6.29);
  ctx.fillStyle = colour; ctx.fill();
  ctx.restore();
}

function drawCockpit(ctx, f, time) {
  // Nose + prop + glareshield; the instrument cluster is drawn by the HUD.
  ctx.save();
  ctx.translate(W / 2, H * 0.72);
  ctx.rotate(f.roll * DEG * 0.35);
  const nose = ctx.createLinearGradient(-90, 0, 90, 0);
  nose.addColorStop(0, '#b63a28'); nose.addColorStop(0.5, '#f0684a'); nose.addColorStop(1, '#b63a28');
  ctx.beginPath();
  ctx.moveTo(-96, 190); ctx.bezierCurveTo(-80, 40, -38, -66, 0, -92);
  ctx.bezierCurveTo(38, -66, 80, 40, 96, 190); ctx.closePath();
  ctx.fillStyle = nose; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-7, 190); ctx.bezierCurveTo(-5, 40, -3, -50, 0, -90);
  ctx.bezierCurveTo(3, -50, 5, 40, 7, 190); ctx.closePath();
  ctx.fillStyle = 'rgba(247,234,210,0.9)'; ctx.fill();
  if (f.throttle > 0.02) {
    ctx.save(); ctx.translate(0, -98); ctx.scale(1, 0.34);
    ctx.beginPath(); ctx.arc(0, 0, 150, 0, 6.29);
    ctx.fillStyle = 'rgba(30,34,44,' + (0.08 + f.throttle * 0.12) + ')'; ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // Canopy frame pillars.
  ctx.strokeStyle = 'rgba(16,24,40,0.92)'; ctx.lineWidth = 26; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(28, H); ctx.quadraticCurveTo(120, H * 0.42, 250, 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 28, H); ctx.quadraticCurveTo(W - 120, H * 0.42, W - 250, 6); ctx.stroke();
  ctx.lineWidth = 18;
  ctx.beginPath(); ctx.moveTo(240, 4); ctx.quadraticCurveTo(W / 2, -34, W - 240, 4); ctx.stroke();
}

// ---------------- HUD ----------------

export function drawHUD(ctx, world, f, time, objective) {
  const route = world.route;
  drawCompass(ctx, f);
  drawTape(ctx, 64, 'SPD', f.speed * 1.944, 'kt', 12, f.speed < 26 && f.airborne);
  drawTape(ctx, W - 64, 'ALT', Math.max(0, (f.y - RUNWAY_ELEV) * 3.281), 'ft', 120, false);
  drawAttitude(ctx, W / 2, H - 74, 52, f);
  drawGauges(ctx, f);
  drawMinimap(ctx, world, f, time);

  // Top-left: route, score, rings.
  panel(ctx, 18, 16, 252, 86, 12);
  text(ctx, route.name.toUpperCase(), 34, 38, 17, '#ffd94a', 'left', 800);
  text(ctx, 'SCORE  ' + f.score.toLocaleString('en-US'), 34, 62, 16, '#ffffff');
  for (let i = 0; i < world.rings.length; i++) {
    const x = 40 + i * 30, y = 86;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.29);
    ctx.strokeStyle = world.rings[i].done ? '#51e89a' : world.rings[i].missed ? '#ff6a6a'
      : i === f.ringIndex ? '#ffd94a' : 'rgba(190,225,255,0.6)';
    ctx.lineWidth = i === f.ringIndex ? 3.4 : 2.2; ctx.stroke();
    if (world.rings[i].done) { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 6.29); ctx.fillStyle = '#51e89a'; ctx.fill(); }
  }
  text(ctx, '★ ' + f.starsGot, 40 + world.rings.length * 30 + 8, 86, 16, '#ffd94a');

  // Top-right: clock against par, wind.
  panel(ctx, W - 226, 16, 208, 86, 12);
  const mm = Math.floor(f.time / 60), ss = Math.floor(f.time % 60);
  text(ctx, 'TIME  ' + mm + ':' + String(ss).padStart(2, '0') + '  /  PAR ' + Math.floor(route.par / 60) + ':' + String(route.par % 60).padStart(2, '0'),
    W - 210, 40, 15.5, f.time > route.par ? '#ffb37a' : '#ffffff');
  const windFrom = (route.windDir + 180) % 360;
  text(ctx, 'WIND  ' + String(Math.round(windFrom)).padStart(3, '0') + '°  ' + Math.round(route.wind * 1.944) + ' kt', W - 210, 64, 15.5, '#bfe3f5');
  text(ctx, 'V/S  ' + (f.vy >= 0 ? '+' : '') + Math.round(f.vy * 196.85) + ' fpm', W - 210, 86, 15.5, '#bfe3f5');

  // Objective + transient message.
  if (objective) {
    const wdt = ctx.measureText(objective).width;
    panel(ctx, W / 2 - 230, 88, 460, 34, 17);
    text(ctx, objective, W / 2, 105, 16.5, '#ffe9a8', 'center', 800);
  }
  if (f.messageT > 0 && f.message) {
    ctx.globalAlpha = clamp(f.messageT / 0.8, 0, 1);
    panel(ctx, W / 2 - 250, 130, 500, 36, 18);
    text(ctx, f.message, W / 2, 148, 17, '#ffffff', 'center', 800);
    ctx.globalAlpha = 1;
  }

  // Warnings.
  const warnings = [];
  if (f.stall) warnings.push(['STALL — nose down, add power', '#ff5a4a']);
  if (f.fuel < f.fuelMax * 0.18 && f.fuel > 0) warnings.push(['LOW FUEL', '#ffb37a']);
  if (f.fuel <= 0 && f.airborne) warnings.push(['ENGINE OUT — glide to the strip', '#ff5a4a']);
  if (f.inStorm) warnings.push(['IN STORM CELL — get clear', '#c9a8ff']);
  if (f.inThermal) warnings.push(['THERMAL — rising air', '#ffe9a8']);
  const groundClear = f.y - Math.max(world.height(f.x, f.z), route.water);
  if (f.airborne && groundClear < 55 && f.vy < -4) warnings.push(['TERRAIN — pull up', '#ff5a4a']);
  warnings.slice(0, 2).forEach(([msg, colour], i) => {
    if ((time * 2.4 + i * 0.5) % 1 < 0.78) {
      panel(ctx, W / 2 - 210, 176 + i * 40, 420, 34, 10);
      text(ctx, msg, W / 2, 193 + i * 40, 16.5, colour, 'center', 900);
    }
  });

  // Flight-path marker + next-ring direction arrow.
  const ring = world.rings[f.ringIndex];
  if (ring) {
    const bearing = (Math.atan2(ring.x - f.x, ring.z - f.z) / DEG + 360) % 360;
    const rel = angleDiff(bearing, f.heading);
    const dist = Math.hypot(ring.x - f.x, ring.z - f.z);
    ctx.save();
    ctx.translate(W / 2, 252);
    ctx.rotate(rel * DEG);
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(10, 8); ctx.lineTo(0, 2); ctx.lineTo(-10, 8); ctx.closePath();
    ctx.fillStyle = '#ffd94a'; ctx.fill();
    ctx.restore();
    text(ctx, 'RING ' + (f.ringIndex + 1) + '  ' + (dist > 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'),
      W / 2, 282, 14.5, 'rgba(255,233,168,0.95)', 'center', 800);
  } else if (f.airborne) {
    const bearing = (Math.atan2(world.dest.x - f.x, world.dest.z - f.z) / DEG + 360) % 360;
    const rel = angleDiff(bearing, f.heading);
    ctx.save(); ctx.translate(W / 2, 252); ctx.rotate(rel * DEG);
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(10, 8); ctx.lineTo(0, 2); ctx.lineTo(-10, 8); ctx.closePath();
    ctx.fillStyle = '#51e89a'; ctx.fill(); ctx.restore();
    text(ctx, 'RUNWAY ' + String(Math.round(world.dest.heading)).padStart(3, '0') + '°', W / 2, 282, 14.5, '#a8f5cd', 'center', 800);
  }
  // Reticle.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(W / 2, H * 0.44, 17, 0, 6.29); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 30, H * 0.44); ctx.lineTo(W / 2 - 20, H * 0.44);
  ctx.moveTo(W / 2 + 20, H * 0.44); ctx.lineTo(W / 2 + 30, H * 0.44);
  ctx.stroke();
}

function drawCompass(ctx, f) {
  const cx = W / 2, y = 34, wdt = 430;
  panel(ctx, cx - wdt / 2, 14, wdt, 46, 12);
  ctx.save();
  rr(ctx, cx - wdt / 2 + 4, 16, wdt - 8, 42, 10); ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -70; d <= 70; d += 5) {
    const heading = ((Math.round(f.heading / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + angleDiff(heading, f.heading) * pxPerDeg;
    if (x < cx - wdt / 2 || x > cx + wdt / 2) continue;
    const major = heading % 30 === 0;
    ctx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x, y - (major ? 4 : 9)); ctx.stroke();
    if (major) {
      const label = heading === 0 ? 'N' : heading === 90 ? 'E' : heading === 180 ? 'S' : heading === 270 ? 'W' : String(heading / 10).padStart(2, '0');
      text(ctx, label, x, y + 10, label.length === 1 ? 17 : 13.5, label === 'N' ? '#ffd94a' : '#dfeaf5', 'center', 800);
    }
  }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(cx, 12); ctx.lineTo(cx - 8, 26); ctx.lineTo(cx + 8, 26); ctx.closePath();
  ctx.fillStyle = '#ffd94a'; ctx.fill();
  text(ctx, 'HDG ' + String(Math.round(f.heading) % 360).padStart(3, '0') + '°', cx, 74, 14, '#ffe9a8', 'center', 800);
}

function drawTape(ctx, x, label, value, unit, step, danger) {
  const cy = H * 0.44, hgt = 300;
  panel(ctx, x - 38, cy - hgt / 2, 76, hgt, 12);
  ctx.save();
  rr(ctx, x - 36, cy - hgt / 2 + 2, 72, hgt - 4, 10); ctx.clip();
  const pxPerUnit = label === 'SPD' ? 1.55 : 0.62;
  const base = Math.round(value / step) * step;
  for (let v = base - step * 9; v <= base + step * 9; v += step) {
    if (v < 0) continue;
    const y = cy - (v - value) * pxPerUnit;
    if (y < cy - hgt / 2 + 12 || y > cy + hgt / 2 - 12 || Math.abs(y - cy) < 26) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.lineTo(x + 30, y); ctx.stroke();
    text(ctx, String(v), x - 4, y, 13.5, '#dfeaf5', 'right', 700);
  }
  ctx.restore();
  panel(ctx, x - 38, cy - 21, 76, 42, 8);
  text(ctx, String(Math.round(value)), x, cy - 2, 21, danger ? '#ff7a6a' : '#ffffff', 'center', 900);
  text(ctx, label + ' ' + unit, x, cy - hgt / 2 - 16, 13, '#bfe3f5', 'center', 800);
}

function drawAttitude(ctx, cx, cy, r, f) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-f.roll * DEG);
  const pitchPx = clamp(f.pitch, -30, 30) * 1.7;
  ctx.fillStyle = '#3d8fd1'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const p of [-20, -10, 10, 20]) {
    const y = pitchPx - p * 1.7, wdt = p % 20 === 0 ? 22 : 13;
    ctx.beginPath(); ctx.moveTo(-wdt, y); ctx.lineTo(wdt, y); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol + bezel + bank pointer.
  ctx.strokeStyle = '#ffd94a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 11, cy); ctx.lineTo(cx - 11, cy + 7);
  ctx.moveTo(cx + 30, cy); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx + 11, cy + 7);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, 6.29); ctx.fillStyle = '#ffd94a'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29);
  ctx.strokeStyle = 'rgba(160,205,255,0.65)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(f.roll * DEG);
  ctx.beginPath(); ctx.moveTo(0, -r + 2); ctx.lineTo(-6, -r + 13); ctx.lineTo(6, -r + 13); ctx.closePath();
  ctx.fillStyle = '#ffd94a'; ctx.fill(); ctx.restore();
  text(ctx, 'ATT', cx, cy + r + 13, 11.5, '#bfe3f5', 'center', 800);
}

function drawGauges(ctx, f) {
  const x = 18, y = H - 118;
  panel(ctx, x, y, 252, 100, 12);
  const bar = (label, value, colour, yy) => {
    text(ctx, label, x + 16, yy, 13.5, '#bfe3f5', 'left', 800);
    rr(ctx, x + 76, yy - 8, 158, 16, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    if (value > 0.005) {
      rr(ctx, x + 76, yy - 8, Math.max(14, 158 * clamp(value, 0, 1)), 16, 8);
      ctx.fillStyle = colour; ctx.fill();
    }
  };
  bar('THR', f.throttle, '#51c8e8', y + 24);
  const fuelFrac = f.fuel / f.fuelMax;
  bar('FUEL', fuelFrac, fuelFrac < 0.18 ? '#ff7a4a' : '#ffd94a', y + 52);
  const hullFrac = f.hull / f.hullMax;
  bar('HULL', hullFrac, hullFrac < 0.35 ? '#ff5a4a' : '#51e89a', y + 80);
}

function drawMinimap(ctx, world, f, time) {
  const x = W - 212, y = H - 238, wdt = 194, hgt = 220;
  panel(ctx, x, y, wdt, hgt, 12);
  text(ctx, 'ROUTE MAP', x + wdt / 2, y + 17, 12.5, '#bfe3f5', 'center', 800);
  const pts = world.path;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  minX -= 650; maxX += 650; minZ -= 750; maxZ += 750;
  const mx = wx => x + 14 + (wx - minX) / (maxX - minX) * (wdt - 28);
  const mz = wz => y + hgt - 14 - (wz - minZ) / (maxZ - minZ) * (hgt - 48);
  ctx.strokeStyle = 'rgba(255,217,74,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(mx(p.x), mz(p.z)) : ctx.moveTo(mx(p.x), mz(p.z)));
  ctx.stroke(); ctx.setLineDash([]);
  world.rings.forEach((ring, i) => {
    ctx.beginPath(); ctx.arc(mx(ring.x), mz(ring.z), i === f.ringIndex ? 6.5 : 5, 0, 6.29);
    ctx.strokeStyle = ring.done ? '#51e89a' : ring.missed ? '#ff6a6a' : i === f.ringIndex ? '#ffd94a' : '#bfe3f5';
    ctx.lineWidth = 2.2; ctx.stroke();
  });
  // Runways as little strips.
  for (const [frame, colour] of [[world.start, '#9fb4cc'], [world.dest, '#51e89a']]) {
    ctx.save(); ctx.translate(mx(frame.x), mz(frame.z)); ctx.rotate(frame.heading * DEG);
    ctx.fillStyle = colour; ctx.fillRect(-3, -13, 6, 26); ctx.restore();
  }
  // Storm cells.
  for (const s of world.storms) {
    ctx.beginPath(); ctx.arc(mx(s.x), mz(s.z), 11, 0, 6.29);
    ctx.fillStyle = 'rgba(150,130,220,0.4)'; ctx.fill();
    text(ctx, 'ϟ', mx(s.x), mz(s.z) + 1, 13, '#e6dcff', 'center', 900);
  }
  // The plane.
  ctx.save(); ctx.translate(mx(f.x), mz(f.z)); ctx.rotate(f.heading * DEG);
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.strokeStyle = '#e85a3c'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  text(ctx, 'N ↑', x + 28, y + 17, 12, '#bfe3f5', 'center', 800);
}
