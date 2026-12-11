import { planBotMove } from './bot-brain.mjs';
import { resumeRewards, rewardView, syncRewards } from './rewards.mjs';
import { AMBIENT_FOOD_COUNT, BOT_IDS, WORLD_COLS, WORLD_ROWS } from './world.mjs';

const TAU = Math.PI * 2;
const DIRS = { right: 0, down: Math.PI / 2, left: -Math.PI, up: -Math.PI / 2 };
const SPEED = 5.8, BOOST_SPEED = 10.2, TURN_RATE = 3.8;
const SEGMENT = 0.88, KNOT = SEGMENT / 2, INITIAL_LENGTH = 7;
const RESPAWN_MS = 1500, RESPAWN_SHIELD_MS = 1200;
const DROP_LIMIT = 80, DROP_LIFETIME_MS = 25_000;
const PLAYER_X = 51, PLAYER_Y = WORLD_ROWS / 2;
const STARTS = [['p1', PLAYER_X, PLAYER_Y, 0], ['p2', WORLD_COLS-PLAYER_X, PLAYER_Y, Math.PI]];
const botPairs = [[64.5,36,-0.4], [43.5,61.5,-0.7], [19,22,0.55], [17,72,-0.42], [65,16,0.95]];
for (const [i, [x,y,angle]] of botPairs.entries()) {
  STARTS.push([BOT_IDS[2*i], x,y,angle], [BOT_IDS[2*i+1], WORLD_COLS-x,WORLD_ROWS-y,angle+Math.PI]);
}
const legacyGlades = [
  [38, 28], [58, 36], [29, 35], [67, 29], [48, 32], [45, 19],
  [51, 45], [16, 18], [80, 46], [18, 49], [78, 15], [47, 53], [49, 11]
];
const glades = [
  [55,40], [44,53], [68,47], [67,28], [25,27], [27,72], [69,80], [16,47],
  [37,17], [46,79], [58,66], [59,12], [10,12], [11,84], [37,37]
].flatMap(([x,y]) => [[x,y], [WORLD_COLS-x,WORLD_ROWS-y]]);

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const squared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const level = score => score >= 16 ? 3 : score >= 6 ? 2 : 1;
const radius = snake => 0.50 + level(snake.score) * 0.06;
const inside = (p, margin, world) =>
  p.x >= margin && p.y >= margin && p.x <= world.width - margin && p.y <= world.height - margin;
const nearestCardinal = a => ['right', 'down', 'left', 'up'][(Math.round(a / (Math.PI / 2)) + 4) % 4];
const precision = v => Math.round(v * 20) / 20;
const point = (x, y, angle, d) => ({ x: x + Math.cos(angle) * d, y: y + Math.sin(angle) * d });

const movement = { speed:SPEED, boostSpeed:BOOST_SPEED, turnRate:TURN_RATE, segment:SEGMENT, radius, dropLifetime:DROP_LIFETIME_MS };
const large = { ...movement, width:WORLD_COLS, height:WORLD_ROWS, foodCount:AMBIENT_FOOD_COUNT, glades };
const legacy = { ...movement, width:96, height:64, foodCount:96, glades:legacyGlades };
// Pre-expansion saves have no dimensions. Their coordinates, roster and food
// density remain valid for the life of that match, including after a restart.
const worldFor = game => game.cols === WORLD_COLS && game.rows === WORLD_ROWS ? large : legacy;

function spawnAt(snake, x, y, angle, shieldUntil = 0) {
  if (snake.id[0] === 'b') snake.foodGoal = null;
  const knots = Array.from({ length: 2 * INITIAL_LENGTH - 1 }, (_, i) => point(x, y, angle, -i * KNOT));
  Object.assign(snake, {
    alive: true, angle: wrap(angle), target: wrap(angle), knots, remainder: 0,
    body: knots.filter((_, i) => i % 2 === 0), length: INITIAL_LENGTH,
    boostHeld: false, boostLocked: false, boosting: false, energy: 100,
    thinkAt: 0, respawnAt: 0, shieldUntil
  });
}

