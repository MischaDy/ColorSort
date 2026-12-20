"use strict";

/* All scripted animations (Web Animations API). They only change visuals, never the game. */

/* ---------- Block flight ---------- */

// Path relative to the landing position: straight up out of the source stack, a flat half ellipse
// across, straight down into the target. A half ellipse is vertical at both ends, so it joins the
// straight parts without any sudden change of direction (and the solid walls are never crossed).
// `scale` shrinks the arc together with the blocks on small screens.
function flightPath(dx, dy, apex, scale) {
  const radiusY = Math.min(Math.max(Math.abs(dx) * 0.22, 45 * scale), 80 * scale);
  const points = [[dx, dy]];
  const STEPS = 48;
  for (let n = 0; n <= STEPS; n++) {
    const angle = Math.PI * n / STEPS;
    points.push([dx * (1 + Math.cos(angle)) / 2, apex - radiusY * Math.sin(angle)]);
  }
  points.push([0, 0]);
  return points;
}

// Keyframe offsets proportional to the path length; the easing of the animation then accelerates
// and decelerates smoothly over the whole flight.
function pathKeyframes(points) {
  const lengths = [0];
  for (let n = 1; n < points.length; n++) {
    const [x0, y0] = points[n - 1], [x1, y1] = points[n];
    lengths.push(lengths[n - 1] + Math.hypot(x1 - x0, y1 - y0));
  }
  const total = lengths[lengths.length - 1] || 1;
  return points.map(([x, y], n) => ({ transform: `translate(${x}px, ${y}px)`, offset: lengths[n] / total }));
}

// Animates `block`, which already sits at its new place (rect `end`), from rect `start` to there.
// `rimTop` is the screen y of the stack walls the block has to clear.
// Returns a promise that resolves when the flight is over (also if a later move takes over).
function flyBlock(block, start, end, rimTop, delay, zIndex, duration = FLIGHT_MS) {
  const dx = start.left - end.left;
  const dy = start.top - end.top;
  const apex = Math.min(dy, rimTop - 6 - end.height - end.top);

  block.style.zIndex = zIndex;
  const flight = block.animate(pathKeyframes(flightPath(dx, dy, apex, end.height / 50)), {
    duration,
    delay,
    easing: "cubic-bezier(0.35, 0.1, 0.65, 0.9)", // gentle ease-in and ease-out
    fill: "backwards",
  });
  block._flight = flight;
  return flight.finished.then(() => {
    if (block._flight !== flight) return; // already flying again
    block._flight = null;
    block.style.transition = "";
    block.style.zIndex = "";
  }, () => {});
}

/* ---------- Secret block flips ---------- */

// Flip in two halves: the block stays secret while it turns away (after the covering blocks
// have lifted off), and `show` reveals its color as it turns back.
function flipReveal(block, show) {
  block.animate(
    [{ transform: "scaleX(1)" }, { transform: "scaleX(0.05)" }],
    { duration: 170, delay: 250, easing: "ease-in" }
  ).finished.then(() => {
    show();
    block.animate([
      { transform: "scaleX(0.05)" },
      { transform: "scale(1.12)", offset: 0.65 },
      { transform: "scale(1)" },
    ], { duration: 270, easing: "ease-out" });
  }, show); // cancelled because the block is already being moved again: just show the color
}

// The mirror image of flipReveal; `cover` turns the block secret again.
function flipHide(block, cover) {
  block.animate(
    [{ transform: "scaleX(1)" }, { transform: "scaleX(0.05)" }],
    { duration: 170, easing: "ease-in" }
  ).finished.then(() => {
    cover();
    block.animate([{ transform: "scaleX(0.05)" }, { transform: "scaleX(1)" }], { duration: 200, easing: "ease-out" });
  }, () => {});
}

/* ---------- Merging blocks ---------- */

