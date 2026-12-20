"use strict";

/* Tuning values shared by all scripts. */

const CAPACITY = 4; // blocks per stack
const FREE_STACKS = 2; // stacks that are empty at the end
const MAX_STACKS_PER_ROW = 6; // more stacks than this are split into two equal rows

// Harder = more colors, i.e. more filled stacks.
const DIFFICULTIES = [
  { name: "Easy", colors: 4 },
  { name: "Medium", colors: 6 },
  { name: "Hard", colors: 8 },
  { name: "Expert", colors: 10 },
];
const DEFAULT_DIFFICULTY = 1; // index into DIFFICULTIES

const EMPTY_START_CHANCE = 0.12; // chance that a level starts with one empty stack
const SECRET_CHANCE = 0.4; // chance that a (non-top) block starts as a secret block

const FLIGHT_MS = 750; // duration of one block flight, same for every distance
const BLOCK_STAGGER_MS = 150; // delay between the blocks of one move
const MERGE_MS = 320; // two blocks growing together
const SPLIT_MS = 200; // ... and coming apart, right before take-off
const REWIND_STEP_MS = 90; // pause between two undo steps on restart
const SOLUTION_SPEED = 1; // "Show solution": 1 = normal, 4 = four times as fast, 0.5 = half (must be > 0)
// Flying to a new level. Two variants to compare:
// "history": like Restart, rewinding a made-up move history that ignores the color rules
// "direct": every block flies straight to its new place (uses the SHUFFLE_ values)
const NEW_LEVEL_ANIMATION = "history";
const FLIP_HIDE_MS = 400; // blocks turning face down before take-off
const SHUFFLE_SPREAD_MS = 400; // the stacks start at random times within this span
const SHUFFLE_STAGGER_MS = 100; // delay between the blocks leaving or reaching the same stack
const SHUFFLE_CLEAR_MS = 400; // from the last take-off of a stack to the first landing in it
const WIN_DELAY_MS = 800; // pause before the level celebration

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
