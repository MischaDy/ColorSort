"use strict";

/* The root drawing on the blocks. It is the same on every block (viewBox = block size).
   Three roots run from top to bottom. They start and end at the same x positions, so the roots of
   two stacked blocks can grow together. */

const ROOT_PORTS = [12, 24, 36]; // x positions where the roots connect

const BLOCK_ROOTS = `<svg class="roots" viewBox="0 0 48 50" aria-hidden="true">
  <path d="M12 8C12 15 17 20 12 28S12 37 12 42"/>
  <path d="M24 8C24 16 19 19 23 26S24 35 24 42"/>
  <path d="M36 8C36 14 31 19 35 26S36 36 36 42"/>
  <path class="branch" d="M21.5 22C18 23 17 28 13 30M23 31C27 32 30 36 35.5 37"/>
  <path class="branch" d="M12 8V4M24 8V3.5M36 8V4M12 42V46M24 42V46.5M36 42V46"/>
  <path class="hair" d="M12.5 19C9 20 8 24 5 25M35 19C39 20 40 23 43 23M24 37C20 38 19 41 17 42M35 29C39 30 40 34 43 35"/>
</svg>`;

// The piece between two connected blocks. It hides the gap between them (and the rounded corners next
// to it) and continues the roots; each one grows from both sides and meets in the middle.
// Its top is at y = 42 of the upper block, its bottom at y = 8 of the lower one.
const JOINT_PARTS = `<div class="joint-fill"></div>
<svg viewBox="0 0 48 20" aria-hidden="true">${ROOT_PORTS.map(x =>
  `<path pathLength="1" d="M${x} 0V10.5"/><path pathLength="1" d="M${x} 20V9.5"/>`).join("")}</svg>`;
