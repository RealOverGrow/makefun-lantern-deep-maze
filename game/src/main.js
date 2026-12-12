
// Lantern Deep — game state, input, wraith AI, attract mode, shot states.
// Auto-starts into gameplay: an autopilot keeper demos until first input.
import { TILE, KEY_KINDS, DEPTHS, generateMaze, bfsDistances, findPath, zoneCenters, shuffle } from './maze.js';
import { WRAITH_KINDS, makeWraith, KEEPER, keeperMood, Particles, Floaters } from './entities.js';
import { drawScene, VIEW, fmtTime } from './render.js';
import { ensureAudio, toggleMute, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 20261212);
const SHOT = params.get('shot');

const passableOpen = (t) => t === TILE.FLOOR || t === TILE.EXIT;
const G = {
  mode: 'playing', attract: true, depth: 0, maze: null, zones: [],
  player: null, wraiths: [], keeper: { x: 1, y: 2, mood: 'cheerful' },
  keeperBubble: null, items: new Map(), keysHeld: new Set(), exitOpen: false,
  exit: { x: 0, y: 0 }, explored: new Set(), exploredFloor: 0, floorTotal: 1,
  oil: 100, hearts: 3, score: 0, gems: 0, gemsTotal: 0, gemsTotalRun: 0,
  steps: 0, time: 0, depthTime: 0, touches: 0, banner: null, pathPreview: null,
  particles: new Particles(), floaters: new Floaters(), geom: null,
  loseReason: '', bellTimer: 0, gemStreak: 0,
};
let moveQueue = [];
let heldDir = null;
let lastInputAt = performance.now();

function banner(text, sub = '', ms = 2600) {
  G.banner = { text, sub, until: performance.now() + ms, dur: ms };
}

function announce(text) { statusEl.textContent = text; }

// Place start/exit/keys/doors/items/wraiths for a depth, always solvable:
// brass key reachable with no doors open; silver/iron doors sit on loop
// passages guarding shortcuts; their keys sit in the open maze.
function setupDepth(depthIndex, { keepRun = true } = {}) {
  const maze = generateMaze(depthIndex, SEED);
  const rng = maze.rng;
  G.depth = depthIndex;
  G.maze = maze;
  G.zones = zoneCenters(maze);
  G.keysHeld = new Set();
  G.exitOpen = false;
  G.items = new Map();
  G.explored = new Set();
  G.depthTime = 0;
  G.bellTimer = 14;
  moveQueue = [];
  G.pathPreview = null;

  const start = { x: 1, y: 1 };
  const dist = bfsDistances(maze, start.x, start.y, passableOpen);
  const floors = [];
  for (let y = 0; y < maze.h; y++)
    for (let x = 0; x < maze.w; x++)
      if (maze.grid[y][x] === TILE.FLOOR && dist[y][x] > 0) floors.push([x, y, dist[y][x]]);
  G.floorTotal = floors.length + 1;
  const byFar = [...floors].sort((a, b) => b[2] - a[2]);

  const [ex, ey] = byFar[0];
  maze.grid[ey][ex] = TILE.EXIT;
  G.exit = { x: ex, y: ey };

  const used = new Set([`${start.x},${start.y}`, `${ex},${ey}`]);
  const pick = (list) => {
    for (const [x, y] of list) {
      if (!used.has(`${x},${y}`)) { used.add(`${x},${y}`); return { x, y }; }
    }
    return null;
  };
  const shuffled = shuffle(rng, [...floors]);
  const midFar = shuffled.filter(([, , d]) => d > byFar[0][2] * 0.35);
  const nearish = shuffled.filter(([, , d]) => d >= 3 && d <= byFar[0][2] * 0.6);

  const brassAt = pick(midFar) || pick(shuffled);
  const silverAt = pick(midFar) || pick(shuffled);
  const ironAt = pick(nearish) || pick(shuffled);
  G.items.set(`${brassAt.x},${brassAt.y}`, { type: 'key', kind: 'brass', ...brassAt });
  G.items.set(`${silverAt.x},${silverAt.y}`, { type: 'key', kind: 'silver', ...silverAt });
  G.items.set(`${ironAt.x},${ironAt.y}`, { type: 'key', kind: 'iron', ...ironAt });

  const loops = shuffle(rng, [...maze.loops]);
  if (loops[0]) maze.grid[loops[0][1]][loops[0][0]] = TILE.DOOR_SILVER;
  if (loops[1]) maze.grid[loops[1][1]][loops[1][0]] = TILE.DOOR_IRON;

  const flaskCount = 2 + Math.floor(depthIndex / 2);
  for (let i = 0; i < flaskCount; i++) {
    const at = pick(shuffled);
    if (at) G.items.set(`${at.x},${at.y}`, { type: 'oil', ...at });
  }
  G.gems = 0;
  G.gemsTotal = 6 + depthIndex * 2;
  for (let i = 0; i < G.gemsTotal; i++) {
    const at = pick(shuffled);
    if (at) G.items.set(`${at.x},${at.y}`, { type: 'gem', ...at });
    else G.gemsTotal = i;
  }
  if (depthIndex >= 2) {
    const at = pick(midFar);
    if (at) G.items.set(`${at.x},${at.y}`, { type: 'heart', ...at });
  }

  G.player = { x: start.x, y: start.y, px: start.x, py: start.y, tx: start.x, ty: start.y, moveT: 1, face: 1, invuln: 0, moving: false };
  const keeperSpots = floors.filter(([, , d]) => d === 2);
  const ks = keeperSpots[0] || [1, 2];
  G.keeper = { x: ks[0], y: ks[1], mood: keeperMood(depthIndex, G.hearts, G.oil) };
  G.keeperBubble = KEEPER.lines[depthIndex % KEEPER.lines.length];

  G.wraiths = maze.cfg.wraiths.map((kind, i) => {
    const spot = byFar[Math.floor(byFar.length * (0.25 + 0.13 * i))] || byFar[1];
    const w = makeWraith(kind, spot[0], spot[1]);
    w.blurb = WRAITH_KINDS[kind].blurb;
    return w;
  });

  if (!keepRun) {
    G.oil = maze.cfg.oil; G.hearts = 3; G.score = 0; G.steps = 0;
    G.time = 0; G.touches = 0; G.gemsTotalRun = 0;
  } else {
    G.oil = Math.min(100, Math.max(G.oil, maze.cfg.oil * 0.75));
  }
  revealAround(start.x, start.y, 3);
  banner(`Depth ${depthIndex + 1} of 8 — ${maze.cfg.name}`,
    `Maze ${maze.w}×${maze.h} · find the Brass Key · ${maze.cfg.wraiths.length} wraiths stir below`, 3200);
  announce(`Depth ${depthIndex + 1}, ${maze.cfg.name}. Find the brass key and reach the exit gate.`);
}

