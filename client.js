import { peerPost } from "./peer-room.mjs";
if ("serviceWorker" in navigator && window.isSecureContext) {
  const site = new URL("./", import.meta.url);
  navigator.serviceWorker.register(new URL("sw.js", site), {scope:site.href, updateViaCache:"none"}).catch(() => {});
}
import { drawArena, getPlayerScreenPosition, snakeColor, snakeName } from "./arena.js";
import { createGame, setBoost, setDirection, snapshotGame, stepGame } from "./engine.mjs";
import { unpackTrail } from "./trail-wire.mjs";
import { BOT_IDS } from "./world.mjs";

const byId = id => document.getElementById(id);
const arena = byId("arena");
const entry = byId("entry");
const input = byId("roomInput");
const roomPanel = byId("roomPanel");
const matchMenu = byId("matchMenu");
const rankPanel = byId("rankList").closest(".rank-panel");
const rankHome = rankPanel.parentElement;
const overlay = byId("overlay");
const errorText = byId("errorText");
const roomKey = "coil-peer-room-v1:" + new URL("./", import.meta.url).pathname;
const validTable = key => typeof key === "string" && /^[a-z0-9_-]{8,64}$/i.test(key);
const tableStorageKey = key => roomKey + "/table/" + key;
function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, "0")).join("");
}
const clientId = randomKey();
let tableTarget = null;
const directionKeys = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };
let room = null;
let soloGame = null;
let soloTimer;
let soloElapsed = 0;
let soloFrameTime = 0;
let noticeTimer;
let personalBest = 0;
let entering = false;
let state = null;
let connection = null;
let online = false;
let offlineTimer;
let leaving = false;
let audio;
let sound = false;
let animationFrame = 0;
let lastPaint = -Infinity;
let lastHud = -Infinity;
const coarsePointer = matchMedia("(pointer: coarse)");
const rankRows = new Map();
try { sound = localStorage.getItem("coil-club-sound") === "on"; } catch {}
try {
  const value = Number(localStorage.getItem("coil-longest-snake"));
  if (Number.isSafeInteger(value) && value > 0) personalBest = value;
} catch {}

function feedback(message = "") {
  errorText.textContent = message;
  if (matchMenu.open) setLabel("menuFeedback", message);
}

function collisionText(event) {
  if (event?.cause === "wall") return "撞到了花园边界";
  if (event?.cause === "body") return "撞上了" + snakeName(event.opponentId) + "的蛇身";
  if (event?.cause === "head-on") return "与" + snakeName(event.opponentId) + "迎头相撞";
  return "蛇身散开，留下了掉落果";
}

function notice(message = "") {
  clearTimeout(noticeTimer);
  setLabel("matchNotice", message);
  if (message) noticeTimer = setTimeout(() => setLabel("matchNotice", ""), 1900);
}

function rememberLength(length) {
  if (!(length > personalBest)) return;
  personalBest = length;
  try { localStorage.setItem("coil-longest-snake", String(length)); } catch {}
}

function updateMenu() {
  const me = state?.game?.snakes.find(s => s.id === playerSeat());
  const stats = me ? `本局最长  ${me.bestLength ?? me.length} 节\n击败  ${me.kills ?? 0} 条　·　得分  ${me.score}` : "等待开赛";
  setLabel("menuStats", stats);
  setLabel("matchMenuTitle", soloGame ? "单人已暂停" : "对战菜单");
  byId("menuInvite").hidden = !room;
}