function fruitPatch(count, world) {
  const center = world.glades[Math.floor(Math.random() * world.glades.length)];
  const direction = Math.random() * TAU, offset = Math.sqrt(Math.random()) * 5;
  let { x, y } = point(center[0], center[1], direction, offset);
  if (Math.random() < 0.32) {
    x = 3 + Math.random() * (world.width - 6);
    y = 3 + Math.random() * (world.height - 6);
  }
  let angle = Math.random() * TAU;
  const bend = (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.2);
  const spacing = 1.65 + Math.random() * 0.45;
  const fruit = [];
  for (let i = 0; i < count; i++) {
    // Singles are berries; a bend of berries leads to one pear at its exit.
    fruit.push({ x: precision(x), y: precision(y), value: count > 1 && i === count - 1 ? 3 : 1 });
    x += spacing * Math.cos(angle);
    y += spacing * Math.sin(angle);
    angle += bend;
  }
  return fruit;
}

function addFood(game, world) {
  let missing = world.foodCount - game.food.reduce((n, f) => n + (f.kind ? 0 : 1), 0);
  if (missing <= 0) return;
  // A route can ripen one pickup at a time as players eat elsewhere.
  let pending = game.growingPatch ?? [];
  const maxAttempts = missing + 24;
  for (let attempt = 0; missing > 0 && attempt < maxAttempts; attempt++) {
    if (!pending.length) pending = fruitPatch(Math.random() < 0.5 ? 4 + Math.floor(Math.random() * 3) : 1, world);
    const blocked = pending.some(p => !inside(p, 2, world) || game.food.some(f => squared(f, p) < 1.05 ** 2) ||
      game.snakes.some(s => s.body.some(b => squared(b, p) < 1.3 ** 2)));
    if (blocked) {
      pending = [];
      continue;
    }
    const ripe = pending.splice(0, missing);
    game.food.push(...ripe);
    missing -= ripe.length;
  }
  game.growingPatch = pending;
}

export function createGame(now = Date.now(), { players = 2, mode = 'classic' } = {}) {
  const game = { cols:WORLD_COLS, rows:WORLD_ROWS, startedAt: now, lastStepAt: now, mode: mode === 'reward' ? 'reward' : 'classic', snakes: [], food: [] };
  for (const [id, x, y, angle] of STARTS) {
    if (players === 1 && id === 'p2') continue;
    const snake = { id, score: 0, kills: 0, bestLength: INITIAL_LENGTH, deathId: 0, lastDeath: null };
    spawnAt(snake, x, y, angle);
    if (id[0] === 'b') snake.thinkAt = now + BOT_IDS.indexOf(id) * (175 / BOT_IDS.length);
    game.snakes.push(snake);
  }
  // Symmetric opening routes let either human learn steering and reach stage two.
  for (const [dx, dy, value] of [[1.55, 0, 1], [3.0, 0.15, 1], [4.42, 0.62, 1], [5.72, 1.4, 3]]) {
    game.food.push({ x: PLAYER_X + dx, y: PLAYER_Y + dy, value }, { x: WORLD_COLS-PLAYER_X-dx, y: PLAYER_Y-dy, value });
  }
  if (game.mode === 'reward') syncRewards(game, now, WORLD_COLS, WORLD_ROWS);
  addFood(game, large);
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
  snake.bestLength = Math.max(snake.bestLength ?? INITIAL_LENGTH, i);
}

function think(game, snake, now, world) {
  const move = planBotMove(game, snake, world, now);
  snake.target = wrap(move.angle);
  snake.foodGoal = move.food;
  requestBoost(snake, move.boost);
  snake.thinkAt = now + 175;
}

