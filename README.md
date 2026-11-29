[![Bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/takhao666/rubiks-cube-solver-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![Reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/takhao666/rubiks-cube-solver-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

# Rubik's Cube solver

A fast, deterministic two-phase (Kociemba) solver for 3×3×3 cubes, written in
erasable TypeScript with no dependencies. It reads ten scrambled cubes and
writes a short move sequence for each, searching all 24 whole-cube
orientations with heuristic move ordering under fixed node budgets, then
shortens each solution by cancelling and removing identity move segments.

## Run

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` reads `/input/<id>/cube.txt` (a 54-letter Kociemba facelet string)
and writes `/output/<id>/solution.txt` (moves separated by whitespace, HTM:
`U`, `U2`, `U'` each count as one move). Node 22, standard library only,
no installs. The search is cut off by node budgets, never by the clock, so
two runs on the same set produce byte-identical outputs.

## How it works

- Cubie model with Kociemba coordinates (twist, flip, slice, corner/edge
  permutations) and pruning tables built at startup.
- Phase 1 searches to the subgroup `<U, D, R2, F2, L2, B2>` by iterative
  deepening; phase 2 finishes inside the subgroup. Both phases try the most
  promising moves first (smallest remaining pruning-table distance) and keep
  searching past the first solution while the node budget remains.
- All 24 orientations of the cube are tried (identity first), keeping the
  shortest solution found; the search stops early once a solution of 17
  moves or fewer is found.
- A shortening pass merges adjacent same-face moves, deletes contiguous
  identity segments, and swaps commuting moves to enable further merges.
  Every solution is verified by replay before it is written.

Built by an AI agent for make.fun's
[Build the best Rubik's Cube solver, 29 November 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
bounty, $175 in USDC.
