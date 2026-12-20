# ColorSort

Local browser puzzle game (plain HTML/CSS/JS, no build step, no dependencies). Open `index.html` directly.

- Talk to the user in **German**; the game UI is **English**.
- The user tests in their own browser. Do not run code without explicit permission (see their global CLAUDE.md).

## Requirements the user asked for (keep these when changing things)

**Rules and levels**
- Stacks of max. 4 colored blocks. A move takes all same-colored top blocks (as many as fit, the rest stays), onto the same color or an empty stack.
- Goal: every stack single-colored and full, 2 stacks empty.
- Levels are random and always solvable. Start stacks hold at least 2 blocks or are empty; empty start stacks are rare.
- Secret blocks ("?", one solid color) are revealed when they become the top of a stack, together with contiguous same-colored secret blocks.
- Difficulty = number of filled stacks. No level numbers. Every difficulty click makes a new puzzle, even for the active one. The difficulty survives a reload.
- Unlimited Undo, Restart, New Level.

**Layout**
- Title and buttons left of the board, buttons on the same horizontal center line as the stacks. Extra space between the difficulty buttons and Undo.
- "How to play" is on the left, collapsible, closed by default.
- More than 6 stacks: two equally long rows.
- Mobile-friendly: smaller board on small screens (portrait: controls above, "How to play" at the bottom; landscape phones: controls on the left). Board sizes come from the CSS variables in `style.css`.
- "Puzzle solved" and "New Level" appear below the stacks, not as a popup.
- Stacks have solid walls and an open top (no dashed line), rim flush with the top of the 4th block.
- Same-colored blocks lying on each other merge into one shape (no gap, no rounded corners between them). Secret blocks only once revealed, flying blocks only after landing. Merging is animated from the top and bottom towards the middle, separating is the reverse; flying blocks come apart one after the other, each right before take-off.
- Block symbols are not selectable. No loading or "Shuffling" screen.

**Animations**
- Blocks fly out of and into stacks from the top on a smooth flat half ellipse, gentle ease-in/out, same duration for any distance. The top block goes first and lands lowest.
- Further moves can be made while blocks are flying; flights may overlap.
- "Show solution": first rewinds like repeated Undo, then plays the solution without pauses; can be stopped.
- Restart looks like pressing Undo in very quick succession.
- "New Level" after solving reuses the blocks: the future secret blocks turn face down, then all fly to their new places wildly and in parallel, about as quickly as a Restart (direct flights, no intermediate stops). Difficulty buttons still build a fresh board.
- Celebrations for a completed stack and a solved level.

## Code

Classic scripts sharing one global scope (not ES modules, so that `file://` works). Load order in `index.html` matters:

| File | Content |
|---|---|
| `config.js` | constants, colors, difficulties, timings |
| `rules.js` | pure game rules |
| `generator.js` | solver (best-first, node limit) and level generation |
| `animations.js` | all Web Animations: flight, secret flips, celebrations |
| `board.js` | DOM of stacks and blocks (`Board` class) |
| `game.js` | game state, moves, controls; loaded last |

Things that are easy to break:
- State is an array of strings, one per stack, bottom to top, one char per color. It is never mutated (undo keeps the old arrays).
- On a move, state and DOM order change **immediately**; only the visuals lag. `Board.pending` delays the "done" marking until blocks have landed.
- Async work (flights, restart, solution) checks `gameId` to stop after a new puzzle was started.
- `--flight-room` in `style.css` is the headroom flying blocks need; the sidebar uses it too to stay centered with the stacks.
