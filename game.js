"use strict";

const CAPACITY = 4;
const FREE_STACKS = 2; // stacks that are empty at the end
const FLIGHT_MS = 750; // duration of one block flight
const REWIND_STEP_MS = 90; // pause between two undo steps on restart
const MAX_STACKS_PER_ROW = 6; // more stacks than this are split into two equal rows
// Harder = more colors, i.e. more filled stacks.
const DIFFICULTIES = [
  { name: "Easy", colors: 4 },
  { name: "Medium", colors: 6 },
  { name: "Hard", colors: 8 },
  { name: "Expert", colors: 10 },
];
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
  { bg: "#f27fc4", glyph: "♥" },
  { bg: "#33d1d6", glyph: "♣" },
  { bg: "#a87450", glyph: "▼" },
  { bg: "#dfe3ee", glyph: "✿" },
];

// A state is an array of strings; each string is one stack, bottom -> top, one char per color ("0".."9").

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

/* ---------- Level generation (random + verified solvable) ---------- */

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Binary min-heap on `.cost`.
function heapPush(heap, item) {
  let i = heap.length;
  heap.push(item);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heap[p].cost <= item.cost) break;
    heap[i] = heap[p];
    i = p;
  }
  heap[i] = item;
}

function heapPop(heap) {
  const top = heap[0];
  const item = heap.pop();
  if (heap.length) {
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= heap.length) break;
      if (c + 1 < heap.length && heap[c + 1].cost < heap[c].cost) c++;
      if (heap[c].cost >= item.cost) break;
      heap[i] = heap[c];
      i = c;
    }
    heap[i] = item;
  }
  return top;
}

// Lower is better: few color segments, many empty stacks, few moves so far.
function estimate(st, depth) {
  let cost = depth * 0.1;
  for (const s of st) {
    if (!s) { cost -= 0.5; continue; }
    cost++;
    for (let k = 1; k < s.length; k++) if (s[k] !== s[k - 1]) cost++;
  }
  return cost;
}

// Best-first search with a node limit.
// Returns the list of moves [[from, to], ...] leading to a solved state, or null if none was found.
function solve(start, nodeLimit = 40000) {
  const key = st => st.slice().sort().join("|");
  const seen = new Set([key(start)]);
  const open = [{ st: start, parent: null, move: null, depth: 0, cost: 0 }];
  let nodes = 0;
  while (open.length) {
    const node = heapPop(open);
    const st = node.st;
    if (isSolved(st)) {
      const path = [];
      for (let n = node; n.parent; n = n.parent) path.push(n.move);
      return path.reverse();
    }
    if (++nodes > nodeLimit) return null;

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
        const depth = node.depth + 1;
        heapPush(open, { st: nx, parent: node, move: [i, j], depth, cost: estimate(nx, depth) });
      }
    }
  }
  return null;
}

// Stack heights for the start: all blocks spread over the stacks (2..4 each, never exactly 1),
// except for `empties` stacks that start empty.
function randomHeights(colors, empties) {
  const count = colors + FREE_STACKS;
  const total = colors * CAPACITY;
  const random = () => Math.floor(Math.random() * count);

  const h = Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));
  shuffle(h);
  for (let n = 0; n < count * 8; n++) {
    const a = random(), b = random();
    if (a !== b && h[a] > 2 && h[b] < CAPACITY) { h[a]--; h[b]++; }
  }

  const emptied = shuffle([...h.keys()]).slice(0, empties);
  for (const e of emptied) {
    let left = h[e];
    h[e] = 0;
    while (left > 0) {
      const t = random();
      if (!emptied.includes(t) && h[t] < CAPACITY) { h[t]++; left--; }
    }
  }
  return h;
}

