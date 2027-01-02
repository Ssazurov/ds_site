'use strict';
const COLS = 10, ROWS = 22, HIDDEN = 2, VIEW = ROWS - HIDDEN;
const LOCK_DELAY = 0.5, MAX_RESETS = 15, DAS = 0.17, ARR = 0.05, CLEAR_TIME = 0.42, FALL_TIME = 0.16;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = id => document.getElementById(id);

// ---------- pieces (SRS rotation) ----------
const SHAPES = { I: ['0000', '1111', '0000', '0000'], O: ['11', '11'], T: ['010', '111', '000'], S: ['011', '110', '000'], Z: ['110', '011', '000'], J: ['100', '111', '000'], L: ['001', '111', '000'] };
const TINT = { I: [150, 235, 255], O: [225, 245, 255], T: [185, 170, 255], S: [140, 240, 215], Z: [255, 175, 215], J: [120, 170, 255], L: [190, 225, 255] };
const ROT = {};
for (const k in SHAPES) {
  let m = SHAPES[k].map(r => [...r].map(Number));
  ROT[k] = [];
  for (let i = 0; i < 4; i++) {
    const cells = [];
    m.forEach((r, y) => r.forEach((v, x) => v && cells.push([x, y])));
    ROT[k].push(cells);
    m = m[0].map((_, x) => m.map(r => r[x]).reverse());
  }
}
// wall kicks from the guideline tables, [x, y] with y pointing up
const KICKS = {
  '01': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]], '10': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '12': [[0,0],[1,0],[1,-1],[0,2],[1,2]], '21': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '23': [[0,0],[1,0],[1,1],[0,-2],[1,-2]], '32': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '30': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]], '03': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
};
const KICKS_I = {
  '01': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]], '10': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '12': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]], '21': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '23': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]], '32': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '30': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]], '03': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
};

// ---------- state ----------
let board, piece, queue, bag, held, canHold, score, lines, level, combo, backToBack;
let state = 'idle', gravityAcc = 0, lockTimer = 0, resets = 0, lowest = 0;
let clearing = [], clearTimer = 0, fall = [], fallTimer = 0, shards = [];
let best = 0;
try { best = +localStorage.getItem('icefallBest') || 0; } catch (e) {}

function refill() {
  while (queue.length < 5) {
    if (!bag.length) {
      bag = Object.keys(SHAPES);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [bag[i], bag[j]] = [bag[j], bag[i]]; }
    }
    queue.push(bag.pop());
  }
}
function newGame() {
  board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  queue = []; bag = []; held = null; score = 0; lines = 0; level = 1; combo = -1; backToBack = false;
  clearing = []; fall = []; fallTimer = 0; shards = [];
  refill(); spawn(); state = 'play'; canHold = true;
  $('overlay').hidden = true; hud(); drawSide();
}
const cellsOf = (p, x = p.x, y = p.y, r = p.r) => ROT[p.k][r].map(([cx, cy]) => [x + cx, y + cy]);
const fits = cells => cells.every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !board[y][x]));

