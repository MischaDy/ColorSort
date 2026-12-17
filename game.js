"use strict";

const CAPACITY = 4;
const NUM_COLORS = 6;
const NUM_STACKS = 8;
const EMPTY_START_CHANCE = 0.12; // chance that a level starts with one empty stack
const SECRET_CHANCE = 0.4; // chance that a (non-top) block starts as a secret block

// Color + glyph (glyph helps distinguish colors without relying on color vision alone).
const COLORS = [
  { bg: "#e5484d", glyph: "●" },
  { bg: "#3e8ef7", glyph: "■" },
  { bg: "#46c35f", glyph: "▲" },
  { bg: "#f5c33b", glyph: "◆" },
  { bg: "#a35ee8", glyph: "★" },
  { bg: "#ff8c42", glyph: "✚" },
];

// A state is an array of strings; each string is one stack, bottom -> top, one char per color ("0".."5").

/* ---------- Game logic ---------- */

// Returns the new state after moving from stack i to stack j, or null if the move is illegal.
function applyMove(state, i, j) {
  if (i === j) return null;
  const src = state[i], dst = state[j];
  if (!src || dst.length >= CAPACITY) return null;
  const c = src[src.length - 1];
  if (dst && dst[dst.length - 1] !== c) return null;

  let run = 0;
  while (run < src.length && src[src.length - 1 - run] === c) run++;
  const m = Math.min(run, CAPACITY - dst.length);

  const next = state.slice();
  next[i] = src.slice(0, src.length - m);
  next[j] = dst + c.repeat(m);
  return next;
}

function isStackDone(s) {
  return s.length === CAPACITY && s === s[0].repeat(CAPACITY);
}

function isSolved(state) {
  return state.every(s => s === "" || isStackDone(s));
}

/* ---------- Level generation (seeded + verified solvable) ---------- */

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Depth-first search with a node limit.
// Returns the list of moves [[from, to], ...] leading to a solved state, or null if none was found.
function solve(start, nodeLimit = 200000) {
  const key = st => st.slice().sort().join("|");
  const seen = new Set([key(start)]);
  const stack = [{ st: start, parent: null, move: null }];
  let nodes = 0;
  while (stack.length) {
    const node = stack.pop();
    const st = node.st;
    if (isSolved(st)) {
      const path = [];
      for (let n = node; n.parent; n = n.parent) path.push(n.move);
      return path.reverse();
    }
    if (++nodes > nodeLimit) return null;

    const cand = [];
    for (let i = 0; i < st.length; i++) {
      const src = st[i];
      if (!src || isStackDone(src)) continue;
      const uniform = src === src[0].repeat(src.length);
      for (let j = 0; j < st.length; j++) {
        if (uniform && st[j] === "") continue; // pointless: just relocates a uniform stack
        const nx = applyMove(st, i, j);
        if (!nx) continue;
        const k = key(nx);
        if (seen.has(k)) continue;
        seen.add(k);
        // Moves that finish a stack or join same colors are explored first (pushed last).
        const pri = (st[j] === "" ? 0 : 1) + (isStackDone(nx[j]) ? 2 : 0);
        cand.push({ pri, node: { st: nx, parent: node, move: [i, j] } });
      }
    }
    cand.sort((a, b) => a.pri - b.pri);
    for (const c of cand) stack.push(c.node);
  }
  return null;
}

// Stack heights for the start: 24 blocks spread over 8 stacks (2..4 each, never exactly 1),
// and only rarely one empty stack.
function randomHeights(rnd) {
  const h = Array(NUM_STACKS).fill(3);
  for (let n = 0; n < 60; n++) {
    const a = Math.floor(rnd() * NUM_STACKS);
    const b = Math.floor(rnd() * NUM_STACKS);
    if (a !== b && h[a] > 2 && h[b] < CAPACITY) { h[a]--; h[b]++; }
  }
  if (rnd() < EMPTY_START_CHANCE) {
    const e = Math.floor(rnd() * NUM_STACKS);
    let left = h[e];
    h[e] = 0;
    while (left > 0) {
      const t = Math.floor(rnd() * NUM_STACKS);
      if (t !== e && h[t] < CAPACITY) { h[t]++; left--; }
    }
  }
  return h;
}

