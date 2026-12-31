/**
 * Game rules and artwork. The names are in data/names.json.
 *
 * "Line NNN" comments, here and in the other files, refer to the line numbers
 * of the original Extended BASIC listing (data/CATHAY.txt).
 */

// --- Map size (line 110: R(8,13)) -------------------------------------------

export const MAP_ROWS = 8;
export const MAP_COLUMNS = 13;

// --- What a map square can contain ------------------------------------------
// The original packed all of this into one number per square, for example
// 1131 = temple 1, with 1 master, 3 priests and 1 piece of advice left.

export const CellType = Object.freeze({
  EMPTY: 'empty',
  OUTLAWS: 'outlaws',
  TEMPLE: 'temple',
  MYSTIC: 'mystic',
  DUNGEON: 'dungeon',
  GRAVE: 'grave',
});

// --- What can happen to a priest or a master --------------------------------

export const HelperStatus = Object.freeze({
  AVAILABLE: 'available', // still waiting in a temple
  TRAVELLING: 'travelling', // walking with the player
  DEAD: 'dead',
});

// --- Game rules -------------------------------------------------------------

export const RULES = Object.freeze({
  // The visit to the starting temple costs one day, leaving the promised 128.
  STARTING_DAYS: 129,

  OUTLAW_BAND_COUNT: 25,
  SMALLEST_OUTLAW_BAND: 5,
  LARGEST_OUTLAW_BAND: 20,

  PRIESTS_PER_TEMPLE: 3,
  MASTERS_PER_TEMPLE: 1,
  ADVICE_PER_TEMPLE: 1,

  // The player is killed when there are fewer helpers than outlaws / 4.
  OUTLAWS_PER_HELPER_TO_SURVIVE: 4,
  // Helpers may die unless there are more of them than outlaws / 3.
  OUTLAWS_PER_HELPER_TO_WIN_UNHARMED: 3,
  CHANCE_TO_WIN_FIGHT: 0.9,
  MAX_CASUALTIES_PER_FIGHT: 3,

  PRIESTS_TO_DEFEAT_MYSTIC: 3,
  MASTERS_TO_DEFEAT_MYSTIC: 1,

  PRIESTS_TO_OPEN_DUNGEON: 5,
  MASTERS_TO_OPEN_DUNGEON: 2,
});

export const POINTS = Object.freeze({
  VACANT_AREA: 6,
  FIRST_TEMPLE_VISIT: 300,
  FIRST_DUNGEON_VISIT: 300,
  PRIEST_JOINS: 75,
  MASTER_JOINS: 125,
  PER_OUTLAW_KILLED: 20,
  PRIEST_DIES: -96,
  COSTLY_BATTLE: -175,
  MYSTIC_DEFEATED: 175,
  PRINCESS_RESCUED: 1000,
  PER_DAY_LEFT: 70,
});

// The original kept 5.
export const HIGH_SCORE_COUNT = 20;
export const MAX_NAME_LENGTH = 15;
// What a player's name can contain. The original only had capital letters.
export const NAME_LETTER = /^[A-Za-zÀ-ÖØ-öø-ÿŒœ]$/;

// --- Directions the player can move or look in ------------------------------

export const DIRECTIONS = Object.freeze({
  N: { name: 'north', rowStep: -1, columnStep: 0 },
  S: { name: 'south', rowStep: 1, columnStep: 0 },
  E: { name: 'east', rowStep: 0, columnStep: 1 },
  W: { name: 'west', rowStep: 0, columnStep: -1 },
});

// --- Keys -------------------------------------------------------------------

// The original used N, S, E and W to move, and L then a direction to look.
export const MOVE_KEYS = Object.freeze({
  W: DIRECTIONS.N,
  A: DIRECTIONS.W,
  S: DIRECTIONS.S,
  D: DIRECTIONS.E,
});

export const LOOK_KEYS = Object.freeze({
  UP: DIRECTIONS.N,
  LEFT: DIRECTIONS.W,
  DOWN: DIRECTIONS.S,
  RIGHT: DIRECTIONS.E,
});

// --- Title screen bitmaps ---------------------------------------------------
// Each string is an 8-pixel-wide column of the picture, written as two
// hexadecimal digits (one byte) per pixel row, from top to bottom.

// The word "CATHAY" (sprites 124-139, lines 170 and 180).
export const LOGO_BITMAP = [
  '187FFF6060C0C0C0C0C0C06060FF7F18',
  '02068E8F07060606161F0F0C98983030',
  '446773F0E060606068F8F03018180C0C',
  '02FEFC60606060616060606060606060',
  'C3C3C36666666666FF7E666666C3C3C3',
  '02060E0F07060686161F0F0C18183030',
  '436373F1E160606068F8F03018180C0C',
  '0303038386C67E3C0C0C18183070E0C0',
];

// The author's handwritten signature (characters 58-61 and 92-95, line 160).
export const SIGNATURE_BITMAP = [
  '3C141C252549F100',
  '0000CD5654E84800',
  '0000D9694A8E8438',
  '030408080B080700',
  '80810B13B2961B00',
  '88983031EFA93100',
  '0000881434559600',
  '00004040A020C000',
];
