"use strict";

/* Game rules (pure functions, no DOM).
   A state is an array of strings; each string is one stack, bottom -> top,
   one char per block, naming its color ("0".."9"). */

// Number of same-colored blocks at the top of a stack.
function topRun(stack) {
  let run = 0;
  while (run < stack.length && stack[stack.length - 1 - run] === stack[stack.length - 1]) run++;
  return run;
}

function isUniform(stack) {
  return topRun(stack) === stack.length;
}

function isStackDone(stack) {
  return stack.length === CAPACITY && isUniform(stack);
}

function isSolved(state) {
  return state.every(s => s === "" || isStackDone(s));
}

// Plans how to turn one arrangement of blocks into another, ignoring the color rules: single blocks
// are taken from the top of a stack and put onto any stack with room.
// `start` and `target` are arrays of stacks (bottom -> top) of arbitrary block names; both contain the
// same blocks, and at least FREE_STACKS * CAPACITY slots are free. Returns [[from, to], ...].
function planRearrangement(start, target) {
  const stacks = start.map(s => [...s]);
  const moves = [];

  // Number of blocks at the bottom of stack `i` that are already right and never move again.
  const settled = i => {
    let n = 0;
    while (n < stacks[i].length && stacks[i][n] === target[i][n]) n++;
    return n;
  };
  const move = (from, to) => {
    stacks[to].push(stacks[from].pop());
    moves.push([from, to]);
  };
  // Moves the top block of `from` out of the way, preferably right to where it belongs.
  const putAside = (from, keepFree) => {
    const block = stacks[from][stacks[from].length - 1];
    const free = [...stacks.keys()].filter(i => i !== from && i !== keepFree && stacks[i].length < CAPACITY);
    const final = free.find(i => settled(i) === stacks[i].length && target[i][stacks[i].length] === block);
    move(from, final ?? free.reduce((a, b) => (stacks[b].length < stacks[a].length ? b : a)));
  };
  // The most accessible block named `name` that is not settled yet: { from, index, above }.
  const find = name => {
    let best = null;
    stacks.forEach((stack, from) => {
      for (let index = settled(from); index < stack.length; index++) {
        const above = stack.length - 1 - index;
        if (stack[index] === name && (!best || above < best.above)) best = { from, index, above };
      }
    });
    return best;
  };

  // Each round puts one more block into its place: the one that needs the fewest other moves.
  for (;;) {
    let goal = -1, cost = Infinity;
    target.forEach((want, i) => {
      const n = settled(i);
      if (n === want.length) return;
      const c = stacks[i].length - n + find(want[n]).above;
      if (c < cost) { goal = i; cost = c; }
    });
    if (goal < 0) return moves;

    while (stacks[goal].length > settled(goal)) putAside(goal);
    const { from, index } = find(target[goal][stacks[goal].length]);
    while (stacks[from].length > index + 1) putAside(from, goal);
    move(from, goal);
  }
}

// Returns the new state after moving from stack `from` to stack `to`, or null if the move is illegal.
function applyMove(state, from, to) {
  if (from === to) return null;
  const src = state[from], dst = state[to];
  if (!src || dst.length >= CAPACITY) return null;
  const color = src[src.length - 1];
  if (dst && dst[dst.length - 1] !== color) return null;

  const count = Math.min(topRun(src), CAPACITY - dst.length);
  const next = state.slice();
  next[from] = src.slice(0, src.length - count);
  next[to] = dst + color.repeat(count);
  return next;
}
