import { planBotMove } from './bot-brain.mjs';
import { resumeRewards, rewardView, syncRewards } from './rewards.mjs';

const WIDTH = 96, HEIGHT = 64;
const TAU = Math.PI * 2;
const DIRS = { right: 0, down: Math.PI / 2, left: -Math.PI, up: -Math.PI / 2 };
const SPEED = 5.8, BOOST_SPEED = 10.2, TURN_RATE = 3.8;
const SEGMENT = 0.88, KNOT = SEGMENT / 2, INITIAL_LENGTH = 7;
const RESPAWN_MS = 1500, FOOD_COUNT = 96;
const DROP_LIMIT = 80, DROP_LIFETIME_MS = 25_000;
const STARTS = [
  ['p1', 34, 32, 0], ['p2', 62, 32, Math.PI],
  ['b1', 43, 24, -0.4], ['b2', 53, 40, Math.PI - 0.4],
  ['b3', 29, 41, -0.7], ['b4', 67, 23, Math.PI - 0.7]
];
const GLADES = [
  [38, 28], [58, 36], [29, 35], [67, 29], [48, 32], [45, 19],
  [51, 45], [16, 18], [80, 46], [18, 49], [78, 15], [47, 53], [49, 11]
];

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const squared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const level = score => score >= 16 ? 3 : score >= 6 ? 2 : 1;
const radius = snake => 0.50 + level(snake.score) * 0.06;
const inside = (p, margin) =>
  p.x >= margin && p.y >= margin && p.x <= WIDTH - margin && p.y <= HEIGHT - margin;
const nearestCardinal = a => ['right', 'down', 'left', 'up'][(Math.round(a / (Math.PI / 2)) + 4) % 4];
const precision = v => Math.round(v * 20) / 20;
const point = (x, y, angle, d) => ({ x: x + Math.cos(angle) * d, y: y + Math.sin(angle) * d });

function spawnAt(snake, x, y, angle) {
  if (snake.id[0] === 'b') snake.foodGoal = null;
  const knots = Array.from({ length: 2 * INITIAL_LENGTH - 1 }, (_, i) => point(x, y, angle, -i * KNOT));
  Object.assign(snake, {
    alive: true, angle: wrap(angle), target: wrap(angle), knots, remainder: 0,
    body: knots.filter((_, i) => i % 2 === 0), length: INITIAL_LENGTH,
    boostHeld: false, boostLocked: false, boosting: false, energy: 100,
    thinkAt: 0, respawnAt: 0
  });
}

function addFood(game) {
  // Most food grows in patches. Occasional outliers lead players to the next patch.
  let ambientCount = game.food.reduce((n, f) => n + (f.kind ? 0 : 1), 0);
  for (let attempt = 0; ambientCount < FOOD_COUNT && attempt < FOOD_COUNT * 8; attempt++) {
    const center = GLADES[Math.floor(Math.random() * GLADES.length)];
    const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * 5.8;
    const scattered = Math.random() < 0.17;
    const x = scattered ? 3 + Math.random() * (WIDTH - 6) : center[0] + Math.cos(a) * d;
    const y = scattered ? 3 + Math.random() * (HEIGHT - 6) : center[1] + Math.sin(a) * d;
    const p = { x: precision(x), y: precision(y), value: Math.random() < 0.16 ? 3 : 1 };
    if (game.food.some(f => squared(f, p) < 0.8 ** 2)) continue;
    if (game.snakes.some(s => s.body.some(b => squared(b, p) < 0.9 ** 2))) continue;
    game.food.push(p);
    ambientCount++;
  }
}

export function createGame(now = Date.now(), { players = 2, mode = 'classic' } = {}) {
  const game = { startedAt: now, lastStepAt: now, mode: mode === 'reward' ? 'reward' : 'classic', snakes: [], food: [] };
  for (const [id, x, y, angle] of STARTS) {
    if (players === 1 && id === 'p2') continue;
    const snake = { id, score: 0 };
    spawnAt(snake, x, y, angle);
    game.snakes.push(snake);
  }
  // Symmetric opening routes let either human learn steering and reach stage two.
  for (const [dx, dy, value] of [[1.7, 0, 1], [3.4, 0.3, 1], [5.2, 0.4, 3], [7.1, 0.25, 1]]) {
    game.food.push({ x: 34 + dx, y: 32 + dy, value }, { x: 62 - dx, y: 32 - dy, value });
  }
  if (game.mode === 'reward') syncRewards(game, now, WIDTH, HEIGHT);
  addFood(game);
  return game;
}

export function setDirection(game, id, direction) {
  const angle = typeof direction === 'string' && Object.hasOwn(DIRS, direction) ? DIRS[direction] : direction;
  if (!Number.isFinite(angle) || (id !== 'p1' && id !== 'p2')) return false;
  const snake = game.snakes.find(s => s.id === id);
  if (!snake?.alive) return false;
  snake.target = wrap(angle);
  return true;
}

