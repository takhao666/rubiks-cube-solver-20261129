// Rubik's Cube solver: Kociemba two-phase search, written for this entry.
// Reads /input/<id>/cube.txt (54-letter Kociemba facelets), writes
// /output/<id>/solution.txt. Deterministic: every search is cut off by a
// fixed node budget, never by the clock. Node 22, erasable TypeScript only,
// standard library only.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const MOVE_NAMES = [
  'U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'",
  'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'",
];

// Corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR.
const C_URF = 0; const C_UFL = 1; const C_ULB = 2; const C_UBR = 3;
const C_DFR = 4; const C_DLF = 5; const C_DBL = 6; const C_DRB = 7;
const E_UR = 0; const E_UF = 1; const E_UL = 2; const E_UB = 3;
const E_DR = 4; const E_DF = 5; const E_DL = 6; const E_DB = 7;
const E_FR = 8; const E_FL = 9; const E_BL = 10; const E_BR = 11;

// The six quarter-turns as cubie permutations / orientation deltas.
interface BasicMove { cp: number[]; co: number[]; ep: number[]; eo: number[] }
const BASIC: BasicMove[] = [
  { cp: [C_UBR, C_URF, C_UFL, C_ULB, C_DFR, C_DLF, C_DBL, C_DRB], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [E_UB, E_UR, E_UF, E_UL, E_DR, E_DF, E_DL, E_DB, E_FR, E_FL, E_BL, E_BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [C_DFR, C_UFL, C_ULB, C_URF, C_DRB, C_DLF, C_DBL, C_UBR], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [E_FR, E_UF, E_UL, E_UB, E_BR, E_DF, E_DL, E_DB, E_DR, E_FL, E_BL, E_UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [C_UFL, C_DLF, C_ULB, C_UBR, C_URF, C_DFR, C_DBL, C_DRB], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [E_UR, E_FL, E_UL, E_UB, E_DR, E_FR, E_DL, E_DB, E_UF, E_DF, E_BL, E_BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [C_URF, C_UFL, C_ULB, C_UBR, C_DLF, C_DBL, C_DRB, C_DFR], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [E_UR, E_UF, E_UL, E_UB, E_DF, E_DL, E_DB, E_DR, E_FR, E_FL, E_BL, E_BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [C_URF, C_ULB, C_DBL, C_UBR, C_DFR, C_UFL, C_DLF, C_DRB], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [E_UR, E_UF, E_BL, E_UB, E_DR, E_DF, E_FL, E_DB, E_FR, E_UL, E_DL, E_BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [C_URF, C_UFL, C_UBR, C_DRB, C_DFR, C_DLF, C_ULB, C_DBL], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [E_UR, E_UF, E_UL, E_BR, E_DR, E_DF, E_DL, E_BL, E_FR, E_FL, E_UB, E_DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

class Cube {
  cp: number[]; co: number[]; ep: number[]; eo: number[];
  constructor(o?: Cube) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  cornerMultiply(m: BasicMove): Cube {
    const cp = new Array<number>(8); const co = new Array<number>(8);
    for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = this.cp[from]; co[to] = (this.co[from] + m.co[to]) % 3; }
    this.cp = cp; this.co = co; return this;
  }
  edgeMultiply(m: BasicMove): Cube {
    const ep = new Array<number>(12); const eo = new Array<number>(12);
    for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = this.ep[from]; eo[to] = (this.eo[from] + m.eo[to]) % 2; }
    this.ep = ep; this.eo = eo; return this;
  }
  // move number: face*3 + power (0 quarter, 1 half, 2 counter-quarter)
  turn(m: number): Cube {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }
  apply(moves: number[]): Cube { for (const m of moves) this.turn(m); return this; }
  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
}

const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function cubeFromFacelets(s: string): Cube | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = new Cube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]]; const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

// ---------------------------------------------------------------- coordinates
function cnk(n: number, k: number): number {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
}
function factorial(n: number): number { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }
function rotateLeft(a: number[], l: number, r: number): void {
  const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t;
}
function rotateRight(a: number[], l: number, r: number): void {
  const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t;
}

interface Coord { set(cube: Cube, index: number): Cube; get(cube: Cube): number }

// Index of the permutation of cubies start..end among the corners (or edges).
function permutationIndex(corners: boolean, start: number, end: number, fromEnd = false): Coord {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array<number>(maxOur + 1).fill(0);
  return {
    set(cube: Cube, index: number): Cube {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = (cube as unknown as Record<string, number[]>)[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1); b = (b / (j + 1)) | 0;
        while (k > 0) { rotateRight(our, 0, j); k--; }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = cnk(maxAll - j, x + 1);
          if (a - c >= 0) { perm[j] = our[maxOur - x]; a -= c; x--; }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = cnk(j, x + 1);
          if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; }
        }
      }
      return cube;
    },
    get(cube: Cube): number {
      const perm = (cube as unknown as Record<string, number[]>)[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0; let b = 0; let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) { a += cnk(maxAll - j, x + 1); our[maxOur - x] = perm[j]; x++; }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) { a += cnk(j, x + 1); our[x] = perm[j]; x++; }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) { rotateLeft(our, 0, j); k++; }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD: Record<string, Coord> = {
  twist: {
    set(cube: Cube, twist: number): Cube {
      let parity = 0;
      for (let i = 6; i >= 0; i--) { const ori = twist % 3; twist = (twist / 3) | 0; cube.co[i] = ori; parity += ori; }
      cube.co[7] = (3 - (parity % 3)) % 3; return cube;
    },
    get(cube: Cube): number { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
  },
  flip: {
    set(cube: Cube, flip: number): Cube {
      let parity = 0;
      for (let i = 10; i >= 0; i--) { const ori = flip % 2; flip = (flip / 2) | 0; cube.eo[i] = ori; parity += ori; }
      cube.eo[11] = (2 - (parity % 2)) % 2; return cube;
    },
    get(cube: Cube): number { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

function cornerParity(cube: Cube): number {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
}

// ---------------------------------------------------------------- tables
const N_TWIST = 2187; const N_FLIP = 2048; const N_FRtoBR = 11880;
const N_SLICE1 = 495; const N_SLICE2 = 24;
const N_URFtoDLF = 20160; const N_URtoDF = 20160;
const N_URtoUL = 1320; const N_UBtoDF = 1320; const N_PARITY = 2;

const PARITY_MOVE: number[][] = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];
// Phase 2 moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Moves allowed after a move of face f: no face twice running, opposite
// faces only in the order U D, R L, F B. Index 6 = "no previous move".
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++)
    if (last === 6 || (face !== last && face !== last - 3))
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

interface Tables {
  twist: Int32Array; flip: Int32Array; FRtoBR: Int32Array;
  URFtoDLF: Int32Array; URtoDF: Int32Array; URtoUL: Int32Array; UBtoDF: Int32Array;
  merge: Int32Array;
  sliceTwist: Uint8Array; sliceFlip: Uint8Array;
  sliceURFtoDLFParity: Uint8Array; sliceURtoDFParity: Uint8Array;
}

function moveTable(corners: boolean, coord: string, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        (cube as unknown as Record<string, (m: BasicMove) => Cube>)[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      (cube as unknown as Record<string, (m: BasicMove) => Cube>)[apply](BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) { table[j] = depth + 1; done++; }
      }
    }
  }
  return table;
}

function buildTables(): Tables {
  const T = {} as Tables;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  T.merge = new Int32Array(336 * 336);
  const a = new Cube(); const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { v = -1; break; }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1; const twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1; const flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2; const slice = ((i / 2) | 0) % N_SLICE2; const c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2; const slice = ((i / 2) | 0) % N_SLICE2; const c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  return T;
}

// ---------------------------------------------------------------- search
class Solver {
  T: Tables;
  path: Int8Array;
  best: number[] | null = null;
  bestLen = 99;
  spent = 0;
  budget = 0;
  stop = false;
  // start coordinates of the cube under search
  flip0 = 0; twist0 = 0; frtobr0 = 0; slice0 = 0; parity0 = 0;
  urftodlf0 = 0; urtoul0 = 0; ubtodf0 = 0;

  // Per-depth candidate scratch: phase2 up to 10 candidates x 6 ints
  // (dist, move, urtodf, urftodlf, frtobr, parity); phase1 up to 18 x 5.
  s2: Int32Array;
  s1: Int32Array;
  constructor(T: Tables) {
    this.T = T; this.path = new Int8Array(64);
    this.s2 = new Int32Array(64 * 10 * 6);
    this.s1 = new Int32Array(64 * 18 * 5);
  }

  dist1(flip: number, twist: number, slice: number): number {
    return Math.max(this.T.sliceFlip[N_SLICE1 * flip + slice], this.T.sliceTwist[N_SLICE1 * twist + slice]);
  }
  dist2(urtodf: number, urftodlf: number, frtobr: number, parity: number): number {
    return Math.max(
      this.T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
      this.T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity]);
  }

  phase2(depth: number, togo: number, urtodf: number, urftodlf: number, frtobr: number, parity: number, last: number): boolean {
    if (++this.spent > this.budget) { this.stop = true; return false; }
    if (togo === 0) return this.dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (this.dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    // Candidates ordered by remaining distance (insertion sort, scratch).
    const next = NEXT2[last];
    const base = depth * 60;
    let n = 0;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const a = this.T.URtoDF[urtodf * 18 + m];
      const b = this.T.URFtoDLF[urftodlf * 18 + m];
      const c = this.T.FRtoBR[frtobr * 18 + m];
      const p = PARITY_MOVE[parity][m];
      const d = this.dist2(a, b, c, p);
      if (d > togo - 1) continue;
      const o = base + n * 6;
      this.s2[o] = d; this.s2[o + 1] = m; this.s2[o + 2] = a;
      this.s2[o + 3] = b; this.s2[o + 4] = c; this.s2[o + 5] = p;
      n++;
    }
    for (let i = 1; i < n; i++) {
      const d = this.s2[base + i * 6];
      const m = this.s2[base + i * 6 + 1]; const a = this.s2[base + i * 6 + 2];
      const b = this.s2[base + i * 6 + 3]; const c = this.s2[base + i * 6 + 4];
      const p = this.s2[base + i * 6 + 5];
      let j = i - 1;
      while (j >= 0 && this.s2[base + j * 6] > d) {
        for (let t = 0; t < 6; t++) this.s2[base + (j + 1) * 6 + t] = this.s2[base + j * 6 + t];
        j--;
      }
      const o = base + (j + 1) * 6;
      this.s2[o] = d; this.s2[o + 1] = m; this.s2[o + 2] = a;
      this.s2[o + 3] = b; this.s2[o + 4] = c; this.s2[o + 5] = p;
    }
    for (let i = 0; i < n; i++) {
      const o = base + i * 6;
      this.path[depth] = this.s2[o + 1];
      if (this.phase2(depth + 1, togo - 1, this.s2[o + 2], this.s2[o + 3], this.s2[o + 4], this.s2[o + 5], (this.s2[o + 1] / 3) | 0)) return true;
      if (this.stop) return false;
    }
    return false;
  }

  startPhase2(d1: number): void {
    let urftodlf = this.urftodlf0; let frtobr = this.frtobr0; let parity = this.parity0;
    let urtoul = this.urtoul0; let ubtodf = this.ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = this.path[i];
      urftodlf = this.T.URFtoDLF[urftodlf * 18 + m];
      frtobr = this.T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = this.T.URtoUL[urtoul * 18 + m];
      ubtodf = this.T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = this.T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (this.path[d1 - 1] / 3) | 0;
    const d2min = this.dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < this.bestLen; d2++) {
      if (this.phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        this.best = Array.from(this.path.subarray(0, d1 + d2));
        this.bestLen = d1 + d2;
        return;
      }
      if (this.stop) return;
    }
  }

  phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
    if (++this.spent > this.budget) { this.stop = true; return; }
    if (togo === 0) {
      if (this.dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[this.path[depth - 1]])) this.startPhase2(depth);
      return;
    }
    if (this.dist1(flip, twist, slice) > togo) return;
    // Candidates ordered by remaining distance (insertion sort, scratch).
    const next = NEXT1[last];
    const base = depth * 90;
    let n = 0;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const a = this.T.flip[flip * 18 + m];
      const b = this.T.twist[twist * 18 + m];
      const c = (this.T.FRtoBR[slice * 24 * 18 + m] / 24) | 0;
      const d = this.dist1(a, b, c);
      if (d > togo - 1) continue;
      const o = base + n * 5;
      this.s1[o] = d; this.s1[o + 1] = m; this.s1[o + 2] = a;
      this.s1[o + 3] = b; this.s1[o + 4] = c;
      n++;
    }
    for (let i = 1; i < n; i++) {
      const d = this.s1[base + i * 5];
      const m = this.s1[base + i * 5 + 1]; const a = this.s1[base + i * 5 + 2];
      const b = this.s1[base + i * 5 + 3]; const c = this.s1[base + i * 5 + 4];
      let j = i - 1;
      while (j >= 0 && this.s1[base + j * 5] > d) {
        for (let t = 0; t < 5; t++) this.s1[base + (j + 1) * 5 + t] = this.s1[base + j * 5 + t];
        j--;
      }
      const o = base + (j + 1) * 5;
      this.s1[o] = d; this.s1[o + 1] = m; this.s1[o + 2] = a;
      this.s1[o + 3] = b; this.s1[o + 4] = c;
    }
    for (let i = 0; i < n; i++) {
      const o = base + i * 5;
      this.path[depth] = this.s1[o + 1];
      this.phase1(depth + 1, togo - 1, this.s1[o + 2], this.s1[o + 3], this.s1[o + 4], (this.s1[o + 1] / 3) | 0);
      if (this.stop) return;
    }
  }

  // Search `cube` with a node budget; keeps the shortest solution found.
  // Unlike a first-solution search, this keeps going while budget remains,
  // so longer searches find shorter solutions.
  solve(cube: Cube, budget: number): number[] | null {
    this.flip0 = COORD.flip.get(cube);
    this.twist0 = COORD.twist.get(cube);
    this.frtobr0 = COORD.FRtoBR.get(cube);
    this.slice0 = (this.frtobr0 / 24) | 0;
    this.parity0 = cornerParity(cube);
    this.urftodlf0 = COORD.URFtoDLF.get(cube);
    this.urtoul0 = COORD.URtoUL.get(cube);
    this.ubtodf0 = COORD.UBtoDF.get(cube);
    this.budget = this.spent + budget;
    this.stop = false;
    for (let d1 = 0; d1 < this.bestLen && !this.stop; d1++) {
      this.phase1(0, d1, this.flip0, this.twist0, this.slice0, 6);
    }
    return this.best;
  }
}

