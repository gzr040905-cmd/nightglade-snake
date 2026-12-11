import { fruitKind, getFruitSprite } from './fruit-art.mjs';
import { WORLD_COLS, WORLD_ROWS, BOT_IDS } from './world.mjs';

const TAU = Math.PI * 2;
const CAPS = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
const SKINS = {
  p1: { skin:"#53dbc2", light:"#d3ffeb", rim:"#1f595b", shade:"#218e86", mark:"#288d8c", fin:"#48b6a2", petal:"#f8afbf" },
  p2: { skin:"#c89aed", light:"#f8e4ff", rim:"#573c6d", shade:"#9568ae", mark:"#9465ad", fin:"#a876bf", petal:"#ffd0bb" },
  b1: { name:"蜜杏", skin:"#e8b36b", light:"#ffdf9e", rim:"#755640", shade:"#bc8758", mark:"#b38355", fin:"#e9c773", petal:"#ffbd98" },
  b2: { name:"雨青", skin:"#84bfcf", light:"#d2eef2", rim:"#3b637e", shade:"#6592af", mark:"#658da7", fin:"#87b0c7", petal:"#f4c0d9" },
  b3: { name:"珊瑚", skin:"#ed9e95", light:"#ffd9ba", rim:"#815662", shade:"#be777e", mark:"#c87c7d", fin:"#e7a58d", petal:"#ffe0a0" },
  b4: { name:"青苔", skin:"#a6cb9d", light:"#dcf1bd", rim:"#46665b", shade:"#749b80", mark:"#7d9c7d", fin:"#99ba88", petal:"#f3c0cc" },
  b5: { name:"晴蓝", skin:"#659af0", light:"#e0efff", rim:"#354f89", shade:"#4a71b4", mark:"#4b6bb2", fin:"#789cdb", petal:"#fff0b0" },
  b6: { name:"桑葚", skin:"#cf73a1", light:"#ffe2ed", rim:"#663551", shade:"#a04d79", mark:"#974874", fin:"#c56c94", petal:"#ffdeb6" },
  b7: { name:"金盏", skin:"#eed660", light:"#fff5b8", rim:"#766231", shade:"#c4a846", mark:"#aa9145", fin:"#d4b850", petal:"#edc8ab" },
  b8: { name:"山栗", skin:"#af7857", light:"#ffddad", rim:"#593c35", shade:"#8f5b40", mark:"#80503c", fin:"#c18d64", petal:"#f3c2b8" },
  b9: { name:"鸢尾", skin:"#9787ce", light:"#eae5ff", rim:"#504570", shade:"#7865a5", mark:"#705f9a", fin:"#a18fcb", petal:"#fcd9c4" },
  b10: { name:"松针", skin:"#539a65", light:"#d2eaa8", rim:"#35593e", shade:"#3e7a55", mark:"#376b4d", fin:"#72a66e", petal:"#f4d7a4" }
};
export function snakeColor(id) { return SKINS[id]?.skin??"#bec8aa"; }
export function snakeName(id) {
  if(SKINS[id]?.name)return "NPC "+id.slice(1)+" · "+SKINS[id].name;
  if(id?.startsWith("p"))return "玩家 "+id.slice(1);
  return id?.startsWith("b")?"NPC "+id.slice(1):"对手";
}
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));
const mix = (a,b,t) => a+(b-a)*t;
function angleMix(a,b,t) { return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t; }

function ellipse(ctx,color,x,y,rx,ry,angle=0) {
  ctx.fillStyle=color; ctx.beginPath();
  ctx.ellipse(x,y,Math.max(.001,rx),Math.max(.001,ry),angle,0,TAU); ctx.fill();
}
function line(ctx,color,width,x1,y1,x2,y2) {
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
}
function star(ctx,x,y,r,color) {
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y-r);
  ctx.quadraticCurveTo(x+r*.12,y-r*.13,x+r*.76,y);
  ctx.quadraticCurveTo(x+r*.12,y+r*.13,x,y+r);
  ctx.quadraticCurveTo(x-r*.12,y+r*.13,x-r*.76,y);
  ctx.quadraticCurveTo(x-r*.12,y-r*.13,x,y-r);ctx.fill();
}
function leaf(ctx,x,y,heading,length,width,color,vein) {
  ctx.save();ctx.translate(x,y);ctx.rotate(heading);ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,0);
  ctx.bezierCurveTo(length*.22,-width*.93,length*.72,-width*.7,length,0);
  ctx.bezierCurveTo(length*.65,width*.72,length*.23,width,0,0);ctx.fill();
  if(vein)line(ctx,vein,width*.11,0,0,length*.83,-width*.07);
  ctx.restore();
}
function meadowSprig(ctx,x,y,size,rotation,daisies) {
  ctx.save(); ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(size,size);
  leaf(ctx,.04,.03,-2.45,.59,.12,"#7ea865");
  leaf(ctx,0,0,-1.73,.73,.12,"#a7c174");
  leaf(ctx,0,0,-.98,.48,.08,"#779e60");
  if(daisies){
    for(const [px,py,s] of [[-.35,-.39,1],[.22,-.25,.77]]){
      for(let i=0;i<5;i++){
        const a=i*TAU/5;
        ellipse(ctx,"#f3edca",px+s*.1*Math.cos(a),py+s*.1*Math.sin(a),s*.1,s*.055,a);
      }
      ellipse(ctx,"#c5a758",px,py,.067*s,.067*s);
    }
  }
  ctx.restore();
}
function seeded(seed) {
  let n=seed>>>0;
  return ()=>{n=(1664525*n+1013904223)>>>0;return n/4294967296;};
}
function grassPatch(ctx,x,y,rx,ry,k,fill) {
  ctx.beginPath();
  for(let i=0;i<=54;i++){
    const a=i*TAU/54,ruffle=1+.12*Math.sin(a*3+k)+.065*Math.sin(a*5-k);
    const px=x+rx*Math.cos(a)*ruffle,py=y+ry*Math.sin(a)*ruffle;
    if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);
  }
  ctx.closePath();ctx.fillStyle=fill;ctx.fill();
}

// This meadow is also the complete playing surface when the artwork is unavailable.
function terrain(doc,cols,rows) {
  const out=doc.createElement("canvas"), density=14;
  out.width=Math.ceil(cols*density);out.height=Math.ceil(rows*density);
  const c=out.getContext("2d");c.scale(density,density);
  const g=c.createLinearGradient(0,0,cols,rows);g.addColorStop(0,"#ccda97");g.addColorStop(.46,"#b5cf8b");g.addColorStop(1,"#a3c68a");
  c.fillStyle=g;c.fillRect(0,0,cols,rows);
  const rand=seeded(76239);
  const grass=["#f2e5a337","#83b38632","#a1c3765c","#d0df9c55"];
  for(let i=0;i<88;i++){
    const x=rand()*cols,y=rand()*rows,rx=2+rand()*7,ry=.8+rand()*3,k=rand()*6;
    grassPatch(c,x,y,rx,ry,k,grass[i%grass.length]);
  }
  meadowDetail(c,cols,rows);
  return out;
}

