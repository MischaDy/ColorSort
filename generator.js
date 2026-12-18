"use strict";

/* Level generation: random layouts that the solver has verified to be solvable. */

/* ---------- Solver ---------- */

// Binary min-heap on `.cost`.
function heapPush(heap, item) {
  let i = heap.length;
  heap.push(item);
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent].cost <= item.cost) break;
    heap[i] = heap[parent];
    i = parent;
  }
  heap[i] = item;
}

function heapPop(heap) {
  const min = heap[0];
  const item = heap.pop();
  if (heap.length) {
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= heap.length) break;
      if (child + 1 < heap.length && heap[child + 1].cost < heap[child].cost) child++;
      if (heap[child].cost >= item.cost) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = item;
  }
  return min;
}

// Lower is better: few color segments, many empty stacks, few moves so far.
function estimateCost(state, depth) {
  let cost = depth * 0.1;
  for (const s of state) {
    if (!s) { cost -= 0.5; continue; }
    cost++;
    for (let k = 1; k < s.length; k++) if (s[k] !== s[k - 1]) cost++;
  }
  return cost;
}

// The order of the stacks does not matter for solvability.
function stateKey(state) {
  return state.slice().sort().join("|");
}

function movesTo(node) {
  const moves = [];
  for (let n = node; n.parent; n = n.parent) moves.push(n.move);
  return moves.reverse();
}

// Best-first search with a node limit.
// Returns the list of moves [[from, to], ...] leading to a solved state, or null if none was found.
function solve(start, nodeLimit = 40000) {
  const seen = new Set([stateKey(start)]);
  const open = [{ state: start, parent: null, move: null, depth: 0, cost: 0 }];
  let nodes = 0;
  while (open.length) {
    const node = heapPop(open);
    if (isSolved(node.state)) return movesTo(node);
    if (++nodes > nodeLimit) return null;

    for (let from = 0; from < node.state.length; from++) {
      const src = node.state[from];
      if (!src || isStackDone(src)) continue;
      const uniform = isUniform(src);
      for (let to = 0; to < node.state.length; to++) {
        if (uniform && node.state[to] === "") continue; // pointless: just relocates a uniform stack
        const next = applyMove(node.state, from, to);
        if (!next) continue;
        const key = stateKey(next);
        if (seen.has(key)) continue;
        seen.add(key);
        const depth = node.depth + 1;
        heapPush(open, { state: next, parent: node, move: [from, to], depth, cost: estimateCost(next, depth) });
      }
    }
  }
  return null;
}

/* ---------- Generator ---------- */

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Stack heights for the start: all blocks spread over the stacks (2..4 each, never exactly 1),
// except for `empties` stacks that start empty.
function randomHeights(colors, empties) {
  const count = colors + FREE_STACKS;
  const total = colors * CAPACITY;
  const randomStack = () => Math.floor(Math.random() * count);

  // Start with an even distribution, then move blocks around at random.
  const heights = Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));
  shuffle(heights);
  for (let n = 0; n < count * 8; n++) {
    const a = randomStack(), b = randomStack();
    if (a !== b && heights[a] > 2 && heights[b] < CAPACITY) { heights[a]--; heights[b]++; }
  }

  const emptied = shuffle([...heights.keys()]).slice(0, empties);
  for (const e of emptied) {
    let left = heights[e];
    heights[e] = 0;
    while (left > 0) {
      const t = randomStack();
      if (!emptied.includes(t) && heights[t] < CAPACITY) { heights[t]++; left--; }
    }
  }
  return heights;
}

function randomState(colors, empties) {
  const blocks = [];
  for (let c = 0; c < colors; c++) for (let k = 0; k < CAPACITY; k++) blocks.push(String(c));
  shuffle(blocks);

  let used = 0;
  return randomHeights(colors, empties).map(h => blocks.slice(used, used += h).join(""));
}

// Per stack, per block: true = secret. The top block and its same-colored neighbours are never secret.
function randomSecrets(state) {
  return state.map(s => {
    const secrets = [...s].map(() => Math.random() < SECRET_CHANCE);
    return secrets.fill(false, s.length - topRun(s));
  });
}

// Returns { state, solution, secrets }.
function generateLevel(colors) {
  for (let attempt = 0; ; attempt++) {
    // Normally empty stacks are rare. If no solvable layout shows up, allow more of them,
    // so that generation always finishes.
    const rare = Math.random() < EMPTY_START_CHANCE ? 1 : 0;
    const empties = attempt < 25 ? rare : attempt < 50 ? 1 : FREE_STACKS;
    const state = randomState(colors, empties);

    if (state.some(isStackDone)) continue; // don't start with finished stacks
    const solution = solve(state);
    if (solution) return { state, solution, secrets: randomSecrets(state) };
  }
}
