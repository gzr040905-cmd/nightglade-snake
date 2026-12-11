import { createGame, setBoost, setDirection, snapshotGame, stepGame } from './engine.mjs';
import { packTrail } from './trail-wire.mjs';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const directions = new Set(['up', 'down', 'left', 'right']);
const reconnectWindow = 23_000;
const signalMessage = '未能连接好友匹配服务，请检查网络后重新入座。';
const iceMessage = '两台设备未能建立直连。请保持页面打开，尝试其中一台切换 Wi-Fi 或移动网络，再打开同一链接。';
const fullMessage = '这张朋友桌已坐满，请等一位玩家离开后再试。';
const leftMessage = '玩家已离开。再次打开原链接即可重开朋友桌。';
const err = (status, message) => Object.assign(new Error(message), { status });
const token = () => crypto.randomUUID();
let current = null;
let namespace;

async function digest(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

async function peerId(code) {
  // The same account may host multiple games beneath different Pages project paths.
  namespace ??= digest(new URL('.', import.meta.url).href).then(bytes =>
    'coil-v1-' + Array.from(bytes.subarray(0, 8), b => b.toString(16).padStart(2, '0')).join(''));
  return (await namespace) + '-' + code;
}

async function tableCode(table) {
  const bytes = await digest(table);
  return Array.from(bytes.subarray(0, 6), b => CODE_CHARS[b & 31]).join('');
}

// Unregister listeners on success, failure, abort and timeout alike.
function until(signal, ms, onTimeout, subscribe) {
  return new Promise((resolve, reject) => {
    const clean = [];
    let done = false;
    const finish = (failure, value) => {
      if (done) return;
      done = true;
      for (const cleanup of clean) cleanup();
      if (failure) reject(failure);
      else resolve(value);
    };
    const abort = () => finish(err(499, '已取消连接。'));
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort, { once: true });
    clean.push(() => signal?.removeEventListener('abort', abort));
    const timer = setTimeout(() => finish(onTimeout()), ms);
    clean.push(() => clearTimeout(timer));
    const listen = (target, event, handler) => {
      target.on(event, handler);
      clean.push(() => target.off(event, handler));
    };
    try { subscribe(finish, listen); } catch (error) { finish(error); }
  });
}

async function openPeer(id, signal) {
  const Peer = globalThis.Peer;
  if (typeof Peer !== 'function') throw err(503, '联机组件未载入，请刷新页面后重试。');
  const peer = new Peer(id, { debug: 0, config: {
    iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }]
  } });
  try {
    await until(signal, 8_000, () => err(503, signalMessage), (finish, listen) => {
      listen(peer, 'open', () => finish(null));
      listen(peer, 'error', issue => {
        if (issue.type === 'unavailable-id') finish(err(409, '这张朋友桌已有主持人。'));
        else if (issue.type === 'browser-incompatible') finish(err(400, '这个浏览器不支持 WebRTC，请用系统浏览器打开游戏。'));
        else finish(err(503, signalMessage));
      });
    });
    // Existing data channels survive a signalling outage. Re-register the same ID.
    let retry;
    const reconnect = () => {
      if (retry || peer.destroyed || !peer.disconnected) return;
      retry = setTimeout(() => {
        retry = null;
        if (peer.destroyed || !peer.disconnected) return;
        try { peer.reconnect(); } catch {}
        reconnect();
      }, 1800);
    };
    peer.on('disconnected', reconnect);
    peer.on('error', reconnect);
    peer.on('close', () => clearTimeout(retry));
    return peer;
  } catch (error) {
    peer.destroy();
    throw error;
  }
}

function send(conn, data) {
  if (!conn?.open) return false;
  try { conn.send(data); return true; } catch { return false; }
}

function seat(room, id, secret) {
  return { code: room.code, table: room.table, mode: room.mode, seat: id, token: secret };
}

function closedFrame(room, reason) {
  return { code: room.code, mode: room.mode, phase: 'closed', players: [], countdown: 0, game: null, reason };
}