function clock(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function playerSeat() { return soloGame ? "p1" : room?.seat; }
function selectedMode() {
  return document.querySelector('input[name="gameMode"]:checked')?.value === "reward" ? "reward" : "classic";
}

function paint(time = performance.now()) {
  drawArena(arena, state?.game, {seat:playerSeat(), time, matchKey:soloGame ?? room?.code});
}

function liveFrame(time) {
  animationFrame = 0;
  if (document.hidden || state?.phase !== "playing" || (!soloGame && !online) ||
      (soloGame && (matchMenu.open || byId("rulesDialog").open))) return;
  const minimumFrameMs = coarsePointer.matches ? 1000 / 30 : 1000 / 60;
  if (time - lastPaint >= minimumFrameMs - 1) {
    paint(time);
    lastPaint = time;
    if (rotationKeys.size && !soloGame) rotateFromKeys(time);
    if (!rotationKeys.size && mouseAim) steerToMouse();
  }
  animationFrame = requestAnimationFrame(liveFrame);
}

function syncCanvas() {
  if (!document.hidden && state?.phase === "playing" && (soloGame || online)) {
    if (!animationFrame) animationFrame = requestAnimationFrame(liveFrame);
  } else {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    if (!document.hidden) paint();
  }
}

function setLabel(id, value) {
  const node = byId(id);
  if (node && node.textContent !== value) node.textContent = value;
}

function flag(title = "", text = "") {
  overlay.hidden = !title;
  setLabel("overlayTitle", title);
  setLabel("overlayText", text);
}

function fillMeter(id, percent) {
  const el = byId(id);
  if (!el) return;
  const value = String(Math.min(100, Math.max(0, Math.round(percent))));
  if (el.style.width !== value + "%") {
    el.style.width = value + "%";
    el.closest('[role="progressbar"]')?.setAttribute("aria-valuenow", value);
  }
}

function renderStats(snakes, mine) {
  const bots = snakes.reduce((n,s) => n + Number(s.id.startsWith("b")), 0);
  const population = snakes.length ? (snakes.length-bots) + " 位玩家 · " + bots + " 条 NPC" : "";
  setLabel("rankPopulation", population);
  setLabel("menuRankTitle", population ? "场上排名 · " + population : "场上排名");
  setLabel("rulesNpcCount", (snakes.length ? bots : BOT_IDS.length) + " 条 NPC");
  const player = snakes.find(s => s.id === mine);
  setLabel("snakeLength", player ? (player.length ?? player.body.length) + " 节" : "—");
  const score = player?.score ?? 0;
  const stage = player?.stage ?? 1;
  const energy = Math.round(player?.energy ?? 100);
  const next = stage === 1 ? 6 : 16;
  const start = stage === 1 ? 0 : 6;
  setLabel("stageName", ["芽鳞","花冠","星辉"][stage - 1]);
  setLabel("evoText", stage >= 3 ? "已达最高形态" : `再得 ${Math.max(0, next - score)} 分进化`);
  fillMeter("evoFill", stage >= 3 ? 100 : 100 * (score - start) / (next - start));
  setLabel("energyText", energy + "%");
  fillMeter("energyFill", energy);

  const list = byId("rankList");
  if (!list) return;
  const sorted = [...snakes].sort((a,b) => b.score - a.score);
  const duelRanks = byId("duelRanks");
  const place = seat => sorted.findIndex(snake => snake.id === seat) + 1;
  const myPlace = place(mine);
  const friendPlace = place(mine === "p1" ? "p2" : "p1");
  duelRanks.hidden = !(room && online && state?.phase === "playing" && myPlace && friendPlace);
  if (!duelRanks.hidden) {
    duelRanks.dataset.seat = mine;
    setLabel("myPlace", "我第 " + myPlace);
    setLabel("friendPlace", "好友第 " + friendPlace);
  }
  const ids = new Set(sorted.map(s => s.id));
  for (const [id, row] of rankRows) {
    if (!ids.has(id)) { row.remove(); rankRows.delete(id); }
  }
  sorted.forEach((snake, index) => {
    let row = rankRows.get(snake.id);
    if (!row) {
      row = document.createElement("li");
      row.dataset.seat = snake.id;
      row.style.setProperty("--snake-color", snakeColor(snake.id));
      const name = document.createElement("span");
      const points = document.createElement("strong");
      name.className = "rank-name";
      points.className = "rank-score";
      row.append(name, points);
      rankRows.set(snake.id, row);
    }
    const isMe = snake.id === mine;
    const label = snakeName(snake.id) + (isMe ? " · 我" : "");
    row.classList.toggle("is-me", isMe);
    if (row.firstChild.textContent !== label) row.firstChild.textContent = label;
    if (row.lastChild.textContent !== String(snake.score)) row.lastChild.textContent = String(snake.score);
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
  });
}

function render() {
  const previousPhase = document.body.dataset.phase;
  const mode = soloGame ? "solo" : room ? "duo" : "lobby";
  const phase = state?.phase ?? (room ? "waiting" : "lobby");
  const mySeat = playerSeat();
  const playing = phase === "playing";
  if (phase !== previousPhase) document.body.dataset.phase = phase;
  if (document.body.dataset.mode !== mode) document.body.dataset.mode = mode;
  if (mode === "lobby") setLabel("runBest", personalBest ? `个人最长 · ${personalBest} 节` : "");
  if (matchMenu.open) updateMenu();
  entry.hidden = mode !== "lobby";
  roomPanel.hidden = !room;
  byId("soloPanel").hidden = !soloGame;
  byId("pad").hidden = !playing;
  arena.style.touchAction = playing ? "none" : "pan-y";
  setLabel("lobbyTitle", soloGame ? "单人试玩" : room?.table ? "固定朋友桌" : room ? "对战房间" : "对战大厅");
  byId("tableAction").hidden = !tableTarget || mode !== "lobby";
  byId("tableHint").hidden = !room?.table;
  setLabel("scoreOneLabel", mySeat === "p1" ? "我" : room ? "对手" : "玩家 1");
  setLabel("scoreTwoLabel", soloGame ? "NPC 最高" : mySeat === "p2" ? "我" : room ? "对手" : "玩家 2");
  setLabel("timeText", clock(playing ? state.game?.elapsedMs ?? 0 : 0));
  const matchMode = state?.game?.mode ?? state?.mode ?? room?.mode;
  setLabel("roomMode", matchMode === "reward" ? "奖励模式" : "经典模式");
  const reward = playing && state.game?.reward;
  const rewardStatus = byId("rewardStatus");
  rewardStatus.hidden = !reward;
  if (reward) {
    const empty = reward.active && !state.game.food.some(fruit => fruit.kind === "bonus");
    rewardStatus.dataset.active = String(reward.active && !empty);
    const seconds = Math.ceil(reward.remainingMs / 1000);
    const next = Number.isFinite(reward.nextWaveInMs) ? " · 下轮 " + Math.ceil(reward.nextWaveInMs / 1000) + " 秒" : "";
    setLabel("rewardStatus", empty ? "本轮已摘完" + next : (reward.active ? "限时星果 · " : "下轮星果 · ") + seconds + " 秒");
  }
  renderStats(state?.game?.snakes ?? [], mySeat);
  for (const [seat, scoreId, playerId] of [["p1", "scoreOne", "playerOne"], ["p2", "scoreTwo", "playerTwo"]]) {
    const snake = state?.game?.snakes.find(s => s.id === seat);
    const mine = mySeat === seat;
    const score = soloGame && seat === "p2"
      ? Math.max(0, ...state.game.snakes.filter(s => s.id.startsWith("b")).map(s => s.score))
      : snake?.score ?? 0;
    setLabel(scoreId, String(score));
    byId(playerId)?.classList.toggle("is-me", mine);
    const present = mine || state?.players?.includes(seat);
    setLabel(seat + "Status", snake ? (snake.alive ? "在场" : "重生中") : (present ? "已入座" : "等待中"));
  }
  if (mode === "lobby") {
    flag();
    setLabel("statusLabel", "预览模式");
    syncCanvas();
    return;
  }
  if (room) {
    setLabel("codeText", room.code);
    setLabel("seatText", room.seat === "p1" ? "你是玩家 1" : "你是玩家 2");
    const labels = {waiting:"等待对手", countdown:"开赛倒计时", playing:"对战中"};
    setLabel("statusLabel", online ? labels[phase] || "连接房间" : "正在连接");
  } else setLabel("statusLabel", "单人试玩");
  if (room && !online && state) flag("连接中断", "正在重新加入房间…");
  else if (phase === "countdown") flag(String(state.countdown), "准备出发");
  else if (playing && !state.game?.snakes.find(s => s.id === mySeat)?.alive) {
    const me = state.game.snakes.find(s => s.id === mySeat);
    const seconds = Math.ceil((me?.respawnInMs ?? 1500) / 100) / 10;
    flag(collisionText(me?.lastDeath), `${seconds.toFixed(1)} 秒后重生`);
  } else flag();
  syncCanvas();
  const gamePhases = ["countdown", "playing"];
  if (gamePhases.includes(phase) && !gamePhases.includes(previousPhase) &&
      window.matchMedia("(pointer: coarse), (max-width: 700px)").matches) {
    const session = soloGame ?? room;
    requestAnimationFrame(() => {
      if ((soloGame ?? room) === session) (arena.closest(".arena-column") ?? arena).scrollIntoView({block:"start", behavior:"instant"});
    });
  }
}

function updateSound() {
  byId("sound").setAttribute("aria-pressed", String(sound));
  byId("soundLabel").textContent = sound ? "音效开" : "音效关";
}
function unlockAudio() {
  if (!sound) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    audio ??= new Audio();
    if (audio.state === "suspended") audio.resume().catch(() => {});
  } catch {}
}
function tone(frequency, duration = 0.08, delay = 0) {
  if (!sound || audio?.state !== "running") return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const at = audio.currentTime + delay;
  osc.type = "triangle";
  osc.frequency.setValueAtTime(frequency, at);
  gain.gain.setValueAtTime(0.001, at);
  gain.gain.exponentialRampToValueAtTime(0.065, at + 0.009);
  gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + duration);
}
byId("sound").addEventListener("click", () => {
  sound = !sound;
  updateSound();
  try { localStorage.setItem("coil-club-sound", sound ? "on" : "off"); } catch {}
  unlockAudio();
  tone(540);
});
updateSound();