function meadowDetail(c,cols,rows) {
  const rand=seeded(92249);
  for(let i=0;i<Math.ceil(cols*rows*1.4);i++){
    const x=rand()*cols,y=rand()*rows;
    if(i%4===0){
      line(c,"#70995474",.045,x,y,x-.10,y-.16);
      line(c,"#dce4a4b8",.035,x,y,x+.12,y-.22);
    }else ellipse(c,i%3?"#f1eab151":"#6f99524c",x,y,rand()*.07+.015,rand()*.04+.015);
  }
  for(let i=0;i<Math.ceil(cols*rows/13);i++){
    const x=rand()*cols,y=rand()*rows,s=.45+rand()*.68;
    meadowSprig(c,x,y,s,(rand()-.5)*1.6,i%7===0);
    if(i%3===0)meadowSprig(c,x+.47,y+.33,s*.73,(rand()-.5)*1.6,false);
  }
}

const previewCenter={x:WORLD_COLS/2,y:WORLD_ROWS/2};
function pose(id,coords,angle,stage=1) {
  const body=coords.map(([dx,dy])=>({x:previewCenter.x+dx,y:previewCenter.y+dy}));
  return {id,angle,stage,alive:true,score:0,body};
}
function previewBot(id,index) {
  const angle=index*2.4-1.04,radius=index<4?7.4:17+index%3;
  const x=radius*Math.cos(angle),y=radius*Math.sin(angle)*.84;
  const heading=angle+2.2;
  const coords=Array.from({length:7},(_,i)=>{
    const along=-i*.66,bend=Math.sin(i*.56)*.19*i;
    return [x+along*Math.cos(heading)-bend*Math.sin(heading),y+along*Math.sin(heading)+bend*Math.cos(heading)];
  });
  return pose(id,coords,heading,index%4===3?2:1);
}
const LOBBY={
  cols:WORLD_COLS,rows:WORLD_ROWS,elapsedMs:0,
  snakes:[
    ...BOT_IDS.map(previewBot),
    pose("p1",[[-1.75,-1.6],[-2.55,-1.55],[-3.4,-1.7],[-4.1,-2.23],[-4.45,-3.1],[-4.5,-4],[-4.9,-4.73],[-5.67,-5.13],[-6.58,-5.14],[-7.37,-4.76],[-7.89,-4.01],[-8.03,-3.2],[-7.83,-2.32],[-7.24,-1.62],[-6.97,-0.75],[-7.2,0.08],[-7.82,0.67],[-8.7,0.85],[-9.55,0.61]],-.08,3),
    pose("p2",[[2.52,1.36],[3.36,1.5],[4.23,1.37],[4.94,0.88],[5.2,0.02],[5.55,-0.76],[6.3,-1.19],[7.2,-1.17],[8,-0.77],[8.48,-0.04],[8.5,0.88],[8.08,1.65],[7.36,2.15],[6.53,2.47],[6.04,3.2],[6.19,4.07],[6.86,4.66],[7.7,4.75],[8.5,4.43]],-2.96,2)
  ],
  food:[[0.1,-0.85,3],[-0.55,-0.25,1],[0.9,-0.45,1],[-1.2,-5.4,1],[-0.65,-5.1,1],[-2.6,3.3,1],[-3.25,3.65,1],[-2.1,3.68,1],[3.35,-3.35,3],[3.9,-3,1],[-10.9,-2.2,1],[-10.3,-2.4,1],[10.35,2.1,1],[10.7,2.65,1],[-6.6,2.25,3],[3.05,5.7,1],[3.6,6,1]]
    .map(([dx,dy,value])=>({x:previewCenter.x+dx,y:previewCenter.y+dy,value}))
};
function cat(a,b,c,d,t) {
  return b+.5*t*((c-a)+t*(2*a-5*b+4*c-d+t*(-a+3*b-3*c+d)));
}
function buildSpine(actor,blend,preview,time) {
  const {current,previous,nodes,path}=actor, pts=current.body,old=previous?.body;
  const sway=preview?time*.0008:0;
  for(let i=0;i<pts.length;i++) {
    const q=nodes[i]||(nodes[i]={x:0,y:0});
    q.x=pts[i].x;q.y=pts[i].y;
    if(old?.length) {
      const a=old[Math.min(i,old.length-1)];
      q.x=mix(a.x,q.x,blend);q.y=mix(a.y,q.y,blend);
    }
    if(preview){q.x+=.10*Math.sin(sway*.62+i*.25+actor.seed);q.y+=.13*Math.sin(sway+i*.21+actor.seed);}
  }
  const count=pts.length;let used=0,total=0;
  for(let i=0;i<count;i++){
    const a=nodes[Math.max(0,i-1)],b=nodes[i],c=nodes[Math.min(count-1,i+1)],d=nodes[Math.min(count-1,i+2)];
    const steps=i===count-1?1:3;
    for(let j=0;j<steps;j++){
      const t=j/3,q=path[used]||(path[used]={x:0,y:0,nx:0,ny:1,s:0,thick:1});
      q.x=cat(a.x,b.x,c.x,d.x,t);q.y=cat(a.y,b.y,c.y,d.y,t);
      if(used)total+=Math.hypot(q.x-path[used-1].x,q.y-path[used-1].y);
      q.s=total;used++;
    }
  }
  actor.used=used;actor.length=total;
  const tail=Math.min(total*.57,2.5);
  for(let i=0;i<used;i++){
    const q=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(used-1,i+1)];
    const dx=b.x-a.x,dy=b.y-a.y,inv=1/(Math.hypot(dx,dy)||1);
    q.nx=-dy*inv;q.ny=dx*inv;
    q.thick=Math.max(.025,Math.min(1,Math.pow((total-q.s)/(tail||1),.78)));
  }
  const angle=Number.isFinite(current.angle)?current.angle:CAPS[current.dir]??0;
  const prevAngle=Number.isFinite(previous?.angle)?previous.angle:CAPS[previous?.dir]??angle;
  actor.angle=angleMix(prevAngle,angle,blend);
}
function ribbon(ctx,actor,color,r,ox=0,oy=0) {
  const {path,used}=actor;if(used<2)return;
  ctx.beginPath();
  for(let side=1;side>=-1;side-=2) {
    for(let j=0;j<used;j++){
      const q=path[side===1?j:used-1-j],width=r*q.thick*side;
      const x=q.x+q.nx*width+ox*q.thick,y=q.y+q.ny*width+oy*q.thick;
      if(side===1&&j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
  }
  ctx.closePath();ctx.fillStyle=color;ctx.fill();
}
function flower(ctx,x,y,r,pal) {
  for(let i=0;i<5;i++) {
    const a=i*TAU/5-.24;
    ellipse(ctx,pal.petal,x+Math.cos(a)*r*.49,y+Math.sin(a)*r*.49,r*.56,r*.32,a);
    ellipse(ctx,"#fcebd7b8",x+Math.cos(a)*r*.46,y+Math.sin(a)*r*.46,r*.32,r*.11,a);
  }
  ellipse(ctx,"#ffe5a0",x,y,r*.25,r*.25);
  ellipse(ctx,"#fff7d0",x-.025,y-.03,r*.12,r*.11);
}
function snakeHead(ctx,x,y,angle,r,p,time,stage) {
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(r,r);
  const tongue=.14+.18*(1+Math.sin(time*.009))*.5;
  line(ctx,"#f58ea5",.105,.86,.12,1.24+tongue,.08);
  line(ctx,"#ff9bad",.065,1.20+tongue,.08,1.43+tongue,-.045);
  line(ctx,"#ff9bad",.065,1.20+tongue,.08,1.42+tongue,.20);
  for(const s of [-1,1]) {
    leaf(ctx,-.36,s*.5,s*2.27,stage>=2?1.13:.71,.30,p.fin,p.light);
    if(stage===3)leaf(ctx,-.51,s*.51,s*2.59,.72,.20,p.petal,"#fff0cf");
  }
  ctx.fillStyle=p.rim;ctx.beginPath();ctx.moveTo(-1.1,0);
  ctx.bezierCurveTo(-1.12,-.8,-.62,-1.16,-.12,-1.03);
  ctx.bezierCurveTo(.5,-1.08,1.27,-.61,1.27,.06);
  ctx.bezierCurveTo(1.25,.65,.57,1.03,-.12,1.04);
  ctx.bezierCurveTo(-.76,1.15,-1.06,.79,-1.1,0);ctx.fill();
  ctx.strokeStyle=p.rim;ctx.lineWidth=.09;ctx.stroke();
  ellipse(ctx,p.shade,.035,.035,1.18,.94);
  ellipse(ctx,p.skin,.13,-.06,1.10,.82);
  ellipse(ctx,p.skin,-.12,-.35,.76,.65);
  ellipse(ctx,p.skin,-.12,.34,.76,.65);
  ellipse(ctx,p.light,-.39,-.69,.26,.072,-.31);
  for(const s of [-1,1]){
    const ey=s*.55;
    ellipse(ctx,p.rim,.36,ey,.36,.32,s*.15);
    ellipse(ctx,"#fff9e9",.38,ey-.025,.30,.264,s*.15);
    ellipse(ctx,"#23383d",.495,ey-.019,.16,.19);
    ellipse(ctx,"#fbfff1",.495,ey-.105,.058,.058);
    ellipse(ctx,p.petal,-.10,s*.76,.154,.067,s*.14);
  }
  ellipse(ctx,p.mark,.94,-.21,.065,.045);
  ellipse(ctx,p.mark,.94,.20,.065,.045);
  ctx.strokeStyle=p.rim;ctx.lineWidth=.049;ctx.beginPath();
  ctx.moveTo(.85,.45);ctx.quadraticCurveTo(1.05,.49,1.1,.30);ctx.stroke();
  if(stage===3)flower(ctx,-.45,-.02,.42,p);
  else if(stage===2){
    leaf(ctx,-.23,0,-2.63,.48,.14,p.light,p.fin);
    leaf(ctx,-.28,.05,2.68,.39,.13,p.light,p.fin);
  } else ellipse(ctx,p.light,-.5,-.14,.12,.055,-.12);
  ctx.restore();
}
function fins(ctx,actor,r,p,stage) {
  if(stage<2)return;
  let next=1.18,n=0;
  for(let j=2;j<actor.used-1;j++) {
    const q=actor.path[j];if(q.s<next||q.thick<.58)continue;
    next=q.s+(stage===3?1.58:2.14);
    const towardTail=Math.atan2(q.ny,q.nx)-Math.PI/2;
    for(const s of [-1,1]) {
      const a=towardTail+s*.76;
      leaf(ctx,q.x+q.nx*r*.73*s,q.y+q.ny*r*.73*s,a,r*(stage===3?1.05:.76),r*.31,
        n%3===1&&stage===3?p.petal:p.fin,p.light);
    }
    n++;
  }
}
function boostWake(ctx,actor,r,p,time) {
  const {path,used}=actor;
  ribbon(ctx,actor,p.skin+"30",r*1.43);
  const tail=path[used-1];
  const dx=tail.ny,dy=-tail.nx;
  for(let i=0;i<8;i++){
    const progress=((time*.0014+i/8)%1);
    const side=(i%2?1:-1)*Math.sin(progress*2.2)*.29;
    const x=tail.x+dx*progress*2.3+tail.nx*side;
    const y=tail.y+dy*progress*2.3+tail.ny*side;
    ctx.globalAlpha=(1-progress)*.67;
    star(ctx,x,y,.045+(1-progress)*.09,p.light);
  }
  ctx.globalAlpha=1;
}
function drawSnake(ctx,actor,time,preview) {
  const {current:s,path,used}=actor;if(!used)return;
  const p=SKINS[s.id]||SKINS.b4,stage=Math.round(clamp(s.stage||1,1,3));
  const player=s.id==="p1"||s.id==="p2";
  const r=(player ? .50 : .42)+(stage-1)*.055+(preview&&player ? .10 : 0);
  if(s.boosting)boostWake(ctx,actor,r,p,time);
  ribbon(ctx,actor,"#35523e77",r*1.06,.08,.17);
  fins(ctx,actor,r,p,stage);
  ribbon(ctx,actor,p.rim,r*1.01);
  ribbon(ctx,actor,p.shade,r*.91);
  ribbon(ctx,actor,p.skin,r*.79,-.028,-r*.11);
  ribbon(ctx,actor,p.light+"65",r*.38,-.025,-r*.48);
  let next=.54,n=0;
  for(let i=1;i<used-1;i++){
    const q=path[i];if(q.s<next||q.thick<.40)continue;
    next=q.s+(stage===3 ? .58 : .70);
    const size=r*q.thick,angle=Math.atan2(-q.nx,q.ny);
    ctx.save();ctx.translate(q.x,q.y);ctx.rotate(angle);
    leaf(ctx,-size*.32,-size*.16,.48,size*.62,size*.26,p.mark);
    leaf(ctx,size*.04,size*.33,-.27,size*.42,size*.18,p.mark);
    if(stage===3&&++n%3===0)star(ctx,size*.04,-size*.25,size*.31,"#fff2bf");
    else ellipse(ctx,p.light,-size*.12,-size*.34,size*.11,size*.055,-.4);
    ctx.restore();
  }
  snakeHead(ctx,path[0].x,path[0].y,actor.angle,r*1.08,p,time,stage);
}

const LONG_BODY=96;
const BLOCK=32;

// Index consecutive body segments, including the endpoint shared by two blocks.
// A coil can leave the camera and return any number of times along its length.
function indexBody(actor,body) {
  const blocks=actor.blocks||(actor.blocks=[]);
  let count=0;
  for(let first=4;first<body.length-4;first+=BLOCK) {
    const last=Math.min(first+BLOCK,body.length-4);
    const box=blocks[count]||(blocks[count]={});
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(let i=first;i<=last;i++) {
      const p=body[i];
      x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);
      x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);
    }
    Object.assign(box,{first,last,x0,y0,x1,y1});
    count++;
  }
  blocks.length=count;
}