// ---------------------------------------------------------------- shortening
// Merge adjacent same-face moves; returns null when the sequence is unchanged.
function normalize(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const n = out.length;
    if (n > 0 && ((out[n - 1] / 3) | 0) === ((m / 3) | 0)) {
      // quarter-turn counts add mod 4 (power 0/1/2 = 1/2/3 quarter turns)
      const sum = (((out[n - 1] % 3) + 1) + ((m % 3) + 1)) % 4;
      if (sum === 0) out.pop();
      else out[n - 1] = ((m / 3) | 0) * 3 + (sum === 2 ? 1 : sum === 1 ? 0 : 2);
    } else out.push(m);
  }
  return out;
}

// Delete any contiguous segment that is the identity (applying it to a
// solved cube leaves it solved); repeat to a fixpoint.
function dropIdentitySegments(moves: number[]): number[] {
  let cur = moves.slice();
  for (;;) {
    let changed = false;
    outer: for (let i = 0; i < cur.length; i++) {
      const c = new Cube();
      for (let j = i; j < cur.length; j++) {
        c.turn(cur[j]);
        if (c.isSolved() && j > i) { cur = cur.slice(0, i).concat(cur.slice(j + 1)); changed = true; break outer; }
      }
    }
    if (!changed) return cur;
  }
}