function generateLevel(colors) {
  for (let attempt = 0; ; attempt++) {
    const blocks = [];
    for (let c = 0; c < colors; c++) for (let k = 0; k < CAPACITY; k++) blocks.push(String(c));
    shuffle(blocks);

    // Normally empty stacks are rare. If no solvable layout shows up, allow more of them,
    // so that generation always finishes.
    const rare = Math.random() < EMPTY_START_CHANCE ? 1 : 0;
    const empties = attempt < 25 ? rare : attempt < 50 ? 1 : FREE_STACKS;
    const heights = randomHeights(colors, empties);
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
    const hidden = state.map(s => [...s].map(() => Math.random() < SECRET_CHANCE));
    state.forEach((s, i) => {
      for (let k = s.length - 1; k >= 0 && s[k] === s[s.length - 1]; k--) hidden[i][k] = false;
    });
    return { state, solution, hidden };
  }
}

/* ---------- UI ---------- */

const boardEl = document.getElementById("board");
const difficultyEl = document.getElementById("difficulty");
const undoBtn = document.getElementById("undo");
const restartBtn = document.getElementById("restart");
const solveBtn = document.getElementById("solve");
const winEl = document.getElementById("win");
const nextBtn = document.getElementById("next");
const fxEl = document.getElementById("fx");

const DIFFICULTY_KEY = "magicsort.difficulty";

// Last chosen difficulty, or Medium. Storage may be blocked by the browser, hence try/catch.
function loadDifficulty() {
  try {
    const i = DIFFICULTIES.findIndex(d => d.name === localStorage.getItem(DIFFICULTY_KEY));
    if (i >= 0) return i;
  } catch {}
  return 1;
}

function saveDifficulty() {
  try {
    localStorage.setItem(DIFFICULTY_KEY, DIFFICULTIES[difficulty].name);
  } catch {}
}

let difficulty = loadDifficulty(); // index into DIFFICULTIES
let gameId = 0; // incremented for every new puzzle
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
let rewinding = false; // true while Restart is rewinding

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

// Flip in two halves: the block stays secret while it turns away (after the covering blocks
// have lifted off), and only shows its color as it turns back.
function revealBlock(b) {
  if (b._revealing) return;
  b._revealing = true;
  const show = () => {
    b.classList.remove("secret");
    paintBlock(b);
  };
  b.animate(
    [{ transform: "scaleX(1)" }, { transform: "scaleX(0.05)" }],
    { duration: 170, delay: 250, easing: "ease-in" }
  ).finished.then(() => {
    show();
    b.animate([
      { transform: "scaleX(0.05)" },
      { transform: "scale(1.12)", offset: 0.65 },
      { transform: "scale(1)" },
    ], { duration: 270, easing: "ease-out" });
  }, show); // cancelled because the block is already being moved again: just show the color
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
  undoBtn.disabled = autoplay || rewinding || history.length === 0;
  restartBtn.disabled = autoplay || rewinding;
  solveBtn.disabled = rewinding;
  solveBtn.textContent = autoplay ? "■ Stop" : "💡 Show solution";
  [...difficultyEl.children].forEach((b, i) => b.setAttribute("aria-pressed", i === difficulty));
}