async function post(path, data = {}, signal, timeoutMs = 25000) {
  if (!navigator.onLine && (path.endsWith("/enter") || path.endsWith("/join"))) {
    throw Object.assign(new Error("当前离线，可以先单人试玩。联网后再和好友入座。"), {status:503});
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, {once:true});
  const timeout = setTimeout(abort, timeoutMs);
  try {
    return await peerPost(path, data, controller.signal);
  } catch (error) {
    if (error.status) throw error;
    const message = "未能与另一台设备建立连接，请确认两人都打开了游戏，也可以换一个网络再试。";
    throw Object.assign(new Error(message), {status:503});
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
function pathFor(action, session = room) { return "/api/rooms/" + session.code + "/" + action; }
function savedRoom(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved && /^[A-Z0-9]{6}$/.test(saved.code) && ["p1","p2"].includes(saved.seat) && typeof saved.token === "string") return saved;
  } catch {}
  return null;
}
function storeRoom(session) {
  try {
    if (session) {
      const data = JSON.stringify(session);
      sessionStorage.setItem(roomKey, data);
      if (session.table) sessionStorage.setItem(tableStorageKey(session.table), data);
    }
    else sessionStorage.removeItem(roomKey);
  } catch {}
}
function clearRoom(message, forgetTable = true) {
  clearTimeout(offlineTimer);
  notice();
  if (matchMenu.open) matchMenu.close();
  releaseControls(false);
  if (connection) {
    connection.controller.abort();
    clearTimeout(connection.timer);
  }
  if (leaving && room?.table) removeTableAddress();
  if (room?.table && forgetTable) {
    try { sessionStorage.removeItem(tableStorageKey(room.table)); } catch {}
  }
  connection = room = state = null;
  online = leaving = false;
  storeRoom(null);
  if (byId("leaveDialog").open) byId("leaveDialog").close();
  feedback(message);
  render();
}

