// Snapshot coordinates use twentieths of a world unit. Adjacent segments are
// less than one unit apart, so two printable characters carry a whole step.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const units = 20;
const threshold = 128;

export function packTrail(snake) {
  const { body } = snake;
  if (body.length < threshold) return snake;
  const head = body[0];
  let x = Math.round(head.x * units), y = Math.round(head.y * units);
  let trail = '';
  for (let i = 1; i < body.length; i++) {
    const nextX = Math.round(body[i].x * units), nextY = Math.round(body[i].y * units);
    const dx = nextX - x + 32, dy = nextY - y + 32;
    if (dx < 0 || dx > 63 || dy < 0 || dy > 63) return snake;
    trail += alphabet[dx] + alphabet[dy];
    x = nextX;
    y = nextY;
  }
  return { ...snake, body: [head], trail };
}

export function unpackTrail(snake) {
  if (typeof snake.trail !== 'string') return snake;
  const { trail, ...rest } = snake;
  const head = snake.body[0], body = [head];
  let x = Math.round(head.x * units), y = Math.round(head.y * units);
  for (let i = 0; i < trail.length; i += 2) {
    x += alphabet.indexOf(trail[i]) - 32;
    y += alphabet.indexOf(trail[i + 1]) - 32;
    body.push({ x: x / units, y: y / units });
  }
  return { ...rest, body };
}
