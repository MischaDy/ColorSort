"use strict";

/* The running game: state, player actions and controls. Loaded last. */

const difficultyEl = document.getElementById("difficulty");
const undoBtn = document.getElementById("undo");
const restartBtn = document.getElementById("restart");
const solveBtn = document.getElementById("solve");
const winEl = document.getElementById("win");
const nextBtn = document.getElementById("next");
const board = new Board(document.getElementById("board"), onStackClick);

/* ---------- Saved difficulty ---------- */

const DIFFICULTY_KEY = "colorsort.difficulty";

// Storage may be blocked by the browser, hence try/catch.
function loadDifficulty() {
  try {
    const i = DIFFICULTIES.findIndex(d => d.name === localStorage.getItem(DIFFICULTY_KEY));
    if (i >= 0) return i;
  } catch {}
  return DEFAULT_DIFFICULTY;
}

function saveDifficulty() {
  try {
    localStorage.setItem(DIFFICULTY_KEY, DIFFICULTIES[difficulty].name);
  } catch {}
}

/* ---------- State ---------- */

let difficulty = loadDifficulty(); // index into DIFFICULTIES
let gameId = 0; // incremented for every new puzzle, so that stale async work can stop
let state = [];
let undoStack = []; // unlimited undo: { prev, from, to, count }
let selected = null; // index of the selected stack
let solution = []; // moves from the initial state to the goal
let secrets = []; // which blocks are secret at the start of the level
let mode = "playing"; // "playing" | "solving" ("Show solution") | "rewinding" (Restart) | "shuffling" (New Level)
let stopRequested = false; // "Stop" was pressed while solving
let winTimer = null;

function select(i) {
  selected = i;
  board.showSelection(state, selected);
}

function newGame() {
  gameId++; // stops a running "Show solution" or rewind
  mode = "playing";
  selected = null;
  undoStack = [];
  hideWin();

  ({ state, solution, secrets } = generateLevel(DIFFICULTIES[difficulty].colors));
  board.build(state, secrets);
  updateButtons();
}

// "New Level" after solving: the blocks on the board are reused. The ones that will be secret turn
// face down, then all fly to their new places (see NEW_LEVEL_ANIMATION).
async function nextLevel() {
  if (mode !== "playing") return;
  gameId++;
  const myGame = gameId;
  const stale = () => gameId !== myGame;
  mode = "shuffling";
  selected = null;
  undoStack = [];
  hideWin();
  updateButtons();

  const level = generateLevel(DIFFICULTIES[difficulty].colors);
  board.stacks.forEach(stack => stack.classList.remove("done"));

  // Pick at random which blocks of each color will be the secret ones.
  const blocks = shuffle(board.stacks.flatMap(stack => [...stack.children]));
  const hidden = new Set();
  level.state.forEach((s, i) => [...s].forEach((color, k) => {
    if (level.secrets[i][k]) hidden.add(blocks.find(b => b.dataset.color === color && !hidden.has(b)));
  }));
  hidden.forEach(hideBlock);
  board.merge();
  await new Promise(resolve => setTimeout(resolve, FLIP_HIDE_MS));
  if (stale()) return;

  state = level.state;
  if (NEW_LEVEL_ANIMATION === "history") {
    // A secret block and a visible one of the same color are not interchangeable.
    const names = board.stacks.map(stack => [...stack.children].map(b => b.dataset.color + (hidden.has(b) ? "?" : "")));
    const goal = level.state.map((s, i) => [...s].map((color, k) => color + (level.secrets[i][k] ? "?" : "")));
    const moves = planRearrangement(names, goal);

    // Same rhythm as Restart: flights overlap, nothing waits for a landing.
    const flights = [];
    for (let n = 0, count; n < moves.length; n += count) {
      const [from, to] = moves[n];
      // Consecutive moves between the same two stacks fly as one group.
      for (count = 1; moves[n + count]?.[0] === from && moves[n + count][1] === to; count++);
      flights.push(board.move(from, to, count));
      await new Promise(resolve => setTimeout(resolve, REWIND_STEP_MS));
      if (stale()) return;
    }
    await Promise.all(flights);
  } else {
    // Give every place in the new level one of the blocks; secret places get the hidden ones.
    const targets = level.state.map((s, i) => [...s].map((color, k) => blocks.splice(blocks.findIndex(
      b => b.dataset.color === color && hidden.has(b) === level.secrets[i][k]), 1)[0]));
    await board.rearrange(targets);
  }
  if (stale()) return;

  ({ solution, secrets } = level);
  mode = "playing";
  updateButtons();
}

/* ---------- Moves ---------- */