function paintTube(c,path,r,p) {
  c.lineJoin=c.lineCap="round";
  function coat(colour,width,dx,dy) {
    c.save();c.translate(dx,dy);c.strokeStyle=colour;c.lineWidth=width;
    c.stroke(path);c.restore();
  }
  coat("#35523e77",r*2.12,.08,.17);
  coat(p.rim,r*2,0,0);
  coat(p.shade,r*1.82,0,0);
  coat(p.skin,r*1.58,-.027,-r*.11);
  coat(p.light+"68",r*.72,-.025,-r*.46);
}

function curveTo(path,body,i) {
  const a=body[i-1],b=body[i],c=body[i+1],d=body[i+2];
  path.bezierCurveTo(b.x+(c.x-a.x)/6,b.y+(c.y-a.y)/6,
    c.x-(d.x-b.x)/6,c.y-(d.y-b.y)/6,c.x,c.y);
}

function longTrunk(actor,view,canvas,r,p,stage) {
  const body=actor.current.body, cam=view.camera, margin=2.6;
  let layer=actor.layer;
  if(!layer) {
    layer=actor.layer={canvas:canvas.ownerDocument.createElement("canvas"),marks:new Set()};
  }
  const density=Math.min(28,Math.ceil(view.zoom*1.25));
  if(layer.body===body && layer.stage===stage && layer.density===density &&
     cam.left>=layer.x && cam.top>=layer.y &&
     cam.left+cam.width<=layer.right && cam.top+cam.height<=layer.bottom)return layer;
  layer.x=cam.left-margin;layer.y=cam.top-margin;layer.density=density;
  const width=Math.ceil((cam.width+margin*2)*density),height=Math.ceil((cam.height+margin*2)*density);
  layer.right=layer.x+width/density;layer.bottom=layer.y+height/density;
  layer.body=body;layer.stage=stage;layer.marks.clear();
  const surface=layer.canvas;
  if(surface.width!==width)surface.width=width;
  if(surface.height!==height)surface.height=height;
  const c=surface.getContext("2d");
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,width,height);
  c.setTransform(density,0,0,density,-layer.x*density,-layer.y*density);
  const path=new Path2D();
  let lastEnd=-1;
  const visible=box=>box.x1>layer.x-1.5&&box.x0<layer.right+1.5&&box.y1>layer.y-1.5&&box.y0<layer.bottom+1.5;
  for(const block of actor.blocks){
    if(!visible(block))continue;
    if(lastEnd!==block.first)path.moveTo(body[block.first].x,body[block.first].y);
    for(let i=block.first;i<block.last;i++)curveTo(path,body,i);
    lastEnd=block.last;
  }
  paintTube(c,path,r,p);

  // Bound ornamental detail by the visible area; the continuous outline above
  // includes every crossing even when thousands of knots share a small space.
  for(const block of actor.blocks) {
    if(!visible(block))continue;
    for(let i=block.first;i<block.last;i+=2) {
      const a=body[i],b=body[i+1];
      if(a.x<layer.x-1||a.x>layer.right+1||a.y<layer.y-1||a.y>layer.bottom+1)continue;
      const cell=Math.floor(a.x/1.15)+4096*Math.floor(a.y/1.15);
      if(layer.marks.has(cell))continue;
      layer.marks.add(cell);
      const angle=Math.atan2(b.y-a.y,b.x-a.x);
      leaf(c,a.x,a.y,angle+.3,r*.73,r*.24,p.mark);
      if(stage===3&&i%6===0)star(c,a.x-.12,a.y-.11,r*.24,"#fff2bf");
    }
  }
  // Taper only the actual tail. The texture's padded edges are never treated as tips.
  const last=body.length-1;
  for(let i=last-3;i<last;i++) {
    const a=body[i],b=body[i+1];
    if(a.x<layer.x-2||a.x>layer.right+2||a.y<layer.y-2||a.y>layer.bottom+2)continue;
    for(let part=0;part<5;part++) {
      const t=part/5,next=(part+1)/5,u=(last-i-t)/3;
      const x=mix(a.x,b.x,t),y=mix(a.y,b.y,t),ex=mix(a.x,b.x,next),ey=mix(a.y,b.y,next);
      line(c,p.shade,r*1.94*u,x,y,ex,ey);
      line(c,p.skin,r*1.58*u,x,y-r*.09*u,ex,ey-r*.09*u);
    }
  }
  return layer;
}