function generateLevel(level) {
  for (let attempt = 0; ; attempt++) {
    const rnd = mulberry32(level * 7919 + attempt * 104729 + 1);

    const blocks = [];
    for (let c = 0; c < NUM_COLORS; c++) for (let k = 0; k < CAPACITY; k++) blocks.push(String(c));
    shuffle(blocks, rnd);

    const heights = randomHeights(rnd);
    const state = [];
    let p = 0;
    for (const h of heights) {
      state.push(blocks.slice(p, p + h).join(""));
      p += h;
    }

    if (state.some(isStackDone)) continue; // don't start with finished stacks
    const solution = solve(state);
    if (!solution) continue;

    // Secret blocks: random, then reveal what is on top (plus same-colored neighbours below).
    const hidden = state.map(s => [...s].map(() => rnd() < SECRET_CHANCE));
    state.forEach((s, i) => {
      for (let k = s.length - 1; k >= 0 && s[k] === s[s.length - 1]; k--) hidden[i][k] = false;
    });
    return { state, solution, hidden };
  }
}

/* ---------- UI ---------- */

const boardEl = document.getElementById("board");
const levelEl = document.getElementById("level");
const undoBtn = document.getElementById("undo");
const restartBtn = document.getElementById("restart");
const solveBtn = document.getElementById("solve");
const winEl = document.getElementById("win");
const nextBtn = document.getElementById("next");
const fxEl = document.getElementById("fx");

let level = 1;
let initial = [];
let state = [];
let history = []; // unlimited undo: { prev, from, to, m }
let selected = null;
let pending = []; // per stack: number of block animations currently flying from/to it
let epoch = 0; // incremented whenever the board is rebuilt (stale animation callbacks are ignored)
let stackEls = [];
let winTimer = null;
let solution = []; // moves from the initial state to the goal
let initialHidden = []; // per stack, per block: true = secret at the start of the level
let autoplay = false; // true while "Show solution" is running
let cancelAuto = false;

const sleep = ms => new Promise(r => setTimeout(r, ms));

function paintBlock(b) {
  const col = COLORS[Number(b.dataset.color)];
  b.style.background = col.bg;
  b.textContent = col.glyph;
}

// `secret` blocks show "?" until they are revealed; dataset.color always holds the true color.
function makeBlock(ch, secret) {
  const b = document.createElement("div");
  b.className = "block";
  b.dataset.color = ch;
  if (secret) {
    b.classList.add("secret");
    b.textContent = "?";
  } else {
    paintBlock(b);
  }
  return b;
}

// The color is revealed immediately (it is state); the pop animation starts a bit later,
// once the blocks that covered it have lifted away.
function revealBlock(b) {
  b.classList.remove("secret");
  paintBlock(b);
  b.animate([
    { transform: "scale(1)" },
    { transform: "scaleX(0.1)", offset: 0.3 },
    { transform: "scale(1.12)", offset: 0.7 },
    { transform: "scale(1)" },
  ], { duration: 420, delay: 250, easing: "ease-out" });
}

// Every stack: the top block is revealed, plus all directly below it with the same color (all at once).
function revealTops() {
  stackEls.forEach(el => {
    const bl = [...el.children];
    if (!bl.length) return;
    const c = bl[bl.length - 1].dataset.color;
    for (let k = bl.length - 1; k >= 0 && bl[k].dataset.color === c; k--) {
      if (bl[k].classList.contains("secret")) revealBlock(bl[k]);
    }
  });
}

function runLength(s) {
  let run = 0;
  while (run < s.length && s[s.length - 1 - run] === s[s.length - 1]) run++;
  return run;
}

function updateButtons() {
  undoBtn.disabled = autoplay || history.length === 0;
  restartBtn.disabled = autoplay;
  solveBtn.textContent = autoplay ? "■ Stop" : "💡 Show solution";
  levelEl.textContent = "Level " + level;
}

// Rebuild the board from `state` (no block animation, only a small fade-in).
function build(animateIn) {
  epoch++;
  pending = Array(state.length).fill(0);
  boardEl.innerHTML = "";
  stackEls = state.map((s, i) => {
    const el = document.createElement("div");
    el.className = "stack";
    [...s].forEach((ch, k) => el.appendChild(makeBlock(ch, initialHidden[i][k])));
    el.addEventListener("click", () => onStackClick(i));
    boardEl.appendChild(el);
    return el;
  });
  syncDone();
  updateSelection();
  updateButtons();
  if (animateIn) {
    stackEls.forEach((el, i) => el.animate(
      [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }],
      { duration: 380, delay: i * 40, easing: "ease-out", fill: "backwards" }
    ));
  }
}

// Selection: toggles classes on the persistent elements, so CSS transitions can run.
function updateSelection() {
  stackEls.forEach((el, i) => {
    const sel = selected === i;
    el.classList.toggle("selected", sel);
    const s = state[i];
    const run = s ? runLength(s) : 0;
    [...el.children].forEach((b, k) => b.classList.toggle("lift", sel && k >= s.length - run));
  });
}