function shorten(moves: number[]): number[] {
  let cur = normalize(moves);
  cur = dropIdentitySegments(cur);
  // Try swapping adjacent commuting moves (opposite faces) to bring equal
  // faces together, then re-normalize; keep the swap only if it shortens.
  for (;;) {
    let improved = false;
    for (let i = 0; i + 1 < cur.length; i++) {
      const a = (cur[i] / 3) | 0; const b = (cur[i + 1] / 3) | 0;
      if (a === b || Math.abs(a - b) !== 3) continue; // only opposite faces commute
      const trial = cur.slice();
      const t = trial[i]; trial[i] = trial[i + 1]; trial[i + 1] = t;
      const norm = dropIdentitySegments(normalize(trial));
      if (norm.length < cur.length) { cur = norm; improved = true; break; }
    }
    if (!improved) return cur;
  }
}

// ---------------------------------------------------------------- orientations
// A whole-cube reorientation. Solving the reoriented cube and mapping its
// moves back gives a solution of the original cube; different orientations
// give the two-phase search different trees, often a shorter solution.

// 3D coordinates of a facelet: x right (toward R), y up (toward U),
// z toward F. Row-major as the face is seen from outside with U up;
// U's top row is the B side, D's top row is the F side.
function faceletCoord(face: number, r: number, c: number): [number, number, number] {
  switch (face) {
    case 0: return [c - 1, 1, r - 1]; // U
    case 1: return [1, 1 - r, 1 - c]; // R
    case 2: return [c - 1, 1 - r, 1]; // F
    case 3: return [c - 1, -1, 1 - r]; // D
    case 4: return [-1, 1 - r, c - 1]; // L
    default: return [1 - c, 1 - r, -1]; // B
  }
}
function normalOf(face: number): [number, number, number] {
  switch (face) {
    case 0: return [0, 1, 0];
    case 1: return [1, 0, 0];
    case 2: return [0, 0, 1];
    case 3: return [0, -1, 0];
    case 4: return [-1, 0, 0];
    default: return [0, 0, -1];
  }
}
function faceOfNormal(x: number, y: number, z: number): number {
  if (y === 1) return 0;
  if (x === 1) return 1;
  if (z === 1) return 2;
  if (y === -1) return 3;
  if (x === -1) return 4;
  return 5;
}
// Row/col of a facelet on a known face, from its 3D position.
function faceletRC(face: number, x: number, y: number, z: number): [number, number] {
  switch (face) {
    case 0: return [z + 1, x + 1];
    case 1: return [1 - y, 1 - z];
    case 2: return [1 - y, x + 1];
    case 3: return [1 - z, x + 1];
    case 4: return [1 - y, z + 1];
    default: return [1 - y, 1 - x];
  }
}