function revealAround(cx, cy, radius) {
  const { maze } = G;
  for (let y = Math.max(0, cy - radius); y <= Math.min(maze.h - 1, cy + radius); y++)
    for (let x = Math.max(0, cx - radius); x <= Math.min(maze.w - 1, cx + radius); x++) {
      if (Math.abs(x - cx) + Math.abs(y - cy) <= radius + 1) G.explored.add(y * maze.w + x);
    }
  G.exploredFloor = 0;
  for (const key of G.explored) {
    const x = key % maze.w, y = Math.floor(key / maze.w);
    if (maze.grid[y][x] !== TILE.WALL) G.exploredFloor++;
  }
}

// ---- movement, doors, pickups ----------------------------------------------
function tilePassableForPlayer(t) {
  if (t === TILE.FLOOR) return true;
  if (t === TILE.EXIT) return G.exitOpen;
  const kind = KEY_KINDS.find((k) => k.door === t);
  return kind ? G.keysHeld.has(kind.id) : false;
}

function tryStep(dx, dy) {
  const p = G.player;
  if (p.moveT < 1) return false;
  const nx = p.x + dx, ny = p.y + dy;
  if (nx < 0 || ny < 0 || nx >= G.maze.w || ny >= G.maze.h) return false;
  const t = G.maze.grid[ny][nx];
  if (t === TILE.WALL) return false;
  if (t === TILE.EXIT && !G.exitOpen) {
    banner('🔒 EXIT GATE — needs Brass Key', 'The brass key glitters somewhere in the maze', 1800);
    sfx.locked();
    return false;
  }
  const doorKind = KEY_KINDS.find((k) => k.door === t);
  if (doorKind && !G.keysHeld.has(doorKind.id)) {
    banner(`🔒 ${doorKind.id.toUpperCase()} DOOR — needs ${doorKind.name}`, 'A shortcut, not the only way through', 1800);
    sfx.locked();
    return false;
  }
  if (doorKind) {
    G.maze.grid[ny][nx] = TILE.FLOOR;
    G.score += 75;
    banner(`🗝 ${doorKind.name} turns — ${doorKind.id} door open!`, '+75 score · shortcut unlocked', 2200);
    sfx.door();
    G.particles.spawn(nx, ny, { n: 18, color: doorKind.glow, speed: 1.8 });
  }
  p.tx = nx; p.ty = ny; p.moveT = 0; p.moving = true;
  if (dx !== 0) p.face = dx;
  G.steps++;
  sfx.step(G.depth === 0);
  return true;
}

