// All distances are world units, time is in seconds, and angles are measured from east.
const STEP = 0.14;
const STEPS = 8;
const OFFSETS = [0, -0.48, 0.48, -0.98, 0.98, -1.55, 1.55, -2.22, 2.22, -2.8, 2.8];
const delta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const balanced = { sight:20, cluster:0.27, clusterCap:2.3, traffic:2.1 };
const rover = { ...balanced, sight:25 };
const grazer = { sight:17, cluster:0.54, clusterCap:4.0, traffic:3.8 };
// The two rovers b5/b6 also salvage marked trails. Only b4 cuts lanes.
const foragers = {
  b1:balanced, b2:rover, b3:grazer, b4:{ ...balanced, sight:22 },
  b5:rover, b6:rover, b7:grazer, b8:grazer, b9:balanced, b10:balanced
};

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

function markedTrail(food) {
  return food.kind === 'drop' && typeof food.dropGroup === 'string' &&
    Number.isInteger(food.dropIndex) && food.dropIndex >= 0 && food.dropIndex < food.dropCount &&
    Number.isInteger(food.dropCount) && food.dropCount > 1;
}

function chooseFood(game, snake, others, rules, now, frames, profile, skipTrails) {
  const head = snake.body[0];
  const options = [];
  for (const food of game.food) {
    if (skipTrails && markedTrail(food)) continue;
    const dx = food.x - head.x, dy = food.y - head.y;
    if (Math.abs(dx) > profile.sight || Math.abs(dy) > profile.sight) continue;
    const range = Math.hypot(dx, dy);
    if (range > profile.sight) continue;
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
    let cost = candidate.cost - Math.min(profile.clusterCap, profile.cluster * nearbyValue);
    for (const rival of others) {
      const h = rival.body[0], d = distance(h, food);
      if (d < 13) {
        const turn = Math.abs(delta(Math.atan2(food.y - h.y, food.x - h.x), rival.angle));
        if (d + 1.5 * turn + 1 < travel) cost += profile.traffic;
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

function forecastHazards(snake, others, rules, sight) {
  const frames = Array.from({length:STEPS}, () => []);
  const head = snake.body[0];
  const horizon = STEP * STEPS;
  const localReach = rules.boostSpeed * horizon + 4;
  for (const rival of others) {
    const h = rival.body[0], headDistance = distance(h, head);
    if (headDistance > sight + (rival.body.length - 1) * rules.segment + 0.5) continue;
    const contact = rules.radius(snake) + rules.radius(rival);
    const speed = rival.boosting ? rules.boostSpeed : rules.speed;
    for (let i = 0; i < rival.body.length; i++) {
      const p = rival.body[i];
      const dx = p.x-head.x, dy = p.y-head.y;
      if (Math.abs(dx) > localReach || Math.abs(dy) > localReach || dx*dx+dy*dy > sight*sight) continue;
      const vacates = (rival.body.length - i) * rules.segment / rules.speed + STEP;
      const obstacle = {x:p.x, y:p.y, radius:contact + 0.15};
      for (let k = 0; k < STEPS && k * STEP < vacates; k++) frames[k].push(obstacle);
    }
    if (headDistance > Math.min(sight,localReach + speed*horizon)) continue;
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

// The first forecast frame includes nearby body segments even when their owner's
// head is far away. Reject a blocked approach before steering toward the food.
function safeTrailApproach(snake, food, frames, rules) {
  const h=snake.body[0], dx=food.x-h.x, dy=food.y-h.y, length2=dx*dx+dy*dy;
  const margin=rules.radius(snake)+.45;
  if (Math.min(food.x,food.y,rules.width-food.x,rules.height-food.y)<margin) return false;
  for (const obstacle of frames[0]) {
    const projection=((obstacle.x-h.x)*dx+(obstacle.y-h.y)*dy)/(length2||1);
    const u=Math.max(0,Math.min(1,projection));
    const x=h.x+u*dx-obstacle.x, y=h.y+u*dy-obstacle.y;
    if (x*x+y*y<(obstacle.radius+.35)**2) return false;
  }
  return evaluateArc(snake,food,Math.atan2(dy,dx),rules.speed,frames,rules).minGap>.65;
}

function scavenge(game, snake, rivals, frames, rules, now, sight) {
  const head=snake.body[0], quiet=snake.id==='b6';
  if (snake.shieldUntil>now || snake.salvage?.deathId!==snake.deathId) snake.salvage=null;
  if (snake.shieldUntil>now || snake.salvage?.blockedUntil>now) return null;

  const groups=new Map(), reach=Math.min(sight,rules.boostSpeed*STEP*STEPS+3.5);
  for (const food of game.food) {
    if (!markedTrail(food) || (quiet && food.dropIndex<Math.floor(food.dropCount/2))) continue;
    let group=groups.get(food.dropGroup);
    if (!group) { group=[]; groups.set(food.dropGroup,group); }
    group.push(food);
  }
  // Preserve the real ends of the remaining line. Cropping by sight first
  // would turn a middle fragment at the edge of vision into a false endpoint.
  for (const group of groups.values()) group.sort((a,b)=>a.dropIndex-b.dropIndex);

  function available(food) {
    const range=distance(head,food);
    if (range>reach) return false;
    const turn=Math.abs(delta(Math.atan2(food.y-head.y,food.x-head.x),snake.angle));
    const arrivalMs=1000*(Math.max(0,range-1.1)/rules.speed+turn/rules.turnRate);
    return now+arrivalMs<food.droppedAt+rules.dropLifetime &&
      (!quiet || rivals.every(r=>distance(r.body[0],food)>4.8)) &&
      safeTrailApproach(snake,food,frames,rules);
  }
  const active=snake.salvage;
  if (active?.direction) {
    const group=groups.get(active.group);
    const next=active.direction>0 ? group?.find(f=>f.dropIndex>=active.index) :
      group?.findLast(f=>f.dropIndex<=active.index);
    if (next) {
      if (available(next)) { active.index=next.dropIndex; return next; }
      snake.salvage={deathId:snake.deathId,blockedUntil:now+1200};
      return null;
    }
    snake.salvage=null;
  }

  const entries=[];
  for (const group of groups.values()) {
    const last=group.at(-1);
    for (const food of group) {
      if (!quiet && food!==group[0] && food!==last) continue;
      let cost=distance(head,food);
      if (cost>reach) continue;
      if (quiet) for (const rival of rivals) cost+=Math.max(0,8-distance(rival.body[0],food));
      entries.push({food,cost,direction:food===last?-1:1});
    }
  }
  entries.sort((a,b)=>a.cost-b.cost);
  for (const {food,direction} of entries) {
    if (!available(food)) continue;
    snake.salvage={group:food.dropGroup,index:food.dropIndex,direction,deathId:snake.deathId};
    return food;
  }
  return null;
}

// Cross a competitor's line from the front flank while it heads toward the
// same food. The committed point is fixed in the world, never a homing target.
function crossingPoint(snake, rival, food, rules) {
  const h = snake.body[0], r = rival.body[0];
  const vx = Math.cos(rival.angle), vy = Math.sin(rival.angle);
  const dx = h.x-r.x, dy = h.y-r.y;
  const ahead = dx*vx + dy*vy, side = dy*vx - dx*vy;
  if (ahead < 3 || ahead > 11 || Math.abs(side) < 2.5 || Math.abs(side) > 6.5 ||
      Math.cos(snake.angle-rival.angle) < 0.15) return null;
  const foodX = food.x-r.x, foodY = food.y-r.y;
  const foodAhead = foodX*vx + foodY*vy;
  if (Math.abs(foodY*vx-foodX*vy) > 3.3 || foodAhead < ahead || foodAhead > ahead+10) return null;
  const advance = 2.15, farSide = -Math.sign(side)*2.2;
  const x = r.x+vx*(ahead+advance)-vy*farSide, y = r.y+vy*(ahead+advance)+vx*farSide;
  const turn = Math.abs(delta(Math.atan2(y-h.y,x-h.x),snake.angle));
  const crossingTime = Math.hypot(advance,side)/rules.speed + turn/(2*rules.turnRate);
  const lead = (ahead+advance)/(rival.boosting ? rules.boostSpeed : rules.speed)-crossingTime;
  const tailTime = (snake.body.length-1)*rules.segment/rules.speed;
  if (turn > 1.1 || lead < 0.42 || lead > Math.min(1.3,tailTime+0.24)) return null;
  return {x,y,id:rival.id,heading:rival.angle,foodX:food.x,foodY:food.y};
}

function cutAcross(snake, food, rivals, frames, rules, now) {
  let cut = snake.laneCut;
  const head = snake.body[0];
  if (!food || snake.shieldUntil > now) { snake.laneCut = null; return null; }
  if (!cut && now >= (snake.nextCutAt ?? 0) && distance(head,food) < 14) {
    for (const rival of rivals) {
      if (rival.shieldUntil > now) continue;
      const point = crossingPoint(snake,rival,food,rules);
      if (point && (!cut || distance(head,point)<distance(head,cut))) cut = point;
    }
  }
  if (!cut) return null;
  const rival = rivals.find(r => r.id === cut.id);
  const angle = Math.atan2(cut.y-head.y,cut.x-head.x);
  if (!rival || rival.shieldUntil > now || now >= (cut.until ?? Infinity) ||
      Math.abs(delta(rival.angle,cut.heading)) > 0.48 || distance(head,cut) < 0.8 ||
      Math.hypot(cut.foodX-food.x,cut.foodY-food.y) > 2.8 ||
      evaluateArc(snake,cut,angle,rules.speed,frames,rules).minGap < 0.85) {
    snake.laneCut = null;
    return null;
  }
  if (!snake.laneCut) {
    cut.until = now+1450;
    snake.laneCut = cut;
    snake.nextCutAt = now+5200;
  }
  return angle;
}

export function planBotMove(game, snake, rules, now) {
  const head = snake.body[0];
  const profile = foragers[snake.id] ?? foragers.b1;
  const others = game.snakes.filter(other => other !== snake && other.alive);
  const frames = forecastHazards(snake, others, rules, profile.sight);
  const rivals = others.filter(other => distance(head,other.body[0]) <= profile.sight);
  const scavenger=snake.id==='b5' || snake.id==='b6';
  const trail=scavenger ? scavenge(game,snake,rivals,frames,rules,now,profile.sight) : null;
  const food = trail ?? chooseFood(game, snake, rivals, rules, now, frames, profile, scavenger);
  if (snake.id === 'b4') {
    const angle = cutAcross(snake,food,rivals,frames,rules,now);
    if (angle !== null) return {angle, boost:false, food};
  }
  // Keep searching on the current heading when a patch leaves sight.
  const goal = food ?? {x:head.x+8*Math.cos(snake.angle), y:head.y+8*Math.sin(snake.angle)};
  const bearing = Math.atan2(goal.y - head.y, goal.x - head.x);
  const aims = [bearing, snake.target, ...OFFSETS.map(offset => snake.angle + offset)];
  let best = -Infinity, angle = bearing;
  for (const aim of aims) {
    const {score} = evaluateArc(snake, goal, aim, rules.speed, frames, rules);
    if (score > best) { best = score; angle = aim; }
  }
  let boost = false;
  if (!trail && food && distance(head, goal) > 4.8 && snake.energy > (snake.boostHeld ? 32 : 72) &&
      Math.abs(delta(angle, snake.angle)) < 0.28 && Math.abs(delta(angle, bearing)) < 0.4) {
    boost = evaluateArc(snake, goal, angle, rules.boostSpeed, frames, rules).minGap > 1.0;
  }
  return {angle, boost, food};
}