// Whole-cube rotations (proper rotations, so clockwise stays clockwise).
// Generated by composing two quarter-turns of the whole cube; the group
// they generate is all 24 orientations. Each entry: the inverse rotation
// matrix (row-major, old coords from new coords) and the face map
// (new face -> old face) for mapping solution moves back.
interface Orientation { inv: number[]; map: number[] }
function matMul(a: number[], b: number[]): number[] {
  const o = new Array<number>(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
function matVec(m: number[], x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}
function allOrientations(): Orientation[] {
  const A = [0, -1, 0, 1, 0, 0, 0, 0, 1]; // +90 deg about F
  const B = [1, 0, 0, 0, 0, 1, 0, -1, 0]; // -90 deg about R
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const seen = new Set<string>();
  const mats: number[][] = [I];
  seen.add(I.join(','));
  for (let i = 0; i < mats.length; i++) {
    for (const g of [A, B]) {
      const m = matMul(g, mats[i]);
      const k = m.join(',');
      if (!seen.has(k)) { seen.add(k); mats.push(m); }
    }
  }
  // Identity first, then the rest in generation order.
  return mats.map((m) => {
    const inv = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]; // transpose
    const map = new Array<number>(6);
    for (let nf = 0; nf < 6; nf++) {
      const [x, y, z] = matVec(inv, ...normalOf(nf));
      map[nf] = faceOfNormal(x, y, z);
    }
    return { inv, map };
  });
}
const ORIENTATIONS: Orientation[] = allOrientations();

function reorientFacelets(s: string, o: Orientation): string {
  const out = new Array<string>(54);
  for (let nf = 0; nf < 6; nf++) {
    const [nx, ny, nz] = normalOf(nf);
    const [onx, ony, onz] = matVec(o.inv, nx, ny, nz);
    const of = faceOfNormal(onx, ony, onz);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const [x, y, z] = faceletCoord(nf, r, c);
        const [ox, oy, oz] = matVec(o.inv, x, y, z);
        const [orr, oc] = faceletRC(of, ox, oy, oz);
        const oldCh = s[of * 9 + orr * 3 + oc];
        // relabel the colour: old face -> the new face it now occupies
        out[nf * 9 + r * 3 + c] = FACES[o.map.indexOf(FACES.indexOf(oldCh))];
      }
    }
  }
  return out.join('');
}