function disconnected() {
  if (!room) return;
  online = false;
  releaseControls(false);
  clearTimeout(offlineTimer);
  offlineTimer = setTimeout(() => clearRoom("连接超时。网络恢复后可以重新入座。", false), 28000);
  render();
}

function receive(data, session) {
  if (room !== session || data.code !== room.code) return;
  if (data.phase === "closed" || data.phase === "finished") {
    clearRoom(leaving ? "已离开房间" : data.reason || "房间已关闭");
    return;
  }
  if (online && data === state) return;
  clearTimeout(offlineTimer);
  const reconnected = !online && data.phase === "playing";
  online = true;
  if (data.game) data.game.snakes = data.game.snakes.map(unpackTrail);
  displayState(data, room.seat);
  if (reconnected) sendControl({boost:false});
}

function displayState(data, seat) {
  const old = state;
  state = data;
  const mine = data.game?.snakes.find(s => s.id === seat);
  if (mine) rememberLength(mine.bestLength ?? mine.length);
  if (state.phase === "countdown" && old?.countdown !== state.countdown) tone(360);
  else if (state.phase === "playing" && old?.phase === "countdown") tone(720, .15);
  else if (state.phase === "playing" && old?.game) {
    const previous = old.game.snakes.find(s => s.id === seat);
    const current = mine;
    if (!current) return;
    if (previous && current.kills > previous.kills) {
      const victim = data.game.snakes.find(s => s.lastDeath?.opponentId === seat &&
        s.deathId > (old.game.snakes.find(p => p.id === s.id)?.deathId ?? 0));
      notice(victim ? "击败了" + snakeName(victim.id) : "击败对手");
    } else if (previous && current.stage > previous.stage && current.alive) {
      notice("进化为" + ["芽鳞", "花冠", "星辉"][current.stage - 1]);
    }
    if (previous?.alive && !current.alive) {
      for (const source of [...boostSources]) boostState(source, false);
      tone(100, .16);
    }
    else if (previous && !previous.alive && current?.alive) {
      if (current.shieldMs > 0) notice("已重生 · 护盾生效");
      sentAngle = null;
      if (stick && Number.isFinite(stick.angle)) steer(stick.angle);
      else if (keyboardDirections.size) steerFromKeys();
    }
    else if (current?.stage > previous?.stage) { tone(698, .15); tone(1047, .22, .08); }
    else if (current?.score > previous?.score) tone(800);
  }
  const now = performance.now();
  if (state.phase !== "playing" || old?.phase !== state.phase || now - lastHud >= 75) {
    lastHud = now;
    render();
  }
}

function startSolo() {
  if (entering || room || soloGame) return;
  removeTableAddress();
  input.blur();
  unlockAudio();
  feedback();
  soloFrameTime = performance.now();
  soloElapsed = 0;
  const game = createGame(soloElapsed, {players:1, mode:selectedMode()});
  soloGame = game;
  displayState({phase:"playing", game:snapshotGame(game, soloElapsed)}, "p1");
  soloTimer = window.setInterval(() => {
    const tick = performance.now();
    const delta = Math.min(250, tick - soloFrameTime);
    soloFrameTime = tick;
    if (document.hidden || matchMenu.open || byId("rulesDialog").open) return;
    soloElapsed += delta;
    if (rotationKeys.size) rotateFromKeys(tick);
    stepGame(game, soloElapsed);
    displayState({phase:"playing", game:snapshotGame(game, soloElapsed)}, "p1");
  }, 1000 / 30);
}

