/**
 * Pictures for common things the books don't picture, borrowed from something close to them.
 * Paths are in the 5etools image repository; the number is the picture's width over its height.
 */
export type BookArt = [path: string, ratio: number];

const BACKPACK: BookArt = ['adventure/HotB/132-03-003.backpack.webp', 0.788];
const SADDLE: BookArt = ['items/XDMG/Saddle of the Cavalier.webp', 0.687];

export const COIN_BAG: BookArt = ['book/XDMG/105-07-002.bag-of-coins.webp', 0.848];

/** By the item's name in lower case. */
export const STAND_INS: Record<string, BookArt> = {
  backpack: BACKPACK,
  chest: ['adventure/HotB/052-01-002.chest.webp', 0.832],
  'fine clothes': ['items/XDMG/Cloak of Many Fashions.webp', 0.738],
  flask: ['items/XDMG/Iron Flask.webp', 0.931],
  manacles: ['items/XDMG/Dimensional Shackles.webp', 0.708],
  perfume: ['items/XDMG/Perfume of Bewitching.webp', 0.635],
  quiver: ['items/XDMG/Quiver of Ehlonna.webp', 0.523],
  "healer's kit": ['book/AU/057-04-015.healers-kits.webp', 1.005],
  'holy symbol': ['adventure/HotB/096-02-012.holy-symbol.webp', 1.005],
  amulet: ['items/XDMG/Amulet of Health.webp', 0.382],
  orb: ['items/XDMG/Crystal Ball.webp', 0.933],
  rod: ['items/XDMG/Immovable Rod.webp', 0.85],
  staff: ['items/XDMG/Staff of the Adder.webp', 0.148],
  'wooden staff': ['items/XDMG/Staff of the Adder.webp', 0.148],
  wand: ['items/XDMG/Wand of Magic Detection.webp', 0.085],
  'ale (mug)': ['adventure/HotB/091-02-010.stein.webp', 0.794],
  "smith's tools": ['adventure/HotB/077-02-005.anvil.webp', 0.994],
  lute: ['items/XDMG/Doss Lute.webp', 1.706],
  lyre: ['items/DMG/Instrument of the Bards, Cli Lyre.webp', 0.525],
  'dice set': ['book/XPHB/001-01-002.dice.webp', 3.829],
  'dragonchess set': ['items/XDMG/Figurine of Wondrous Power, Bronze Griffon.webp', 0.917],
  camel: ['bestiary/XMM/Camel.webp', 0.906],
  'draft horse': ['bestiary/XMM/Draft Horse.webp', 0.8],
  elephant: ['bestiary/XMM/Elephant.webp', 1.253],
  mastiff: ['bestiary/XMM/Mastiff.webp', 1.264],
  mule: ['bestiary/XMM/Mule.webp', 1.271],
  pony: ['bestiary/XMM/Pony.webp', 0.8],
  'riding horse': ['bestiary/MM/Riding Horse.webp', 1.133],
  warhorse: ['bestiary/XMM/Warhorse.webp', 1.072],
  wagon: ['items/FRHoF/Covered Wagon.webp', 1.191],
  "burglar's pack": BACKPACK,
  "diplomat's pack": BACKPACK,
  "dungeoneer's pack": BACKPACK,
  "entertainer's pack": BACKPACK,
  "explorer's pack": BACKPACK,
  "priest's pack": BACKPACK,
  "scholar's pack": BACKPACK,
  'exotic saddle': SADDLE,
  'military saddle': SADDLE,
};