function end(room, reason, notify = true) {
  if (room.closed) return;
  room.closed = closedFrame(room, reason);
  clearInterval(room.timer);
  room.recovery?.abort();
  if (notify && room.role === 'host') send(room.conn, { kind: 'frame', state: room.closed });
  // Allow the terminal data-channel message to flush before destroying PeerJS.
  if (room.peer && !room.peer.destroyed) {
    room.peer.disconnect();
    setTimeout(() => room.peer.destroy(), 150);
  }
}

function applyInput(room, id, msg) {
  if (!room.game) return;
  if (msg.seq !== undefined) {
    if (!Number.isSafeInteger(msg.seq) || msg.seq <= room.sequence[id]) return;
    room.sequence[id] = msg.seq;
  }
  if (Number.isFinite(msg.direction) || directions.has(msg.direction)) setDirection(room.game, id, msg.direction);
  if (typeof msg.boost === 'boolean') setBoost(room.game, id, msg.boost);
}

function hostTick(room) {
  if (room.closed) return;
  const now = Date.now();
  if (room.guest && now - room.lastGuest > reconnectWindow) {
    end(room, '另一位玩家已断线。重新打开原链接可以再玩一局。');
    return;
  }
  if (room.phase === 'countdown' && now >= room.startAt) {
    room.game = createGame(now, { mode: room.mode, players: 2 });
    room.phase = 'playing';
  }
  if (room.game) {
    if (now - room.lastGuest > 2500) setBoost(room.game, 'p2', false);
    if (now - room.lastHost > 2500) setBoost(room.game, 'p1', false);
    stepGame(room.game, now);
  }
  // Simulation and broadcast use independent clocks. Backpressure drops obsolete
  // snapshots while ordered input and control messages keep their delivery guarantee.
  const period = room.phase === 'playing' ? 65 : room.phase === 'countdown' ? 220 : 700;
  if (now - room.lastFrame < period) return;
  room.lastFrame = now;
  const game = room.game ? snapshotGame(room.game, now) : null;
  room.frame = { code: room.code, mode: room.mode, phase: room.phase, players: room.guest ? ['p1', 'p2'] : ['p1'],
    countdown: room.phase === 'countdown' ? Math.max(0, Math.ceil((room.startAt - now) / 1000)) : 0, game };
  if (!room.conn?.open || room.conn.bufferSize > 0 || room.conn.dataChannel?.bufferedAmount > 128 * 1024) return;
  const state = game ? { ...room.frame, game: { ...game, snakes: game.snakes.map(packTrail) } } : room.frame;
  send(room.conn, { kind: 'frame', state });
}

function incoming(room, conn) {
  let accepted = false;
  const admissionTimer = setTimeout(() => { if (!accepted) conn.close(); }, 15_000);
  const reject = (status, message) => {
    send(conn, { kind: 'reject', status, message });
    clearTimeout(admissionTimer);
    setTimeout(() => conn.close(), 130);
  };
  conn.on('data', msg => {
    if (!msg || typeof msg !== 'object') return;
    if (!accepted) {
      if (msg.kind !== 'hello') return;
      if (room.closed) return reject(410, room.closed.reason);
      if (msg.table && msg.table !== room.table) return reject(422, '房间码与另一张桌重合，请回大厅创建新桌。');
      if (msg.token && msg.token !== room.guest) return reject(403, '旧座位已失效，请重新进入这张朋友桌。');
      if (room.guest && !msg.token) return reject(409, fullMessage);
      const previous = room.conn;
      room.guest ??= token();
      room.conn = conn;
      accepted = true;
      clearTimeout(admissionTimer);
      // A refresh owns the same seat again, with a new input sequence.
      room.sequence.p2 = -1;
      room.lastGuest = Date.now();
      if (room.game) setBoost(room.game, 'p2', false);
      if (previous && previous !== conn) {
        send(previous, { kind: 'reject', status: 409, message: '这个座位已在另一页面打开。' });
        setTimeout(() => previous.close(), 100);
      }
      if (room.phase === 'waiting') {
        room.phase = 'countdown';
        room.startAt = Date.now() + 3000;
      }
      // The credential is returned only over this guest's encrypted channel.
      send(conn, { kind: 'welcome', session: seat(room, 'p2', room.guest) });
      room.lastFrame = -Infinity;
      hostTick(room);
      return;
    }
    if (conn !== room.conn || room.closed) return;
    if (msg.kind === 'leave') { end(room, leftMessage); return; }
    if (msg.kind === 'sync') {
      room.lastGuest = Date.now();
      applyInput(room, 'p2', msg);
    }
  });
  const lost = () => {
    clearTimeout(admissionTimer);
    if (!accepted || room.conn !== conn) return;
    room.conn = null;
    if (room.game) setBoost(room.game, 'p2', false);
  };
  conn.on('close', lost);
  conn.on('error', lost);
}