function endSolo() {
  if (!soloGame) return;
  releaseControls();
  notice();
  if (matchMenu.open) matchMenu.close();
  clearInterval(soloTimer);
  soloGame = state = null;
  feedback("已结束试玩");
  render();
}
byId("solo").addEventListener("click", startSolo);
byId("endSolo").addEventListener("click", endSolo);

// Serialize all room traffic. While a request is in flight, keep only the newest input.
function scheduleSync(link, delay) {
  if (link !== connection || link.busy || leaving) return;
  const due = performance.now() + Math.max(0, delay);
  if (link.timer && link.due <= due) return;
  clearTimeout(link.timer);
  link.due = due;
  link.timer = setTimeout(() => {
    link.timer = 0;
    link.request = syncRoom(link);
  }, Math.max(0, due - performance.now()));
}

async function syncRoom(link) {
  if (link !== connection || link.busy) return;
  link.busy = true;
  link.started = performance.now();
  const control = link.pending;
  link.pending = null;
  try {
    const data = await post(pathFor("sync", link.session), {
      token:link.session.token, client:clientId, compact:true, ...control
    }, link.controller.signal, 6500);
    if (link !== connection) return;
    link.failures = 0;
    receive(data, link.session);
  } catch (error) {
    if (link !== connection) return;
    if ([403,404,409,410].includes(error.status)) {
      clearRoom(error.message);
      return;
    }
    link.failures++;
    if (online) disconnected();
    // Don't resume a held boost after a lost acknowledgement.
    link.pending = {seq:++sequence, boost:false};
  } finally {
    link.busy = false;
  }
  if (connection !== link) return;
  const elapsed = performance.now() - link.started;
  let period = state?.phase === "playing" ? 66 : state?.phase === "countdown" ? 320 : 850;
  if (document.hidden) period = 4000;
  if (link.pending) period = INPUT_SYNC_MS;
  const delay = link.failures ? Math.min(2500, 350 * 2 ** Math.min(3, link.failures - 1)) : Math.max(0, period - elapsed);
  scheduleSync(link, delay);
}

function enter(session) {
  input.blur();
  room = session;
  connection = {session, controller:new AbortController(), busy:false, timer:0, due:0, started:-Infinity, failures:0, pending:null};
  storeRoom(session);
  feedback();
  disconnected();
  scheduleSync(connection, 0);
}

function setEntering(value) {
  entering = value;
  for (const id of ["create","join","solo","tableAction"]) byId(id).disabled = value;
}

function tableAddress(key, mode) {
  const link = new URL(location.pathname, location.origin);
  link.searchParams.set("table", key);
  if (mode === "reward") link.searchParams.set("mode", "reward");
  return link;
}

function removeTableAddress() {
  const link = new URL(location.href);
  if (link.searchParams.has("table")) {
    link.searchParams.delete("table");
    history.replaceState(history.state, "", link);
  }
}

async function enterTable(key, mode) {
  if (room || soloGame || entering) return;
  unlockAudio();
  setEntering(true);
  tableTarget = key;
  feedback("正在进入朋友桌…");
  const path = "/api/tables/" + encodeURIComponent(key) + "/enter";
  const saved = savedRoom(tableStorageKey(key));
  try {
    let seat;
    if (saved?.table === key) {
      try {
        seat = await post(path, {mode, code:saved.code, token:saved.token});
      } catch (error) {
        if (![403,404,410].includes(error.status)) throw error;
        try { sessionStorage.removeItem(tableStorageKey(key)); } catch {}
      }
    }
    seat ??= await post(path, {mode});
    const session = {...seat, table:key, mode:seat.mode ?? mode};
    history.replaceState(history.state, "", tableAddress(key, session.mode));
    enter(session);
  } catch (error) {
    render();
    feedback(error.status === 409 ? "这张朋友桌已经坐满。有人离开后，可以重新入座。" : error.message);
  } finally {
    setEntering(false);
  }
}
byId("tableAction").addEventListener("click", () => {
  if (tableTarget) void enterTable(tableTarget, selectedMode());
});
async function joinFromLobby() {
  if (room || soloGame || entering) return;
  unlockAudio();
  const code = input.value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    feedback("请输入 6 位房间码");
    input.focus();
    return;
  }
  setEntering(true);
  feedback();
  try {
    const seat = await post("/api/rooms/" + code + "/join");
    if (validTable(seat.table)) {
      tableTarget = seat.table.toLowerCase();
      history.replaceState(history.state, "", tableAddress(tableTarget, seat.mode));
      enter({...seat, table:tableTarget});
    } else {
      removeTableAddress();
      tableTarget = null;
      enter(seat);
    }
  } catch (error) {
    feedback(error.message);
  } finally {
    setEntering(false);
  }
}
byId("create").addEventListener("click", () => enterTable(randomKey(), selectedMode()));
byId("joinForm").addEventListener("submit", event => {
  event.preventDefault();
  void joinFromLobby();
});
input.addEventListener("input", () => { input.value = input.value.toUpperCase(); });