function spawn(kind) {
  const k = kind || queue.shift(); refill();
  piece = { k, r: 0, x: k === 'O' ? 4 : 3, y: k === 'I' ? 0 : 1, v: [0, 1, 2, 3].map(() => Math.random() * 4 | 0) };
  gravityAcc = 0; lockTimer = 0; resets = 0; lowest = piece.y;
  if (!fits(cellsOf(piece))) return gameOver();
  if (fits(cellsOf(piece, piece.x, piece.y + 1))) piece.y++;
  drawSide();
}
const grounded = () => !fits(cellsOf(piece, piece.x, piece.y + 1));
function touched(wasGrounded) {
  if ((wasGrounded || grounded()) && resets < MAX_RESETS) { lockTimer = 0; resets++; }
}
function move(dx) {
  if (state !== 'play' || !fits(cellsOf(piece, piece.x + dx))) return false;
  const g = grounded(); piece.x += dx; touched(g); return true;
}
function rotate(dir) {
  if (state !== 'play' || piece.k === 'O') return;
  const to = (piece.r + dir + 4) % 4, table = piece.k === 'I' ? KICKS_I : KICKS;
  for (const [kx, ky] of table['' + piece.r + to]) {
    if (fits(cellsOf(piece, piece.x + kx, piece.y - ky, to))) {
      const g = grounded(); piece.x += kx; piece.y -= ky; piece.r = to; touched(g); return;
    }
  }
}
function stepDown() {
  if (grounded()) return false;
  piece.y++;
  if (piece.y > lowest) { lowest = piece.y; resets = 0; lockTimer = 0; }
  return true;
}
function softDrop() { if (state === 'play' && stepDown()) { score++; gravityAcc = 0; hud(); } }
function hardDrop() {
  if (state !== 'play') return;
  let n = 0; while (stepDown()) n++;
  score += n * 2; lock();
}
function hold() {
  if (state !== 'play' || !canHold) return;
  const k = held; held = piece.k; canHold = false;
  spawn(k || undefined); drawSide();
}
function lock() {
  const cells = cellsOf(piece);
  cells.forEach(([x, y], i) => { if (y >= 0) board[y][x] = { k: piece.k, v: piece.v[i] }; });
  if (cells.every(([, y]) => y < HIDDEN)) return gameOver();
  canHold = true;
  clearing = board.map((r, y) => r.every(Boolean) ? y : -1).filter(y => y >= 0);
  if (!clearing.length) { combo = -1; spawn(); hud(); return; }
  const n = clearing.length;
  let pts = [0, 100, 300, 500, 800][n] * level;
  if (n === 4 && backToBack) pts *= 1.5;
  backToBack = n === 4;
  combo++; pts += 50 * combo * level; score += pts;
  toast(['', 'Crack', 'Double frost', 'Triple frost', 'AVALANCHE!'][n] + (combo > 0 ? ` · combo ×${combo + 1}` : ''));
  state = 'clearing'; clearTimer = 0; hud();
}
function shatter() {
  if (calm) return;
  for (const y of clearing) for (let x = 0; x < COLS; x++) {
    const t = TINT[board[y][x].k];
    for (let i = 0; i < 4; i++) shards.push({ x: x + Math.random(), y: y - HIDDEN + Math.random(), vx: (x - 4.5) * .9 + (Math.random() - .5) * 5, vy: -2 - Math.random() * 6, a: Math.random() * 7, w: (Math.random() - .5) * 14, s: .12 + Math.random() * .25, life: .6 + Math.random() * .5, c: t });
  }
}
function collapse() {
  shatter();
  const kept = [], offs = [];
  let below = 0;
  for (let y = ROWS - 1; y >= 0; y--) {
    if (clearing.includes(y)) below++;
    else { kept.unshift(board[y]); offs.unshift(below); }
  }
  const n = clearing.length;
  board = [...Array.from({ length: n }, () => Array(COLS).fill(null)), ...kept];
  fall = [...Array(n).fill(0), ...offs]; fallTimer = FALL_TIME;
  lines += n;
  const next = Math.floor(lines / 10) + 1;
  if (next > level) { level = next; setTimeout(() => toast('Level ' + level), 500); }
  clearing = []; state = 'play'; spawn(); hud();
}
function gameOver() {
  state = 'over';
  const record = score > best;
  if (record) { best = score; try { localStorage.setItem('icefallBest', best); } catch (e) {} }
  hud();
  show(record ? 'New record!' : 'Frozen solid', `Score ${score} · lines ${lines} · level ${level}`, 'Play again');
}
function show(title, text, button) {
  $('ov-title').textContent = title; $('ov-text').textContent = text; $('start').textContent = button;
  $('overlay').hidden = false;
}
function pause() {
  if (state === 'play' || state === 'clearing') { pausedFrom = state; state = 'pause'; release(); show('Paused', 'The ice will wait.', 'Resume'); }
  else if (state === 'pause') { state = pausedFrom; $('overlay').hidden = true; }
}
let pausedFrom = 'play';
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
function hud() { $('score').textContent = score || 0; $('lines').textContent = lines || 0; $('level').textContent = level || 1; $('best').textContent = best; }
// seconds per row, the usual guideline curve: 1 s at level 1, about 0.35 s at 5, 0.06 s at 10
const rowTime = l => { const n = Math.min(l, 20) - 1; return Math.pow(0.8 - n * 0.007, n); };

