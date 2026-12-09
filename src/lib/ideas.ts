export type PairIdea = {
  id: string;
  title: string;
  summary: string;
  kind: 'pair';
  base: string;
  compare: string;
};

/** Studies shown on the Ideas page. A pair study compares any two symbols. */
export const IDEAS: PairIdea[] = [
  {
    id: 'gold-silver',
    title: 'Gold and silver',
    summary: 'Spot gold against spot silver. Overlay the two, put them on a common scale, and see when they separate and come back.',
    kind: 'pair',
    base: 'XAUUSD',
    compare: 'XAGUSD',
  },
];

export function getIdea(id: string): PairIdea | null {
  return IDEAS.find((idea) => idea.id === id) ?? null;
}