function requestBoost(snake, pressed) {
  if (pressed === snake.boostHeld) return;
  snake.boostHeld = pressed;
  snake.boostLocked = pressed && snake.energy < 8;
  if (!pressed) snake.boosting = false;
}

export function setBoost(game, id, pressed) {
  if (typeof pressed !== 'boolean' || (id !== 'p1' && id !== 'p2')) return false;
  const snake = game.snakes.find(s => s.id === id);
  if (!snake?.alive) return false;
  requestBoost(snake, pressed);
  return true;
}

function advanceBody(snake, dt) {
  snake.boosting = snake.boostHeld && !snake.boostLocked && snake.energy > 0;
  const boostSeconds = snake.boosting ? Math.min(dt, snake.energy / 28) : 0;
  if (snake.boostHeld) {
    snake.energy = Math.max(0, snake.energy - boostSeconds * 28);
    if (snake.energy < 0.001) {
      snake.energy = 0;
      snake.boostLocked = true;
      snake.boosting = false;
    }
  } else {
    snake.energy = Math.min(100, snake.energy + dt * 19);
  }
  const turn = TURN_RATE * dt;
  snake.angle = wrap(snake.angle + clamp(wrap(snake.target - snake.angle), -turn, turn));
  const head = snake.body[0];
  const distance = SPEED * dt + (BOOST_SPEED - SPEED) * boostSeconds;
  const next = point(head.x, head.y, snake.angle, distance);

  // Store regularly spaced knots on the actual path. Between knots, interpolate
  // each segment at its own arc distance behind the head, including through coils.
  if (snake.remainder + distance >= KNOT) {
    snake.knots.unshift(point(head.x, head.y, snake.angle, KNOT - snake.remainder));
    snake.remainder -= KNOT;
  }
  snake.remainder += distance;
  if (snake.knots.length > snake.length * 2) snake.knots.length = snake.length * 2;
  // Keep writable segment points separate from the path knots. A mature snake
  // reuses its body storage instead of allocating its full trail every tick.
  const body = snake.bodyBuffer ??= [];
  body[0] = next;
  let i = 1;
  for (; i < snake.length; i++) {
    const index = (i * SEGMENT - snake.remainder) / KNOT;
    const k = Math.floor(index);
    const a = snake.knots[k], b = snake.knots[k + 1] ?? a;
    if (!a) break;
    const mix = index - k;
    const part = body[i] ??= {x:0, y:0};
    part.x = a.x + (b.x - a.x) * mix;
    part.y = a.y + (b.y - a.y) * mix;
  }
  body.length = i;
  snake.body = body;
}

const botRules = {
  width:WIDTH, height:HEIGHT, speed:SPEED, boostSpeed:BOOST_SPEED, turnRate:TURN_RATE,
  segment:SEGMENT, radius, dropLifetime:DROP_LIFETIME_MS
};

function think(game, snake, now) {
  const move = planBotMove(game, snake, botRules, now);
  snake.target = wrap(move.angle);
  snake.foodGoal = move.food;
  requestBoost(snake, move.boost);
  snake.thinkAt = now + 175;
}

function tryRespawn(game, snake, now) {
  const others = game.snakes.filter(s => s.alive);
  for (let attempt = 0; attempt < 60; attempt++) {
    const x = 8 + Math.random() * (WIDTH - 16), y = 8 + Math.random() * (HEIGHT - 16);
    const a = Math.random() * TAU;
    let clear = true;
    for (let d = -(INITIAL_LENGTH - 1) * SEGMENT; d <= 4; d += KNOT) {
      const p = point(x, y, a, d);
      if (others.some(s => s.body.some(b => squared(b, p) < 2.5 ** 2)) ||
          game.food.some(f => squared(f, p) < 0.72 ** 2)) {
        clear = false;
        break;
      }
    }
    if (clear) { spawnAt(snake, x, y, a); return; }
  }
  snake.respawnAt = now + 200;
}

function hitsBody(head, body, reach) {
  const limit = reach * reach;
  if (squared(head, body[0]) < limit) return true;
  for (let i = 1; i < body.length; i++) {
    const a = body[i - 1], b = body[i];
    if (head.x < Math.min(a.x, b.x) - reach || head.x > Math.max(a.x, b.x) + reach ||
        head.y < Math.min(a.y, b.y) - reach || head.y > Math.max(a.y, b.y) + reach) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 ? clamp(((head.x - a.x) * dx + (head.y - a.y) * dy) / length2, 0, 1) : 0;
    if ((head.x - a.x - t * dx) ** 2 + (head.y - a.y - t * dy) ** 2 < limit) return true;
  }
  return false;
}