function drawLongSnake(ctx,actor,view,canvas,blend,time) {
  const s=actor.current,old=actor.previous,p=SKINS[s.id]||SKINS.b4;
  const stage=Math.round(clamp(s.stage||1,1,3));
  const r=(s.id==="p1"||s.id==="p2" ? .50 : .42)+(stage-1)*.055;
  const layer=longTrunk(actor,view,canvas,r,p,stage);
  ctx.drawImage(layer.canvas,layer.x,layer.y,layer.right-layer.x,layer.bottom-layer.y);
  const neck=new Path2D(),nodes=actor.nodes;
  for(let i=0;i<=4;i++) {
    const a=s.body[i],b=old?.body[i]||a;
    const q=nodes[i]||(nodes[i]={});
    q.x=i===4?a.x:mix(b.x,a.x,blend);q.y=i===4?a.y:mix(b.y,a.y,blend);
  }
  actor.path[0]=nodes[0];actor.used=1;
  actor.angle=angleMix(old?.angle??s.angle??0,s.angle??0,blend);
  const head=nodes[0];
  if(head.x<view.camera.left-6||head.x>view.camera.left+view.camera.width+6||
     head.y<view.camera.top-6||head.y>view.camera.top+view.camera.height+6)return;
  neck.moveTo(head.x,head.y);
  for(let i=1;i<4;i++)neck.quadraticCurveTo(nodes[i].x,nodes[i].y,(nodes[i].x+nodes[i+1].x)/2,(nodes[i].y+nodes[i+1].y)/2);
  neck.lineTo(nodes[4].x,nodes[4].y);
  if(s.boosting){ctx.strokeStyle=p.skin+"50";ctx.lineWidth=r*2.9;ctx.stroke(neck);}
  paintTube(ctx,neck,r,p);
  if(stage>=2){
    const q=nodes[1],a=actor.angle+Math.PI;
    leaf(ctx,q.x,q.y,a+.67,r*1.43,r*.34,p.fin,p.light);
    leaf(ctx,q.x,q.y,a-.67,r*1.43,r*.34,p.fin,p.light);
  }
  snakeHead(ctx,head.x,head.y,actor.angle,r*1.08,p,time,stage);
}
const resourcesByDocument=new WeakMap();
function resources(doc) {
  let shared=resourcesByDocument.get(doc);
  if(shared)return shared;
  shared={photo:null,terrain:null,terrainSize:""};
  resourcesByDocument.set(doc,shared);
  const image=doc.createElement("img");
  shared.image=image;
  image.decoding="async";
  image.onload=()=>{
    // Bake the small blades once. A phone sees about one fifth of the atlas,
    // so broad sweeps of pasture need some texture at that viewing scale.
    const atlas=shared.terrain||doc.createElement("canvas");
    atlas.width=image.naturalWidth;atlas.height=image.naturalHeight;
    const c=atlas.getContext("2d");
    c.drawImage(image,0,0);
    c.fillStyle="#dfd1ae40";c.fillRect(0,0,atlas.width,atlas.height);
    c.scale(atlas.width/WORLD_COLS,atlas.height/WORLD_ROWS);
    meadowDetail(c,WORLD_COLS,WORLD_ROWS);
    shared.photo=atlas;
    shared.terrain=null;
  };
  image.src=new URL("./glade-world.webp",import.meta.url).href;
  return shared;
}
const views=new WeakMap();
function makeView(canvas) {
  const v={shared:resources(canvas.ownerDocument),actors:new Map(),bonuses:[],tailFlashes:new Map(),lastScene:null,lastTime:0,
    camera:null,drawn:false,blendMs:50,updated:0,previousElapsed:0,respawnId:null,zoom:1,
    motionPreference:canvas.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)"),
    motion:true,feedbackExpiry:0};
  views.set(canvas,v);
  if(!v.shared.photo){
    v.shared.image.addEventListener("load",()=>{
      if(canvas.isConnected && v.preview) drawArena(canvas);
    },{once:true});
  }
  return v;
}
function snapshot(v,scene,t,reset) {
  const measured=scene.elapsedMs-v.previousElapsed;
  v.blendMs=reset?0:clamp(measured>0?measured:50,25,350);
  v.previousElapsed=scene.elapsedMs||0;v.updated=t;
  if(reset){v.actors.clear();v.feedbackExpiry=0;}
  v.tailFlashes.clear();
  v.bonuses=scene.mode==="reward"&&scene.reward?.active ? scene.food.filter(f=>f.kind==="bonus") : [];
  for(let i=0;i<scene.snakes.length;i++){
    const s=scene.snakes[i];
    const sinceDeath=scene.elapsedMs-s.lastDeath?.atMs;
    if(sinceDeath>=0 && sinceDeath<1000)v.tailFlashes.set(s.id+":"+s.deathId,t-sinceDeath);
    let actor=v.actors.get(s.id);
    if(!actor){
      actor={id:s.id,seed:i*1.9,path:[],nodes:[],used:0,current:null,previous:null};
      v.actors.set(s.id,actor);
    }
    const old=actor.current,head=s.body[0],last=old?.body[0];
    const sameLife=old?.alive&&s.alive&&last&&head&&old.deathId===s.deathId;
    const continuous=sameLife&&Math.hypot(head.x-last.x,head.y-last.y)<3.5;
    actor.previous=continuous?old:null;actor.current=s;actor.scene=scene;
    if(!continuous) {
      actor.pickup=null;
      if(s.alive&&head)actor.appearance=(actor.appearance||0)+1;
    } else if(s.score<old.score)actor.pickup=null;
    if(sameLife&&s.score>old.score&&(continuous||Number.isInteger(s.deathId))) {
      const recent=actor.pickup;
      const amount=s.score-old.score+(recent && t>=recent.t && t-recent.t<450 ? recent.amount : 0);
      actor.pickup={x:head.x,y:head.y,t,amount};
    }
    actor.minX=Infinity;actor.maxX=-Infinity;actor.minY=Infinity;actor.maxY=-Infinity;
    for(const point of s.body){
      actor.minX=Math.min(actor.minX,point.x);actor.maxX=Math.max(actor.maxX,point.x);
      actor.minY=Math.min(actor.minY,point.y);actor.maxY=Math.max(actor.maxY,point.y);
    }
    if(s.body.length>=LONG_BODY)indexBody(actor,s.body);
    else if(actor.layer){actor.layer=null;actor.blocks=null;}
  }
  v.lastScene=scene;
}
function viewport(v,width,height,scene,seat,preview,blend,dt,reset) {
  const short=width<560;
  const desired=short?clamp(19+(width-350)*.014,18,23):clamp(25+(width-560)*.028,25,38);
  const worldWidth=Math.min(desired,scene.cols,scene.rows*width/height);
  const zoom=width/worldWidth,worldHeight=height/zoom;
  let x=v.camera?.x??scene.cols/2,y=v.camera?.y??scene.rows/2;
  const actor=v.actors.get(seat),s=actor?.current;
  if(preview){x=previewCenter.x;y=previewCenter.y;}
  else if(s?.alive&&s.body[0]){
    const previous=actor.previous?.body[0],head=s.body[0];
    const headX=previous?mix(previous.x,head.x,blend):head.x;
    const headY=previous?mix(previous.y,head.y,blend):head.y;
    const snap=reset||!v.camera||v.respawnId!==seat||v.appearance!==actor.appearance;
    // A north-up camera with a small free zone leaves tight steering visible
    // in the snake itself without pushing the terrain back and forth.
    const freeRadius=Math.min(.95,worldWidth*.047,worldHeight*.08);
    const distance=Math.hypot(headX-x,headY-y);
    const follow=Math.max(0,1-freeRadius/(distance||1));
    const damping=snap?1:follow*(v.motion?1-Math.exp(-dt/110):1);
    x=mix(x,headX,damping);y=mix(y,headY,damping);
    v.respawnId=seat;v.appearance=actor.appearance;
  }
  x=clamp(x,worldWidth/2,scene.cols-worldWidth/2);
  y=clamp(y,worldHeight/2,scene.rows-worldHeight/2);
  if(!v.camera)v.camera={};
  Object.assign(v.camera,{x,y,left:x-worldWidth*.5,top:y-worldHeight*.5,width:worldWidth,height:worldHeight});
  v.zoom=zoom;
}
function backdrop(ctx,v,scene,width,height) {
  const a=v.shared,cam=v.camera;
  let backdrop=a.photo;
  if(!backdrop){
    const key=scene.cols+"x"+scene.rows;
    if(a.terrainSize!==key){
      a.terrain=terrain(ctx.canvas.ownerDocument,scene.cols,scene.rows);
      a.terrainSize=key;
    }
    backdrop=a.terrain;
  }
  const iw=backdrop.naturalWidth||backdrop.width,ih=backdrop.naturalHeight||backdrop.height;
  const sx=iw/scene.cols,sy=ih/scene.rows;
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(backdrop,cam.left*sx,cam.top*sy,cam.width*sx,cam.height*sy,0,0,width,height);
}
function border(ctx,scene,cam) {
  const w=scene.cols,h=scene.rows,gap=.20,range=1.35;
  function edge(x,y,dx,dy,n,visibleStart,visibleEnd){
    const normalX=-dy,normalY=dx;
    ctx.save();
    ctx.translate(x,y);ctx.transform(dx,dy,normalX,normalY,0,0);
    const g=ctx.createLinearGradient(0,0,0,range);
    g.addColorStop(0,"#b68b4357");g.addColorStop(1,"#b68b4300");
    ctx.fillStyle=g;ctx.fillRect(0,0,n,range);
    line(ctx,"#736442",.19,0,gap,n,gap);
    line(ctx,"#fff3c0",.10,0,gap,n,gap);
    const end=Math.min(n,visibleEnd+1);
    for(let i=Math.max(0,Math.floor((visibleStart-1)/2)*2);i<=end;i+=2) {
      const notch=i%6===0 ? .36 : .22;
      line(ctx,"#736442",.14,i,gap,i,gap+notch);
      line(ctx,"#fff3c0",.065,i,gap,i,gap+notch);
    }
    ctx.restore();
  }
  if(cam.top<range)edge(0,0,1,0,w,cam.left,cam.left+cam.width);
  if(cam.left+cam.width>w-range)edge(w,0,0,1,h,cam.top,cam.top+cam.height);
  if(cam.top+cam.height>h-range)edge(w,h,-1,0,w,w-cam.left-cam.width,w-cam.left);
  if(cam.left<range)edge(0,h,0,-1,h,h-cam.top-cam.height,h-cam.top);
}
function starHalo(ctx,fruit,time) {
  const r=1.03+.06*Math.sin(time*.0035);
  ctx.save();ctx.translate(fruit.x,fruit.y);ctx.lineCap="round";
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2;
    ctx.beginPath();ctx.arc(0,0,r,a+.16,a+1.18);
    ctx.strokeStyle="#835721";ctx.lineWidth=.15;ctx.stroke();
    ctx.strokeStyle="#fff3ae";ctx.lineWidth=.075;ctx.stroke();
  }
  ctx.restore();
}

