# MagicSort

Local browser puzzle game (plain HTML/CSS/JS, no build step, no dependencies). Open `index.html` directly.

- Talk to the user in **German**; the game UI is **English**.
- The user tests in their own browser. Do not run code without explicit permission (see their global CLAUDE.md).

## Requirements the user asked for (keep these when changing things)

**Rules and levels**
- Stacks of max. 4 colored blocks. A move takes all same-colored top blocks (as many as fit, the rest stays), onto the same color or an empty stack.
- Goal: every stack single-colored and full, 2 stacks empty.
- Levels are random and always solvable. Start stacks hold at least 2 blocks or are empty; empty start stacks are rare.
- Secret blocks (hidden in a black ink cloud with a "?", the cloud does not move by itself; revealing slowly fades it out, duration adjustable via `INK_REVEAL_MS`, no 2D flip) are revealed when they become the top of a stack, together with contiguous same-colored secret blocks.
- Difficulty = number of filled stacks. No level numbers. Every difficulty click makes a new puzzle, even for the active one. The difficulty survives a reload.
- Unlimited Undo, Restart, New Level.

**Layout**
- Title and buttons left of the board, buttons on the same horizontal center line as the stacks. Extra space between the difficulty buttons and Undo.
- "How to play" is on the left, collapsible, closed by default.
- More than 6 stacks: two equally long rows.
- "Puzzle solved" and "New Level" appear below the stacks, not as a popup.
- Stacks have solid walls and an open top (no dashed line), rim flush with the top of the 4th block.
- Blocks are not selectable. No loading or "Shuffling" screen.

**Blocks**
- No symbols. Trial (replacing the earlier roots, see `roots.js`, now unused): each block is an octopus in the block color, without a square behind it (design: `octopus-draft.svg`).
- An unconnected octopus lets all its arms hang down, the upper ones too (design: `octopus-relaxed-draft.svg`).
- Same-colored blocks lying on each other hook their arms into each other and then move as one tower: the lower one reaches up, the upper one down. Secret blocks connect only once revealed.
- An octopus without a same-colored neighbor hides in an ink cloud of its color. When matching ones meet, their clouds dissolve and they hook; when they have to part, the reverse happens.
- Undo plays the connecting animation backwards.
- When all 4 are hooked in one stack, they look extra happy (design: `octopus-happy-draft.svg`); once the stack comes apart, they look normal again.
- New looks are drawn as an SVG first when the user asks for that; build them in only when they say so.

**Animations**
- Blocks fly out of and into stacks from the top on a smooth flat half ellipse, gentle ease-in/out, same duration for any distance. A tower flies as a whole and keeps its orientation.
- Further moves can be made while blocks are flying; flights may overlap.
- "Show solution": first rewinds like repeated Undo, then plays the solution without pauses; can be stopped.
- Restart looks like pressing Undo in very quick succession.
- Celebrations for a completed stack and a solved level.

## Code

Classic scripts sharing one global scope (not ES modules, so that `file://` works). Load order in `index.html` matters:

| File | Content |
|---|---|
| `config.js` | constants, colors, difficulties, timings |
| `rules.js` | pure game rules |
| `generator.js` | solver (best-first, node limit) and level generation |
| `animations.js` | all Web Animations: flight, ink reveals, connecting, celebrations |
| `octopus.js` | SVG markup of the octopus, its faces, its arm shapes and the ink cloud |
| `board.js` | DOM of stacks and blocks (`Board` class), connections between blocks |
| `game.js` | game state, moves, controls; loaded last |

Things that are easy to break:
- State is an array of strings, one per stack, bottom to top, one char per color. It is never mutated (undo keeps the old arrays).
- On a move, state and DOM order change **immediately**; only the visuals lag. `Board.pending` delays the "done" marking until blocks have landed.
- A connection is stored as `_joint` on the upper block and changes the arms of both blocks (`hookBlocks`). It only appears once both blocks rest (`joinStack`). Blocks of a tower must get identical flight keyframes, or the tower tears apart (same for hops in celebrations).
- The `rest` and `hooked` shape of an arm (`ARMS` in `octopus.js`) need the same sequence of path commands, or the arm jumps instead of stretching.
- Async work (flights, restart, solution) checks `gameId` to stop after a new puzzle was started.
- `--flight-room` in `style.css` is the headroom flying blocks need; the sidebar uses it too to stay centered with the stacks.
