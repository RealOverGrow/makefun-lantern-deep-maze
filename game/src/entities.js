// Lantern Deep — the four wraith kinds, Old Marrow the guide, and particles.

// Each wraith hunts differently; its label in the maze shows name + state.
export const WRAITH_KINDS = {
  pale: {
    name: 'PALE WRAITH', color: '#dfe9ff', core: '#8fb4e8', speed: 2.1, sense: 7,
    blurb: 'slow, relentless drifter',
  },
  bell: {
    name: 'BELL WRAITH', color: '#cdb4ff', core: '#8a63e0', speed: 2.5, sense: 9,
    blurb: 'hears steps; bell quickens it',
  },
  drowned: {
    name: 'DROWNED WRAITH', color: '#9fe8dd', core: '#2e9e8f', speed: 2.3, sense: 6,
    blurb: 'guards oil and wet places',
  },
  ember: {
    name: 'EMBER WRAITH', color: '#ffc49b', core: '#e05a2b', speed: 2.9, sense: 8,
    blurb: 'lunges, then smoulders',
  },
};

export function makeWraith(kind, x, y) {
  const spec = WRAITH_KINDS[kind];
  return {
    kind, name: spec.name, color: spec.color, core: spec.core,
    speed: spec.speed, sense: spec.sense,
    x, y, px: x, py: y, tx: x, ty: y, moveT: 1,
    state: 'drifting', path: [], repath: 0, lungeCd: 0, wobble: Math.random() * 6.28,
  };
}

// Old Marrow, the retired keeper who tends the first stair of every depth.
export const KEEPER = {
  name: 'OLD MARROW',
  role: 'retired keeper, your guide',
  moods: ['cheerful', 'watchful', 'uneasy', 'proud', 'solemn'],
  lines: [
    'Brass opens the way down. Silver and iron open the shortcuts.',
    'Mind your oil, keeper. The dark down here is hungry.',
    'A wraith cannot abide a bright lantern — keep it fed.',
    'The map remembers where you have walked. So do they.',
    'Eight depths. One heart of light. Mind the bell.',
  ],
};

export function keeperMood(depthIndex, hearts, oil) {
  if (hearts <= 1 || oil < 20) return 'uneasy';
  if (depthIndex >= 6) return 'solemn';
  if (depthIndex >= 3) return 'watchful';
  return 'cheerful';
}

// A tiny pooled particle system: lantern sparks, gem bursts, wraith smoke.
export class Particles {
  constructor(cap = 420) {
    this.pool = [];
    this.cap = cap;
  }

  spawn(x, y, { n = 8, color = '#ffd97a', speed = 1.4, life = 0.7, size = 2.4, rise = 0.4 } = {}) {
    for (let i = 0; i < n && this.pool.length < this.cap; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.9);
      this.pool.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rise,
        life: life * (0.5 + Math.random() * 0.8), age: 0,
        color, size: size * (0.6 + Math.random() * 0.9),
      });
    }
  }

  update(dt) {
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const p = this.pool[i];
      p.age += dt;
      if (p.age >= p.life) { this.pool.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy = p.vy * 0.92 - 0.25 * dt;
    }
  }

  draw(ctx, toPx) {
    for (const p of this.pool) {
      const fade = 1 - p.age / p.life;
      const [sx, sy] = toPx(p.x, p.y);
      ctx.globalAlpha = fade * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.6, p.size * fade), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// Floating score / event text that drifts up from a tile and fades.
export class Floaters {
  constructor() { this.items = []; }

  add(x, y, text, color = '#ffd97a') {
    this.items.push({ x, y, text, color, age: 0, life: 1.5 });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      this.items[i].age += dt;
      if (this.items[i].age > this.items[i].life) this.items.splice(i, 1);
    }
  }

  draw(ctx, toPx) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px Georgia, serif';
    for (const f of this.items) {
      const [sx, sy] = toPx(f.x, f.y - f.age * 0.55);
      ctx.globalAlpha = Math.max(0, 1 - f.age / f.life);
      ctx.fillStyle = '#0a0d16';
      ctx.fillText(f.text, sx + 1, sy + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
}