async function copyInvite() {
  const session = room;
  if (!session) return;
  const link = session.table ? tableAddress(session.table, session.mode) : new URL(location.pathname, location.origin);
  if (!session.table) {
    link.searchParams.set("room", session.code);
    if (session.mode === "reward") link.searchParams.set("mode", "reward");
  }
  let copied = false;
  try { await navigator.clipboard.writeText(link.href); copied = true; } catch {}
  if (!copied) {
    const text = document.createElement("textarea");
    text.value = link.href;
    text.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.append(text);
    text.select();
    try { copied = document.execCommand("copy"); } catch {}
    text.remove();
    byId("copyInvite").focus();
  }
  if (room === session) feedback(copied ? "邀请链接已复制，发给好友即可。" : "请复制邀请链接 " + link.href);
}
byId("copyInvite").addEventListener("click", copyInvite);
byId("matchInfo").addEventListener("click", () => {
  if (!room && !soloGame) return;
  releaseControls();
  updateMenu();
  setLabel("menuFeedback", "");
  byId("menuRankSlot").append(rankPanel);
  matchMenu.showModal();
});
matchMenu.addEventListener("close", () => {
  rankHome.prepend(rankPanel);
});
byId("resumeMatch").addEventListener("click", () => matchMenu.close());
byId("menuInvite").addEventListener("click", copyInvite);
byId("menuExit").addEventListener("click", () => {
  matchMenu.close();
  if (soloGame) endSolo();
  else if (room) byId("leaveDialog").showModal();
});
for (const dialog of [matchMenu, byId("rulesDialog")]) {
  dialog.addEventListener("close", () => {
    soloFrameTime = performance.now();
    syncCanvas();
  });
}
byId("help").addEventListener("click", () => { releaseControls(); byId("rulesDialog").showModal(); });
byId("closeRules").addEventListener("click", event => {
  event.preventDefault();
  byId("rulesDialog").close();
});
byId("leave").addEventListener("click", () => { releaseControls(); byId("leaveDialog").showModal(); });
byId("cancelLeave").addEventListener("click", () => byId("leaveDialog").close());
byId("confirmLeave").addEventListener("click", async () => {
  const session = room;
  if (!session || leaving) return;
  leaving = true;
  byId("confirmLeave").disabled = true;
  const link = connection;
  clearTimeout(link.timer);
  link.timer = 0;
  try {
    await link.request;
    if (room === session) await post(pathFor("leave"), {token:session.token});
  }
  catch (error) {
    if (room !== session) return;
    if (![403,404,410].includes(error.status)) {
      byId("leaveDialog").close();
      feedback(error.message);
      leaving = false;
      scheduleSync(link, 0);
      return;
    }
  } finally { leaving = false; byId("confirmLeave").disabled = false; }
  if (room === session) {
    if (session.table) removeTableAddress();
    clearRoom("已离开房间");
  }
});
const INTERVAL = 1000 / 30;
const INPUT_SYNC_MS = 33;
const keyboardDirections = new Map();
const rotationKeys = new Set();
let rotationAngle = 0;
let lastRotation = 0;
const boostSources = new Set();
const joystick = byId("joystick");
const knob = byId("stickKnob");
const boostButtons = [byId("boost"), byId("boostKey")].filter(Boolean);
let mouseAim = null;
let stick = null;
let drag = null;
let pendingAngle = null;
let sentAngle = null;
let turnTimer = 0;
let lastTurn = -Infinity;
let sequence = 0;

function canSteer() {
  return state?.phase === "playing" && (soloGame || online) && !document.hidden &&
    !matchMenu.open && !byId("rulesDialog").open && !byId("leaveDialog").open;
}

function sendControl(change) {
  if (state?.phase !== "playing") return;
  if (soloGame) {
    if (change.direction !== undefined) setDirection(soloGame, "p1", change.direction);
    if (change.boost !== undefined) setBoost(soloGame, "p1", change.boost);
    return;
  }
  if (!room || !online) return;
  // A newer packet is a complete input state so delayed HTTP packets can be discarded.
  const data = {boost:boostSources.size > 0, seq:++sequence, ...change};
  if (data.direction === undefined && sentAngle !== null) data.direction = sentAngle;
  const link = connection;
  if (!link) return;
  link.pending = {...link.pending, ...data};
  scheduleSync(link, Math.max(0, INPUT_SYNC_MS - (performance.now() - link.started)));
}

