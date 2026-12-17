"use strict";

const CAPACITY = 4;
const NUM_COLORS = 6;
const NUM_STACKS = 8;
const EMPTY_START_CHANCE = 0.12; // chance that a level starts with one empty stack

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

// Depth-first search with a node limit. Returns true if a solution was found.
function isSolvable(start, nodeLimit = 200000) {
  const key = st => st.slice().sort().join("|");
  const seen = new Set([key(start)]);
  const stack = [start];
  let nodes = 0;
  while (stack.length) {
    const st = stack.pop();
    if (isSolved(st)) return true;
    if (++nodes > nodeLimit) return false;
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
        stack.push(nx);
      }
    }
  }
  return false;
}

// Stack heights for the start: 24 blocks spread over 8 stacks (1..4 each),
// and only rarely one empty stack.
function randomHeights(rnd) {
  const h = Array(NUM_STACKS).fill(3);
  for (let n = 0; n < 60; n++) {
    const a = Math.floor(rnd() * NUM_STACKS);
    const b = Math.floor(rnd() * NUM_STACKS);
    if (a !== b && h[a] > 1 && h[b] < CAPACITY) { h[a]--; h[b]++; }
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
    if (isSolvable(state)) return state;
  }
}

/* ---------- UI ---------- */

const boardEl = document.getElementById("board");
const levelEl = document.getElementById("level");
const undoBtn = document.getElementById("undo");
const restartBtn = document.getElementById("restart");
const winEl = document.getElementById("win");
const nextBtn = document.getElementById("next");
const fxEl = document.getElementById("fx");

let level = 1;
let initial = [];
let state = [];
let history = []; // unlimited undo: { prev, from, to, m }
let selected = null;
let busy = false; // true while blocks are flying
let stackEls = [];
let winTimer = null;

function makeBlock(ch) {
  const col = COLORS[Number(ch)];
  const b = document.createElement("div");
  b.className = "block";
  b.dataset.color = ch;
  b.style.background = col.bg;
  b.textContent = col.glyph;
  return b;
}

function runLength(s) {
  let run = 0;
  while (run < s.length && s[s.length - 1 - run] === s[s.length - 1]) run++;
  return run;
}

function updateButtons() {
  undoBtn.disabled = busy || history.length === 0;
  restartBtn.disabled = busy;
  levelEl.textContent = "Level " + level;
}

// Rebuild the board from `state` (no block animation, only a small fade-in).
function build(animateIn) {
  boardEl.innerHTML = "";
  stackEls = state.map((s, i) => {
    const el = document.createElement("div");
    el.className = "stack";
    for (const ch of s) el.appendChild(makeBlock(ch));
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
function syncDone() {
  const newly = [];
  stackEls.forEach((el, i) => {
    const done = isStackDone(state[i]);
    if (done && !el.classList.contains("done")) newly.push(i);
    el.classList.toggle("done", done);
  });
  return newly;
}

// Moves the top `m` block elements from stack `from` to stack `to` with an arc animation (FLIP + WAAPI).
function moveBlocks(from, to, m) {
  const src = stackEls[from], dst = stackEls[to];
  const moving = [...src.children].slice(-m);

  const first = moving.map(b => b.getBoundingClientRect());
  moving.forEach(b => {
    b.style.transition = "none"; // drop the lift instantly so measuring is exact
    b.classList.remove("lift");
  });
  moving.forEach(b => dst.appendChild(b));
  const last = moving.map(b => b.getBoundingClientRect());
  updateSelection();

  const anims = moving.map((b, k) => {
    const dx = first[k].left - last[k].left;
    const dy = first[k].top - last[k].top;
    b.style.zIndex = 10;
    const a = b.animate([
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: `translate(${dx / 2}px, ${dy / 2 - 46}px)`, offset: 0.5 },
      { transform: "translate(0, 0)" },
    ], { duration: 380, delay: k * 70, easing: "ease-in-out", fill: "backwards" });
    return a.finished.catch(() => {});
  });

  return Promise.all(anims).then(() => {
    moving.forEach(b => { b.style.transition = ""; b.style.zIndex = ""; });
  });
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
  initial = generateLevel(level);
  state = initial.slice();
  history = [];
  selected = null;
  busy = false;
  hideWin();
  build(true);
}

async function doMove(from, to) {
  const next = applyMove(state, from, to);
  const m = state[from].length - next[from].length;
  history.push({ prev: state, from, to, m });
  state = next;
  selected = null;
  busy = true;
  updateButtons();

  await moveBlocks(from, to, m);

  busy = false;
  const newly = syncDone();
  newly.forEach(celebrateStack);
  updateButtons();
  if (isSolved(state)) winTimer = setTimeout(celebrateLevel, 800);
}

function onStackClick(i) {
  if (busy || isSolved(state)) return;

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

undoBtn.addEventListener("click", async () => {
  if (busy || !history.length) return;
  hideWin();
  const entry = history.pop();
  state = entry.prev;
  selected = null;
  busy = true;
  updateButtons();
  await moveBlocks(entry.to, entry.from, entry.m);
  busy = false;
  syncDone();
  updateButtons();
});

restartBtn.addEventListener("click", () => {
  if (busy) return;
  hideWin();
  state = initial.slice();
  history = [];
  selected = null;
  build(true);
});

nextBtn.addEventListener("click", () => startLevel(level + 1));

startLevel(1);
