// Lantern Deep — maze generation, depth table, and pathfinding.
// Eight seeded depths grow from a 15x11 flooded gallery to a 29x21 bell shaft.

export const TILE = { WALL: 0, FLOOR: 1, DOOR_BRASS: 2, DOOR_SILVER: 3, DOOR_IRON: 4, EXIT: 5 };

export const KEY_KINDS = [
  { id: 'brass',  name: 'Brass Key',  door: TILE.DOOR_BRASS,  color: '#e8b64c', glow: '#ffd97a' },
  { id: 'silver', name: 'Silver Key', door: TILE.DOOR_SILVER, color: '#cfd8e6', glow: '#ffffff' },
  { id: 'iron',   name: 'Iron Key',   door: TILE.DOOR_IRON,   color: '#8d97a8', glow: '#c3cede' },
];

// The eight depths: name, maze size in tiles, wraith roster, palette, zone names.
export const DEPTHS = [
  { name: 'The Flooded Gallery', w: 15, h: 11, wraiths: ['pale'],                 oil: 100,
    zones: ['Flooded Gallery', 'Drowned Steps', 'Moss Arcade', 'The Low Cistern'],
    pal: { wall: '#33506b', wallTop: '#4d7496', floor: '#1b2a3a', floorAlt: '#16222f', accent: '#57c8d8' } },
  { name: 'The Candle Vaults',   w: 17, h: 13, wraiths: ['pale', 'pale'],         oil: 100,
    zones: ['Candle Vaults', 'Wax Chapel', 'Soot Corridor', 'The Tallow Store'],
    pal: { wall: '#5b4a33', wallTop: '#8a6f47', floor: '#2c2417', floorAlt: '#241c11', accent: '#ffb042' } },
  { name: 'The Bell Shaft',      w: 19, h: 13, wraiths: ['pale', 'bell'],         oil: 95,
    zones: ['Bell Shaft', 'Rope Walk', 'The Muffled Landing', 'Counterweight Pit'],
    pal: { wall: '#4a3d63', wallTop: '#6f5c96', floor: '#221b33', floorAlt: '#1a1428', accent: '#b79cff' } },
  { name: 'The Root Cellars',    w: 21, h: 15, wraiths: ['pale', 'bell', 'drowned'], oil: 95,
    zones: ['Root Cellars', 'Turnip Rows', 'The Weeping Wall', 'Barrel Hollow'],
    pal: { wall: '#3d5b38', wallTop: '#5d8a52', floor: '#1d2b1a', floorAlt: '#162113', accent: '#9fe870' } },
  { name: 'The Ember Works',     w: 23, h: 17, wraiths: ['bell', 'ember', 'pale'],   oil: 90,
    zones: ['Ember Works', 'Slag Run', 'The Cold Forge', 'Ash Sluice'],
    pal: { wall: '#63383a', wallTop: '#96575a', floor: '#331d1e', floorAlt: '#281517', accent: '#ff7a59' } },
  { name: 'The Mirror Halls',    w: 25, h: 17, wraiths: ['ember', 'drowned', 'bell'], oil: 90,
    zones: ['Mirror Halls', 'The False Landing', 'Silvering Room', 'Echo Arcade'],
    pal: { wall: '#37555e', wallTop: '#54828f', floor: '#182a30', floorAlt: '#122025', accent: '#8ff2e4' } },
  { name: 'The Sunken Choir',    w: 27, h: 19, wraiths: ['drowned', 'bell', 'ember', 'pale'], oil: 85,
    zones: ['Sunken Choir', 'Drowned Nave', 'The Silent Organ', 'Tide Steps'],
    pal: { wall: '#2f4468', wallTop: '#4a6aa3', floor: '#16233c', floorAlt: '#101a2e', accent: '#7ab8ff' } },
  { name: 'The Lantern Heart',   w: 29, h: 21, wraiths: ['ember', 'bell', 'drowned', 'pale', 'ember'], oil: 85,
    zones: ['Lantern Heart', 'The First Wick', 'Oil Mother\'s Hall', 'The Last Stair'],
    pal: { wall: '#5e4a2a', wallTop: '#96783f', floor: '#2e2412', floorAlt: '#231a0d', accent: '#ffd97a' } },
];