function onArriveTile() {
  const p = G.player;
  revealAround(p.x, p.y, 3);
  const key = `${p.x},${p.y}`;
  const item = G.items.get(key);
  if (item) {
    G.items.delete(key);
    if (item.type === 'gem') {
      G.gems++; G.gemsTotalRun++; G.gemStreak++;
      const pts = 25 + Math.min(50, G.gemStreak * 5);
      G.score += pts;
      G.floaters.add(p.x, p.y, `+${pts} gem`, '#8ff2e4');
      G.particles.spawn(p.x, p.y, { n: 10, color: '#8ff2e4', speed: 1.5 });
      sfx.gem(G.gemStreak);
    } else if (item.type === 'oil') {
      G.oil = Math.min(100, G.oil + 35);
      G.floaters.add(p.x, p.y, '+35 oil', '#ffb042');
      banner('🪔 Oil flask — lantern refilled +35', `Oil now ${Math.ceil(G.oil)}%`, 1600);
      G.particles.spawn(p.x, p.y, { n: 14, color: '#ffb042' });
      sfx.oil();
    } else if (item.type === 'heart') {
      G.hearts = Math.min(3, G.hearts + 1);
      G.floaters.add(p.x, p.y, '+1 heart', '#ff8fa3');
      banner('❤️ Ember heart — +1 heart', 'The lantern flame steadies', 1800);
      sfx.heart();
    } else if (item.type === 'key') {
      G.keysHeld.add(item.kind);
      G.score += 150;
      const kind = KEY_KINDS.find((k) => k.id === item.kind);
      if (item.kind === 'brass') {
        G.exitOpen = true;
        banner('🗝 BRASS KEY FOUND — Exit Gate unlocked!', 'Follow the golden gate on your map · +150 score', 3000);
        sfx.exitOpen();
      } else {
        banner(`🗝 ${kind.name} found!`, `Opens the ${item.kind} door shortcut · +150 score`, 2600);
        sfx.key();
      }
      G.particles.spawn(p.x, p.y, { n: 26, color: kind.glow, speed: 2.2, life: 1 });
      announce(`${kind.name} found.`);
    }
  }
  if (p.x === G.keeper.x && p.y === G.keeper.y) {
    G.keeperBubble = KEEPER.lines[Math.floor(Math.random() * KEEPER.lines.length)];
    sfx.keeper();
  }
  if (p.x === G.exit.x && p.y === G.exit.y && G.exitOpen) completeDepth();
}

function completeDepth() {
  const timeBonus = Math.max(0, 600 - Math.floor(G.depthTime) * 4);
  const oilBonus = Math.floor(G.oil) * 2;
  G.score += 500 + timeBonus + oilBonus;
  if (G.depth === 7) {
    G.mode = 'won';
    G.score += G.hearts * 250;
    banner('🏮 THE LANTERN HEART IS LIT', `All 8 depths cleared · score ${G.score}`, 6000);
    sfx.win();
    announce('You win. The Lantern Heart is lit.');
    return;
  }
  sfx.depthClear();
  banner(`Depth ${G.depth + 1} cleared! +${500 + timeBonus + oilBonus}`,
    `Time bonus ${timeBonus} · oil bonus ${oilBonus} · descending…`, 2800);
  const next = G.depth + 1;
  setTimeout(() => { if (G.mode === 'playing') setupDepth(next); }, 900);
}

function loseRun(reason) {
  G.mode = 'lost';
  G.loseReason = reason;
  banner('🌑 THE LANTERN GOES DARK', reason, 5000);
  sfx.lose();
  announce(`Game over. ${reason}`);
}

