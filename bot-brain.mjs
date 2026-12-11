// All distances are world units, time is in seconds, and angles are measured from east.
const STEP = 0.14;
const STEPS = 8;
const OFFSETS = [0, -0.48, 0.48, -0.98, 0.98, -1.55, 1.55, -2.22, 2.22, -2.8, 2.8];
const delta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function canWinFoodRace(snake, food, others, rules, now) {
  const head = snake.body[0], range = distance(head, food);
  const bearing = Math.atan2(food.y - head.y, food.x - head.x);
  const turn = Math.abs(delta(bearing, snake.angle));
  const arrival = (range - 1.1) / rules.boostSpeed + turn / rules.turnRate;
  // Leave time beyond the pickup to clear the crossing, within the forecast horizon.
  if (range <= 4.8 || turn >= 0.25 || arrival > STEP * STEPS - 0.3) return false;
  if (food.kind === 'drop' && now + arrival * 1000 >= food.droppedAt + rules.dropLifetime) return false;
  let runnable = false;
  for (const rival of others) {
    const h = rival.body[0], d = distance(h, food);
    if (d > 15) continue;
    if (rival.shieldUntil > now || d < 2.4) return false;
    if (Math.abs(delta(rival.angle, Math.atan2(food.y - h.y, food.x - h.x))) > 0.55) continue;
    const speed = rival.boosting || rival.energy >= 8 ? rules.boostSpeed : rules.speed;
    const lead = (d - 1.1) / speed - arrival;
    if (lead < 0.4 || Math.cos(rival.angle - bearing) < 0) return false;
    if (lead < 1.2) runnable = true;
  }
  return runnable;
}

function chooseFood(game, snake, others, rules, now, frames) {
  const head = snake.body[0];
  const options = [];
  for (const food of game.food) {
    const dx = food.x - head.x, dy = food.y - head.y;
    const range = Math.hypot(dx, dy);
    const pickupMs = 1000 * Math.max(0, range - 1.1) / rules.boostSpeed;
    if (food.kind === 'drop' && now + pickupMs > food.droppedAt + rules.dropLifetime) continue;
    const turn = Math.abs(delta(Math.atan2(dy, dx), snake.angle));
    const travel = range + turn * rules.speed / rules.turnRate;
    // A dropped fragment is temporary. Its actual value still matters more than its kind.
    const reward = 0.62 * (food.value - 1) + (food.kind === 'drop' ? 0.28 : 0);
    const cost = travel / (1 + reward * 0.32) - reward - (food === snake.foodGoal ? 1.15 : 0);
    options.push({food, cost, travel});
  }
  options.sort((a, b) => a.cost - b.cost);

  let best = Infinity, goal = null, raceCost = Infinity, race = null;
  const canRace = (snake.id === 'b2' || snake.id === 'b4') && !(snake.shieldUntil > now) &&
    snake.energy > (snake.boostHeld ? 32 : 72);
  for (const candidate of options.slice(0, 8)) {
    const {food, travel} = candidate;
    let nearbyValue = 0;
    for (const {food:neighbor} of options) {
      if (neighbor === food) continue;
      const dx = neighbor.x - food.x, dy = neighbor.y - food.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 20) nearbyValue += neighbor.value * (1 - d2 / 20);
    }
    let cost = candidate.cost - Math.min(2.3, 0.27 * nearbyValue);
    for (const rival of others) {
      const h = rival.body[0], d = distance(h, food);
      if (d < 13) {
        const turn = Math.abs(delta(Math.atan2(food.y - h.y, food.x - h.x), rival.angle));
        if (d + 1.5 * turn + 1 < travel) cost += 2.1;
      }
      // A berry can be valuable and still be on the wrong side of a live body.
      const margin = rules.radius(snake) + rules.radius(rival) + 0.35;
      if (rival.body.some(p => Math.abs(p.x - food.x) < margin && distance(p, food) < margin)) cost += 4;
    }
    if (cost < best) { best = cost; goal = food; }
    if (canRace && cost < raceCost && (nearbyValue >= 2.2 || (food.kind === 'drop' && food.value >= 3)) &&
        canWinFoodRace(snake, food, others, rules, now)) {
      race = food; raceCost = cost;
    }
  }
  if (race && race !== goal && raceCost < best + 2.6) {
    const bearing = Math.atan2(race.y - head.y, race.x - head.x);
    const run = evaluateArc(snake, race, bearing, rules.boostSpeed, frames, rules);
    if (run.minGap > 1.2) return race;
  }
  return goal;
}