function dropTailGlimmer(ctx,fruit,age,motion) {
  const angle=fruit.tailAngle;
  const glint=motion?Math.sin(Math.PI*age/1000):.7;
  ctx.save();ctx.translate(fruit.x,fruit.y);ctx.rotate(angle);
  ctx.globalAlpha=glint;
  star(ctx,.91,-.07,.20+glint*.09,"#467c79");
  star(ctx,.91,-.07,.13+glint*.07,"#efffda");
  star(ctx,1.18,.15,.11+glint*.05,"#e8ffed");
  ctx.restore();
}

function drawFood(ctx,scene,v,t,nearest,now) {
  const cam=v.camera,padding=1.2,doc=ctx.canvas.ownerDocument;
  for(const f of scene.food){
    if(f.x<cam.left-padding||f.y<cam.top-padding||f.x>cam.left+cam.width+padding||f.y>cam.top+cam.height+padding)continue;
    const kind=fruitKind(f),bonus=kind==="starfruit",dropped=f.kind==="drop";
    const phase=t*.0023+f.x*.83+f.y;
    const d=bonus?2.28*(1+.03*Math.sin(phase)):kind==="pear"?1.83:1.60;
    const icon=getFruitSprite(doc,kind,dropped);
    if(f===nearest)starHalo(ctx,f,t);
    ctx.drawImage(icon,f.x-d/2,f.y-d/2,d,d);
    if(dropped && f.dropIndex===f.dropCount-1 && Number.isFinite(f.tailAngle)){
      const age=now-v.tailFlashes.get(f.dropGroup);
      if(age>=0 && age<1000)dropTailGlimmer(ctx,f,age,v.motion);
    }
    if(bonus){
      ctx.globalAlpha=.62+.22*Math.sin(phase);
      star(ctx,f.x+.66,f.y-.57,.13,"#74471e");
      star(ctx,f.x+.66,f.y-.57,.09,"#fff9d7");
      ctx.globalAlpha=1;
    }
  }
}
function motes(ctx,cam,t) {
  // Airborne pollen moves against the grass in world space.
  const left=Math.floor(cam.left/5),top=Math.floor(cam.top/5);
  for(let gx=left;gx<=(cam.left+cam.width)/5;gx++){
    for(let gy=top;gy<=(cam.top+cam.height)/5;gy++){
      const seed=Math.imul(gx+131,7757)^Math.imul(gy+61,4639);
      const x=gx*5+((seed>>>2)%191)/191*4.8+.12;
      const y=gy*5+((seed>>>8)%241)/241*4.8+.12;
      const phase=t*.00085+(seed%73);
      const shimmer=.13+.16*(1+Math.sin(phase));
      ctx.globalAlpha=shimmer;
      ellipse(ctx,(seed&1)?"#fff2be":"#fff9dc",x+Math.cos(phase)*.14,y+Math.sin(phase*.8)*.19,.075,.045,-.55);
    }
  }
  ctx.globalAlpha=1;
}
function pickupFeedback(ctx,v,actor,seat,t,badge) {
  const e=actor.pickup;
  if(!e)return;
  const local=actor.id===seat;
  const duration=local?740:330, age=(t-e.t)/duration;
  if(age>=1||age<0){actor.pickup=null;return;}
  if(!v.motion&&!local)return;
  const x=(e.x-v.camera.left)*v.zoom,y=(e.y-v.camera.top)*v.zoom;
  if(x < -10||y < -10||x>v.width+10||y>v.height+10)return;
  const colour=e.amount>=5?"#ffe7a7":e.amount>=3?"#fff2bd":"#f5ffea";
  ctx.save();
  if(v.motion){
    const absorb=Math.min(1,age*(local?2.3:1));
    if(absorb<1){
      const mouth=actor.path[0],headX=(mouth.x-v.camera.left)*v.zoom,headY=(mouth.y-v.camera.top)*v.zoom;
      const gatherX=mix(x,headX,absorb),gatherY=mix(y,headY,absorb);
      ctx.globalAlpha=1-absorb;
      for(let j=0;j<3;j++){
        const a=actor.seed+j*TAU/3-.4;
        const r=(1-absorb)*(local?20:12)+3;
        star(ctx,gatherX+r*Math.cos(a),gatherY+r*Math.sin(a),3.6-absorb*1.5,colour);
      }
    }
  }
  if(local&&badge){
    const text="+"+e.amount;
    ctx.font="bold 15px ui-monospace, Consolas, monospace";
    ctx.textBaseline="middle";ctx.textAlign="center";
    const halfWidth=ctx.measureText(text).width*.5+3,halfHeight=10,gap=7,pad=3;
    const headRadius=Math.max(15,v.zoom*(actor.current.shieldMs>0?1.05:.9));
    const drift=v.motion?age*9:0;
    // Anchor the number to the rendered head, which can move away from the
    // pickup position before the score fades. Keep the eye and badge clear.
    let tx=badge.headX;
    let ty=badge.headY+(badge.below?-1:1)*(headRadius+gap+halfHeight+drift);
    if(ty<halfHeight+pad||ty>v.height-halfHeight-pad){
      const right=Math.max(badge.right,badge.headX+headRadius)+gap+halfWidth;
      const left=Math.min(badge.left,badge.headX-headRadius)-gap-halfWidth;
      tx=right+halfWidth+pad<=v.width&&(badge.headX<v.width/2||left-halfWidth<pad)?right:left;
      ty=badge.headY;
    }
    tx=clamp(tx,halfWidth+pad,v.width-halfWidth-pad);
    ty=clamp(ty,halfHeight+pad,v.height-halfHeight-pad);
    ctx.globalAlpha=v.motion?Math.min(1,(1-age)*3):1;
    ctx.lineJoin="round";ctx.lineWidth=3.5;ctx.strokeStyle="#172634";
    ctx.strokeText(text,tx,ty);ctx.fillStyle=colour;ctx.fillText(text,tx,ty);
    if(!v.motion)v.feedbackExpiry=e.t+duration;
  }
  ctx.restore();
}

