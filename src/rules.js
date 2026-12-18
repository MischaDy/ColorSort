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