function flushTurn() {
  clearTimeout(turnTimer);
  turnTimer = 0;
  if (pendingAngle === null || !canSteer()) return;
  sentAngle = pendingAngle;
  pendingAngle = null;
  lastTurn = performance.now();
  sendControl({direction:sentAngle});
}

function steer(angle) {
  if (!canSteer() || !Number.isFinite(angle)) return;
  // Compare across the -pi/pi seam without snapping to compass directions.
  if (sentAngle !== null && Math.abs(Math.atan2(Math.sin(angle - sentAngle), Math.cos(angle - sentAngle))) < 0.012) {
    pendingAngle = null;
    return;
  }
  pendingAngle = angle;
  const wait = INTERVAL - (performance.now() - lastTurn);
  if (soloGame || wait <= 0) flushTurn();
  else if (!turnTimer) turnTimer = window.setTimeout(flushTurn, wait);
}

function boostState(source, held) {
  if (held && !canSteer()) return;
  const before = boostSources.size > 0;
  if (held) boostSources.add(source);
  else boostSources.delete(source);
  const after = boostSources.size > 0;
  if (before === after) return;
  for (const button of boostButtons) {
    button.classList.toggle("is-held", after);
    button.setAttribute("aria-pressed", String(after));
  }
  sendControl({boost:after});
}

function centerStick() {
  stick = null;
  if (knob) knob.style.translate = "0px 0px";
  joystick?.classList.remove("is-active");
}

function releaseControls(notify = true) {
  const wasBoosting = boostSources.size > 0;
  boostSources.clear();
  keyboardDirections.clear();
  rotationKeys.clear();
  centerStick();
  mouseAim = drag = pendingAngle = sentAngle = null;
  clearTimeout(turnTimer);
  turnTimer = 0;
  lastTurn = -Infinity;
  for (const button of boostButtons) {
    button.classList.remove("is-held");
    button.setAttribute("aria-pressed", "false");
  }
  if (notify && wasBoosting) sendControl({boost:false});
}

function steerFromKeys() {
  const dirs = new Set(keyboardDirections.values());
  const x = Number(dirs.has("right")) - Number(dirs.has("left"));
  const y = Number(dirs.has("down")) - Number(dirs.has("up"));
  if (x || y) {
    rotationAngle = Math.atan2(y, x);
    steer(rotationAngle);
  }
}

function rotateFromKeys(time) {
  const seconds = Math.min(.25, Math.max(0, (time - lastRotation) / 1000));
  lastRotation = time;
  const sign = Number(rotationKeys.has("e")) - Number(rotationKeys.has("q"));
  if (!sign || !seconds) return;
  const next = rotationAngle + sign * 1.9 * seconds;
  rotationAngle = Math.atan2(Math.sin(next), Math.cos(next));
  steer(rotationAngle);
}

window.addEventListener("keydown", event => {
  if (!canSteer() || event.ctrlKey || event.metaKey || event.altKey || event.target.isContentEditable ||
      event.target.matches?.("input,textarea,select")) return;
  const key = event.code || event.key;
  const letter = event.key.toLowerCase();
  if (letter === "q" || letter === "e") {
    event.preventDefault();
    if (event.repeat) return;
    const now = performance.now();
    if (rotationKeys.size) rotateFromKeys(now);
    else {
      lastRotation = now;
      rotationAngle = state.game?.snakes.find(s => s.id === playerSeat())?.angle ?? sentAngle ?? 0;
    }
    unlockAudio();
    mouseAim = null;
    rotationKeys.add(letter);
    return;
  }
  if (key === "Space" || event.key === " " || (key === "Enter" && boostButtons.includes(event.target))) {
    const action = event.target.closest?.("button,a");
    if (action && !boostButtons.includes(action)) return;
    event.preventDefault();
    if (!event.repeat) { unlockAudio(); boostState("key:" + key, true); }
    return;
  }
  const direction = directionKeys[event.key] || directionKeys[event.key.toLowerCase()];
  if (!direction) return;
  event.preventDefault();
  if (!event.repeat) {
    mouseAim = null;
    unlockAudio();
    keyboardDirections.set(key, direction);
    steerFromKeys();
  }
});
window.addEventListener("keyup", event => {
  const key = event.code || event.key;
  const letter = event.key.toLowerCase();
  if (rotationKeys.has(letter)) {
    rotateFromKeys(performance.now());
    rotationKeys.delete(letter);
  }
  boostState("key:" + key, false);
  if (keyboardDirections.delete(key)) steerFromKeys();
});