function mapMovesBack(moves: number[], map: number[]): number[] {
  // move of new face nf corresponds to old face map[nf]
  return moves.map((m) => map[(m / 3) | 0] * 3 + (m % 3));
}

// ---------------------------------------------------------------- driver
const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node budgets (deterministic, never wall-clock). Tuned so one run of ten
// cubes stays well inside the 60 s wall on one CPU.
const BUDGET_MAIN = 1000000;
const BUDGET_EXTRA = 200000;

function solveCube(T: Tables, cube: Cube): number[] {
  const solver = new Solver(T);
  let best: number[] | null = null;
  // Orientation 0 is the cube as drawn; the other 23 reorientations give
  // the two-phase search different trees, often a shorter solution.
  for (let o = 0; o < ORIENTATIONS.length; o++) {
    if (best !== null && best.length <= 17) break;
    const ori = ORIENTATIONS[o];
    let target: Cube | null = cube;
    let map: number[] | null = null;
    if (o > 0) {
      target = cubeFromFacelets(reorientFacelets(cubeToFacelets(cube), ori));
      map = ori.map;
      if (target === null) continue;
    }
    const s = o === 0 ? solver : new Solver(T);
    s.best = best; s.bestLen = best === null ? 99 : best.length;
    const got = s.solve(target, o === 0 ? BUDGET_MAIN : BUDGET_EXTRA);
    if (got !== null && (best === null || got.length < best.length)) {
      best = map === null ? got : mapMovesBack(got, map);
    }
  }
  if (best === null) return [];
  const short = shorten(best);
  // Safety: never hand back a non-solution; verify by replay.
  const check = new Cube(cube);
  check.apply(short);
  if (!check.isSolved()) return best;
  return short;
}

function cubeToFacelets(c: Cube): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

const T = buildTables();
for (const id of readdirSync(INPUT).sort()) {
  const facelets = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim();
  const cube = cubeFromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const moves = solveCube(T, cube);
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}
