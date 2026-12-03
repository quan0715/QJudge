/** Shared hashing and grid logic for generated identicons (round avatars, square marks). */

export function hashIdentity(seed: string) {
  let hash = 2166136261;
  for (const character of seed) {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  }
  return hash >>> 0;
}

export interface IdenticonCell {
  index: number;
  y: number;
  /** x offsets of the cell and, off the centre column, its mirror. */
  xs: number[];
}

/** 3x5 half grid mirrored to 5x5, drawn on a 32x32 viewBox. */
export function identiconCells(hash: number): IdenticonCell[] {
  const pattern = (hash & 0x7fff) || 0x10;
  const cells: IdenticonCell[] = [];
  for (let index = 0; index < 15; index++) {
    if (!(pattern & (1 << index))) continue;
    const column = index % 3;
    const xs = [6 + column * 4];
    if (column < 2) xs.push(6 + (4 - column) * 4);
    cells.push({ index, y: 6 + Math.floor(index / 3) * 4, xs });
  }
  return cells;
}
