"use strict";

const CAPACITY = 4;
const NUM_COLORS = 6;
const NUM_STACKS = 8;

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
function isSolvable(start, nodeLimit = 150000) {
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

function generateLevel(level) {
  for (let attempt = 0; ; attempt++) {
    const rnd = mulberry32(level * 7919 + attempt * 104729 + 1);

    const blocks = [];
    for (let c = 0; c < NUM_COLORS; c++) for (let k = 0; k < CAPACITY; k++) blocks.push(String(c));
    shuffle(blocks, rnd);

    const slots = shuffle([...Array(NUM_STACKS).keys()], rnd);
    const empty = new Set(slots.slice(0, NUM_STACKS - NUM_COLORS));

    const state = [];
    let p = 0;
    for (let s = 0; s < NUM_STACKS; s++) {
      if (empty.has(s)) { state.push(""); continue; }
      state.push(blocks.slice(p, p + CAPACITY).join(""));
      p += CAPACITY;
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
const overlayEl = document.getElementById("overlay");
const nextBtn = document.getElementById("next");

let level = 1;
let initial = [];
let state = [];
let history = []; // unlimited undo
let selected = null;

function startLevel(n) {
  level = n;
  initial = generateLevel(level);
  state = initial.slice();
  history = [];
  selected = null;
  overlayEl.hidden = true;
  render();
}

function render() {
  levelEl.textContent = "Level " + level;
  undoBtn.disabled = history.length === 0;
  boardEl.innerHTML = "";

  state.forEach((s, i) => {
    const el = document.createElement("div");
    el.className = "stack" + (selected === i ? " selected" : "");
    el.dataset.index = i;

    // Number of blocks in the top run (lifted when selected).
    let run = 0;
    while (run < s.length && s[s.length - 1 - run] === s[s.length - 1]) run++;

    for (let k = 0; k < s.length; k++) {
      const b = document.createElement("div");
      const col = COLORS[Number(s[k])];
      b.className = "block" + (selected === i && k >= s.length - run ? " lift" : "");
      b.style.background = col.bg;
      b.textContent = col.glyph;
      el.appendChild(b);
    }
    el.addEventListener("click", () => onStackClick(i));
    boardEl.appendChild(el);
  });
}

function onStackClick(i) {
  if (selected === null) {
    if (state[i] !== "") { selected = i; render(); }
    return;
  }
  if (selected === i) { selected = null; render(); return; }

  const next = applyMove(state, selected, i);
  if (!next) {
    const from = selected;
    selected = null;
    render();
    // Brief shake on the target to show the move is not allowed.
    const el = boardEl.children[i];
    el.classList.add("shake");
    setTimeout(() => el.classList.remove("shake"), 300);
    return;
  }

  history.push(state);
  state = next;
  selected = null;
  render();
  if (isSolved(state)) overlayEl.hidden = false;
}

undoBtn.addEventListener("click", () => {
  if (!history.length) return;
  state = history.pop();
  selected = null;
  render();
});

restartBtn.addEventListener("click", () => {
  state = initial.slice();
  history = [];
  selected = null;
  overlayEl.hidden = true;
  render();
});

nextBtn.addEventListener("click", () => startLevel(level + 1));

startLevel(1);
