const CYCLE_MS = 45_000;
const ACTIVE_MS = 15_000;
const SECTORS = [[0.385, 0.57], [0.20, 0.27], [0.28, 0.77]];
const squared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const quantize = n => Math.round(n * 20) / 20;

function clearance(game, point) {
  let score = Infinity;
  for (const s of game.snakes) {
    if (!s.alive) continue;
    // Never put a fruit straight into a moving snake's mouth.
    if (squared(s.body[0], point) < 3 ** 2) return -Infinity;
    for (const p of s.body) score = Math.min(score, squared(p, point) / 1.5 ** 2);
  }
  for (const f of game.food) {
    const gap = f.kind === 'bonus' ? 6 : 1.1;
    score = Math.min(score, squared(f, point) / (gap * gap));
  }
  return score;
}

function spawnWave(game, wave, width, height) {
  const duelOpening = wave === 0 && game.cols === width && game.rows === height && game.snakes.some(s => s.id === 'p2');
  for (const [i, [u, v]] of SECTORS.entries()) {
    // Mirror each pair for equal opening distances. Shift their sectors in later rounds.
    const phase = wave * 2.4 + i;
    // The first duel pair straddles midfield. A lone player and later waves
    // keep their usual foraging sectors, as do matches saved before expansion.
    const middle = duelOpening && i === 0;
    const cx = middle ? width/2 - 3.1 : width * u + (wave ? 4 * Math.sin(phase) : 0);
    const cy = middle ? height/2 - 1.5 : height * v + (wave ? 3 * Math.cos(phase) : 0);
    let best = -Infinity, pair;
    for (let j = 0; j < 100; j++) {
      const r = 1.5 * Math.sqrt(j), angle = phase + j * 2.4;
      const x = quantize(cx + r * Math.cos(angle)), y = quantize(cy + r * Math.sin(angle));
      if (x < 3 || y < 3 || x > width / 2 - 3 || y > height - 3) continue;
      const a = { x, y, kind: 'bonus', value: 5 };
      const b = { ...a, x: quantize(width - x), y: quantize(height - y) };
      const score = Math.min(clearance(game, a), clearance(game, b));
      if (score > best) { best = score; pair = [a, b]; }
      if (score >= 1) break;
    }
    if (pair) game.food.push(...pair);
  }
}

function phaseAt(game, now) {
  const elapsed = Math.max(0, now - game.startedAt);
  const wave = Math.floor(elapsed / CYCLE_MS);
  const active = elapsed - wave * CYCLE_MS < ACTIVE_MS;
  return 2 * wave + (active ? 0 : 1);
}

export function syncRewards(game, now, width, height) {
  const phase = phaseAt(game, now);
  // A depleted wave stays depleted until the next opening.
  if (phase <= (game.rewardPhase ?? -1)) return;
  game.rewardPhase = phase;
  game.food = game.food.filter(f => f.kind !== 'bonus');
  if (phase % 2 === 0) spawnWave(game, phase / 2, width, height);
}

export function resumeRewards(game, windowStart, now, width, height) {
  // Already-expired fruit cannot pay out on resume. If a new wave is imminent
  // during the retained movement window, let that substep create its fruit.
  syncRewards(game, phaseAt(game, now) % 2 ? now : windowStart, width, height);
}

export function rewardView(game, now, width, height) {
  // A join/reconnect may request a snapshot between ticks. A preview of the
  // upcoming phase must not alter the simulation that still precedes it.
  const view = phaseAt(game, now) > game.rewardPhase ? { ...game } : game;
  syncRewards(view, now, width, height);
  const active = view.rewardPhase % 2 === 0;
  const waveStart = game.startedAt + Math.floor(view.rewardPhase / 2) * CYCLE_MS;
  const deadline = waveStart + (active ? ACTIVE_MS : CYCLE_MS);
  const remainingMs = Math.max(0, Math.min(active ? ACTIVE_MS : CYCLE_MS - ACTIVE_MS, Math.ceil(deadline - now)));
  const status = { active, remainingMs };
  if (game.cols === width && game.rows === height) {
    status.nextWaveInMs = Math.max(0, Math.min(CYCLE_MS, Math.ceil(waveStart + CYCLE_MS - now)));
  }
  return { food: view.food, status };
}
