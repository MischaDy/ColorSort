"use strict";

/* The board in the DOM: one element per stack and per block. Block elements persist and are moved
   between stacks, so the DOM order always matches the game state (even while blocks still fly). */

/* ---------- Blocks ---------- */

// dataset.color always holds the true color, also while the block is secret.
function paintBlock(block) {
  const color = COLORS[Number(block.dataset.color)];
  block.classList.remove("secret");
  block.style.background = color.bg;
  block.textContent = color.glyph;
}

function coverBlock(block) {
  block.classList.add("secret");
  block.style.background = "";
  block.textContent = "?";
}

function createBlock(color, secret) {
  const block = document.createElement("div");
  block.className = "block";
  block.dataset.color = color;
  if (secret) coverBlock(block);
  else paintBlock(block);
  return block;
}

// `changed` is called once the block shows its new face.
function revealBlock(block, changed) {
  if (block._revealing) return;
  block._revealing = true;
  flipReveal(block, () => { paintBlock(block); changed(); });
}

function hideBlock(block) {
  block._revealing = false;
  block._hiding = true; // separates it from its neighbours
  flipHide(block, () => { coverBlock(block); block._hiding = false; });
}

// Whether two neighbours look like one block. Flying and secret blocks stay separate.
function belongTogether(a, b) {
  return !!a && !!b && a.dataset.color === b.dataset.color &&
    [a, b].every(x => !x._flight && !x._hiding && !x.classList.contains("secret"));
}

// `block._joint` merges a block with the one below it.
function mergeDown(block, animate) {
  if (block._joint) return;
  block._joint = document.createElement("div");
  block._joint.className = "joint";
  block.appendChild(block._joint);
  if (animate) growJoint(block._joint);
}

function splitDown(block, delay = 0) {
  if (!block._joint) return;
  shrinkJoint(block._joint, delay);
  block._leaving = block._joint; // still visible until the animation is over
  block._joint = null;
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
      return stack;
    });
    this.merge(false);
    this.layout();
    fadeInStacks(this.stacks);
  }

  // Updates which blocks are drawn as one.
  merge(animate = true) {
    this.stacks.forEach(stack => {
      const blocks = [...stack.children];
      blocks.forEach((b, k) => {
        if (belongTogether(b, blocks[k - 1])) mergeDown(b, animate);
        else splitDown(b);
      });
    });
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
  // The topmost block goes first and lands lowest on the target.
  // Returns a promise that resolves when the blocks have landed.
  move(from, to, count) {
    const src = this.stacks[from], dst = this.stacks[to];
    const blocks = [...src.children].slice(-count).reverse(); // top block first
    const pending = this.pending;
    pending[from]++;
    pending[to]++;
    src.classList.remove("done");
    dst.classList.remove("done");

    // Blocks that are still flying from an earlier move start from where they currently are.
    const starts = blocks.map(b => b.getBoundingClientRect());
    const merged = blocks.some(b => b._joint);
    blocks.forEach(b => {
      b._leaving?.remove(); // don't drag along the rest of an earlier separation
      b.getAnimations().forEach(a => a.cancel());
      b.style.transition = "none"; // drop the lift instantly so measuring is exact
      b.classList.remove("lift");
    });
    dst.append(...blocks); // first appended = lowest slot
    const ends = blocks.map(b => b.getBoundingClientRect());

    const rimTop = Math.min(src.getBoundingClientRect().top, dst.getBoundingClientRect().top);
    // Merged blocks come apart one after the other, each right before it takes off.
    const lead = merged ? SPLIT_MS : 0;
    const flights = blocks.map((b, k) => {
      splitDown(b, k * BLOCK_STAGGER_MS);
      // Earlier blocks are drawn on top, so their shrinking joint is not hidden by the next block.
      return flyBlock(b, starts[k], ends[k], rimTop, lead + k * BLOCK_STAGGER_MS, 10 + count - k);
    });
    this.merge();
    flights.forEach(f => f.then(() => this.merge()));

    return Promise.all(flights).then(() => {
      pending[from]--;
      pending[to]--;
    });
  }

  // Lets all blocks fly at once to new places; `targets` lists the block elements of each stack,
  // bottom to top. Each stack is emptied from the top and filled from the bottom, so flight times
  // differ. Returns a promise that resolves when all blocks have landed.
  rearrange(targets) {
    const sources = this.stacks.map(stack => [...stack.children]);
    const takeOff = new Map(), landing = new Map(), starts = new Map(), rank = new Map();

    sources.forEach(blocks => {
      const wait = SPLIT_MS + Math.random() * SHUFFLE_SPREAD_MS;
      [...blocks].reverse().forEach((b, depth) => {
        takeOff.set(b, wait + depth * SHUFFLE_STAGGER_MS);
        rank.set(b, CAPACITY - depth); // earlier blocks are drawn on top
        starts.set(b, b.getBoundingClientRect());
      });
    });
    targets.forEach((blocks, i) => {
      // The first block arrives once the stack's old blocks are out of the way.
      let time = Math.max(0, ...sources[i].map(b => takeOff.get(b))) + SHUFFLE_CLEAR_MS;
      blocks.forEach(b => {
        time = Math.max(time, takeOff.get(b) + FLIGHT_MS);
        landing.set(b, time);
        time += SHUFFLE_STAGGER_MS;
      });
    });

    takeOff.forEach((delay, b) => splitDown(b, delay - SPLIT_MS));
    this.stacks.forEach((stack, i) => stack.append(...targets[i]));
    const rims = this.stacks.map(stack => stack.getBoundingClientRect().top);
    const flights = [];
    targets.forEach((blocks, i) => blocks.forEach(b => {
      const start = starts.get(b);
      const from = sources.findIndex(s => s.includes(b));
      const delay = takeOff.get(b);
      flights.push(flyBlock(b, start, b.getBoundingClientRect(), Math.min(rims[from], rims[i]),
        delay, 10 + rank.get(b), landing.get(b) - delay));
    }));
    flights.forEach(f => f.then(() => this.merge()));
    return Promise.all(flights);
  }

  isIdle() {
    return this.pending.every(p => p === 0);
  }

  // Reveals each top block plus all directly below it with the same color (all at once).
  revealTops(state) {
    this.stacks.forEach((stack, i) => {
      const top = [...stack.children].slice(state[i].length - topRun(state[i]));
      top.filter(b => b.classList.contains("secret")).forEach(b => revealBlock(b, () => this.merge()));
    });
  }

  // Turns the blocks that started as secret face down again.
  restoreSecrets(secrets) {
    this.stacks.forEach((stack, i) => [...stack.children].forEach((b, k) => {
      if (secrets[i][k] && !b.classList.contains("secret")) hideBlock(b);
    }));
    this.merge();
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
