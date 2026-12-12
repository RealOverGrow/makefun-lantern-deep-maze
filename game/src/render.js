// Lantern Deep — canvas rendering: stone maze, lantern light, fog minimap,
// labelled wraiths and zones, HUD with timer / steps / oil / keys / score.
import { TILE, KEY_KINDS, zoneAt } from './maze.js';

export const VIEW = {
  W: 1280, H: 720,
  play: { x: 24, y: 88, w: 832, h: 608 },
  panel: { x: 872, y: 88, w: 384, h: 608 },
  top: { x: 24, y: 16, w: 1232, h: 58 },
};

export function tileGeom(maze) {
  const ts = Math.min(VIEW.play.w / maze.w, VIEW.play.h / maze.h);
  return {
    ts,
    ox: VIEW.play.x + (VIEW.play.w - ts * maze.w) / 2,
    oy: VIEW.play.y + (VIEW.play.h - ts * maze.h) / 2,
  };
}

function hash(x, y, salt = 0) {
  let n = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  n = (n ^ (n >> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function labelPill(ctx, cx, cy, text, fg, bg = 'rgba(8,11,20,0.82)') {
  ctx.font = 'bold 11px Georgia, serif';
  const w = ctx.measureText(text).width + 14;
  roundRect(ctx, cx - w / 2, cy - 10, w, 19, 9);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,122,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy);
}

export function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ---- the maze itself -------------------------------------------------------
function drawMaze(ctx, G, geom, now) {
  const { maze } = G;
  const pal = maze.cfg.pal;
  const { ts, ox, oy } = geom;
  // Backing slab + frame
  roundRect(ctx, ox - 10, oy - 10, ts * maze.w + 20, ts * maze.h + 20, 14);
  ctx.fillStyle = '#0d1220';
  ctx.fill();
  ctx.strokeStyle = shade(pal.wallTop, 0.8);
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let y = 0; y < maze.h; y++) {
    for (let x = 0; x < maze.w; x++) {
      const t = maze.grid[y][x];
      const px = ox + x * ts, py = oy + y * ts;
      const v = hash(x, y, G.depth);
      if (t === TILE.WALL) {
        // Stone block: body, lit top face, brick seams, occasional moss/crack.
        ctx.fillStyle = shade(pal.wall, 0.82 + v * 0.36);
        ctx.fillRect(px, py, ts + 0.5, ts + 0.5);
        ctx.fillStyle = shade(pal.wallTop, 0.85 + v * 0.3);
        ctx.fillRect(px, py, ts + 0.5, Math.max(3, ts * 0.3));
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(px, py + ts * 0.62, ts, 1.4);
        ctx.fillRect(px + ((x + y) % 2 ? ts * 0.5 : ts * 0.18), py + ts * 0.3, 1.4, ts * 0.32);
        if (v > 0.86) { // moss / damp patch
          ctx.fillStyle = 'rgba(90,200,140,0.20)';
          ctx.beginPath();
          ctx.arc(px + ts * (0.25 + v * 0.5), py + ts * 0.72, ts * 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = (x + y) % 2 ? pal.floor : pal.floorAlt;
        ctx.fillRect(px, py, ts + 0.5, ts + 0.5);
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.fillRect(px, py, ts, 1.2);
        if (v > 0.9) { // floor crack
          ctx.strokeStyle = 'rgba(0,0,0,0.4)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px + ts * 0.2, py + ts * 0.8);
          ctx.lineTo(px + ts * 0.5, py + ts * 0.45);
          ctx.lineTo(px + ts * 0.78, py + ts * 0.62);
          ctx.stroke();
        }
        if (G.depth === 0 && v > 0.55) { // flooded sheen on depth 1
          ctx.fillStyle = `rgba(87,200,216,${0.05 + 0.04 * Math.sin(now / 700 + x + y)})`;
          ctx.fillRect(px, py + ts * 0.55, ts, ts * 0.45);
        }
      }
    }
  }

  // Explored tint: walked tiles glow faintly warm so progress reads at a glance.
  ctx.fillStyle = 'rgba(255,190,90,0.07)';
  for (const key of G.explored) {
    const x = key % maze.w, y = Math.floor(key / maze.w);
    if (maze.grid[y][x] !== TILE.WALL) ctx.fillRect(ox + x * ts, oy + y * ts, ts, ts);
  }

  // Click-to-path preview dots.
  if (G.pathPreview && G.pathPreview.length > 1) {
    ctx.fillStyle = 'rgba(255,217,122,0.85)';
    for (const [x, y] of G.pathPreview) {
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * ts, oy + (y + 0.5) * ts, Math.max(2, ts * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawDoor(ctx, G, geom, x, y, tile, now) {
  const { ts, ox, oy } = geom;
  const px = ox + x * ts, py = oy + y * ts;
  const kind = KEY_KINDS.find((k) => k.door === tile);
  const have = G.keysHeld.has(kind.id);
  ctx.fillStyle = '#241a10';
  ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
  ctx.fillStyle = shade(kind.color, 0.55);
  for (let i = 0; i < 3; i++) ctx.fillRect(px + ts * (0.16 + i * 0.28), py + 2, ts * 0.14, ts - 4);
  ctx.fillStyle = kind.color;
  ctx.fillRect(px + 2, py + ts * 0.42, ts - 4, ts * 0.16);
  // Keyhole medallion, pulsing when you carry the matching key.
  const pulse = have ? 1 + 0.18 * Math.sin(now / 180) : 1;
  ctx.beginPath();
  ctx.arc(px + ts / 2, py + ts / 2, ts * 0.17 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = have ? kind.glow : '#14100a';
  ctx.fill();
  ctx.strokeStyle = kind.color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = have ? '#241a10' : kind.color;
  ctx.beginPath();
  ctx.arc(px + ts / 2, py + ts / 2 - 1, ts * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(px + ts / 2 - 1.4, py + ts / 2, 2.8, ts * 0.11);
  labelPill(ctx, px + ts / 2, py - 8, `${kind.id.toUpperCase()} DOOR${have ? ' — key held' : ''}`, kind.glow);
}

function drawExit(ctx, G, geom, now) {
  const { ts, ox, oy } = geom;
  const { x, y } = G.exit;
  const px = ox + x * ts, py = oy + y * ts;
  const open = G.exitOpen;
  const glow = ctx.createRadialGradient(px + ts / 2, py + ts / 2, 2, px + ts / 2, py + ts / 2, ts * 1.9);
  glow.addColorStop(0, open ? 'rgba(255,225,150,0.75)' : 'rgba(255,190,90,0.34)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - ts * 1.4, py - ts * 1.4, ts * 3.8, ts * 3.8);
  // Gate arch with descending stair beyond.
  ctx.fillStyle = open ? '#ffe9b0' : '#3a2c14';
  roundRect(ctx, px + ts * 0.08, py + ts * 0.02, ts * 0.84, ts * 0.96, ts * 0.34);
  ctx.fill();
  ctx.fillStyle = open ? '#fff7dd' : '#171106';
  roundRect(ctx, px + ts * 0.2, py + ts * 0.14, ts * 0.6, ts * 0.84, ts * 0.26);
  ctx.fill();
  if (!open) {
    ctx.strokeStyle = '#e8b64c';
    ctx.lineWidth = Math.max(2, ts * 0.07);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(px + ts * (0.32 + i * 0.18), py + ts * 0.16);
      ctx.lineTo(px + ts * (0.32 + i * 0.18), py + ts * 0.96);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = 'rgba(120,85,30,0.55)';
    for (let i = 0; i < 3; i++) ctx.fillRect(px + ts * 0.24, py + ts * (0.55 + i * 0.15), ts * 0.52, 2.4);
  }
  const label = G.depth === 7
    ? (open ? 'EXIT GATE — the Lantern Heart' : 'EXIT GATE — needs Brass Key')
    : (open ? `EXIT GATE — down to Depth ${G.depth + 2}` : 'EXIT GATE — needs Brass Key');
  labelPill(ctx, px + ts / 2, py - 10, label, open ? '#ffe9b0' : '#ffd97a');
}

function drawItem(ctx, G, geom, item, now) {
  const { ts, ox, oy } = geom;
  const cx = ox + (item.x + 0.5) * ts;
  const bob = Math.sin(now / 420 + item.x * 1.7 + item.y) * ts * 0.05;
  const cy = oy + (item.y + 0.5) * ts + bob;
  if (item.type === 'gem') {
    const colors = ['#6ee7ff', '#ff8fd0', '#9fe870', '#ffd97a'];
    const c = colors[(item.x + item.y) % 4];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(now / 600 + item.x) * 0.25);
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(0, -ts * 0.24); ctx.lineTo(ts * 0.17, 0); ctx.lineTo(0, ts * 0.24); ctx.lineTo(-ts * 0.17, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(0, -ts * 0.24); ctx.lineTo(ts * 0.08, -ts * 0.02); ctx.lineTo(-ts * 0.08, -ts * 0.02);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (item.type === 'oil') {
    ctx.fillStyle = '#7a4d16';
    roundRect(ctx, cx - ts * 0.15, cy - ts * 0.2, ts * 0.3, ts * 0.42, 4);
    ctx.fill();
    ctx.fillStyle = '#ffb042';
    roundRect(ctx, cx - ts * 0.15, cy - ts * 0.02, ts * 0.3, ts * 0.24, 4);
    ctx.fill();
    ctx.fillStyle = '#3a2c14';
    ctx.fillRect(cx - ts * 0.07, cy - ts * 0.3, ts * 0.14, ts * 0.12);
    labelPill(ctx, cx, cy - ts * 0.52, 'OIL FLASK +35', '#ffcf8a');
  } else if (item.type === 'heart') {
    ctx.fillStyle = '#ff5d73';
    ctx.beginPath();
    const s = ts * 0.2;
    ctx.moveTo(cx, cy + s * 1.15);
    ctx.bezierCurveTo(cx - s * 1.7, cy - s * 0.2, cx - s * 0.8, cy - s * 1.5, cx, cy - s * 0.45);
    ctx.bezierCurveTo(cx + s * 0.8, cy - s * 1.5, cx + s * 1.7, cy - s * 0.2, cx, cy + s * 1.15);
    ctx.fill();
    labelPill(ctx, cx, cy - ts * 0.55, 'EMBER HEART +1', '#ffb3c0');
  } else if (item.type === 'key') {
    const kind = KEY_KINDS.find((k) => k.id === item.kind);
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, ts * 0.95);
    glow.addColorStop(0, kind.glow + 'aa');
    glow.addColorStop(1, kind.glow + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - ts, cy - ts, ts * 2, ts * 2);
    ctx.strokeStyle = kind.color;
    ctx.lineWidth = Math.max(3, ts * 0.1);
    ctx.beginPath(); ctx.arc(cx - ts * 0.16, cy, ts * 0.16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - ts * 0.02, cy); ctx.lineTo(cx + ts * 0.34, cy);
    ctx.moveTo(cx + ts * 0.24, cy); ctx.lineTo(cx + ts * 0.24, cy + ts * 0.15);
    ctx.moveTo(cx + ts * 0.34, cy); ctx.lineTo(cx + ts * 0.34, cy + ts * 0.2);
    ctx.stroke();
    labelPill(ctx, cx, cy - ts * 0.58, kind.name.toUpperCase(), kind.glow);
  }
}

function drawKeeperFigure(ctx, cx, cy, ts, opts) {
  const { robe, trim, face, lantern, flip = 1, bob = 0 } = opts;
  const s = ts;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(flip, 1);
  // soft shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, s * 0.4, s * 0.3, s * 0.11, 0, 0, Math.PI * 2); ctx.fill();
  // robe
  ctx.fillStyle = robe;
  ctx.beginPath();
  ctx.moveTo(-s * 0.26, s * 0.42);
  ctx.quadraticCurveTo(-s * 0.3, -s * 0.05, -s * 0.13, -s * 0.22);
  ctx.lineTo(s * 0.13, -s * 0.22);
  ctx.quadraticCurveTo(s * 0.3, -s * 0.05, s * 0.26, s * 0.42);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.stroke();
  // belt + satchel
  ctx.fillStyle = trim;
  ctx.fillRect(-s * 0.17, s * 0.08, s * 0.34, s * 0.07);
  // hood + face
  ctx.fillStyle = shade(robe.startsWith('#') ? robe : '#33415e', 0.75);
  ctx.beginPath(); ctx.arc(0, -s * 0.3, s * 0.21, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(s * 0.03, -s * 0.28, s * 0.13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1c2436';
  ctx.beginPath(); ctx.arc(s * 0.08, -s * 0.3, s * 0.028, 0, Math.PI * 2); ctx.fill();
  if (lantern) {
    // arm + hanging lantern with live flame
    ctx.strokeStyle = robe; ctx.lineWidth = s * 0.11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s * 0.14, -s * 0.08); ctx.lineTo(s * 0.36, s * 0.1); ctx.stroke();
    const lx = s * 0.4, ly = s * 0.24;
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(s * 0.36, s * 0.1); ctx.lineTo(lx, ly - s * 0.14); ctx.stroke();
    ctx.fillStyle = '#2a2118';
    roundRect(ctx, lx - s * 0.11, ly - s * 0.14, s * 0.22, s * 0.3, 3); ctx.fill();
    ctx.fillStyle = '#ffd97a';
    roundRect(ctx, lx - s * 0.075, ly - s * 0.09, s * 0.15, s * 0.2, 2); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(lx, ly + s * 0.01, s * 0.045, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawWraith(ctx, geom, w, now) {
  const { ts, ox, oy } = geom;
  const cx = ox + (w.px + 0.5) * ts;
  const cy = oy + (w.py + 0.5) * ts + Math.sin(now / 380 + w.wobble) * ts * 0.07;
  const s = ts;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, ts * 1.25);
  glow.addColorStop(0, w.core + '55');
  glow.addColorStop(1, w.core + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - ts * 1.3, cy - ts * 1.3, ts * 2.6, ts * 2.6);
  // tattered ghost body
  ctx.fillStyle = w.color;
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.12, s * 0.27, Math.PI, 0);
  ctx.lineTo(cx + s * 0.27, cy + s * 0.3);
  for (let i = 0; i < 4; i++) {
    const fx = cx + s * (0.27 - i * 0.18);
    ctx.lineTo(fx - s * 0.09, cy + s * (0.16 + 0.1 * Math.sin(now / 200 + i * 1.7 + w.wobble)));
    ctx.lineTo(fx - s * 0.18, cy + s * 0.3);
  }
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = w.core;
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.05, s * 0.15, 0, Math.PI * 2); ctx.fill();
  // hollow eyes, angry when hunting
  const hunting = w.state === 'hunting' || w.state === 'lunging';
  ctx.fillStyle = hunting ? '#ff4757' : '#141a2a';
  ctx.beginPath(); ctx.arc(cx - s * 0.09, cy - s * 0.16, s * 0.045, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + s * 0.09, cy - s * 0.16, s * 0.045, 0, Math.PI * 2); ctx.fill();
  if (hunting) {
    ctx.strokeStyle = '#ff4757'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.15, cy - s * 0.26); ctx.lineTo(cx - s * 0.03, cy - s * 0.2);
    ctx.moveTo(cx + s * 0.15, cy - s * 0.26); ctx.lineTo(cx + s * 0.03, cy - s * 0.2);
    ctx.stroke();
  }
  labelPill(ctx, cx, cy - s * 0.62, `${w.name} — ${w.state}`, w.color);
}

// ---- HUD, minimap, side panel ----------------------------------------------
function panelBox(ctx, x, y, w, h, title) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(13,18,32,0.92)';
  ctx.fill();
  ctx.strokeStyle = '#2c3a5c';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (title) {
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(title, x + 14, y + 22);
  }
}

function drawTopBar(ctx, G, now) {
  const { x, y, w, h } = VIEW.top;
  panelBox(ctx, x, y, w, h, null);
  ctx.textBaseline = 'middle';
  // Title + depth
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd97a';
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText('🏮 LANTERN DEEP', x + 16, y + 21);
  ctx.fillStyle = '#aebbd6';
  ctx.font = '13px Georgia, serif';
  ctx.fillText(`Depth ${G.depth + 1} of 8 — ${G.maze.cfg.name} · maze ${G.maze.w}×${G.maze.h} · ${zoneAt(G.maze, G.player.x, G.player.y)}`, x + 16, y + 43);

  const stats = [
    ['⏱ TIME', fmtTime(G.time)],
    ['👣 STEPS', String(G.steps)],
    ['◆ SCORE', String(G.score)],
    ['💎 GEMS', `${G.gems}/${G.gemsTotal}`],
  ];
  let sx = x + 496;
  for (const [label, value] of stats) {
    ctx.fillStyle = '#7f8fb3';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillText(label, sx, y + 15);
    ctx.fillStyle = '#f2f5ff';
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText(value, sx, y + 38);
    sx += 106;
  }
  // Hearts
  ctx.fillStyle = '#7f8fb3';
  ctx.font = 'bold 10px Georgia, serif';
  ctx.fillText('HEARTS', sx, y + 15);
  ctx.font = '19px Georgia, serif';
  ctx.fillText('❤️'.repeat(Math.max(0, G.hearts)) + '🖤'.repeat(Math.max(0, 3 - G.hearts)), sx, y + 38);
  // Oil bar
  const ox = x + w - 196;
  ctx.fillStyle = '#7f8fb3';
  ctx.font = 'bold 10px Georgia, serif';
  ctx.fillText(`🪔 LANTERN OIL ${Math.ceil(G.oil)}%`, ox, y + 15);
  roundRect(ctx, ox, y + 26, 180, 15, 7);
  ctx.fillStyle = '#1a2238'; ctx.fill();
  const frac = Math.max(0, Math.min(1, G.oil / 100));
  const grad = ctx.createLinearGradient(ox, 0, ox + 180, 0);
  grad.addColorStop(0, G.oil < 25 ? '#ff5d47' : '#ff9a3c');
  grad.addColorStop(1, '#ffd97a');
  roundRect(ctx, ox, y + 26, Math.max(10, 180 * frac), 15, 7);
  ctx.fillStyle = grad; ctx.fill();
  if (G.oil < 25 && Math.sin(now / 160) > 0) {
    ctx.fillStyle = '#ff8a7a';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.fillText('OIL LOW — find a flask!', ox, y + 52);
  }
}

function drawMinimap(ctx, G) {
  const { x, y, w } = VIEW.panel;
  const mapY = y + 34, mapH = 236;
  panelBox(ctx, x, y, w, mapH + 46, '🗺  MAP — fills as you explore (fog)');
  const { maze } = G;
  const ts = Math.min((w - 28) / maze.w, mapH / maze.h);
  const ox = x + (w - ts * maze.w) / 2;
  const oy = mapY + (mapH - ts * maze.h) / 2;
  ctx.fillStyle = '#0a0f1c';
  ctx.fillRect(ox - 3, oy - 3, ts * maze.w + 6, ts * maze.h + 6);
  for (let ty = 0; ty < maze.h; ty++) {
    for (let tx = 0; tx < maze.w; tx++) {
      if (!G.explored.has(ty * maze.w + tx)) continue;
      const t = maze.grid[ty][tx];
      ctx.fillStyle = t === TILE.WALL ? '#3d4f75' : '#c8a75a';
      if (t === TILE.EXIT) ctx.fillStyle = '#ffe9b0';
      ctx.fillRect(ox + tx * ts, oy + ty * ts, Math.max(1, ts - 0.6), Math.max(1, ts - 0.6));
    }
  }
  // Markers only where explored (or always for the exit once seen).
  const dot = (tx, ty, color, r = 3.4) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(ox + (tx + 0.5) * ts, oy + (ty + 0.5) * ts, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0a0f1c'; ctx.lineWidth = 1.2; ctx.stroke();
  };
  for (const item of G.items.values()) {
    if (!G.explored.has(item.y * maze.w + item.x)) continue;
    if (item.type === 'key') dot(item.x, item.y, KEY_KINDS.find((k) => k.id === item.kind).glow, 4);
    else if (item.type === 'oil') dot(item.x, item.y, '#ffb042');
    else if (item.type === 'heart') dot(item.x, item.y, '#ff5d73');
  }
  if (G.explored.has(G.exit.y * maze.w + G.exit.x)) dot(G.exit.x, G.exit.y, '#fff3c4', 4.6);
  for (const wr of G.wraiths) {
    if (G.explored.has(wr.y * maze.w + wr.x)) dot(wr.x, wr.y, wr.core, 3.6);
  }
  dot(G.player.x, G.player.y, '#ffffff', 4.6);
  const pct = Math.round((G.exploredFloor / G.floorTotal) * 100);
  ctx.fillStyle = '#aebbd6';
  ctx.font = '12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Explored ${pct}% of Depth ${G.depth + 1} · ⚪ you · 🔴 wraiths · 🟡 keys/oil`, x + 14, y + mapH + 36);
  return y + mapH + 46;
}

function drawObjectives(ctx, G, top) {
  const { x, w } = VIEW.panel;
  const h = 148;
  panelBox(ctx, x, top + 10, w, h, '📜  OBJECTIVES — Depth ' + (G.depth + 1));
  const rows = [
    [G.keysHeld.has('brass') || G.exitOpen, 'Find the Brass Key'],
    [G.exitOpen, 'Unlock the Exit Gate'],
    [false, G.depth === 7 ? 'Reach the Lantern Heart (final exit)' : `Descend to Depth ${G.depth + 2} of 8`],
    [G.gems >= G.gemsTotal, `Gather gems (${G.gems}/${G.gemsTotal}) — optional, for score`],
    [G.oil > 25, `Keep the lantern lit (oil ${Math.ceil(G.oil)}%)`],
  ];
  ctx.font = '14px Georgia, serif';
  ctx.textAlign = 'left';
  rows.forEach(([done, text], i) => {
    const ry = top + 48 + i * 21;
    ctx.fillStyle = done ? '#9fe870' : '#5b6b8f';
    ctx.fillText(done ? '☑' : '☐', x + 16, ry);
    ctx.fillStyle = done ? '#cfe8c0' : '#dbe4f5';
    ctx.fillText(text, x + 40, ry);
  });
  // Key ring
  const ky = top + 48 + rows.length * 21 + 2;
  ctx.fillStyle = '#7f8fb3';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.fillText('KEY RING:', x + 16, ky);
  let kx = x + 92;
  for (const kind of KEY_KINDS) {
    const held = G.keysHeld.has(kind.id);
    ctx.fillStyle = held ? kind.glow : '#3a4664';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText(`${held ? '🗝' : '·'} ${kind.id}`, kx, ky);
    kx += 92;
  }
  return top + 10 + h;
}

function drawLegend(ctx, G, top) {
  const { x, w } = VIEW.panel;
  const h = VIEW.panel.y + VIEW.panel.h - (top + 10);
  panelBox(ctx, x, top + 10, w, h, '👻  WRAITHS ON THIS DEPTH');
  ctx.textAlign = 'left';
  const seen = [...new Set(G.wraiths.map((wr) => wr.kind))];
  seen.forEach((kind, i) => {
    const wr = G.wraiths.find((v) => v.kind === kind);
    const ry = top + 46 + i * 20;
    ctx.fillStyle = wr.color;
    ctx.font = 'bold 12.5px Georgia, serif';
    ctx.fillText(`● ${wr.name}`, x + 16, ry);
    ctx.fillStyle = '#93a5c9';
    ctx.font = '12px Georgia, serif';
    ctx.fillText(wr.blurb, x + 168, ry);
  });
  const cy = top + 46 + seen.length * 20 + 8;
  ctx.fillStyle = '#7f8fb3';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.fillText('CONTROLS', x + 16, cy);
  ctx.fillStyle = '#c6d2ea';
  ctx.font = '12.5px Georgia, serif';
  const lines = [
    'WASD / arrows — walk tile by tile',
    'Mouse click a tile — pathfind there',
    'P pause · M mute · R restart depth',
  ];
  lines.forEach((line, i) => ctx.fillText(line, x + 16, cy + 19 + i * 17));
  if (G.attract) {
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText('▶ ATTRACT MODE — press any key / click to play', x + 16, top + h - 2);
  }
}

function drawBanner(ctx, G, now) {
  if (!G.banner || now > G.banner.until) return;
  const remain = G.banner.until - now;
  const alpha = Math.min(1, remain / 500, (G.banner.dur - remain) / 250 + 0.2);
  const cx = VIEW.play.x + VIEW.play.w / 2;
  const cy = VIEW.play.y + 54;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = 'bold 27px Georgia, serif';
  const w = Math.max(ctx.measureText(G.banner.text).width, 320) + 56;
  roundRect(ctx, cx - w / 2, cy - 34, w, G.banner.sub ? 74 : 56, 14);
  ctx.fillStyle = 'rgba(20,16,6,0.9)';
  ctx.fill();
  ctx.strokeStyle = '#e8b64c';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd97a';
  ctx.fillText(G.banner.text, cx, cy - 4);
  if (G.banner.sub) {
    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = '#e8ddc0';
    ctx.fillText(G.banner.sub, cx, cy + 22);
  }
  ctx.restore();
}

function drawEndOverlay(ctx, G) {
  if (G.mode !== 'won' && G.mode !== 'lost' && G.mode !== 'paused') return;
  ctx.fillStyle = 'rgba(5,7,13,0.62)';
  ctx.fillRect(VIEW.play.x, VIEW.play.y, VIEW.play.w, VIEW.play.h);
  const cx = VIEW.play.x + VIEW.play.w / 2;
  const cy = VIEW.play.y + VIEW.play.h / 2;
  ctx.textAlign = 'center';
  if (G.mode === 'paused') {
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 44px Georgia, serif';
    ctx.fillText('⏸ PAUSED', cx, cy - 10);
    ctx.fillStyle = '#dbe4f5';
    ctx.font = '17px Georgia, serif';
    ctx.fillText('Press P to resume · R to restart this depth', cx, cy + 28);
    return;
  }
  const won = G.mode === 'won';
  ctx.fillStyle = won ? '#ffe9b0' : '#ff9a8a';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(won ? '🏮 THE LANTERN HEART IS LIT' : '🌑 THE LANTERN GOES DARK', cx, cy - 66);
  ctx.fillStyle = '#e8eefc';
  ctx.font = '18px Georgia, serif';
  ctx.fillText(
    won
      ? `You carried the light through all 8 depths in ${fmtTime(G.time)} and ${G.steps} steps.`
      : `${G.loseReason} You reached Depth ${G.depth + 1} of 8 in ${fmtTime(G.time)} and ${G.steps} steps.`,
    cx, cy - 28);
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillStyle = '#ffd97a';
  ctx.fillText(`Final score ${G.score} · gems ${G.gemsTotalRun} · wraith touches ${G.touches}`, cx, cy + 12);
  ctx.fillStyle = '#aebbd6';
  ctx.font = '16px Georgia, serif';
  ctx.fillText('Press Enter or click to start a new run from Depth 1', cx, cy + 52);
}

// Master draw: background, maze, actors, lantern darkness, HUD, panels.
export function drawScene(ctx, G, now) {
  ctx.fillStyle = '#07090f';
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  const geom = tileGeom(G.maze);
  G.geom = geom;
  drawMaze(ctx, G, geom, now);

  // Zone nameplates at explored zone centers.
  for (const zone of G.zones) {
    if (!G.explored.has(zone.y * G.maze.w + zone.x)) continue;
    labelPill(ctx, geom.ox + (zone.x + 0.5) * geom.ts, geom.oy + (zone.y + 0.5) * geom.ts,
      `✦ ${zone.name}`, G.maze.cfg.pal.accent, 'rgba(8,11,20,0.55)');
  }

  for (let y = 0; y < G.maze.h; y++)
    for (let x = 0; x < G.maze.w; x++) {
      const t = G.maze.grid[y][x];
      if (t >= TILE.DOOR_BRASS && t <= TILE.DOOR_IRON) drawDoor(ctx, G, geom, x, y, t, now);
    }
  drawExit(ctx, G, geom, now);
  for (const item of G.items.values()) drawItem(ctx, G, geom, item, now);

  // Old Marrow at the stair, with name + mood.
  const kx = geom.ox + (G.keeper.x + 0.5) * geom.ts;
  const ky = geom.oy + (G.keeper.y + 0.5) * geom.ts;
  drawKeeperFigure(ctx, kx, ky, geom.ts * 0.92, {
    robe: '#5b4a7a', trim: '#cdb4ff', face: '#e8c39a', lantern: false,
    bob: Math.sin(now / 700) * 1.2,
  });
  labelPill(ctx, kx, ky - geom.ts * 0.72, `OLD MARROW — guide · ${G.keeper.mood}`, '#e2d4ff');
  if (G.keeperBubble) {
    ctx.font = '13px Georgia, serif';
    const text = `“${G.keeperBubble}”`;
    const w = ctx.measureText(text).width + 22;
    const bx = Math.min(Math.max(kx, VIEW.play.x + w / 2), VIEW.play.x + VIEW.play.w - w / 2);
    roundRect(ctx, bx - w / 2, ky - geom.ts * 0.72 - 44, w, 30, 10);
    ctx.fillStyle = 'rgba(244,238,255,0.95)';
    ctx.fill();
    ctx.fillStyle = '#2c2145';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx, ky - geom.ts * 0.72 - 28);
  }

  for (const w of G.wraiths) drawWraith(ctx, geom, w, now);

  // The player keeper, blinking while invulnerable after a wraith touch.
  const p = G.player;
  const blink = p.invuln > 0 && Math.sin(now / 70) > 0.2;
  if (!blink) {
    drawKeeperFigure(ctx, geom.ox + (p.px + 0.5) * geom.ts, geom.oy + (p.py + 0.5) * geom.ts, geom.ts, {
      robe: '#2e5e8c', trim: '#ffd97a', face: '#f0c8a0', lantern: true,
      flip: p.face, bob: p.moving ? Math.abs(Math.sin(now / 90)) * -2 : Math.sin(now / 650) * 1,
    });
  }
  labelPill(ctx, geom.ox + (p.px + 0.5) * geom.ts, geom.oy + (p.py + 0.5) * geom.ts - geom.ts * 0.78,
    G.attract ? 'LANTERN KEEPER — attract mode' : 'YOU — Lantern Keeper', '#ffe9b0');

  // Lantern light: warm pool around the player, gentle darkness beyond.
  const lx = geom.ox + (p.px + 0.9) * geom.ts;
  const ly = geom.oy + (p.py + 0.7) * geom.ts;
  const radius = geom.ts * (3.2 + (G.oil / 100) * 4.6) * (1 + 0.03 * Math.sin(now / 130));
  const dark = ctx.createRadialGradient(lx, ly, radius * 0.25, lx, ly, radius * 2.1);
  dark.addColorStop(0, 'rgba(255,190,90,0.13)');
  dark.addColorStop(0.45, 'rgba(6,8,16,0.10)');
  dark.addColorStop(1, 'rgba(4,6,13,0.52)');
  ctx.save();
  roundRect(ctx, VIEW.play.x, VIEW.play.y, VIEW.play.w, VIEW.play.h, 12);
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(VIEW.play.x, VIEW.play.y, VIEW.play.w, VIEW.play.h);
  ctx.restore();

  const toPx = (fx, fy) => [geom.ox + (fx + 0.5) * geom.ts, geom.oy + (fy + 0.5) * geom.ts];
  G.particles.draw(ctx, toPx);
  G.floaters.draw(ctx, toPx);

  drawTopBar(ctx, G, now);
  const afterMap = drawMinimap(ctx, G);
  const afterObj = drawObjectives(ctx, G, afterMap);
  drawLegend(ctx, G, afterObj);
  drawBanner(ctx, G, now);
  drawEndOverlay(ctx, G);
}