function host(peer, code, table, mode) {
  const now = Date.now();
  const room = { role: 'host', peer, code, table, mode, secret: token(), guest: null, conn: null,
    phase: 'waiting', game: null, lastFrame: -Infinity, lastGuest: now, lastHost: now,
    sequence: { p1: -1, p2: -1 } };
  peer.on('connection', conn => incoming(room, conn));
  peer.on('error', event => {
    if (peer.destroyed || event.type === 'unavailable-id') end(room, '朋友桌的主持连接已失效，请重新打开原链接。');
  });
  peer.on('close', () => end(room, '房主的匹配连接已关闭，请重新打开原链接。'));
  hostTick(room);
  room.timer = setInterval(() => hostTick(room), 33);
  return room;
}

async function attach(room, secret, signal) {
  const conn = room.peer.connect(room.target, { label: 'coil-v1', reliable: true, serialization: 'binary' });
  if (!conn) throw err(503, signalMessage);
  room.dialing = conn;
  // Subscribe before 'open' so the initial snapshot and the welcome stay in order.
  conn.on('data', msg => {
    if (conn !== room.conn || room.closed || !msg) return;
    if (msg.kind === 'frame' && msg.state?.code === room.code) {
      room.frame = msg.state;
      room.received = Date.now();
      if (msg.state.phase === 'closed') end(room, msg.state.reason, false);
    } else if (msg.kind === 'reject') {
      end(room, msg.message, false);
    }
  });
  try {
    return await until(signal, 13_000, () => err(504, iceMessage), (finish, listen) => {
      listen(conn, 'open', () => send(conn, { kind: 'hello', table: room.table, token: secret || '' }));
      listen(conn, 'data', msg => {
        if (room.closed || signal?.aborted) return finish(err(499, '连接已结束。'));
        if (msg?.kind === 'reject') return finish(err(msg.status, msg.message));
        if (msg?.kind !== 'welcome' || msg.session?.code !== room.code || msg.session.seat !== 'p2') return;
        room.conn = conn;
        room.secret = msg.session.token;
        room.table = msg.session.table;
        room.mode = msg.session.mode;
        room.received = Date.now();
        finish(null, msg.session);
      });
      listen(conn, 'close', () => finish(err(503, iceMessage)));
      listen(conn, 'error', () => finish(err(503, iceMessage)));
      listen(room.peer, 'error', issue => {
        if (issue.type === 'peer-unavailable') finish(err(404, '未找到在线房主，请核对房间码并让好友保持页面打开。'));
        else finish(err(503, iceMessage));
      });
    });
  } catch (error) {
    // end() leaves the channel open briefly so an explicit leave can be delivered.
    if (!room.closed) conn.close();
    throw error;
  } finally {
    if (room.dialing === conn) room.dialing = null;
  }
}

async function join(code, table, secret, signal) {
  const target = await peerId(code);
  const peer = await openPeer('coil-guest-' + token(), signal);
  const room = { role: 'guest', peer, code, table, target, received: 0, lastPing: 0, lastTry: 0, conn: null };
  try {
    const session = await attach(room, secret, signal);
    current = room;
    return session;
  } catch (error) {
    peer.destroy();
    throw error;
  }
}