function shield(ctx,v,actor) {
  const remaining=actor.current.shieldMs;
  if(!(remaining>0))return;
  const tip=actor.path[0],x=(tip.x-v.camera.left)*v.zoom,y=(tip.y-v.camera.top)*v.zoom;
  const r=Math.max(15,v.zoom*.94);
  ctx.save();
  ctx.beginPath();ctx.arc(x,y,r,0,TAU);
  ctx.fillStyle="#edffff23";ctx.fill();
  ctx.lineWidth=4.8;ctx.strokeStyle="#25565b";ctx.stroke();
  ctx.lineWidth=1.8;ctx.strokeStyle="#99e7e5";ctx.stroke();
  ctx.strokeStyle="#fff9d5";ctx.lineWidth=2.6;
  ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,-Math.PI/2+TAU*clamp(remaining/1200,0,1));ctx.stroke();
  ctx.restore();
}
function label(ctx,v,actor,seat,preview) {
  if(actor.id!=="p1"&&actor.id!=="p2")return;
  const tip=actor.path[0],color=SKINS[actor.id].skin;
  const x=(tip.x-v.camera.left)*v.zoom;
  const y=(tip.y-v.camera.top)*v.zoom;
  if(x < 0||y < 0||x>v.width||y>v.height)return;
  const own=!preview&&actor.id===seat;
  const title=own?(actor.current.shieldMs>0?"我 · 护盾":"我"):(actor.id==="p2"?"P2":"P1");
  const font=own?12:10;
  ctx.font="700 "+font+"px system-ui, sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
  const w=ctx.measureText(title).width+11,h=own?18:15;
  const clearance=v.zoom*(actor.current.shieldMs>0?1.05:.84)+2;
  const below=y<h+clearance;
  const cy=below?y+clearance+h*.5:y-clearance-h*.5;
  const centerX=clamp(x,w*.5+2,v.width-w*.5-2);
  ctx.fillStyle=own?"#102635f2":"#132a35db";ctx.strokeStyle=color+"cf";ctx.lineWidth=1;
  ctx.beginPath();ctx.roundRect(centerX-w/2,cy-h/2,w,h,4);ctx.fill();ctx.stroke();
  ctx.fillStyle="#f1fff6";ctx.fillText(title,centerX,cy+.6);
  if(own&&actor.pickup)return {headX:x,headY:y,below,left:centerX-w/2,right:centerX+w/2};
}
export function nearestStar(fruit,head) {
  let target=null,nearest=Infinity;
  if(!head)return null;
  for(const f of fruit){
    const d=(head.x-f.x)**2+(head.y-f.y)**2;
    if(d<nearest){nearest=d;target=f;}
  }
  return target;
}