function forecastHazards(snake, others, rules) {
  const frames = Array.from({length:STEPS}, () => []);
  const head = snake.body[0];
  const horizon = STEP * STEPS;
  const localReach = rules.boostSpeed * horizon + 4;
  for (const rival of others) {
    const contact = rules.radius(snake) + rules.radius(rival);
    const speed = rival.boosting ? rules.boostSpeed : rules.speed;
    for (let i = 0; i < rival.body.length; i++) {
      const p = rival.body[i];
      if (Math.abs(p.x - head.x) > localReach || Math.abs(p.y - head.y) > localReach) continue;
      const vacates = (rival.body.length - i) * rules.segment / rules.speed + STEP;
      const obstacle = {x:p.x, y:p.y, radius:contact + 0.15};
      for (let k = 0; k < STEPS && k * STEP < vacates; k++) frames[k].push(obstacle);
    }
    const h = rival.body[0];
    if (distance(h, head) > localReach + speed * horizon) continue;
    const vx = Math.cos(rival.angle) * speed, vy = Math.sin(rival.angle) * speed;
    const trailSeconds = Math.max(rules.segment, (rival.body.length - 1) * rules.segment) / speed;
    for (let k = 0; k < STEPS; k++) {
      const t = (k + 1) * STEP;
      // Use visible motion only. Future head positions also leave a hazardous trail.
      const point = {x:h.x + vx * t, y:h.y + vy * t, radius:contact + 0.2 + t * 0.30};
      for (let j = k; j < STEPS && (j - k) * STEP <= trailSeconds + STEP; j++) frames[j].push(point);
    }
  }
  return frames;
}

function clearance(x, y, obstacles, rules, radius) {
  let gap = Math.min(3, x - radius, rules.width - x - radius, y - radius, rules.height - y - radius);
  for (const obstacle of obstacles) {
    const dx = x - obstacle.x, dy = y - obstacle.y, limit = gap + obstacle.radius;
    if (Math.abs(dx) >= limit || Math.abs(dy) >= limit) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 < limit * limit) gap = Math.sqrt(d2) - obstacle.radius;
  }
  return gap;
}

function evaluateArc(snake, goal, aim, speed, frames, rules) {
  let {x, y} = snake.body[0], angle = snake.angle;
  const turnLimit = STEP * rules.turnRate;
  const initialDistance = distance(snake.body[0], goal);
  let nearest = initialDistance, minGap = Infinity, risk = 0, firstContact = -1;
  for (let k = 0; k < STEPS; k++) {
    // Midpoint integration follows the curved approach imposed by the same turn limit as the player.
    const turn = Math.max(-turnLimit, Math.min(turnLimit, delta(aim, angle)));
    x += Math.cos(angle + turn / 2) * speed * STEP;
    y += Math.sin(angle + turn / 2) * speed * STEP;
    angle += turn;
    nearest = Math.min(nearest, Math.hypot(goal.x - x, goal.y - y));
    const gap = clearance(x, y, frames[k], rules, rules.radius(snake));
    minGap = Math.min(minGap, gap);
    if (gap < 0 && firstContact < 0) firstContact = k;
    const narrow = Math.max(0, 1.5 - gap);
    risk += narrow * narrow * (1.35 - k * 0.07);
  }
  // When boxed in, delay the earliest predicted impact to keep an escape available next decision.
  if (firstContact >= 0) risk += 85 + 13 * (STEPS - firstContact);
  const bearing = Math.atan2(goal.y - snake.body[0].y, goal.x - snake.body[0].x);
  const score = 1.4 * (initialDistance - nearest) + 1.2 * Math.cos(aim - bearing) +
    0.3 * Math.cos(aim - snake.angle) + 0.26 * Math.cos(aim - snake.target) - risk;
  return {score, minGap};
}

export function planBotMove(game, snake, rules, now) {
  const head = snake.body[0];
  const others = game.snakes.filter(other => other !== snake && other.alive);
  const frames = forecastHazards(snake, others, rules);
  const food = chooseFood(game, snake, others, rules, now, frames);
  const goal = food ?? {x:rules.width / 2, y:rules.height / 2};
  const bearing = Math.atan2(goal.y - head.y, goal.x - head.x);
  const aims = [bearing, snake.target, ...OFFSETS.map(offset => snake.angle + offset)];
  let best = -Infinity, angle = bearing;
  for (const aim of aims) {
    const {score} = evaluateArc(snake, goal, aim, rules.speed, frames, rules);
    if (score > best) { best = score; angle = aim; }
  }
  let boost = false;
  if (food && distance(head, goal) > 4.8 && snake.energy > (snake.boostHeld ? 32 : 72) &&
      Math.abs(delta(angle, snake.angle)) < 0.28 && Math.abs(delta(angle, bearing)) < 0.4) {
    boost = evaluateArc(snake, goal, angle, rules.boostSpeed, frames, rules).minGap > 1.0;
  }
  return {angle, boost, food};
}