function reconnectGuest(room) {
  if (room.recovery || Date.now() - room.lastTry < 900) return;
  room.lastTry = Date.now();
  room.recovery = new AbortController();
  // Losing the host ends the active match, but the bookmark can elect a new host.
  attach(room, room.secret, room.recovery.signal).catch(error => {
    if ([403, 409, 410].includes(error.status) || Date.now() - room.received > reconnectWindow) {
      end(room, '与房主的连接已结束，请重新打开同一朋友桌。', false);
    }
  }).finally(() => { room.recovery = null; });
}

async function enterTable(table, data, signal) {
  const code = await tableCode(table);
  if (data.code && data.code !== code) throw err(410, '收藏的旧座位已过期。');
  if (current && !current.closed) {
    if (current.table === table && data.token === current.secret) return seat(current, current.role === 'host' ? 'p1' : 'p2', current.secret);
    throw err(409, '请先离开当前朋友桌。');
  }
  let peer;
  try {
    peer = await openPeer(await peerId(code), signal);
  } catch (error) {
    if (error.status !== 409) throw error;
    // PeerServer registers an ID atomically. One simultaneous opener hosts; the other dials.
    return join(code, table, data.token, signal);
  }
  current = host(peer, code, table, data.mode === 'reward' ? 'reward' : 'classic');
  return seat(current, 'p1', current.secret);
}

export async function peerPost(path, data = {}, signal) {
  if (signal?.aborted) throw err(499, '已取消连接。');
  const table = /^\/api\/tables\/([a-z\d_-]{8,64})\/enter$/i.exec(path);
  if (table) return enterTable(table[1].toLowerCase(), data, signal);
  if (path === '/api/rooms') return enterTable(token().replaceAll('-', ''), data, signal);
  const route = /^\/api\/rooms\/([a-z\d]{6})\/(join|sync|leave)$/i.exec(path);
  if (!route) throw err(404, '未找到这个房间操作。');
  const code = route[1].toUpperCase(), action = route[2];
  if (action === 'join') {
    if (current && !current.closed) throw err(409, '请先离开当前朋友桌。');
    return join(code, null, '', signal);
  }
  const room = current;
  if (!room || room.code !== code) throw err(410, '房间已结束，请重新进入朋友桌。');
  if (data.token !== room.secret) throw err(403, '玩家凭据无效，请重新进入房间。');
  if (action === 'leave') {
    if (room.role === 'guest') {
      send(room.conn, { kind: 'leave' });
      if (room.dialing !== room.conn) send(room.dialing, { kind: 'leave' });
    }
    end(room, leftMessage);
    return { ok: true };
  }
  if (room.closed) return room.closed;
  if (room.role === 'host') {
    room.lastHost = Date.now();
    applyInput(room, 'p1', data);
    return room.frame;
  }
  const now = Date.now();
  if (room.conn?.open && now - room.received < 9500) {
    if (now - room.lastPing > 950 || data.direction !== undefined || data.boost !== undefined) {
      const control = { kind: 'sync' };
      if (data.seq !== undefined) control.seq = data.seq;
      if (data.direction !== undefined) control.direction = data.direction;
      if (data.boost !== undefined) control.boost = data.boost;
      if (send(room.conn, control)) room.lastPing = now;
    }
    if (room.frame) return room.frame;
    return { code, mode: room.mode, phase: 'countdown', countdown: 3, players: ['p1', 'p2'], game: null };
  }
  if (now - room.received > reconnectWindow) {
    end(room, '房主已断线，请重新打开原来的朋友桌链接。', false);
    return room.closed;
  }
  reconnectGuest(room);
  throw err(503, '与房主的连接中断，正在重新连接。');
}

// Release signalling IDs immediately when reloading a host; a refreshed guest
// can reclaim its reserved seat using the credential stored by the UI.
globalThis.addEventListener?.('pagehide', event => {
  if (!current) return;
  if (event.persisted) end(current, '页面已离开，请重新进入朋友桌。', false);
  clearInterval(current.timer);
  current.peer.destroy();
});