function currentHead(actor,scene,blend) {
  const end=actor?.current?.body[0];
  if(!end||!actor.current.alive||actor.scene!==scene)return null;
  const start=actor.previous?.body[0];
  return start?{x:mix(start.x,end.x,blend),y:mix(start.y,end.y,blend)}:end;
}
function onScreen(v,p) {
  const c=v.camera;
  return p && p.x>=c.left && p.y>=c.top && p.x<=c.left+c.width && p.y<=c.top+c.height;
}

function guideLayout(v,canvas,scene,duel) {
  const previous=v.guides,empty=scene.reward?.active && !v.bonuses.length;
  if(previous && previous.w===v.width && previous.h===v.height && previous.duel===duel &&
     previous.mode===scene.mode && previous.empty===empty && previous.ratio===scene.rows/scene.cols)return previous;
  const width=v.width, height=v.height;
  const host=canvas.parentElement, win=canvas.ownerDocument.defaultView;
  const css=win?.getComputedStyle(canvas);
  const inset=key=>parseFloat(css?.getPropertyValue("--safe-"+key))||0;
  const left=inset("left"),right=inset("right"),bottom=inset("bottom");
  const margin=width<480?10:13;
  const mw=width<480?clamp(width*.238,74,90):100,mh=mw*scene.rows/scene.cols;
  const map={x:width-Math.max(right+4,margin)-mw,y:margin,w:mw,h:mh};
  const bounds={left:left+22,top:22,right:width-right-22,bottom:height-bottom-22};
  const blocked=[{left:map.x-4,top:map.y-4,right:map.x+mw+4,bottom:map.y+mh+4}];
  const ranks=host?.querySelector(".duel-places");
  if(ranks){
    const rankRight=width-map.x-mw-3,rankTop=map.y+mh+7;
    ranks.style.setProperty("--rank-right",rankRight+"px");
    ranks.style.setProperty("--rank-top",rankTop+"px");
    if(duel)blocked.push({left:width-rankRight-124,top:rankTop,right:width-rankRight,bottom:rankTop+24});
  }
  const frame=canvas.getBoundingClientRect();
  for(const node of host?.querySelectorAll(".field-readouts,.touch-side")||[]){
    const b=node.getBoundingClientRect();
    if(!b.width||!b.height)continue;
    blocked.push({left:b.left-frame.left,top:b.top-frame.top,right:b.right-frame.left+4,bottom:b.bottom-frame.top+3});
  }
  v.guides={w:width,h:height,ratio:scene.rows/scene.cols,duel,mode:scene.mode,empty,map,bounds,blocked};
  return v.guides;
}

// First intersect the bearing with the inset frame. If a thumb control or the
// radar covers that point, use the nearest free stretch of the perimeter.
export function edgeMarkerPosition(origin,point,bounds,blocked,radius=20) {
  const {left,top,right,bottom}=bounds;
  if(right<=left||bottom<=top)return null;
  const dx=point.x-origin.x,dy=point.y-origin.y;
  if(!dx&&!dy)return null;
  const x=clamp(origin.x,left,right), y=clamp(origin.y,top,bottom);
  const tx=dx>0?(right-x)/dx:dx<0?(left-x)/dx:Infinity;
  const ty=dy>0?(bottom-y)/dy:dy<0?(top-y)/dy:Infinity;
  const t=Math.min(tx,ty), ix=x+t*dx, iy=y+t*dy;
  let best=null,distance=Infinity;
  function edge(vertical,fixed,lo,hi){
    const ideal=vertical?iy:ix;
    function consider(value){
      if(value<lo||value>hi)return;
      const cx=vertical?fixed:value,cy=vertical?value:fixed;
      for(const b of blocked){
        if(cx>b.left-radius&&cx<b.right+radius&&cy>b.top-radius&&cy<b.bottom+radius)return;
      }
      const d=(cx-ix)**2+(cy-iy)**2;
      if(d<distance){distance=d;best={x:cx,y:cy,angle:Math.atan2(dy,dx)};}
    }
    consider(clamp(ideal,lo,hi));
    if(!distance)return;
    for(const b of blocked){
      consider((vertical?b.top:b.left)-radius);
      consider((vertical?b.bottom:b.right)+radius);
    }
  }
  edge(true,left,top,bottom);edge(true,right,top,bottom);
  edge(false,top,left,right);edge(false,bottom,left,right);
  return best;
}

function drawEdgeGuides(ctx,v,layout,head,fruit,friend,friendId) {
  if(!head)return;
  const screen=p=>({x:(p.x-v.camera.left)*v.zoom,y:(p.y-v.camera.top)*v.zoom});
  const origin=screen(head);
  let occupied=layout.blocked;
  function marker(target,id) {
    if(!target||onScreen(v,target))return;
    const pos=edgeMarkerPosition(origin,screen(target),layout.bounds,occupied);
    if(!pos)return;
    const {x,y,angle}=pos,stroke=id?SKINS[id].rim:"#885d25";
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    ctx.fillStyle=id?SKINS[id].skin:"#ffda70";ctx.strokeStyle=stroke;ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(10,-5);ctx.lineTo(18.4,0);ctx.lineTo(10,5);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,12.5,0,TAU);ctx.fillStyle=id?"#f1fae9":"#fff6cf";ctx.fill();ctx.stroke();
    if(id)snakeHead(ctx,0,0,0,7.1,SKINS[id],0,1);
    else{
      ctx.rotate(-angle);
      ctx.drawImage(getFruitSprite(ctx.canvas.ownerDocument,"starfruit"),-14,-14,28,28);
    }
    ctx.restore();
    occupied=[...occupied,{left:x-17,top:y-17,right:x+17,bottom:y+17}];
  }
  marker(fruit,null);
  marker(friend,friendId);
}

