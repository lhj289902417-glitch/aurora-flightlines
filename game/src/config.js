// config.js — routes, upgrades and sky palettes for Aurora Flightlines.
// Every route is a short charter flight: take off, thread the glowing
// rings in order, gather mail stars if you dare, then land on the far
// runway. Themes change the terrain, light, wind and hazards.

export const W = 1280;
export const H = 720;

// Sky / light palettes, one per time of day. `fog` tints distant terrain,
// `sun` is the direction the light seems to come from (screen space).
export const PALETTES = {
  dawn: {
    skyTop: '#2e4a8f', skyMid: '#7fa8d8', skyLow: '#f7c98b', horizon: '#ffd9a3',
    fog: [247, 201, 155], sun: '#fff3c4', sunX: 0.78, sunY: 0.30,
    grass: ['#5d9c4e', '#6fae57', '#87bd63', '#a8c86b'], field: ['#c9b458', '#b7a24a', '#d8c26a'],
    rock: '#7d7468', snow: '#f4f7fb', water: '#2e7fa8', waterHi: '#57b6d9', tree: '#2f6b3a',
  },
  day: {
    skyTop: '#2563c9', skyMid: '#5ea9e6', skyLow: '#bfe6f7', horizon: '#e8f7ff',
    fog: [191, 230, 247], sun: '#fffbe8', sunX: 0.24, sunY: 0.16,
    grass: ['#4f9e4a', '#62b054', '#7cc263', '#9ccb6e'], field: ['#d9c25e', '#c8ae4e', '#e6d078'],
    rock: '#857a6b', snow: '#ffffff', water: '#1f7fb8', waterHi: '#4fc3e8', tree: '#27663a',
  },
  dusk: {
    skyTop: '#2b2358', skyMid: '#7a4a8c', skyLow: '#e8765a', horizon: '#ffb37a',
    fog: [232, 150, 120], sun: '#ffd9a0', sunX: 0.16, sunY: 0.42,
    grass: ['#4a7a48', '#59854e', '#6f9455', '#8aa45e'], field: ['#c49a4e', '#b08842', '#d4ac5e'],
    rock: '#6e5a5e', snow: '#f2e4ea', water: '#3a5f9e', waterHi: '#7a8fd0', tree: '#274a34',
  },
  storm: {
    skyTop: '#232c3d', skyMid: '#46536b', skyLow: '#7d8aa0', horizon: '#a8b4c4',
    fog: [140, 155, 175], sun: '#d8e2ee', sunX: 0.70, sunY: 0.14,
    grass: ['#4c7a52', '#5c8a5c', '#6f9a68', '#86a874'], field: ['#b3a45c', '#a29450', '#c2b46c'],
    rock: '#5f646e', snow: '#e8edf4', water: '#2c5f7e', waterHi: '#5f97b5', tree: '#24483a',
  },
  night: {
    skyTop: '#050a24', skyMid: '#101c44', skyLow: '#27356b', horizon: '#3d4a86',
    fog: [45, 58, 105], sun: '#e8eeff', sunX: 0.82, sunY: 0.18,
    grass: ['#1e4636', '#26523e', '#2f6047', '#3a7050'], field: ['#5c5a3a', '#4e4c32', '#6c6844'],
    rock: '#3d4257', snow: '#c9d4ee', water: '#123a63', waterHi: '#2c649e', tree: '#14301f',
  },
  aurora: {
    skyTop: '#04101f', skyMid: '#0b2c3a', skyLow: '#14524e', horizon: '#2a7a6b',
    fog: [60, 130, 120], sun: '#dff5ea', sunX: 0.30, sunY: 0.12,
    grass: ['#2c5c50', '#38705e', '#46846c', '#57967a'], field: ['#7a8a5c', '#6a7a4e', '#8a9a6c'],
    rock: '#4a5a66', snow: '#eef7f2', water: '#144a6e', waterHi: '#2f8aa8', tree: '#173d33',
  },
};

