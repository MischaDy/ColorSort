"use strict";

/* The board in the DOM: one element per stack and per block. Block elements persist and are moved
   between stacks, so the DOM order always matches the game state (even while blocks still fly). */

/* ---------- Blocks ---------- */

// dataset.color always holds the true color, also while the block is secret.
function paintBlock(block) {
  block.classList.remove("secret");
  block.style.setProperty("--color", COLORS[Number(block.dataset.color)]);
}

function coverBlock(block) {
  block.classList.add("secret");
  block.style.removeProperty("--color");
}

function createBlock(color, secret) {
  const block = document.createElement("div");
  block.className = "block";
  block.dataset.color = color;
  block.innerHTML = OCTOPUS + INK_CLOUDS;
  if (secret) coverBlock(block);
  else paintBlock(block);
  return block;
}

function revealBlock(block) {
  block._flipping = true;
  return inkReveal(block, () => paintBlock(block)).then(() => { block._flipping = false; });
}

function hideBlock(block) {
  block._flipping = true;
  inkHide(block, () => coverBlock(block)).then(() => { block._flipping = false; });
}

/* ---------- Connections ---------- */

// `block._joint` is the block below that `block` is hooked to, `_holder` of that one points back.
// A tower is a run of connected blocks. An octopus without any connection hides in a cloud.

// A block can only get connected while it shows its color and rests in its place.
function isSettled(block) {
  return !block._flight && !block._flipping && !block.classList.contains("secret");
}

// First the clouds dissolve, then the arms hook into each other.
function joinBlock(block, below, animate) {
  if (block._joint) return;
  block._joint = below;
  below._holder = block;
  const opened = [block, below].filter(b => setCloudOpen(b, true, animate, 0));
  hookBlocks(block, below, true, animate, opened.length ? CLOUD_LEAD_MS : 0);
}

// Returns whether there was a connection to take apart.
function unjoinBlock(block) {
  const below = block._joint;
  if (!below) return false;
  block._joint = null;
  below._holder = null;
  hookBlocks(block, below, false, true, 0);
  [block, below].filter(b => !b._joint && !b._holder)
    .forEach(b => setCloudOpen(b, false, true, JOIN_MS * 0.6)); // closes as the arms let go
  return true;
}

// Connects all neighbours of the same color in a stack. Blocks that are still flying or flipping are
// skipped; this is called again when they are done.
function joinStack(stack, animate) {
  const blocks = [...stack.children];
  for (let k = 1; k < blocks.length; k++) {
    const block = blocks[k], below = blocks[k - 1];
    if (block.dataset.color === below.dataset.color && isSettled(block) && isSettled(below)) {
      joinBlock(block, below, animate);
    }
  }
}

/* ---------- Board ---------- */

class Board {
  constructor(el, onStackClick) {
    this.el = el;
    this.onStackClick = onStackClick;
    this.stacks = []; // stack elements
    this.pending = []; // per stack: number of moves currently flying from/to it
  }

  // Replaces the whole board. Flights of the previous board no longer count.
  build(state, secrets) {
    this.pending = state.map(() => 0);
    this.el.innerHTML = "";
    this.stacks = state.map((s, i) => {
      const stack = document.createElement("div");
      stack.className = "stack";
      stack.append(...[...s].map((color, k) => createBlock(color, secrets[i][k])));
      stack.addEventListener("click", () => this.onStackClick(i));
      this.el.appendChild(stack);
      joinStack(stack, false);
      return stack;
    });
    this.layout();
    fadeInStacks(this.stacks);
  }

  // Up to MAX_STACKS_PER_ROW stacks in one row, otherwise two equally long rows
  // (the number of stacks is always even). Very narrow windows wrap further.
  layout() {
    const n = this.stacks.length;
    if (!n) return;
    const width = this.stacks[0].offsetWidth;
    const gap = parseFloat(getComputedStyle(this.el).columnGap);
    let cols = n > MAX_STACKS_PER_ROW ? n / 2 : n;
    if (cols * width + (cols - 1) * gap > this.el.clientWidth) cols = Math.ceil(cols / 2);
    this.el.style.setProperty("--cols", cols);
  }