function wraithTouch(w) {
  const p = G.player;
  if (p.invuln > 0 || G.mode !== 'playing') return;
  p.invuln = 2.2;
  G.touches++;
  G.hearts--;
  G.oil = Math.max(0, G.oil - 12);
  G.gemStreak = 0;
  G.particles.spawn(p.x, p.y, { n: 24, color: w.core, speed: 2.4 });
  G.floaters.add(p.x, p.y, '-1 heart · -12 oil', '#ff8a7a');
  sfx.hurt();
  if (G.hearts <= 0) { loseRun('The wraiths claimed the last of your hearts.'); return; }
  banner(`👻 ${w.name} strikes! -1 heart, -12 oil`, `${G.hearts} heart${G.hearts === 1 ? '' : 's'} left — keep moving!`, 2200);
  w.state = 'drifting';
  w.path = [];
  w.repath = 2.5;
}

// ---- wraith AI + attract autopilot ------------------------------------------
function updateWraith(w, dt) {
  const p = G.player;
  w.lungeCd = Math.max(0, w.lungeCd - dt);
  if (w.moveT < 1) {
    w.moveT = Math.min(1, w.moveT + dt * w.speed * (w.state === 'lunging' ? 1.9 : 1));
    w.px = w.x + (w.tx - w.x) * w.moveT;
    w.py = w.y + (w.ty - w.y) * w.moveT;
    if (w.moveT >= 1) { w.x = w.tx; w.y = w.ty; }
  } else {
    w.repath -= dt;
    const distToPlayer = Math.abs(w.x - p.x) + Math.abs(w.y - p.y);
    const sense = w.sense + (G.oil > 70 ? 1 : 0);
    if (distToPlayer <= sense) {
      w.state = w.kind === 'ember' && distToPlayer <= 4 && w.lungeCd === 0 ? 'lunging' : 'hunting';
      if (w.state === 'lunging') w.lungeCd = 3.5;
    } else if (w.kind === 'drowned') w.state = 'guarding oil';
    else w.state = 'drifting';
    if (w.repath <= 0 || !w.path.length) {
      w.repath = 0.7;
      if (w.state === 'hunting' || w.state === 'lunging') {
        w.path = findPath(G.maze, w.x, w.y, p.x, p.y, passableOpen) || [];
      } else {
        // Drift toward a random nearby floor tile.
        const opts = [];
        for (let y = 1; y < G.maze.h - 1; y++)
          for (let x = 1; x < G.maze.w - 1; x++)
            if (G.maze.grid[y][x] === TILE.FLOOR && Math.abs(x - w.x) + Math.abs(y - w.y) <= 6) opts.push([x, y]);
        const target = opts[Math.floor(Math.random() * opts.length)] || [w.x, w.y];
        w.path = findPath(G.maze, w.x, w.y, target[0], target[1], passableOpen) || [];
      }
      if (w.path.length > 1) w.path.shift();
    }
    const next = w.path.shift();
    if (next && G.maze.grid[next[1]][next[0]] !== TILE.WALL) {
      w.tx = next[0]; w.ty = next[1]; w.moveT = 0;
    }
  }
  if (Math.abs(w.px - p.px) < 0.55 && Math.abs(w.py - p.py) < 0.55) wraithTouch(w);
}

// Attract mode: the keeper demos the game — key first, then the exit —
// until the first real input hands over control seamlessly.
function autopilotStep() {
  const p = G.player;
  if (p.moveT < 1 || moveQueue.length) return;
  let target = null;
  if (!G.keysHeld.has('brass')) {
    for (const item of G.items.values()) if (item.type === 'key' && item.kind === 'brass') target = item;
  } else target = G.exit;
  if (!target) return;
  const path = findPath(G.maze, p.x, p.y, target.x, target.y,
    (t) => passableOpen(t) || (t === TILE.EXIT && G.exitOpen));
  if (path && path.length > 1) {
    moveQueue = path.slice(1, 7);
    G.pathPreview = path.slice(0, 14);
  }
}

