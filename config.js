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
const INK_REVEAL_MS = 1400; // an ink cloud dissolving from a secret block
const JOIN_MS = 360; // two blocks growing together (or coming apart)
const CLOUD_MS = 450; // the colored cloud of a lonely octopus dissolving (or closing again)
const CLOUD_LEAD_MS = 270; // head start of the dissolving clouds before the arms stretch
const REWIND_STEP_MS = 90; // pause between two undo steps on restart
const WIN_DELAY_MS = 800; // pause before the level celebration

const COLORS = [
  "#e5484d",
  "#3e8ef7",
  "#46c35f",
  "#f5c33b",
  "#a35ee8",
  "#ff8c42",
  "#f27fc4",
  "#33d1d6",
  "#a87450",
  "#dfe3ee",
];