function moveStick(event) {
  if (stick?.id !== event.pointerId) return;
  const dx = event.clientX - stick.x, dy = event.clientY - stick.y;
  const distance = Math.hypot(dx, dy);
  const factor = Math.min(1, stick.travel / (distance || 1));
  knob.style.translate = (dx * factor).toFixed(1) + "px " + (dy * factor).toFixed(1) + "px";
  if (distance >= stick.deadZone) {
    stick.angle = Math.atan2(dy, dx);
    steer(stick.angle);
  } else stick.angle = null;
}
if (joystick && knob) {
  joystick.style.touchAction = "none";
  joystick.addEventListener("pointerdown", event => {
    if (!canSteer() || stick || drag || event.button !== 0) return;
    unlockAudio();
    mouseAim = null;
    const bounds = joystick.getBoundingClientRect();
    const radius = Math.min(bounds.width, bounds.height) / 2;
    const knobRadius = knob.offsetWidth / 2;
    stick = {id:event.pointerId, x:bounds.left + bounds.width / 2, y:bounds.top + bounds.height / 2,
      travel:Math.max(1, radius - knobRadius - 2), deadZone:Math.max(4, radius * .12)};
    joystick.setPointerCapture(event.pointerId);
    joystick.classList.add("is-active");
    moveStick(event);
  });
  joystick.addEventListener("pointermove", moveStick);
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    joystick.addEventListener(type, event => { if (stick?.id === event.pointerId) centerStick(); });
  }
}

for (const button of boostButtons) {
  button.style.touchAction = "none";
  button.setAttribute("aria-pressed","false");
  button.addEventListener("pointerdown", event => {
    if (!canSteer() || event.button !== 0) return;
    unlockAudio();
    button.setPointerCapture(event.pointerId);
    boostState("pointer:" + event.pointerId, true);
  });
  button.addEventListener("lostpointercapture", event => boostState("pointer:" + event.pointerId, false));
}
for (const type of ["pointerup","pointercancel"]) {
  window.addEventListener(type, event => boostState("pointer:" + event.pointerId, false), true);
}

function steerToMouse() {
  if (!mouseAim || rotationKeys.size || !canSteer()) return;
  const head = getPlayerScreenPosition(arena, playerSeat());
  if (!head) return;
  const dx = mouseAim.x - head.x, dy = mouseAim.y - head.y;
  if (Math.hypot(dx, dy) >= 5) steer(Math.atan2(dy, dx));
}
function moveArenaPointer(event) {
  if (!canSteer()) return;
  if (event.pointerType === "mouse") {
    mouseAim = {x:event.clientX, y:event.clientY};
    steerToMouse();
  } else if (drag?.id === event.pointerId) {
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) < 5) return;
    steer(Math.atan2(dy, dx));
    drag.x = event.clientX;
    drag.y = event.clientY;
  }
}
arena.addEventListener("pointerdown", event => {
  if (!canSteer() || event.button !== 0) return;
  unlockAudio();
  if (event.pointerType === "mouse") { moveArenaPointer(event); return; }
  if (drag || stick) return;
  mouseAim = null;
  drag = {id:event.pointerId, x:event.clientX, y:event.clientY};
  arena.setPointerCapture(event.pointerId);
});
arena.addEventListener("pointermove", moveArenaPointer);
arena.addEventListener("pointerleave", event => { if (event.pointerType === "mouse") mouseAim = null; });
arena.addEventListener("pointerup", event => {
  if (drag?.id === event.pointerId) { moveArenaPointer(event); drag = null; }
});
for (const type of ["pointercancel","lostpointercapture"]) {
  arena.addEventListener(type, event => { if (drag?.id === event.pointerId) drag = null; });
}
window.addEventListener("blur", () => releaseControls());
window.addEventListener("pagehide", () => releaseControls());
document.addEventListener("visibilitychange", () => {
  soloFrameTime = performance.now();
  if (document.hidden) releaseControls();
  if (connection) scheduleSync(connection, 0);
  syncCanvas();
});

const entryUrl = new URL(location.href);
if (entryUrl.searchParams.get("mode") === "reward") {
  document.querySelector('input[name="gameMode"][value="reward"]').checked = true;
}
const invitation = entryUrl.searchParams.get("room")?.trim().toUpperCase();
const hasInvitation = invitation && /^[A-Z0-9]{6}$/.test(invitation);
if (hasInvitation) input.value = invitation;
setEntering(false);
const tableParam = entryUrl.searchParams.get("table");
const requestedSolo = entryUrl.searchParams.get("play") === "solo";
if (requestedSolo) {
  entryUrl.searchParams.delete("play");
  history.replaceState(history.state, "", entryUrl);
}
const saved = savedRoom(roomKey);
if (tableParam !== null) {
  render();
  if (validTable(tableParam)) void enterTable(tableParam.toLowerCase(), selectedMode());
  else feedback("朋友桌链接无效，请重新打开好友分享的完整链接。");
} else if (requestedSolo && !hasInvitation) startSolo();
else if (saved && !saved.table && (!hasInvitation || saved.code === invitation)) enter(saved);
else render();
if (window.ResizeObserver) new ResizeObserver(() => paint()).observe(arena);
else window.addEventListener("resize", () => paint());