// Deterministic RNG so every depth (and every screenshot) is reproducible.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Recursive-backtracker maze on the odd tile lattice, then a few loop walls
// knocked through so wraiths (and keepers) can circle instead of dead-ending.
export function generateMaze(depthIndex, seed) {
  const cfg = DEPTHS[depthIndex];
  const { w, h } = cfg;
  const rng = makeRng(seed * 7919 + depthIndex * 104729 + 17);
  const grid = Array.from({ length: h }, () => new Array(w).fill(TILE.WALL));
  const stack = [[1, 1]];
  grid[1][1] = TILE.FLOOR;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = dirs
      .map(([dx, dy]) => [cx + dx, cy + dy, cx + dx / 2, cy + dy / 2])
      .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && grid[ny][nx] === TILE.WALL);
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, mx, my] = options[Math.floor(rng() * options.length)];
    grid[my][mx] = TILE.FLOOR;
    grid[ny][nx] = TILE.FLOOR;
    stack.push([nx, ny]);
  }
  // Knock loop passages; remember them — silver/iron doors sit on loops, so
  // they guard shortcuts and gem alcoves, never the only way through.
  const loops = [];
  const knock = Math.floor((w * h) / 55);
  for (let i = 0, guard = 0; i < knock && guard < 400; guard++) {
    const x = 1 + Math.floor(rng() * (w - 2));
    const y = 1 + Math.floor(rng() * (h - 2));
    if (grid[y][x] !== TILE.WALL) continue;
    const horiz = grid[y][x - 1] === TILE.FLOOR && grid[y][x + 1] === TILE.FLOOR;
    const vert = grid[y - 1][x] === TILE.FLOOR && grid[y + 1][x] === TILE.FLOOR;
    if (horiz !== vert) { grid[y][x] = TILE.FLOOR; loops.push([x, y]); i++; }
  }
  return { cfg, w, h, grid, loops, rng };
}

export function floorTiles(maze) {
  const out = [];
  for (let y = 0; y < maze.h; y++)
    for (let x = 0; x < maze.w; x++)
      if (maze.grid[y][x] === TILE.FLOOR) out.push([x, y]);
  return out;
}

// Breadth-first distances over passable tiles; `passable(tile)` decides doors.
export function bfsDistances(maze, sx, sy, passable) {
  const dist = Array.from({ length: maze.h }, () => new Array(maze.w).fill(-1));
  const queue = [[sx, sy]];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) continue;
      if (dist[ny][nx] !== -1 || !passable(maze.grid[ny][nx])) continue;
      dist[ny][nx] = dist[y][x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

// Shortest tile path (inclusive of both ends), or null when unreachable.
export function findPath(maze, sx, sy, tx, ty, passable) {
  if (sx === tx && sy === ty) return [[sx, sy]];
  const prev = new Map();
  const seen = new Set([sy * maze.w + sx]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      const key = ny * maze.w + nx;
      if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h || seen.has(key)) continue;
      if (!passable(maze.grid[ny][nx]) && !(nx === tx && ny === ty)) continue;
      seen.add(key);
      prev.set(key, [x, y]);
      if (nx === tx && ny === ty) {
        const path = [[tx, ty]];
        let cur = [tx, ty];
        while (!(cur[0] === sx && cur[1] === sy)) {
          cur = prev.get(cur[1] * maze.w + cur[0]);
          path.unshift(cur);
        }
        return path;
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

// Which named zone a tile belongs to: quadrants of the maze, one name each.
export function zoneAt(maze, x, y) {
  const east = x >= maze.w / 2, south = y >= maze.h / 2;
  return maze.cfg.zones[(south ? 2 : 0) + (east ? 1 : 0)];
}

export function zoneCenters(maze) {
  const spots = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  return spots.map(([fx, fy], i) => {
    let bx = Math.floor(maze.w * fx), by = Math.floor(maze.h * fy), best = 1e9;
    for (const [x, y] of floorTiles(maze)) {
      const d = Math.abs(x - maze.w * fx) + Math.abs(y - maze.h * fy);
      if (d < best && zoneAt(maze, x, y) === maze.cfg.zones[i]) { best = d; bx = x; by = y; }
    }
    return { name: maze.cfg.zones[i], x: bx, y: by };
  });
}
