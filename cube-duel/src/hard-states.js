// hard-states.js — named hard positions that both solvers must handle.
export const HARD_STATES = [
  { name: 'superflip', moves: "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2" },
  { name: 'checkerboard', moves: 'M2 E2 S2' },
  { name: 'cube-in-cube', moves: "F L F U' R U F2 L2 U' L' B D' B' L2 U" },
  { name: '20-move position', moves: "F U' F2 D' B U R' F' L D' R' U' L U B' D2 R' F U2 D2" },
  { name: 'solved', moves: '' },
];
