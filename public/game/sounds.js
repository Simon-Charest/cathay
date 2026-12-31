/**
 * The original sounds, taken from the CALL SOUND statements of the listing.
 *
 * A sound is a list of steps, played one after the other:
 *   length  milliseconds before the next step
 *   tones   up to three { frequency, volume }, frequency in hertz
 *   noise   { type, volume }, with the TI-99/4A noise types -1 to -8
 *
 * Volumes are the TI-99/4A ones: 0 is the loudest and 30 is silent.
 *
 * Most original sounds were loops, whose speed depended on how fast the
 * computer ran BASIC. The step lengths of those loops are estimates.
 */

const GONG_STEP_MS = 40;
const CHIME_STEP_MS = 40;
const TITLE_STEP_MS = 40;
const FOOTSTEP_ON_MS = 17;
const FOOTSTEP_OFF_MS = 18;
const LOOK_STEP_MS = 45;
const FIGHT_STEP_MS = 45;
const MYSTIC_STEP_MS = 40;
const REVEAL_STEP_MS = 25;

// Quiet noise heard under many of the sounds.
const WIND_NOISE = { type: -7, volume: 20 };

/** Lists numbers from first to last, both included. */
function range(first, last, step = 1) {
  const count = Math.floor((last - first) / step) + 1;
  return Array.from({ length: count }, (unused, index) => first + index * step);
}

/** A metallic note that fades out (line 1290). */
function createGong(frequency) {
  return range(0, 27, 3).map((volume) => ({
    length: GONG_STEP_MS,
    tones: [
      { frequency, volume },
      { frequency: frequency * 2.757, volume },
    ],
    noise: WIND_NOISE,
  }));
}

/** The clash of a battle: the more outlaws, the longer (line 810). */
export function createFightSound(outlawCount, random) {
  return range(1, outlawCount * 3 + 10).map(() => ({
    length: FIGHT_STEP_MS,
    noise: { type: Math.round(5 * random() - 8), volume: 1 },
  }));
}

function createMysticSound() {
  const swell = range(25, 5, -5).map((volume) => ({
    length: MYSTIC_STEP_MS,
    tones: [
      { frequency: 907, volume },
      { frequency: 2500, volume },
    ],
  }));
  const swellAndGong = [...swell, ...createGong(907)];

  return [...swellAndGong, ...swellAndGong, ...swellAndGong];
}

function createRevealSound() {
  // One short note per map square, rising along each of the 8 rows.
  const rowOfNotes = range(1, 13).map((column) => ({
    length: REVEAL_STEP_MS,
    tones: [{ frequency: (column + 20) * 20, volume: 10 }],
  }));

  return range(1, 8).flatMap(() => rowOfNotes);
}

export const Sound = Object.freeze({
  // Line 260: the tune of the title screen. Browsers block sounds until the
  // first click or key press, so the web site plays it with the high scores.
  TITLE: range(1, 15).flatMap(() => (
    range(2, 16, 2).map((volume) => ({
      length: TITLE_STEP_MS,
      tones: [{ frequency: 1500, volume }],
    }))
  )),

  // Lines 320 and 380
  INTRODUCTION: createGong(129),

  // Line 1300: the player has to choose something. The two close notes make
  // the sound tremble.
  CHIME: range(0, 28, 2).map((volume) => ({
    length: CHIME_STEP_MS,
    tones: [
      { frequency: 1500, volume },
      { frequency: 1515, volume },
    ],
    noise: WIND_NOISE,
  })),

  // Line 490
  FOOTSTEPS: range(1, 16).flatMap(() => [
    { length: FOOTSTEP_ON_MS, tones: [{ frequency: 1200, volume: 5 }] },
    { length: FOOTSTEP_OFF_MS },
  ]),

  // Line 570
  LOOK: range(2, 28).map((index) => ({
    length: LOOK_STEP_MS,
    tones: [{ frequency: index * 100, volume: index }],
    noise: { type: -5, volume: index },
  })),

  // Line 600
  TEMPLE: range(1, 3).flatMap(() => [...createGong(698), ...createGong(554)]),

  // Lines 740 and 760
  PRIEST_JOINS: createGong(650),
  MASTER_JOINS: createGong(770),

  // Line 1340
  HELPER_DIES: [
    { length: 250, tones: [{ frequency: 330, volume: 5 }], noise: WIND_NOISE },
    { length: 750, tones: [{ frequency: 297, volume: 5 }], noise: WIND_NOISE },
  ],

  // Line 960
  DUNGEON: createGong(128),

  // Line 1000
  VICTORY: range(300, 1000, 100).flatMap(createGong),

  // Line 1030
  MYSTIC: createMysticSound(),

  // Line 1280
  REVEAL: createRevealSound(),

  // The BEEP option of lines 1090 and 1160
  BEEP: [{ length: 200, tones: [{ frequency: 1398, volume: 4 }] }],

  // Line 1310: wind blowing after another sound
  WIND: [{ length: 4200, noise: WIND_NOISE }],

  // The original started the wind again and again while waiting for a key.
  ENDLESS_WIND: [{ length: Infinity, noise: WIND_NOISE }],
});