function minimap(ctx,v,scene,seat,map) {
  const cam=v.camera,{x,y,w,h}=map;
  const photo=v.shared.photo||v.shared.terrain;if(!photo)return;
  ctx.save();
  ctx.fillStyle="#fff5d9";ctx.beginPath();ctx.roundRect(x-3,y-3,w+6,h+6,7);ctx.fill();
  ctx.strokeStyle="#616747";ctx.lineWidth=1.3;ctx.stroke();
  ctx.beginPath();ctx.roundRect(x,y,w,h,4);ctx.clip();
  ctx.fillStyle="#637d57";ctx.fillRect(x,y,w,h);
  ctx.globalAlpha=.49;ctx.drawImage(photo,x,y,w,h);ctx.globalAlpha=1;
  const sx=w/scene.cols,sy=h/scene.rows;
  const vx=x+cam.left*sx,vy=y+cam.top*sy,vw=cam.width*sx,vh=cam.height*sy;
  ctx.fillStyle="#fff8d72b";ctx.fillRect(vx,vy,vw,vh);
  ctx.strokeStyle="#385448";ctx.lineWidth=2.2;ctx.strokeRect(vx,vy,vw,vh);
  ctx.strokeStyle="#fff9db";ctx.lineWidth=.9;ctx.strokeRect(vx,vy,vw,vh);
  const local=v.actors.get(seat);
  const head=local?.scene===scene&&local.used&&local.current.alive?local.path[0]:null;
  for(const f of v.bonuses){
    const mx=x+f.x*sx,my=y+f.y*sy;
    ellipse(ctx,"#644a30",mx,my,3.2,3.6);
    star(ctx,mx,my,3.5,"#ffe5a1");
  }
  function markSnake(s){
    if(!s?.alive||!s.body[0])return;
    const own=s.id===seat,other=s.id==="p1"||s.id==="p2";
    const r=own?2.8:other?2.1:1.45;
    const inset=r+(own?2.9:1.4),pos=own&&head?head:s.body[0];
    const mx=clamp(x+pos.x*sx,x+inset,x+w-inset),my=clamp(y+pos.y*sy,y+inset,y+h-inset);
    ellipse(ctx,"#35473c",mx,my,r+1.2,r+1.2);
    ellipse(ctx,snakeColor(s.id),mx,my,r,r);
    if(own){ctx.strokeStyle="#ffffe4";ctx.lineWidth=1.15;ctx.beginPath();ctx.arc(mx,my,r+2.2,0,TAU);ctx.stroke();}
  }
  for(const s of scene.snakes)if(s.id!=="p1"&&s.id!=="p2")markSnake(s);
  for(const s of scene.snakes)if(s.id!==seat&&(s.id==="p1"||s.id==="p2"))markSnake(s);
  if(local?.scene===scene)markSnake(local.current);
  ctx.restore();
}
/** Convert a world coordinate to viewport CSS pixels, the same space as pointer.clientX/Y. */
export function worldToScreen(canvas,point) {
  const v=views.get(canvas);
  if(!v?.drawn||!v.camera||!point)return null;
  const b=canvas.getBoundingClientRect();
  return {
    x:b.left+(point.x-v.camera.left)*v.zoom*b.width/v.width,
    y:b.top+(point.y-v.camera.top)*v.zoom*b.height/v.height
  };
}

/** The actual interpolated head on screen, including while the camera is clamped at an edge. */
export function getPlayerScreenPosition(canvas,seat) {
  const v=views.get(canvas),a=v?.actors.get(seat);
  return a?.scene===v?.lastScene&&a?.current?.alive&&a.used?worldToScreen(canvas,a.path[0]):null;
}

export function drawArena(canvas,game=null,options={}) {
  const doc=canvas.ownerDocument,v=views.get(canvas)||makeView(canvas);
  const preview=!game,scene=game||LOBBY,seat=options.seat||"p1";
  const t=Number.isFinite(options.time)?options.time:performance.now();
  const newView=v.matchKey!==options.matchKey||v.seat!==seat;
  const changed=newView||scene!==v.lastScene;
  if(doc.hidden&&v.drawn&&!changed)return;
  const bounds=canvas.getBoundingClientRect(),w=bounds.width,h=bounds.height;
  if(w<1||h<1)return;
  const motion=!v.motionPreference?.matches;
  const motionChanged=v.motion!==motion;v.motion=motion;
  const reset=newView||!v.drawn||v.preview!==preview||scene.elapsedMs<v.previousElapsed||scene.cols!==v.cols||scene.rows!==v.rows;
  if(reset){v.camera=null;v.respawnId=null;}
  const dt=clamp(t-v.lastTime,0,100);
  const resized=w!==v.width||h!==v.height;
  if(changed||reset)snapshot(v,scene,t,reset);
  if(!changed&&!resized&&!motionChanged&&!v.motion&&v.drawn&&v.photo===v.shared.photo&&
     (!v.feedbackExpiry||t<v.feedbackExpiry))return;
  v.feedbackExpiry=0;
  v.width=w;v.height=h;v.preview=preview;v.lastTime=t;v.cols=scene.cols;v.rows=scene.rows;
  v.matchKey=options.matchKey;v.seat=seat;
  v.photo=v.shared.photo;
  const blend=v.motion&&v.blendMs?clamp((t-v.updated)/v.blendMs,0,1):1;
  const anim=v.motion&&!doc.hidden?t:0;
  viewport(v,w,h,scene,seat,preview,blend,dt,reset);
  const head=preview?null:currentHead(v.actors.get(seat),scene,blend);
  const nearest=nearestStar(v.bonuses,head);
  const cam=v.camera,z=v.zoom,dpr=Math.min(doc.defaultView?.devicePixelRatio||1,2);
  const pixelW=Math.max(1,Math.round(w*dpr)),pixelH=Math.max(1,Math.round(h*dpr));
  if(canvas.width!==pixelW)canvas.width=pixelW;
  if(canvas.height!==pixelH)canvas.height=pixelH;
  const ctx=canvas.getContext("2d",{alpha:false});
  ctx.setTransform(pixelW/w,0,0,pixelH/h,0,0);
  backdrop(ctx,v,scene,w,h);
  ctx.save();
  ctx.scale(z,z);ctx.translate(-cam.left,-cam.top);ctx.lineCap="round";ctx.lineJoin="round";
  border(ctx,scene,cam);
  motes(ctx,cam,anim);drawFood(ctx,scene,v,anim,onScreen(v,nearest)?nearest:null,t);
  for(let pass=0;pass<2;pass++){
    for(const actor of v.actors.values()){
      const id=actor.id,player=id==="p1"||id==="p2";
      if(Number(player)!==pass)continue;
      if(actor.scene!==scene||!actor.current.alive||!actor.current.body.length||
         actor.maxX<cam.left-2||actor.minX>cam.left+cam.width+2||actor.maxY<cam.top-2||actor.minY>cam.top+cam.height+2){
        actor.used=0;continue;
      }
      if(actor.current.body.length>=LONG_BODY)drawLongSnake(ctx,actor,v,canvas,blend,anim);
      else {buildSpine(actor,blend,preview,anim);drawSnake(ctx,actor,anim,preview);}
    }
  }
  ctx.restore();
  for(const actor of v.actors.values()){
    if(!actor.used)continue;
    if(!preview)shield(ctx,v,actor);
    const badge=label(ctx,v,actor,seat,preview);
    if(!preview)pickupFeedback(ctx,v,actor,seat,t,badge);
  }
  if(!preview){
    const friendId=seat==="p1"?"p2":"p1",friend=v.actors.get(friendId);
    const layout=guideLayout(v,canvas,scene,friend?.scene===scene);
    drawEdgeGuides(ctx,v,layout,head,nearest,currentHead(friend,scene,blend),friendId);
    minimap(ctx,v,scene,seat,layout.map);
  }
  v.drawn=true;
}