// ---------- ice art ----------
const board_ = $('board'), ctx = board_.getContext('2d');
let cell = 30, tiles = {};
const dpr = Math.min(window.devicePixelRatio || 1, 2);
function rand(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function fern(c, R, x, y, ang, len, depth) { // a feather of frost: a bent stem with side needles
  if (depth < 0 || len < 2) return;
  const bend = (R() - .5) * .5;
  let px = x, py = y;
  for (let i = 1; i <= 4; i++) {
    const a = ang + bend * i / 4, nx = px + Math.cos(a) * len / 4, ny = py + Math.sin(a) * len / 4;
    c.beginPath(); c.moveTo(px, py); c.lineTo(nx, ny); c.stroke();
    if (i < 4) for (const side of [-1, 1]) fern(c, R, nx, ny, a + side * (.75 + R() * .3), len * (.42 - i * .06), depth - 1);
    px = nx; py = ny;
  }
}
function makeTile(k, v) {
  const s = Math.round(cell * dpr), cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d'), R = rand(k.charCodeAt(0) * 977 + v * 131 + 7), [r, g, b] = TINT[k], rgb = `${r},${g},${b}`;
  const body = c.createLinearGradient(0, 0, s, s);
  body.addColorStop(0, `rgba(${rgb},.78)`); body.addColorStop(.5, `rgba(${rgb},.3)`); body.addColorStop(1, `rgba(${rgb},.58)`);
  c.fillStyle = body; c.beginPath(); c.roundRect(1, 1, s - 2, s - 2, s * .14); c.fill(); c.clip();
  c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = Math.max(.7, s / 70); c.lineCap = 'round';
  const corner = [[0, 0, .8], [s, 0, 2.35], [s, s, 3.9], [0, s, 5.5]];
  const a = corner[v % 4], z = corner[(v + 2) % 4];
  fern(c, R, a[0], a[1], a[2] + (R() - .5) * .3, s * .95, 2);
  fern(c, R, z[0], z[1], z[2] + (R() - .5) * .5, s * .55, 1);
  c.fillStyle = '#fff';
  for (let i = 0; i < 7; i++) { c.globalAlpha = .3 + R() * .6; c.fillRect(R() * s, R() * s, s / 30, s / 30); }
  c.globalAlpha = 1;
  c.lineWidth = s / 16; c.strokeStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.moveTo(2, s * .82); c.lineTo(2, 2); c.lineTo(s * .82, 2); c.stroke();
  c.strokeStyle = `rgba(${rgb},.9)`; c.beginPath(); c.moveTo(s - 2, s * .18); c.lineTo(s - 2, s - 2); c.lineTo(s * .18, s - 2); c.stroke();
  return cv;
}
function buildTiles() { tiles = {}; for (const k in SHAPES) tiles[k] = [0, 1, 2, 3].map(v => makeTile(k, v)); }

// ---------- drawing ----------
const isUpright = () => matchMedia('(max-width: 600px) and (orientation: portrait)').matches;
function resize() {
  const wide = innerWidth > 600, short = innerHeight <= 500;
  const pad = $('pad').offsetHeight && !short ? $('pad').offsetHeight + 10 : 0;
  const availH = innerHeight - (short ? 20 : document.querySelector('header').offsetHeight + pad + 30);
  const upright = isUpright();
  const availW = upright ? innerWidth - 20 : innerWidth - (wide ? 290 : 152) - (short && $('pad').offsetHeight ? 200 : 0);
  cell = Math.max(10, Math.floor(Math.min((availH - (upright ? 62 : 0)) / VIEW, availW / COLS, 38)));
  board_.style.width = cell * COLS + 'px'; board_.style.height = cell * VIEW + 'px';
  board_.width = cell * COLS * dpr; board_.height = cell * VIEW * dpr;
  buildTiles(); drawSide(); snowResize();
}
const put = (c, k, v, x, y, size) => c.drawImage(tiles[k][v], x, y, size, size);
function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cell * COLS, cell * VIEW);
  ctx.strokeStyle = 'rgba(170,220,255,.08)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 1; x < COLS; x++) { ctx.moveTo(x * cell + .5, 0); ctx.lineTo(x * cell + .5, VIEW * cell); }
  for (let y = 1; y < VIEW; y++) { ctx.moveTo(0, y * cell + .5); ctx.lineTo(COLS * cell, y * cell + .5); }
  ctx.stroke();
  if (!board) return;
  const p = clearTimer / CLEAR_TIME, slide = Math.max(0, fallTimer / FALL_TIME);
  for (let y = HIDDEN; y < ROWS; y++) {
    const going = state !== 'play' && clearing.includes(y);
    for (let x = 0; x < COLS; x++) {
      const q = board[y][x]; if (!q) continue;
      const py = (y - HIDDEN - (fall[y] || 0) * slide * slide) * cell;
      if (!going) { put(ctx, q.k, q.v, x * cell, py, cell); continue; }
      // the row flashes white, then melts away from the middle outwards
      const local = Math.min(1, Math.max(0, (p - .3 - Math.abs(x - 4.5) * .07) / .35)), size = cell * (1 - local);
      ctx.globalAlpha = 1 - local;
      put(ctx, q.k, q.v, x * cell + (cell - size) / 2, py + (cell - size) / 2, size);
      ctx.fillStyle = '#fff'; ctx.globalAlpha = Math.min(1, p * 4) * (1 - local); ctx.fillRect(x * cell + (cell - size) / 2, py + (cell - size) / 2, size, size);
      ctx.globalAlpha = 1;
    }
  }
  if (piece && (state === 'play' || (state === 'pause' && pausedFrom === 'play'))) {
    let gy = piece.y; while (fits(cellsOf(piece, piece.x, gy + 1))) gy++;
    ctx.strokeStyle = `rgba(${TINT[piece.k]},.65)`; ctx.setLineDash([4, 3]);
    for (const [x, y] of cellsOf(piece, piece.x, gy)) if (y >= HIDDEN) ctx.strokeRect(x * cell + 2.5, (y - HIDDEN) * cell + 2.5, cell - 5, cell - 5);
    ctx.setLineDash([]);
    cellsOf(piece).forEach(([x, y], i) => { if (y >= HIDDEN) put(ctx, piece.k, piece.v[i], x * cell, (y - HIDDEN) * cell, cell); });
  }
  for (const s of shards) {
    ctx.save(); ctx.translate(s.x * cell, s.y * cell); ctx.rotate(s.a);
    ctx.globalAlpha = Math.min(1, s.life * 2); ctx.fillStyle = `rgb(${s.c})`;
    const d = s.s * cell; ctx.beginPath(); ctx.moveTo(0, -d); ctx.lineTo(d * .6, d * .7); ctx.lineTo(-d * .5, d * .3); ctx.fill();
    ctx.restore();
  }
}
function preview(canvas, kinds, size, row) {
  const slot = size * 4 + 2, n = Math.max(1, kinds.length);
  const w = row ? slot * n : slot, h = row ? size * 2.7 : size * 2.7 * n;
  canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  const c = canvas.getContext('2d'); c.scale(dpr, dpr);
  kinds.forEach((k, i) => {
    if (!k) return;
    const cs = ROT[k][0], xs = cs.map(a => a[0]), ys = cs.map(a => a[1]);
    const ox = (row ? i * slot : 0) + (slot - (Math.max(...xs) - Math.min(...xs) + 1) * size) / 2 - Math.min(...xs) * size;
    const oy = (row ? 0 : i * size * 2.7) + size * .35 - Math.min(...ys) * size;
    cs.forEach(([x, y], j) => put(c, k, j, ox + x * size, oy + y * size, size));
  });
}
function drawSide() {
  if (!tiles.I) return;
  const row = isUpright(), size = row ? 9 : innerWidth > 600 ? 20 : 12;
  preview($('hold'), [held], size);
  preview($('next'), queue ? queue.slice(0, 3) : [null, null, null], size, row);
}