function update(dt, now) {
  G.particles.update(dt);
  G.floaters.update(dt);
  if (G.mode !== 'playing') return;
  G.time += dt;
  G.depthTime += dt;
  G.oil -= dt * (100 / 150); // a full lantern burns ~2.5 minutes
  if (G.oil <= 0) { G.oil = 0; loseRun('Your lantern oil ran dry in the dark.'); return; }
  G.player.invuln = Math.max(0, G.player.invuln - dt);
  G.keeper.mood = keeperMood(G.depth, G.hearts, G.oil);

  // Bell wraiths quicken each time the deep bell tolls.
  if (G.wraiths.some((w) => w.kind === 'bell')) {
    G.bellTimer -= dt;
    if (G.bellTimer <= 0) {
      G.bellTimer = 26;
      sfx.bell();
      banner('🔔 The deep bell tolls…', 'Bell Wraiths quicken for a while', 2000);
      for (const w of G.wraiths) if (w.kind === 'bell') w.speed = Math.min(3.4, w.speed + 0.25);
    }
  }

  if (G.attract) autopilotStep();
  const p = G.player;
  if (p.moveT < 1) {
    p.moveT = Math.min(1, p.moveT + dt * 5.2);
    p.px = p.x + (p.tx - p.x) * p.moveT;
    p.py = p.y + (p.ty - p.y) * p.moveT;
    if (Math.random() < 0.35) {
      G.particles.spawn(p.px + 0.35 * p.face, p.py + 0.2, { n: 1, color: '#ffcf8a', speed: 0.25, life: 0.55, size: 1.8 });
    }
    if (p.moveT >= 1) {
      p.x = p.tx; p.y = p.ty; p.moving = false;
      onArriveTile();
    }
  } else if (moveQueue.length) {
    const [nx, ny] = moveQueue[0];
    if (tryStep(nx - p.x, ny - p.y)) moveQueue.shift();
    else moveQueue = [];
    if (!moveQueue.length) G.pathPreview = null;
  } else if (heldDir && !G.attract) {
    tryStep(heldDir[0], heldDir[1]);
  }

  for (const w of G.wraiths) updateWraith(w, dt);
  const near = G.wraiths.some((w) => Math.abs(w.x - p.x) + Math.abs(w.y - p.y) <= 3);
  if (near && Math.random() < dt * 0.7) sfx.wraithNear();
}

// ---- input ------------------------------------------------------------------
function takeControl() {
  ensureAudio();
  lastInputAt = performance.now();
  if (G.attract) {
    G.attract = false;
    moveQueue = [];
    G.pathPreview = null;
    banner('🏮 You take the lantern', 'WASD / arrows to walk · click a tile to pathfind', 2000);
  }
}

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};

addEventListener('keydown', (e) => {
  if (KEY_DIRS[e.code]) {
    e.preventDefault();
    takeControl();
    if (G.mode === 'playing') { heldDir = KEY_DIRS[e.code]; moveQueue = []; G.pathPreview = null; }
    return;
  }
  if (e.code === 'KeyP') {
    takeControl();
    if (G.mode === 'playing') G.mode = 'paused';
    else if (G.mode === 'paused') G.mode = 'playing';
  } else if (e.code === 'KeyM') {
    ensureAudio();
    banner(toggleMute() ? '🔇 Sound muted' : '🔊 Sound on', '', 1200);
  } else if (e.code === 'KeyR') {
    takeControl();
    if (G.mode === 'playing' || G.mode === 'paused') {
      G.mode = 'playing';
      G.hearts = Math.max(1, G.hearts);
      setupDepth(G.depth);
      banner('↻ Depth restarted', 'Same maze, fresh lantern', 1600);
    }
  } else if (e.code === 'Enter' && (G.mode === 'won' || G.mode === 'lost')) {
    takeControl();
    G.mode = 'playing';
    setupDepth(0, { keepRun: false });
  }
});

addEventListener('keyup', (e) => {
  if (KEY_DIRS[e.code] && heldDir === KEY_DIRS[e.code]) heldDir = null;
});

canvas.addEventListener('pointerdown', (e) => {
  const wasEnd = G.mode === 'won' || G.mode === 'lost';
  takeControl();
  if (wasEnd) { G.mode = 'playing'; setupDepth(0, { keepRun: false }); return; }
  if (G.mode !== 'playing' || !G.geom) return;
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (VIEW.W / rect.width);
  const my = (e.clientY - rect.top) * (VIEW.H / rect.height);
  const { ts, ox, oy } = G.geom;
  const tx = Math.floor((mx - ox) / ts);
  const ty = Math.floor((my - oy) / ts);
  if (tx < 0 || ty < 0 || tx >= G.maze.w || ty >= G.maze.h) return;
  if (G.maze.grid[ty][tx] === TILE.WALL) return;
  const path = findPath(G.maze, G.player.x, G.player.y, tx, ty, tilePassableForPlayer);
  if (path && path.length > 1) {
    moveQueue = path.slice(1);
    G.pathPreview = path;
    G.particles.spawn(tx, ty, { n: 8, color: '#ffd97a', speed: 1 });
  } else {
    banner('No path there yet', 'A locked door may bar the way — find its key', 1600);
    sfx.locked();
  }
});

