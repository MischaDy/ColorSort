"use strict";

/* The octopus that makes up a block (design: octopus-draft.svg; viewBox = block size 48 x 50).
   Two stacked blocks of one color hook into each other: the lower one reaches up with its arms,
   the upper one reaches down with its outer tentacles. */

// Arm shapes of the left side (the right side is mirrored). `rest` and `hooked` consist of the same
// kind of segments, so one can be morphed into the other.
const ARMS = {
  up: {
    rest: "M12 25C8 21.5 4 22.5 3 26C2 29.5 1 32.5 3.5 34.5C6 36.5 9.5 34 7.2 31.8",
    hooked: "M14 28C13.5 24 14.4 20.25 15.4 16.4C16.4 12.5 17.5 8.5 17.5 4C17.5 -6 10 -5 10 6",
  },
  down: {
    rest: "M14 30C13 39 8 44 4.5 43C1.5 42 2 38 5 38.5",
    hooked: "M14 30C12 40 7 43 7 52C7 62 15 62 14.5 51",
  },
  inner: { rest: "M20 31C21 39 20 46 16 47C13 47.5 12 44 15 43" },
};

const MIRROR = "matrix(-1 0 0 1 48 0)";

// All arms in one layer: first all dark outlines, then all colored insides, so crossings look joined.
function armLayer(layer) {
  const arms = Object.entries(ARMS).map(([name, arm]) => `<path class="${name}" d="${arm.rest}"/>`).join("");
  return `<g class="${layer}">${arms}<g transform="${MIRROR}">${arms}</g></g>`;
}

// The arch of the lower block's arm once more, drawn over the tip of the upper block (54px above),
// so that the two hooks are really linked.
const LINK_ARCH = `<path class="outline" d="M16.8 0C15.8 -4 12.5 -4.5 11 -2"/><path class="skin" d="M17 0.7C16 -4 12.5 -4.5 10.8 -1.5"/>`;

// The ink clouds that hide an octopus: overlapping circles [x, y, radius]. A lonely octopus is in a
// cloud of its color ("tint"), a secret one in a "black" cloud with a question mark.
const INK_PUFFS = [[24, 27, 17], [12, 22, 9], [36, 21, 10], [14, 36, 10], [34, 36, 11], [24, 13, 10], [24, 40, 9],
  [5, 44, 2], [43, 8, 1.8]];

// `grow` enlarges the circles, so that a first layer shows as a rim around the second one.
function inkLayer(part, grow) {
  return `<g class="${part}">${INK_PUFFS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + grow}"/>`).join("")}</g>`;
}

function inkCloud(kind, extra = "") {
  return `<svg class="ink ${kind}" viewBox="0 0 48 50" aria-hidden="true">
  ${inkLayer("rim", 1.2)}
  ${inkLayer("body", 0)}
  <path class="swirl" d="M10 24C10 16 18 13 23 16M39 31C39 39 31 43 26 40"/>${extra}</svg>`;
}

// The black one lies on top, so a secret block turns into a colored cloud when it is revealed.
const INK_CLOUDS = inkCloud("tint") + inkCloud("black", `<text x="24" y="34.5">?</text>`);

const OCTOPUS = `<svg class="octopus" viewBox="0 0 48 50" aria-hidden="true">
  ${armLayer("outline")}
  ${armLayer("skin")}
  <path class="head" d="M10 25C8 12 15 5 24 5C33 5 40 12 38 25C37 31 31 34 24 34C17 34 11 31 10 25Z"/>
  <ellipse cx="17" cy="11.5" rx="4" ry="2.5" transform="rotate(-35 17 11.5)" fill="#fff" opacity="0.35"/>
  <g class="face">
    <g class="calm">
      <circle cx="18" cy="22" r="4.6" fill="#fff"/>
      <circle cx="30" cy="22" r="4.6" fill="#fff"/>
      <circle cx="18.8" cy="22.6" r="2.4" fill="#1c2033"/>
      <circle cx="29.2" cy="22.6" r="2.4" fill="#1c2033"/>
      <circle cx="19.6" cy="21.6" r="0.8" fill="#fff"/>
      <circle cx="30" cy="21.6" r="0.8" fill="#fff"/>
      <path class="mouth" d="M21.5 28Q24 30.5 26.5 28"/>
    </g>
    <!-- full stack (design: octopus-happy-draft.svg) -->
    <g class="happy">
      <path d="M14.5 21.5Q18.5 15.5 22 21.5M26 21.5Q29.5 15.5 33.5 21.5" stroke="#1c2033" stroke-width="2.2"/>
      <ellipse cx="14.5" cy="25.5" rx="2.8" ry="1.7" fill="#ffc2cf" opacity="0.85"/>
      <ellipse cx="33.5" cy="25.5" rx="2.8" ry="1.7" fill="#ffc2cf" opacity="0.85"/>
      <path class="laugh" d="M18.5 24.5Q24 25.8 29.5 24.5C29.5 29 27 32 24 32C21 32 18.5 29 18.5 24.5Z" fill="#5c1419"/>
      <path d="M20.8 30.2C22 28.2 26 28.2 27.2 30.2C25.5 32.2 22.5 32.2 20.8 30.2Z" fill="#ff8fa0"/>
    </g>
  </g>
  <g class="link" transform="translate(0 54)">${LINK_ARCH}<g transform="${MIRROR}">${LINK_ARCH}</g></g>
</svg>`;
