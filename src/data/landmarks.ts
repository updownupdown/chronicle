/**
 * Thirty dates worth knowing by heart. Other cards are placed against these:
 * "after Magna Carta, before the Black Death" says more than a bare year.
 * `name` reads inside a sentence after "before" or "after".
 */
export interface Landmark {
  id: string;
  name: string;
}

export const LANDMARKS: Landmark[] = [
  { id: 'plc-gobekli', name: 'Göbekli Tepe, the oldest known temple' },
  { id: 'inv-wheel', name: 'the wheel' },
  { id: 'plc-pyramid', name: 'the Great Pyramid' },
  { id: 'evt-hammurabi', name: 'Hammurabi’s laws' },
  { id: 'evt-olympics', name: 'the first Olympic Games' },
  { id: 'plc-parthenon', name: 'the Parthenon' },
  { id: 'evt-caesar', name: 'the murder of Julius Caesar' },
  { id: 'plc-colosseum', name: 'the Colosseum' },
  { id: 'evt-fall-west-rome', name: 'the fall of Rome in the west' },
  { id: 'evt-hijra', name: 'Muhammad’s move to Medina' },
  { id: 'evt-vinland', name: 'the Vikings reaching America' },
  { id: 'evt-hastings', name: 'the Battle of Hastings' },
  { id: 'evt-magna-carta', name: 'Magna Carta' },
  { id: 'evt-black-death', name: 'the Black Death' },
  { id: 'inv-gutenberg', name: 'Gutenberg’s printing press' },
  { id: 'evt-columbus', name: 'Columbus crossing the Atlantic' },
  { id: 'evt-reformation', name: 'the Reformation' },
  { id: 'inv-telescope', name: 'the telescope' },
  { id: 'plc-taj-mahal', name: 'the Taj Mahal' },
  { id: 'inv-watt-steam', name: 'Watt’s steam engine' },
  { id: 'evt-french-rev', name: 'the French Revolution' },
  { id: 'evt-waterloo', name: 'the Battle of Waterloo' },
  { id: 'evt-origin-species', name: 'Darwin’s On the Origin of Species' },
  { id: 'inv-telephone', name: 'the telephone' },
  { id: 'inv-airplane', name: 'the Wright brothers’ first flight' },
  { id: 'evt-ww1', name: 'the start of the First World War' },
  { id: 'evt-ww2', name: 'the start of the Second World War' },
  { id: 'evt-apollo11', name: 'the first Moon landing' },
  { id: 'evt-berlin-wall', name: 'the fall of the Berlin Wall' },
  { id: 'inv-iphone', name: 'the iPhone' },
];

const NAMES = new Map(LANDMARKS.map((l) => [l.id, l.name]));
export const landmarkName = (id: string): string | null => NAMES.get(id) ?? null;