// ---- deterministic screenshot states (real gameplay, staged) -----------------
function stageShot(n) {
  const plans = [
    { depth: 0, time: 74, steps: 86, score: 640, oil: 78, hearts: 3, brass: false, banner: null },
    { depth: 2, time: 263, steps: 241, score: 1890, oil: 63, hearts: 3, brass: true,
      banner: ['🗝 BRASS KEY FOUND — Exit Gate unlocked!', 'Follow the golden gate on your map · +150 score'] },
    { depth: 4, time: 512, steps: 468, score: 3420, oil: 41, hearts: 2, brass: false,
      banner: ['🔔 The deep bell tolls…', 'Bell Wraiths quicken for a while'] },
    { depth: 7, time: 1047, steps: 913, score: 6840, oil: 57, hearts: 3, brass: true,
      banner: ['🏮 Depth 8 of 8 — The Lantern Heart', 'Maze 29×21 · the final gate is open'] },
  ];
  const plan = plans[n - 1];
  if (!plan) return;
  G.attract = false;
  setupDepth(plan.depth, { keepRun: false });
  G.time = plan.time; G.steps = plan.steps; G.score = plan.score;
  G.oil = plan.oil; G.hearts = plan.hearts; G.depthTime = 96 + n * 31;
  // Walk the keeper deep into the maze along the true solution path so the
  // fog map is honestly filled and the shot is mid-run, not at the stair.
  const brassItem = [...G.items.values()].find((i) => i.type === 'key' && i.kind === 'brass');
  const goal = plan.brass ? G.exit : brassItem;
  const path = findPath(G.maze, 1, 1, goal.x, goal.y, passableOpen) || [[1, 1]];
  const stopAt = Math.min(path.length - 2, Math.floor(path.length * (plan.brass ? 0.72 : 0.55)));
  for (let i = 0; i <= stopAt; i++) revealAround(path[i][0], path[i][1], 3);
  const [px, py] = path[Math.max(0, stopAt)];
  Object.assign(G.player, { x: px, y: py, px, py, tx: px, ty: py, moveT: 1, face: 1 });
  if (plan.brass) {
    G.keysHeld.add('brass');
    G.exitOpen = true;
    if (brassItem) G.items.delete(`${brassItem.x},${brassItem.y}`);
    G.keysHeld.add('silver');
  }
  // Collect a few gems honestly along the walked path for the HUD count.
  for (let i = 0; i <= stopAt; i++) {
    const item = G.items.get(`${path[i][0]},${path[i][1]}`);
    if (item && item.type === 'gem') { G.items.delete(`${item.x},${item.y}`); G.gems++; G.gemsTotalRun++; }
  }
  // Bring one wraith into view, hunting, so its label reads in the shot.
  const near = path[Math.min(path.length - 1, stopAt + 4)] || [px + 2, py];
  if (G.wraiths[0]) Object.assign(G.wraiths[0], { x: near[0], y: near[1], px: near[0], py: near[1], tx: near[0], ty: near[1], moveT: 1, state: 'hunting', repath: 99, path: [] });
  revealAround(px, py, 4);
  if (n > 1) G.keeperBubble = null;
  if (plan.banner) banner(plan.banner[0], plan.banner[1], 60000);
  else banner(`Depth ${plan.depth + 1} of 8 — ${G.maze.cfg.name}`, `Maze ${G.maze.w}×${G.maze.h} · find the Brass Key`, 60000);
}

// ---- boot: straight into gameplay (attract), never a title screen -----------
setupDepth(0, { keepRun: false });
if (SHOT) stageShot(Number(SHOT));
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt, now);
  else { G.particles.update(dt); G.floaters.update(dt); }
  drawScene(ctx, G, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Small handle for headless playtests (not used by the game itself).
window.__lanternDeep = { G, setupDepth, tryStep, stageShot, update, DEPTHS, fmtTime };