// Up to MAX_STACKS_PER_ROW stacks in one row, otherwise two equally long rows
// (the number of stacks is always even). Very narrow windows wrap further.
function layoutBoard() {
  const n = stackEls.length;
  if (!n) return;
  let cols = n > MAX_STACKS_PER_ROW ? n / 2 : n;
  if (cols * 62 + (cols - 1) * 12 > boardEl.clientWidth) cols = Math.ceil(cols / 2);
  boardEl.style.setProperty("--cols", cols);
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
  layoutBoard();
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
    const apex = Math.min(dy, rimTop - 6 - last[k].height - last[k].top);

    // Path: straight up out of the source stack, a flat half ellipse across, straight down into
    // the target. A half ellipse is vertical at both ends, so it joins the straight parts without
    // any sudden change of direction (and the solid walls are never crossed).
    const radiusY = Math.min(Math.max(Math.abs(dx) * 0.22, 45), 80);
    const pts = [[dx, dy]];
    const N = 48;
    for (let n = 0; n <= N; n++) {
      const angle = Math.PI * n / N;
      pts.push([dx * (1 + Math.cos(angle)) / 2, apex - radiusY * Math.sin(angle)]);
    }
    pts.push([0, 0]);

    // Keyframe offsets proportional to the path length; the easing below then accelerates
    // and decelerates smoothly over the whole flight.
    const cum = [0];
    for (let n = 1; n < pts.length; n++) {
      cum.push(cum[n - 1] + Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1]));
    }
    const total = cum[cum.length - 1] || 1;
    const frames = pts.map((p, n) => ({ transform: `translate(${p[0]}px, ${p[1]}px)`, offset: cum[n] / total }));

    b.style.zIndex = 10;
    const a = b.animate(frames, {
      duration: FLIGHT_MS, // same for every distance
      delay: k * 150,
      easing: "cubic-bezier(0.35, 0.1, 0.65, 0.9)", // gentle ease-in and ease-out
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

function newGame() {
  gameId++; // stops a running "Show solution" or rewind
  autoplay = false;
  cancelAuto = true;
  rewinding = false;
  selected = null;
  history = [];
  hideWin();

  const puzzle = generateLevel(DIFFICULTIES[difficulty].colors);
  initial = puzzle.state;
  solution = puzzle.solution;
  initialHidden = puzzle.hidden;
  state = initial.slice();
  build(true); // also drops callbacks of flights that are still running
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
  if (autoplay || rewinding || isSolved(state)) return;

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
  if (autoplay || rewinding || !history.length) return;
  undoStep();
});

// "Show solution": undo everything (animated), then play the solution move by move.
solveBtn.addEventListener("click", async () => {
  if (autoplay) { cancelAuto = true; return; }
  const myGame = gameId;
  autoplay = true;
  cancelAuto = false;
  selected = null;
  updateSelection();
  updateButtons();
  const stopped = () => cancelAuto || gameId !== myGame;

  // No pauses: each flight starts as soon as the previous one has landed.
  while (history.length && !stopped()) {
    await undoStep();
  }
  for (const [i, j] of solution) {
    if (stopped()) break;
    await doMove(i, j);
  }
  if (gameId === myGame) {
    autoplay = false;
    updateButtons();
  }
});

// Flip a revealed block back to "?" (the mirror image of revealBlock).
function hideBlock(b) {
  b._revealing = false;
  b.animate(
    [{ transform: "scaleX(1)" }, { transform: "scaleX(0.05)" }],
    { duration: 170, easing: "ease-in" }
  ).finished.then(() => {
    b.classList.add("secret");
    b.style.background = "";
    b.textContent = "?";
    b.animate([{ transform: "scaleX(0.05)" }, { transform: "scaleX(1)" }], { duration: 200, easing: "ease-out" });
  }, () => {});
}

// Restart: rewind like pressing Undo in very quick succession (flights overlap),
// then turn the secret blocks face down again.
restartBtn.addEventListener("click", async () => {
  if (autoplay || rewinding) return;
  const myGame = gameId;
  rewinding = true;
  selected = null;
  updateSelection();
  updateButtons();

  const flights = [];
  while (history.length && gameId === myGame) {
    flights.push(undoStep());
    await new Promise(r => setTimeout(r, REWIND_STEP_MS));
  }
  await Promise.all(flights);
  if (gameId !== myGame) return; // a new puzzle was started meanwhile

  stackEls.forEach((el, i) => [...el.children].forEach((b, k) => {
    if (initialHidden[i][k] && !b.classList.contains("secret")) hideBlock(b);
  }));
  rewinding = false;
  updateButtons();
});

nextBtn.addEventListener("click", newGame);

// Difficulty selector: name plus "signal bars"; every click starts a new puzzle of that difficulty.
DIFFICULTIES.forEach((d, i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.title = `${d.colors} colors, ${d.colors + FREE_STACKS} stacks`;
  const bars = DIFFICULTIES.map((_, k) => `<i class="${k <= i ? "on" : ""}"></i>`).join("");
  b.innerHTML = `<span class="bars level-${i}">${bars}</span>${d.name}`;
  b.addEventListener("click", () => {
    difficulty = i;
    saveDifficulty();
    newGame();
  });
  difficultyEl.appendChild(b);
});

window.addEventListener("resize", layoutBoard);
newGame();