// The visible part of a joint: two strips, one from its top edge and one from its bottom edge,
// each `h` percent high.
function jointStrips(h) {
  return { clipPath: `polygon(0 0, 100% 0, 100% ${h}%, 0 ${h}%, 0 ${100 - h}%, 100% ${100 - h}%, 100% 100%, 0 100%)` };
}
const JOINT_CLOSED = jointStrips(50);
const JOINT_OPEN = jointStrips(0);

// The connection grows from the top and the bottom towards the middle.
function growJoint(joint) {
  joint.animate([JOINT_OPEN, JOINT_CLOSED], { duration: MERGE_MS, easing: "ease-in-out" });
}

// The reverse; removes the joint afterwards.
function shrinkJoint(joint, delay) {
  joint.animate([JOINT_CLOSED, JOINT_OPEN], { duration: SPLIT_MS, delay, easing: "ease-in-out", fill: "both" })
    .onfinish = () => joint.remove();
}

/* ---------- Board ---------- */

// Small fade-in for the stacks of a new puzzle, one after the other.
function fadeInStacks(stacks) {
  stacks.forEach((el, i) => el.animate(
    [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }],
    { duration: 380, delay: i * 40, easing: "ease-out", fill: "backwards" }
  ));
}

/* ---------- Celebrations ---------- */

// Adds a particle to the effect layer; it removes itself when its animation is over.
function spawnParticle(css, keyframes, timing) {
  const p = document.createElement("span");
  p.className = "particle";
  p.style.cssText = css;
  document.getElementById("fx").appendChild(p);
  p.animate(keyframes, timing).onfinish = () => p.remove();
}

function burst(x, y, color, count, distance) {
  for (let n = 0; n < count; n++) {
    const size = 5 + Math.random() * 5;
    const angle = Math.random() * Math.PI * 2;
    const d = distance * (0.5 + Math.random() * 0.7);
    spawnParticle(
      `width:${size}px;height:${size}px;border-radius:50%;background:${color};left:${x}px;top:${y}px`,
      [
        { transform: "translate(0,0) scale(1)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * d}px, ${Math.sin(angle) * d}px) scale(0.2)`, opacity: 0 },
      ],
      { duration: 550 + Math.random() * 300, easing: "cubic-bezier(.2,.8,.3,1)" }
    );
  }
}

// Small celebration when a stack is completed.
function celebrateStack(el, color) {
  el.animate(
    [{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: "0 0 0 16px transparent" }],
    { duration: 700, easing: "ease-out" }
  );
  // All blocks hop together, as they are one shape.
  [...el.children].forEach(b => b.animate([
    { transform: "translateY(0)" },
    { transform: "translateY(-14px)", offset: 0.4 },
    { transform: "translateY(0)" },
  ], { duration: 480, easing: "ease-out" }));
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, color, 14, 70);
}

// Wave through the finished stacks.
function waveStacks(stacks) {
  stacks.forEach((el, i) => [...el.children].forEach(b => b.animate([
    { transform: "translateY(0)" },
    { transform: "translateY(-20px)", offset: 0.35 },
    { transform: "translateY(0)" },
  ], { duration: 600, delay: i * 90, easing: "ease-in-out" })));
}

function rainConfetti() {
  const width = window.innerWidth;
  const fall = window.innerHeight + 60;
  for (let n = 0; n < 110; n++) {
    const color = COLORS[n % COLORS.length].bg;
    const size = 7 + Math.random() * 7;
    const sway = (Math.random() - 0.5) * 240;
    spawnParticle(
      `width:${size}px;height:${size * 0.6}px;background:${color};left:${Math.random() * width}px;top:-20px`,
      [
        { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${sway}px, ${fall}px) rotate(${(Math.random() - 0.5) * 1440}deg)`, opacity: 1 },
      ],
      { duration: 1800 + Math.random() * 1600, delay: Math.random() * 600, easing: "cubic-bezier(.3,.2,.6,1)", fill: "backwards" }
    );
  }
}