// A route: start runway at (sx, sz) facing heading `sh` (degrees, 0 = north),
// rings threaded in order, destination runway at (dx, dz) facing `dh`.
// `relief` scales mountain height, `water` is the sea level, `wind` blows
// toward `windDir` at `wind` metres per second.
export const ROUTES = [
  {
    name: 'Dawn Meadows', sub: 'First charter of the day', palette: 'dawn', seed: 11,
    brief: 'Lift off from Larkfield, thread 5 rings over the meadows and put her down at Millbrook before the dew burns off.',
    sx: 0, sz: 0, sh: 0, dx: 500, dz: 5200, dh: 10,
    rings: [[0, 150, 1300], [180, 210, 2200], [-160, 260, 3100], [140, 220, 4000], [420, 170, 4650]],
    stars: 8, birds: 2, storms: 0, thermals: 1, relief: 0.55, water: -14, wind: 2, windDir: 80,
    fuel: 100, par: 150, pay: 220,
  },
  {
    name: 'Coastline Courier', sub: 'Mail for the lighthouse', palette: 'day', seed: 23,
    brief: 'Follow the shore south to north, scoop the mail stars over the bay and land into the sea breeze at Gullhaven.',
    sx: -900, sz: 0, sh: 355, dx: 700, dz: 6000, dh: 350,
    rings: [[-700, 180, 1400], [-250, 240, 2500], [350, 200, 3600], [650, 280, 4700], [700, 190, 5450]],
    stars: 12, birds: 4, storms: 0, thermals: 2, relief: 0.8, water: 6, wind: 5, windDir: 270,
    fuel: 100, par: 165, pay: 300,
  },
  {
    name: 'Canyon Slalom', sub: 'Low, fast, between the walls', palette: 'dusk', seed: 37,
    brief: 'The rings hug the canyon floor. Stay low, mind the crosswind gusts and do not kiss the rock.',
    sx: 0, sz: 0, sh: 5, dx: -400, dz: 6400, dh: 355,
    rings: [[120, 130, 1300], [-320, 110, 2400], [300, 150, 3500], [-280, 120, 4600], [-380, 160, 5650]],
    stars: 10, birds: 3, storms: 0, thermals: 2, relief: 1.7, water: -20, wind: 4, windDir: 120,
    fuel: 95, par: 170, pay: 380,
  },
  {
    name: 'Storm Front', sub: 'Medicine run through weather', palette: 'storm', seed: 41,
    brief: 'A front is parked over the valley. Thread the rings, skirt the storm cells and keep some hull for the landing.',
    sx: 300, sz: 0, sh: 0, dx: -600, dz: 6600, dh: 5,
    rings: [[250, 260, 1500], [-200, 320, 2700], [300, 280, 3900], [-350, 340, 5100], [-560, 220, 6000]],
    stars: 10, birds: 5, storms: 4, thermals: 1, relief: 1.0, water: 0, wind: 9, windDir: 240,
    fuel: 100, par: 180, pay: 460,
  },
  {
    name: 'Night Mail', sub: 'Follow the lit rings home', palette: 'night', seed: 53,
    brief: 'Only the rings, the runway lights and your instruments are lit. Trust the tapes, watch the fuel.',
    sx: -500, sz: 0, sh: 10, dx: 900, dz: 6200, dh: 15,
    rings: [[-350, 220, 1400], [150, 300, 2600], [650, 240, 3800], [500, 330, 4900], [860, 200, 5600]],
    stars: 14, birds: 2, storms: 1, thermals: 1, relief: 0.9, water: 2, wind: 3, windDir: 60,
    fuel: 90, par: 175, pay: 540,
  },
  {
    name: 'Aurora Summit', sub: 'The high road under green fire', palette: 'aurora', seed: 67,
    brief: 'Ride the thermals over the summit ridge. Thin air, tall rings, and the prettiest landing in the north.',
    sx: 0, sz: 0, sh: 0, dx: 200, dz: 7200, dh: 0,
    rings: [[-200, 400, 1600], [350, 610, 3000], [-350, 660, 4400], [250, 580, 5700], [200, 340, 6550]],
    stars: 12, birds: 4, storms: 2, thermals: 4, relief: 1.25, water: -10, wind: 6, windDir: 300,
    fuel: 110, par: 200, pay: 700,
  },
];

// Hangar upgrades, three levels each, bought with charter pay (coins).
export const UPGRADES = [
  { id: 'engine', name: 'Engine', icon: 'ENG', desc: 'More thrust, faster climb', costs: [200, 420, 750] },
  { id: 'tank', name: 'Fuel Tank', icon: 'FUEL', desc: 'Bigger tank, longer legs', costs: [180, 380, 680] },
  { id: 'hull', name: 'Hull Plating', icon: 'HULL', desc: 'Shrug off birds and weather', costs: [180, 400, 720] },
  { id: 'wings', name: 'Long Wings', icon: 'WING', desc: 'Slower stall, tighter turns', costs: [220, 460, 800] },
];

export const SAVE_KEY = 'aurora-flightlines-v1';

export function defaultSave() {
  return { coins: 120, unlocked: 1, stars: {}, best: {}, upgrades: { engine: 0, tank: 0, hull: 0, wings: 0 }, muted: false };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const s = Object.assign(defaultSave(), JSON.parse(raw));
    s.upgrades = Object.assign(defaultSave().upgrades, s.upgrades || {});
    return s;
  } catch (e) { return defaultSave(); }
}

export function storeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
}