function dropBodies(game, crashed, now) {
  // Allocate a bounded number of pickups before walking any corpse. Round-robin
  // gives each simultaneous victim points along its own trail, even next to a giant.
  const batches = crashed.map(snake => ({
    snake, count:0, value:1 + Math.floor(Math.max(0, snake.body.length - INITIAL_LENGTH) / 2)
  }));
  const slots = Math.min(DROP_LIMIT, batches.reduce((n, batch) => n + batch.value, 0));
  let remaining = slots;
  while (remaining > 0) {
    for (const batch of batches) {
      if (remaining && batch.count < batch.value) { batch.count++; remaining--; }
    }
  }
  const previous = game.food.reduce((n, f) => n + (f.kind === 'drop' ? 1 : 0), 0);
  let excess = previous + slots - DROP_LIMIT;
  if (excess > 0) {
    game.food = game.food.filter(f => {
      if (f.kind !== 'drop' || excess === 0) return true;
      excess--;
      return false;
    });
  }
  for (const {snake:s, count, value} of batches) {
    for (let i = 0; i < count; i++) {
      const index = (i + 0.5) * (s.body.length - 1) / count;
      const a = s.body[Math.floor(index)], b = s.body[Math.ceil(index)];
      const mix = index % 1;
      game.food.push({
        x: precision(clamp(a.x + (b.x - a.x) * mix, 0.7, WIDTH - 0.7)),
        y: precision(clamp(a.y + (b.y - a.y) * mix, 0.7, HEIGHT - 0.7)),
        value: Math.floor((i + 1) * value / count) - Math.floor(i * value / count),
        kind: 'drop', droppedAt: now
      });
    }
  }
}

function simulate(game, now, dt) {
  const live = game.snakes.filter(s => s.alive);
  for (const snake of live) {
    if (snake.id[0] === 'b' && now >= snake.thinkAt) think(game, snake, now);
  }
  for (const snake of live) advanceBody(snake, dt);
  if (game.mode === 'reward') syncRewards(game, now, WIDTH, HEIGHT);

  // Resolve all victims before clearing bodies so simultaneous head-ons are fair.
  const crashed = live.filter(s => {
    const head = s.body[0];
    const reach = radius(s);
    if (!inside(head, reach)) return true;
    return live.some(other => other !== s && hitsBody(head, other.body, reach + radius(other)));
  });
  if (crashed.length) dropBodies(game, crashed, now);
  for (const s of crashed) {
    s.alive = false;
    s.score = Math.max(0, s.score - 2);
    s.body = []; s.knots = []; s.bodyBuffer = null;
    s.boostHeld = false; s.boosting = false; s.boostLocked = false;
    s.respawnAt = now + RESPAWN_MS;
  }
  const survivors = live.filter(s => s.alive);
  game.food = game.food.filter(f => {
    if (f.kind === 'drop' && now - f.droppedAt >= DROP_LIFETIME_MS) return false;
    let winner, closest = 1.1 ** 2;
    for (const s of survivors) {
      const d = squared(s.body[0], f);
      if (d < closest) { winner = s; closest = d; }
    }
    if (!winner) return true;
    winner.score += f.value;
    winner.length += f.value;
    return false;
  });
  for (const snake of game.snakes) {
    if (!snake.alive && now >= snake.respawnAt) tryRespawn(game, snake, now);
  }
  addFood(game);
}

export function stepGame(game, now = Date.now()) {
  if (!Number.isFinite(now) || now <= game.lastStepAt) return;
  // Ignore accumulated suspension time for movement, while wall-clock deadlines
  // and the session clock still advance. Each substep moves under one trail knot.
  const ms = Math.min(250, now - game.lastStepAt);
  if (game.mode === 'reward' && now - game.lastStepAt > ms) resumeRewards(game, now - ms, now, WIDTH, HEIGHT);
  game.lastStepAt = now;
  const n = Math.ceil(ms / (1000 / 30));
  for (let i = 1; i <= n; i++) simulate(game, now - ms + ms * i / n, ms / n / 1000);
}

export function snapshotGame(game, now = Date.now()) {
  const rewards = game.mode === 'reward' ? rewardView(game, now, WIDTH, HEIGHT) : null;
  return {
    mode: game.mode, ...(rewards ? { reward: rewards.status } : {}),
    cols: WIDTH, rows: HEIGHT, elapsedMs: Math.max(0, Math.floor(now - game.startedAt)),
    snakes: game.snakes.map(s => ({
      id: s.id, length: s.body.length, body: s.body.map(p => ({ x: precision(p.x), y: precision(p.y) })),
      angle: Math.trunc(s.angle * 1000) / 1000, dir: nearestCardinal(s.angle), score: s.score,
      alive: s.alive, energy: Math.round(s.energy * 10) / 10, boosting: s.boosting, stage: level(s.score)
    })),
    food: (rewards?.food ?? game.food).map(({ x, y, value, kind }) => kind ? { x, y, value, kind } : { x, y, value })
  };
}