// Marks completed stacks; returns indices of stacks that just became complete.
// Stacks with blocks still in flight are skipped until they have landed.
function syncDone() {
  const newly = [];
  stackEls.forEach((el, i) => {
    if (pending[i] > 0) return;
    const done = isStackDone(state[i]);
    if (done && !el.classList.contains("done")) newly.push(i);
    el.classList.toggle("done", done);
  });
  return newly;
}

// Moves the top `m` block elements from stack `from` to stack `to`.
// Blocks rise out of the source stack, travel above the walls and drop into the target (FLIP + WAAPI).
// The topmost block goes first and lands lowest on the target.
function moveBlocks(from, to, m) {
  const src = stackEls[from], dst = stackEls[to];
  const moving = [...src.children].slice(-m).reverse(); // top block first

  // Blocks that are still flying from an earlier move start from where they currently are.
  const first = moving.map(b => b.getBoundingClientRect());
  moving.forEach(b => {
    b.getAnimations().forEach(a => a.cancel());
    b.style.transition = "none"; // drop the lift instantly so measuring is exact
    b.classList.remove("lift");
  });
  moving.forEach(b => dst.appendChild(b)); // first appended = lowest slot
  const last = moving.map(b => b.getBoundingClientRect());
  updateSelection();

  // Height (screen y) the blocks must clear to pass over the stack walls.
  const rimTop = Math.min(src.getBoundingClientRect().top, dst.getBoundingClientRect().top);

  const anims = moving.map((b, k) => {
    const dx = first[k].left - last[k].left;
    const dy = first[k].top - last[k].top;
    const apex = Math.min(dy, rimTop - 18 - last[k].height - last[k].top);

    // Path: straight up out of the source stack, a parabola across to above the target
    // stack, then straight down into it (the walls are solid).
    const bump = Math.min(30 + Math.abs(dx) * 0.1, 70); // extra height of the parabola
    const pts = [];
    const R = 8, P = 24, D = 8;
    for (let n = 0; n <= R; n++) pts.push([dx, dy + (apex - dy) * (n / R)]);
    for (let n = 1; n <= P; n++) {
      const v = n / P;
      pts.push([dx * (1 - v), apex - 4 * bump * v * (1 - v)]);
    }
    for (let n = 1; n <= D; n++) pts.push([0, apex * (1 - n / D)]);

    // Keyframe offsets proportional to the path length -> constant speed along the path.
    const cum = [0];
    for (let n = 1; n < pts.length; n++) {
      cum.push(cum[n - 1] + Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1]));
    }
    const total = cum[cum.length - 1] || 1;
    const frames = pts.map((p, n) => ({ transform: `translate(${p[0]}px, ${p[1]}px)`, offset: cum[n] / total }));

    b.style.zIndex = 10;
    const a = b.animate(frames, {
      duration: 480 + total * 0.9,
      delay: k * 150,
      easing: "ease-in-out",
      fill: "backwards",
    });
    b._flight = a;
    return a.finished.then(() => {
      if (b._flight === a) { b._flight = null; b.style.transition = ""; b.style.zIndex = ""; }
    }, () => {});
  });

  return Promise.all(anims);
}

/* ---------- Effects ---------- */