function tryRespawn(game, snake, now, world) {
  const others = game.snakes.filter(s => s.alive);
  const exit = SPEED * RESPAWN_SHIELD_MS / 1000;
  const blocked = p => others.some(s => s.body.some(b => squared(b, p) < 2.5 ** 2));
  let escape;
  for (let attempt = 0; attempt < 60; attempt++) {
    const x = 8 + Math.random() * (world.width - 16), y = 8 + Math.random() * (world.height - 16);
    let a = Math.random() * TAU;
    if (!inside(point(x, y, a, BOOST_SPEED * RESPAWN_SHIELD_MS / 1000 + 2), 1, world)) {
      a = Math.atan2(world.height / 2 - y, world.width / 2 - x);
    }
    let clear = true;
    for (let d = -(INITIAL_LENGTH - 1) * SEGMENT; d <= exit + 2; d += KNOT) {
      const p = point(x, y, a, d);
      if (blocked(p) || (d <= 4 && game.food.some(f => squared(f, p) < 0.72 ** 2))) {
        clear = false;
        break;
      }
    }
    if (clear) { spawnAt(snake, x, y, a, now + RESPAWN_SHIELD_MS); return; }
    // A crowded spawn can overlap a trail while shielded if there is room to
    // emerge at normal speed. Prefer a completely clear route when available.
    if (!escape && !game.food.some(f => squared(f, { x, y }) < 1.1 ** 2) &&
        [-1.5, 0, 1.5].every(offset => !blocked(point(x, y, a, exit + offset)))) escape = [x, y, a];
  }
  if (escape) spawnAt(snake, ...escape, now + RESPAWN_SHIELD_MS);
  else snake.respawnAt = now + 200;
}

function bodyDistanceSquared(head, body, reach) {
  let closest = Infinity;
  for (let i = 1; i < body.length; i++) {
    const a = body[i - 1], b = body[i];
    if (head.x < Math.min(a.x, b.x) - reach || head.x > Math.max(a.x, b.x) + reach ||
        head.y < Math.min(a.y, b.y) - reach || head.y > Math.max(a.y, b.y) + reach) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 ? clamp(((head.x - a.x) * dx + (head.y - a.y) * dy) / length2, 0, 1) : 0;
    const d = (head.x - a.x - t * dx) ** 2 + (head.y - a.y - t * dy) ** 2;
    if (d < reach * reach && d < closest) closest = d;
  }
  return closest;
}

function impactFor(snake, live, now, world) {
  const head = snake.body[0], r = radius(snake);
  if (!inside(head, r, world)) return { cause: 'wall', opponent: null };
  if (snake.shieldUntil > now) return null;
  let headHit, bodyHit, nearestHead = Infinity, nearestBody = Infinity;
  for (const other of live) {
    if (other === snake || other.shieldUntil > now) continue;
    const reach = r + radius(other), d = squared(head, other.body[0]);
    if (d < reach * reach) {
      if (d < nearestHead || (d === nearestHead && other.id < headHit.id)) {
        headHit = other; nearestHead = d;
      }
    } else if (!headHit && d <= (reach + (other.body.length-1)*SEGMENT + 0.05) ** 2) {
      const distance = bodyDistanceSquared(head, other.body, reach);
      if (distance < nearestBody || (bodyHit && distance === nearestBody && other.id < bodyHit.id)) {
        bodyHit = other; nearestBody = distance;
      }
    }
  }
  if (headHit) return { cause: 'head-on', opponent: headHit };
  return bodyHit ? { cause: 'body', opponent: bodyHit } : null;
}

function dropBodies(game, crashed, now, world) {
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
    const dropGroup = `${s.id}:${(s.deathId ?? 0) + 1}`;
    const tail = s.body.length - 1;
    for (let i = 0; i < count; i++) {
      const index = count === 1 ? tail : (0.5 + i) * tail / (count - 0.5);
      const base = Math.max(0, Math.min(tail-1, Math.floor(index)));
      const a = s.body[base], b = s.body[Math.min(tail,base+1)];
      const mix = index - base;
      const angle = a.x === b.x && a.y === b.y ? wrap(s.angle+Math.PI) : Math.atan2(b.y-a.y,b.x-a.x);
      game.food.push({
        x: precision(clamp(a.x + (b.x - a.x) * mix, 0.7, world.width - 0.7)),
        y: precision(clamp(a.y + (b.y - a.y) * mix, 0.7, world.height - 0.7)),
        value: Math.floor((i + 1) * value / count) - Math.floor(i * value / count),
        kind: 'drop', droppedAt: now, dropGroup, dropIndex:i, dropCount:count,
        tailAngle: Math.round(angle*1000)/1000
      });
    }
  }
}

