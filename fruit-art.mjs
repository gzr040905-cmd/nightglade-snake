const TAU = 2 * Math.PI;
const byDocument = new WeakMap();

// The same snapshot must look identical on both screens, including after a reload.
export function fruitKind(food) {
  if (food.kind === 'bonus') return 'starfruit';
  if (food.value >= 3) return 'pear';
  const x = Math.round(food.x * 100), y = Math.round(food.y * 100);
  const hash = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  return (hash >>> 8) & 1 ? 'grape' : 'strawberry';
}

function oval(c, x, y, rx, ry, color, angle = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, angle, 0, TAU); c.fillStyle = color; c.fill();
}

function ink(c, fill, outline, width = 2.6) {
  c.fillStyle = fill; c.fill(); c.strokeStyle = outline; c.lineWidth = width; c.stroke();
}

function leaf(c, x, y, angle, length) {
  c.save(); c.translate(x, y); c.rotate(angle); c.scale(length / 20, length / 20);
  c.beginPath(); c.moveTo(0, 0);
  c.quadraticCurveTo(7, -10, 20, -3); c.quadraticCurveTo(13, 6, 0, 0);
  c.closePath(); ink(c, '#548953', '#395f42', 1.7);
  c.beginPath(); c.moveTo(3, -.5); c.quadraticCurveTo(9, -2.3, 15, -2.7);
  c.lineWidth = 1.5; c.strokeStyle = '#b4d382'; c.stroke(); c.restore();
}

function strawberry(c) {
  const red = c.createLinearGradient(-10, -12, 8, 21);
  red.addColorStop(0, '#ff8b6b'); red.addColorStop(.54, '#ed504e'); red.addColorStop(1, '#ac3647');
  c.beginPath(); c.moveTo(0, -13);
  c.bezierCurveTo(-13, -22, -25, -14, -21, 0);
  c.bezierCurveTo(-18, 12, -6, 25, -1, 25);
  c.bezierCurveTo(5, 24, 18, 11, 21, -1);
  c.bezierCurveTo(24, -14, 13, -21, 0, -13);
  c.closePath(); ink(c, red, '#853c41');
  c.beginPath(); c.moveTo(-2, -15); c.quadraticCurveTo(1, -22, 5, -25);
  c.lineWidth = 3.8; c.strokeStyle = '#41683c'; c.stroke();
  for (const [a, len] of [[-2.7, 14], [2.9, 19], [1.6, 12], [.45, 16]]) {
    leaf(c, 0, -14, a, len);
  }
  for (const [x, y, a] of [[-13,-3,-.6],[9,-4,.5],[-5,3,-.1],[13,3,.5],[-10,9,-.5],[3,11,.2],[-1,18,.1]]) {
    oval(c, x, y, 1.2, 2.1, '#ffe4a3', a);
  }
}

function grapes(c) {
  c.beginPath(); c.moveTo(0, -8); c.quadraticCurveTo(-6, -22, 6, -25);
  c.strokeStyle = '#655335'; c.lineWidth = 4; c.stroke();
  leaf(c, 1, -18, -.2, 17);
  for (const [x,y,r,col] of [[-10,-7,9,'#a36bb6'],[6,-9,9,'#a56fbf'],[13,2,8,'#9163b0'],
    [-10,6,8,'#9562ac'],[1,18,7,'#9761b4'],[5,10,8,'#a571c0'],[0,0,9,'#b081cf']]) {
    oval(c, x, y, r+1.3, r+1.3, '#5b426d');
    oval(c, x, y-.6, r-.6, r-.9, col);
    oval(c, x-r*.32, y-r*.37, r*.28, r*.17, '#efd3ec', -.42);
  }
}

