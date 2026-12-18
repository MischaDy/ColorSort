"use strict";

/* All scripted animations (Web Animations API). They only change visuals, never the game. */

/* ---------- Block flight ---------- */

// Path relative to the landing position: straight up out of the source stack, a flat half ellipse
// across, straight down into the target. A half ellipse is vertical at both ends, so it joins the
// straight parts without any sudden change of direction (and the solid walls are never crossed).
function flightPath(dx, dy, apex, maxRadius) {
  const radiusY = Math.min(Math.max(Math.abs(dx) * 0.22, 45), 80, maxRadius);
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
// `clearance` is the y offset (relative to the landing position) at which the whole moving tower is
// above the stack walls; all blocks of a tower get the same values and therefore stay together.
// Returns a promise that resolves when the flight is over (also if a later move takes over).
function flyBlock(block, start, end, clearance, maxRadius, delay) {
  const dx = start.left - end.left;
  const dy = start.top - end.top;
  const apex = Math.min(dy, clearance);

  block.style.zIndex = 10;
  const flight = block.animate(pathKeyframes(flightPath(dx, dy, apex, maxRadius)), {
    duration: FLIGHT_MS,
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

/* ---------- Ink clouds ---------- */

// Fades a cloud away (`clear`) or back in; it spreads a little as it thins out.
function fadeCloud(cloud, clear, timing) {
  const frames = [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.3)" }];
  return cloud.animate(clear ? frames : frames.reverse(), timing);
}

// Dissolves the colored cloud around a lonely octopus (`open`) or closes it again.
// Returns whether anything changed.
function setCloudOpen(block, open, animate, delay) {
  if (block.classList.contains("open") === open) return false;
  const cloud = block.querySelector(".tint");
  const octopus = block.querySelector(".octopus");
  [cloud, octopus].forEach(el => el.getAnimations().forEach(a => a.cancel()));
  block.classList.toggle("open", open); // the end state
  if (animate) {
    const timing = { duration: CLOUD_MS, delay, easing: "ease-in-out", fill: "backwards" };
    fadeCloud(cloud, open, timing);
    octopus.animate([{ opacity: open ? 0 : 1 }, { opacity: open ? 1 : 0 }], timing);
  }
  return true;
}

// Secret blocks: `show` gives the block its color; the black cloud stays until the covering blocks
// have lifted off. Returns a promise that resolves when it is gone.
function inkReveal(block, show) {
  show();
  return fadeCloud(block.querySelector(".black"), true,
    { duration: INK_REVEAL_MS, delay: 250, easing: "ease-in-out", fill: "backwards" }).finished.catch(() => {});
}

// The reverse; `cover` turns the block secret once the black cloud has closed around it.
function inkHide(block, cover) {
  const animation = fadeCloud(block.querySelector(".black"), false,
    { duration: 400, easing: "ease-in-out", fill: "forwards" });
  block._hiding = [animation];
  return animation.finished.then(() => {
    cover();
    animation.cancel(); // the secret styles take over
  }).catch(() => {}); // cancelled because the block is being moved again
}

/* ---------- Connecting blocks ---------- */

// Hooks `upper` to `lower` (`connect` = true) or takes them apart again. First both stretch their
// arms towards each other, then the hooks link. Disconnecting plays the same backwards.
// Without `animate` the end state is set right away; `wait` postpones the whole animation.
function hookBlocks(upper, lower, connect, animate, wait) {
  // Sets the end state and animates towards it from the other one, during `start`..`end` of JOIN_MS.
  const change = (el, apply, from, to, start, end) => {
    el.getAnimations().forEach(a => a.cancel());
    apply();
    if (!animate) return;
    el.animate([from, to], {
      delay: wait + (connect ? start : JOIN_MS - end),
      duration: end - start,
      easing: "ease-in-out",
      fill: "backwards",
    });
  };

  // Browsers that cannot animate the path shape (`d`) simply switch to the new shape.
  const stretch = (block, name) => {
    const { rest, hooked } = ARMS[name];
    const [from, to] = connect ? [rest, hooked] : [hooked, rest];
    block.querySelectorAll(`.${name}`).forEach(path => change(path,
      () => path.setAttribute("d", to),
      { d: `path("${from}")` }, { d: `path("${to}")` }, 0, JOIN_MS * 0.8));
  };
  stretch(upper, "down");
  stretch(lower, "up");

  const link = upper.querySelector(".link");
  const [from, to] = connect ? [0, 1] : [1, 0];
  change(link, () => { link.style.opacity = to; }, { opacity: from }, { opacity: to }, JOIN_MS * 0.75, JOIN_MS);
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

// Small celebration when a stack is completed, right after its blocks have connected.
// The stack is one tower by then, so all blocks hop together.
function celebrateStack(el, color) {
  const delay = CLOUD_LEAD_MS + JOIN_MS;
  el.animate(
    [{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: "0 0 0 16px transparent" }],
    { duration: 700, delay, easing: "ease-out" }
  );
  [...el.children].forEach(b => b.animate([
    { transform: "translateY(0)" },
    { transform: "translateY(-14px)", offset: 0.4 },
    { transform: "translateY(0)" },
  ], { duration: 480, delay, easing: "ease-out" }));
  setTimeout(() => {
    if (!el.isConnected) return; // a new puzzle was started meanwhile
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, color, 14, 70);
  }, delay);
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
    const color = COLORS[n % COLORS.length];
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