// ---------- background snow ----------
const snow = $('snow'), sctx = snow.getContext('2d');
let flakes = [];
function snowResize() {
  snow.width = innerWidth; snow.height = innerHeight;
  flakes = Array.from({ length: Math.min(90, innerWidth / 14 | 0) }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: .6 + Math.random() * 1.8, v: 10 + Math.random() * 28 }));
}
function drawSnow(dt, t) {
  sctx.clearRect(0, 0, snow.width, snow.height); sctx.fillStyle = 'rgba(220,242,255,.6)';
  for (const f of flakes) {
    f.y += f.v * dt; f.x += Math.sin(t + f.v) * 8 * dt;
    if (f.y > snow.height) { f.y = -3; f.x = Math.random() * snow.width; }
    sctx.beginPath(); sctx.arc(f.x, f.y, f.r, 0, 7); sctx.fill();
  }
}

// ---------- loop ----------
const keys = {}; // held directions: time until the next repeat
function press(a) {
  if (a === 'left' || a === 'right') { move(a === 'left' ? -1 : 1); keys[a] = DAS; if (a === 'left') delete keys.right; else delete keys.left; }
  else if (a === 'down') { softDrop(); keys.down = ARR; }
  else if (a === 'rotate') rotate(1);
  else if (a === 'back') rotate(-1);
  else if (a === 'drop') hardDrop();
  else if (a === 'hold') hold();
  else if (a === 'pause') pause();
}
function release(a) { if (a) delete keys[a]; else for (const k in keys) delete keys[k]; }
function update(dt) {
  for (const s of shards) { s.vy += 22 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.w * dt; s.life -= dt; }
  shards = shards.filter(s => s.life > 0);
  if (fallTimer > 0) fallTimer -= dt;
  if (state === 'clearing') { clearTimer += dt; if (clearTimer >= CLEAR_TIME) { clearTimer = 0; collapse(); } return; }
  if (state !== 'play') return;
  for (const a in keys) {
    keys[a] -= dt;
    while (keys[a] <= 0) { if (a === 'down') softDrop(); else move(a === 'left' ? -1 : 1); keys[a] += ARR; }
  }
  gravityAcc += dt;
  const step = rowTime(level);
  while (gravityAcc >= step) { gravityAcc -= step; if (!stepDown()) { gravityAcc = 0; break; } }
  if (grounded()) { lockTimer += dt; if (lockTimer >= LOCK_DELAY || resets >= MAX_RESETS) lock(); }
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
  update(dt); draw();
  if (!calm) drawSnow(dt, now / 1000);
  requestAnimationFrame(frame);
}