function pear(c) {
  c.beginPath(); c.moveTo(-1,-14); c.quadraticCurveTo(-2,-24,6,-27);
  c.lineWidth=4; c.strokeStyle='#79512e'; c.stroke();
  leaf(c, 1,-20,-.40,17);
  const gold=c.createLinearGradient(-12,-11,10,20);
  gold.addColorStop(0,'#fff0a5'); gold.addColorStop(.58,'#f5c461'); gold.addColorStop(1,'#de943d');
  c.beginPath(); c.moveTo(-1,-17); c.bezierCurveTo(-8,-18,-7,-9,-13,-2);
  c.bezierCurveTo(-26,13,-18,24,-3,25); c.bezierCurveTo(11,26,23,19,20,8);
  c.bezierCurveTo(19,1,12,-3,9,-8); c.bezierCurveTo(6,-14,7,-19,-1,-17);
  c.closePath(); ink(c,gold,'#926331');
  oval(c,-10,7,3.2,6.1,'#fff0b8',.47);
  for(const [x,y] of [[8,13],[12,10],[11,17],[5,18]])oval(c,x,y,.9,.9,'#bd813a');
}

function starOutline(c,r) {
  c.beginPath();
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5-1.72, radius=i%2?r*.43:r;
    const x=Math.cos(a)*radius,y=Math.sin(a)*radius;
    if(i)c.lineTo(x,y);else c.moveTo(x,y);
  }
  c.closePath();
}

function starfruit(c) {
  const glow=c.createRadialGradient(0,0,12,0,0,37);
  glow.addColorStop(0,'#fff4a9ab'); glow.addColorStop(.7,'#fff9cb82'); glow.addColorStop(1,'#fff6af00');
  oval(c,0,0,37,37,glow);
  c.save(); c.translate(1.4,4);
  starOutline(c,27); ink(c,'#d8ad50','#88783d',3.1); c.restore();
  starOutline(c,27); ink(c,'#f3d572','#8d883e',2.7);
  starOutline(c,23); c.fillStyle='#ffdc86'; c.fill();
  for(let i=0;i<5;i++){
    const a=i*TAU/5-1.72;
    c.save(); c.rotate(a); c.beginPath(); c.moveTo(1,-1); c.lineTo(22.5,0);
    c.lineTo(8,3.2); c.closePath(); c.fillStyle=i%2?'#fff1ba':'#ffe7a1'; c.fill(); c.restore();
  }
  oval(c,-.2,.7,5.6,5.1,'#fff2c5',-.34);
  oval(c,-2.1,-.7,1.4,2.8,'#8a562e',-.7);
  oval(c,2.6,2,1.35,2.3,'#9e6732',.68);
}

function fallenScales(c) {
  for(const side of [-1,1]){
    c.save(); c.scale(side,1);
    // The pointed scales break the fruit silhouette even at phone size.
    c.beginPath(); c.moveTo(35,-4); c.quadraticCurveTo(31,16,25,21);
    c.lineTo(29,17); c.quadraticCurveTo(26,25,12,30);
    c.lineTo(4,25); c.lineTo(10,21); c.lineTo(8,18);
    c.quadraticCurveTo(20,17,35,-4); c.closePath();
    ink(c,side<0?'#72b5b8':'#aed0df','#385e70',3.2);
    c.beginPath(); c.moveTo(28,8); c.quadraticCurveTo(22,20,12,24);
    c.lineWidth=1.8; c.strokeStyle='#e1fff4'; c.stroke(); c.restore();
  }
}

const painters={strawberry, grape:grapes, pear, starfruit};

/** An 80 × 80 transparent cached sprite. Draw it onto the destination canvas. */
export function getFruitSprite(doc, kind, dropped = false) {
  let cache=byDocument.get(doc);
  if(!cache){cache=new Map();byDocument.set(doc,cache);}
  const key=dropped?kind+'-drop':kind;
  if(cache.has(key))return cache.get(key);
  const sprite=doc.createElement('canvas');
  sprite.width=sprite.height=80;
  const c=sprite.getContext('2d');
  c.translate(40,40); c.lineJoin=c.lineCap='round';
  oval(c,2,19,20,6,'#42513b48',.09);
  (painters[kind]??strawberry)(c);
  if(dropped)fallenScales(c);
  cache.set(key,sprite);
  return sprite;
}