function burst(x, y, color, count, dist) {
  for (let n = 0; n < count; n++) {
    const p = document.createElement("span");
    p.className = "particle";
    const size = 5 + Math.random() * 5;
    p.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};left:${x}px;top:${y}px`;
    fxEl.appendChild(p);
    const ang = Math.random() * Math.PI * 2;
    const d = dist * (0.5 + Math.random() * 0.7);
    p.animate([
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: `translate(${Math.cos(ang) * d}px, ${Math.sin(ang) * d}px) scale(0.2)`, opacity: 0 },
    ], { duration: 550 + Math.random() * 300, easing: "cubic-bezier(.2,.8,.3,1)" }).onfinish = () => p.remove();
  }
}

// Small celebration when a stack is completed.
function celebrateStack(i) {
  const el = stackEls[i];
  const color = COLORS[Number(state[i][0])].bg;
  el.animate(
    [{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: "0 0 0 16px transparent" }],
    { duration: 700, easing: "ease-out" }
  );
  [...el.children].forEach((b, k) => b.animate([
    { transform: "translateY(0) scale(1)" },
    { transform: "translateY(-14px) scale(1.12)", offset: 0.4 },
    { transform: "translateY(0) scale(1)" },
  ], { duration: 480, delay: k * 70, easing: "ease-out" }));
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, color, 14, 70);
}

// Big celebration when the level is solved.
function celebrateLevel() {
  winTimer = null;
  // Wave through the finished stacks.
  let order = 0;
  stackEls.forEach((el, i) => {
    if (!isStackDone(state[i])) return;
    const delay = order++ * 90;
    [...el.children].forEach((b, k) => b.animate([
      { transform: "translateY(0) rotate(0)" },
      { transform: "translateY(-20px) rotate(-6deg)", offset: 0.35 },
      { transform: "translateY(0) rotate(0)" },
    ], { duration: 600, delay: delay + k * 40, easing: "ease-in-out" }));
  });

  // Confetti rain.
  const w = window.innerWidth;
  for (let n = 0; n < 110; n++) {
    const p = document.createElement("span");
    p.className = "particle";
    const col = COLORS[n % COLORS.length].bg;
    const sz = 7 + Math.random() * 7;
    p.style.cssText = `width:${sz}px;height:${sz * 0.6}px;background:${col};left:${Math.random() * w}px;top:-20px`;
    fxEl.appendChild(p);
    const sway = (Math.random() - 0.5) * 240;
    const fall = window.innerHeight + 60;
    p.animate([
      { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
      { transform: `translate(${sway}px, ${fall}px) rotate(${(Math.random() - 0.5) * 1440}deg)`, opacity: 1 },
    ], { duration: 1800 + Math.random() * 1600, delay: Math.random() * 600, easing: "cubic-bezier(.3,.2,.6,1)", fill: "backwards" })
      .onfinish = () => p.remove();
  }

  winEl.classList.add("show");
}

function hideWin() {
  if (winTimer) { clearTimeout(winTimer); winTimer = null; }
  winEl.classList.remove("show");
}

/* ---------- Interaction ---------- */

function startLevel(n) {
  level = n;
  const lv = generateLevel(level);
  initial = lv.state;
  solution = lv.solution;
  initialHidden = lv.hidden;
  state = initial.slice();
  history = [];
  selected = null;
  autoplay = false;
  cancelAuto = true;
  hideWin();
  build(true);
}

// Runs `from -> to` as a flight. Logic (state, DOM order) changes immediately, so further moves
// can be started while blocks are still flying; only the visuals (and celebrations) lag behind.
// Returns a promise that resolves when this flight has landed.
function runFlight(from, to, m) {
  const myEpoch = epoch;
  pending[from]++;
  pending[to]++;
  stackEls[from].classList.remove("done");
  stackEls[to].classList.remove("done");
  const flight = moveBlocks(from, to, m);
  revealTops();
  updateButtons();

  return flight.then(() => {
    if (epoch !== myEpoch) return; // board was rebuilt meanwhile
    pending[from]--;
    pending[to]--;
    syncDone().forEach(celebrateStack);
    if (isSolved(state) && pending.every(p => p === 0) && !winTimer && !winEl.classList.contains("show")) {
      winTimer = setTimeout(celebrateLevel, 800);
    }
  });
}

function doMove(from, to) {
  const next = applyMove(state, from, to);
  const m = state[from].length - next[from].length;
  history.push({ prev: state, from, to, m });
  state = next;
  selected = null;
  return runFlight(from, to, m);
}

function onStackClick(i) {
  if (autoplay || isSolved(state)) return;

  if (selected === null) {
    if (state[i] !== "") { selected = i; updateSelection(); }
    return;
  }
  if (selected === i) { selected = null; updateSelection(); return; }

  if (!applyMove(state, selected, i)) {
    selected = null;
    updateSelection();
    // Brief shake on the target to show the move is not allowed.
    const el = stackEls[i];
    el.classList.add("shake");
    setTimeout(() => el.classList.remove("shake"), 300);
    return;
  }
  doMove(selected, i);
}

function undoStep() {
  hideWin();
  const entry = history.pop();
  state = entry.prev;
  selected = null;
  return runFlight(entry.to, entry.from, entry.m);
}

undoBtn.addEventListener("click", () => {
  if (autoplay || !history.length) return;
  undoStep();
});

// "Show solution": undo everything (animated), then play the solution move by move.
solveBtn.addEventListener("click", async () => {
  if (autoplay) { cancelAuto = true; return; }
  const myLevel = level;
  autoplay = true;
  cancelAuto = false;
  selected = null;
  updateSelection();
  updateButtons();
  const stopped = () => cancelAuto || level !== myLevel;

  while (history.length && !stopped()) {
    await undoStep();
    await sleep(120);
  }
  for (const [i, j] of solution) {
    if (stopped()) break;
    selected = i;
    updateSelection();
    await sleep(450);
    if (stopped()) { selected = null; updateSelection(); break; }
    await doMove(i, j);
    await sleep(200);
  }
  if (level === myLevel) {
    autoplay = false;
    updateButtons();
  }
});

restartBtn.addEventListener("click", () => {
  if (autoplay) return;
  hideWin();
  state = initial.slice();
  history = [];
  selected = null;
  build(true);
});

nextBtn.addEventListener("click", () => startLevel(level + 1));

startLevel(1);