// ---------- input ----------
const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down', ArrowUp: 'rotate', KeyW: 'rotate', KeyX: 'rotate', KeyZ: 'back', ControlLeft: 'back', Space: 'drop', KeyC: 'hold', ShiftLeft: 'hold', KeyP: 'pause', Escape: 'pause' };
addEventListener('keydown', e => {
  if (e.ctrlKey && e.code !== 'ControlLeft' || e.metaKey || e.altKey) return;
  if ((e.code === 'Enter' || e.code === 'Space') && (state === 'idle' || state === 'over' || state === 'pause')) { e.preventDefault(); if (!e.repeat) $('start').click(); return; }
  const a = MAP[e.code]; if (!a) return;
  e.preventDefault(); if (!e.repeat) press(a);
});
addEventListener('keyup', e => release(MAP[e.code] || '-'));
$('start').addEventListener('click', e => { e.currentTarget.blur(); if (state === 'pause') pause(); else newGame(); });
$('pause').addEventListener('click', e => { e.currentTarget.blur(); pause(); });
for (const b of document.querySelectorAll('#pad button')) {
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(b.dataset.a); });
  for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => release(b.dataset.a));
}
let g = null; // finger on the field
board_.addEventListener('pointerdown', e => { g = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false }; board_.setPointerCapture(e.pointerId); });
board_.addEventListener('pointermove', e => {
  if (!g) return;
  while (e.clientX - g.x >= cell) { move(1); g.x += cell; g.moved = true; }
  while (g.x - e.clientX >= cell) { move(-1); g.x -= cell; g.moved = true; }
  while (e.clientY - g.y >= cell) { if (performance.now() - g.t > 220) softDrop(); g.y += cell; g.moved = true; }
});
board_.addEventListener('pointerup', e => {
  if (!g) return;
  const dx = e.clientX - g.sx, dy = e.clientY - g.sy, quick = performance.now() - g.t < 250;
  if (quick && dy > 50 && dy > Math.abs(dx) * 1.5) hardDrop();
  else if (!g.moved && Math.hypot(dx, dy) < 12) rotate(1);
  g = null;
});
board_.addEventListener('pointercancel', () => g = null);
const autoPause = () => { release(); if (state === 'play' || state === 'clearing') pause(); };
addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
addEventListener('resize', resize);
hud(); resize(); requestAnimationFrame(frame);