function simulate(game, now, dt, world) {
  const live = game.snakes.filter(s => s.alive);
  for (const snake of live) {
    if (snake.id[0] === 'b' && now >= snake.thinkAt) think(game, snake, now, world);
  }
  for (const snake of live) advanceBody(snake, dt);
  if (game.mode === 'reward') syncRewards(game, now, world.width, world.height);

  // Resolve all victims before clearing bodies so simultaneous head-ons are fair.
  const crashed = [];
  for (const snake of live) {
    const impact = impactFor(snake, live, now, world);
    if (impact) crashed.push({ snake, ...impact });
  }
  if (crashed.length) dropBodies(game, crashed.map(hit => hit.snake), now, world);
  for (const { snake: s, cause, opponent } of crashed) {
    const { x, y } = s.body[0];
    if (opponent) opponent.kills = (opponent.kills ?? 0) + 1;
    s.deathId = (s.deathId ?? 0) + 1;
    s.lastDeath = { cause, opponentId: opponent?.id ?? null, x: precision(x), y: precision(y),
      atMs: Math.max(0, Math.round(now - game.startedAt)) };
    s.alive = false;
    s.score = Math.max(0, s.score - 2);
    s.body = []; s.knots = []; s.bodyBuffer = null;
    s.boostHeld = false; s.boosting = false; s.boostLocked = false;
    s.respawnAt = now + RESPAWN_MS;
    s.shieldUntil = 0;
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
    if (!snake.alive && now >= snake.respawnAt) tryRespawn(game, snake, now, world);
  }
  addFood(game, world);
}

export function stepGame(game, now = Date.now()) {
  if (!Number.isFinite(now) || now <= game.lastStepAt) return;
  // Ignore accumulated suspension time for movement, while wall-clock deadlines
  // and the session clock still advance. Each substep moves under one trail knot.
  const ms = Math.min(250, now - game.lastStepAt);
  const world = worldFor(game);
  if (game.mode === 'reward' && now - game.lastStepAt > ms) resumeRewards(game, now - ms, now, world.width, world.height);
  game.lastStepAt = now;
  const n = Math.ceil(ms / (1000 / 30));
  for (let i = 1; i <= n; i++) simulate(game, now - ms + ms * i / n, ms / n / 1000, world);
}

export function snapshotGame(game, now = Date.now()) {
  const world = worldFor(game);
  const rewards = game.mode === 'reward' ? rewardView(game, now, world.width, world.height) : null;
  return {
    mode: game.mode, ...(rewards ? { reward: rewards.status } : {}),
    cols: world.width, rows: world.height, elapsedMs: Math.max(0, Math.floor(now - game.startedAt)),
    snakes: game.snakes.map(s => ({
      id: s.id, length: s.body.length, body: s.body.map(p => ({ x: precision(p.x), y: precision(p.y) })),
      angle: Math.trunc(s.angle * 1000) / 1000, dir: nearestCardinal(s.angle), score: s.score,
      alive: s.alive, energy: Math.round(s.energy * 10) / 10, boosting: s.boosting, stage: level(s.score),
      kills: s.kills ?? 0, bestLength: Math.max(s.bestLength ?? INITIAL_LENGTH, s.body.length),
      deathId: s.deathId ?? 0, lastDeath: s.lastDeath ? { ...s.lastDeath } : null,
      respawnInMs: s.alive ? 0 : Math.max(0, Math.ceil((s.respawnAt ?? 0) - now)),
      shieldMs: s.alive ? Math.max(0, Math.ceil((s.shieldUntil ?? 0) - now)) : 0
    })),
    food: (rewards?.food ?? game.food).map(f => {
      const {x,y,value,kind} = f;
      if (!kind) return {x,y,value};
      if (kind !== 'drop' || !f.dropGroup) return {x,y,value,kind};
      const {dropGroup,dropIndex,dropCount,tailAngle} = f;
      return {x,y,value,kind,dropGroup,dropIndex,dropCount,tailAngle};
    })
  };
}