  // Highlights the selected stack and lifts its top blocks (`selected` = null: nothing).
  // Only toggles classes on the persistent elements, so CSS transitions can run.
  showSelection(state, selected) {
    this.stacks.forEach((stack, i) => {
      const isSelected = selected === i;
      const firstLifted = state[i].length - topRun(state[i]);
      stack.classList.toggle("selected", isSelected);
      [...stack.children].forEach((b, k) => b.classList.toggle("lift", isSelected && k >= firstLifted));
    });
  }

  // Moves the top `count` blocks from stack `from` to stack `to` and animates the flight (FLIP).
  // They fly together and keep their order. A connection to the blocks that stay comes apart before
  // the take-off, and they connect to matching blocks after landing.
  // Returns a promise that resolves when the blocks have landed.
  move(from, to, count) {
    const src = this.stacks[from], dst = this.stacks[to];
    const blocks = [...src.children].slice(-count); // bottom -> top
    const pending = this.pending;
    pending[from]++;
    pending[to]++;
    src.classList.remove("done");
    dst.classList.remove("done");

    // Blocks that are still flying from an earlier move start from where they currently are.
    const starts = blocks.map(b => b.getBoundingClientRect());
    blocks.forEach(b => {
      b.getAnimations().forEach(a => a.cancel());
      b._hiding?.forEach(a => a.cancel()); // moved again before the ink closed: stays visible
      b.style.transition = "none"; // drop the lift instantly so measuring is exact
      b.classList.remove("lift");
    });
    const delay = unjoinBlock(blocks[0]) ? JOIN_MS : 0;
    dst.append(...blocks);
    const ends = blocks.map(b => b.getBoundingClientRect());

    const rimTop = Math.min(src.getBoundingClientRect().top, dst.getBoundingClientRect().top);
    const bottom = ends[0].bottom;
    const clearance = rimTop - 6 - bottom;
    // Tall towers fly a flatter curve, so that they don't leave the room above the board.
    const flightRoom = parseFloat(getComputedStyle(this.el).paddingTop);
    const maxRadius = Math.max(24, flightRoom + 16 - (bottom - ends[count - 1].top));
    const flights = blocks.map((b, k) => flyBlock(b, starts[k], ends[k], clearance, maxRadius, delay));

    return Promise.all(flights).then(() => {
      pending[from]--;
      pending[to]--;
      joinStack(dst, true);
    });
  }

  isIdle() {
    return this.pending.every(p => p === 0);
  }

  // Reveals each top block plus all directly below it with the same color (all at once).
  // Once revealed, they connect.
  revealTops(state) {
    this.stacks.forEach((stack, i) => {
      const top = [...stack.children].slice(state[i].length - topRun(state[i]));
      top.filter(b => b.classList.contains("secret") && !b._flipping)
        .forEach(b => revealBlock(b).then(() => joinStack(b.parentElement, true)));
    });
  }

  // Turns the blocks that started as secret face down again (and disconnects them).
  restoreSecrets(secrets) {
    this.stacks.forEach((stack, i) => [...stack.children].forEach((b, k) => {
      if (!secrets[i][k] || b.classList.contains("secret")) return;
      unjoinBlock(b);
      if (b.nextElementSibling) unjoinBlock(b.nextElementSibling);
      hideBlock(b);
    }));
  }

  // Marks completed stacks; returns indices of stacks that just became complete.
  // Stacks with blocks still in flight are skipped until they have landed.
  markDone(state) {
    const newly = [];
    this.stacks.forEach((stack, i) => {
      if (this.pending[i] > 0) return;
      const done = isStackDone(state[i]);
      if (done && !stack.classList.contains("done")) newly.push(i);
      stack.classList.toggle("done", done);
    });
    return newly;
  }

  // Brief shake to show that a move is not allowed.
  shake(i) {
    const stack = this.stacks[i];
    stack.classList.add("shake");
    setTimeout(() => stack.classList.remove("shake"), 300);
  }
}
