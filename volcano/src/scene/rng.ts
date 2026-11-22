import seedrandom from 'seedrandom';

// The single seeded generator for the whole project. Every consumer draws from it
// in a fixed order during world construction, so every render (and every render
// tab) builds byte-identical data.
export type Rng = () => number;
export const createRng = (): Rng => seedrandom('volcano');

export const range = (rng: Rng, a: number, b: number) => a + (b - a) * rng();