// Animates a move that is already part of `state`. Further moves can be started while blocks are
// still flying; only the visuals (and celebrations) lag behind.
// Returns a promise that resolves when this flight has landed.
function runFlight(from, to, count) {
  const myGame = gameId;
  const landed = board.move(from, to, count);
  board.showSelection(state, selected);
  board.revealTops(state);
  updateButtons();
  if (mode === "solving") {
    board.el.getAnimations({ subtree: true }).forEach(a => { a.playbackRate = SOLUTION_SPEED; });
  }

  return landed.then(() => {
    if (gameId !== myGame) return; // the board was rebuilt meanwhile
    board.markDone(state).forEach(i => celebrateStack(board.stacks[i], COLORS[Number(state[i][0])].bg));
    if (isSolved(state) && board.isIdle() && !winTimer && !winEl.classList.contains("show")) {
      winTimer = setTimeout(showWin, WIN_DELAY_MS);
    }
  });
}

// `from -> to` must be a legal move.
function doMove(from, to) {
  const next = applyMove(state, from, to);
  const count = state[from].length - next[from].length;
  undoStack.push({ prev: state, from, to, count });
  state = next;
  selected = null;
  return runFlight(from, to, count);
}

function undoStep() {
  hideWin();
  const { prev, from, to, count } = undoStack.pop();
  state = prev;
  selected = null;
  return runFlight(to, from, count);
}

function onStackClick(i) {
  if (mode !== "playing" || isSolved(state)) return;

  if (selected === null) {
    if (state[i] !== "") select(i);
  } else if (selected === i) {
    select(null);
  } else if (applyMove(state, selected, i)) {
    doMove(selected, i);
  } else {
    select(null);
    board.shake(i);
  }
}

/* ---------- Level complete ---------- */

function showWin() {
  winTimer = null;
  waveStacks(board.stacks.filter((_, i) => isStackDone(state[i])));
  rainConfetti();
  winEl.classList.add("show");
  winEl.scrollIntoView({ block: "nearest", behavior: "smooth" }); // may be off screen on phones
}

function hideWin() {
  clearTimeout(winTimer);
  winTimer = null;
  winEl.classList.remove("show");
}

/* ---------- Controls ---------- */

// Restart: rewind like pressing Undo in very quick succession (flights overlap),
// then turn the secret blocks face down again.
async function restart() {
  if (mode !== "playing") return;
  const myGame = gameId;
  mode = "rewinding";
  select(null);
  updateButtons();

  const flights = [];
  while (undoStack.length && gameId === myGame) {
    flights.push(undoStep());
    await new Promise(resolve => setTimeout(resolve, REWIND_STEP_MS));
  }
  await Promise.all(flights);
  if (gameId !== myGame) return; // a new puzzle was started meanwhile

  board.restoreSecrets(secrets);
  mode = "playing";
  updateButtons();
}

// "Show solution": undo everything (animated), then play the solution move by move.
// Pressing the button again stops it.
async function toggleSolution() {
  if (mode === "solving") { stopRequested = true; return; }
  const myGame = gameId;
  const stopped = () => stopRequested || gameId !== myGame;
  mode = "solving";
  stopRequested = false;
  select(null);
  updateButtons();

  // No pauses: each flight starts as soon as the previous one has landed.
  while (undoStack.length && !stopped()) {
    await undoStep();
  }
  for (const [from, to] of solution) {
    if (stopped()) break;
    await doMove(from, to);
  }
  if (gameId === myGame) {
    mode = "playing";
    updateButtons();
  }
}

function updateButtons() {
  undoBtn.disabled = mode !== "playing" || undoStack.length === 0;
  restartBtn.disabled = mode !== "playing";
  solveBtn.disabled = mode === "rewinding" || mode === "shuffling";
  solveBtn.textContent = mode === "solving" ? "■ Stop" : "💡 Show solution";
  [...difficultyEl.children].forEach((b, i) => b.setAttribute("aria-pressed", i === difficulty));
}

// Difficulty selector: name plus "signal bars"; every click starts a new puzzle of that difficulty.
function createDifficultyButtons() {
  DIFFICULTIES.forEach((d, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.title = `${d.colors} colors, ${d.colors + FREE_STACKS} stacks`;
    const bars = DIFFICULTIES.map((_, k) => `<i class="${k <= i ? "on" : ""}"></i>`).join("");
    button.innerHTML = `<span class="bars level-${i}">${bars}</span>${d.name}`;
    button.addEventListener("click", () => {
      difficulty = i;
      saveDifficulty();
      newGame();
    });
    difficultyEl.appendChild(button);
  });
}

undoBtn.addEventListener("click", () => {
  if (mode === "playing" && undoStack.length) undoStep();
});
restartBtn.addEventListener("click", restart);
solveBtn.addEventListener("click", toggleSolution);
nextBtn.addEventListener("click", nextLevel);
window.addEventListener("resize", () => board.layout());

createDifficultyButtons();
newGame();
