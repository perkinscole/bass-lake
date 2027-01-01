// Bass Lake — procedural lake with panfish boids and lurking bass

let lake;
let panfish = [];
let bass = [];
let lilypads = [];
let weeds = [];
let ripples = [];
let bubbles = [];
let trees = [];
let logs = [];
let cattails = [];
let rocks = [];
let snags = [];      // sunken tree stumps with bits poking above water
let topoFeatures = [];  // topographic contour-ring features (alpine)
let terrainBlobs = [];  // large soft color blobs for varied ground
let ducks = [];                       // surface birds, drift around the lake
let eagle = null;                     // active bald eagle, null when none
let eagleSpawnCooldown = 1200;        // frames until next eagle attempt
let worldSeed = null;                 // seed the whole world was generated from

// ---------------------------------------------------------------------------
// Kayak color palettes (Phase 6 — customizable angler)
// Each palette gives the kayak draw() everything it needs: base, lighter
// highlight, darker lip, and an accent stripe. Add new presets here and
// they'll automatically show up in the profile color picker.
// ---------------------------------------------------------------------------
const HULL_PALETTES = {
  navy:     { base: [60, 70, 100],   light: [95, 110, 145], dark: [40, 50, 75],  accent: [220, 110, 60] },
  burgundy: { base: [115, 40, 55],   light: [160, 80, 95],  dark: [80, 25, 35],  accent: [230, 200, 140] },
  forest:   { base: [40, 80, 55],    light: [75, 120, 90],  dark: [25, 55, 38],  accent: [240, 200, 100] },
  sunset:   { base: [195, 105, 60],  light: [230, 150, 95], dark: [150, 75, 40], accent: [70, 90, 130] },
  slate:    { base: [80, 85, 95],    light: [125, 130, 140],dark: [55, 60, 70],  accent: [220, 110, 60] },
};
const PFD_PALETTES = {
  orange:   { base: [200, 80, 50],   dark: [170, 60, 40]  },
  cyan:     { base: [70, 180, 220],  dark: [40, 140, 180] },
  red:      { base: [200, 50, 40],   dark: [160, 30, 25]  },
  yellow:   { base: [230, 190, 60],  dark: [180, 140, 40] },
  lime:     { base: [150, 210, 80],  dark: [110, 160, 55] },
};
const HAT_PALETTES = {
  green:    [60, 110, 70],
  black:    [25, 25, 30],
  tan:      [180, 150, 100],
  red:      [200, 50, 40],
  yellow:   [220, 190, 80],
};

// Current player's chosen appearance — synced with cloud profile + applied
// to the Kayak instance on world build.
let playerAppearance = { hull: 'navy', pfd: 'orange', hat: 'green' };

// Lifetime stats — incremented on catches and derby end, mirrored to cloud
// via MP.saveProfile.
let playerStats = {
  catches_by_species: {},
  biggest_catch:      {},
  derbies_played:     0,
  derbies_won:        0,
  total_points:       0,
  derby_catches:      0,
  derby_money_earned: 0,
};
let player;        // the kayak the user controls
let cast = null;   // active fly cast (null when not cast)
let MAX_CAST_RANGE = 220;       // current cast range (depends on rod tier)
const KAYAK_BASE_SPEED = 3.4;   // multiplied by kayak tier speed factor

// ---- FLY TYPES ----
// Each fly catches certain species. The player picks one with 1/2/3.
const FLY_CONFIG = {
  fly: {
    label: 'Dry Fly',
    catches: {
      bluegill: true, pumpkinseed: true,
      greenSunfish: true, redbreastSunfish: true, spottedSunfish: true,
      rainbowTrout: true,
    },
    flyColor: [220, 200, 130],
    legsColor: [120, 100, 60],
    sinks: false,                  // floats high on the surface
    biteRange: 22,
    interestRange: 80,
    shortcut: '1',
  },
  nymph: {
    label: 'Nymph',
    catches: { crappie: true, yellowPerch: true, brookTrout: true },
    flyColor: [120, 95, 60],
    legsColor: [70, 55, 35],
    sinks: true,                   // drifts a bit deeper
    biteRange: 28,
    interestRange: 110,
    shortcut: '2',
  },
  woolyBugger: {
    label: 'Wooly Bugger',
    catches: {
      bass: true, smallmouthBass: true, chainPickerel: true, northernPike: true,
      cutthroatTrout: true, brownTrout: true,
    },
    flyColor: [40, 32, 28],
    legsColor: [25, 20, 18],
    sinks: true,
    biteRange: 36,
    interestRange: 160,
    shortcut: '3',
  },
};
let selectedFly = 'fly';
let catchCount = {};

// ----------------------------------------------------------------------------
// FLY PATTERNS — specific imitations within each fly category. Selecting a
// pattern picks BOTH the category (fly/nymph/woolyBugger) and the specific
// pattern within it. The category sets bite range + base catches; the
// pattern adds a hatch-match bonus when its `hatches` list contains the
// active hatch's id.
// ----------------------------------------------------------------------------
const FLY_PATTERNS = {
  fly: [
    // Adams is the DEFAULT — free, infinite, but its `customCatches` (the
    // restrictedCatches helper below) limits it to bluegill + pumpkinseed
    // only. Buy fancier dry flies to catch the other sunfish + trout.
    { id: 'adams',          label: 'Adams',           img: 'images/adams-dry-fly.png', hatches: ['mayfly'],          desc: 'Classic mayfly dun',          price: 0, isDefault: true,
      customCatches: ['bluegill', 'pumpkinseed'] },
    { id: 'elkHairCaddis',  label: 'Elk Hair Caddis', img: 'images/elk-hair-caddis.png', hatches: ['caddis'],          desc: 'Skitters like a caddis',      price: 3 },
    { id: 'griffithsGnat',  label: "Griffith's Gnat", img: 'images/griffiths-gnat.png',  hatches: ['midge'],           desc: 'Tiny midge cluster',          price: 3 },
    { id: 'parachuteAdams', label: 'Parachute Adams', img: 'images/parachute-adams.png', hatches: ['mayfly'],          desc: 'Low-riding all-purpose dun',  price: 3 },
  ],
  nymph: [
    { id: 'princeNymph',    label: 'Prince Nymph',    img: 'images/prince-nymph.png',  hatches: ['mayfly','stone'],  desc: 'Attractor with biot wings',   price: 4 },
    { id: 'pheasantTail',   label: 'Pheasant Tail',   img: 'images/pheasant-tail.png',  hatches: ['mayfly'],          desc: 'Universal mayfly nymph',      price: 4 },
    { id: 'haresEar',       label: "Hare's Ear",      img: 'images/hares-ear.png',      hatches: ['caddis','mayfly'], desc: 'Buggy and impressionistic',   price: 4 },
    { id: 'zebraMidge',     label: 'Zebra Midge',     img: 'images/zebra-midge.png',    hatches: ['midge'],           desc: 'Tiny chironomid pupa',        price: 5 },
    { id: 'damselNymph',    label: 'Damsel Nymph',    img: 'images/damsel-nymph.png',   hatches: ['damsel'],          desc: 'Slender weed-bed prowler',    price: 5 },
    { id: 'stoneflyNymph',  label: 'Stonefly Nymph',  img: 'images/stonefly-nymph.png', hatches: ['stone'],           desc: 'Big rubber-leg pattern',      price: 5 },
  ],
  woolyBugger: [
    { id: 'woolyBugger',    label: 'Wooly Bugger',    img: 'images/woolly-bugger.png', hatches: ['baitball'],        desc: 'Imitates leeches + small fish', price: 7 },
    { id: 'clouserMinnow',  label: 'Clouser Minnow',  img: 'images/clouser-minnow.png', hatches: ['baitball'],        desc: 'Dumbbell eyes ride point-up',   price: 9 },
    { id: 'muddlerMinnow',  label: 'Muddler Minnow',  img: 'images/muddler-minnow.png', hatches: [],                  desc: 'Spun deer-hair sculpin head',   price: 9 },
    { id: 'zonker',         label: 'Zonker',          img: 'images/zonker.png',         hatches: ['baitball'],        desc: 'Rabbit-strip baitfish',         price: 9 },
  ],
};
// All patterns in one flat array — handy for lookups by id without
// caring which category they belong to.
const ALL_PATTERNS = Object.values(FLY_PATTERNS).flat();
function findPattern(id) { return ALL_PATTERNS.find(p => p.id === id); }
function patternCategory(id) {
  for (const [cat, list] of Object.entries(FLY_PATTERNS)) {
    if (list.some(p => p.id === id)) return cat;
  }
  return null;
}

// ----------------------------------------------------------------------------
// FLY STOCK — how many of each pattern the player owns. The default Adams
// stores the string 'inf' (JSON can't serialize Infinity) and getFlyStock
// returns the real number. Stock decreases when the line snaps. Empty
// stock => can't be selected; trySelectFly falls back to Adams.
// ----------------------------------------------------------------------------
function getFlyStock(id) {
  const p = findPattern(id);
  if (p && p.isDefault) return Infinity;
  const raw = (playerState.flyStock && playerState.flyStock[id]) ?? 0;
  return raw === 'inf' ? Infinity : Number(raw) || 0;
}
function setFlyStock(id, n) {
  playerState.flyStock = playerState.flyStock || {};
  const p = findPattern(id);
  if (p && p.isDefault) { playerState.flyStock[id] = 'inf'; return; }
  playerState.flyStock[id] = Math.max(0, Math.floor(n));
}
function addFlyStock(id, qty = 1) {
  if (qty <= 0) return;
  setFlyStock(id, getFlyStock(id) + qty);
}
function decFlyStock(id, qty = 1) {
  const cur = getFlyStock(id);
  if (cur === Infinity) return; // default flies don't deplete
  setFlyStock(id, cur - qty);
}
function hasFlyStock(id) { return getFlyStock(id) > 0; }
// Active pattern within each category. Persisted to localStorage so the
// player's selection survives reloads.
let selectedPatterns = { fly: 'adams', nymph: 'princeNymph', woolyBugger: 'woolyBugger' };
try {
  const saved = JSON.parse(localStorage.getItem('bassLake.patterns') || '{}');
  for (const k of Object.keys(selectedPatterns)) if (saved[k]) selectedPatterns[k] = saved[k];
} catch {}
function activePattern(flyType = selectedFly) {
  const list = FLY_PATTERNS[flyType] || [];
  return list.find(p => p.id === selectedPatterns[flyType]) || list[0];
}
function setPattern(flyType, patternId) {
  if (!FLY_PATTERNS[flyType]) return;
  const found = FLY_PATTERNS[flyType].find(p => p.id === patternId);
  if (!found) return;
  selectedPatterns[flyType] = patternId;
  try { localStorage.setItem('bassLake.patterns', JSON.stringify(selectedPatterns)); } catch {}
}

// ----------------------------------------------------------------------------
// HATCHES — periodic bug emergence events. While a hatch is active, fish
// key on the matching fly so the player who reads the water and picks the
// right fly gets a big bonus. Surface rise rings visualize the hatch.
// ----------------------------------------------------------------------------
const HATCH_TYPES = [
  { id: 'caddis', label: 'Caddis Hatch', emoji: '🦋',
    fly: 'fly',
    bonusSpecies: ['bluegill','pumpkinseed','greenSunfish','redbreastSunfish','spottedSunfish','rainbowTrout'],
    bonusBiteRange: 12, bonusInterest: 50 },
  { id: 'mayfly', label: 'Mayfly Hatch', emoji: '🪶',
    fly: 'fly',
    bonusSpecies: ['bluegill','rainbowTrout','brookTrout','brownTrout','cutthroatTrout'],
    bonusBiteRange: 12, bonusInterest: 60 },
  { id: 'midge', label: 'Midge Hatch', emoji: '🦟',
    fly: 'nymph',
    bonusSpecies: ['crappie','yellowPerch','brookTrout','rainbowTrout'],
    bonusBiteRange: 8, bonusInterest: 40 },
  { id: 'damsel', label: 'Damsel Hatch', emoji: '🪲',
    fly: 'nymph',
    bonusSpecies: ['bass','smallmouthBass','crappie','yellowPerch','brownTrout'],
    bonusBiteRange: 14, bonusInterest: 70 },
  { id: 'stone',  label: 'Stonefly Hatch', emoji: '🪲',
    fly: 'nymph',
    bonusSpecies: ['smallmouthBass','rainbowTrout','brownTrout','cutthroatTrout'],
    bonusBiteRange: 14, bonusInterest: 70 },
  { id: 'baitball', label: 'Baitfish Boil', emoji: '🐟',
    fly: 'woolyBugger',
    bonusSpecies: ['bass','smallmouthBass','chainPickerel','northernPike','brownTrout','cutthroatTrout'],
    bonusBiteRange: 18, bonusInterest: 90 },
];
let currentHatch = null;       // { ...HATCH_TYPES[i], x, y, r, startedAt, endsAt }
let nextHatchAt  = 0;          // frameCount when next hatch can begin
let hatchBugs    = [];         // floating insect particles above the water
const HATCH_DURATION_S = 80;   // ~80s per hatch
const HATCH_GAP_S      = 110;  // ~110s of calm water between hatches (jittered)
const HATCH_RADIUS_RANGE = [180, 320];  // hatch zone radius in world units
let lastCatchToast = null;        // { species, time } for brief on-screen popup
let lastMissToast = null;         // { reason, time } when a fish escapes

// ---- LEVELS ----
// Each level changes the lake's palette, the tree style, the species you can
// catch, and the fly→species table. Everything else (kayak, casting, sonar,
// fight loop, eagle, ducks) is shared.
const LEVELS = {
  bassLake: {
    name: 'Bass Lake',
    blurb: 'murky warm-water lake · sunfish, crappie, largemouth',
    heroPool: [
      'images/title-flyfisherman.png',
      'images/title-red-fisherman.png',
      'images/cast-water-2.png',
    ],
    bgImg:   'images/bass-lake-bg.png',
    // Soft color blobs scattered through the forest zone for variety.
    // Subtle on bass lake — just meadow shadow + bare-earth patches.
    terrainBlobs: {
      count: 140,
      types: [
        { c: [60, 78, 35],  a: 110, range: [50, 130] }, // shaded grass
        { c: [110, 95, 50], a:  85, range: [40, 95]  }, // bare earth
        { c: [55, 75, 30],  a: 100, range: [70, 160] }, // meadow
      ],
    },
    palette: {
      // Effect colors — wavelets/caustics/bubbles/ripples render in these
      // tones so they pop on the level's specific water color. Adjust per
      // level so light effects don't disappear on a light surface.
      wavelet:   [180, 215, 200],   // teal-grey wavelet streaks
      caustic:   [140, 195, 175],   // soft caustic glints
      bubble:    [220, 240, 255],   // air bubbles
      ripple:    [220, 240, 255],   // expanding rings
      foam:      [236, 246, 238],   // shoreline foam + water lapping at rocks
      flyLine:   [236, 228, 150],   // pale yellow fly line — shows on dark water
      fishVisDepth:     0.18,       // panfish visibility cutoff (z)
      predatorVisDepth: 0.22,       // bass-class visibility cutoff
      forest:    [80, 95, 45],     // warm yellow-green meadow
      forestSpeck: [60, 80, 40],
      sand:      [195, 170, 115],
      shoreline: [40, 28, 18],
      waterBase: [28, 64, 52],     // murky teal-green
      patchTeal: [50, 95, 78],
      patchAlgae:[18, 48, 38],
      patchTannin:[60, 55, 30],
      ambient:   [120, 150, 90],   // motes color
      bgClear:   [20, 30, 18],     // off-canvas backdrop
    },
    treeStyle: 'deciduous',
    species:   [
      'bluegill', 'pumpkinseed', 'crappie',
      'greenSunfish', 'redbreastSunfish', 'spottedSunfish',
      'yellowPerch',
      'bass', 'smallmouthBass', 'chainPickerel', 'northernPike',
    ],
    catches: {
      fly:         ['bluegill', 'pumpkinseed', 'greenSunfish', 'redbreastSunfish', 'spottedSunfish'],
      nymph:       ['crappie', 'yellowPerch'],
      woolyBugger: ['bass', 'smallmouthBass', 'chainPickerel', 'northernPike'],
    },
    rewards: {
      bluegill: 5, pumpkinseed: 8, greenSunfish: 6, spottedSunfish: 7, redbreastSunfish: 9,
      crappie: 15, yellowPerch: 12,
      bass: 40, smallmouthBass: 35, chainPickerel: 60, northernPike: 100,
    },
    spawn: {
      bluegill: 50, pumpkinseed: 30, greenSunfish: 25, redbreastSunfish: 20, spottedSunfish: 20,
      crappie: 35, yellowPerch: 30,
      bass: 16, smallmouthBass: 10, chainPickerel: 5, northernPike: 2,
    },
    propCounts: { lilypads: 200, weeds: 700, cattails: 300, trees: 250, logs: 30, rocks: 110, snags: 40 },
    unlocked: true,
    unlockCost: 0,
  },
  alpineLake: {
    name: 'Alpine Lake',
    blurb: 'cold clear high-country water · trout',
    // Alpine-specific heroes only (the two trout-holding pixel art pieces)
    // so an alpine session never accidentally shows the bass-lake heroes
    // and vice versa.
    heroPool: [
      'images/alpine-girl.png',
      'images/alpine-guy.png',
    ],
    bgImg:   'images/alpine-lake-bg.png',
    // Mixed terrain blobs — snow patches AND bare rock AND meadow AND
    // dry earth, so the alpine ground reads like real high-country
    // (some snowy, some green, some rocky) instead of all one tone.
    terrainBlobs: {
      count: 260,
      types: [
        { c: [240, 245, 250], a: 200, range: [40, 110] }, // snow patches
        { c: [60, 70, 85],    a: 150, range: [40, 100] }, // dark wet rock
        { c: [110, 130, 90],  a: 160, range: [60, 150] }, // alpine meadow
        { c: [165, 150, 115], a: 130, range: [40, 100] }, // dry earth / scree
        { c: [75, 95, 65],    a: 130, range: [50, 130] }, // dark conifer shadow
      ],
    },
    // Topographic features — instead of cartoonish pyramid peaks, draw
    // concentric contour rings centered on each feature, with elevation
    // shading (green at the base -> brown -> grey -> snow at the top).
    // Reads like an overhead topo map.
    topoFeatures: { count: 22, sizeRange: [80, 200] },
    palette: {
      // Alpine: clear cold water reads through more, but the same light
      // teal wavelet color disappears on the lighter surface. Use darker
      // navy/grey wavelets and caustics that contrast properly.
      wavelet:   [50, 80, 110],       // dark navy wavelet streaks
      caustic:   [200, 230, 255],     // bright cyan caustic glints
      bubble:    [40, 70, 100],       // dark blue rings — visible on light water
      ripple:    [30, 60, 90],
      foam:      [255, 255, 255],
      flyLine:   [244, 122, 44],      // hot orange — shows on pale blue water
      sparkle:   [255, 255, 255],
      fishVisDepth:     0.32,         // see fish deeper through clear water
      predatorVisDepth: 0.42,
      forest:    [232, 236, 242],     // bright snow with bluish cast
      forestSpeck: [140, 148, 158],   // grey rock specks (snow-dusted boulders)
      sand:      [240, 244, 250],     // pure snow at the water edge
      shoreline: [38, 42, 50],        // wet dark rock — pops against snow
      waterBase: [55, 115, 150],      // deep alpine blue
      patchTeal: [110, 185, 215],     // shallow turquoise
      patchAlgae:[40,  85, 115],      // cold-water depth
      patchTannin:[180, 200, 215],    // pale ice-blue (replaces tannin)
      ambient:   [225, 235, 245],
      bgClear:   [25, 32, 42],
    },
    treeStyle: 'pine',
    species:   ['rainbowTrout', 'brookTrout', 'brownTrout', 'cutthroatTrout', 'yellowPerch'],
    catches: {
      fly:         ['rainbowTrout'],
      nymph:       ['brookTrout', 'yellowPerch'],
      woolyBugger: ['cutthroatTrout', 'brownTrout'],
    },
    rewards: {
      rainbowTrout: 12, brookTrout: 18, brownTrout: 35, cutthroatTrout: 30,
      yellowPerch: 12,
    },
    spawn: {
      rainbowTrout: 40, brookTrout: 30, brownTrout: 15, cutthroatTrout: 6,
      yellowPerch: 25,
    },
    // Alpine: sparse pines, lots of exposed rock, snowcapped peaks scattered
    // across the surrounding terrain. No lilies/cattails.
    // No more cartoonish pyramid `peaks` — topoFeatures (above) handles
    // the high-country look using contour rings.
    propCounts: { lilypads: 0, weeds: 70, cattails: 0, trees: 130, logs: 14, rocks: 380, snags: 18 },
    unlocked: false,
    unlockCost: 150,
  },
  troutRiver: {
    name: 'Trout River',
    blurb: 'wade and hike a cold freestone river · trout in the holes and riffles',
    heroPool: ['images/alpine-guy.png', 'images/alpine-girl.png'],
    bgImg:   'images/bass-lake-bg.png',
    // No boat here. The world is a river between two ponds and the angler
    // travels on foot — hiking the banks, wading wherever it is shallow
    // enough. `river` picks the River world; `onFoot` picks the Wader.
    river: true,
    onFoot: true,
    startZoom: 2.1,          // a person is far smaller than a kayak; start closer in
    terrainBlobs: {
      count: 220,
      types: [
        { c: [54, 78, 40],   a: 120, range: [60, 150] }, // shaded understory
        { c: [104, 110, 62], a:  90, range: [40, 110] }, // dry grass
        { c: [60, 92, 46],   a: 110, range: [70, 170] }, // meadow
        { c: [96, 86, 66],   a:  80, range: [30, 80]  }, // bare earth and duff
      ],
    },
    palette: {
      wavelet:   [206, 232, 226],
      caustic:   [170, 222, 206],
      bubble:    [228, 244, 250],
      ripple:    [228, 244, 250],
      foam:      [244, 250, 248],
      flyLine:   [240, 232, 150],
      sparkle:   [255, 255, 250],
      fishVisDepth:     0.46,     // clear water: trout show well down in the column
      predatorVisDepth: 0.46,
      forest:    [72, 98, 52],
      forestSpeck: [58, 82, 44],
      sand:      [172, 164, 142],  // grey-tan gravel bars
      shoreline: [44, 40, 32],
      waterBase: [44, 98, 100],    // cold green-blue
      patchTeal: [78, 146, 136],
      patchAlgae:[26, 66, 72],
      patchTannin:[84, 104, 78],
      deep:      [16, 50, 58],     // the bottom of a hole
      shallow:   [128, 158, 132],
      riffle:    [164, 172, 146],  // thin water over pale cobble
      ambient:   [200, 226, 214],
      bgClear:   [20, 30, 22],
    },
    treeStyle: 'deciduous',
    species:   ['rainbowTrout', 'brookTrout', 'brownTrout', 'cutthroatTrout'],
    catches: {
      fly:         ['rainbowTrout', 'brookTrout'],
      nymph:       ['rainbowTrout', 'brookTrout', 'cutthroatTrout'],
      woolyBugger: ['brownTrout', 'cutthroatTrout'],
    },
    rewards: { rainbowTrout: 14, brookTrout: 18, cutthroatTrout: 30, brownTrout: 40 },
    spawn:   { rainbowTrout: 46, brookTrout: 34, cutthroatTrout: 14, brownTrout: 12 },
    // Where each trout likes to hold. Rainbows spread through fast and
    // slow water; brookies tuck in behind rocks and in the riffles;
    // cutthroat take the pools and pockets; big browns own the deep holes
    // and the undercut banks.
    lies: {
      rainbowTrout:   ['riffle', 'run', 'pool', 'pocket'],
      brookTrout:     ['pocket', 'riffle', 'bank'],
      cutthroatTrout: ['pool', 'pocket', 'run'],
      brownTrout:     ['pool', 'bank'],
    },
    propCounts: { lilypads: 0, weeds: 80, cattails: 50, trees: 430, logs: 26, rocks: 260, snags: 8 },
    midRocks: 150,           // boulders out in the current
    unlocked: false,
    unlockCost: 200,
  },
};
let currentLevel = 'bassLake';
function lvl() { return LEVELS[currentLevel]; }

// ---- PROGRESSION ----
// Player state — earned/spent through gameplay, saved to localStorage so it
// persists across sessions. Start with the smallest setup; everything else
// is bought from the tackle shop on the menu screen.
const PROGRESS_KEY = 'bassLakeState_v2';
let playerState = {
  money: 0,
  level: 'bassLake',
  levelsUnlocked: { bassLake: true, alpineLake: false, troutRiver: false },
  unlocks: {
    // All three fly categories are usable from the start — the economy
    // now gates which specific PATTERNS the player owns via flyStock, not
    // the category itself. The unlock map is kept for backwards compat
    // with old cloud profiles.
    flies: { fly: true, nymph: true, woolyBugger: true },
    rod: 1,         // 1, 2, 3 — gates max cast range
    kayak: 1,       // 1, 2, 3 — gates paddle speed
    sonar: false,
  },
  // Fly stock — see getFlyStock() above. Initialized with the default fly
  // pre-set to infinite; grandfatherFlyStock() tops up the headliner for
  // each previously-unlocked category on first boot after this update.
  flyStock: { adams: 'inf' },
  flyStockGrandfathered: false,
};
const ROD_RANGES   = { 1: 220, 2: 350, 3: 480 };
const KAYAK_SPEEDS = { 1: 1.0, 2: 1.3, 3: 1.6 };
const REWARDS = {
  bluegill:    5,
  pumpkinseed: 8,
  crappie:    15,
  bass:       40,
};
// Gear-tier items. The old type-unlock items (Nymph fly, Wooly Bugger)
// were retired when the fly economy started selling individual patterns.
const SHOP_ITEMS = [
  { id: 'rod2',   cost: 60,  label: 'Mid-grade rod', desc: 'Longer cast (350ft max)',
    img: 'images/mid-grade-rod.png',
    check: s => s.unlocks.rod < 2,   apply: s => { s.unlocks.rod = 2; } },
  { id: 'kayak2', cost: 80,  label: 'Faster kayak',  desc: '+30% paddle speed',
    img: 'images/faster-kayak.png',
    check: s => s.unlocks.kayak < 2, apply: s => { s.unlocks.kayak = 2; } },
  { id: 'sonar',  cost: 200, label: 'Fish finder',   desc: 'Side-view sonar display',
    img: 'images/fish-finder.png',
    check: s => !s.unlocks.sonar,    apply: s => { s.unlocks.sonar = true; } },
  { id: 'rod3',   cost: 250, label: 'Pro rod',       desc: 'Maximum cast (480ft)',
    img: 'images/pro-rod.png',
    check: s => s.unlocks.rod < 3,   apply: s => { s.unlocks.rod = 3; } },
  { id: 'kayak3', cost: 350, label: 'Sea kayak',     desc: '+60% paddle speed',
    img: 'images/sea-kayak.png',
    check: s => s.unlocks.kayak < 3, apply: s => { s.unlocks.kayak = 3; } },
];

// Pack pricing for flies — discounts widen with quantity.
function flyPackCost(pricePerFly, qty) {
  const factor = qty >= 10 ? 0.8 : qty >= 5 ? 0.9 : 1.0;
  return Math.max(1, Math.round(pricePerFly * qty * factor));
}

function refreshUnlocks() {
  MAX_CAST_RANGE = ROD_RANGES[playerState.unlocks.rod] || 220;
  // Kayak upgrades only matter in a boat; on foot the pace is fixed.
  if (player && !player.onFoot) player.maxSpeed = KAYAK_BASE_SPEED * (KAYAK_SPEEDS[playerState.unlocks.kayak] || 1);
  // hide sonar element if not unlocked
  // Show sonar only when it's unlocked AND the player hasn't hidden it.
  // The hidden state is its own preference (persisted via saveProgress)
  // so toggling it doesn't lose the unlock.
  const sonarEl    = document.getElementById('sonar');
  const sonarShowEl = document.getElementById('sonar-show');
  // The fish finder is mounted on the kayak, so it stays behind on foot.
  const owned  = !!playerState.unlocks.sonar && !lvl().onFoot;
  const hidden = !!playerState.sonarHidden;
  if (sonarEl)     sonarEl.style.display     = (owned && !hidden) ? '' : 'none';
  if (sonarShowEl) sonarShowEl.classList.toggle('hidden', !owned || !hidden);
  // make sure selected fly is unlocked
  if (!playerState.unlocks.flies[selectedFly]) selectedFly = 'fly';
  // refresh tackle shop UI if open
  populateShop();
}

function saveProgress() {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(playerState)); } catch {}
  // Cloud mirror: every saveProgress also patches the player's profile row
  // so progress follows them to any device they sign in on next.
  if (window.MP && MP.saveProfile && MP.userId) {
    MP.saveProfile({
      money:           playerState.money,
      level_current:   playerState.level,
      levels_unlocked: playerState.levelsUnlocked,
      // Fly stock + grandfather flag piggyback inside the unlocks JSON
      // column so we don't need a schema migration.
      unlocks:         { ...playerState.unlocks,
                         flyStock: playerState.flyStock,
                         flyStockGrandfathered: playerState.flyStockGrandfathered },
      stats:           playerStats,
      display_name:    MP.getPlayerName(),
      hull_color:      playerAppearance.hull,
      pfd_color:       playerAppearance.pfd,
      hat_color:       playerAppearance.hat,
    });
  }
}
function loadProgress() {
  try {
    let data = localStorage.getItem(PROGRESS_KEY);
    if (data) {
      let parsed = JSON.parse(data);
      if (parsed.money != null) playerState.money = parsed.money;
      if (parsed.level && LEVELS[parsed.level]) playerState.level = parsed.level;
      if (parsed.levelsUnlocked) Object.assign(playerState.levelsUnlocked, parsed.levelsUnlocked);
      if (parsed.unlocks) {
        if (parsed.unlocks.flies) Object.assign(playerState.unlocks.flies, parsed.unlocks.flies);
        if (parsed.unlocks.rod   != null) playerState.unlocks.rod = parsed.unlocks.rod;
        if (parsed.unlocks.kayak != null) playerState.unlocks.kayak = parsed.unlocks.kayak;
        if (parsed.unlocks.sonar != null) playerState.unlocks.sonar = parsed.unlocks.sonar;
      }
      if (parsed.sonarHidden != null)  playerState.sonarHidden = parsed.sonarHidden;
      if (parsed.flyStock)             playerState.flyStock = parsed.flyStock;
      if (parsed.flyStockGrandfathered) playerState.flyStockGrandfathered = parsed.flyStockGrandfathered;
    }
    currentLevel = playerState.level || 'bassLake';
  } catch {}
  grandfatherFlyStock();
}

// One-time migration: players who had a fly category unlocked before the
// fly-economy update get a stock of the headliner pattern to compensate.
// Runs only once per profile (gated by playerState.flyStockGrandfathered).
function grandfatherFlyStock() {
  if (playerState.flyStockGrandfathered) return;
  playerState.flyStock = playerState.flyStock || {};
  playerState.flyStock.adams = 'inf';
  // 10x headliner per category they already paid to unlock
  if (playerState.unlocks?.flies?.nymph)       addFlyStock('princeNymph', 10);
  if (playerState.unlocks?.flies?.woolyBugger) addFlyStock('woolyBugger', 10);
  playerState.flyStockGrandfathered = true;
}

// Merge a freshly-fetched cloud profile into the local playerState +
// appearance + stats. Called once after MP signs in so a player on a fresh
// browser picks up where they left off on another device.
function applyCloudProfile(p) {
  if (!p) return;
  if (p.display_name)   MP.setPlayerName(p.display_name);
  if (p.money != null)  playerState.money = p.money;
  if (p.level_current && LEVELS[p.level_current]) {
    playerState.level = p.level_current;
    currentLevel = p.level_current;
  }
  if (p.levels_unlocked) Object.assign(playerState.levelsUnlocked, p.levels_unlocked);
  if (p.unlocks) {
    if (p.unlocks.flies)                 Object.assign(playerState.unlocks.flies, p.unlocks.flies);
    if (p.unlocks.rod   != null)         playerState.unlocks.rod   = p.unlocks.rod;
    if (p.unlocks.kayak != null)         playerState.unlocks.kayak = p.unlocks.kayak;
    if (p.unlocks.sonar != null)         playerState.unlocks.sonar = p.unlocks.sonar;
    // Fly economy fields piggybacked inside unlocks JSON
    if (p.unlocks.flyStock)              playerState.flyStock = p.unlocks.flyStock;
    if (p.unlocks.flyStockGrandfathered) playerState.flyStockGrandfathered = p.unlocks.flyStockGrandfathered;
  }
  // Run the grandfather migration after merging cloud state too — covers
  // brand-new sign-ins where loadProgress saw an empty localStorage.
  grandfatherFlyStock();
  if (p.stats && typeof p.stats === 'object') {
    Object.assign(playerStats, p.stats);
  }
  if (p.hull_color && HULL_PALETTES[p.hull_color]) playerAppearance.hull = p.hull_color;
  if (p.pfd_color  && PFD_PALETTES [p.pfd_color])  playerAppearance.pfd  = p.pfd_color;
  if (p.hat_color  && HAT_PALETTES [p.hat_color])  playerAppearance.hat  = p.hat_color;
  // Cache merged state to localStorage for fast boot next time
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(playerState)); } catch {}
  refreshUnlocks();
  // Repaint everything that depends on unlocks / level
  if (typeof populateLevelGroup === 'function') populateLevelGroup();
  if (typeof populateMenuFlyGrid === 'function') populateMenuFlyGrid();
}

// Pre-baked static world image — drawn once at setup, then sub-region blitted
// every frame. Contains: forest floor, dirt/sand specks, trees, lake water +
// surface patches, tree shadows, shoreline edge, rocks, logs.
let staticImg = null;
const STATIC_SCALE = 0.5;

// Pre-rendered species sprites as data URLs — used by the catch-toast HUD
// element to show a picture of the fish you just caught.
let speciesPortraits = {};
let flyIcons = {};       // dataURL per fly type, generated procedurally
let menuOpen = true;     // game ignores input while menu is up

// ---- WIND ----
// Wind direction follows the lake's static wind angle (so the wavelets
// the player sees match the drift they feel). Strength wobbles slowly via
// Perlin noise so the breeze breathes.
let wind = { x: 0, y: 0, angle: 0, strength: 0 };
function updateWind() {
  if (!lake) return;
  let t = frameCount * 0.0008;
  let angleJitter = (noise(t, 17.3) - 0.5) * 0.5;       // ±~0.25 rad wobble
  let strengthN   = noise(t + 100, 31.7);
  wind.angle = lake.windAngle + angleJitter;
  wind.strength = 0.35 + strengthN * 0.85;                // ~0.35..1.20
  wind.x = Math.cos(wind.angle) * wind.strength;
  wind.y = Math.sin(wind.angle) * wind.strength;
}

// ---- SOUND ----
// Drop your audio files into /sounds/ with these filenames; missing files are
// skipped silently so the game still runs. Use .mp3 for broadest support.
const SOUND_FILES = {
  cast_start:    'sounds/cast_start.mp3',           // false-cast begins (whoosh)
  cast_release:  'sounds/cast_release.mp3',         // line shoots out
  splash:        'sounds/splash.mp3',               // fly lands on water
  bite:          'sounds/bite.mp3',                 // fish takes the fly
  hookset:       'sounds/hookset.mp3',              // line goes tight
  reel_loop:     'sounds/reelsound.mp3',            // looping reel click while reeling
  catch:         'sounds/catch.mp3',                // fish landed
  snap:          'sounds/snap.mp3',                 // line breaks
  paddle:        'sounds/paddle.mp3',               // paddle stroke in water
  buy:           'sounds/buy.mp3',                  // shop purchase
  eagle:         'sounds/eagle.mp3',                // eagle screech during dive
  // Ambient layers — quietly blended together while you're playing
  ambient:       'sounds/naturebackground.mp3',     // main nature bed
  ambient_birds: 'sounds/bird sounds.mp3',          // bird chirps layer
  ambient_wind:  'sounds/wind.mp3',                 // light wind layer
};

let sounds = {};
let masterVolume = 0.7;
let muted = false;
let audioUnlocked = false;
let activeLoops = {};

function loadSounds() {
  for (let [name, src] of Object.entries(SOUND_FILES)) {
    let audio = new Audio();
    audio.preload = 'auto';
    audio.src = src;
    sounds[name] = audio;
    // missing-file path: drop the entry so playSound becomes a no-op
    audio.addEventListener('error', () => { delete sounds[name]; });
  }
  // restore mute pref
  try {
    let m = localStorage.getItem('bassLakeMuted');
    muted = m === '1';
  } catch {}
}

function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  // Layer ambient beds at low volumes for a richer outdoor atmosphere
  if (sounds.ambient)       startLoop('ambient',       { volume: 0.35 });
  if (sounds.ambient_birds) startLoop('ambient_birds', { volume: 0.18 });
  if (sounds.ambient_wind)  startLoop('ambient_wind',  { volume: 0.22 });
}

function playSound(name, opts = {}) {
  if (muted || !audioUnlocked) return;
  let s = sounds[name];
  if (!s) return;
  try {
    let clone = s.cloneNode();
    clone.volume = (opts.volume != null ? opts.volume : 1) * masterVolume;
    if (opts.rate) clone.playbackRate = opts.rate;
    let p = clone.play();
    if (p && p.catch) p.catch(() => {});
  } catch {}
}

function startLoop(name, opts = {}) {
  if (muted || !audioUnlocked) return;
  if (activeLoops[name]) return;
  let s = sounds[name];
  if (!s) return;
  try {
    let loop = s.cloneNode();
    loop.loop = true;
    loop.volume = (opts.volume != null ? opts.volume : 0.6) * masterVolume;
    let p = loop.play();
    if (p && p.catch) p.catch(() => {});
    activeLoops[name] = loop;
  } catch {}
}

function stopLoop(name) {
  let loop = activeLoops[name];
  if (loop) {
    try { loop.pause(); loop.currentTime = 0; } catch {}
    delete activeLoops[name];
  }
}

// Brings the background sounds back after somebody has been in another app. A phone stops them then, and may leave one
// that says it plays but stands still. If it won't start again by itself, the next touch does it.
function wakeLoops() {
  if (muted || document.hidden) return;
  for (let loop of Object.values(activeLoops)) if (loop.paused) loop.play().catch(() => {});
}
function checkLoops() {
  if (muted || document.hidden) return;
  for (let loop of Object.values(activeLoops)) {
    let stuck = !loop.paused && loop.readyState > 2 && loop.currentTime === loop.lastSeen;
    loop.lastSeen = loop.currentTime;
    if (stuck) loop.pause();
  }
  wakeLoops();
}
setInterval(checkLoops, 1500);
for (let e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, wakeLoops, { capture: true, passive: true });
document.addEventListener('visibilitychange', wakeLoops);
addEventListener('pageshow', wakeLoops);

function setMuted(m) {
  muted = m;
  try { localStorage.setItem('bassLakeMuted', m ? '1' : '0'); } catch {}
  for (let name in activeLoops) {
    let loop = activeLoops[name];
    if (!loop) continue;
    if (m) { try { loop.pause(); } catch {} }
    else   { try { loop.play().catch(() => {}); } catch {} }
  }
  let btn = document.getElementById('mute-btn');
  if (btn) btn.textContent = m ? '🔇' : '🔊';
}

// ---- SONAR ----
let sonarCtx = null;
let sonarW = 280, sonarH = 80;
const SONAR_RANGE = 160;          // world-pixel scan radius around the kayak — tighter for shorter, more pronounced arches
const SONAR_BG = '#0a1813';
const SONAR_SPECIES_COLOR = {
  bluegill:    '#7fc88a',
  pumpkinseed: '#f0b260',
  crappie:     '#dde3e5',
  bass:        '#ff7e5f',
};

const NUM_PANFISH = 220;
const NUM_BASS = 9;

// World is much larger than the viewport — camera scrolls.
const WORLD_W = 5600;
const WORLD_H = 5600;
let cam = { x: 0, y: 0 };
let zoom = 1.0;
const ZOOM_MIN = 0.25, ZOOM_MAX = 2.5;
let dragging = false;
let dragStart = null;
const CAM_SPEED = 14;
const keys = {};

function setup() {
  createCanvas(windowWidth, windowHeight);
  loadProgress();
  buildWorld(seedFromURL());
  finishSetup();
}

// If a ?seed= or ?pin= param is present (a derby join link), seed the world
// from it so this client's lake matches everyone else's in that derby.
function seedFromURL() {
  try {
    let q = new URLSearchParams(location.search);
    let s = q.get('seed') ?? q.get('pin');
    if (s == null) return null;
    return hashSeed(s);
  } catch { return null; }
}

// Turn any string (a derby pin, a share code) into a stable 32-bit integer
// seed. Same string in -> same number out, on every machine.
function hashSeed(str) {
  str = String(str);
  let h = 2166136261 >>> 0;            // FNV-1a
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1e9;
}

// Build (or rebuild) the entire procedural world from a seed. The same seed
// always yields the same lake, props, and fish layout — this is what lets
// every player in a derby fish an identical lake. Pass null for a fresh
// random world (normal single-player).
function buildWorld(seed) {
  worldSeed = (seed == null) ? (Date.now() % 1e9) : seed;
  randomSeed(worldSeed);
  noiseSeed(worldSeed);

  // wipe any world that was here before so rebuilds are clean
  panfish = []; bass = []; lilypads = []; weeds = []; trees = [];
  logs = []; cattails = []; rocks = []; snags = []; ducks = [];
  topoFeatures = []; terrainBlobs = [];
  ripples = []; bubbles = []; eagle = null;

  lake = lvl().river ? new River(WORLD_W, WORLD_H) : new Lake(WORLD_W, WORLD_H);

  // Lake levels put the kayak in the first basin. The river puts the angler
  // on a gravel bar beside the first riffle, zoomed in to a walking scale.
  if (lvl().onFoot) {
    const st = lake.startPoint || lake.basins[0];
    player = new Wader(st.x, st.y);
    zoom = lvl().startZoom || 1.6;
  } else {
    let b = lake.basins[0];
    player = new Kayak(b.x, b.y);
  }
  const hint = document.getElementById('hud-controls');
  if (hint) {
    hint.textContent = lvl().onFoot
      ? 'W A S D hike + wade · hold mouse to false-cast · release to deliver · scroll zoom · 1/2/3 fly · ESC menu'
      : 'W S paddle · A D turn · hold mouse to false-cast · release to deliver · scroll zoom · 1/2/3 fly · ESC menu';
  }
  cam.x = constrain(player.pos.x - width / (2 * zoom), 0, WORLD_W - width / zoom);
  cam.y = constrain(player.pos.y - height / (2 * zoom), 0, WORLD_H - height / zoom);

  // Props — counts and tree style come from the current level config
  let counts = lvl().propCounts;
  let isPine = lvl().treeStyle === 'pine';
  for (let i = 0; i < counts.lilypads; i++) {
    let p = lake.randomEdgePoint(random(0.78, 0.92));
    lilypads.push({ x: p.x, y: p.y, r: random(14, 30), a: random(TWO_PI) });
  }
  for (let i = 0; i < counts.weeds; i++) {
    let p = lake.randomEdgePoint(random(0.7, 0.85));
    weeds.push({ x: p.x, y: p.y, h: random(20, 60), sway: random(TWO_PI) });
  }
  for (let i = 0; i < counts.cattails; i++) {
    let p = lake.randomEdgePoint(random(0.86, 0.98));
    cattails.push({ x: p.x, y: p.y, h: random(28, 55), sway: random(TWO_PI) });
  }

  // Trees — bass lake uses warm deciduous canopies; alpine lake uses dark pines.
  for (let i = 0; i < counts.trees; i++) {
    let p = randomShorePoint(random(40, 320));
    trees.push({
      x: p.x,
      y: p.y,
      r: isPine ? random(30, 60) : random(40, 95),
      shade: random(0.15, 0.35),
      hue: isPine ? 40 + random(-8, 8)  : 50 + random(-12, 12),
      val: isPine ? 60 + random(-10, 10) : 80 + random(-20, 20),
      tone: isPine ? 35 + random(-10, 10) : 50 + random(-15, 15),
      pine: isPine,
    });
  }

  for (let i = 0; i < counts.logs; i++) {
    let p = lake.randomEdgePoint(random(0.85, 1.02));
    let inward = lake.inwardNormal(p.x, p.y);
    let angle = inward.heading() + random(-0.6, 0.6);
    logs.push({
      x: p.x, y: p.y,
      len: random(80, 160),
      thick: random(6, 11),
      a: angle,
    });
  }

  for (let i = 0; i < counts.rocks; i++) {
    let p = lake.randomEdgePoint(random(0.88, 1.03));
    rocks.push({
      x: p.x, y: p.y,
      r: random(6, 18),
      shade: 60 + random(-20, 30),
    });
  }

  // Boulders out in the current (river only). Each one remembers the flow
  // where it sits, for its white water, and leaves a lie in the slack
  // pocket just downstream — classic trout water.
  if (lake.course && lvl().midRocks) {
    const runs = lake.course.filter(p => p.type === 'riffle' || p.type === 'run');
    for (let i = 0; i < lvl().midRocks && runs.length; i++) {
      const p = random(runs), hw = p.w * 0.39;
      const lat = random(-0.7, 0.7) * hw, along = random(-20, 20);
      const x = p.x - p.ty * lat + p.tx * along, y = p.y + p.tx * lat + p.ty * along;
      if (!lake.contains(x, y, 14)) continue;
      const r = random(8, 20);
      if (rocks.some(o => o.mid && Math.hypot(o.x - x, o.y - y) < o.r + r + 26)) continue;
      const f = lake.flowAt(x, y);
      rocks.push({ x, y, r, shade: 60 + random(-20, 30), mid: true, fx: f.x, fy: f.y, sp: f.speed });
      lake.lies.push({ x: x + f.x * (r + 16), y: y + f.y * (r + 16), type: 'pocket' });
    }
  }

  // Topographic features (alpine) — concentric contour rings centered on
  // each feature, drawn like an overhead topo map. Each feature is the
  // center of a "high spot" with elevation shading from green/meadow at
  // the outer rings to grey rock and snow on the inner rings.
  if (lvl().topoFeatures) {
    const tf = lvl().topoFeatures;
    for (let i = 0; i < tf.count; i++) {
      let p = randomShorePoint(random(120, 800));
      topoFeatures.push({
        x: p.x, y: p.y,
        r: random(tf.sizeRange[0], tf.sizeRange[1]),
        seed: random(1000),
        // each feature uses a noise field for irregular ring shapes
        wobbleSeed: random(100),
      });
    }
  }

  // Terrain blobs — large soft color patches across the forest zone for
  // varied ground (snow / rock / meadow / earth mixed together). Driven
  // by the level's terrainBlobs config.
  if (lvl().terrainBlobs) {
    const cfg = lvl().terrainBlobs;
    const types = cfg.types;
    for (let i = 0; i < cfg.count; i++) {
      const p = randomShorePoint(random(40, 700));
      const t = types[Math.floor(Math.random() * types.length)];
      terrainBlobs.push({
        x: p.x, y: p.y,
        r: random(t.range[0], t.range[1]),
        c: t.c, a: t.a,
        // each blob slightly oval/rotated for organic look
        ar: random(0.6, 1.2),
        rot: random(TWO_PI),
      });
    }
  }

  // Snags — sunken stumps with a stub poking above the surface. Predator-
  // friendly cover (pickerel, pike, bass love these). Placed away from shore
  // in mid-water, scattered around the basin.
  for (let i = 0; i < (counts.snags || 0); i++) {
    let p = lake.randomEdgePoint(random(0.55, 0.85));
    if (!lake.contains(p.x, p.y, 25)) continue;
    snags.push({
      x: p.x, y: p.y,
      r: random(7, 14),                  // submerged base radius
      stubH: random(6, 14),              // height of the stub above water
      stubLean: random(-0.6, 0.6),       // slight tilt
      branches: floor(random(0, 3)),     // optional broken-off stub count
      seed: random(1000),
    });
  }

  // Ducks — three pairs hugging the shoreline (mallards usually loaf in pairs)
  for (let i = 0; i < 3; i++) {
    let anchor = lake.randomEdgePoint(random(0.87, 0.93));
    if (!lake.contains(anchor.x, anchor.y, 14)) continue;
    let h = random(TWO_PI);
    let a = new Duck(anchor.x, anchor.y);
    a.heading = a.targetHeading = h;
    let off = random(TWO_PI);
    let bx = anchor.x + Math.cos(off) * 32;
    let by = anchor.y + Math.sin(off) * 32;
    let b = new Duck(bx, by);
    b.heading = b.targetHeading = h;
    // pair them so they flush together
    a.mate = b; b.mate = a;
    ducks.push(a, b);
  }

  // Fish — counts and species come from the current level config. Each
  // species' SPECIES.class field decides whether it spawns as a Panfish (boid
  // flocking) or a Bass (lurker/strike predator).
  for (let species in lvl().spawn) {
    let count = lvl().spawn[species];
    let cfg = SPECIES[species];
    if (!cfg) continue;
    for (let i = 0; i < count; i++) {
      let p = pickSpawnPoint(cfg, species);
      if (cfg.class === 'bass') {
        bass.push(new Bass(p.x, p.y, species));
      } else {
        panfish.push(new Panfish(p.x, p.y, species, p.lie));
      }
    }
  }

  // Derive each prop's look (sprite, canopy size, pad type) from where the
  // simulation put it, then paint the static world.
  Art.prepareWorld();
  buildStaticImage();

  // Re-randomize the cosmetic RNG. World layout is now locked in; from here
  // on random() drives per-frame animation (eagle timers, paddle pitch,
  // wander noise) which should NOT be in lockstep across clients on a seed.
  randomSeed((Date.now() + (performance.now() * 1000 | 0)) % 1e9);
  noiseSeed((Date.now() ^ 0x9e3779b9) >>> 0);
}

// One-time wiring (UI, sounds, event listeners). Runs once per page load and
// must NOT be repeated when buildWorld() rebuilds the lake.
function finishSetup() {
  // Pull the cloud profile after MP signs in — applies appearance,
  // unlocks, stats, money, level, etc. so cross-device progress works.
  if (window.MP && MP.whenReady) {
    MP.whenReady()
      .then(() => MP.loadProfile())
      .then(p => applyCloudProfile(p))
      .catch(e => console.warn('[profile] cloud load failed:', e.message || e));

    // If the player signs in / signs out / converts anonymous->permanent
    // via the Account section, reload the cloud profile so progress and
    // appearance reflect the new identity.
    MP.onAuthChange(async ({ userChanged }) => {
      if (!userChanged) {
        // Same user, just a state refresh (e.g. anonymous -> email linked).
        // Re-render the Account section if the modal is open.
        if (!document.getElementById('profile')?.classList.contains('hidden')) {
          refreshProfileView();
        }
        return;
      }
      try {
        const p = await MP.loadProfile();
        applyCloudProfile(p);
      } catch (e) { console.warn('[profile] reload after auth change failed:', e.message || e); }
      if (!document.getElementById('profile')?.classList.contains('hidden')) {
        refreshProfileView();
      }
    });
  }
  buildSpeciesPortraits();
  buildFlyIcons();
  populateLevelGroup();
  populateMenuFlyGrid();
  initSonar();
  refreshUnlocks();
  loadSounds();
  let btn = document.getElementById('start-button');
  if (btn) btn.addEventListener('click', () => {
    unlockAudio();
    document.getElementById('menu').classList.add('hidden');
    menuOpen = false;
  });
  let shopBtn = document.getElementById('shop-button');
  if (shopBtn) shopBtn.addEventListener('click', () => {
    populateShop();
    document.getElementById('shop').classList.remove('hidden');
  });
  wireDerbyUI();
  wireProfileUI();
  wireFieldGuide();
  let shopClose = document.getElementById('shop-close');
  if (shopClose) shopClose.addEventListener('click', () => {
    document.getElementById('shop').classList.add('hidden');
  });
  let menuBtn = document.getElementById('menu-btn');
  if (menuBtn) menuBtn.addEventListener('click', () => toggleMenu());
  let netBtn = document.getElementById('net-btn');
  if (netBtn) netBtn.addEventListener('click', () => sampleWaterAtKayak());
  // Sonar show/hide buttons
  document.getElementById('sonar-hide')?.addEventListener('click', () => toggleSonarVisible(false));
  document.getElementById('sonar-show')?.addEventListener('click', () => toggleSonarVisible(true));
  let muteBtn = document.getElementById('mute-btn');
  if (muteBtn) {
    muteBtn.textContent = muted ? '🔇' : '🔊';
    muteBtn.addEventListener('click', () => {
      unlockAudio();
      setMuted(!muted);
    });
  }
  let flyBadge = document.getElementById('hud-fly');
  if (flyBadge) flyBadge.addEventListener('click', () => { if (!menuOpen) openFlyBox(); });
  let flyboxClose = document.getElementById('flybox-close');
  if (flyboxClose) flyboxClose.addEventListener('click', closeFlyBox);
  let flyboxBg = document.getElementById('flybox');
  if (flyboxBg) flyboxBg.addEventListener('click', e => {
    if (e.target === flyboxBg) closeFlyBox();
  });
  initTouchControls();
}

// ---- TOUCH UI ----
function initTouchControls() {
  // Fly selector buttons
  let flyBtns = document.querySelectorAll('.fly-btn');
  let updateActive = () => {
    flyBtns.forEach(b => b.classList.toggle('active', b.dataset.fly === selectedFly));
  };
  flyBtns.forEach(b => {
    b.addEventListener('click', e => {
      if (menuOpen) return;
      if (!playerState.unlocks.flies[b.dataset.fly]) return;   // locked
      selectedFly = b.dataset.fly;
      updateActive();
      e.preventDefault();
    });
  });
  // also flag locked buttons with the .locked class for CSS styling
  let updateLocked = () => {
    flyBtns.forEach(b => b.classList.toggle('locked', !playerState.unlocks.flies[b.dataset.fly]));
  };
  updateLocked();
  setInterval(updateLocked, 500);
  updateActive();
  // refresh active highlight whenever user uses 1/2/3 keys too — poll cheaply
  setInterval(updateActive, 200);

  // Virtual joystick (writes into the existing keys.{up,down,left,right} bools)
  let stick = document.getElementById('joystick-stick');
  let base = document.getElementById('joystick');
  let activePointer = null;
  let originX = 0, originY = 0;
  const MAX_R = 50;          // pixels of stick travel
  const DEADZONE = 0.20;

  let setStickFromPointer = (clientX, clientY) => {
    let rect = base.getBoundingClientRect();
    let cx = rect.left + rect.width / 2;
    let cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    let mag = Math.hypot(dx, dy);
    if (mag > MAX_R) { dx = (dx / mag) * MAX_R; dy = (dy / mag) * MAX_R; }
    stick.style.transform = `translate(${dx}px, ${dy}px)`;
    // Absolute-direction steering: stick angle = world heading you want to go.
    // The kayak rotates toward that angle and paddles forward automatically.
    const norm = Math.min(mag / MAX_R, 1);
    if (player) {
      if (norm < DEADZONE) {
        player.mobileAim = null;
      } else {
        player.mobileAim = { dx, dy, mag: norm };
      }
    }
  };
  let resetStick = () => {
    stick.style.transform = 'translate(0,0)';
    if (player) player.mobileAim = null;
    activePointer = null;
  };
  base.addEventListener('pointerdown', e => {
    if (menuOpen) return;
    activePointer = e.pointerId;
    base.setPointerCapture(e.pointerId);
    setStickFromPointer(e.clientX, e.clientY);
    e.preventDefault();
  });
  base.addEventListener('pointermove', e => {
    if (e.pointerId !== activePointer) return;
    setStickFromPointer(e.clientX, e.clientY);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(evt => {
    base.addEventListener(evt, e => {
      if (e.pointerId === activePointer) resetStick();
    });
  });

  // Cast button — touch to start a cast, DRAG the finger off the button in
  // the direction you want to cast (top-down aim), release to deliver. While
  // dragging we update the cast target so the false-cast line previews where
  // the fly will land.
  let castBtn = document.getElementById('cast-btn');
  let castPointer = null;
  let castStartX = 0, castStartY = 0;
  const DRAG_DEADZONE = 16;  // ignore tiny finger wobble

  let aimCastFromDrag = (dx, dy) => {
    const mag = Math.hypot(dx, dy);
    let wx, wy;
    if (mag < DRAG_DEADZONE) {
      // No real drag yet — aim straight ahead of the kayak
      const aheadDist = MAX_CAST_RANGE * 0.9;
      wx = player.pos.x + Math.cos(player.heading) * aheadDist;
      wy = player.pos.y + Math.sin(player.heading) * aheadDist;
    } else {
      // Drag direction = aim direction (top-down), distance up to MAX
      const nx = dx / mag, ny = dy / mag;
      const reach = Math.min(mag * 3, MAX_CAST_RANGE * 0.95); // longer drag = farther cast preview
      wx = player.pos.x + nx * reach;
      wy = player.pos.y + ny * reach;
    }
    window.mouseX = (wx - cam.x) * zoom;
    window.mouseY = (wy - cam.y) * zoom;
  };

  castBtn.addEventListener('pointerdown', e => {
    if (menuOpen) return;
    unlockAudio();
    castPointer = e.pointerId;
    castStartX = e.clientX;
    castStartY = e.clientY;
    castBtn.setPointerCapture(e.pointerId);
    castBtn.classList.add('charging');
    if (cast && cast.state === 'hooked') {
      cast.reeling = true;
      startLoop('reel_loop', { volume: 0.5 });
      return;
    }
    if (cast && cast.state === 'fishing') {
      cast.startReel();
      castBtn.classList.remove('charging');
      return;
    }
    if (cast && cast.state !== 'done') return;
    aimCastFromDrag(0, 0);   // initial aim — straight ahead
    cast = new FlyCast();
    playSound('cast_start');
    e.preventDefault();
  });
  castBtn.addEventListener('pointermove', e => {
    if (e.pointerId !== castPointer) return;
    if (!cast || cast.state !== 'aerial') return;   // only aim during the back-and-forth
    aimCastFromDrag(e.clientX - castStartX, e.clientY - castStartY);
  });
  let endCast = (e) => {
    if (e.pointerId !== castPointer) return;
    castBtn.classList.remove('charging');
    castPointer = null;
    if (cast && cast.state === 'aerial') cast.release();
    if (cast && cast.state === 'hooked') {
      cast.reeling = false;
      stopLoop('reel_loop');
    }
  };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(evt => {
    castBtn.addEventListener(evt, endCast);
  });
}

function initSonar() {
  let canvas = document.getElementById('sonar-canvas');
  if (!canvas) return;
  // Match the canvas backing buffer to its CSS size so scrolling stays crisp
  let cssW = canvas.clientWidth || canvas.width;
  let cssH = canvas.clientHeight || canvas.height;
  canvas.width = cssW;
  canvas.height = cssH;
  sonarW = cssW;
  sonarH = cssH;
  sonarCtx = canvas.getContext('2d');
  sonarCtx.imageSmoothingEnabled = false;
  // Initial fill
  sonarCtx.fillStyle = SONAR_BG;
  sonarCtx.fillRect(0, 0, sonarW, sonarH);
  // Faint horizontal mid-line as depth reference
  sonarCtx.fillStyle = 'rgba(255, 220, 130, 0.08)';
  sonarCtx.fillRect(0, Math.floor(sonarH / 2), sonarW, 1);
}

function updateSonar() {
  if (!sonarCtx || menuOpen) return;
  // Scroll the existing display left by 1px (drawImage source-self with offset)
  sonarCtx.drawImage(sonarCtx.canvas, -1, 0);
  // Repaint the rightmost column with fresh data
  let xCol = sonarW - 1;
  sonarCtx.fillStyle = SONAR_BG;
  sonarCtx.fillRect(xCol, 0, 1, sonarH);

  // Bottom contour — derived from local lake depth so the bottom rises near
  // shore and dips in basins, like a real sonar trace.
  let lakeDepth = lake.depthAt(player.pos.x, player.pos.y);   // 0 (shore) → 1 (basin)
  let bottomY = Math.floor(2 + lakeDepth * (sonarH - 4));
  // shade from the bottom down to make a "ground" band
  sonarCtx.fillStyle = 'rgba(120, 90, 50, 0.55)';
  sonarCtx.fillRect(xCol, bottomY, 1, sonarH - bottomY);
  sonarCtx.fillStyle = 'rgba(180, 140, 80, 0.85)';
  sonarCtx.fillRect(xCol, bottomY, 1, 1);

  // Faint mid-line so depth is readable
  sonarCtx.fillStyle = 'rgba(255, 220, 130, 0.08)';
  sonarCtx.fillRect(xCol, Math.floor(sonarH / 2), 1, 1);

  // Plot fish using a sonar-cone apparent-depth model so passing fish trace
  // arches: apparent_y = sqrt(depth² + lateral²). A fish off to the side
  // echoes from a longer slant range than one directly below, so it shows up
  // deeper on the display. As the kayak closes in, apparent_y dips toward
  // true depth (the peak of the arch), then climbs again as it passes.
  let scanR2 = SONAR_RANGE * SONAR_RANGE;
  let lateralScale = sonarH / SONAR_RANGE;     // world px → display px (vertical)
  let plot = (f, isBass) => {
    let dx = f.pos.x - player.pos.x;
    let dy = f.pos.y - player.pos.y;
    let d2 = dx * dx + dy * dy;
    if (d2 > scanR2) return;
    let zNorm = Math.max(0, Math.min(1, f.z != null ? f.z : 0.4));
    let depthPix = 2 + zNorm * (sonarH - 4);
    let lateralPix = Math.sqrt(d2) * lateralScale;
    let apparentY = Math.sqrt(depthPix * depthPix + lateralPix * lateralPix);
    if (apparentY > sonarH - 2 || apparentY > bottomY - 1) return;
    let y = Math.floor(apparentY);
    let color = SONAR_SPECIES_COLOR[f.species] || '#9c9';
    sonarCtx.fillStyle = color;
    // 2px-wide, 1-2px tall blip — successive frames stitch into a curve
    let h = isBass ? 2 : 1;
    let w = isBass ? 2 : 1;
    sonarCtx.fillRect(xCol - (w - 1), y - Math.floor(h / 2), w, h);
  };
  for (let f of panfish) plot(f, false);
  for (let b of bass)   plot(b, true);

  // Right-edge "now" indicator — a thin yellow line
  sonarCtx.fillStyle = 'rgba(255, 230, 130, 0.35)';
  sonarCtx.fillRect(xCol, 0, 1, sonarH);
}

function populateFlyBox() {
  let grid = document.getElementById('flybox-grid');
  if (!grid) return;
  const order = ['fly', 'nymph', 'woolyBugger'];
  const hotkeys = { fly: '1', nymph: '2', woolyBugger: '3' };
  const catLabel = { fly: 'Dry Flies', nymph: 'Nymphs', woolyBugger: 'Streamers' };
  let html = '';
  for (const cat of order) {
    const unlocked = playerState.unlocks.flies[cat];
    const patterns = FLY_PATTERNS[cat] || [];
    html += `<div class="flybox-section">
      <div class="flybox-section-title">${catLabel[cat]} <span class="flybox-hotkey">[${hotkeys[cat]}]</span>${unlocked ? '' : ' 🔒'}</div>
      <div class="flybox-row">`;
    for (const p of patterns) {
      const active = selectedFly === cat && selectedPatterns[cat] === p.id;
      const matchesHatch = currentHatch && p.hatches && p.hatches.includes(currentHatch.id);
      const cls = 'flybox-pat' + (active ? ' active' : '') + (!unlocked ? ' locked' : '') + (matchesHatch ? ' hatch' : '');
      const img = flyIcons[p.id] ? `<img src="${flyIcons[p.id]}" alt="${p.label}">` : '';
      const hatchTag = matchesHatch ? `<span class="flybox-hatch-tag">★ matches</span>` : '';
      html += `<div class="${cls}" data-cat="${cat}" data-pat="${p.id}" title="${escapeHtmlGlobal(p.desc || '')}">
        ${img}
        <div class="pat-name">${escapeHtmlGlobal(p.label)}</div>
        <div class="pat-desc">${escapeHtmlGlobal(p.desc || '')}</div>
        ${hatchTag}
      </div>`;
    }
    html += `</div></div>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll('.flybox-pat').forEach(el => {
    el.addEventListener('click', () => {
      const cat = el.dataset.cat;
      const pat = el.dataset.pat;
      if (!playerState.unlocks.flies[cat]) return;
      trySelectFly(cat);
      setPattern(cat, pat);
      populateFlyBox();
      closeFlyBox();
    });
  });
}

// Pool of "examining the fly box" pixel-art sprites. openFlyBox picks
// ONE at random for variety — no animation, no flashing.
const FLY_BOX_FRAMES = [
  'images/fly-box.png',
  'images/examine-fly-box-1.png',
  'images/examine-fly-box-2.png',
  'images/examine-fly-box-3.png',
];

function openFlyBox() {
  populateFlyBox();
  document.getElementById('flybox')?.classList.remove('hidden');
  const banner = document.querySelector('#flybox .flybox-banner');
  if (banner) {
    banner.src = FLY_BOX_FRAMES[Math.floor(Math.random() * FLY_BOX_FRAMES.length)];
  }
}
function closeFlyBox() { document.getElementById('flybox')?.classList.add('hidden'); }

function populateLevelGroup() {
  let group = document.getElementById('level-group');
  if (!group) return;
  group.innerHTML = Object.entries(LEVELS).map(([id, L]) => {
    let active = id === currentLevel;
    let unlocked = playerState.levelsUnlocked[id];
    let cls = 'level-card' + (active ? ' active' : '') + (!unlocked ? ' locked' : '');
    let status = active
      ? 'Active'
      : (unlocked ? 'Tap to switch' : `Locked · $${L.unlockCost}`);
    return `<div class="${cls}" data-level="${id}">
      <div class="lvl-name">${L.name}</div>
      <div class="lvl-blurb">${L.blurb}</div>
      <div class="lvl-status">${status}</div>
    </div>`;
  }).join('');
  group.querySelectorAll('.level-card').forEach(el => {
    el.addEventListener('click', () => onLevelCardClick(el.dataset.level));
  });
  // Also reflect current level in the menu title/tagline + chrome
  applyMenuChromeForLevel(currentLevel);

  // Preview chrome on hover/tap of unlocked level cards (lets the player
  // see the bg + hero for a level before they commit).
  group.querySelectorAll('.level-card').forEach(el => {
    el.addEventListener('mouseenter', () => applyMenuChromeForLevel(el.dataset.level));
    el.addEventListener('mouseleave', () => applyMenuChromeForLevel(currentLevel));
  });
}

// Random pick of a level's heroPool, cached per-level so hovering doesn't
// flicker. A new pick happens whenever the level actually CHANGES (when
// the user clicks the level card and currentLevel updates).
const _heroChoice = {};
function pickHeroForLevel(id) {
  const L = LEVELS[id];
  const pool = (L && L.heroPool) || (L && L.heroImg ? [L.heroImg] : []);
  if (!pool.length) return null;
  if (_heroChoice[id]) return _heroChoice[id];
  _heroChoice[id] = pool[Math.floor(Math.random() * pool.length)];
  return _heroChoice[id];
}

// Force a re-roll for a level — called when the user actively switches
// to that level so each visit feels fresh.
function rerollHeroForLevel(id) { delete _heroChoice[id]; return pickHeroForLevel(id); }

// Swap menu hero image + body class (which CSS uses to pick the right
// painted background) based on a level id.
function applyMenuChromeForLevel(id) {
  const L = LEVELS[id];
  if (!L) return;
  const titleEl = document.getElementById('menu-title');
  const taglineEl = document.getElementById('menu-tagline');
  const heroEl = document.querySelector('.menu-hero');
  if (titleEl)   titleEl.textContent = L.name;
  if (taglineEl) taglineEl.textContent = L.blurb;
  const heroSrc = pickHeroForLevel(id);
  if (heroEl && heroSrc) heroEl.src = heroSrc;
  // body.level-<id> — CSS keys the bg image off this so adding a new
  // level is just an extra class rule.
  document.body.classList.remove(...Object.keys(LEVELS).map(k => 'level-' + k));
  document.body.classList.add('level-' + id);
  // The movement keys read differently in a boat and on foot.
  const rows = document.querySelectorAll('#menu .ctrl-row');
  if (rows.length >= 2) {
    rows[0].innerHTML = L.onFoot ? '<span class="key">W A S D</span> hike the bank and wade the shallows'
                                 : '<span class="key">W S</span> paddle forward / back';
    rows[1].innerHTML = L.onFoot ? '<span class="key">deep</span> the holes are over your waders — fish them from the edge'
                                 : '<span class="key">A D</span> turn the kayak';
  }
}

async function onLevelCardClick(id) {
  if (!LEVELS[id]) return;
  if (id === currentLevel) return;
  if (!playerState.levelsUnlocked[id]) {
    // try to buy the unlock with current money
    let cost = LEVELS[id].unlockCost || 0;
    if (playerState.money < cost) return;
    // Explicit confirmation — the user shouldn't accidentally spend $150
    // just by clicking a level card.
    const L = LEVELS[id];
    if (!confirm(`Buy ${L.name} for $${cost}?\n\nYou currently have $${playerState.money}.`)) return;
    playerState.money -= cost;
    playerState.levelsUnlocked[id] = true;
    playSound('buy');
  }
  playerState.level = id;
  // Each fresh level switch picks a new hero from the pool
  rerollHeroForLevel(id);
  saveProgress();
  // Flush any pending cloud-profile save BEFORE the reload, otherwise the
  // 1.2s debounce timer is killed by navigation and the next page load
  // reads stale cloud state that overwrites the unlock we just made.
  if (window.MP?.flushProfile) await MP.flushProfile();
  // hard reload for a clean world rebuild with new palette/species/props
  location.reload();
}

function populateMenuFlyGrid() {
  let grid = document.getElementById('fly-grid');
  if (!grid) return;
  let entries = [
    { fly: 'fly',         species: 'bluegill',     desc: 'Bluegill · Pumpkinseed' },
    { fly: 'nymph',       species: 'crappie',      desc: 'Crappie' },
    { fly: 'woolyBugger', species: 'bass',         desc: 'Largemouth Bass' },
  ];
  grid.innerHTML = entries.map(e => {
    let portrait = speciesPortraits[e.species];
    let img = portrait ? `<img src="${portrait}">` : '';
    let locked = !playerState.unlocks.flies[e.fly];
    return `<div class="fly-card${locked ? ' locked' : ''}">${img}<div class="name">${FLY_CONFIG[e.fly].label}</div><div class="target">${e.desc}</div></div>`;
  }).join('');
}

function populateShop() {
  let list = document.getElementById('shop-list');
  let moneyEl = document.getElementById('shop-money');
  if (moneyEl) moneyEl.textContent = `$${playerState.money}`;
  if (!list) return;

  const CAT_LABELS = { fly: 'Dry Flies', nymph: 'Nymphs', woolyBugger: 'Streamers' };
  const PACKS = [1, 5, 10];

  // Build the Flies section: every non-default pattern as a card with
  // current stock + three buy-quantity buttons.
  let fliesHtml = '';
  for (const cat of ['fly', 'nymph', 'woolyBugger']) {
    fliesHtml += `<div class="shop-subhead">${CAT_LABELS[cat]}</div>`;
    fliesHtml += '<div class="shop-fly-grid">';
    for (const p of FLY_PATTERNS[cat]) {
      if (p.isDefault) continue;     // Adams is free + infinite; no shop entry
      const stock = getFlyStock(p.id);
      const img = flyIcons[p.id] ? `<img src="${flyIcons[p.id]}" alt="">` : '';
      const buys = PACKS.map(q => {
        const cost = flyPackCost(p.price, q);
        const aff  = playerState.money >= cost;
        return `<button class="shop-buy" data-pat="${p.id}" data-qty="${q}" data-cost="${cost}" ${aff ? '' : 'disabled'}>×${q}<span>$${cost}</span></button>`;
      }).join('');
      fliesHtml += `<div class="shop-fly">
        <div class="shop-fly-img">${img}</div>
        <div class="shop-fly-info">
          <div class="shop-fly-name">${escapeHtmlGlobal(p.label)}</div>
          <div class="shop-fly-desc">${escapeHtmlGlobal(p.desc || '')}</div>
          <div class="shop-fly-stock">In box: <b>×${stock}</b></div>
        </div>
        <div class="shop-fly-buys">${buys}</div>
      </div>`;
    }
    fliesHtml += '</div>';
  }

  // Gear section: rod / kayak / sonar tiers — owned items grey out.
  // Same card layout as flies (image + info + price + buy button).
  const gearHtml = SHOP_ITEMS.map(item => {
    const owned = !item.check(playerState);
    const canAfford = playerState.money >= item.cost;
    const dis = owned || !canAfford;
    const img = item.img ? `<img src="${escapeHtmlGlobal(item.img)}" alt="">` : '';
    return `<div class="shop-item${owned ? ' owned' : ''}">
      <div class="shop-item-img">${img}</div>
      <div class="info">
        <div class="name">${escapeHtmlGlobal(item.label)}</div>
        <div class="desc">${escapeHtmlGlobal(item.desc)}</div>
      </div>
      <div class="price">$${item.cost}</div>
      <button data-id="${item.id}" ${dis ? 'disabled' : ''}>${owned ? 'Owned' : 'Buy'}</button>
    </div>`;
  }).join('');

  list.innerHTML = `
    <div class="shop-section">
      <div class="shop-section-title">🪶 Flies</div>
      ${fliesHtml}
    </div>
    <div class="shop-section">
      <div class="shop-section-title">⚙️ Gear</div>
      ${gearHtml}
    </div>
  `;

  // Fly-buy buttons
  list.querySelectorAll('.shop-buy').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pat;
      const qty = parseInt(btn.dataset.qty, 10) || 1;
      const cost = parseInt(btn.dataset.cost, 10) || 0;
      if (playerState.money < cost) return;
      const pat = findPattern(id);
      playerState.money -= cost;
      addFlyStock(id, qty);
      playSound('buy');
      saveProgress();
      populateShop();
      // Visible feedback: toast at the top of the shop card + green pulse
      // on the corresponding fly row + money counter flash.
      const label = pat ? pat.label : 'Fly';
      showShopToast(`+${qty} ${label} — added to Fly Box`);
      flashShopCard(`.shop-fly [data-pat="${id}"]`);
      flashShopMoney();
    });
  });

  // Gear buttons — same behavior as before
  list.querySelectorAll('button[data-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = SHOP_ITEMS.find(i => i.id === btn.dataset.id);
      if (!item || !item.check(playerState) || playerState.money < item.cost) return;
      playerState.money -= item.cost;
      item.apply(playerState);
      saveProgress();
      refreshUnlocks();
      populateMenuFlyGrid();
      populateShop();
      playSound('buy');
      showShopToast(`✓ ${item.label} purchased`);
      flashShopCard(`.shop-item [data-id="${item.id}"]`);
      flashShopMoney();
    });
  });
}

// ----------------------------------------------------------------------------
// Shop purchase feedback — invoked from the buy handlers in populateShop().
// We re-render the shop list on every buy (so stock counts update), which
// nukes any animation mid-flight. So we run these AFTER populateShop() and
// scope our selectors to the freshly-rendered DOM.
// ----------------------------------------------------------------------------
function showShopToast(msg) {
  const card = document.querySelector('#shop .shop-card');
  if (!card) return;
  let toast = document.getElementById('shop-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'shop-toast';
    card.appendChild(toast);
  }
  toast.innerHTML = `<span class="check">✓</span>${escapeHtmlGlobal(msg)}`;
  // Restart the CSS animation by removing + force-reflow + re-adding.
  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');
}
function flashShopCard(buttonSelector) {
  // The buy button was inside a .shop-fly or .shop-item row — find that
  // ancestor on the FRESH DOM (populateShop just re-rendered).
  const btn = document.querySelector(`#shop ${buttonSelector}`);
  const row = btn?.closest('.shop-fly, .shop-item');
  if (!row) return;
  row.classList.remove('bought-flash');
  void row.offsetWidth;
  row.classList.add('bought-flash');
  setTimeout(() => row.classList.remove('bought-flash'), 750);
}
function flashShopMoney() {
  const m = document.getElementById('shop-money');
  if (!m) return;
  m.classList.remove('money-flash');
  void m.offsetWidth;
  m.classList.add('money-flash');
  setTimeout(() => m.classList.remove('money-flash'), 650);
}

function buildFlyIcons() {
  // Map pattern.id -> img src (or dataURL from procedural draw).
  flyIcons = {};
  for (const cat of Object.keys(FLY_PATTERNS)) {
    for (const p of FLY_PATTERNS[cat]) {
      if (p.img) {
        flyIcons[p.id] = p.img;
      } else {
        // Procedural — bake a 120x80 dataURL once per pattern at load
        const g = createGraphics(120, 80);
        g.pixelDensity(2);
        g.clear();
        drawFlyPattern(g, p.id, 60, 40);
        flyIcons[p.id] = g.canvas.toDataURL('image/png');
      }
    }
  }
}

// Procedural fly pattern variants. Falls back to drawFlyArt() for the
// generic category look, then overlays pattern-specific touches.
function drawFlyPattern(g, patternId, x, y) {
  // Defaults — body color, wing color, accent. Tweaked per pattern below.
  let bodyCol = [120, 95, 60], wingCol = [225, 220, 200], accentCol = [60, 45, 25];

  if (patternId === 'elkHairCaddis') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    g.noStroke();
    // Tan dubbed body
    g.fill(180, 140, 90); g.ellipse(-2, 0, 30, 10);
    // Brown palmered hackle
    g.stroke(110, 80, 45, 220); g.strokeWeight(0.8);
    for (let i = -16; i < 10; i += 3) g.line(i, -5, i, 5);
    g.noStroke();
    // Elk hair wing — tent shape, lighter tan
    g.fill(215, 185, 130);
    g.triangle(-12, -3, 8, -3, -2, -16);
    g.fill(170, 145, 100, 230);
    g.triangle(-12, -3, 8, -3, -3, -12);
    g.fill(60, 45, 25);
    g.ellipse(8, -2, 5, 5);
    g.pop();
    return;
  }
  if (patternId === 'griffithsGnat') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.4); g.noFill();
    g.bezier(20, -2, 18, 10, 8, 13, 0, 10);
    // Peacock body
    g.noStroke();
    g.fill(45, 70, 50); g.ellipse(-2, 0, 22, 7);
    // Grizzly hackle (alternating dark/light radial)
    g.stroke(80, 70, 55, 230);
    for (let a = 0; a < TWO_PI; a += PI / 10) g.line(-2, 0, -2 + Math.cos(a) * 12, Math.sin(a) * 12);
    g.stroke(225, 215, 195, 200);
    for (let a = PI / 20; a < TWO_PI; a += PI / 10) g.line(-2, 0, -2 + Math.cos(a) * 12, Math.sin(a) * 12);
    g.pop();
    return;
  }
  if (patternId === 'parachuteAdams') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    g.noStroke();
    // Grey muskrat body
    g.fill(120, 115, 105); g.ellipse(-2, -1, 30, 9);
    // Single tall white post
    g.fill(245, 245, 240); g.rect(-2, -22, 3, 18, 1);
    // Horizontal grizzly hackle wrapped around post
    g.stroke(80, 70, 55, 220); g.strokeWeight(0.8);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * TWO_PI;
      g.line(-2, -4, -2 + Math.cos(a) * 14, -4 + Math.sin(a) * 5);
    }
    g.pop();
    return;
  }
  if (patternId === 'pheasantTail') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    g.noStroke();
    // Reddish-brown body
    g.fill(110, 65, 35); g.ellipse(-4, 0, 32, 10);
    // Copper rib
    g.stroke(180, 110, 50, 220); g.strokeWeight(0.7);
    for (let i = -18; i < 4; i += 2.5) g.line(i, -5, i + 1, 5);
    g.noStroke();
    // Tail fibers
    g.stroke(100, 60, 30); g.strokeWeight(0.7);
    g.line(-19, -2, -25, -4); g.line(-19, -1, -26, -1); g.line(-19, 0, -25, 3);
    g.noStroke();
    // Gold bead head
    g.fill(220, 175, 70); g.ellipse(11, -1, 10, 10);
    g.fill(140, 100, 35, 180); g.arc(11, -1, 10, 10, PI/2, 3*PI/2);
    g.pop();
    return;
  }
  if (patternId === 'haresEar') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    g.noStroke();
    // Buggy grey-brown body with spiky guard hairs
    g.fill(135, 115, 85); g.ellipse(-4, 0, 32, 11);
    g.stroke(70, 55, 35, 200); g.strokeWeight(0.7);
    for (let i = -18; i < 4; i += 2) {
      const dy = (Math.sin(i) + 1) * 5;
      g.line(i, -3 - dy, i, 3 + dy);
    }
    g.noStroke();
    // Gold bead head
    g.fill(220, 175, 70); g.ellipse(11, -1, 10, 10);
    g.fill(140, 100, 35, 180); g.arc(11, -1, 10, 10, PI/2, 3*PI/2);
    g.pop();
    return;
  }
  if (patternId === 'zebraMidge') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.3); g.noFill();
    g.bezier(20, -2, 18, 10, 8, 13, 0, 10);
    g.noStroke();
    // Black slim body
    g.fill(20, 20, 25); g.ellipse(-2, 0, 22, 6);
    // Silver wire ribs
    g.stroke(200, 210, 220); g.strokeWeight(0.6);
    for (let i = -12; i < 6; i += 2) g.line(i, -3, i + 1, 3);
    g.noStroke();
    // Silver bead head
    g.fill(220, 220, 230); g.ellipse(7, -1, 7, 7);
    g.fill(150, 155, 165, 160); g.arc(7, -1, 7, 7, PI/2, 3*PI/2);
    g.pop();
    return;
  }
  if (patternId === 'damselNymph') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.4); g.noFill();
    g.bezier(28, -2, 26, 12, 14, 16, 4, 12);
    g.noStroke();
    // Slim olive body
    g.fill(80, 110, 60); g.ellipse(-4, 0, 36, 7);
    // Marabou tail (three feathery fibers)
    g.stroke(70, 100, 55, 220); g.strokeWeight(0.8);
    g.line(-21, -2, -32, -5); g.line(-22, 0, -34, 0); g.line(-21, 2, -32, 5);
    g.noStroke();
    // Bead-chain eyes
    g.fill(40, 40, 50); g.ellipse(11, -3, 5, 5); g.ellipse(11, 3, 5, 5);
    g.fill(220, 220, 230); g.ellipse(11, -3, 2, 2); g.ellipse(11, 3, 2, 2);
    g.pop();
    return;
  }
  if (patternId === 'stoneflyNymph') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(32, -3, 30, 14, 14, 20, 4, 14);
    g.noStroke();
    // Big dark brown segmented body
    g.fill(70, 50, 30); g.ellipse(-6, 0, 36, 13);
    g.fill(45, 30, 18, 220);
    for (let i = -22; i < 6; i += 4) g.rect(i, -7, 2, 13);
    // Wing case (darker pad on thorax)
    g.fill(35, 25, 15); g.ellipse(2, -1, 14, 8);
    // Rubber legs (4 splayed)
    g.stroke(180, 140, 90, 220); g.strokeWeight(1.4);
    g.line(0, 5, -12, 14); g.line(0, -5, -12, -14);
    g.line(4, 5, 14, 12); g.line(4, -5, 14, -12);
    g.noStroke();
    // Brass bead head
    g.fill(200, 160, 60); g.ellipse(13, -1, 11, 11);
    g.fill(120, 90, 30, 180); g.arc(13, -1, 11, 11, PI/2, 3*PI/2);
    g.pop();
    return;
  }
  if (patternId === 'clouserMinnow') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    g.noStroke();
    // White belly (long)
    g.fill(240, 240, 235); g.ellipse(-6, 4, 40, 8);
    // Chartreuse back
    g.fill(170, 200, 70); g.ellipse(-6, -2, 40, 6);
    // Dark lateral line of bucktail
    g.stroke(70, 60, 40, 200); g.strokeWeight(0.6);
    for (let i = 0; i < 20; i++) g.line(-24 + i * 2.5, 0, -22 + i * 2.5, 1);
    g.noStroke();
    // Dumbbell eyes
    g.fill(40, 40, 50); g.ellipse(6, 3, 6, 6); g.ellipse(6, -3, 6, 6);
    g.fill(220, 220, 230); g.ellipse(6, 3, 2.5, 2.5); g.ellipse(6, -3, 2.5, 2.5);
    g.pop();
    return;
  }
  if (patternId === 'muddlerMinnow') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    g.noStroke();
    // Tan body with mottled wing
    g.fill(140, 110, 70); g.ellipse(-6, 0, 30, 9);
    // Mottled brown wing case
    g.fill(95, 70, 40); g.ellipse(-4, -3, 24, 7);
    // Spun deer-hair head (large, rounded)
    g.fill(195, 165, 110); g.ellipse(10, 0, 18, 14);
    g.fill(130, 95, 55, 200);
    for (let a = 0; a < TWO_PI; a += PI / 8) g.ellipse(10 + Math.cos(a)*6, Math.sin(a)*5, 2.4, 2.4);
    g.pop();
    return;
  }
  if (patternId === 'zonker') {
    g.push(); g.translate(x, y);
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(30, -2, 28, 14, 14, 18, 4, 14);
    g.noStroke();
    // Silver mylar body
    g.fill(210, 220, 230); g.ellipse(-4, 0, 34, 9);
    g.fill(140, 155, 170, 180); g.ellipse(-4, 2, 34, 5);
    // Rabbit-fur strip (dark + wavy)
    g.fill(40, 35, 30); g.rect(-22, -7, 32, 4, 1);
    g.fill(70, 60, 50, 200);
    for (let i = -22; i < 10; i += 3) g.ellipse(i, -7, 4, 6);
    // Gold bead
    g.fill(220, 175, 70); g.ellipse(13, -1, 10, 10);
    g.fill(140, 100, 35, 180); g.arc(13, -1, 10, 10, PI/2, 3*PI/2);
    g.pop();
    return;
  }
  // Fallback — use the category default
  const cat = patternId.endsWith('Nymph') ? 'nymph' :
              patternId.toLowerCase().includes('bugger') ? 'woolyBugger' : 'fly';
  drawFlyArt(g, cat, x, y);
}

function drawFlyArt(g, type, x, y) {
  g.push();
  g.translate(x, y);

  if (type === 'fly') {
    // ---- DRY FLY: cream body, upright wing post, radial hackle, hook curve ----
    // hook curve underneath
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    // hackle (radial bristles around body) — dense
    g.stroke(140, 105, 60, 220); g.strokeWeight(0.9);
    for (let a = 0; a < TWO_PI; a += PI / 14) {
      g.line(-2, -2, -2 + Math.cos(a) * 16, -2 + Math.sin(a) * 16);
    }
    // body — tan/cream segmented
    g.noStroke();
    g.fill(215, 180, 120);
    g.ellipse(-2, -2, 30, 11);
    g.fill(170, 135, 80);
    for (let i = -14; i < 8; i += 5) {
      g.rect(i, -7, 1.6, 10);
    }
    // wing post — white deer hair, two clumps
    g.fill(245, 240, 225);
    g.triangle(-6, -7, -4, -22, -1, -7);
    g.fill(230, 225, 210);
    g.triangle( -1, -7,  3, -19,  6, -7);
    // head — small bead
    g.fill(60, 45, 25);
    g.ellipse(8, -2, 6, 5);
  }

  else if (type === 'nymph') {
    // ---- NYMPH: gold bead head, segmented olive body, sparse legs ----
    g.stroke(70, 60, 50); g.strokeWeight(1.6); g.noFill();
    g.bezier(28, -2, 26, 14, 14, 18, 4, 14);
    g.noStroke();
    // body — dark olive
    g.fill(85, 75, 45);
    g.ellipse(-4, 0, 32, 11);
    // dark ribbing
    g.fill(35, 30, 18, 220);
    for (let i = -18; i < 2; i += 3) {
      g.rect(i, -6, 1.4, 11);
    }
    // thorax (slightly bigger toward head)
    g.fill(70, 60, 35);
    g.ellipse(2, 0, 12, 11);
    // soft hackle / legs at thorax
    g.stroke(120, 95, 55, 220); g.strokeWeight(0.8);
    g.line(0,  3, -4,  10);
    g.line(0, -3, -4, -10);
    g.line(4,  3,  0,  10);
    g.line(4, -3,  0, -10);
    g.line(-4, 3, -10, 8);
    g.line(-4, -3, -10, -8);
    g.noStroke();
    // gold bead head
    g.fill(70, 50, 25);
    g.ellipse(11, -1, 11, 11);   // shadow
    g.fill(230, 175, 70);
    g.ellipse(10, -2, 10, 10);
    g.fill(255, 230, 160);
    g.ellipse(8, -4, 4, 4);
  }

  else if (type === 'woolyBugger') {
    // ---- WOOLY BUGGER: long marabou tail, fuzzy chenille body, bead head ----
    g.stroke(70, 60, 50); g.strokeWeight(1.5); g.noFill();
    g.bezier(20, -2, 18, 12, 6, 16, -4, 12);
    g.noStroke();
    // marabou tail — wispy strands trailing off the back
    g.stroke(35, 50, 35, 220); g.strokeWeight(1.4);
    for (let i = 0; i < 11; i++) {
      let baseY = (i - 5) * 1.3;
      let endY  = baseY + (Math.sin(i * 0.7) * 4);
      g.line(-12, baseY, -38, endY);
    }
    // softer outer wisps
    g.stroke(20, 35, 25, 140); g.strokeWeight(0.8);
    for (let i = 0; i < 6; i++) {
      let baseY = (i - 2.5) * 2;
      g.line(-12, baseY, -42 + Math.random() * 3, baseY * 2);
    }
    g.noStroke();
    // body — fuzzy dark-olive chenille
    g.fill(35, 50, 32);
    g.ellipse(-3, 0, 28, 14);
    g.fill(60, 75, 45);
    g.ellipse(-3, -2, 24, 9);
    // hackle palmer — spiral hackle wrap around the body
    g.stroke(80, 100, 55, 200); g.strokeWeight(0.7);
    for (let i = 0; i < 18; i++) {
      let t = i / 17;
      let bx = -16 + t * 26;
      let phase = i * 0.55;
      let r = 8;
      g.line(bx, Math.cos(phase) * r, bx + 1.5, Math.cos(phase + 0.4) * r);
      g.line(bx, Math.cos(phase) * r, bx + 2, Math.cos(phase) * (r + 3));
    }
    g.noStroke();
    // gold bead head with highlight
    g.fill(230, 175, 70);
    g.ellipse(11, -1, 11, 11);
    g.fill(255, 230, 160);
    g.ellipse(9, -3, 4, 4);
    // dark eye dot
    g.fill(40, 30, 18);
    g.ellipse(13, 0, 3, 3);
  }

  g.pop();
}

function buildSpeciesPortraits() {
  // External PNG portraits (place these files in /images/). The img tags load
  // them lazily; if a file is missing the toast falls back to no image.
  speciesPortraits = {
    // bass lake — original 4
    bluegill:         'images/bluegill-removebg-preview.png',
    pumpkinseed:      'images/pumpkinseed-removebg-preview.png',
    crappie:          'images/blackcrappie-removebg-preview.png',
    bass:             'images/largemouth-removebg-preview.png',
    // bass lake — new sunfish + perch + predators
    greenSunfish:     'images/green-sunfish.png',
    redbreastSunfish: 'images/redbreast-sunfish.png',
    spottedSunfish:   'images/spotted-sunfish.png',
    yellowPerch:      'images/yellow-perch.png',
    smallmouthBass:   'images/smallmouth-bass.png',
    chainPickerel:    'images/chain-pickerel.png',
    northernPike:     'images/northern-pike.png',
    // alpine lake
    rainbowTrout:     'images/rainbow-trout.png',
    brookTrout:       'images/brook-trout.png',
    brownTrout:       'images/brown-trout.png',
    cutthroatTrout:   'images/cutthroat-trout.png',
  };
}

function buildStaticImage() {
  // Everything that never changes — ground, beach, water depth, shadows —
  // is painted once into an offscreen canvas (see Art.bakeStatic in
  // visuals.js). At STATIC_SCALE 0.5 that is 2800x2800, about 31MB.
  staticImg = Art.bakeStatic();
}

function jitterAround(obj, r) {
  return { x: obj.x + random(-r, r), y: obj.y + random(-r, r) };
}

// A holding lie for this species on a river — a spot in a pool, riffle,
// pocket or under a bank, per the level's `lies` table.
function pickLie(species) {
  if (!lake.lies || !lake.lies.length) return null;
  const want = (lvl().lies && lvl().lies[species]) || null;
  const pool = want ? lake.lies.filter(l => want.includes(l.type)) : lake.lies;
  return random(pool.length ? pool : lake.lies);
}

function pickSpawnPoint(cfg, species) {
  // On a river every fish starts at a lie and comes back to it.
  if (lake.lies && species) {
    const lie = pickLie(species);
    if (lie) return { x: lie.x + random(-10, 10), y: lie.y + random(-10, 10), lie };
  }
  // Habitat-aware spawn for both panfish-class and bass-class species.
  let p;
  if (cfg.class === 'bass') {
    // Predators love structure — half the time, drop them right next to a
    // snag or log. The other half they pick a deep mid-water position.
    if (snags.length > 0 && random() < 0.4) {
      p = jitterAround(random(snags), 35);
    } else if (logs.length > 0 && random() < 0.3) {
      p = jitterAround(random(logs), 50);
    } else {
      p = lake.randomEdgePoint(random(0.65, 0.90));
    }
  } else if (cfg.habitat === 'weeds' && weeds.length > 0 && random() < 0.7) {
    p = jitterAround(random(weeds), 60);
  } else if (cfg.habitat === 'lilypads' && lilypads.length > 0 && random() < 0.7) {
    p = jitterAround(random(lilypads), 50);
  } else if (cfg.habitat === 'logs' && logs.length > 0 && random() < 0.5) {
    p = jitterAround(random(logs), 70);
  } else if (cfg.habitat === 'rocks' && rocks.length > 0 && random() < 0.6) {
    p = jitterAround(random(rocks), 60);
  } else {
    p = lake.randomEdgePoint(random(0.35, 0.85));
  }
  // safety: make sure spawn ends up in water
  if (!lake.contains(p.x, p.y, 20)) p = lake.randomInteriorPoint();
  return p;
}

function randomShorePoint(distOutside) {
  // pick a point somewhere outside the lake (in the dirt/forest area)
  for (let i = 0; i < 50; i++) {
    let idx = floor(random(lake.points.length));
    let p = lake.points[idx];
    let n = lake._outwardAt(idx);
    let x = p.x + n.x * distOutside;
    let y = p.y + n.y * distOutside;
    if (x > 30 && y > 30 && x < WORLD_W - 30 && y < WORLD_H - 30) return { x, y };
  }
  return { x: random(WORLD_W), y: random(WORLD_H) };
}

// Viewport bounds in world coords — cached per-frame for cheap culling.
let viewMinX = 0, viewMaxX = 0, viewMinY = 0, viewMaxY = 0;
function inView(x, y, m = 0) {
  return x > viewMinX - m && x < viewMaxX + m && y > viewMinY - m && y < viewMaxY + m;
}

function draw() {
  // kayak movement (WASD/arrows). Camera lerps to follow the player.
  player.update();
  let targetCamX = player.pos.x - width / (2 * zoom);
  let targetCamY = player.pos.y - height / (2 * zoom);
  cam.x = lerp(cam.x, targetCamX, 0.12);
  cam.y = lerp(cam.y, targetCamY, 0.12);
  cam.x = constrain(cam.x, 0, WORLD_W - width / zoom);
  cam.y = constrain(cam.y, 0, WORLD_H - height / zoom);

  background(20, 30, 18);

  // cache viewport bounds in world coords for culling
  viewMinX = cam.x;
  viewMinY = cam.y;
  viewMaxX = cam.x + width / zoom;
  viewMaxY = cam.y + height / zoom;

  // Single sub-region blit of the pre-baked static world (in SCREEN coords —
  // outside the world transform — so the browser does a tight region copy
  // without per-pixel transform work).
  let srcX = cam.x * STATIC_SCALE;
  let srcY = cam.y * STATIC_SCALE;
  let srcW = (width / zoom) * STATIC_SCALE;
  let srcH = (height / zoom) * STATIC_SCALE;
  drawingContext.drawImage(staticImg, srcX, srcY, srcW, srcH, 0, 0, width, height);

  push();
  scale(zoom);
  translate(-cam.x, -cam.y);

  // Draw order, bottom to top: water shimmer and submerged weeds, fish,
  // then everything that breaks the surface (foam, rocks, logs, snags,
  // cattails), birds, lily pads, kayaks, and finally the tree canopies
  // that lean out over the bank.
  Art.drawWaterFx();
  Art.drawRiverFx();
  for (let w of weeds) { if (inView(w.x, w.y, w.h)) Art.drawWeed(w); }

  for (let i = ripples.length - 1; i >= 0; i--) {
    ripples[i].update();
    ripples[i].draw();
    if (ripples[i].dead()) ripples.splice(i, 1);
  }

  for (let i = bubbles.length - 1; i >= 0; i--) {
    bubbles[i].update();
    bubbles[i].draw();
    if (bubbles[i].dead()) bubbles.splice(i, 1);
  }

  // Build spatial hash for panfish so flock() is O(n) not O(n²).
  // Cell size > max neighbor radius so we only need to check 9 cells per fish.
  const HASH_CELL = 120;
  let panfishHash = new Map();
  for (let p of panfish) {
    let kx = Math.floor(p.pos.x / HASH_CELL);
    let ky = Math.floor(p.pos.y / HASH_CELL);
    let k = kx + ',' + ky;
    let bucket = panfishHash.get(k);
    if (!bucket) { bucket = []; panfishHash.set(k, bucket); }
    bucket.push(p);
  }

  for (let p of panfish) {
    if (!p.hooked) {
      p.flock(panfishHash, HASH_CELL, bass);
      p.update();
    }
    if (inView(p.pos.x, p.pos.y, 30)) p.draw();
  }

  for (let i = panfish.length - 1; i >= 0; i--) {
    if (panfish[i].dead) panfish.splice(i, 1);
  }

  for (let b of bass) {
    if (!b.hooked) b.update(panfish);
    if (inView(b.pos.x, b.pos.y, 60)) b.draw();
  }

  Art.drawShoreFoam();
  for (let r of rocks) { if (inView(r.x, r.y, r.r * 2)) Art.drawRock(r); }
  for (let l of logs)  { if (inView(l.x, l.y, l.len)) Art.drawLog(l); }
  for (let sn of snags) { if (inView(sn.x, sn.y, 40)) Art.drawSnag(sn); }
  for (let c of cattails) { if (inView(c.x, c.y, c.h + 12)) Art.drawCattail(c); }

  // Ducks — drift on the surface above the fish but under lily pads
  for (let d of ducks) {
    d.update();
    if (inView(d.pos.x, d.pos.y, 40)) d.draw();
  }

  // Eagle shadow on water — drawn under lily pads so pads cast above it
  if (eagle) eagle.drawShadow();
  // Hatch zone — soft ring at the boundary + drifting bug specks inside.
  // Drawn on the water surface, under lily pads and the kayak.
  drawHatchZone();

  // lily pads on top so fish appear to swim under them
  for (let lp of lilypads) { if (inView(lp.x, lp.y, lp.r * 1.5)) Art.drawLily(lp); }

  // kayak floats on top of lily pads (it's at the surface)
  player.draw();

  // Everyone else in the derby — same layer as the local kayak.
  drawDerbyGhosts();

  // Broadcast our own position + active cast + appearance to peers
  if (window.MP && MP.broadcastPosition) {
    MP.broadcastPosition({
      x: player.pos.x, y: player.pos.y,
      heading: player.heading, paddlePhase: player.paddlePhase,
      cast,    // null when not casting; FlyCast instance during a cast
      appearance: playerAppearance,
    });
  }

  // fly line + fly — drawn after kayak so the line connects cleanly to the rod
  if (cast) {
    cast.update();
    cast.draw();
    if (cast.state === 'done') cast = null;
  }

  // Tree canopies lean out over the bank, above everything on the water,
  // and cloud shadows slide across the whole scene.
  Art.drawCanopies();
  Art.drawCloudShadows();

  // Labels and meters go above the canopies so a tree never hides them.
  drawGhostLabels();
  drawChatBubbles();
  if (cast) cast.drawHud();

  // Aim reticle — shown when no cast is active, OR during the back-and-
  // forth false-cast so mobile players dragging the cast button can see
  // where the fly will land. (The cast button drag-aim writes the target
  // into window.mouseX/Y; this reads the same vars.) Sized in screen
  // pixels so it stays readable at any zoom.
  if (!cast || cast.state === 'aerial') {
    const wx = mouseX / zoom + cam.x, wy = mouseY / zoom + cam.y;
    const onWater = lake.contains(wx, wy, 4), aiming = !!cast;
    const col = onWater ? '255,240,180' : '232,92,70';
    const k = 1 / zoom, r0 = (aiming ? 9 : 6.5) * k;
    const ctx = drawingContext;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.lineCap = 'round';
    // Dark underlay first, then the bright mark, so it reads on any water.
    for (const [style, lw] of [['rgba(0,12,14,0.45)', 3.2 * k], [`rgba(${col},0.95)`, 1.3 * k]]) {
      ctx.strokeStyle = style; ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 0, r0, 0, TWO_PI);
      for (let i = 0; i < 4; i++) {
        const a = i * HALF_PI;
        ctx.moveTo(Math.cos(a) * (r0 + 2.5 * k), Math.sin(a) * (r0 + 2.5 * k));
        ctx.lineTo(Math.cos(a) * (r0 + 6.5 * k), Math.sin(a) * (r0 + 6.5 * k));
      }
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(${col},0.95)`;
    ctx.beginPath(); ctx.arc(0, 0, 1.3 * k, 0, TWO_PI); ctx.fill();
    if (aiming) {
      // A slowly turning outer ring while the cast is charging.
      ctx.rotate(frameCount * 0.03);
      ctx.setLineDash([7 * k, 6 * k]);
      ctx.strokeStyle = `rgba(${col},0.5)`; ctx.lineWidth = 1.1 * k;
      ctx.beginPath(); ctx.arc(0, 0, 17 * k, 0, TWO_PI); ctx.stroke();
    }
    ctx.restore();
  }

  // Eagle body — drawn last so it flies above everything in the world.
  // Spawn one occasionally when none is active.
  if (eagle) {
    eagle.update();
    eagle.draw();
    if (eagle.state === 'done') {
      eagle = null;
      eagleSpawnCooldown = 1800 + floor(random(1800));   // 30-60 s of quiet
    }
  } else {
    eagleSpawnCooldown--;
    if (eagleSpawnCooldown <= 0 && !menuOpen) {
      eagle = new Eagle();
    }
  }

  pop();

  // Vignette + a faint wash of sunlight over the finished frame.
  Art.drawScreenFx();

  // ---- Derby HUD (timer + leaderboard) — only renders while a derby is live ----
  if (frameCount % 12 === 0) tickDerbyHud();
  tickHatch();

  // ---- HUD updates (HTML overlay) ----
  if (frameCount % 6 === 0) renderHatchHud();
  if (frameCount % 6 === 0) {
    let flyEl = document.getElementById('hud-fly');
    let moneyEl = document.getElementById('hud-money');
    let catchEl = document.getElementById('hud-catch');
    if (flyEl) {
      const p = activePattern(selectedFly);
      const icon = (p && flyIcons[p.id]) ? `<img src="${flyIcons[p.id]}" alt="">` : '';
      const label = p ? p.label : FLY_CONFIG[selectedFly].label;
      flyEl.innerHTML = `${icon}<span>${escapeHtmlGlobal(label)}</span><span class="fly-hint">F</span>`;
    }
    if (moneyEl) moneyEl.textContent = `$${playerState.money}`;
    if (catchEl) {
      // Compact: only species the player has actually caught (the lake now
      // has 11 species; showing all of them with zeros makes the HUD too
      // chatty). Falls back to a friendly nudge when nothing's caught yet.
      let caught = lvl().species
        .filter(sp => (catchCount[sp] || 0) > 0)
        .map(sp => `${sp.replace(/([A-Z])/g, ' $1').toLowerCase().trim()} ${catchCount[sp]}`);
      catchEl.textContent = caught.length
        ? `Caught — ${caught.join('  ·  ')}`
        : `Nothing landed yet — try a fly`;
    }
  }
  updateWind();
  updateSonar();

  // Fight UI bars
  let fightUI = document.getElementById('fight-ui');
  if (fightUI) {
    let fighting = cast && cast.state === 'hooked';
    fightUI.classList.toggle('hidden', !fighting);
    if (fighting) {
      let tFill = document.getElementById('tension-fill');
      let sFill = document.getElementById('stamina-fill');
      // The tension gradient is fixed to the track and revealed by a clip.
      if (tFill) tFill.style.clipPath = `inset(0 ${100 - constrain(cast.tension * 100, 0, 100)}% 0 0)`;
      fightUI.classList.toggle('danger', cast.tension > 0.85);
      if (sFill) sFill.style.width = `${constrain(cast.fishStamina * 100, 0, 100)}%`;
    }
  }

  // Miss toast (line snap, hook slip)
  if (lastMissToast) {
    let age = frameCount - lastMissToast.time;
    let toast = document.getElementById('miss-toast');
    if (toast) {
      if (age < 150) {
        let msg = 'Got away!';
        if (lastMissToast.reason === 'snap') msg = 'Line snapped!';
        else if (lastMissToast.reason === 'slip') msg = 'Hook slipped!';
        toast.textContent = msg;
        toast.style.opacity = age < 110 ? '1' : `${(150 - age) / 40}`;
      } else {
        toast.style.opacity = '0';
        lastMissToast = null;
      }
    }
  }

  if (lastCatchToast) {
    let age = frameCount - lastCatchToast.time;
    let toast = document.getElementById('catch-toast');
    if (toast) {
      // Show for ~3.5 seconds (210 frames at 60fps), with a 60-frame fade-out
      const HOLD_FRAMES = 150;
      const FADE_FRAMES = 60;
      const TOTAL = HOLD_FRAMES + FADE_FRAMES;
      if (age < TOTAL) {
        let key = lastCatchToast.species + ':' + lastCatchToast.time;
        if (toast.dataset.species !== key) {
          toast.dataset.species = key;
          let portrait = speciesPortraits[lastCatchToast.species];
          let imgTag = portrait ? `<img src="${portrait}" alt="${lastCatchToast.species}">` : '';
          let rewardTag = lastCatchToast.points
            ? `<div class="reward">+${lastCatchToast.points} pts</div>`
            : (lastCatchToast.money ? `<div class="reward">+$${lastCatchToast.money}</div>` : '');
          toast.innerHTML =
            `<div class="card">${imgTag}` +
            `<div class="label">Catch!</div>` +
            `<div class="species">${lastCatchToast.species}</div>` +
            rewardTag +
            `</div>`;
        }
        toast.style.opacity = age < HOLD_FRAMES ? '1' : `${1 - (age - HOLD_FRAMES) / FADE_FRAMES}`;
      } else {
        toast.style.opacity = '0';
        toast.dataset.species = '';
        lastCatchToast = null;
      }
    }
  }

  // Respawn — driven by the current level's spawn table.
  // Each kind of fish (panfish-class and bass-class) has its own slow
  // respawn cadence. We pick the most under-represented species each tick.
  let levelSpawn = lvl().spawn;
  let panfishTarget = 0, bassTarget = 0;
  for (let sp in levelSpawn) {
    let cls = SPECIES[sp]?.class;
    if (cls === 'bass') bassTarget += levelSpawn[sp];
    else                panfishTarget += levelSpawn[sp];
  }

  if (bass.length < bassTarget && frameCount % 360 === 0) {
    let lowest = _underrepresentedSpecies(bass, levelSpawn, 'bass');
    let p = lake.randomEdgePoint(random(0.78, 0.93));
    bass.push(new Bass(p.x, p.y, lowest));
  }

  if (panfish.length < panfishTarget && frameCount % 90 === 0) {
    let lowest = _underrepresentedSpecies(panfish, levelSpawn, 'panfish');
    if (lowest) {
      let cfg = SPECIES[lowest];
      let p = pickSpawnPoint(cfg, lowest);
      panfish.push(new Panfish(p.x, p.y, lowest, p.lie));
    }
  }
}

function _underrepresentedSpecies(arr, levelSpawn, classFilter) {
  let counts = {};
  for (let s in levelSpawn) {
    if ((SPECIES[s]?.class || 'panfish') !== classFilter) continue;
    counts[s] = 0;
  }
  for (let f of arr) {
    if (counts[f.species] != null) counts[f.species]++;
  }
  let best = null, bestRatio = Infinity;
  for (let s in counts) {
    let target = levelSpawn[s] || 1;
    let r = counts[s] / target;
    if (r < bestRatio) { bestRatio = r; best = s; }
  }
  return best;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

function keyPressed() {
  // ESC / M reopens the menu (or closes it if already open).
  if (keyCode === ESCAPE || key === 'm' || key === 'M') {
    toggleMenu();
    return;
  }
  if (menuOpen) return;
  if (keyCode === LEFT_ARROW || key === 'a' || key === 'A') keys.left = true;
  if (keyCode === RIGHT_ARROW || key === 'd' || key === 'D') keys.right = true;
  if (keyCode === UP_ARROW || key === 'w' || key === 'W') keys.up = true;
  if (keyCode === DOWN_ARROW || key === 's' || key === 'S') keys.down = true;
  if (key === '1') trySelectFly('fly');
  if (key === '2') trySelectFly('nymph');
  if (key === '3') trySelectFly('woolyBugger');
  if (key === 'f' || key === 'F') {
    let box = document.getElementById('flybox');
    if (box && box.classList.contains('hidden')) openFlyBox();
    else closeFlyBox();
  }
  if (key === 'n' || key === 'N') sampleWaterAtKayak();
  if (key === 'v' || key === 'V') toggleSonarVisible(playerState.sonarHidden ? true : false);
}

// Toggle the sonar's visibility. If `show` is true, reveal it (only works
// if it's actually unlocked); if false, hide it. State persists via
// saveProgress so the choice survives a reload.
function toggleSonarVisible(show) {
  if (!playerState.unlocks.sonar) return;
  playerState.sonarHidden = !show;
  saveProgress();
  refreshUnlocks();
}

function toggleMenu() {
  let menuEl = document.getElementById('menu');
  if (!menuEl) return;
  menuOpen = !menuOpen;
  menuEl.classList.toggle('hidden', !menuOpen);
  populateLevelGroup();
  populateMenuFlyGrid();
  // Release any held movement keys so the kayak doesn't drift while in menu
  if (menuOpen) {
    keys.left = keys.right = keys.up = keys.down = false;
  }
}

function trySelectFly(name) {
  if (!FLY_PATTERNS[name]) return;
  // Fly economy: if the active pattern in this category has 0 stock,
  // shift selection to the first pattern that DOES have stock. If none,
  // bounce back to Adams (the default).
  selectedFly = name;
  const cur = selectedPatterns[name];
  if (!hasFlyStock(cur)) {
    const replacement = (FLY_PATTERNS[name] || []).find(p => hasFlyStock(p.id));
    if (replacement) {
      setPattern(name, replacement.id);
    } else {
      selectedFly = 'fly';
      setPattern('fly', 'adams');
      showSnapToast(`Out of ${findPattern(cur)?.label || 'flies'} — switched to Adams`);
    }
  }
}

// Lightweight bottom-of-screen toast for fly-economy events (snap,
// fallback to Adams, etc.). Pure CSS fade so it cannot get stuck.
function showSnapToast(text) {
  let el = document.getElementById('snap-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'snap-toast';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.remove('show');
  // Force reflow so re-adding the class restarts the animation
  void el.offsetWidth;
  el.classList.add('show');
}
function keyReleased() {
  if (keyCode === LEFT_ARROW || key === 'a' || key === 'A') keys.left = false;
  if (keyCode === RIGHT_ARROW || key === 'd' || key === 'D') keys.right = false;
  if (keyCode === UP_ARROW || key === 'w' || key === 'W') keys.up = false;
  if (keyCode === DOWN_ARROW || key === 's' || key === 'S') keys.down = false;
}

// Drag-pan removed: the camera follows the kayak now, and the mouse is for casting.

function mouseWheel(event) {
  if (menuOpen) return;
  // If any HTML modal is open, let the wheel scroll INSIDE that modal
  // instead of zooming the world. Return true (don't preventDefault) so
  // the page handles the scroll natively.
  if (isAnyModalOpen()) return true;
  // zoom toward the mouse cursor so it stays anchored
  let mwx = mouseX / zoom + cam.x;
  let mwy = mouseY / zoom + cam.y;
  let oldZoom = zoom;
  zoom = constrain(zoom * (1 - event.delta * 0.0015), ZOOM_MIN, ZOOM_MAX);
  if (zoom !== oldZoom) {
    cam.x = mwx - mouseX / zoom;
    cam.y = mwy - mouseY / zoom;
    cam.x = constrain(cam.x, 0, WORLD_W - width / zoom);
    cam.y = constrain(cam.y, 0, WORLD_H - height / zoom);
  }
  return false;
}

// Any full-screen overlay that should swallow the scroll wheel.
function isAnyModalOpen() {
  const ids = ['flybox', 'profile', 'guide', 'shop', 'derby', 'derby-results', 'chat-menu'];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) return true;
  }
  return false;
}

// ---------- LAKE ----------
// Multi-basin lake — 3 basins arranged in a triangle, connected by channels.
// Marching squares contour over (basin bias + channel bias + noise) gives
// a network of lakes with narrow connecting passages.
class Lake {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.noiseSeed = random(1000);
    this.threshold = 0.5;
    this.gridSize = 28;
    this.cols = ceil(w / this.gridSize);
    this.rows = ceil(h / this.gridSize);

    // Pick basin centers — 3 basins roughly arranged in a triangle, with jitter.
    this.basins = this._pickBasins();
    this.channels = this._connectBasins();

    // pick the largest blob over several seeds
    let best = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      this._buildField(this.noiseSeed + attempt * 13.7);
      let loops = this._marchingSquares();
      let big = loops.sort((a, b) => b.length - a.length)[0];
      if (big && (!best || big.length > best.loop.length)) {
        best = { loop: big, seed: this.noiseSeed + attempt * 13.7 };
      }
    }
    this._buildField(best.seed);
    this.buildDepthGrid();
    this.points = best.loop;

    // resample boundary so vertex spacing is roughly uniform — coarser than
    // the marching squares step to keep polygon vertex count reasonable
    this.points = this._resample(this.points, 22);

    // centroid for radial layering, edge sampling, etc.
    let sx = 0, sy = 0;
    for (let p of this.points) { sx += p.x; sy += p.y; }
    this.cx = sx / this.points.length;
    this.cy = sy / this.points.length;
    this.baseR = 0;
    for (let p of this.points) {
      this.baseR = max(this.baseR, dist(this.cx, this.cy, p.x, p.y));
    }

    // Pre-bake static shore particles so they don't flicker every frame.
    // Speck colors center on lvl().palette.forestSpeck so alpine ends up
    // with grey rock specks on white snow, not olive specks on snow.
    let areaScale = (this.w * this.h) / (1200 * 800);
    const fs = (typeof lvl === 'function' && lvl().palette?.forestSpeck) || [80, 95, 45];
    this.dirtSpecks = [];
    for (let i = 0; i < 1500 * areaScale; i++) {
      let x = random(this.w);
      let y = random(this.h);
      if (!this.contains(x, y, -10)) {
        this.dirtSpecks.push({
          x, y,
          r: random(2, 6),
          c: [fs[0] + random(-18, 18), fs[1] + random(-18, 18), fs[2] + random(-15, 15)],
        });
      }
    }
    this.sandSpecks = [];
    for (let i = 0; i < 2400; i++) {
      let idx = floor(random(this.points.length));
      let p = this.points[idx];
      let n = this._outwardAt(idx);
      let d = random(2, 28);
      this.sandSpecks.push({
        x: p.x + n.x * d,
        y: p.y + n.y * d,
        r: random(2, 5),
      });
    }
    this.shimmerPoints = [];
    for (let i = 0; i < 220; i++) {
      let p = this.randomInteriorPoint();
      this.shimmerPoints.push(p);
    }

    // Global wind direction for the lake — wavelets drift in this direction.
    this.windAngle = random(TWO_PI);

    // Wavelet streaks — sun glints on wavelet crests, oriented into the wind.
    // Density is tuned so a viewport shows just a handful of subtle highlights.
    this.wavelets = [];
    let waveCount = 6500;
    for (let i = 0; i < waveCount; i++) {
      let p = this.randomInteriorPoint();
      this.wavelets.push({
        x: p.x, y: p.y,
        a: this.windAngle + random(-0.25, 0.25),
        len: random(10, 22),
        seed: random(1000),
      });
    }

    // Caustic spots — slowly pulsing brighter circles, light flickering through ripples.
    this.caustics = [];
    let causticCount = 2200;
    for (let i = 0; i < causticCount; i++) {
      let p = this.randomInteriorPoint();
      this.caustics.push({
        x: p.x, y: p.y,
        seed: random(1000),
        size: random(14, 30),
      });
    }

    // Pre-baked surface color variation. We generate patches and rasterize them
    // into a single downscaled texture; rendering blits this once instead of
    // drawing thousands of overlapping ellipses each frame, and the upscale
    // interpolation naturally blends adjacent patches into smooth gradients.
    this.surfacePatches = [];
    let patchSeed = random(1000);
    let patchCount = floor(180 * areaScale);
    for (let i = 0; i < patchCount; i++) {
      let p = this.randomInteriorPoint();
      let n = noise(p.x * 0.0008 + patchSeed, p.y * 0.0008 + patchSeed);
      let m = noise(p.x * 0.003 + patchSeed * 2, p.y * 0.003 + patchSeed * 2);
      // mix between dark olive scum, brighter teal patch, and brownish tannin
      let pal = lvl().palette;
      let kind = n;
      let r, g, b, a;
      if (kind < 0.4) {
        r = pal.patchAlgae[0]; g = pal.patchAlgae[1]; b = pal.patchAlgae[2];
        a = 120 * m + 30;
      } else if (kind < 0.7) {
        r = pal.patchTeal[0]; g = pal.patchTeal[1]; b = pal.patchTeal[2];
        a = 90 * m + 30;
      } else {
        r = pal.patchTannin[0]; g = pal.patchTannin[1]; b = pal.patchTannin[2];
        a = 100 * m + 25;
      }
      this.surfacePatches.push({
        x: p.x, y: p.y,
        r: random(150, 380),
        aspect: random(0.6, 1.4),
        c: [r, g, b], a,
      });
    }

  }

  _pickBasins() {
    // Basins overlap heavily so the lake reads as one connected body of water
    // (with three deeper zones) rather than three separate ponds with land
    // in the middle.
    let cx = this.w / 2, cy = this.h / 2;
    let R = min(this.w, this.h) * 0.20;
    let spacing = min(this.w, this.h) * 0.16;
    return [
      { x: cx - spacing * 0.85 + random(-80, 80), y: cy - spacing * 0.6 + random(-80, 80), r: R * random(0.95, 1.25) },
      { x: cx + spacing * 0.95 + random(-80, 80), y: cy - spacing * 0.4 + random(-80, 80), r: R * random(0.85, 1.10) },
      { x: cx + random(-80, 80),                  y: cy + spacing * 0.85 + random(-80, 80), r: R * random(1.00, 1.30) },
    ];
  }

  _connectBasins() {
    // narrow channels between adjacent basins. Skip the longest pair so the
    // shape feels less like a filled triangle and more like a chain.
    let pairs = [];
    for (let i = 0; i < this.basins.length; i++) {
      for (let j = i + 1; j < this.basins.length; j++) {
        let a = this.basins[i], b = this.basins[j];
        pairs.push({ a, b, d: dist(a.x, a.y, b.x, b.y) });
      }
    }
    pairs.sort((x, y) => x.d - y.d);
    // Generate meandering river paths between basins via midpoint displacement,
    // so channels curve naturally instead of being straight lines.
    return pairs.map((p, i) => {
      let isBack = i === pairs.length - 1;
      let path = this._meanderingPath(p.a, p.b, isBack ? 0.18 : 0.22, 4);
      let segments = [];
      for (let k = 0; k < path.length - 1; k++) {
        segments.push({ a: path[k], b: path[k + 1] });
      }
      return {
        a: p.a, b: p.b, path, segments,
        w: isBack ? random(70, 95) : random(110, 150),
        boost: isBack ? random(0.80, 0.88) : random(0.90, 0.97),
      };
    });
  }

  _meanderingPath(a, b, amplitude, iterations) {
    // recursive midpoint displacement perpendicular to the segment
    let pts = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
    for (let iter = 0; iter < iterations; iter++) {
      let next = [pts[0]];
      let scale = pow(0.55, iter); // each iteration uses smaller offsets
      for (let i = 0; i < pts.length - 1; i++) {
        let p1 = pts[i], p2 = pts[i + 1];
        let mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
        let segLen = dist(p1.x, p1.y, p2.x, p2.y);
        // perpendicular unit vector
        let nx = -(p2.y - p1.y) / segLen;
        let ny =  (p2.x - p1.x) / segLen;
        let off = random(-segLen * amplitude * scale, segLen * amplitude * scale);
        next.push({ x: mx + nx * off, y: my + ny * off });
        next.push(p2);
      }
      pts = next;
    }
    return pts;
  }

  _closestOnSegment(x, y, a, b) {
    let dx = b.x - a.x, dy = b.y - a.y;
    let len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return { x: a.x, y: a.y };
    let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
    t = constrain(t, 0, 1);
    return { x: a.x + t * dx, y: a.y + t * dy };
  }

  _buildField(seed) {
    this.field = [];
    for (let i = 0; i <= this.cols; i++) {
      this.field[i] = [];
      let x = i * this.gridSize;
      for (let j = 0; j <= this.rows; j++) {
        let y = j * this.gridSize;
        // basins contribute additively so overlapping basins stay water in
        // between (instead of leaving a central land mass at the centroid)
        let bias = 0;
        for (let b of this.basins) {
          let d = dist(x, y, b.x, b.y);
          let v = 1 - constrain(d / b.r, 0, 1);
          bias += v;                       // linear, additive
        }
        bias = Math.min(bias, 1.0);         // cap at 1 so peaks don't blow out
        // channels still use max (they're thin connecting features)
        for (let c of this.channels) {
          let minD = Infinity;
          for (let s of c.segments) {
            let p = this._closestOnSegment(x, y, s.a, s.b);
            let d = dist(x, y, p.x, p.y);
            if (d < minD) minD = d;
          }
          let v = 1 - constrain(minD / c.w, 0, 1);
          bias = max(bias, pow(v, 1.4) * c.boost);
        }
        // multi-octave noise for ragged shorelines
        let n =
          noise(x * 0.0014 + seed,        y * 0.0014 + seed) * 0.6 +
          noise(x * 0.0035 + seed * 1.7,  y * 0.0035 + seed * 1.7) * 0.3 +
          noise(x * 0.0080 + seed * 2.3,  y * 0.0080 + seed * 2.3) * 0.1;
        // edge wall — force "outside" along world borders
        let edgeDist = min(x, y, this.w - x, this.h - y);
        let edge = constrain(edgeDist / 100, 0, 1);
        let val = (n * 0.45 + bias * 0.75) * edge;
        this.field[i][j] = val;
      }
    }
  }

  // Pre-compute a coarse grid of depth values once at construction. depthAt()
  // becomes a cheap bilinear lookup per fish, instead of iterating basins +
  // every channel segment every call (was ~50 ops per call × 230 fish/frame).
  buildDepthGrid() {
    this.depthGrid = [];
    for (let i = 0; i <= this.cols; i++) {
      this.depthGrid[i] = [];
      for (let j = 0; j <= this.rows; j++) {
        let x = i * this.gridSize, y = j * this.gridSize;
        this.depthGrid[i][j] = this._depthAtRaw(x, y);
      }
    }
  }

  _depthAtRaw(x, y) {
    if (!this.contains(x, y)) return 0;
    let d = 0;
    for (let b of this.basins) {
      let dd = dist(x, y, b.x, b.y);
      let v = 1 - constrain(dd / (b.r * 1.05), 0, 1);
      d = max(d, v);
    }
    for (let c of this.channels) {
      let minD = Infinity;
      for (let s of c.segments) {
        let p = this._closestOnSegment(x, y, s.a, s.b);
        let dd = dist(x, y, p.x, p.y);
        if (dd < minD) minD = dd;
      }
      let v = 1 - constrain(minD / c.w, 0, 1);
      d = max(d, v * 0.55);
    }
    return d;
  }

  depthAt(x, y) {
    let i = x / this.gridSize;
    let j = y / this.gridSize;
    let i0 = Math.floor(i), j0 = Math.floor(j);
    if (i0 < 0 || j0 < 0 || i0 >= this.cols || j0 >= this.rows) return 0;
    let fx = i - i0, fy = j - j0;
    let v00 = this.depthGrid[i0][j0];
    let v10 = this.depthGrid[i0 + 1][j0];
    let v01 = this.depthGrid[i0][j0 + 1];
    let v11 = this.depthGrid[i0 + 1][j0 + 1];
    return v00 * (1 - fx) * (1 - fy)
         + v10 * fx       * (1 - fy)
         + v01 * (1 - fx) * fy
         + v11 * fx       * fy;
  }

  fieldAt(x, y) {
    let i = x / this.gridSize;
    let j = y / this.gridSize;
    let i0 = floor(i), j0 = floor(j);
    if (i0 < 0 || j0 < 0 || i0 >= this.cols || j0 >= this.rows) return 0;
    let i1 = i0 + 1, j1 = j0 + 1;
    let fx = i - i0, fy = j - j0;
    let v00 = this.field[i0][j0];
    let v10 = this.field[i1][j0];
    let v01 = this.field[i0][j1];
    let v11 = this.field[i1][j1];
    return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
  }

  _marchingSquares() {
    let segs = [];
    let t = this.threshold;
    let g = this.gridSize;
    let lerpEdge = (vA, vB, ax, ay, bx, by) => {
      let f = (t - vA) / (vB - vA);
      return { x: ax + f * (bx - ax), y: ay + f * (by - ay) };
    };
    for (let i = 0; i < this.cols; i++) {
      for (let j = 0; j < this.rows; j++) {
        let v00 = this.field[i][j];
        let v10 = this.field[i + 1][j];
        let v11 = this.field[i + 1][j + 1];
        let v01 = this.field[i][j + 1];
        let idx = 0;
        if (v00 > t) idx |= 1;
        if (v10 > t) idx |= 2;
        if (v11 > t) idx |= 4;
        if (v01 > t) idx |= 8;
        if (idx === 0 || idx === 15) continue;
        let x0 = i * g, x1 = (i + 1) * g;
        let y0 = j * g, y1 = (j + 1) * g;
        let top    = () => lerpEdge(v00, v10, x0, y0, x1, y0);
        let right  = () => lerpEdge(v10, v11, x1, y0, x1, y1);
        let bottom = () => lerpEdge(v11, v01, x1, y1, x0, y1);
        let left   = () => lerpEdge(v01, v00, x0, y1, x0, y0);
        // segments oriented so inside (filled side) is to the LEFT of the segment direction
        switch (idx) {
          case 1:  segs.push([left(),   top()]);    break;
          case 2:  segs.push([top(),    right()]);  break;
          case 3:  segs.push([left(),   right()]);  break;
          case 4:  segs.push([right(),  bottom()]); break;
          case 5:  segs.push([left(),   top()]);    segs.push([right(), bottom()]); break;
          case 6:  segs.push([top(),    bottom()]); break;
          case 7:  segs.push([left(),   bottom()]); break;
          case 8:  segs.push([bottom(), left()]);   break;
          case 9:  segs.push([bottom(), top()]);    break;
          case 10: segs.push([top(),    left()]);   segs.push([bottom(), right()]); break;
          case 11: segs.push([bottom(), right()]);  break;
          case 12: segs.push([right(),  left()]);   break;
          case 13: segs.push([right(),  top()]);    break;
          case 14: segs.push([top(),    left()]);   break;
        }
      }
    }
    return this._stitch(segs);
  }

  _stitch(segs) {
    let key = (p) => `${round(p.x * 4)},${round(p.y * 4)}`;
    let byStart = new Map();
    for (let i = 0; i < segs.length; i++) {
      let k = key(segs[i][0]);
      if (!byStart.has(k)) byStart.set(k, []);
      byStart.get(k).push(i);
    }
    let used = new Array(segs.length).fill(false);
    let loops = [];
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      let loop = [];
      let cur = i;
      let startKey = key(segs[i][0]);
      let safety = 0;
      while (cur !== -1 && !used[cur] && safety++ < segs.length + 5) {
        used[cur] = true;
        let s = segs[cur];
        loop.push({ x: s[0].x, y: s[0].y });
        let endKey = key(s[1]);
        if (endKey === startKey && loop.length > 3) break;
        let nexts = byStart.get(endKey);
        cur = -1;
        if (nexts) {
          for (let n of nexts) {
            if (!used[n]) { cur = n; break; }
          }
        }
      }
      if (loop.length > 8) loops.push(loop);
    }
    return loops;
  }

  _resample(loop, spacing) {
    if (loop.length < 3) return loop;
    let out = [];
    let acc = 0;
    out.push(loop[0]);
    for (let i = 0; i < loop.length; i++) {
      let a = loop[i];
      let b = loop[(i + 1) % loop.length];
      let d = dist(a.x, a.y, b.x, b.y);
      acc += d;
      while (acc >= spacing) {
        acc -= spacing;
        let t = 1 - acc / d;
        out.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
      }
    }
    return out;
  }

  _outwardAt(idx) {
    let p = this.points[idx];
    let inward = this.inwardNormal(p.x, p.y);
    return { x: -inward.x, y: -inward.y };
  }

  // Approximate signed distance to shore (positive inside) in pixels.
  insideAmount(x, y) {
    let f = this.fieldAt(x, y) - this.threshold;
    let eps = 4;
    let gx = (this.fieldAt(x + eps, y) - this.fieldAt(x - eps, y)) / (2 * eps);
    let gy = (this.fieldAt(x, y + eps) - this.fieldAt(x, y - eps)) / (2 * eps);
    let g = sqrt(gx * gx + gy * gy);
    if (g < 1e-6) return f * 1000;
    return f / g;
  }

  contains(x, y, margin = 0) {
    return this.insideAmount(x, y) > margin;
  }

  inwardNormal(x, y) {
    let eps = 4;
    let dx = this.fieldAt(x + eps, y) - this.fieldAt(x - eps, y);
    let dy = this.fieldAt(x, y + eps) - this.fieldAt(x, y - eps);
    let v = createVector(dx, dy);
    if (v.mag() < 1e-6) v = createVector(this.cx - x, this.cy - y);
    v.normalize();
    return v;
  }

  randomInteriorPoint() {
    for (let i = 0; i < 300; i++) {
      let x = random(this.w);
      let y = random(this.h);
      if (this.contains(x, y, 40)) return { x, y };
    }
    return { x: this.cx, y: this.cy };
  }

  // Pick a point near the shoreline. t=1 → right at the boundary,
  // smaller t → walk inward by (1-t)*300 px along the local inward normal.
  // Always validated against the lake field so we never return a point on land
  // (the old centroid-lerp method was broken for multi-basin lakes whose
  //  centroid lay on land between basins).
  randomEdgePoint(t = 0.92) {
    let walkDist = (1 - t) * 300;
    for (let attempts = 0; attempts < 30; attempts++) {
      let idx = floor(random(this.points.length));
      let p = this.points[idx];
      let inward = this.inwardNormal(p.x, p.y);
      let x = p.x + inward.x * walkDist;
      let y = p.y + inward.y * walkDist;
      if (walkDist < 0 || this.contains(x, y, 0)) return { x, y };
    }
    return this.randomInteriorPoint();
  }
}

// ---------- RIVER ----------
// A river world: a winding course between a headwater pond and a tail
// pond, broken into the reaches a fly angler reads —
//   riffle  wide, shallow and fast over cobble
//   run     steady, knee-to-waist deep
//   pool    slow and deep: the "holes", too deep to wade through
// It is a Lake underneath (same shoreline, same contains() and depthAt()),
// so everything that works on a lake works here. It adds:
//   course     the centerline, each point carrying type, depth, speed,
//              width and flow direction
//   flowAt()   the current at a point
//   lies       places a trout would hold
//   chop       broken-water points in the riffles, for drawing
//   startPoint a gravel bar to begin on
class River extends Lake {
  _pickBasins() {
    this._layCourse();
    const a = this.course[0], b = this.course[this.course.length - 1];
    return [
      { x: a.x, y: a.y, r: random(330, 400) },     // headwater pond
      { x: b.x, y: b.y, r: random(380, 460) },     // tail pond
    ];
  }

  // The Lake constructor expects channels joining its basins; ours is the
  // one river. (The field and depth are rebuilt below from the course, so
  // only code that walks channels[].path sees this.)
  _connectBasins() {
    const path = this.course, segments = [];
    for (let k = 0; k < path.length - 1; k++) segments.push({ a: path[k], b: path[k + 1] });
    return [{ a: path[0], b: path[path.length - 1], path, segments, w: 230, boost: 0.95 }];
  }

  _layCourse() {
    // Corner to corner, swinging side to side in big meanders.
    const m = 640;
    const S = { x: random(m, m + 480), y: random(m, m + 280) };
    const E = { x: this.w - random(m, m + 480), y: this.h - random(m, m + 280) };
    const dx = E.x - S.x, dy = E.y - S.y, len = Math.hypot(dx, dy), px = -dy / len, py = dx / len;
    const n = 9;
    let side = random() < 0.5 ? 1 : -1, pts = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const off = (i === 0 || i === n - 1) ? 0 : side * random(520, 1000) * (0.45 + 0.55 * Math.sin(t * Math.PI));
      side = -side;
      pts.push({
        x: constrain(S.x + dx * t + px * off, m, this.w - m),
        y: constrain(S.y + dy * t + py * off, m, this.h - m),
      });
    }
    for (let it = 0; it < 4; it++) {                // Chaikin corner-cutting rounds the bends
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    // Even spacing, so a step along the course is always the same distance.
    const STEP = 40, course = [{ x: pts[0].x, y: pts[0].y }];
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], d = Math.hypot(b.x - a.x, b.y - a.y);
      acc += d;
      while (acc >= STEP) {
        acc -= STEP;
        const t = 1 - acc / d;
        course.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
      }
    }
    // Riffle, run, pool, run — and round again.
    const N = course.length, cycle = ['riffle', 'run', 'pool', 'run'];
    const lens = { riffle: [7, 11], run: [5, 8], pool: [8, 13] };
    let k = 7, c = 0;
    for (const p of course) p.type = 'pond';        // the ends, where it meets the ponds
    while (k < N - 8) {
      const type = cycle[c++ % 4], span = Math.floor(random(lens[type][0], lens[type][1] + 1));
      for (let j = k; j < Math.min(k + span, N - 7); j++) course[j].type = type;
      k += span;
    }
    const DEPTH = { pond: 0.5, riffle: 0.14, run: 0.45, pool: 0.95 };
    const SPEED = { pond: 0.15, riffle: 1.0, run: 0.6, pool: 0.25 };
    const WIDTH = { pond: 240, riffle: 285, run: 225, pool: 255 };
    const raw = course.map((p, i) => ({
      d: DEPTH[p.type], sp: SPEED[p.type],
      w: WIDTH[p.type] * (0.9 + 0.2 * noise(i * 0.13, 7.7)),
    }));
    for (let i = 0; i < N; i++) {                   // ease from one reach into the next
      let d = 0, sp = 0, w = 0, cnt = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(N - 1, i + 2); j++) { d += raw[j].d; sp += raw[j].sp; w += raw[j].w; cnt++; }
      const p = course[i], a = course[Math.max(0, i - 1)], b = course[Math.min(N - 1, i + 1)];
      const tl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      p.depth = d / cnt; p.speed = sp / cnt; p.w = w / cnt;
      p.tx = (b.x - a.x) / tl; p.ty = (b.y - a.y) / tl;     // downstream
    }
    this.course = course;
  }

  // For every grid node near the river: distance to the centerline, and
  // which stretch of it is nearest. Built once; the field, the depth and
  // flowAt() all read from it.
  _courseGrid() {
    const C = this.cols + 1, R = this.rows + 1, g = this.gridSize, REACH = 340;
    this._cd = new Float32Array(C * R).fill(1e9);
    this._cs = new Float32Array(C * R).fill(-1);
    const course = this.course;
    for (let k = 0; k < course.length - 1; k++) {
      const a = course[k], b = course[k + 1];
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - REACH) / g)), i1 = Math.min(C - 1, Math.ceil((Math.max(a.x, b.x) + REACH) / g));
      const j0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - REACH) / g)), j1 = Math.min(R - 1, Math.ceil((Math.max(a.y, b.y) + REACH) / g));
      const ex = b.x - a.x, ey = b.y - a.y, e2 = ex * ex + ey * ey || 1;
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const x = i * g, y = j * g;
          const u = constrain(((x - a.x) * ex + (y - a.y) * ey) / e2, 0, 1);
          const d = Math.hypot(x - (a.x + ex * u), y - (a.y + ey * u));
          const idx = i * R + j;
          if (d < this._cd[idx]) { this._cd[idx] = d; this._cs[idx] = k + u; }
        }
      }
    }
  }

  // Course attributes at a (fractional) position along it.
  _attr(cs) {
    const course = this.course, k = Math.min(course.length - 2, Math.max(0, Math.floor(cs))), u = cs - k;
    const a = course[k], b = course[k + 1];
    return {
      w: lerp(a.w, b.w, u), depth: lerp(a.depth, b.depth, u), speed: lerp(a.speed, b.speed, u),
      tx: a.tx, ty: a.ty, type: (u < 0.5 ? a : b).type,
    };
  }

  _node(x, y) {
    const i = Math.round(x / this.gridSize), j = Math.round(y / this.gridSize);
    if (i < 0 || j < 0 || i > this.cols || j > this.rows) return -1;
    return i * (this.rows + 1) + j;
  }

  _buildField(seed) {
    if (!this._cd) this._courseGrid();
    const R = this.rows + 1;
    this.field = [];
    for (let i = 0; i <= this.cols; i++) {
      this.field[i] = [];
      const x = i * this.gridSize;
      for (let j = 0; j <= this.rows; j++) {
        const y = j * this.gridSize;
        let bias = 0;
        for (const b of this.basins) bias += 1 - constrain(dist(x, y, b.x, b.y) / b.r, 0, 1);
        bias = Math.min(bias, 1);
        const d = this._cd[i * R + j];
        if (d < 1e8) {
          const v = 1 - constrain(d / this._attr(this._cs[i * R + j]).w, 0, 1);
          bias = Math.max(bias, Math.pow(v, 1.4) * 0.95);
        }
        const n =
          noise(x * 0.0014 + seed,       y * 0.0014 + seed) * 0.6 +
          noise(x * 0.0035 + seed * 1.7, y * 0.0035 + seed * 1.7) * 0.3 +
          noise(x * 0.0080 + seed * 2.3, y * 0.0080 + seed * 2.3) * 0.1;
        const edge = constrain(Math.min(x, y, this.w - x, this.h - y) / 100, 0, 1);
        this.field[i][j] = (n * 0.45 + bias * 0.75) * edge;
      }
    }
  }

  // Depth follows the reach (riffle / run / pool) and falls away from the
  // banks toward mid-channel.
  _depthAtRaw(x, y) {
    if (!this.contains(x, y)) return 0;
    let d = 0;
    for (const b of this.basins) d = Math.max(d, (1 - constrain(dist(x, y, b.x, b.y) / (b.r * 1.05), 0, 1)) * 0.75);
    const idx = this._node(x, y);
    if (idx >= 0 && this._cd[idx] < 1e8) {
      const cp = this._attr(this._cs[idx]);
      const lat = 1 - Math.pow(Math.min(1, this._cd[idx] / (cp.w * 0.39)), 2);
      d = Math.max(d, cp.depth * (0.35 + 0.65 * lat));
    }
    return d;
  }

  // The current at a point: unit direction, speed (0..1) and the kind of
  // water. Speed is zero away from the river and slack along the banks.
  flowAt(x, y) {
    const idx = this._node(x, y);
    if (idx < 0 || this._cd[idx] > 1e8) return { x: 0, y: 0, speed: 0, type: 'pond' };
    const cp = this._attr(this._cs[idx]);
    const lat = Math.max(0.25, 1 - 0.75 * Math.pow(Math.min(1, this._cd[idx] / (cp.w * 0.39)), 2));
    return { x: cp.tx, y: cp.ty, speed: cp.speed * lat, type: cp.type };
  }

  constructor(w, h) {
    super(w, h);
    this.bankMargin = 22;
    const course = this.course, N = course.length;
    const at = (p, lat, along) => ({ x: p.x - p.ty * lat + p.tx * along, y: p.y + p.tx * lat + p.ty * along });

    // Lies — where trout hold. Deep slots in the pools, seams in the runs,
    // tight to the banks, scattered through the riffles. (Pocket lies
    // behind the boulders are added when those are placed.)
    this.lies = [];
    const lie = (p, lat, type) => {
      const q = at(p, lat * p.w * 0.39, random(-16, 16));
      if (this.contains(q.x, q.y, 8)) this.lies.push({ x: q.x, y: q.y, type });
    };
    for (const p of course) {
      if (p.type === 'pool')        { lie(p, random(-0.45, 0.45), 'pool'); if (random() < 0.5) lie(p, random(-0.3, 0.3), 'pool'); }
      else if (p.type === 'riffle') { if (random() < 0.55) lie(p, random(-0.65, 0.65), 'riffle'); }
      else if (p.type === 'run')    { if (random() < 0.5) lie(p, (random() < 0.5 ? -1 : 1) * random(0.6, 0.82), 'bank');
                                      if (random() < 0.45) lie(p, random(-0.4, 0.4), 'run'); }
    }

    // Begin on the bank beside the first riffle.
    const first = course.find(p => p.type === 'riffle') || course[8];
    for (const sd of [1, -1]) {
      const q = at(first, sd * (first.w * 0.39 + 46), 0);
      if (!this.contains(q.x, q.y, -6)) { this.startPoint = q; break; }
    }
    if (!this.startPoint) this.startPoint = at(first, first.w * 0.5, 0);

    // The Lake scattered its surface effects by picking points well clear
    // of any bank, which in a narrow river leaves most of it bare. Lay them
    // again along the course, each wavelet riding the local current.
    const onRiver = (margin) => {
      for (let t = 0; t < 30; t++) {
        const p = course[Math.floor(random(N))];
        const q = at(p, random(-0.9, 0.9) * p.w * 0.39, random(-20, 20));
        if (this.contains(q.x, q.y, margin)) return { x: q.x, y: q.y, p };
      }
      const p = course[Math.floor(N / 2)];
      return { x: p.x, y: p.y, p };
    };
    this.wavelets = [];
    for (let i = 0; i < 5200; i++) {
      const q = onRiver(8);
      this.wavelets.push({
        x: q.x, y: q.y, len: random(8, 18), seed: random(1000),
        a: Math.atan2(q.p.ty, q.p.tx) + random(-0.25, 0.25),
        fx: q.p.tx, fy: q.p.ty, sp: 0.35 + q.p.speed,
      });
    }
    this.caustics = [];
    for (let i = 0; i < 1500; i++) {
      const q = onRiver(12);
      this.caustics.push({ x: q.x, y: q.y, seed: random(1000), size: random(12, 24) });
    }
    this.shimmerPoints = [];
    for (let i = 0; i < 160; i++) { const q = onRiver(10); this.shimmerPoints.push({ x: q.x, y: q.y }); }

    // Broken water through the riffles.
    this.chop = [];
    for (const p of course) {
      if (p.type !== 'riffle') continue;
      for (let k = 0, n = Math.round(p.w * 0.39 * 80 / 170); k < n; k++) {
        const q = at(p, random(-1, 1) * p.w * 0.39, random(-20, 20));
        if (!this.contains(q.x, q.y, 3)) continue;
        this.chop.push({ x: q.x, y: q.y, fx: p.tx, fy: p.ty, sp: p.speed, len: random(4, 10), seed: random(1000) });
      }
    }
  }
}

// ---------- WADER (player on foot) ----------
// The river is fished on foot. The angler hikes the banks at a good pace,
// slows as the water deepens, and cannot cross water over their waders —
// the deep holes have to be fished from the edge. Fast current leans on
// them. Presents the same interface as Kayak so casting, the camera, touch
// controls and multiplayer need no special cases.
const WADE_LIMIT = 0.6;          // lake.depthAt() value that tops the waders
const WADER_SPEED = 2.1;         // hiking pace, world units per frame
class Wader {
  constructor(x, y) {
    this.pos = createVector(x, y);
    this.vel = createVector(0, 0);
    this.heading = 0;
    this.targetHeading = 0;
    this.size = 22;               // same figure scale as the paddler
    this.paddlePhase = 0;         // stride cycle (the field peers already sync)
    this.maxSpeed = WADER_SPEED;
    this.onFoot = true;
    this.wade = 0;                // 0 on land, else depth where they stand
    this.mobileAim = null;        // set by the touch joystick, as for the kayak
    this.wakeCooldown = 0;
  }

  // Deep enough to stop a wader?
  _tooDeep(x, y) {
    return lake.insideAmount(x, y) > 0 && lake.depthAt(x, y) > WADE_LIMIT;
  }

  update() {
    // Direction: the stick on touch, W A S D (screen directions) on keys.
    let ix = 0, iy = 0;
    if (this.mobileAim && this.mobileAim.mag > 0) {
      const m = Math.hypot(this.mobileAim.dx, this.mobileAim.dy) || 1;
      const k = Math.min(1, this.mobileAim.mag);
      ix = (this.mobileAim.dx / m) * k; iy = (this.mobileAim.dy / m) * k;
    } else {
      if (keys.left)  ix -= 1;
      if (keys.right) ix += 1;
      if (keys.up)    iy -= 1;
      if (keys.down)  iy += 1;
      const m = Math.hypot(ix, iy);
      if (m > 1) { ix /= m; iy /= m; }
    }

    const inWater = lake.insideAmount(this.pos.x, this.pos.y) > 0;
    const depth = inWater ? lake.depthAt(this.pos.x, this.pos.y) : 0;
    this.wade = inWater ? Math.max(0.12, depth) : 0;

    // Hiking is quick; wading slows the deeper it gets.
    const pace = inWater ? lerp(0.62, 0.3, constrain(depth / WADE_LIMIT, 0, 1)) : 1;
    this.vel.x = lerp(this.vel.x, ix * this.maxSpeed * pace, 0.2);
    this.vel.y = lerp(this.vel.y, iy * this.maxSpeed * pace, 0.2);
    const speed = this.vel.mag();

    if (speed > 0.15) {
      this.heading = lerpAngle(this.heading, this.vel.heading(), 0.2);
      const prev = this.paddlePhase;
      this.paddlePhase += speed * 0.17;
      // footfall on each half-stride, a splash when wading
      if (Math.sign(Math.sin(prev)) !== Math.sign(Math.sin(this.paddlePhase))) {
        if (inWater) playSound('paddle', { volume: 0.25, rate: 1.2 + Math.random() * 0.2 });
      }
    } else if (cast && cast.state !== 'done') {
      // Standing still with a cast out: turn to face it.
      const tx = cast.state === 'aerial' ? mouseX / zoom + cam.x : cast.flyX;
      const ty = cast.state === 'aerial' ? mouseY / zoom + cam.y : cast.flyY;
      const want = Math.atan2(ty - this.pos.y, tx - this.pos.x);
      this.heading = lerpAngle(this.heading, want, 0.12);
    }
    this.targetHeading = this.heading;

    // Step, but never into water over the waders: slide along the edge of
    // the hole instead.
    let nx = this.pos.x + this.vel.x, ny = this.pos.y + this.vel.y;
    if (this._tooDeep(nx, ny)) {
      if (!this._tooDeep(nx, this.pos.y))      { ny = this.pos.y; this.vel.y = 0; }
      else if (!this._tooDeep(this.pos.x, ny)) { nx = this.pos.x; this.vel.x = 0; }
      else                                     { nx = this.pos.x; ny = this.pos.y; this.vel.mult(0); }
    }
    // Fast water shoves a wading angler downstream, more the deeper they stand.
    if (inWater) {
      const f = lake.flowAt(nx, ny);
      const push = f.speed * 0.28 * constrain(depth / WADE_LIMIT, 0.15, 1);
      const px = nx + f.x * push, py = ny + f.y * push;
      if (!this._tooDeep(px, py)) { nx = px; ny = py; }
    }
    // Boulders are solid.
    for (const r of rocks) {
      if (r.r < 9) continue;
      const dx = nx - r.x, dy = ny - r.y, d = Math.hypot(dx, dy), min = r.r * 0.85 + 5;
      if (d < min && d > 0.01) { nx = r.x + (dx / d) * min; ny = r.y + (dy / d) * min; }
    }
    this.pos.x = constrain(nx, 40, WORLD_W - 40);
    this.pos.y = constrain(ny, 40, WORLD_H - 40);

    // Rings off the legs while wading.
    this.wakeCooldown = Math.max(0, this.wakeCooldown - 1);
    if (inWater && speed > 0.35 && this.wakeCooldown === 0) {
      ripples.push(new Ripple(this.pos.x, this.pos.y, 11 + speed * 5));
      this.wakeCooldown = 16;
    }
  }

  draw() {
    const ctx = drawingContext, casting = !!cast && cast.state !== 'done';
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.heading);
    Art.wader(ctx, this.size, playerAppearance, {
      heading: this.heading, walkPhase: this.paddlePhase, speed: this.vel.mag(),
      wade: this.wade, casting, rod: casting ? cast.rodPose() : null,
    });
    ctx.restore();
  }
}

// ---------- FISH species config ----------
// Each species also has a `class` field: 'panfish' (uses boid flocking) or
// 'bass' (uses lurker/strike AI). That picks which constructor and which
// global array it lives in.
const SPECIES = {
  bluegill: {
    class: 'panfish',
    sizeRange: [9, 12],
    bodyAspect: 0.62,
    maxSpeed: 1.05,
    maxForce: 0.028,
    sepR: 14, neighR: 60, fleeR: 100,
    sepW: 1.5, aliW: 1.1, cohW: 1.2, fleeW: 2.6,
    habitat: 'weeds',
    habitatW: 0.04,
    depthBias: -0.0006,
    schoolWith: 'bluegill',
    depthAlpha: 215,
    zRange: [0.15, 0.50],
  },
  pumpkinseed: {
    class: 'panfish',
    sizeRange: [9, 12],
    bodyAspect: 0.65,
    maxSpeed: 0.85,
    maxForce: 0.022,
    sepR: 18, neighR: 42, fleeR: 95,
    sepW: 1.6, aliW: 0.7, cohW: 0.7, fleeW: 2.4,
    habitat: 'lilypads',
    habitatW: 0.05,
    depthBias: -0.0004,
    schoolWith: 'pumpkinseed',
    depthAlpha: 205,
    zRange: [0.05, 0.30],     // surface-loving — closest to the top
  },
  crappie: {
    class: 'panfish',
    sizeRange: [11, 14],
    bodyAspect: 0.5,
    maxSpeed: 1.15,
    maxForce: 0.032,
    sepR: 13, neighR: 75, fleeR: 110,
    sepW: 1.4, aliW: 1.6, cohW: 1.6, fleeW: 3.0,
    habitat: 'logs',
    habitatW: 0.025,
    depthBias: 0.0008,
    schoolWith: 'crappie',
    depthAlpha: 230,
    zRange: [0.40, 0.70],
  },
  bass: {
    class: 'bass',
  },
  // ---- ALPINE LAKE TROUT ----
  rainbowTrout: {
    class: 'panfish',
    spooky: true,                                   // skittish — bigger avoid radius, splash-spooks
    sizeRange: [11, 14],
    bodyAspect: 0.42,
    maxSpeed: 1.35,
    maxForce: 0.034,
    sepR: 16, neighR: 50, fleeR: 110,
    sepW: 1.4, aliW: 0.9, cohW: 0.8, fleeW: 2.6,
    habitat: 'weeds',
    habitatW: 0.02,
    depthBias: 0,
    schoolWith: 'rainbowTrout',
    depthAlpha: 210,
    zRange: [0.10, 0.45],
  },
  brookTrout: {
    class: 'panfish',
    spooky: true,
    sizeRange: [9, 12],
    bodyAspect: 0.4,
    maxSpeed: 1.1,
    maxForce: 0.030,
    sepR: 18, neighR: 38, fleeR: 90,
    sepW: 1.6, aliW: 0.6, cohW: 0.5, fleeW: 2.4,
    habitat: 'rocks',
    habitatW: 0.03,
    depthBias: -0.0005,
    schoolWith: 'brookTrout',
    depthAlpha: 215,
    zRange: [0.05, 0.35],
  },
  cutthroatTrout: {
    // Real cutthroats rise to hatches like other trout. Switched from
    // bass-class (lurker) to panfish so they get the hatch-attraction
    // force and actually congregate at rising water.
    class: 'panfish',
    spooky: true,
    sizeRange: [10, 15],
    bodyAspect: 0.42,
    maxSpeed: 1.25, maxForce: 0.032,
    sepR: 18, neighR: 40, fleeR: 120,
    sepW: 1.6, aliW: 0.7, cohW: 0.6, fleeW: 2.8,
    habitat: 'rocks', habitatW: 0.03,
    depthBias: -0.0003,
    schoolWith: null,
    depthAlpha: 218,
    zRange: [0.10, 0.45],
  },

  // ---- BASS LAKE additions (Phase 7) ----
  yellowPerch: {
    class: 'panfish',
    sizeRange: [7, 11],
    bodyAspect: 0.45,
    maxSpeed: 1.0, maxForce: 0.026,
    sepR: 14, neighR: 60, fleeR: 100,
    sepW: 1.5, aliW: 1.3, cohW: 1.4, fleeW: 2.6,
    habitat: 'weeds', habitatW: 0.04,
    depthBias: 0.0006,
    schoolWith: 'yellowPerch',
    depthAlpha: 220,
    zRange: [0.30, 0.60],
  },
  greenSunfish: {
    class: 'panfish',
    sizeRange: [6, 9],
    bodyAspect: 0.62,
    maxSpeed: 0.95, maxForce: 0.024,
    sepR: 16, neighR: 45, fleeR: 90,
    sepW: 1.5, aliW: 0.8, cohW: 0.9, fleeW: 2.4,
    habitat: 'weeds', habitatW: 0.05,
    depthBias: -0.0002,
    schoolWith: 'greenSunfish',
    depthAlpha: 210,
    zRange: [0.10, 0.35],
  },
  redbreastSunfish: {
    class: 'panfish',
    sizeRange: [8, 11],
    bodyAspect: 0.60,
    maxSpeed: 1.0, maxForce: 0.026,
    sepR: 17, neighR: 50, fleeR: 95,
    sepW: 1.5, aliW: 0.9, cohW: 1.0, fleeW: 2.5,
    habitat: 'logs', habitatW: 0.04,
    depthBias: 0,
    schoolWith: 'redbreastSunfish',
    depthAlpha: 215,
    zRange: [0.10, 0.40],
  },
  spottedSunfish: {
    class: 'panfish',
    sizeRange: [6, 9],
    bodyAspect: 0.64,
    maxSpeed: 0.9, maxForce: 0.022,
    sepR: 16, neighR: 42, fleeR: 90,
    sepW: 1.5, aliW: 0.8, cohW: 0.9, fleeW: 2.3,
    habitat: 'lilypads', habitatW: 0.05,
    depthBias: 0,
    schoolWith: 'spottedSunfish',
    depthAlpha: 215,
    zRange: [0.10, 0.35],
  },
  // Bass-class predators with custom size ranges (the Bass class reads
  // sizeRange from cfg if present, falls back to [20, 28]).
  smallmouthBass: {
    class: 'bass',
    sizeRange: [16, 22],
    strikeRange: [80, 110],
    scareR: 110,             // school panic radius when smallmouth strikes
  },
  chainPickerel: {
    class: 'bass',
    sizeRange: [22, 30],
    bodyAspect: 0.28,        // long and lean
    strikeRange: [100, 140], // ambush from farther — like a thrown spear
    scareR: 150,
    cooldownBase: 420,       // sits motionless longer between strikes
    cooldownJitter: 540,
  },
  northernPike: {
    class: 'bass',
    sizeRange: [28, 40],
    bodyAspect: 0.26,        // huge apex predator
    strikeRange: [120, 170],
    scareR: 240,             // a pike strike scatters everything nearby
    cooldownBase: 600,
    cooldownJitter: 720,
  },

  // ---- BAIT FISH (Phase 9) ----
  // Tiny silvery forage fish — uncatchable (not in any level's catches),
  // (Shiners were removed — they didn't read well visually. Bait fish
  // are now an invisible part of the ecosystem; the Sample Net tool
  // reports their abundance + the relevant fly to use.)

  // ---- ALPINE LAKE addition (Phase 7) ----
  brownTrout: {
    class: 'panfish',
    spooky: true,
    sizeRange: [12, 17],
    bodyAspect: 0.40,
    maxSpeed: 1.2, maxForce: 0.030,
    sepR: 22, neighR: 30, fleeR: 130,    // adult browns are wary loners
    sepW: 1.8, aliW: 0.4, cohW: 0.3, fleeW: 3.0,
    habitat: 'logs', habitatW: 0.04,
    depthBias: 0.0006,
    schoolWith: null,                    // solitary
    depthAlpha: 220,
    zRange: [0.30, 0.70],
  },
};

// ---------- PANFISH (boids) ----------
class Panfish {
  constructor(x, y, species, lie) {
    this.lie = lie || null;                 // river only: the spot this fish holds
    this.species = species || 'bluegill';
    this.cfg = SPECIES[this.species];
    this.pos = createVector(x, y);
    this.vel = p5.Vector.random2D().mult(random(0.5, 1.0));
    this.acc = createVector();
    this.maxSpeed = this.cfg.maxSpeed;
    this.maxForce = this.cfg.maxForce;
    this.size = random(this.cfg.sizeRange[0], this.cfg.sizeRange[1]);
    this.dead = false;
    this.hooked = false;
    this.wiggle = random(TWO_PI);
    this.habitatTarget = null;
    this.habitatPhase = floor(random(600));
    this._pickHabitat();
    // vertical depth: 0 = surface, 1 = bottom (relative to local lake depth)
    this.z = random(this.cfg.zRange[0], this.cfg.zRange[1]);
    this.zSeed = random(1000);
  }

  _pickHabitat() {
    if (lake.lies) {
      // A river trout keeps its lie, and now and then moves to another.
      if (!this.lie || random() < 0.25) this.lie = pickLie(this.species) || this.lie;
      this.habitatTarget = this.lie;
      return;
    }
    let pool = null;
    if (this.cfg.habitat === 'weeds') pool = weeds;
    else if (this.cfg.habitat === 'lilypads') pool = lilypads;
    else if (this.cfg.habitat === 'logs') pool = logs;
    if (pool && pool.length > 0) this.habitatTarget = random(pool);
  }

  flock(panfishHash, hashCell, bass) {
    let cfg = this.cfg;

    // ---- KAYAK AVOIDANCE ----
    // All fish flee from the kayak. Spooky species (trout) have a bigger
    // avoidance radius and react sooner. Very close = full spook (sprint
    // away, dive deep, won't bite for a few seconds). Beyond that, fish add
    // a gentle flee force into their flock acceleration.
    let avoidR = cfg.spooky ? 130 : 75;
    let panicR = cfg.spooky ? 45 : 28;
    let kdx = this.pos.x - player.pos.x;
    let kdy = this.pos.y - player.pos.y;
    let kd2 = kdx * kdx + kdy * kdy;
    if (kd2 < panicR * panicR) {
      this.spookedUntil = frameCount + (cfg.spooky ? 200 : 120);
      this.spookFromX = player.pos.x;
      this.spookFromY = player.pos.y;
    }

    // Predator scatter — a striking pike/pickerel sends nearby schools
    // bolting. Each bass-class predator with `scareR` triggers a spook on
    // panfish in radius while it's dashing.
    for (let b of bass) {
      if (!b.dashing || !b.scareR) continue;
      let bdx = this.pos.x - b.pos.x;
      let bdy = this.pos.y - b.pos.y;
      let bd2 = bdx * bdx + bdy * bdy;
      if (bd2 < b.scareR * b.scareR) {
        // Bigger predator -> longer panic, same flee direction maths as kayak
        this.spookedUntil = Math.max(this.spookedUntil || 0, frameCount + 140);
        this.spookFromX = b.pos.x;
        this.spookFromY = b.pos.y;
        break;
      }
    }

    // SPOOK: if recently startled, sprint away from the disturbance and
    // skip normal flocking + bite eligibility for a few seconds.
    if (this.spookedUntil && frameCount < this.spookedUntil) {
      let dx = this.pos.x - (this.spookFromX || this.pos.x);
      let dy = this.pos.y - (this.spookFromY || this.pos.y);
      let d = Math.hypot(dx, dy) || 1;
      let burst = Math.max(0, (this.spookedUntil - frameCount) / 240);
      let speed = this.maxSpeed * (1.0 + burst * 1.2);
      this.vel.x = (dx / d) * speed;
      this.vel.y = (dy / d) * speed;
      this.z = Math.min(0.6, this.z + 0.01);
      this.wiggle += 0.4;
      return;
    }

    // Soft kayak-avoid force when within avoidR but not panicked
    if (kd2 < avoidR * avoidR) {
      let kd = Math.sqrt(kd2) || 1;
      let strength = (avoidR - kd) / avoidR;     // 0..1
      let away = createVector(kdx / kd, kdy / kd).mult(this.maxSpeed * 1.4);
      away.sub(this.vel).limit(this.maxForce * 4 * strength);
      this.acc.add(away);
    }
    let sep = createVector();
    let ali = createVector();
    let coh = createVector();
    let flee = createVector();
    let sepCount = 0, aliCount = 0, cohCount = 0, fleeCount = 0;

    // Spatial-hash neighbor query: only check own cell + 8 surrounding.
    let kx = Math.floor(this.pos.x / hashCell);
    let ky = Math.floor(this.pos.y / hashCell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        let bucket = panfishHash.get((kx + dx) + ',' + (ky + dy));
        if (!bucket) continue;
        for (let other of bucket) {
          if (other === this) continue;
          let ox = other.pos.x - this.pos.x;
          let oy = other.pos.y - this.pos.y;
          let d2 = ox * ox + oy * oy;
          if (d2 < cfg.sepR * cfg.sepR) {
            let d = Math.sqrt(d2) || 1;
            let diff = p5.Vector.sub(this.pos, other.pos).div(d);
            sep.add(diff); sepCount++;
          }
          if (d2 < cfg.neighR * cfg.neighR && other.species === cfg.schoolWith) {
            ali.add(other.vel); aliCount++;
            coh.add(other.pos); cohCount++;
          }
        }
      }
    }

    for (let b of bass) {
      let d = p5.Vector.dist(this.pos, b.pos);
      if (d < cfg.fleeR) {
        let diff = p5.Vector.sub(this.pos, b.pos).div(d || 1);
        flee.add(diff); fleeCount++;
        if (d < b.size * 0.6 && b.dashing) {
          this.dead = true;
          for (let i = 0; i < 4; i++) bubbles.push(new Bubble(this.pos.x, this.pos.y));
          ripples.push(new Ripple(this.pos.x, this.pos.y, 30));
        }
      }
    }

    if (sepCount > 0) sep.div(sepCount).setMag(this.maxSpeed).sub(this.vel).limit(this.maxForce * 1.6);
    if (aliCount > 0) ali.div(aliCount).setMag(this.maxSpeed).sub(this.vel).limit(this.maxForce);
    if (cohCount > 0) {
      coh.div(cohCount).sub(this.pos).setMag(this.maxSpeed).sub(this.vel).limit(this.maxForce);
    }
    if (fleeCount > 0) flee.setMag(this.maxSpeed * 1.4).sub(this.vel).limit(this.maxForce * 3);

    this.acc.add(sep.mult(cfg.sepW));
    this.acc.add(ali.mult(cfg.aliW));
    this.acc.add(coh.mult(cfg.cohW));
    this.acc.add(flee.mult(cfg.fleeW));

    // Hatch attraction — fish congregate where bugs are coming off the
    // water. Stronger pull for species in the hatch's bonus list (they're
    // actually keying on the hatch); a weak pull for everyone else
    // (general activity draws bystanders).
    if (currentHatch) {
      const hdx = currentHatch.x - this.pos.x;
      const hdy = currentHatch.y - this.pos.y;
      const hd2 = hdx * hdx + hdy * hdy;
      // Only pull within ~3x the hatch radius so distant fish keep doing
      // their thing.
      const pullR = currentHatch.r * 3;
      if (hd2 < pullR * pullR && hd2 > 1) {
        const hd = Math.sqrt(hd2);
        const inBonus = currentHatch.bonusSpecies && currentHatch.bonusSpecies.includes(this.species);
        const w = inBonus ? 0.55 : 0.18;
        this.acc.x += (hdx / hd) * this.maxForce * w;
        this.acc.y += (hdy / hd) * this.maxForce * w;
      }
    }

    // habitat attraction — gentle pull toward a preferred structure
    if ((frameCount + this.habitatPhase) % 600 === 0) this._pickHabitat();
    if (this.habitatTarget) {
      let to = createVector(this.habitatTarget.x - this.pos.x, this.habitatTarget.y - this.pos.y);
      let d = to.mag();
      if (d > (lake.lies ? 12 : 30)) {
        to.setMag(this.maxSpeed * 0.7);
        to.sub(this.vel).limit(this.maxForce);
        this.acc.add(to.mult(cfg.habitatW * 30));
      }
    }

    // depth preference — crappie pull deeper, sunfish toward shore
    let inAmt = lake.insideAmount(this.pos.x, this.pos.y);
    if (cfg.depthBias !== 0) {
      let inward = lake.inwardNormal(this.pos.x, this.pos.y);
      this.acc.add(inward.copy().mult(cfg.depthBias * 30));
    }

    // boundary push — a river is narrow, so fish there are allowed much
    // closer to the bank than on a lake.
    const edge = lake.bankMargin || 60;
    if (inAmt < edge) {
      let t = constrain(map(inAmt, edge, -10, 0, 1), 0, 1);
      let strength = lerp(this.maxForce * 2, this.maxForce * 30, t);
      let inward = lake.inwardNormal(this.pos.x, this.pos.y);
      this.acc.add(inward.copy().mult(strength));
      if (inAmt < 5) {
        let dot = this.vel.dot(inward);
        if (dot < 0) this.vel.sub(inward.copy().mult(dot * 0.5));
      }
      if (inAmt < 0) {
        this.pos.add(inward.copy().mult(-inAmt + 1));
      }
    }

    // gentle noise wander
    let n = noise(this.pos.x * 0.003, this.pos.y * 0.003, frameCount * 0.004);
    this.acc.add(p5.Vector.fromAngle(n * TWO_PI * 2).mult(0.008));
  }

  update() {
    this.vel.add(this.acc);
    this.vel.limit(this.maxSpeed);
    this.vel.mult(0.985);
    this.pos.add(this.vel);
    this.acc.mult(0);
    this.wiggle += 0.18 + this.vel.mag() * 0.15;

    // vertical drift — pick a target z from preferred band, can't exceed local lake depth
    let pref = lerp(this.cfg.zRange[0], this.cfg.zRange[1],
                    noise(this.zSeed, frameCount * 0.004));
    let localMax = lake.depthAt(this.pos.x, this.pos.y);
    let target = pref * max(0.05, localMax);
    this.z += (target - this.z) * 0.012;
  }

  draw() {
    // Looking down through the surface: a fish only shows when it is near
    // the top, as a dark shadow that sharpens as it rises. Deeper than the
    // level's visibility depth it is hidden entirely — the player reads
    // rises and wakes instead. (Alpine water is clear, so fish show deeper.)
    const SURFACE_Z = (lvl().palette.fishVisDepth) || 0.18;
    if (this.z >= SURFACE_Z) return;
    const vis = pow(1 - this.z / SURFACE_Z, 2);   // 1 at the surface, 0 at the cutoff
    // Drawn length is 1.3 x size: a bluegill comes out 12-16 units against
    // a 57-unit kayak. That is still a few times life size so it can be
    // seen from this height, but every species keeps its place — panfish
    // smaller than trout, trout smaller than bass, nothing longer than the boat.
    const L = this.size * 1.3, ctx = drawingContext;
    // In current a trout holding its lie points upstream and sculls in
    // place; the faster the water and the slower the fish, the more it
    // lines up nose-into-the-flow rather than along its own drift.
    let face = this.vel.heading();
    if (lake.flowAt) {
      const f = lake.flowAt(this.pos.x, this.pos.y);
      if (f.speed > 0.05) {
        const holding = 1 - Math.min(1, this.vel.mag() / (this.maxSpeed * 0.7));
        face = lerpAngle(face, Math.atan2(-f.y, -f.x), holding * Math.min(1, f.speed * 2.2));
      }
    }
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(face);
    // The swim wave runs off this.wiggle, which already advances faster the
    // faster the fish moves; the tail also swings wider at speed.
    const effort = Math.min(1, this.vel.mag() / (this.maxSpeed || 1));
    Art.fishShadow(ctx, L, L * 0.24 * this.cfg.bodyAspect / 0.62,
      this.wiggle, 0.06 + 0.08 * effort, 0.52 * vis, vis);
    ctx.restore();
  }
}

// ---------- BASS (lurker / darter) ----------
class Bass {
  constructor(x, y, species = 'bass') {
    this.pos = createVector(x, y);
    this.vel = createVector();
    this.acc = createVector();
    this.species = species;
    this.cfg = SPECIES[species] || {};
    // Each bass-class species can supply its own size range — smallmouth
    // are smaller, pike are huge.
    const sr = this.cfg.sizeRange || [20, 28];
    this.size = random(sr[0], sr[1]);
    this.bodyAspect = this.cfg.bodyAspect || 0.36;
    this.dashSpeed = 7.0;
    this.state = 'lurk';
    this.target = null;
    this.cooldown = 0;
    this.lurkPoint = this._pickLurkPoint();
    this.lurkHeading = random(TWO_PI);
    this.wiggle = random(TWO_PI);
    // Per-species strike range and scare radius (how far the dash scatters
    // panfish). Pike/pickerel reach farther and scare bigger schools.
    const stkRange = this.cfg.strikeRange || [70, 95];
    this.strikeRange = random(stkRange[0], stkRange[1]);
    this.scareR = this.cfg.scareR || 0;
    // Pickerel hold position longer between strikes; pike less so (they roam).
    this.cooldownBase = this.cfg.cooldownBase || 240;
    this.cooldownJitter = this.cfg.cooldownJitter || 360;
    this.hooked = false;
    // bass sit deep near the bottom, surge up when striking
    this.z = 0.85;
    this.zTarget = 0.85;
    this.zSeed = random(1000);
  }

  _pickLurkPoint() {
    // hold near the shoreline, in cover
    return lake.randomEdgePoint(random(0.8, 0.93));
  }

  update(panfish) {
    this.cooldown = max(0, this.cooldown - 1);

    // KAYAK AVOIDANCE — spooky bass (cutthroat trout) react at greater
    // distance. Plain bass have a small avoid radius (they're ambush
    // predators that tolerate boats more than trout).
    let cfg = SPECIES[this.species] || {};
    let avoidR = cfg.spooky ? 110 : 55;
    let panicR = cfg.spooky ? 40 : 24;
    let kdx = this.pos.x - player.pos.x;
    let kdy = this.pos.y - player.pos.y;
    let kd2 = kdx * kdx + kdy * kdy;
    if (kd2 < panicR * panicR) {
      this.spookedUntil = frameCount + (cfg.spooky ? 200 : 100);
      this.spookFromX = player.pos.x;
      this.spookFromY = player.pos.y;
    }

    // SPOOK — bolt away from a splash that landed too close
    if (this.spookedUntil && frameCount < this.spookedUntil) {
      let dx = this.pos.x - (this.spookFromX || this.pos.x);
      let dy = this.pos.y - (this.spookFromY || this.pos.y);
      let d = Math.hypot(dx, dy) || 1;
      let burst = Math.max(0, (this.spookedUntil - frameCount) / 240);
      let speed = this.dashSpeed * 0.45 * (1.0 + burst * 0.8);
      this.vel.x = (dx / d) * speed;
      this.vel.y = (dy / d) * speed;
      this.pos.add(this.vel);
      this.wiggle += 0.3;
      // dive deeper while fleeing
      this.z = Math.min(0.95, this.z + 0.015);
      // boundary push so they don't beach themselves
      let inAmt = lake.insideAmount(this.pos.x, this.pos.y);
      if (inAmt < 18) {
        let inward = lake.inwardNormal(this.pos.x, this.pos.y);
        this.pos.x += inward.x * 4;
        this.pos.y += inward.y * 4;
      }
      return;
    }

    if (this.state === 'lurk') {
      // sit nearly still — drift very slowly toward lurk point, sometimes change heading
      let to = createVector(this.lurkPoint.x - this.pos.x, this.lurkPoint.y - this.pos.y);
      let d = to.mag();
      if (d > 6) {
        to.setMag(0.18);
        this.vel.lerp(to, 0.015);
      } else {
        // hold still, very gentle sway
        this.vel.mult(0.85);
        if (random() < 0.003) this.lurkPoint = this._pickLurkPoint();
        // slow heading drift so they look "watching"
        this.lurkHeading += random(-0.02, 0.02);
        let drift = p5.Vector.fromAngle(this.lurkHeading).mult(0.05);
        this.vel.lerp(drift, 0.02);
      }

      // strike only when prey enters strike range AND cooldown expired
      if (this.cooldown === 0) {
        let prey = this._findPrey(panfish, this.strikeRange);
        if (prey) {
          this.target = prey;
          this.state = 'dash';
          this.dashFrames = 22;
          ripples.push(new Ripple(this.pos.x, this.pos.y, 26));
        }
      }
    } else if (this.state === 'dash') {
      if (!this.target || this.target.dead || this.dashFrames <= 0) {
        this.state = 'recover';
        this.recoverFrames = 26;
      } else {
        let to = p5.Vector.sub(this.target.pos, this.pos);
        to.setMag(this.dashSpeed);
        this.vel.lerp(to, 0.4);
        this.dashFrames--;
        if (frameCount % 3 === 0) bubbles.push(new Bubble(this.pos.x, this.pos.y));
      }
    } else if (this.state === 'recover') {
      this.vel.mult(0.9);
      this.recoverFrames--;
      if (this.recoverFrames <= 0) {
        this.state = 'lurk';
        this.cooldown = this.cooldownBase + floor(random(this.cooldownJitter));
        this.lurkPoint = this._pickLurkPoint();
        this.target = null;
      }
    }

    // boundary push
    let inAmt = lake.insideAmount(this.pos.x, this.pos.y);
    if (inAmt < 18) {
      let push = lake.inwardNormal(this.pos.x, this.pos.y).mult(0.6);
      this.vel.add(push);
    }

    // Soft kayak avoidance — outside of panic range, nudge velocity away
    // from the player. Spooky species (cutthroat trout) have a bigger reach.
    if (kd2 < avoidR * avoidR && kd2 > panicR * panicR && this.state !== 'dash') {
      let kd = Math.sqrt(kd2) || 1;
      let strength = (avoidR - kd) / avoidR;
      this.vel.x += (kdx / kd) * strength * 0.6;
      this.vel.y += (kdy / kd) * strength * 0.6;
    }

    this.pos.add(this.vel);
    this.wiggle += this.vel.mag() * 0.25 + (this.state === 'lurk' ? 0.02 : 0.05);

    // vertical depth — sit near bottom, surge to surface during dash so the
    // strike is visible to the player above.
    if (this.state === 'dash') this.zTarget = 0.05;
    else if (this.state === 'recover') this.zTarget = 0.55;
    else this.zTarget = lerp(0.75, 0.92, noise(this.zSeed, frameCount * 0.003));
    let localMax = lake.depthAt(this.pos.x, this.pos.y);
    let target = this.zTarget * max(0.05, localMax);
    this.z += (target - this.z) * (this.state === 'dash' ? 0.06 : 0.02);
  }

  get dashing() { return this.state === 'dash'; }

  _findPrey(panfish, range) {
    let best = null;
    let bestD = range;
    for (let p of panfish) {
      let d = p5.Vector.dist(this.pos, p.pos);
      if (d < bestD) { best = p; bestD = d; }
    }
    return best;
  }

  draw() {
    // Predators only show from above when they surge toward the surface on
    // a strike; otherwise they stay hidden below. Clear alpine water keeps
    // the silhouette visible deeper. Pike and pickerel are far longer and
    // leaner than bass, which bodyAspect carries.
    const SURFACE_Z = (lvl().palette.predatorVisDepth) || 0.22;
    if (this.z >= SURFACE_Z) return;
    const vis = pow(1 - this.z / SURFACE_Z, 2);
    const aspect = this.bodyAspect || 0.36;
    // Same scale as the panfish: a big largemouth is about half the
    // kayak's length, a trophy pike about three quarters.
    const L = this.size * 1.05, ctx = drawingContext;
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.vel.mag() > 0.01 ? this.vel.heading() : 0);
    // A lurking predator barely sculls; on a strike the whole body whips.
    Art.fishShadow(ctx, L, L * aspect * 0.45,
      this.wiggle, this.dashing ? 0.14 : 0.045 + 0.04 * Math.min(1, this.vel.mag() / 1.5), 0.62 * vis, vis);
    ctx.restore();
  }
}

// ---------- KAYAK (player) ----------
class Kayak {
  constructor(x, y) {
    this.pos = createVector(x, y);
    this.vel = createVector(0, 0);
    this.heading = 0;
    this.targetHeading = 0;
    this.size = 22;                 // hull half-length-ish
    this.paddlePhase = 0;
    this.maxSpeed = KAYAK_BASE_SPEED * (KAYAK_SPEEDS[playerState.unlocks.kayak] || 1);
    this.acceleration = 0.22;
    this.friction = 0.93;
    this.wakeCooldown = 0;
    // Mobile joystick can set this to drive absolute-direction steering
    // instead of A/D turn + W/S paddle. { dx, dy, mag } in screen pixels.
    this.mobileAim = null;
  }

  update() {
    // Rotation-based controls: A/D turn the hull, W/S paddle along the heading.
    // This gives free, any-angle movement instead of 8-cardinal directions.
    const TURN_RATE = 0.045;   // radians/frame at full input
    const FORWARD_ACC = 0.22;
    const BACKWARD_ACC = 0.13;

    let turn = 0;
    let thrust = 0;

    if (this.mobileAim && this.mobileAim.mag > 0) {
      // Mobile mode: stick angle is the desired world-space heading, stick
      // magnitude is the throttle. The kayak rotates toward the stick angle
      // and paddles automatically — no separate "turn" then "forward" step.
      const target = Math.atan2(this.mobileAim.dy, this.mobileAim.dx);
      let diff = target - this.heading;
      while (diff >  Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      // Turn rate proportional to angle error, clamped to ±1
      turn = Math.max(-1, Math.min(1, diff / 0.25));
      // Throttle scales with both stick magnitude AND how aligned we are with
      // the target — so the kayak pivots first then accelerates, which feels
      // natural and avoids drifting sideways at full speed.
      const alignment = (Math.cos(diff) + 1) * 0.5;   // 0..1
      thrust = this.mobileAim.mag * (0.3 + 0.7 * alignment);
    } else {
      // Keyboard/desktop: classic A/D turn + W/S paddle.
      if (keys.left)  turn -= 1;
      if (keys.right) turn += 1;
      if (keys.up)    thrust += 1;
      if (keys.down)  thrust -= 0.7;     // backpaddle is weaker
    }

    // turn rate scales slightly with speed so the kayak feels like it's
    // pivoting around the paddler, not on a dime
    let speedFactor = 0.6 + 0.4 * (1 - Math.min(this.vel.mag() / this.maxSpeed, 1));
    this.heading += turn * TURN_RATE * speedFactor;

    if (thrust !== 0) {
      let acc = thrust > 0 ? FORWARD_ACC : BACKWARD_ACC;
      this.vel.x += Math.cos(this.heading) * acc * thrust;
      this.vel.y += Math.sin(this.heading) * acc * thrust;
      let prev = this.paddlePhase;
      this.paddlePhase += 0.22 * Math.min(1, Math.abs(thrust));
      // sound: detect paddle-stroke beat — sin sign flip = side switch
      if (Math.sign(Math.sin(prev)) !== Math.sign(Math.sin(this.paddlePhase))) {
        playSound('paddle', { volume: 0.45, rate: 0.9 + Math.random() * 0.2 });
      }
    }
    this.targetHeading = this.heading;   // hull always faces its current heading

    // friction & cap
    this.vel.mult(this.friction);
    this.vel.limit(this.maxSpeed);

    // Wind drift — pushes the kayak continuously even when not paddling.
    // Scales with current wind strength; the boat slowly slides downwind.
    this.pos.x += wind.x * 0.18;
    this.pos.y += wind.y * 0.18;

    this.pos.add(this.vel);

    // Lake collision — soft push if hitting shore, can't enter land
    let inAmt = lake.insideAmount(this.pos.x, this.pos.y);
    if (inAmt < 22) {
      let inward = lake.inwardNormal(this.pos.x, this.pos.y);
      let penetration = max(0, 22 - inAmt);
      this.pos.x += inward.x * penetration;
      this.pos.y += inward.y * penetration;
      // bleed any outward-going velocity component (so we don't push into shore)
      let dot = this.vel.x * inward.x + this.vel.y * inward.y;
      if (dot < 0) {
        this.vel.x -= inward.x * dot;
        this.vel.y -= inward.y * dot;
      }
    }

    // Drop wake ripples behind the kayak when moving briskly
    let speed = this.vel.mag();
    this.wakeCooldown = max(0, this.wakeCooldown - 1);
    if (speed > 1.0 && this.wakeCooldown === 0) {
      let bx = this.pos.x - Math.cos(this.heading) * this.size * 0.9;
      let by = this.pos.y - Math.sin(this.heading) * this.size * 0.9;
      ripples.push(new Ripple(bx, by, 22 + speed * 4));
      this.wakeCooldown = 12;
    }
  }

  draw() {
    const ctx = drawingContext, s = this.size, speed = this.vel.mag();
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.heading);
    Art.kayakWake(ctx, s, speed);
    // Hull, paddler and paddle come from the shared painter, in the
    // player's chosen colors. With a cast out, the paddle rests across the
    // lap and the rod comes up.
    const casting = !!cast && cast.state !== 'done';
    Art.kayak(ctx, s, playerAppearance, {
      heading: this.heading, paddlePhase: this.paddlePhase, speed,
      casting, rod: casting ? cast.rodPose() : null,
    });
    ctx.restore();
  }
}

// ---------- DUCKS ----------
class Duck {
  constructor(x, y) {
    this.pos = createVector(x, y);
    this.heading = random(TWO_PI);
    this.targetHeading = this.heading;
    this.size = random(14, 18);
    this.male = random() < 0.55;
    this.dabble = 0;
    this.dabbleTimer = 0;
    this.dirTimer = floor(random(120, 360));
    this.bobPhase = random(TWO_PI);
    this.colorSeed = random(1000);
    // state machine
    this.state = 'floating';                // 'floating' | 'flushing' | 'flying' | 'gone'
    this.altitude = 0;                       // 0 = on water, 1 = high in sky
    this.flushTimer = 0;
    this.respawnTimer = 0;
    this.mate = null;                        // sibling duck — flushes together
    this.flapPhase = random(TWO_PI);
  }

  flush() {
    if (this.state !== 'floating') return;
    this.state = 'flushing';
    this.flushTimer = 22;
    // fly away from the kayak
    this.heading = Math.atan2(this.pos.y - player.pos.y, this.pos.x - player.pos.x);
    this.targetHeading = this.heading;
    // mate flushes too, with a tiny delay to look natural
    if (this.mate && this.mate.state === 'floating') {
      let m = this.mate;
      setTimeout(() => { if (m && m.state === 'floating') m.flush(); }, 120);
    }
  }

  update() {
    if (this.state === 'gone') {
      // wait then respawn at a fresh shoreline spot
      this.respawnTimer--;
      if (this.respawnTimer <= 0) this._respawn();
      return;
    }
    if (this.state === 'flying') {
      this.altitude = lerp(this.altitude, 1, 0.04);
      this.flapPhase += 0.45;
      let sp = 5.5;
      this.pos.x += Math.cos(this.heading) * sp;
      this.pos.y += Math.sin(this.heading) * sp;
      if (this.pos.x < -120 || this.pos.x > WORLD_W + 120 ||
          this.pos.y < -120 || this.pos.y > WORLD_H + 120) {
        this.state = 'gone';
        this.respawnTimer = 600 + floor(random(900));
      }
      return;
    }
    if (this.state === 'flushing') {
      this.altitude = lerp(this.altitude, 0.35, 0.18);
      this.flapPhase += 0.4;
      this.flushTimer--;
      // already moving away
      let sp = 2.0 + (22 - this.flushTimer) * 0.18;
      this.pos.x += Math.cos(this.heading) * sp;
      this.pos.y += Math.sin(this.heading) * sp;
      if (this.flushTimer <= 0) this.state = 'flying';
      return;
    }

    // ---- floating ----
    // Flush if the kayak gets too close
    let dpx = player.pos.x - this.pos.x, dpy = player.pos.y - this.pos.y;
    if (dpx * dpx + dpy * dpy < 95 * 95) {
      this.flush();
      ripples.push(new Ripple(this.pos.x, this.pos.y, 18));
      return;
    }

    this.dirTimer--;
    if (this.dirTimer <= 0) {
      this.targetHeading = this.heading + random(-PI * 0.7, PI * 0.7);
      this.dirTimer = floor(random(120, 360));
    }
    let dh = this.targetHeading - this.heading;
    while (dh >  PI) dh -= TWO_PI;
    while (dh < -PI) dh += TWO_PI;
    this.heading += dh * 0.02;
    let speed = 0.32 * (1 - this.dabble * 0.8);
    this.pos.x += Math.cos(this.heading) * speed;
    this.pos.y += Math.sin(this.heading) * speed;
    if (this.dabbleTimer <= 0 && random() < 0.0015) this.dabbleTimer = 70;
    if (this.dabbleTimer > 0) {
      this.dabbleTimer--;
      this.dabble = lerp(this.dabble, 1, 0.1);
      if (this.dabbleTimer === 35) ripples.push(new Ripple(this.pos.x, this.pos.y, 10));
    } else {
      this.dabble = lerp(this.dabble, 0, 0.1);
    }
    let inAmt = lake.insideAmount(this.pos.x, this.pos.y);
    if (inAmt < 16) {
      let inward = lake.inwardNormal(this.pos.x, this.pos.y);
      let pen = max(0, 16 - inAmt);
      this.pos.x += inward.x * pen;
      this.pos.y += inward.y * pen;
      this.targetHeading = Math.atan2(inward.y, inward.x);
    }
    this.bobPhase += 0.04;
  }

  _respawn() {
    // come back at a random shoreline point far from the kayak
    for (let i = 0; i < 30; i++) {
      let p = lake.randomEdgePoint(random(0.85, 0.95));
      let d2 = (p.x - player.pos.x) ** 2 + (p.y - player.pos.y) ** 2;
      if (d2 > 600 * 600 && lake.contains(p.x, p.y, 14)) {
        this.pos.x = p.x; this.pos.y = p.y;
        this.state = 'floating';
        this.altitude = 0;
        this.heading = this.targetHeading = random(TWO_PI);
        this.dirTimer = floor(random(120, 360));
        return;
      }
    }
    // fallback: somewhere random
    let p = lake.randomInteriorPoint();
    this.pos.x = p.x; this.pos.y = p.y;
    this.state = 'floating';
    this.altitude = 0;
  }

  draw() {
    if (this.state === 'gone') return;
    push();
    translate(this.pos.x, this.pos.y);
    rotate(this.heading);
    // Drawn at half the simulation size: about 20 units bill to tail, a
    // third of the kayak. (Still roughly double life size, like the fish.)
    let s = this.size * 0.5;

    // ---- FLYING / FLUSHING form: viewed top-down with wings spread ----
    if (this.state === 'flying' || this.state === 'flushing') {
      // shadow on water — slides ahead as the bird gains altitude
      let alt = this.altitude;
      let shadowOff = alt * 16;
      let shadowAlpha = 70 * (1 - alt * 0.6);
      noStroke();
      fill(0, 0, 0, shadowAlpha);
      ellipse(shadowOff * 0.5, shadowOff * 0.7, s * 1.4 * (1.4 - alt * 0.5), s * 0.5 * (1.4 - alt * 0.5));

      let bs = s * (1.2 - alt * 0.3);            // bird scales down with height a bit
      let flap = (Math.sin(this.flapPhase) + 1) / 2;
      let wingSpan = bs * (2.0 + flap * 0.7);
      let wingDepth = bs * (0.85 + flap * 0.4);
      // wings
      fill(80, 65, 45);
      triangle(-bs * 0.1, 0, -wingSpan * 0.5, -wingDepth, bs * 0.3, -bs * 0.15);
      triangle(-bs * 0.1, 0, -wingSpan * 0.5,  wingDepth, bs * 0.3,  bs * 0.15);
      // wing edge highlight
      fill(140, 115, 80);
      triangle(-bs * 0.1, 0, -wingSpan * 0.38, -wingDepth * 0.8, bs * 0.1, -bs * 0.1);
      triangle(-bs * 0.1, 0, -wingSpan * 0.38,  wingDepth * 0.8, bs * 0.1,  bs * 0.1);
      // body — torpedo
      fill(110, 90, 60);
      ellipse(0, 0, bs * 1.3, bs * 0.45);
      // head (small) — green or brown
      if (this.male) fill(40, 130, 70);
      else           fill(120, 95, 60);
      ellipse(bs * 0.55, 0, bs * 0.35, bs * 0.3);
      // bill
      fill(235, 195, 75);
      triangle(bs * 0.78, 0, bs * 0.9, -bs * 0.05, bs * 0.9, bs * 0.05);
      pop();
      return;
    }

    let bob = Math.sin(this.bobPhase) * 0.4;
    let bodyShrink = 1 - this.dabble * 0.35;
    let bw = s * 2.0 * bodyShrink;
    let bh = s * 1.2 * bodyShrink;

    noStroke();
    fill(0, 0, 0, 60);
    ellipse(1, 2 + bob, bw * 1.05, bh * 0.85);

    // body — warm mid-brown, lighter than the water so it pops
    fill(140, 110, 75);
    ellipse(-s * 0.05, bob, bw, bh);
    // belly hint along the sides
    fill(195, 165, 120);
    ellipse(-s * 0.1, bob, bw * 0.75, bh * 0.55);
    // dark scapular stripe along the back (subtle definition)
    fill(60, 45, 30, 220);
    ellipse(-s * 0.15, bob, bw * 0.85, bh * 0.18);

    let headFade = 1 - this.dabble;
    if (headFade > 0.05) {
      let headX = s * 0.85;
      // neck — yellow-brown
      fill(155, 125, 80, 255 * headFade);
      ellipse((s * 0.55 + headX) / 2, bob, s * 0.4, s * 0.32);
      // head — bright iridescent green for drakes, rich brown for hens
      if (this.male) fill(40, 130, 70, 255 * headFade);
      else           fill(120, 95, 60, 255 * headFade);
      ellipse(headX, bob, s * 0.6, s * 0.55);
      // white neck ring (drake only)
      if (this.male) {
        fill(245, 240, 230, 255 * headFade);
        ellipse(headX - s * 0.3, bob, s * 0.18, s * 0.32);
      }
      // bill — bright yellow
      fill(235, 195, 75, 255 * headFade);
      ellipse(headX + s * 0.35, bob, s * 0.34, s * 0.2);
      // eye
      fill(20, 18, 14, 255 * headFade);
      ellipse(headX + s * 0.04, bob - s * 0.14, s * 0.09);
    }

    if (this.dabble < 0.4) {
      noFill();
      const wk = lvl().palette.ripple || [220, 235, 245];
      stroke(wk[0], wk[1], wk[2], 100);
      strokeWeight(0.6);
      line(-bw * 0.5, -bh * 0.25, -bw * 1.0, -bh * 0.62);
      line(-bw * 0.5,  bh * 0.25, -bw * 1.0,  bh * 0.62);
      noStroke();
    }
    pop();
  }
}

// ---------- BALD EAGLE ----------
class Eagle {
  constructor() {
    this.state = 'soaring';
    let edge = floor(random(4));
    if (edge === 0)      { this.pos = createVector(random(WORLD_W), -120); }
    else if (edge === 1) { this.pos = createVector(WORLD_W + 120, random(WORLD_H)); }
    else if (edge === 2) { this.pos = createVector(random(WORLD_W), WORLD_H + 120); }
    else                 { this.pos = createVector(-120, random(WORLD_H)); }
    let toCenter = Math.atan2(WORLD_H/2 - this.pos.y, WORLD_W/2 - this.pos.x);
    this.angle = toCenter;
    this.altitude = 1.0;
    this.target = null;
    this.carryFish = null;
    this.carryFishSpecies = null;
    this.lifetime = 0;
    this.size = 30;
    this.speed = 4.5;
    this.flapPhase = 0;
    this.flapMode = 'gliding';            // 'gliding' | 'flapping' | 'tucked'
    this.flapModeTimer = floor(random(60, 200));
    this.screeched = false;
  }

  _pickTarget() {
    let candidates = [];
    for (let b of bass) {
      if (!b.hooked && b.z < 0.35) candidates.push(b);
    }
    for (let f of panfish) {
      if (!f.hooked && f.z < 0.18) candidates.push(f);
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) =>
      Math.hypot(a.pos.x - this.pos.x, a.pos.y - this.pos.y) -
      Math.hypot(b.pos.x - this.pos.x, b.pos.y - this.pos.y));
    return candidates[Math.min(floor(random(2)), candidates.length - 1)];
  }

  update() {
    this.lifetime++;
    this.flapPhase += 0.31;     // ~3 beats per second during a flap burst

    // Wing mode: tucked while diving, continuous flapping while climbing,
    // and a glide/flap-burst cycle otherwise so the eagle reads as soaring.
    if (this.state === 'diving') {
      this.flapMode = 'tucked';
    } else if (this.state === 'rising') {
      this.flapMode = 'flapping';
    } else {
      this.flapModeTimer--;
      if (this.flapModeTimer <= 0) {
        if (this.flapMode === 'gliding') {
          this.flapMode = 'flapping';
          this.flapModeTimer = 60;          // ~3 wing beats
          this.flapPhase = 0;
        } else {
          this.flapMode = 'gliding';
          this.flapModeTimer = floor(random(120, 280));  // 2-4.5s glide
        }
      }
    }

    if (this.state === 'soaring') {
      this.altitude = lerp(this.altitude, 0.85, 0.02);
      if (!this.target) this.target = this._pickTarget();
      if (this.target) {
        let dx = this.target.pos.x - this.pos.x;
        let dy = this.target.pos.y - this.pos.y;
        let d = Math.hypot(dx, dy);
        this.angle = Math.atan2(dy, dx);
        if (d < 90) this.state = 'diving';
        else {
          this.pos.x += (dx / d) * this.speed;
          this.pos.y += (dy / d) * this.speed;
        }
      } else {
        this.pos.x += Math.cos(this.angle) * this.speed;
        this.pos.y += Math.sin(this.angle) * this.speed;
        if (this.lifetime > 480) this.state = 'leaving';
      }
    } else if (this.state === 'diving') {
      if (!this.screeched) { playSound('eagle', { volume: 0.7 }); this.screeched = true; }
      this.altitude = lerp(this.altitude, 0.05, 0.12);
      if (!this.target || this.target.hooked || (panfish.indexOf(this.target) < 0 && bass.indexOf(this.target) < 0)) {
        this.state = 'rising';
      } else {
        let dx = this.target.pos.x - this.pos.x;
        let dy = this.target.pos.y - this.pos.y;
        let d = Math.hypot(dx, dy);
        this.angle = Math.atan2(dy, dx);
        if (d < 12) {
          this.carryFish = this.target;
          this.carryFishSpecies = this.target.species;
          let idx = panfish.indexOf(this.target);
          if (idx >= 0) panfish.splice(idx, 1);
          else {
            let bidx = bass.indexOf(this.target);
            if (bidx >= 0) bass.splice(bidx, 1);
          }
          this.target = null;
          ripples.push(new Ripple(this.pos.x, this.pos.y, 44));
          ripples.push(new Ripple(this.pos.x, this.pos.y, 22));
          for (let i = 0; i < 8; i++) bubbles.push(new Bubble(this.pos.x, this.pos.y));
          playSound('splash', { volume: 0.85 });
          this.state = 'rising';
        } else {
          this.pos.x += (dx / d) * this.speed * 1.6;
          this.pos.y += (dy / d) * this.speed * 1.6;
        }
      }
    } else if (this.state === 'rising') {
      this.altitude = lerp(this.altitude, 1.0, 0.05);
      this.pos.x += Math.cos(this.angle) * this.speed;
      this.pos.y += Math.sin(this.angle) * this.speed;
      if (this.altitude > 0.85) this.state = 'leaving';
    } else if (this.state === 'leaving') {
      this.pos.x += Math.cos(this.angle) * this.speed;
      this.pos.y += Math.sin(this.angle) * this.speed;
      if (this.pos.x < -200 || this.pos.x > WORLD_W + 200 ||
          this.pos.y < -200 || this.pos.y > WORLD_H + 200) {
        this.state = 'done';
      }
    }
  }

  drawShadow() {
    if (this.state === 'done') return;
    let off = this.altitude * 28;
    let alpha = 90 * (1 - this.altitude * 0.55);
    let sz = this.size * 0.55 * (1.5 - this.altitude * 0.5);
    noStroke();
    fill(0, 0, 0, alpha);
    ellipse(this.pos.x + off * 0.5, this.pos.y + off * 0.7, sz, sz * 0.45);
  }

  draw() {
    if (this.state === 'done') return;
    push();
    translate(this.pos.x, this.pos.y);
    rotate(this.angle);
    // Drawn at 0.55 x simulation size so the bird is in scale with the kayak.
    let s = this.size * 0.55 * (1.4 - this.altitude * 0.5);
    // sin(phase) is the beat — positive = downstroke (wing flat, broad
    // from above), negative = upstroke (wing tilted up, narrower).
    let beat = (this.flapMode === 'flapping') ? Math.sin(this.flapPhase) : 0;
    let tuck = (this.flapMode === 'tucked') ? 0.55 : 1.0;   // diving stoop
    let wingSpan  = s * (3.2 + beat * 0.30) * tuck;
    let wingDepth = s * (1.05 + beat * 0.40) * tuck;

    noStroke();
    fill(38, 28, 22);
    // Left wing — curved leading and trailing edges so it reads as a glide,
    // tapering smoothly to a rounded tip rather than a sharp point.
    beginShape();
    vertex( s * 0.25, -s * 0.20);                       // wing root (leading)
    quadraticVertex(-s * 0.10, -wingDepth * 0.85,
                    -wingSpan * 0.50, -wingDepth * 0.55); // tip
    quadraticVertex(-s * 0.40, -wingDepth * 0.20,
                    -s * 0.10,  0);                       // wing root (trailing)
    endShape(CLOSE);
    // Right wing — mirrored
    beginShape();
    vertex( s * 0.25,  s * 0.20);
    quadraticVertex(-s * 0.10,  wingDepth * 0.85,
                    -wingSpan * 0.50,  wingDepth * 0.55);
    quadraticVertex(-s * 0.40,  wingDepth * 0.20,
                    -s * 0.10,  0);
    endShape(CLOSE);
    // Feathered highlight band along the leading edge
    fill(85, 65, 45);
    beginShape();
    vertex( s * 0.22, -s * 0.18);
    quadraticVertex(-s * 0.05, -wingDepth * 0.55,
                    -wingSpan * 0.35, -wingDepth * 0.42);
    quadraticVertex(-s * 0.05, -wingDepth * 0.25,
                    s * 0.20, -s * 0.10);
    endShape(CLOSE);
    beginShape();
    vertex( s * 0.22,  s * 0.18);
    quadraticVertex(-s * 0.05,  wingDepth * 0.55,
                    -wingSpan * 0.35,  wingDepth * 0.42);
    quadraticVertex(-s * 0.05,  wingDepth * 0.25,
                    s * 0.20,  s * 0.10);
    endShape(CLOSE);
    // Wingtip "fingers" — a few separated dark feathers at each tip so the
    // outline reads as primaries fanned out, not a hard point.
    fill(28, 20, 16);
    for (let i = 0; i < 4; i++) {
      let t = i / 3;
      let tipX = lerp(-wingSpan * 0.42, -wingSpan * 0.55, t);
      let tipY = lerp(-wingDepth * 0.32, -wingDepth * 0.62, t);
      ellipse(tipX, tipY, s * 0.18, s * 0.07);
      ellipse(tipX, -tipY, s * 0.18, s * 0.07);
    }

    fill(38, 28, 22);
    ellipse(0, 0, s * 1.3, s * 0.55);

    fill(248, 245, 235);
    ellipse(s * 0.55, 0, s * 0.45, s * 0.38);
    fill(225, 175, 50);
    triangle(s * 0.78, 0, s * 0.94, -s * 0.06, s * 0.94, s * 0.06);
    fill(20, 18, 14);
    ellipse(s * 0.65, -s * 0.06, s * 0.06);

    fill(248, 245, 235);
    triangle(-s * 0.65, 0, -s * 1.05, -s * 0.18, -s * 1.05, s * 0.18);

    if (this.carryFish && (this.state === 'rising' || this.state === 'leaving')) {
      fill(45, 55, 40);
      ellipse(-s * 0.05, s * 0.35, s * 0.7, s * 0.28);
      fill(35, 45, 32);
      triangle(-s * 0.4, s * 0.35, -s * 0.6, s * 0.17, -s * 0.6, s * 0.53);
      stroke(220, 175, 50, 230);
      strokeWeight(1);
      line(0, s * 0.1, -s * 0.05, s * 0.3);
      line(s * 0.05, s * 0.1, s * 0.0, s * 0.3);
      noStroke();
    }
    pop();
  }
}

// Where a rod points, for drawing a kayak at (px, py) facing `heading`.
// (dx, dy) is the unit direction in world space; k and stroke are described
// at Art.rodPose. Returns the pose for Art.kayak plus the rod tip in world
// space, which is where the fly line starts.
function rodPoseFor(px, py, heading, dx, dy, k, stroke, bend) {
  const s = 22, c = Math.cos(heading), sn = Math.sin(heading);
  const ax = dx * c + dy * sn, ay = -dx * sn + dy * c;        // into the kayak's frame
  const p = Art.rodPose(s, ax, ay, k, stroke);
  return {
    ax, ay, k, stroke, bend: bend || 0,
    tipX: px + p.tx * c - p.ty * sn,
    tipY: py + p.tx * sn + p.ty * c,
  };
}
// The casting shoulder in world space — rods aim from here.
function castShoulder(px, py, heading) {
  const s = 22, c = Math.cos(heading), sn = Math.sin(heading);
  return { x: px - 0.02 * s * c - 0.2 * s * sn, y: py - 0.02 * s * sn + 0.2 * s * c };
}

// ---------- FLY CAST ----------
// Fly fishing: hold the mouse to begin false-casting. The fly line whips
// back and forth above the water, growing further with each cycle.
// Release to "shoot" the line forward — distance is determined by how long
// the line has grown during false casts. Click again later to reel in.
class FlyCast {
  constructor() {
    this.flyType = selectedFly;            // capture player's choice at cast time
    this.pattern = activePattern(selectedFly);   // specific pattern at cast time
    this.cfg = FLY_CONFIG[this.flyType];
    this.state = 'aerial';
    // 'aerial' | 'delivering' | 'fishing' | 'hooked' | 'reeling' | 'done'
    this.aerialPhase = 0;
    this.lineLength = 70;
    this.maxLineLength = MAX_CAST_RANGE;
    this.lastHalfCycle = 0;
    this.flyX = 0; this.flyY = 0;
    this.startX = 0; this.startY = 0;
    this.targetX = 0; this.targetY = 0;
    this.flightT = 0;
    this.flightDuration = 0;
    this.driftSeed = random(1000);
    this.hookedFish = null;
    this.fightT = 0;
    this.reeling = false;
    this.tension = 0;
    this.fishStamina = 1;
    this.runTimer = 0;
    this.runCooldown = 0;
    this.runDir = { x: 0, y: 0 };
    this.slackTimer = 0;
    // ---- TIMING METER (Dredge-style release rhythm) ----
    // A cursor slides back and forth along a bar. Releasing the mouse while
    // the cursor is in the green sweet spot = perfect cast. Off-spot =
    // accuracy falls off (cast lands wide of the aim point) and the spook
    // radius grows. Speeds up each frame so you can't just hover indefinitely.
    this.timingPhase = 0;            // 0..1 — cursor position on bar
    this.timingDir = 1;              // +1 right, -1 left
    this.timingSpeed = 0.018;        // per-frame, grows with fightT
    this.sweetCenter = 0.50;
    this.sweetWidth  = 0.22;         // ±11% around center
    this.castQuality = 0;            // 1 = perfect, 0 = miss; set on release
    this.qualityLabel = null;        // 'PERFECT' | 'GOOD' | 'MISS' | null
    this.qualityLabelAt = 0;
  }

  _rodTip() {
    return {
      x: player.pos.x + Math.cos(player.heading) * player.size * 0.9,
      y: player.pos.y + Math.sin(player.heading) * player.size * 0.9,
    };
  }

  // Where the rod is pointing this frame. Drawing only: bites, the line
  // tether and reeling in still measure from _rodTip().
  //   false cast  — swings forward and back along the aim line, a beat
  //                 ahead of the fly line it is throwing
  //   delivery    — follows through toward the target and drops
  //   fishing     — points down the line at the fly
  //   fish on     — held high and loaded, tip shaking with the tension
  rodPose() {
    if (this._poseFrame === frameCount && this._pose) return this._pose;
    const px = player.pos.x, py = player.pos.y, h = player.heading, s = player.size;
    const sh = castShoulder(px, py, h);
    let dx, dy, k, stroke = 0.3, bend = 0;
    if (this.state === 'aerial') {
      const aim = this._aimDir();
      const swing = Math.sin(this.aerialPhase + 0.55);
      dx = aim.x; dy = aim.y;
      k = 0.15 + 0.75 * swing;
      stroke = swing;
    } else {
      const toTarget = this.state === 'delivering';
      dx = (toTarget ? this.targetX : this.flyX) - sh.x;
      dy = (toTarget ? this.targetY : this.flyY) - sh.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
      const reach = d / s;                 // a close fly means a lifted rod
      if (toTarget) {
        const t = constrain(this.flightT / (this.flightDuration || 1), 0, 1);
        k = Math.min(lerp(0.9, 1.5, t), reach * 0.6);
        stroke = 1 - t * 0.6;
      } else if (this.state === 'hooked') {
        const load = Math.min(1, this.tension);
        k = Math.min(1.1, reach * 0.5);
        bend = 0.05 * load + Math.sin(frameCount * 0.5) * 0.035 * load;
        stroke = this.reeling ? -0.35 : 0.15;
      } else {
        k = Math.min(1.5, reach * 0.6);
      }
    }
    // Ease between poses so the rod never snaps from one state to the next.
    const prev = this._poseRaw;
    if (prev) {
      const e = 0.4;
      dx = lerp(prev.dx, dx, e); dy = lerp(prev.dy, dy, e);
      const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
      k = lerp(prev.k, k, e); stroke = lerp(prev.stroke, stroke, e);
    }
    this._poseRaw = { dx, dy, k, stroke };
    this._pose = rodPoseFor(px, py, h, dx, dy, k, stroke, bend);
    this._poseFrame = frameCount;
    return this._pose;
  }

  _aimDir() {
    // direction from rod to mouse (in world coords)
    let r = this._rodTip();
    let mwx = mouseX / zoom + cam.x;
    let mwy = mouseY / zoom + cam.y;
    let dx = mwx - r.x, dy = mwy - r.y;
    let m = Math.hypot(dx, dy) || 1;
    return { x: dx / m, y: dy / m, dist: m, mwx, mwy };
  }

  update() {
    let r = this._rodTip();

    if (this.state === 'aerial') {
      // Alternating false casts — line tip swings between forward and backward.
      const SWING_SPEED = 0.085;
      this.aerialPhase += SWING_SPEED;
      let halfCycle = Math.floor(this.aerialPhase / Math.PI);
      if (halfCycle > this.lastHalfCycle) {
        this.lineLength = Math.min(this.lineLength + 55, this.maxLineLength);
        this.lastHalfCycle = halfCycle;
      }
      let aim = this._aimDir();
      let extend = Math.sin(this.aerialPhase);
      this.flyX = r.x + aim.x * this.lineLength * extend;
      this.flyY = r.y + aim.y * this.lineLength * extend;

      // Timing rhythm — cursor slides back and forth on the meter and
      // speeds up as the cast loads. The longer you false-cast, the harder
      // the timing window to nail. Forces a decision: deliver early in
      // the sweet rhythm, or build line length but risk missing the spot.
      this.timingPhase += this.timingDir * this.timingSpeed;
      if (this.timingPhase >= 1) { this.timingPhase = 1; this.timingDir = -1; }
      if (this.timingPhase <= 0) { this.timingPhase = 0; this.timingDir = 1; }
      this.timingSpeed = Math.min(0.06, 0.018 + this.aerialPhase * 0.001);
    } else if (this.state === 'delivering') {
      this.flightT += (deltaTime || 16) / 1000;
      let t = constrain(this.flightT / this.flightDuration, 0, 1);
      let eased = 1 - Math.pow(1 - t, 2);
      this.flyX = lerp(this.startX, this.targetX, eased);
      this.flyY = lerp(this.startY, this.targetY, eased);
      this.airHeight = Math.sin(t * Math.PI);
      if (t >= 1) {
        this.state = 'fishing';
        this.airHeight = 0;
        ripples.push(new Ripple(this.flyX, this.flyY, 14));
        playSound('splash', { volume: 0.7 });
        this._spookNearbyFish();
      }
    } else if (this.state === 'fishing') {
      // Fly drifts a touch on the water surface (subtle noise wander)
      let n1 = noise(this.flyX * 0.005, this.flyY * 0.005, frameCount * 0.005 + this.driftSeed);
      let n2 = noise(this.flyX * 0.005 + 50, this.flyY * 0.005 + 50, frameCount * 0.005 + this.driftSeed);
      this.flyX += (n1 - 0.5) * 0.4;
      this.flyY += (n2 - 0.5) * 0.4;

      // Wind drift on the water — fly skitters downwind
      this.flyX += wind.x * 0.22;
      this.flyY += wind.y * 0.22;
      // On a river the current carries the fly downstream — quick through
      // the riffles, slow across a pool. The tether below turns that into
      // a swing once the line comes tight.
      if (lake.flowAt) {
        const f = lake.flowAt(this.flyX, this.flyY);
        this.flyX += f.x * f.speed * 0.55;
        this.flyY += f.y * f.speed * 0.55;
      }

      // Line tether — if the kayak has paddled past the line length, the
      // line pulls the fly along. Drags surface ripples too.
      let r = this._rodTip();
      let dx = this.flyX - r.x, dy = this.flyY - r.y;
      let d = Math.hypot(dx, dy);
      if (d > this.lineLength) {
        let pull = d - this.lineLength;
        this.flyX -= (dx / d) * pull;
        this.flyY -= (dy / d) * pull;
        // small drag ripple every so often
        if (frameCount % 8 === 0) ripples.push(new Ripple(this.flyX, this.flyY, 9));
      }

      // bite check — find a catchable fish near the fly
      let prey = this._findBitingFish();
      if (prey) this._setHook(prey);
    } else if (this.state === 'hooked') {
      // ---- FIGHT ----
      // Player holds reel button (mouse / cast button) to apply tension.
      // Reeling drains the fish's stamina and pulls the fly toward the rod;
      // however, while a fish is RUNNING, tension climbs fast and can snap
      // the line. Letting go during a run safely lets out line.
      this.fightT++;
      let r = this._rodTip();
      let toX = r.x - this.flyX, toY = r.y - this.flyY;
      let dToRod = Math.hypot(toX, toY) || 1;

      // -- Run trigger --
      if (this.runTimer === 0 && this.runCooldown === 0) {
        // Lower base rate — average ~6-8s between runs at full stamina.
        let runChance = 0.001 + this.fishStamina * 0.004;
        if (Math.random() < runChance) {
          this.runTimer = 40 + Math.floor(Math.random() * 70);
          let perpX = -toY / dToRod, perpY = toX / dToRod;
          let side = Math.random() < 0.5 ? -1 : 1;
          this.runDir.x = -toX / dToRod * 0.7 + perpX * side * 0.7;
          this.runDir.y = -toY / dToRod * 0.7 + perpY * side * 0.7;
          let m = Math.hypot(this.runDir.x, this.runDir.y) || 1;
          this.runDir.x /= m; this.runDir.y /= m;
        }
      }

      // -- Update tension and fly position --
      let isRunning = this.runTimer > 0;
      let runStrength = isRunning ? (1.4 + this.fishStamina * 1.0) : 0;

      let reelSpeed = this.reeling ? Math.max(1.5 - runStrength * 0.6, 0.4) : 0;

      let netX = (toX / dToRod) * reelSpeed + this.runDir.x * runStrength;
      let netY = (toY / dToRod) * reelSpeed + this.runDir.y * runStrength;
      this.flyX += netX;
      this.flyY += netY;

      // Keep the fly (and the hooked fish that's puppeted to it) inside the
      // lake. If a run pushes the fly toward land, push it back along the
      // inward normal and bleed the outward velocity component so it doesn't
      // beach itself against the shoreline.
      let inAmt = lake.insideAmount(this.flyX, this.flyY);
      if (inAmt < 8) {
        let inward = lake.inwardNormal(this.flyX, this.flyY);
        let push = Math.max(0, 8 - inAmt);
        this.flyX += inward.x * push;
        this.flyY += inward.y * push;
        // damp the run vector against the shore — the fish "turns" along the bank
        let dotR = this.runDir.x * inward.x + this.runDir.y * inward.y;
        if (dotR < 0) {
          this.runDir.x -= inward.x * dotR;
          this.runDir.y -= inward.y * dotR;
          let m = Math.hypot(this.runDir.x, this.runDir.y);
          if (m > 0) { this.runDir.x /= m; this.runDir.y /= m; }
        }
      }

      // tension dynamics:
      //   calm reeling   → tension settles around 0.4 (safe steady-state) and
      //                    drains the fish's stamina
      //   reeling on run → tension climbs fast and can break the line
      //   not reeling    → tension decays toward zero
      if (this.reeling) {
        if (isRunning) {
          this.tension += 0.013 + this.fishStamina * 0.006;
        } else {
          this.tension = lerp(this.tension, 0.42, 0.06);   // approach steady
          this.fishStamina = Math.max(0, this.fishStamina - 0.0028);
        }
      } else {
        this.tension *= 0.92;
      }
      this.tension = Math.min(this.tension, 1.4);

      if (this.runTimer > 0) this.runTimer--;
      else if (this.runCooldown > 0) this.runCooldown--;
      if (this.runTimer === 0 && this.runDir.x !== 0) {
        this.runDir.x = 0; this.runDir.y = 0;
        this.runCooldown = 60 + Math.floor(Math.random() * 100);
      }

      // -- Resolution checks --
      if (this.tension >= 1.0) {
        this._onLineSnap();
        return;
      }
      // Hook slip — if the line stays slack the fish throws the hook.
      // A live fish needs constant pressure; failing to play it means losing it.
      if (this.tension < 0.06) this.slackTimer++;
      else this.slackTimer = Math.max(0, this.slackTimer - 2);
      if (this.slackTimer > 105) {
        this._onHookSlip();
        return;
      }
      let dToRodNew = Math.hypot(r.x - this.flyX, r.y - this.flyY);
      // landed: fish is close AND played out (mostly tired)
      if (dToRodNew < 24 && this.fishStamina < 0.55) {
        this._onCatch();
        return;
      }
      // stay within cast range — fish can't tow the line beyond a max
      if (dToRodNew > MAX_CAST_RANGE * 1.1) {
        // fish has run too far — adds tension and clamps position
        let f = (MAX_CAST_RANGE * 1.1) / dToRodNew;
        this.flyX = r.x - (r.x - this.flyX) * f;
        this.flyY = r.y - (r.y - this.flyY) * f;
        this.tension += 0.015;
      }

      // puppet the hooked fish to the fly
      if (this.hookedFish) {
        this.hookedFish.pos.x = this.flyX;
        this.hookedFish.pos.y = this.flyY;
        if (this.hookedFish.vel) this.hookedFish.vel.set(0, 0);
        if ('z' in this.hookedFish) this.hookedFish.z = 0.05;
      }

      // surface commotion — bigger ripple while fish is running
      let rippleRate = isRunning ? 6 : 14;
      if (frameCount % rippleRate === 0) {
        ripples.push(new Ripple(this.flyX, this.flyY, isRunning ? 18 : 12));
      }
    } else if (this.state === 'reeling') {
      let dx = player.pos.x - this.flyX;
      let dy = player.pos.y - this.flyY;
      let d = Math.hypot(dx, dy);
      if (d < 14) {
        this.state = 'done';
      } else {
        this.flyX += (dx / d) * 4.2;
        this.flyY += (dy / d) * 4.2;
        if (frameCount % 8 === 0) ripples.push(new Ripple(this.flyX, this.flyY, 10));
      }
    }
  }

  // Called when the user releases the mouse — shoot the line forward.
  release() {
    if (this.state !== 'aerial') return;
    playSound('cast_release');
    let r = this._rodTip();
    let aim = this._aimDir();

    // ---- TIMING QUALITY ----
    // Distance from the sweet-spot center as a fraction of half-window.
    let dFromSweet = Math.abs(this.timingPhase - this.sweetCenter);
    let halfWidth = this.sweetWidth / 2;
    let q;
    if (dFromSweet <= halfWidth) {
      q = 1 - dFromSweet / halfWidth;          // 0.6..1.0 — perfect band
      this.qualityLabel = q > 0.6 ? 'PERFECT' : 'GOOD';
    } else {
      let over = dFromSweet - halfWidth;       // 0..0.5
      q = Math.max(0, 1 - over * 2.4);         // 0..~0.7 — falls off fast
      this.qualityLabel = q > 0.3 ? 'OK' : 'WIDE';
    }
    this.castQuality = q;
    this.qualityLabelAt = frameCount;

    let castDist = Math.min(this.lineLength, aim.dist);
    // weak quality shortens the cast a touch — line dumps short
    castDist *= (0.65 + q * 0.35);
    if (castDist < 60) {
      this.state = 'done';
      return;
    }

    // Accuracy error — wide casts land perpendicular to the aim axis. Up to
    // ~25% of the cast distance off-line at quality=0.
    let perpX = -aim.y, perpY = aim.x;
    let err = (1 - q) * castDist * 0.25 * (random() < 0.5 ? -1 : 1);

    this.startX = this.flyX;
    this.startY = this.flyY;
    this.targetX = r.x + aim.x * castDist + perpX * err;
    this.targetY = r.y + aim.y * castDist + perpY * err;
    // Don't allow landing on land — pull the target back into water
    let attempts = 0;
    while (!lake.contains(this.targetX, this.targetY, 4) && attempts++ < 30) {
      let inward = lake.inwardNormal(this.targetX, this.targetY);
      this.targetX += inward.x * 6;
      this.targetY += inward.y * 6;
    }
    this.flightT = 0;
    this.flightDuration = constrain(0.25 + castDist / 700, 0.3, 0.9);
    this.state = 'delivering';
  }

  startReel() {
    if (this.state === 'fishing') this.state = 'reeling';
  }

  _spookNearbyFish() {
    if (this.flyType !== 'woolyBugger') return;
    // Cast quality modulates the spook radius. A perfect timing release lands
    // the fly softly enough that even spooky fish only react in a small area.
    // A wide cast slaps the water and scares everything in a much wider ring.
    let radius = lerp(48, 14, this.castQuality);     // miss=48px, perfect=14px
    const SPOOK_FRAMES = 240;
    let x = this.flyX, y = this.flyY;
    let spook = (f) => {
      if (!SPECIES[f.species]?.spooky) return;
      let d2 = (f.pos.x - x) ** 2 + (f.pos.y - y) ** 2;
      if (d2 < radius * radius) {
        f.spookedUntil = frameCount + SPOOK_FRAMES;
        f.spookFromX = x;
        f.spookFromY = y;
        if (random() < 0.6) ripples.push(new Ripple(f.pos.x, f.pos.y, 10));
      }
    };
    for (let f of panfish) { if (!f.dead && !f.hooked) spook(f); }
    for (let b of bass)    { if (!b.hooked) spook(b); }
  }

  _findBitingFish() {
    let cfg = this.cfg;
    // Hatch bonus: only applies when the fly lands INSIDE the hatch zone
    // AND we're throwing the matching fly. Player has to find the rising
    // bugs and put the fly in the right water.
    let inHatch = false;
    // Pattern that the cast was thrown with — checked against the hatch's
    // matching patterns for an EXTRA bonus on top of the category match.
    const castPattern = this.pattern || activePattern(this.flyType);
    let patternMatch = false;
    if (currentHatch && currentHatch.fly === this.flyType) {
      const dx = this.flyX - currentHatch.x;
      const dy = this.flyY - currentHatch.y;
      if (dx * dx + dy * dy <= currentHatch.r * currentHatch.r) {
        inHatch = true;
        if (castPattern && castPattern.hatches && castPattern.hatches.includes(currentHatch.id)) {
          patternMatch = true;
        }
      }
    }
    // Right category in the right water = base hatch bonus; SPECIFIC pattern
    // match (e.g., Elk Hair Caddis during a Caddis Hatch) doubles it.
    const hatchBonus = inHatch ? currentHatch.bonusBiteRange * (patternMatch ? 2 : 1) : 0;
    let bestD = cfg.biteRange + hatchBonus;
    let best = null;
    // What does THIS fly catch? Pattern-specific customCatches (e.g.,
    // Adams is restricted to bluegill + pumpkinseed only) override the
    // level-wide list for this fly type. Other patterns inherit the
    // broader level table.
    const lvlCatches = lvl().catches[this.flyType] || [];
    const baseCatches = (castPattern && castPattern.customCatches) || lvlCatches;
    let canCatch = Object.create(null);
    for (let sp of baseCatches) canCatch[sp] = true;
    // When the fly is in the hatch zone, additional species key on it —
    // but only if the pattern isn't artificially restricted (Adams stays
    // a bluegill/pumpkinseed-only fly even in a hatch).
    if (inHatch && !(castPattern && castPattern.customCatches)) {
      for (let sp of currentHatch.bonusSpecies) canCatch[sp] = true;
    }
    let spookedNow = (f) => f.spookedUntil && frameCount < f.spookedUntil;
    for (let f of panfish) {
      if (f.dead || f.hooked || spookedNow(f)) continue;
      if (!canCatch[f.species]) continue;
      let d = Math.hypot(f.pos.x - this.flyX, f.pos.y - this.flyY);
      if (d < bestD) { bestD = d; best = f; }
    }
    for (let b of bass) {
      if (b.hooked || spookedNow(b)) continue;
      if (!canCatch[b.species]) continue;
      let d = Math.hypot(b.pos.x - this.flyX, b.pos.y - this.flyY);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  _setHook(fish) {
    this.hookedFish = fish;
    fish.hooked = true;
    this.state = 'hooked';
    this.fightT = 0;
    this.runCooldown = 90;
    ripples.push(new Ripple(this.flyX, this.flyY, 28));
    ripples.push(new Ripple(this.flyX, this.flyY, 14));
    playSound('bite');
    playSound('hookset', { volume: 0.8 });
  }

  _onCatch() {
    if (this.hookedFish) {
      let species = this.hookedFish.species;
      let weight  = this.hookedFish.size || 1;
      catchCount[species] = (catchCount[species] || 0) + 1;
      let reward = (lvl().rewards && lvl().rewards[species]) || REWARDS[species] || 0;
      // Stats: every catch, anywhere, counts toward lifetime totals.
      playerStats.catches_by_species ||= {};
      playerStats.catches_by_species[species] = (playerStats.catches_by_species[species] || 0) + 1;
      playerStats.biggest_catch ||= {};
      if (!playerStats.biggest_catch[species] || weight > playerStats.biggest_catch[species]) {
        playerStats.biggest_catch[species] = Math.round(weight * 10) / 10;
      }
      // In a live derby, points go to the cloud leaderboard instead of cash.
      // Single-player keeps the dollar reward; derby money is paid out at the
      // end based on placement (see showDerbyResults()).
      if (derbyLive && window.MP && MP.currentDerby && MP.currentDerby.status === 'live') {
        MP.recordCatch({ species, weight: Math.round(weight * 10) / 10, points: reward });
        playerStats.derby_catches = (playerStats.derby_catches || 0) + 1;
        playerStats.total_points  = (playerStats.total_points  || 0) + reward;
      } else {
        playerState.money += reward;
      }
      saveProgress();
      lastCatchToast = { species, time: frameCount, money: derbyLive ? 0 : reward, points: derbyLive ? reward : 0 };
      playSound('catch');
      stopLoop('reel_loop');
      let idx = panfish.indexOf(this.hookedFish);
      if (idx >= 0) panfish.splice(idx, 1);
      else {
        let bidx = bass.indexOf(this.hookedFish);
        if (bidx >= 0) bass.splice(bidx, 1);
      }
      this.hookedFish = null;
    }
    this.state = 'done';
  }

  _onLineSnap() {
    if (this.hookedFish) {
      this.hookedFish.hooked = false;
      this.hookedFish = null;
    }
    ripples.push(new Ripple(this.flyX, this.flyY, 22));
    lastMissToast = { reason: 'snap', time: frameCount };
    playSound('snap');
    stopLoop('reel_loop');
    // Fly economy: snap takes the fly with it. Default Adams is infinite
    // so this is a no-op for the starter pattern. Toast shows what was
    // lost + remaining stock.
    const lostPattern = this.pattern;
    if (lostPattern && !lostPattern.isDefault) {
      decFlyStock(lostPattern.id);
      const left = getFlyStock(lostPattern.id);
      const msg  = left > 0
        ? `Snap! Lost 1 ${lostPattern.label} (${left} left)`
        : `Snap! Lost your last ${lostPattern.label}`;
      showSnapToast(msg);
      saveProgress();
      // Empty stock = auto-fallback to Adams so the next cast doesn't try
      // to tie on a pattern the player no longer has.
      if (left === 0) {
        setPattern('fly', 'adams');
        if (selectedFly !== 'fly') trySelectFly('fly');
      }
    }
    this.state = 'done';
  }

  _onHookSlip() {
    // Line went slack too long — the fish shook the hook free.
    if (this.hookedFish) {
      this.hookedFish.hooked = false;
      this.hookedFish = null;
    }
    ripples.push(new Ripple(this.flyX, this.flyY, 16));
    lastMissToast = { reason: 'slip', time: frameCount };
    stopLoop('reel_loop');
    this.state = 'done';
  }

  // Fly line and fly. The meters and the cast-quality call-out are drawn
  // separately by drawHud(), above the tree canopies.
  draw() {
    if (this.state === 'done') return;
    const ctx = drawingContext, pal = lvl().palette;
    // The line leaves the visible rod tip. The simulation tracks the fly
    // from a fixed point on the bow, so while the line is in the air the
    // drawn fly is carried along with the tip; the offset fades out over
    // the delivery so the fly lands exactly where the simulation has it.
    const pose = this.rodPose(), anchor = this._rodTip();
    const r = { x: pose.tipX, y: pose.tipY };
    let carry = 0;
    if (this.state === 'aerial') carry = 1;
    else if (this.state === 'delivering') carry = 1 - constrain(this.flightT / (this.flightDuration || 1), 0, 1);
    const flyX = this.flyX + (r.x - anchor.x) * carry;
    const flyY = this.flyY + (r.y - anchor.y) * carry;
    const dx = flyX - r.x, dy = flyY - r.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;

    // How far the line bows sideways depends on what it is doing: a loaded
    // loop in the air, a slight belly on delivery, a lazy drift on the
    // water, or bar-taut and humming with a fish on.
    let bow, lw, alpha, airborne = false;
    if (this.state === 'aerial') {
      bow = Math.cos(this.aerialPhase) * 26 * (this.lineLength / this.maxLineLength + 0.2);
      lw = 1.2; alpha = 0.95; airborne = true;
    } else if (this.state === 'delivering') {
      bow = (this.airHeight || 0) * 14;
      lw = 1.2; alpha = 0.95; airborne = true;
    } else if (this.state === 'hooked') {
      bow = Math.sin(frameCount * 0.6) * 1.2 * Math.min(1, this.tension);
      lw = 1.0; alpha = 0.92;
    } else {
      bow = Math.sin(frameCount * 0.04 + this.driftSeed) * 3;
      lw = 0.9; alpha = 0.8;
    }
    const mx = (r.x + flyX) / 2 + nx * bow;
    const my = (r.y + flyY) / 2 + ny * bow;
    const trace = (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(r.x + ox * 0.6, r.y + oy * 0.6);
      ctx.quadraticCurveTo(mx + ox, my + oy, flyX + ox, flyY + oy);
      ctx.stroke();
    };

    // Line color comes from the level so it shows on that water. With a fish
    // on it shifts toward red as tension climbs — the same warning the
    // tension bar gives, right where the player is looking.
    let col = pal.flyLine || [236, 228, 150];
    if (this.state === 'hooked') {
      const k = constrain((this.tension - 0.55) / 0.4, 0, 1);
      col = [lerp(col[0], 255, k), lerp(col[1], 84, k), lerp(col[2], 62, k)];
    }
    ctx.save();
    ctx.lineCap = 'round';
    if (airborne) {                       // shadow of the line on the water
      ctx.strokeStyle = 'rgba(0,12,14,0.16)'; ctx.lineWidth = 1.6;
      trace(5, 8);
    }
    ctx.strokeStyle = 'rgba(0,10,12,0.32)'; ctx.lineWidth = lw + 1.3;
    trace(0, 0);
    ctx.strokeStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${alpha})`; ctx.lineWidth = lw;
    trace(0, 0);

    const fx = flyX, fy = flyY, cfg = this.cfg;
    const fc = `rgb(${cfg.flyColor[0]},${cfg.flyColor[1]},${cfg.flyColor[2]})`;
    const lc = `rgba(${cfg.legsColor[0]},${cfg.legsColor[1]},${cfg.legsColor[2]},0.9)`;
    const dot = (x, y, rad) => { ctx.beginPath(); ctx.arc(x, y, rad, 0, TWO_PI); ctx.fill(); };

    if (this.state === 'aerial') {
      // In the air the fly is just a speck at the end of the leader.
      ctx.fillStyle = 'rgba(245,245,232,0.85)';
      dot(fx, fy, 1.4);
    } else {
      const rc = pal.ripple || [220, 240, 255];
      if (this.state !== 'delivering') {
        // The dimple where it sits in the surface film, breathing slowly.
        const breathe = 0.5 + 0.5 * Math.sin(frameCount * 0.06 + this.driftSeed);
        ctx.strokeStyle = `rgba(${rc[0]},${rc[1]},${rc[2]},${0.26 + breathe * 0.16})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.arc(fx, fy, (cfg.sinks ? 4.6 : 3.6) + breathe * 1.4, 0, TWO_PI); ctx.stroke();
      }
      if (this.flyType === 'woolyBugger') {
        // Streamer: a marabou tail pulsing back toward the rod, a fat
        // body, a bead of a head.
        const bx = -dx / len, by = -dy / len;
        ctx.strokeStyle = lc; ctx.lineWidth = 0.7;
        for (let i = 0; i < 5; i++) {
          const wob = Math.sin(frameCount * 0.25 + i * 1.3) * 1.2;
          const spread = (i - 2) * 0.9;
          ctx.beginPath();
          ctx.moveTo(fx + bx * 1.5, fy + by * 1.5);
          ctx.quadraticCurveTo(fx + bx * 5 + nx * (spread + wob), fy + by * 5 + ny * (spread + wob),
            fx + bx * 9 + nx * spread * 1.6, fy + by * 9 + ny * spread * 1.6);
          ctx.stroke();
        }
        ctx.fillStyle = fc;
        ctx.beginPath(); ctx.ellipse(fx, fy, 3, 2, Math.atan2(dy, dx), 0, TWO_PI); ctx.fill();
        ctx.fillStyle = 'rgba(20,16,12,0.9)';
        dot(fx - bx * 2.4, fy - by * 2.4, 1.1);
      } else if (this.flyType === 'nymph') {
        // Nymph: slim segmented body under the film, gold bead up front.
        const bx = -dx / len, by = -dy / len;
        ctx.fillStyle = 'rgba(0,14,18,0.35)';
        dot(fx + 0.8, fy + 1.2, 2.6);
        ctx.fillStyle = fc;
        ctx.beginPath(); ctx.ellipse(fx, fy, 2.6, 1.5, Math.atan2(dy, dx), 0, TWO_PI); ctx.fill();
        ctx.strokeStyle = lc; ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(fx + nx * 1.5, fy + ny * 1.5); ctx.lineTo(fx - nx * 1.5, fy - ny * 1.5);
        ctx.stroke();
        ctx.fillStyle = 'rgb(226,186,84)';
        dot(fx - bx * 2.2, fy - by * 2.2, 1.0);
      } else {
        // Dry fly: a wheel of hackle riding on the surface, pale wing post.
        ctx.strokeStyle = lc; ctx.lineWidth = 0.5;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TWO_PI + this.driftSeed;
          ctx.moveTo(fx + Math.cos(a) * 1, fy + Math.sin(a) * 1);
          ctx.lineTo(fx + Math.cos(a) * 3.4, fy + Math.sin(a) * 3.4);
        }
        ctx.stroke();
        ctx.fillStyle = fc;
        dot(fx, fy, 1.5);
        ctx.fillStyle = 'rgba(245,242,228,0.95)';
        dot(fx - 0.3, fy - 0.4, 0.8);
      }
    }
    ctx.restore();
  }

  // Cast meters above the kayak, plus the PERFECT / GOOD / OK call-out.
  drawHud() {
    if (this.state === 'done') return;
    const ctx = drawingContext, px = player.pos.x, py = player.pos.y;

    if (this.state === 'aerial') {
      const bw = 58, bx = px - bw / 2;
      ctx.save();
      // Line out — how far this cast will carry.
      const pct = constrain((this.lineLength - 70) / (this.maxLineLength - 70), 0, 1);
      ctx.fillStyle = 'rgba(8,18,16,0.72)';
      Art.roundRect(ctx, bx - 1.5, py - 46.5, bw + 3, 8, 4); ctx.fill();
      if (pct > 0.02) {
        const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        g.addColorStop(0, 'rgb(236,170,62)'); g.addColorStop(1, 'rgb(255,226,128)');
        ctx.fillStyle = g;
        Art.roundRect(ctx, bx, py - 45, Math.max(5, bw * pct), 5, 2.5); ctx.fill();
      }
      // Rhythm — release while the marker is inside the green band.
      const by = py - 35, bh = 7;
      ctx.fillStyle = 'rgba(8,18,16,0.72)';
      Art.roundRect(ctx, bx - 1.5, by - 1.5, bw + 3, bh + 3, 5); ctx.fill();
      const sStart = this.sweetCenter - this.sweetWidth / 2;
      const inSweet = Math.abs(this.timingPhase - this.sweetCenter) <= this.sweetWidth / 2;
      ctx.fillStyle = inSweet ? 'rgb(150,240,132)' : 'rgba(110,205,104,0.85)';
      Art.roundRect(ctx, bx + sStart * bw, by, this.sweetWidth * bw, bh, 2.5); ctx.fill();
      const cx = bx + this.timingPhase * bw;
      ctx.fillStyle = 'rgba(0,10,10,0.55)';
      ctx.fillRect(cx - 2, by - 2, 4, bh + 4);
      ctx.fillStyle = 'rgb(255,248,226)';
      ctx.fillRect(cx - 1, by - 2, 2, bh + 4);
      ctx.restore();
    }

    if (this.qualityLabel && frameCount - this.qualityLabelAt < 60) {
      const age = frameCount - this.qualityLabelAt;
      const fade = 1 - age / 60;
      const col = this.qualityLabel === 'PERFECT' ? '255,230,150'
                : this.qualityLabel === 'GOOD'    ? '180,230,170'
                : this.qualityLabel === 'OK'      ? '220,220,200'
                : '255,150,130';
      ctx.save();
      ctx.font = '800 11px -apple-system, system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(6,16,14,${0.7 * fade})`; ctx.lineWidth = 3;
      ctx.strokeText(this.qualityLabel, px, py - 54 - age * 0.4);
      ctx.fillStyle = `rgba(${col},${fade})`;
      ctx.fillText(this.qualityLabel, px, py - 54 - age * 0.4);
      ctx.restore();
    }
  }
}

// ---------- EFFECTS ----------
class Ripple {
  constructor(x, y, maxR = 40) {
    this.x = x; this.y = y; this.r = 2; this.maxR = maxR;
  }
  update() { this.r += 1.2; }
  draw() {
    // A crisp leading ring that thins as it spreads, with a fainter ring
    // following inside it.
    const k = 1 - this.r / this.maxR;
    if (k <= 0) return;
    const c = lvl().palette.ripple || [220, 240, 255];
    noFill();
    stroke(c[0], c[1], c[2], 210 * k);
    strokeWeight(0.6 + k);
    ellipse(this.x, this.y, this.r * 2);
    if (this.r > 6) {
      stroke(c[0], c[1], c[2], 90 * k);
      strokeWeight(0.7);
      ellipse(this.x, this.y, this.r * 1.3);
    }
    noStroke();
  }
  dead() { return this.r > this.maxR; }
}

class Bubble {
  constructor(x, y) {
    this.x = x + random(-4, 4);
    this.y = y + random(-4, 4);
    this.r = random(1.5, 3.5);
    this.vy = random(-0.6, -0.2);
    this.life = 60;
  }
  update() { this.y += this.vy; this.life--; }
  draw() {
    const c = lvl().palette.bubble || [220, 240, 255];
    const a = Math.min(255, this.life * 3);
    fill(c[0], c[1], c[2], a * 0.12);
    stroke(c[0], c[1], c[2], a);
    strokeWeight(0.8);
    ellipse(this.x, this.y, this.r * 2);
    noStroke();
    fill(255, 255, 255, a * 0.7);          // glint
    ellipse(this.x - this.r * 0.3, this.y - this.r * 0.35, this.r * 0.5);
  }
  dead() { return this.life <= 0; }
}

function mousePressed() {
  if (menuOpen) return;
  unlockAudio();
  if (cast && cast.state === 'hooked') {
    cast.reeling = true;
    startLoop('reel_loop', { volume: 0.5 });
    return;
  }
  if (cast && cast.state === 'fishing') {
    cast.startReel();
    return;
  }
  if (cast && cast.state !== 'done') return;
  cast = new FlyCast();
  playSound('cast_start');
}

function mouseReleased() {
  if (menuOpen) return;
  if (cast && cast.state === 'aerial') cast.release();
  if (cast && cast.state === 'hooked') {
    cast.reeling = false;
    stopLoop('reel_loop');
  }
}

// ============================================================================
// Multiplayer / derby UI wiring (Phase 3)
// ----------------------------------------------------------------------------
// Opt-in: if multiplayer.js failed to connect, the modal still opens but
// actions error out — single-player play is unaffected.
// ============================================================================

let derbyLive = false;          // true once the host has started a derby

function wireDerbyUI() {
  if (!window.MP) return;
  const $ = (id) => document.getElementById(id);
  const modal = $('derby');
  if (!modal) return;

  const openModal  = () => { modal.classList.remove('hidden'); refreshDerbyView(); };
  const closeModal = () => modal.classList.add('hidden');

  $('derby-button')?.addEventListener('click', openModal);
  $('derby-close-x')?.addEventListener('click', closeModal);

  // Tabs ----------------------------------------------------------------
  const tabs  = modal.querySelectorAll('.derby-tab');
  const panes = modal.querySelectorAll('.derby-pane');
  let browseUnsub = null;
  let browseRefreshDebounce = null;
  let browsePoll = null;
  async function startBrowseWatch() {
    if (!browseUnsub) {
      // Realtime catches new lobbies appearing instantly. Debounced because
      // a single host action can trigger a burst (insert + roster upsert).
      browseUnsub = await MP.watchOpenDerbies(() => {
        clearTimeout(browseRefreshDebounce);
        browseRefreshDebounce = setTimeout(refreshBrowseList, 250);
      });
    }
    // Safety-net poll for events realtime can drop (notably DELETE without
    // replica-identity-full): refresh every 5s while Browse is open.
    if (!browsePoll) browsePoll = setInterval(refreshBrowseList, 5000);
  }
  async function stopBrowseWatch() {
    if (browsePoll) { clearInterval(browsePoll); browsePoll = null; }
    if (browseUnsub) { const u = browseUnsub; browseUnsub = null; try { await u(); } catch {} }
  }
  function showPane(name) {
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    panes.forEach(p => p.hidden = (p.dataset.pane !== name));
    if (name === 'browse') { refreshBrowseList(); startBrowseWatch(); }
    else stopBrowseWatch();
  }
  tabs.forEach(t => t.addEventListener('click', () => {
    if (MP.currentDerby) return;        // can't tab away while in a lobby
    showPane(t.dataset.tab);
  }));

  // Stop watching when the modal closes (saves the realtime channel)
  $('derby-close-x')?.addEventListener('click', stopBrowseWatch);

  // Name field ----------------------------------------------------------
  const nameInput = $('derby-name');
  if (nameInput) {
    nameInput.value = MP.getPlayerName();
    nameInput.addEventListener('change', () => MP.setPlayerName(nameInput.value));
  }

  // Host ----------------------------------------------------------------
  $('derby-host-create')?.addEventListener('click', async () => {
    const btn = $('derby-host-create');
    btn.disabled = true; btn.textContent = 'Creating…';
    try {
      await MP.createDerby({
        level:    $('derby-host-level').value,
        duration: parseInt($('derby-host-duration').value, 10),
        isPublic: $('derby-host-public').value === 'true',
      });
      showPane('lobby');
    } catch (e) {
      alert('Could not create derby: ' + (e.message || e));
    } finally {
      btn.disabled = false; btn.textContent = 'Create Derby';
    }
  });

  // Join by pin ---------------------------------------------------------
  $('derby-join-go')?.addEventListener('click', async () => {
    const pin = $('derby-join-pin').value;
    const err = $('derby-join-err');
    err.textContent = '';
    try { await MP.joinDerbyByPin(pin); showPane('lobby'); }
    catch (e) { err.textContent = e.message || String(e); }
  });

  // Browse --------------------------------------------------------------
  $('derby-browse-refresh')?.addEventListener('click', refreshBrowseList);

  async function refreshBrowseList() {
    const list = $('derby-browse-list');
    list.innerHTML = '<div class="empty">Loading…</div>';
    try {
      const rows = await MP.listOpenDerbies();
      if (!rows.length) {
        list.innerHTML = '<div class="empty">No open derbies — host one!</div>';
        return;
      }
      list.innerHTML = rows.map(r => {
        const n    = (r.derby_players || []).length;
        const lake = (LEVELS[r.level] && LEVELS[r.level].name) || 'Bass Lake';
        const mins = Math.round(r.duration_secs / 60);
        return `<div class="derby-list-item">
          <div>
            <div><b>${escapeHtml(r.pin)}</b> · ${lake}</div>
            <div class="meta">${mins} min · ${n} angler${n === 1 ? '' : 's'}</div>
          </div>
          <button data-id="${r.id}">Join</button>
        </div>`;
      }).join('');
      list.querySelectorAll('button[data-id]').forEach(b => {
        b.addEventListener('click', async () => {
          try { await MP.joinDerbyById(b.dataset.id); showPane('lobby'); }
          catch (e) { alert('Could not join: ' + (e.message || e)); }
        });
      });
    } catch (e) {
      list.innerHTML = '<div class="empty">Error: ' + escapeHtml(e.message || String(e)) + '</div>';
    }
  }

  // Lobby actions -------------------------------------------------------
  $('derby-leave')?.addEventListener('click', async () => {
    await MP.leaveDerby();
    derbyLive = false;
    document.body.classList.remove('derby-live');
    showPane('host');
  });

  $('derby-start')?.addEventListener('click', async () => {
    const btn = $('derby-start');
    btn.disabled = true; btn.textContent = 'Starting…';
    try { await MP.startDerby(); }
    catch (e) { alert('Could not start: ' + (e.message || e)); }
    finally { btn.disabled = false; btn.textContent = 'Start Derby'; }
  });

  $('derby-share')?.addEventListener('click', () => {
    const link = derbyShareLink();
    if (!link) return;
    navigator.clipboard?.writeText(link).then(() => {
      const el = $('derby-share');
      el.classList.add('copied');
      const old = el.textContent;
      el.textContent = 'copied! ' + link;
      setTimeout(() => { el.classList.remove('copied'); el.textContent = old; }, 1600);
    });
  });

  // React to lobby state changes (roster updates, host starts, derby ends) -
  MP.onLobbyChange(({ derby: d }) => {
    refreshDerbyView();
    if (d && d.status === 'live' && !derbyLive) enterDerbyWorld(d);
    if (d && d.status === 'done' && !derbyResultsShown) showDerbyResults();
  });

  // Close-results -> back to menu, clear current derby
  document.getElementById('results-close')?.addEventListener('click', async () => {
    document.getElementById('derby-results')?.classList.add('hidden');
    document.getElementById('menu')?.classList.remove('hidden');
    document.getElementById('chat-btn')?.classList.add('hidden');
    document.body.classList.remove('derby-live');
    menuOpen = true;
    derbyResultsShown = false;
    derbyLive = false;
    try { history.replaceState(null, '', location.pathname); } catch {}
    if (window.MP) { try { await MP.leaveDerby(); } catch {} }
  });

  // ---- Hooked-fish event feed: ANY catch in the derby shows up briefly
  MP.onCatch((c) => {
    if (c.player_id === MP.userId) return;   // skip our own (we already see the local toast)
    pushDerbyFeed(c.playerName, c.species, c.weight, c.points);
  });

  // ---- Quick chat — button + popup menu + speech bubbles
  wireQuickChat();

  // Auto-join via ?pin=ABC123 (share-link entry point) -----------------
  try {
    const urlPin = new URLSearchParams(location.search).get('pin');
    if (urlPin) {
      MP.whenReady()
        .then(() => MP.joinDerbyByPin(urlPin))
        .then(() => { openModal(); showPane('lobby'); })
        .catch(e => console.warn('[MP] auto-join failed:', e.message || e));
    }
  } catch {}

  function refreshDerbyView() {
    if (!MP.currentDerby) return;
    const d = MP.currentDerby;
    showPane('lobby');
    $('derby-lobby-pin').textContent      = d.pin;
    $('derby-lobby-level').textContent    = (LEVELS[d.level]?.name) || d.level;
    $('derby-lobby-duration').textContent = Math.round(d.duration_secs / 60) + ' min';
    $('derby-share').textContent          = derbyShareLink();

    const isHost  = d.host_id === MP.userId;
    const inLobby = d.status === 'lobby';
    $('derby-start').hidden   = !(isHost && inLobby);
    $('derby-waiting').hidden = (isHost || !inLobby);

    const ros = $('derby-roster');
    if (!MP.roster.length) {
      ros.innerHTML = '<div class="empty" style="padding:10px;color:rgba(180,200,210,0.5);font-style:italic;">Just you for now…</div>';
    } else {
      ros.innerHTML = MP.roster.map(p => {
        const tags = [];
        if (p.player_id === d.host_id) tags.push('<span class="host">HOST</span>');
        if (p.player_id === MP.userId) tags.push('<span class="you">YOU</span>');
        return `<div class="roster-row">
          <span>${escapeHtml(p.name)}</span>
          <span class="tags">${tags.join('')}</span>
        </div>`;
      }).join('');
    }
  }

  function derbyShareLink() {
    if (!MP.currentDerby) return '';
    try {
      const u = new URL(location.href);
      u.searchParams.delete('seed');
      u.searchParams.set('pin', MP.currentDerby.pin);
      return u.toString();
    } catch { return ''; }
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[<>&"']/g, c => ({
      '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }
}

// The host pressed "Start" — every client receives the realtime UPDATE on
// the derby row and lands here. Swap to the right biome, rebuild the world
// with the shared seed so everyone fishes an identical lake, and drop the
// player straight into the game.
// Render every other player's kayak. Positions arrive at ~10 Hz; we
// interpolate between the last two received snapshots so motion looks
// smooth at 60 fps even though the wire only ticks 10× per second.
// Where a ghost is right now: lerp from its previous sample to its latest
// over the gap between them, extrapolating up to half a tick past the
// newest one so movement keeps flowing between network updates.
function ghostPose(g, now) {
  const span = Math.max(50, g.recvT - g.prevRecvT);
  const t = constrain((now - g.prevRecvT) / span, 0, 1.5);
  return {
    t,
    x: lerp(g.prevX, g.x, t),
    y: lerp(g.prevY, g.y, t),
    h: lerpAngle(g.prevH, g.h, t),
  };
}

function drawDerbyGhosts() {
  if (!window.MP || !MP.ghosts || MP.ghosts.size === 0) return;
  const now = performance.now();
  for (const g of MP.ghosts.values()) {
    const p = ghostPose(g, now);
    // With a cast out, their rod follows their fly — we only receive the
    // fly's position, and that is enough: it swings behind them on a back
    // cast and out front on the forward one, and the rod goes with it.
    let rod = null, fx = 0, fy = 0;
    if (g.cs) {
      fx = lerp(g.prevCx, g.cx, p.t);
      fy = lerp(g.prevCy, g.cy, p.t);
      const sh = castShoulder(p.x, p.y, p.h);
      const d = Math.hypot(fx - sh.x, fy - sh.y) || 1, reach = d / 22;
      const fighting = g.cs === 'h' || g.cs === 'r';
      const k = g.cs === 'a' ? Math.min(0.85, reach * 0.5)
              : fighting     ? Math.min(1.1, reach * 0.5)
              :                Math.min(1.5, reach * 0.6);
      rod = rodPoseFor(p.x, p.y, p.h, (fx - sh.x) / d, (fy - sh.y) / d, k,
        g.cs === 'a' ? 0.8 : 0.2, fighting ? 0.05 : 0);
    }
    drawGhostKayak(p.x, p.y, p.h, g.pp, g.appearance, rod);
    if (rod) drawGhostCast(rod.tipX, rod.tipY, fx, fy, g.cs);
  }
}

// Name tags, drawn in a later pass so nothing in the world covers them.
function drawGhostLabels() {
  if (!window.MP || !MP.ghosts || MP.ghosts.size === 0) return;
  const now = performance.now(), ctx = drawingContext;
  for (const g of MP.ghosts.values()) {
    const p = ghostPose(g, now), name = g.name || 'Angler';
    ctx.save();
    ctx.translate(p.x, p.y - 38);
    ctx.scale(1 / zoom, 1 / zoom);        // constant size on screen
    ctx.font = '600 11px -apple-system, system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = Math.max(44, ctx.measureText(name).width + 18), h = 18;
    ctx.fillStyle = 'rgba(10,22,18,0.72)';
    Art.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,130,0.35)'; ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(232,244,226,0.97)';
    ctx.fillText(name, 0, 0.5);
    ctx.restore();
  }
}

// Draw another player's fly line + fly. State-driven look:
//   'a' aerial   — false-casting back-and-forth, loaded loop in the line
//   'd' delivering — line streams toward the landing point
//   'f' fishing  — gentle sag, fly drifting on water
//   'h' hooked   — taut straight line + tension wobble
//   'r' reeling  — same as hooked, just shorter over time
function drawGhostCast(rx, ry, fx, fy, state) {
  const dx = fx - rx, dy = fy - ry;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;

  // Perpendicular vector for curving the bezier control point
  const px = -dy / dist, py = dx / dist;

  // Pick a control offset based on state. Positive = "above" relative to the
  // line direction (gives a nice loaded-loop look for aerial casts).
  let curve = 0;
  let lineAlpha = 180;
  // Same level-specific line color as your own cast, so it shows on this water.
  let lineColor = lvl().palette.flyLine || [240, 240, 230];
  if (state === 'a') {
    // Aerial — animated wobble so the line looks alive, not pasted on
    curve = -8 - Math.sin(frameCount * 0.4) * 6;
  } else if (state === 'd') {
    curve = -4;
  } else if (state === 'f') {
    curve = 3;                              // slight sag while fishing
    lineAlpha = 150;
  } else if (state === 'h' || state === 'r') {
    curve = Math.sin(frameCount * 0.35) * 1.6;   // taut, tiny vibration
    lineColor = [255, 220, 130];           // warm tint when fighting a fish
  }

  // Mid-point control for a quadratic bezier — keeps the curve cheap to draw
  const cx = rx + dx * 0.5 + px * curve;
  const cy = ry + dy * 0.5 + py * curve;

  push();
  noFill();
  stroke(lineColor[0], lineColor[1], lineColor[2], lineAlpha);
  strokeWeight(1.2);
  beginShape();
  vertex(rx, ry);
  quadraticVertex(cx, cy, fx, fy);
  endShape();
  noStroke();

  // Fly itself — small dot on the water (or in the air during 'a'/'d')
  // matches the local cast's vibe without giving away who's hooked.
  fill(40, 30, 22, 220);
  ellipse(fx, fy, 3.5, 3.5);
  if (state === 'f' || state === 'h') {
    // Subtle ripple ring while on the water
    noFill();
    stroke(220, 240, 220, 80);
    strokeWeight(1);
    ellipse(fx, fy, 6 + (frameCount % 30) * 0.4, 6 + (frameCount % 30) * 0.4);
    noStroke();
  }
  pop();
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d >  Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Another angler's kayak, in their own colors and slightly sheer so it
// reads as someone else's boat rather than yours.
function drawGhostKayak(x, y, heading, paddlePhase, appearance, rod) {
  const ctx = drawingContext, ap = appearance || { hull: 'navy', pfd: 'cyan', hat: 'green' };
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  if (lvl().onFoot) {
    // On the river everyone is on foot. We don't receive how deep they
    // stand, so read it off the water under them.
    const inWater = lake.insideAmount(x, y) > 0;
    Art.wader(ctx, 22, ap, {
      heading, walkPhase: paddlePhase || 0, speed: 1, casting: !!rod, rod, alpha: 0.88,
      wade: inWater ? Math.max(0.12, lake.depthAt(x, y)) : 0,
    });
  } else {
    Art.kayak(ctx, 22, ap, { heading, paddlePhase: paddlePhase || 0, casting: !!rod, rod, alpha: 0.88 });
  }
  ctx.restore();
}

function enterDerbyWorld(d) {
  derbyLive = true;
  derbyResultsShown = false;
  try { history.replaceState(null, '', '?pin=' + d.pin); } catch {}

  if (LEVELS[d.level] && currentLevel !== d.level) currentLevel = d.level;

  document.getElementById('derby')?.classList.add('hidden');
  document.getElementById('menu')?.classList.add('hidden');
  const hud = document.getElementById('derby-hud');
  hud?.classList.remove('hidden');
  hud?.classList.remove('expanded');
  // Tap the slim mobile strip to expand to a full board; tap again to
  // collapse. Wire just once per derby start (replaces any previous
  // listener via the dataset flag).
  if (hud && !hud.dataset.tapBound) {
    hud.addEventListener('click', () => hud.classList.toggle('expanded'));
    hud.dataset.tapBound = '1';
  }
  document.getElementById('chat-btn')?.classList.remove('hidden');
  // body class drives mobile-only CSS (hide regular HUD, etc.)
  document.body.classList.add('derby-live');
  menuOpen = false;

  buildWorld(d.lake_seed);
  try { unlockAudio(); } catch {}
}

// ----------------------------------------------------------------------------
// Live derby HUD: countdown + leaderboard. Cheap to call — only touches the
// DOM, runs at 5 Hz from draw(). Also handles the host's "time's up" trigger.
// ----------------------------------------------------------------------------

let derbyResultsShown = false;

function tickDerbyHud() {
  const hud = document.getElementById('derby-hud');
  if (!hud || !window.MP) return;
  const d = MP.currentDerby;
  if (!d || d.status !== 'live') {
    if (!hud.classList.contains('hidden')) hud.classList.add('hidden');
    return;
  }
  hud.classList.remove('hidden');

  // Timer
  const secs = MP.secondsRemaining();
  const t = document.getElementById('derby-timer');
  if (t) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    t.textContent = `${m}:${s < 10 ? '0' : ''}${s}`;
    t.classList.toggle('warn', secs <= 15);
  }

  // Leaderboard — derby_players UPDATEs from the scoring trigger fire the
  // realtime sub which calls _refreshRoster, so MP.roster is always fresh.
  const board = document.getElementById('derby-board');
  if (board) {
    const sorted = [...(MP.roster || [])].sort((a, b) =>
      (b.score || 0) - (a.score || 0) || a.joined_at.localeCompare(b.joined_at));
    // Build the list so "you" is always one of the visible rows — even if
    // CSS chops the list to top 2 on mobile, the player sees their own
    // standing. Rank labels still reflect true position from sort.
    const youIdx = sorted.findIndex(p => p.player_id === MP.userId);
    let rows = sorted.map((p, i) => ({ p, rank: i + 1 }));
    // If you exist and you're outside the top 2, swap you into position 2
    // (still showing #1, so the visible mobile pair becomes "#1 + you").
    if (youIdx > 1) {
      rows = [rows[0], { p: sorted[youIdx], rank: youIdx + 1 }, ...rows.slice(1).filter(r => r.p.player_id !== MP.userId)];
    }
    board.innerHTML = rows.slice(0, 8).map(({ p, rank }) => {
      const you = p.player_id === MP.userId ? ' you' : '';
      return `<div class="derby-board-row${you}">` +
             `<span class="rk">${rank}</span>` +
             `<span class="nm">${escapeHtmlGlobal(p.name)}</span>` +
             `<span class="sc">${p.score || 0}</span></div>`;
    }).join('') || '<div style="color:rgba(180,200,210,0.5);font-style:italic;padding:6px;">(no scores yet)</div>';
  }

  // Host ends the derby exactly once when time runs out.
  if (secs <= 0 && d.host_id === MP.userId) {
    if (!tickDerbyHud._endedFor || tickDerbyHud._endedFor !== d.id) {
      tickDerbyHud._endedFor = d.id;
      MP.endDerby();
    }
  }
}

function showDerbyResults() {
  derbyResultsShown = true;
  document.getElementById('derby-hud')?.classList.add('hidden');
  const card = document.getElementById('derby-results');
  if (!card) return;

  const d = MP.currentDerby;
  const sorted = [...(MP.roster || [])].sort((a, b) =>
    (b.score || 0) - (a.score || 0) || a.joined_at.localeCompare(b.joined_at));

  const myRank = sorted.findIndex(p => p.player_id === MP.userId);

  // Money tiers — only paid out when at least 2 anglers participated, so
  // you can't host a 1-player derby to mint money.
  const PRIZES = [200, 100, 50];
  const minPlayers = [2, 3, 4];
  let prize = 0;
  if (myRank >= 0 && myRank < PRIZES.length && sorted.length >= minPlayers[myRank]) {
    prize = PRIZES[myRank];
  }

  // Pay out once, then save progress.
  if (!showDerbyResults._paidFor.has(d.id)) {
    showDerbyResults._paidFor.add(d.id);
    // Lifetime stats
    playerStats.derbies_played = (playerStats.derbies_played || 0) + 1;
    if (myRank === 0 && sorted.length >= 2) {
      playerStats.derbies_won = (playerStats.derbies_won || 0) + 1;
    }
    if (prize > 0) {
      playerState.money += prize;
      playerStats.derby_money_earned = (playerStats.derby_money_earned || 0) + prize;
    }
    saveProgress();
  }

  document.getElementById('results-subtitle').textContent =
    ((LEVELS[d.level] && LEVELS[d.level].name) || 'Bass Lake') + ' · ' +
    Math.round(d.duration_secs / 60) + ' min · ' + sorted.length + ' angler' + (sorted.length === 1 ? '' : 's');

  const board = document.getElementById('results-board');
  board.innerHTML = sorted.map((p, i) => {
    const cls = ['results-row'];
    if (i === 0) cls.push('first');
    else if (i === 1) cls.push('second');
    else if (i === 2) cls.push('third');
    if (p.player_id === MP.userId) cls.push('you');
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
    return `<div class="${cls.join(' ')}">
      <div class="rank">${medal}</div>
      <div class="name">${escapeHtmlGlobal(p.name)}${p.player_id === MP.userId ? '<span class="meta">YOU</span>' : ''}</div>
      <div class="score">${p.score || 0}</div>
    </div>`;
  }).join('');

  const rewardEl = document.getElementById('results-reward');
  if (prize > 0) {
    rewardEl.textContent = `+$${prize}`;
  } else if (myRank === 0) {
    rewardEl.textContent = '(prizes need 2+ anglers)';
    rewardEl.style.color = 'rgba(180, 200, 210, 0.6)';
    rewardEl.style.fontStyle = 'italic';
  } else {
    rewardEl.textContent = '';
  }

  card.classList.remove('hidden');
}
showDerbyResults._paidFor = new Set();

// shared in-world html-escape (the derby UI defines its own; this one is
// for HUD updates that don't go through the closure)
function escapeHtmlGlobal(s) {
  return String(s ?? '').replace(/[<>&"']/g, c => ({
    '<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;',
  }[c]));
}

// ============================================================================
// Hooked-fish event feed (Phase 5 follow-up)
// ============================================================================

// Pretty-print species names for the feed: "rainbowTrout" -> "rainbow trout"
function prettySpeciesName(species) {
  return String(species || 'fish').replace(/([A-Z])/g, ' $1').toLowerCase().trim();
}

function pushDerbyFeed(playerName, species, weight, points) {
  const feed = document.getElementById('derby-feed');
  if (!feed) return;
  const row = document.createElement('div');
  row.className = 'feed-row';
  const w = weight ? `${Math.round(weight * 10) / 10}″ ` : '';
  row.innerHTML = `🎣 <span class="who">${escapeHtmlGlobal(playerName)}</span> landed a ${w}${escapeHtmlGlobal(prettySpeciesName(species))}<span class="pts">+${points || 0}</span>`;
  feed.appendChild(row);
  // Animate in
  requestAnimationFrame(() => row.classList.add('in'));
  // Live for 4s then fade out and remove
  setTimeout(() => row.classList.remove('in'), 4000);
  setTimeout(() => row.remove(), 4400);
  // Cap to 4 rows so the feed never gets out of hand
  while (feed.children.length > 4) feed.removeChild(feed.firstChild);
}

// ============================================================================
// Quick chat (Phase 5 follow-up)
// ============================================================================

const QUICK_CHATS = [
  'FISH ON!',
  "THERE'S WEIGHTS IN THE FISH!",
  '67!',
  'Bruh',
  "It's called fishing not catching",
  'SLAB',
];

// Bubble timers per playerId. Map<playerId, { text, until }>
const chatBubbles = new Map();

function wireQuickChat() {
  const btn   = document.getElementById('chat-btn');
  const menu  = document.getElementById('chat-menu');
  const grid  = document.getElementById('chat-menu-grid');
  const close = document.getElementById('chat-menu-close');
  if (!btn || !menu || !grid) return;

  // Populate the canned-message grid with hotkey numbers (1..8)
  grid.innerHTML = QUICK_CHATS.map((msg, i) =>
    `<button class="chat-msg" data-msg="${escapeHtmlGlobal(msg)}">` +
      `<span class="hk">${i + 1}</span>${escapeHtmlGlobal(msg)}</button>`
  ).join('');

  const openMenu  = () => menu.classList.remove('hidden');
  const closeMenu = () => menu.classList.add('hidden');

  btn.addEventListener('click', openMenu);
  close.addEventListener('click', closeMenu);
  // Click the dimmed background to dismiss
  menu.addEventListener('click', (e) => { if (e.target === menu) closeMenu(); });

  grid.querySelectorAll('.chat-msg').forEach(b => {
    b.addEventListener('click', () => {
      const text = b.dataset.msg;
      // Close the menu FIRST so a slow Supabase send can't keep the modal
      // open and visually freeze the game. Then defer the send by a tick
      // so it runs after the close.
      closeMenu();
      setTimeout(() => {
        try { if (window.MP && MP.sendChat) MP.sendChat(text); }
        catch (e) { console.warn('[chat] send threw:', e); }
      }, 0);
    });
  });

  // T to open quick chat, 1-8 to send canned messages instantly
  window.addEventListener('keydown', (e) => {
    // Ignore when typing in inputs
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (!derbyLive) return;
    if (e.key === 't' || e.key === 'T') { e.preventDefault(); openMenu(); return; }
    if (menu.classList.contains('hidden')) return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= QUICK_CHATS.length) {
      const msg = QUICK_CHATS[n - 1];
      closeMenu();   // close FIRST so a slow send can't lock the UI
      setTimeout(() => { try { MP.sendChat(msg); } catch (err) { console.warn(err); } }, 0);
    }
    if (e.key === 'Escape') closeMenu();
  });

  // Incoming chat -> show bubble over sender's kayak for ~3s
  MP.onChat((m) => {
    chatBubbles.set(m.id, { text: m.text, until: performance.now() + 3000 });
    playSound?.('paddle', { volume: 0.15, rate: 1.8 });  // tiny audible blip
  });
}

// Draw chat bubbles over the local player and any ghost with a recent message.
// Called from the main draw loop AFTER kayaks and cast lines are drawn so the
// bubble sits on top of everything.
function drawChatBubbles() {
  if (chatBubbles.size === 0) return;
  const now = performance.now();
  for (const [id, b] of chatBubbles) {
    if (now > b.until) { chatBubbles.delete(id); continue; }
    let x, y;
    if (id === MP?.userId && player) {
      x = player.pos.x; y = player.pos.y;
    } else if (MP?.ghosts?.has(id)) {
      const g = MP.ghosts.get(id);
      const span = Math.max(50, g.recvT - g.prevRecvT);
      const t = constrain((now - g.prevRecvT) / span, 0, 1.5);
      x = lerp(g.prevX, g.x, t);
      y = lerp(g.prevY, g.y, t);
    } else {
      continue;
    }
    drawChatBubble(x, y, b.text);
  }
}

// ============================================================================
// Profile modal (Phase 6) — name, appearance, stats, inventory
// ============================================================================

function wireProfileUI() {
  const modal = document.getElementById('profile');
  if (!modal) return;
  const openBtn  = document.getElementById('profile-button');
  const closeBtn = document.getElementById('profile-close-x');
  const nameIn   = document.getElementById('profile-name');

  openBtn?.addEventListener('click', () => {
    refreshProfileView();
    modal.classList.remove('hidden');
  });
  closeBtn?.addEventListener('click', () => modal.classList.add('hidden'));
  // Click outside the card to dismiss
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

  // Name field — write-through to cloud profile via saveProgress
  nameIn?.addEventListener('change', () => {
    const n = (nameIn.value || '').trim().slice(0, 24);
    if (!n) return;
    MP?.setPlayerName?.(n);
    saveProgress();
    refreshProfileView();
  });

  buildSwatches('picker-hull', Object.keys(HULL_PALETTES),
    (key) => HULL_PALETTES[key].base,
    (key) => { playerAppearance.hull = key; onAppearanceChange(); });
  buildSwatches('picker-pfd',  Object.keys(PFD_PALETTES),
    (key) => PFD_PALETTES[key].base,
    (key) => { playerAppearance.pfd = key; onAppearanceChange(); });
  buildSwatches('picker-hat',  Object.keys(HAT_PALETTES),
    (key) => HAT_PALETTES[key],
    (key) => { playerAppearance.hat = key; onAppearanceChange(); });
}

function onAppearanceChange() {
  saveProgress();
  refreshProfileView();
}

function buildSwatches(rowId, keys, colorFn, onClick) {
  const row = document.getElementById(rowId);
  if (!row) return;
  row.innerHTML = keys.map(k => {
    const c = colorFn(k);
    const css = `rgb(${c[0]},${c[1]},${c[2]})`;
    return `<button class="swatch" data-key="${k}" style="background:${css}" title="${k}"></button>`;
  }).join('');
  row.querySelectorAll('.swatch').forEach(btn => {
    btn.addEventListener('click', () => onClick(btn.dataset.key));
  });
}

function refreshProfileView() {
  const modal = document.getElementById('profile');
  if (!modal || modal.classList.contains('hidden')) {
    // still update name input if open
  }
  const nameIn = document.getElementById('profile-name');
  if (nameIn && document.activeElement !== nameIn) nameIn.value = MP?.getPlayerName?.() || '';

  // Highlight active swatches
  for (const [rowId, key] of [
    ['picker-hull', playerAppearance.hull],
    ['picker-pfd',  playerAppearance.pfd],
    ['picker-hat',  playerAppearance.hat],
  ]) {
    document.querySelectorAll(`#${rowId} .swatch`).forEach(b => {
      b.classList.toggle('active', b.dataset.key === key);
    });
  }

  // Live kayak preview
  drawProfilePreview();

  // Account section — adapts to anonymous vs signed-in state
  renderAccountSection();

  // Stats panel
  const statsEl = document.getElementById('profile-stats');
  if (statsEl) {
    const biggest = playerStats.biggest_catch || {};
    const totalCatches = Object.values(playerStats.catches_by_species || {})
      .reduce((s, n) => s + n, 0);
    const bestEntry = Object.entries(biggest)
      .sort((a, b) => b[1] - a[1])[0];
    const rows = [
      ['Money',           `$${playerState.money}`],
      ['Total catches',   String(totalCatches)],
      ['Derbies played',  String(playerStats.derbies_played || 0)],
      ['Derbies won',     String(playerStats.derbies_won    || 0)],
      ['Derby catches',   String(playerStats.derby_catches  || 0)],
      ['Derby points',    String(playerStats.total_points   || 0)],
      ['Biggest fish',    bestEntry ? `${bestEntry[1]}″ ${prettySpeciesName(bestEntry[0])}` : '—'],
      ['Levels unlocked', String(Object.values(playerState.levelsUnlocked || {}).filter(Boolean).length)],
    ];
    statsEl.innerHTML = rows.map(([lbl, val]) =>
      `<div class="stat-row"><span class="lbl">${lbl}</span><span class="val">${escapeHtmlGlobal(val)}</span></div>`
    ).join('');
  }

  // Inventory chips (owned vs locked)
  const invEl = document.getElementById('profile-inventory');
  if (invEl) {
    const chips = [];
    chips.push({ owned: true,  label: 'Dry Fly' });
    chips.push({ owned: !!playerState.unlocks.flies.nymph,       label: 'Nymph' });
    chips.push({ owned: !!playerState.unlocks.flies.woolyBugger, label: 'Wooly Bugger' });
    chips.push({ owned: (playerState.unlocks.rod   || 1) >= 2, label: 'Mid Rod' });
    chips.push({ owned: (playerState.unlocks.rod   || 1) >= 3, label: 'Pro Rod' });
    chips.push({ owned: (playerState.unlocks.kayak || 1) >= 2, label: 'Fast Kayak' });
    chips.push({ owned: (playerState.unlocks.kayak || 1) >= 3, label: 'Sea Kayak' });
    chips.push({ owned: !!playerState.unlocks.sonar, label: 'Sonar' });
    Object.entries(playerState.levelsUnlocked || {}).forEach(([id, v]) => {
      if (v && LEVELS[id]) chips.push({ owned: true, label: LEVELS[id].name || id });
    });
    invEl.innerHTML = chips.map(c =>
      `<span class="inv-chip${c.owned ? '' : ' locked'}">${escapeHtmlGlobal(c.label)}</span>`
    ).join('');
  }
}

// Renders the Account section of the Profile modal. Two states:
//   - anonymous: "Save your progress" form (email -> magic link)
//   - signed in: email shown + Sign In Elsewhere / Sign Out buttons
function renderAccountSection() {
  const el = document.getElementById('profile-account');
  if (!el || !window.MP) return;

  const anon  = MP.isAnonymous();
  const email = MP.getEmail();

  if (anon) {
    el.innerHTML = `
      <div class="acct-blurb">
        Add your email to save progress across devices. We'll send you a magic
        link — no password to remember. Your current progress stays attached
        to this email.
      </div>
      <div class="acct-row">
        <input id="acct-email" type="email" placeholder="you@example.com"
               autocapitalize="none" autocorrect="off" spellcheck="false" />
        <button id="acct-save" class="acct-btn">Save Account</button>
      </div>
      <div class="acct-blurb" style="margin: 10px 0 6px;">Already have an account on another device?</div>
      <div class="acct-row">
        <input id="acct-signin-email" type="email" placeholder="you@example.com"
               autocapitalize="none" autocorrect="off" spellcheck="false" />
        <button id="acct-signin" class="acct-btn secondary">Sign In</button>
      </div>
      <div class="acct-status" id="acct-status"></div>
    `;
    el.querySelector('#acct-save').addEventListener('click',  () => doLinkEmail());
    el.querySelector('#acct-signin').addEventListener('click', () => doSignInWithEmail());
  } else {
    el.innerHTML = `
      <div class="signed-in">
        <div>
          <div class="acct-blurb" style="margin: 0 0 4px;">Signed in as</div>
          <div class="acct-email">${escapeHtmlGlobal(email || '(no email)')}</div>
        </div>
        <button id="acct-signout" class="acct-btn secondary">Sign Out</button>
      </div>
      <div class="acct-status" id="acct-status"></div>
    `;
    el.querySelector('#acct-signout').addEventListener('click', () => doSignOut());
  }
}

async function doLinkEmail() {
  const input  = document.getElementById('acct-email');
  const btn    = document.getElementById('acct-save');
  const status = document.getElementById('acct-status');
  if (!input || !btn) return;
  const email = (input.value || '').trim();
  if (!email) { setAcctStatus(status, 'enter an email first', 'err'); return; }
  btn.disabled = true; setAcctStatus(status, 'sending link…', '');
  try {
    await MP.linkEmail(email);
    setAcctStatus(status,
      `Check ${email} for a confirmation link. Click it to save your progress to this account.`,
      'ok');
  } catch (e) {
    setAcctStatus(status, e.message || String(e), 'err');
  } finally {
    btn.disabled = false;
  }
}

async function doSignInWithEmail() {
  const input  = document.getElementById('acct-signin-email');
  const btn    = document.getElementById('acct-signin');
  const status = document.getElementById('acct-status');
  if (!input || !btn) return;
  const email = (input.value || '').trim();
  if (!email) { setAcctStatus(status, 'enter an email first', 'err'); return; }
  if (!confirm('Sign in with ' + email + '?\n\nThis will replace your current local progress with whatever is saved to that account.')) return;
  btn.disabled = true; setAcctStatus(status, 'sending link…', '');
  try {
    await MP.signInWithEmail(email);
    setAcctStatus(status,
      `Check ${email} for a sign-in link. Open it on this device to load your saved progress.`,
      'ok');
  } catch (e) {
    setAcctStatus(status, e.message || String(e), 'err');
  } finally {
    btn.disabled = false;
  }
}

async function doSignOut() {
  if (!confirm('Sign out? Your saved progress is safe — sign back in any time to restore it.')) return;
  try { await MP.signOut(); } catch (e) { console.warn(e); }
}

function setAcctStatus(el, msg, cls) {
  if (!el) return;
  el.textContent = msg;
  el.className = 'acct-status' + (cls ? ' ' + cls : '');
}

// Tiny offscreen-canvas render of a kayak with the chosen colors so the
// preview in the profile modal reflects changes instantly.
function drawProfilePreview() {
  const canvas = document.getElementById('profile-preview');
  if (!canvas) return;
  // Match the backing store to the element's real size so the preview is
  // sharp on retina screens and never stretched on phones.
  const cssW = canvas.clientWidth || 200, cssH = canvas.clientHeight || 120;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  // A few rings on the water so the boat sits in something.
  ctx.strokeStyle = 'rgba(220,240,235,0.16)';
  ctx.lineWidth = 1;
  for (const r of [46, 64, 84]) {
    ctx.beginPath();
    ctx.ellipse(cssW / 2 - 6, cssH / 2 + 3, r * 1.25, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // The same painter the game uses, angled slightly and mid-stroke.
  const heading = -0.16;
  ctx.save();
  ctx.translate(cssW / 2, cssH / 2);
  ctx.rotate(heading);
  Art.kayak(ctx, Math.min(44, cssH * 0.35), playerAppearance, { heading, paddlePhase: 0.9 });
  ctx.restore();
}

// ============================================================================
// Hatches (Phase 9) — periodic insect-emergence events. Spawn surface rise
// ripples that visualize the hatch, and the matching fly gets a bite-range
// + extra-species bonus inside FlyCast._findBitingFish.
// ============================================================================
// Debug helper — declared inside the module so currentHatch refers to the
// top-level let, then exported on window so eval / devtools can hit it.
function forceHatch(id) {
  const h = id ? HATCH_TYPES.find(t => t.id === id) : HATCH_TYPES[Math.floor(Math.random() * HATCH_TYPES.length)];
  if (!h || !lake) return;
  const center = lake.randomInteriorPoint();
  if (!center) return;
  const radius = HATCH_RADIUS_RANGE[0] + Math.random() * (HATCH_RADIUS_RANGE[1] - HATCH_RADIUS_RANGE[0]);
  currentHatch = { ...h, x: center.x, y: center.y, r: radius,
    startedAt: frameCount, endsAt: frameCount + 60 * HATCH_DURATION_S };
  hatchBugs = [];
}
window.forceHatch = forceHatch;

// ============================================================================
// Sample Net (Phase 9 follow-up) — diegetic substitute for visible bait
// fish. The player drops a sample net at the kayak's current position and
// gets a quick readout of what's living in this patch of water: nearby
// fish species, dominant insect activity (especially during a hatch),
// and a recommended fly. Press N to use it.
// ============================================================================
function sampleWaterAtKayak() {
  if (!player || !lake) return;
  const px = player.pos.x, py = player.pos.y;

  // Find nearby habitat features that affect both insect and baitfish populations
  const nearWeeds  = weeds.some(w => Math.hypot(w.x - px, w.y - py) < 80);
  const nearLogs   = logs.some(l  => Math.hypot(l.x - px, l.y - py) < 90);
  const nearLilies = lilypads.some(l => Math.hypot(l.x - px, l.y - py) < 60);
  const nearRocks  = rocks.some(r  => Math.hypot(r.x - px, r.y - py) < 80);
  const nearSnags  = snags.some(s  => Math.hypot(s.x - px, s.y - py) < 70);

  // Active hatch nearby?
  let hatchInfo = null;
  if (currentHatch) {
    const hd = Math.hypot(currentHatch.x - px, currentHatch.y - py);
    if (hd < currentHatch.r * 1.3) hatchInfo = { label: currentHatch.label, fly: currentHatch.fly, inside: hd < currentHatch.r };
  }

  // Insect life inferred from habitat
  const bugs = [];
  if (nearWeeds)  bugs.push('Damselfly nymphs');
  if (nearLilies) bugs.push('Mayfly nymphs');
  if (nearLogs)   bugs.push('Caddis larvae');
  if (nearRocks)  bugs.push('Stonefly nymphs');
  if (nearSnags)  bugs.push('Dragonfly nymphs');
  if (!bugs.length) bugs.push('Midge larvae');

  // Baitfish — what small forage fish would be in this microhabitat. Cold
  // alpine vs warm bass lake have very different baitfish.
  const isAlpine = currentLevel === 'alpineLake';
  const baits = [];
  if (lvl().river) {
    // Freestone river: what turns up depends on the water you kick.
    const reach = lake.flowAt(px, py).type;
    bugs.length = 0;
    if (reach === 'riffle')      bugs.push('Stonefly nymphs', 'Caddis larvae', 'Mayfly nymphs');
    else if (reach === 'pool')   bugs.push('Midge larvae', 'Mayfly nymphs');
    else                         bugs.push('Mayfly nymphs', 'Caddis larvae');
    if (nearRocks || reach === 'riffle') baits.push('Sculpin');
    baits.push('Trout fry');
  } else if (isAlpine) {
    if (nearRocks)   baits.push('Sculpin');
    if (nearWeeds)   baits.push('Trout fry');
    if (nearLogs)    baits.push('Smelt');
    if (!baits.length) baits.push('Redside shiners');
  } else {
    if (nearLilies)  baits.push('Bluegill fry');
    if (nearWeeds)   baits.push('Golden shiners');
    if (nearLogs || nearSnags) baits.push('Fathead minnows');
    if (nearRocks)   baits.push('Crayfish');
    if (!baits.length) baits.push('Emerald shiners');
  }

  // Decide which fly to recommend. Hatch wins; else habitat hints.
  let recFly = null, recReason = '';
  if (hatchInfo) {
    recFly = hatchInfo.fly;
    recReason = hatchInfo.inside ? 'inside the hatch — match it'
              : (lvl().onFoot ? 'hatch nearby — work your way over' : 'hatch nearby — paddle over');
  } else if (nearRocks || nearLogs || nearSnags) {
    recFly = 'woolyBugger';
    recReason = 'cover holds predators — strip a streamer';
  } else if (nearLilies || nearWeeds) {
    recFly = 'fly';
    recReason = 'panfish water — float a dry fly';
  } else {
    recFly = 'nymph';
    recReason = 'open water — drift a nymph deep';
  }

  // Ripple at the kayak so the act is diegetic
  ripples.push(new Ripple(px, py, 32));
  ripples.push(new Ripple(px, py, 18));
  playSound?.('splash', { volume: 0.35, rate: 1.2 });

  // Build the readout
  // Map sample-net labels to portrait images where we have them. Falls back
  // to plain text when there's no image (e.g. Redside shiners).
  const BAIT_IMG = {
    'Sculpin':           'images/sculpin.png',
    'Smelt':             'images/smelt.png',
    'Trout fry':         'images/trout-fry.png',
    'Bluegill fry':      'images/bluegill-fry.png',
    'Golden shiners':    'images/golden-shiner.png',
    'Fathead minnows':   'images/fathead-minnow.png',
    'Emerald shiners':   'images/emerald-shiner.png',
    'Crayfish':          'images/crayfish.png',
  };
  const renderBait = (b) => {
    const src = BAIT_IMG[b];
    if (!src) return `<span class="sample-bug">${escapeHtmlGlobal(b)}</span>`;
    return `<span class="sample-bug"><img class="sample-bait-img" src="${src}" alt="" loading="lazy">${escapeHtmlGlobal(b)}</span>`;
  };
  const bugLine = bugs.map(b => `<span class="sample-bug">${escapeHtmlGlobal(b)}</span>`).join('');
  const baitLine = baits.map(renderBait).join('');
  const hatchLine = hatchInfo
    ? `<div class="sample-hatch">${currentHatch.emoji} ${escapeHtmlGlobal(hatchInfo.label)} ${hatchInfo.inside ? '· here' : '· nearby'}</div>`
    : '';
  const recLine = recFly
    ? `<div class="sample-rec">Try: <b>${escapeHtmlGlobal(FLY_CONFIG[recFly].label)}</b><span class="sample-reason">${escapeHtmlGlobal(recReason)}</span></div>`
    : '';

  showSampleResult(`
    <div class="sample-title">🪣 Sample Net</div>
    ${hatchLine}
    <div class="sample-block">
      <div class="sample-header">Insect life</div>
      <div class="sample-bugs">${bugLine}</div>
    </div>
    <div class="sample-block">
      <div class="sample-header">Bait fish</div>
      <div class="sample-bugs">${baitLine}</div>
    </div>
    ${recLine}
  `);
}

function showSampleResult(html) {
  let el = document.getElementById('sample-result');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sample-result';
    document.body.appendChild(el);
    // Click anywhere on the panel (or its close button) to dismiss
    el.addEventListener('click', () => hideSampleResult(el));
  }
  // Wrap the readout + a close button so the close click is unambiguous
  el.innerHTML = `<button class="sample-close" aria-label="close">×</button>${html}`;
  // Reset animation: remove 'show', force reflow, re-add 'show'. The
  // pure-CSS @keyframes 'sampleLife' below auto-fades the panel after a
  // fixed duration — no setTimeout that can be throttled in background
  // tabs or get stuck.
  el.classList.remove('show');
  // Trigger reflow so removing + re-adding the class restarts the animation
  // even if the element was already showing
  void el.offsetWidth;
  el.classList.add('show');
  // Wire the close button after the innerHTML replace
  el.querySelector('.sample-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    hideSampleResult(el);
  });
}

function hideSampleResult(el) {
  el = el || document.getElementById('sample-result');
  if (!el) return;
  el.classList.remove('show');
}

function tickHatch() {
  // In a live multiplayer derby, the HOST decides when/where hatches start
  // and broadcasts to everyone else. Non-host clients only render the
  // current hatch + bugs locally; their own picker is suspended.
  const inDerby = !!(window.MP && MP.currentDerby && MP.currentDerby.status === 'live');
  const isHost  = inDerby && MP.currentDerby.host_id === MP.userId;

  if (currentHatch) {
    if (frameCount > currentHatch.endsAt) {
      currentHatch = null;
      hatchBugs = [];
      nextHatchAt = frameCount + 60 * (HATCH_GAP_S * 0.6 + Math.random() * HATCH_GAP_S * 0.8);
      return;
    }
    // Rises are CONCENTRATED inside the hatch radius — that's the visible
    // cue the player looks for. Bell-curve frequency over the duration.
    const t = (frameCount - currentHatch.startedAt) / (currentHatch.endsAt - currentHatch.startedAt);
    const bell = 1 - Math.abs(t - 0.5) * 1.6;
    const chance = Math.max(0.05, 0.45 * bell);
    if (Math.random() < chance && lake) {
      const ring = jitterInHatch(currentHatch);
      if (ring) ripples.push(new Ripple(ring.x, ring.y, 5 + Math.random() * 4));
    }
    // Spawn floating bug particles above the water inside the radius.
    // 70% are RISING (freshly emerged adults flying off), 30% are SPENT
    // (mating adults falling back — these land and make a tiny ripple).
    if (Math.random() < 0.7 * bell) {
      const b = jitterInHatch(currentHatch);
      if (b) {
        const rising = Math.random() < 0.7;
        const altMax = 0.55 + Math.random() * 0.45;
        hatchBugs.push({
          gx: b.x, gy: b.y,                              // water position
          alt: rising ? 0 : altMax,                       // current altitude (0..1)
          altMax,
          altVel: 0.010 + Math.random() * 0.015,
          rising,
          driftX: (Math.random() - 0.5) * 0.45,
          driftY: (Math.random() - 0.5) * 0.30,
          type:   currentHatch.id,                        // mayfly / caddis / midge / damsel etc.
          wingSeed: Math.random() * Math.PI * 2,
          age: 0,
          maxAge: 300 + Math.random() * 240,
          landed: false,
        });
      }
    }
    // Update existing bug particles
    for (let i = hatchBugs.length - 1; i >= 0; i--) {
      const bg = hatchBugs[i];
      bg.age++;
      if (bg.rising) {
        bg.alt = Math.min(bg.altMax, bg.alt + bg.altVel);
        // Once it tops out, drift gets stronger and it keeps wandering
        bg.gx += bg.driftX * (1 + bg.alt * 1.5);
        bg.gy += bg.driftY * (1 + bg.alt * 1.5);
      } else if (!bg.landed) {
        // Falling — slower than rising; drift less
        bg.alt = Math.max(0, bg.alt - bg.altVel * 0.6);
        bg.gx += bg.driftX * 0.5;
        bg.gy += bg.driftY * 0.5;
        if (bg.alt <= 0.02) {
          bg.landed = true;
          bg.alt = 0;
          // Bug touches the water — spawn a tiny ripple where it landed
          if (lake && lake.contains(bg.gx, bg.gy, 4)) {
            ripples.push(new Ripple(bg.gx, bg.gy, 5 + Math.random() * 3));
          }
          // Fade out shortly after landing
          bg.maxAge = bg.age + 24;
        }
      }
      if (bg.age >= bg.maxAge) hatchBugs.splice(i, 1);
    }
    return;
  }
  // Between hatches — wait, then start one at a random water position.
  hatchBugs = [];
  // Non-host in derby: stay quiet and wait for the host's broadcast.
  if (inDerby && !isHost) return;
  if (nextHatchAt === 0) {
    nextHatchAt = frameCount + 60 * (HATCH_GAP_S * 0.5 + Math.random() * HATCH_GAP_S * 0.8);
    return;
  }
  if (frameCount >= nextHatchAt && lake) {
    const h = HATCH_TYPES[Math.floor(Math.random() * HATCH_TYPES.length)];
    const center = lake.randomInteriorPoint();
    if (!center) return;
    const radius = HATCH_RADIUS_RANGE[0] + Math.random() * (HATCH_RADIUS_RANGE[1] - HATCH_RADIUS_RANGE[0]);
    currentHatch = { ...h,
      x: center.x, y: center.y, r: radius,
      startedAt: frameCount,
      endsAt:    frameCount + 60 * HATCH_DURATION_S,
    };
    // Host: broadcast the chosen hatch so every peer sees the same one in
    // the same place. Position/radius are sent as ints; duration in ms so
    // a client's local frame-rate jitter doesn't desync the end time.
    if (isHost && MP._lobbyCh) {
      try {
        MP._lobbyCh.send({
          type: 'broadcast', event: 'hatch',
          payload: {
            id: h.id,
            x: Math.round(center.x), y: Math.round(center.y),
            r: Math.round(radius),
            durationMs: HATCH_DURATION_S * 1000,
          },
        });
      } catch (e) { console.warn('[MP] hatch broadcast failed:', e); }
    }
  }
}

// Apply a hatch announced by the host. Starts at the receiver's current
// frame so a few hundred ms of network latency is invisible; ends after
// the host-specified duration converted back to frames.
function applyRemoteHatch(p) {
  if (!p || !p.id) return;
  const type = HATCH_TYPES.find(h => h.id === p.id);
  if (!type) return;
  const durFrames = Math.max(60, Math.round((p.durationMs || HATCH_DURATION_S * 1000) / (1000 / 60)));
  currentHatch = { ...type,
    x: p.x, y: p.y, r: p.r,
    startedAt: frameCount,
    endsAt:    frameCount + durFrames,
  };
  hatchBugs = [];
}
window.applyRemoteHatch = applyRemoteHatch;

// Pick a point inside the hatch radius (over water). Tries a few times in
// case the center+radius slops over land.
function jitterInHatch(h) {
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * h.r;       // uniform density across disk
    const x = h.x + Math.cos(a) * r;
    const y = h.y + Math.sin(a) * r;
    if (lake && lake.contains(x, y, 6)) return { x, y };
  }
  return null;
}

// Draw the hatch zone — no boundary ring; the player reads it from the
// concentrated surface rises and the bugs lifting off the water. Each bug
// is a tiny shape with wings (mayfly upright wings, caddis tent wings,
// midges as specks). Bugs rising drift up + outward; spent bugs fall back
// and land with a small ripple.
function drawHatchZone() {
  if (!currentHatch) return;
  push();
  noStroke();
  for (const bg of hatchBugs) {
    drawHatchBug(bg);
  }
  pop();
}

function drawHatchBug(bg) {
  // Visual altitude offset — bug appears slightly up-left of its water
  // position (top-down "lift" trick). Scale grows a touch with altitude.
  const lift  = bg.alt * 14;
  const sx    = bg.gx - lift * 0.35;
  const sy    = bg.gy - lift;
  const scale = 0.7 + bg.alt * 0.6;
  const ageFade = bg.landed
    ? Math.max(0, 1 - (bg.age - (bg.maxAge - 24)) / 24)   // quick fade after landing
    : Math.min(1, bg.age / 8);                            // pop-in
  const alpha = 220 * ageFade;

  // Shadow on the water at the GROUND position — shrinks as bug rises
  fill(0, 0, 0, 70 * (1 - bg.alt * 0.6));
  ellipse(bg.gx, bg.gy, 2.2 * scale * (1 + bg.alt * 0.4), 1.2 * scale);

  // Body + wings — silhouette varies by hatch type
  push();
  translate(sx, sy);
  // tiny wing flutter
  const flutter = Math.sin(bg.wingSeed + bg.age * 0.6);
  const wingW = 2.4 * scale * (0.8 + Math.abs(flutter) * 0.4);
  const wingH = 1.6 * scale;

  if (bg.type === 'midge') {
    // Just a tiny dark speck for midges
    fill(40, 35, 28, alpha);
    ellipse(0, 0, 1.6 * scale, 1.0 * scale);
  } else if (bg.type === 'caddis') {
    // Caddis — tent-shaped wings folded over body
    fill(60, 50, 40, alpha);
    ellipse(0, 0, 2.4 * scale, 1.2 * scale);
    fill(150, 130, 90, alpha * 0.75);
    triangle(-wingW * 0.5, 0,
              wingW * 0.5, 0,
              0,           -wingH * 0.7);
  } else if (bg.type === 'damsel' || bg.type === 'stone') {
    // Long lean body + 2 pairs of long thin wings
    fill(70, 90, 110, alpha);
    ellipse(0, 0, 3.6 * scale, 0.9 * scale);
    fill(180, 200, 220, alpha * 0.55);
    ellipse(-0.4 * scale, -wingH * 0.4, wingW * 1.4, wingH * 0.5);
    ellipse( 0.4 * scale, -wingH * 0.4, wingW * 1.4, wingH * 0.5);
    ellipse(-0.4 * scale,  wingH * 0.4, wingW * 1.1, wingH * 0.4);
    ellipse( 0.4 * scale,  wingH * 0.4, wingW * 1.1, wingH * 0.4);
  } else if (bg.type === 'baitball') {
    // Schooling fry flicks — small silver streaks
    fill(220, 230, 240, alpha);
    ellipse(0, 0, 2.6 * scale, 0.7 * scale);
    fill(80, 110, 140, alpha * 0.6);
    ellipse(-0.8 * scale, 0, 1 * scale, 0.5 * scale);
  } else {
    // Default mayfly — upright sail wings + two filament tails
    fill(80, 60, 40, alpha);
    ellipse(0, 0.2 * scale, 2.4 * scale, 1.0 * scale);
    fill(225, 220, 200, alpha * 0.8);
    // Two upright wings (sails)
    ellipse(-0.7 * scale, -wingH * 0.5, wingW * 0.7, wingH * 1.1);
    ellipse( 0.7 * scale, -wingH * 0.5, wingW * 0.7, wingH * 1.1);
    // Tail filaments
    stroke(80, 60, 40, alpha);
    strokeWeight(0.6);
    line(0, 0.5 * scale, -0.8 * scale, 1.4 * scale);
    line(0, 0.5 * scale,  0.8 * scale, 1.4 * scale);
    noStroke();
  }
  pop();
}

// Subtle HUD pill that just hints a hatch is on somewhere — no fly hint,
// no big announcement. The player still has to find the rising water and
// see what kind of bugs are coming off (or use the Sample Net tool).
function renderHatchHud() {
  const el = document.getElementById('hatch-hud');
  if (!el) return;
  if (!currentHatch || !player) {
    if (!el.classList.contains('hidden')) el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const dx = currentHatch.x - player.pos.x;
  const dy = currentHatch.y - player.pos.y;
  const dist = Math.hypot(dx, dy);
  // Only call out species type when you're already in the zone; otherwise
  // just a vague "something is rising over there".
  let label;
  if (dist < currentHatch.r) {
    label = `${currentHatch.emoji} ${currentHatch.label} · here`;
  } else {
    const ft = Math.round(dist * 0.4);
    label = `${currentHatch.emoji} rising water · ${ft}ft`;
  }
  el.innerHTML = `<span class="lbl">${escapeHtmlGlobal(label)}</span>`;
}

// ============================================================================
// Field Guide (Phase 7)
// ----------------------------------------------------------------------------
// Flip through every species with portrait + Latin name + factual blurb.
// Sourced from real-world identification references; intentionally short so
// the page stays readable on a phone.
// ============================================================================

const FIELD_GUIDE_FISH = [
  {
    id: 'bluegill', name: 'Bluegill', latin: 'Lepomis macrochirus',
    size: '6–10 inches', lakes: 'Bass Lake',
    fact: 'Easily told apart by the solid black "ear" flap on the gill cover and a copper-orange breast. Among the boldest panfish — readily strike small flies right at the surface. Spawn in saucer-shaped nests in dense colonies in late spring.',
    flies: ['Dry Fly'],
  },
  {
    id: 'pumpkinseed', name: 'Pumpkinseed', latin: 'Lepomis gibbosus',
    size: '4–8 inches', lakes: 'Bass Lake',
    fact: 'One of the most colorful North American fish: blue-green sides scrawled with orange flecks and a bright red spot on the tip of the gill flap. Surface feeders that haunt lily pads and weed edges.',
    flies: ['Dry Fly'],
  },
  {
    id: 'greenSunfish', name: 'Green Sunfish', latin: 'Lepomis cyanellus',
    size: '4–7 inches', lakes: 'Bass Lake',
    fact: 'Stockier and bigger-mouthed than other sunfish, with wavy turquoise lines along an olive-green body. Tolerates poor water quality and out-competes other panfish in disturbed habitat.',
    flies: ['Dry Fly'],
  },
  {
    id: 'redbreastSunfish', name: 'Redbreast Sunfish', latin: 'Lepomis auritus',
    size: '5–9 inches', lakes: 'Bass Lake',
    fact: 'Distinguished by a long, narrow black ear flap with a pale border and a vivid orange-red belly that flushes brighter during the spawn. Favors current-edge water near submerged wood.',
    flies: ['Dry Fly'],
  },
  {
    id: 'spottedSunfish', name: 'Spotted Sunfish', latin: 'Lepomis punctatus',
    size: '4–7 inches', lakes: 'Bass Lake',
    fact: 'Identified by rows of small reddish-orange spots along the sides over a brassy background. Common in slow southeastern streams and the dense vegetation of warmwater lakes.',
    flies: ['Dry Fly'],
  },
  {
    id: 'crappie', name: 'Black Crappie', latin: 'Pomoxis nigromaculatus',
    size: '8–14 inches', lakes: 'Bass Lake',
    fact: 'Silvery body randomly speckled with dark blotches and a tall arching dorsal fin. Schools tightly around submerged trees and logs, suspending in mid-water — drop a nymph slowly through them.',
    flies: ['Nymph'],
  },
  {
    id: 'yellowPerch', name: 'Yellow Perch', latin: 'Perca flavescens',
    size: '6–12 inches', lakes: 'Bass Lake · Alpine Lake',
    fact: 'Golden-yellow flanks with six to nine bold dark vertical bars and bright orange lower fins. Travels in tight schools through cool weedy water, equally at home in warm farm ponds and high mountain lakes.',
    flies: ['Nymph'],
  },
  {
    id: 'bass', name: 'Largemouth Bass', latin: 'Micropterus salmoides',
    size: '12–22 inches', lakes: 'Bass Lake',
    fact: 'The classic warmwater predator: dark olive-green back, broken horizontal band along the side, and a jaw that extends past the eye. Ambushes prey from cover — lay a wooly bugger near a log and strip it past.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'smallmouthBass', name: 'Smallmouth Bass', latin: 'Micropterus dolomieu',
    size: '10–18 inches', lakes: 'Bass Lake',
    fact: 'Bronze body with broken vertical bars and red-tinged eyes; jaw stops at mid-eye, hence "smallmouth." Prefers cooler, rockier water than its largemouth cousin and fights pound-for-pound harder than almost anything.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'chainPickerel', name: 'Chain Pickerel', latin: 'Esox niger',
    size: '18–26 inches', lakes: 'Bass Lake',
    fact: 'Olive flanks crossed by a striking dark chain-link pattern, with a duck-billed snout full of needle teeth. Solitary ambush hunter that lies motionless along weed edges, then strikes with explosive speed.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'northernPike', name: 'Northern Pike', latin: 'Esox lucius',
    size: '24–40+ inches', lakes: 'Bass Lake',
    fact: 'A torpedo of teeth — dark green flanks marked with rows of pale bean-shaped spots. Apex freshwater predator; mostly eats fish but won\'t hesitate at frogs, ducklings, or other pike. Use heavy leader.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'rainbowTrout', name: 'Rainbow Trout', latin: 'Oncorhynchus mykiss',
    size: '8–20 inches', lakes: 'Alpine Lake',
    fact: 'Silvery body shot through with a pink-to-crimson lateral band and densely freckled with small black spots. Native to Pacific drainages; widely stocked across the world for sport fishing.',
    flies: ['Dry Fly'],
  },
  {
    id: 'brookTrout', name: 'Brook Trout', latin: 'Salvelinus fontinalis',
    size: '6–14 inches', lakes: 'Alpine Lake',
    fact: 'Technically a char, not a true trout. Dark olive back with wormlike yellow vermiculations, red spots circled by blue halos, and snow-white edges on the lower fins. Eastern North America\'s native salmonid.',
    flies: ['Nymph'],
  },
  {
    id: 'brownTrout', name: 'Brown Trout', latin: 'Salmo trutta',
    size: '10–22 inches', lakes: 'Alpine Lake',
    fact: 'European introduction now naturalized across cold waters worldwide. Yellow-gold flanks dotted with large black and red spots ringed in pale halos. Wary, long-lived, and gets considerably bigger than other trout in the same water.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'cutthroatTrout', name: 'Cutthroat Trout', latin: 'Oncorhynchus clarkii',
    size: '8–16 inches', lakes: 'Alpine Lake',
    fact: 'Named for the bright orange-red slash mark under each side of the lower jaw. Native to western North America\'s clear cold streams; the state fish of seven U.S. states.',
    flies: ['Wooly Bugger'],
  },
];

// Birds you'll see on or above the lake. No pixel art yet, so the
// portrait box uses a giant emoji as a placeholder.
const FIELD_GUIDE_BIRDS = [
  {
    id: 'mallard', name: 'Mallard Duck', latin: 'Anas platyrhynchos',
    img: 'images/mallard.png', icon: '🦆', size: '~22 inches', lakes: 'Bass Lake · Alpine Lake',
    fact: 'The most widespread dabbling duck in the world. Drakes have an iridescent green head and yellow bill; hens are streaky brown for nest camouflage. Dabbles head-down in shallows for seeds, plants, and aquatic insects. Pairs in spring, broods follow the hen in single file.',
  },
  {
    id: 'baldEagle', name: 'Bald Eagle', latin: 'Haliaeetus leucocephalus',
    img: 'images/bald-eagle.png', icon: '🦅', size: '~32 inches · 7 ft wingspan', lakes: 'Bass Lake · Alpine Lake',
    fact: 'The continent\'s iconic raptor. Adults have a stark white head and tail; juveniles are mottled brown for the first 4-5 years. Soars on flat wings looking for fish near the surface — drops feet-first to snatch them. Pairs mate for life and reuse the same massive stick nest year after year.',
  },
  {
    id: 'osprey', name: 'Osprey', latin: 'Pandion haliaetus',
    img: 'images/osprey.png', icon: '🪶', size: '~24 inches', lakes: 'Bass Lake · Alpine Lake',
    fact: 'The "fish hawk" — almost entirely piscivorous. Hovers 30-100 ft above the water, then folds its wings and plunges feet-first. Reversible outer toes and spiny pads on the feet grip slippery fish. Often carries the fish head-first to reduce drag.',
  },
  {
    id: 'kingfisher', name: 'Belted Kingfisher', latin: 'Megaceryle alcyon',
    img: 'images/belted-kingfisher.png', icon: '🐦', size: '~13 inches', lakes: 'Bass Lake · Alpine Lake',
    fact: 'Stocky, big-headed bird with a shaggy crest and a loud rattling call when flushed. Perches on overhanging branches, then dives headfirst for small fish. Females have a rust-colored belt across the chest — one of the few North American birds where the female is more colorful than the male.',
  },
  {
    id: 'greatBlueHeron', name: 'Great Blue Heron', latin: 'Ardea herodias',
    img: 'images/great-blue-heron.png', icon: '🪿', size: '~46 inches · 6 ft wingspan', lakes: 'Bass Lake',
    fact: 'The largest North American heron. Stands motionless in shallow water for minutes at a time, then spears fish or frogs with a lightning thrust of its dagger-like bill. Flies with a slow deliberate wingbeat and a folded "S" neck.',
  },
  {
    id: 'commonLoon', name: 'Common Loon', latin: 'Gavia immer',
    img: 'images/common-loon.png', icon: '🐦', size: '~30 inches', lakes: 'Alpine Lake',
    fact: 'A signature voice of northern wilderness lakes — the eerie tremolo and yodel calls travel for miles. Loons are heavy-bodied with legs set far back on the body, perfect for underwater pursuit of fish. They can dive over 200 feet. Solid bones (uncommon in birds) give them dive ballast.',
  },
];

// Plants in and around the lakes.
const FIELD_GUIDE_PLANTS = [
  {
    id: 'waterLily', name: 'White Water Lily', latin: 'Nymphaea odorata',
    img: 'images/water-lily.png', icon: '🪷', size: 'Pad: 4–12 in across', lakes: 'Bass Lake',
    fact: 'Floating pads anchored to the bottom by long flexible stalks. Pads create shaded cover that panfish (especially pumpkinseed and bluegill) hide under. White fragrant flowers open in the morning and close by mid-afternoon. Important nursery cover for small bass too.',
  },
  {
    id: 'cattail', name: 'Common Cattail', latin: 'Typha latifolia',
    img: 'images/cattail.png', icon: '🌾', size: '4–8 feet tall', lakes: 'Bass Lake',
    fact: 'Tall reedy shoreline plant with the distinctive brown sausage-shaped flower spike. Forms dense stands at the water\'s edge that filter runoff, slow wave action, and shelter nesting birds. Roots, shoots, and pollen are all edible — sometimes called the "supermarket of the swamps."',
  },
  {
    id: 'pondweed', name: 'Pondweed', latin: 'Potamogeton spp.',
    img: 'images/pondweed.png', icon: '🌿', size: 'Mats: ankle-deep to 12+ ft', lakes: 'Bass Lake · Alpine Lake',
    fact: 'Submerged aquatic plants that grow in mats just under the surface. Provide oxygen, hide larval and juvenile fish, and host the aquatic insects that feed everything else. Heavy mats can choke navigation and indicate over-rich (eutrophic) water.',
  },
  {
    id: 'milfoil', name: 'Eurasian Watermilfoil', latin: 'Myriophyllum spicatum',
    img: 'images/milfoil.png', icon: '⚠️', size: 'Up to 20 ft long', lakes: 'INVASIVE',
    fact: 'Invasive submerged plant introduced from Europe and Asia. Spreads from broken fragments — a single boat trailered with milfoil to a new lake can start an infestation. Forms dense mats that crowd out native plants and degrade fishing. Wash boats and waders between lakes.',
  },
  {
    id: 'whitePine', name: 'Eastern White Pine', latin: 'Pinus strobus',
    img: 'images/white-pine.png', icon: '🌲', size: '50–80 feet tall', lakes: 'Bass Lake',
    fact: 'Soft long needles bundled in 5s — the only Eastern pine with this trait ("W-H-I-T-E" mnemonic). Towering tree of mature New England forests. Branches that hang out over water create classic largemouth bass cover from fallen tops and shaded edges.',
  },
  {
    id: 'engelmannSpruce', name: 'Engelmann Spruce', latin: 'Picea engelmannii',
    img: 'images/spruce.png', icon: '🌲', size: '70–115 feet tall', lakes: 'Alpine Lake',
    fact: 'Dominant high-elevation conifer of the Rocky Mountains. Short stiff square needles all the way around the twig. Tolerates short cool summers and bitter winters; common at treeline. Wood is the favored material for spruce-top guitars and violins.',
  },
  {
    id: 'redMaple', name: 'Red Maple', latin: 'Acer rubrum',
    img: 'images/maple.png', icon: '🍁', size: '40–60 feet tall', lakes: 'Bass Lake',
    fact: 'One of the most abundant deciduous trees in eastern North America. Bright red flowers in early spring, red samaras in summer, and the show-stopping crimson fall color the species is named for. Frequently overhangs warmwater lakes and ponds.',
  },
];

// Limnology — the science of inland waters. Concepts you'd see referenced
// in a fisheries biology course.
const FIELD_GUIDE_SCIENCE = [
  {
    id: 'thermocline', name: 'Thermocline', latin: 'Lake stratification',
    img: 'images/thermocline.jpg', icon: '🌡️', size: 'Typically 10–30 ft deep', lakes: 'Both lakes (summer)',
    fact: 'The narrow depth zone in summer where water temperature drops sharply over just a few feet. Above it (the epilimnion) is warm and oxygen-rich; below it (the hypolimnion) is cold, dark, and oxygen-poor. Many fish stage right at the thermocline because food and oxygen are both available there.',
  },
  {
    id: 'turnover', name: 'Lake Turnover', latin: 'Spring and fall mixing',
    img: 'images/turnover.jpg', icon: '🔄', size: 'Whole-water-column event', lakes: 'Both lakes',
    fact: 'Twice a year, when surface water reaches ~39°F (water\'s densest temp), the entire lake mixes top to bottom. This re-oxygenates the deep water and stirs up nutrients from the bottom. Fall turnover often coincides with a few days of poor fishing as the water "rolls."',
  },
  {
    id: 'eutrophication', name: 'Eutrophication', latin: 'Nutrient loading',
    img: 'images/eutrophication.jpg', icon: '🌊', size: 'Lake-wide gradual change', lakes: 'Especially Bass Lake',
    fact: 'A lake\'s slow march from clear and oligotrophic (low nutrient) to murky and eutrophic (high nutrient). Lawn fertilizer, septic leakage, and shoreline development accelerate the process by decades. Symptoms: algal blooms, weed choking, fish kills, lost cold-water species.',
  },
  {
    id: 'dissolvedOxygen', name: 'Dissolved Oxygen', latin: 'mg/L (ppm)',
    img: 'images/dissolved-oxygen.jpg', icon: '💧', size: 'Trout: ≥5 ppm · Bass: ≥3 ppm', lakes: 'Both lakes',
    fact: 'The oxygen molecules dissolved in water. Cold water holds more O₂ than warm water — that\'s why trout thrive in alpine lakes and die in warm ones. Plants make O₂ by day and consume it by night. Late summer "fish kills" usually happen at dawn after a warm cloudy week.',
  },
  {
    id: 'invasive', name: 'Invasive Species', latin: 'Aquatic invaders',
    img: 'images/invasive.webp', icon: '⚠️', size: 'Microscopic to several feet', lakes: 'Both lakes',
    fact: 'Non-native species that out-compete the native community. Common offenders: zebra mussels, Eurasian milfoil, rusty crayfish, snakehead, Asian carp. Always clean, drain, and dry your boat and waders between waters — a single fragment or hitchhiking larva can ruin a lake for decades.',
  },
  {
    id: 'watershed', name: 'Watershed', latin: 'Drainage basin',
    img: 'images/watershed.jpg', icon: '🗺️', size: 'Square miles to thousands', lakes: 'Both lakes',
    fact: 'The total land area that drains into a lake. Everything that happens on the watershed — a logging cut, a road salt spread, a farm spill — eventually reaches the lake. Healthy watersheds with intact forests and wetlands act as giant filters that protect water quality.',
  },
  {
    id: 'pH', name: 'pH & Alkalinity', latin: 'Acidity buffering',
    img: 'images/ph.jpg', icon: '🧪', size: 'Good water: pH 6.5–8.5', lakes: 'Both lakes',
    fact: 'pH is the acidity of the water; alkalinity is its ability to resist pH change. Alpine lakes sitting on granite have low alkalinity and are vulnerable to acid rain. Limestone basins (bass-lake country) buffer themselves naturally and rarely swing.',
  },
  {
    id: 'riparian', name: 'Riparian Buffer', latin: 'Shoreline zone',
    img: 'images/riparian-buffer.jpg', icon: '🌿', size: '25–100 ft wide ideally', lakes: 'Both lakes',
    fact: 'The strip of native vegetation along the shore. It filters runoff, holds the bank against erosion, shades the water, drops insect food into the lake, and provides nesting cover. Lakefront owners who mow to the water\'s edge degrade fisheries faster than almost anything else.',
  },
  {
    id: 'foodWeb', name: 'Food Web', latin: 'Trophic cascade',
    icon: '🔗', size: '4–5 trophic levels', lakes: 'Both lakes',
    fact: 'Sunlight → algae and plants → zooplankton and aquatic insects → small fish (bluegill, perch, minnows) → predators (bass, pike, eagles). Remove one link — a chemical that kills bugs, a stocking that removes prey — and the whole web reshuffles, sometimes for years.',
  },
];

// Common fly-fishing insects. Each entry mentions a real-world pattern
// that imitates it (Adams, Elk Hair Caddis, etc.) and which in-game fly
// is closest. Lakes field describes the habitat instead of a specific
// lake since most insects live across both.
const FIELD_GUIDE_INSECTS = [
  {
    id: 'mayfly', name: 'Mayfly', latin: 'Order Ephemeroptera',
    img: 'images/mayfly.png', icon: '🪶', size: '3–15 mm body', lakes: 'Both lakes · stream inlets',
    fact: 'The signature aquatic insect of fly fishing. Adults hold upright sail-like wings and trail two or three filament tails; many species live less than 24 hours as adults (hence "ephemeral"). Trout key on whichever life stage is most available — nymphs along the bottom, emergers in the surface film, duns drifting on top after hatching, and spinners after they mate and die. The Adams dry fly is the classic generic dun imitation.',
    flies: ['Dry Fly', 'Nymph'],
  },
  {
    id: 'caddisfly', name: 'Caddisfly', latin: 'Order Trichoptera',
    img: 'images/caddisfly.png', icon: '🦋', size: '6–25 mm body', lakes: 'Both lakes · cold streams',
    fact: 'Mothy-looking adults that hold their wings flat over the back like a tent. Larvae build protective cases of pebbles, sand, sticks, or leaves cemented together with silk — flip over a streambed rock and you\'ll find them clinging by the dozen. Pupae rise to the surface in evasive fluttering runs that trigger aggressive strikes. The Elk Hair Caddis is the iconic dry-fly imitation.',
    flies: ['Dry Fly', 'Nymph'],
  },
  {
    id: 'stonefly', name: 'Stonefly', latin: 'Order Plecoptera',
    img: 'images/stonefly.png', icon: '🪲', size: '10–50 mm body', lakes: 'Cold rocky rivers',
    fact: 'Big, flat-bodied insects that NEED cold, well-oxygenated water — finding them means the stream is healthy. Nymphs live on the streambed for one to three years, then crawl ONTO rocks (not up through the surface) to molt into adults. Western salmonflies and golden stones are enormous trout food. Pat\'s Rubber Legs is the go-to nymph imitation.',
    flies: ['Nymph'],
  },
  {
    id: 'midge', name: 'Midge', latin: 'Family Chironomidae',
    img: 'images/midge.png', icon: '🦟', size: '1–10 mm body', lakes: 'Both lakes · year-round',
    fact: 'Tiny non-biting mosquito relatives. Often the only food available in winter and very early spring. Larvae are red wormlike "bloodworms"; pupae rise toward the surface as a thread suspended just below the film, sometimes for hours. Tie them on tiny hooks — #18 to #24. Griffith\'s Gnat (dry) and Zebra Midge (nymph) are the standard patterns.',
    flies: ['Dry Fly', 'Nymph'],
  },
  {
    id: 'damselfly', name: 'Damselfly Nymph', latin: 'Suborder Zygoptera',
    img: 'images/damselfly-nymph.png', icon: '🪲', size: '15–40 mm long', lakes: 'Both lakes · weed edges',
    fact: 'Slim predatory aquatic nymph with three leaf-shaped gills trailing from the tail. Stalks weed beds hunting mosquito larvae and smaller invertebrates. When ready to emerge it migrates toward the shoreline and crawls up an emergent stem to molt — that migration triggers a feeding frenzy among bass, bluegill, and trout alike.',
    flies: ['Nymph'],
  },
  {
    id: 'dragonfly', name: 'Dragonfly Nymph', latin: 'Suborder Anisoptera',
    img: 'images/dragonfly-nymph.png', icon: '🪲', size: '25–50 mm long', lakes: 'Both lakes · silty bottoms',
    fact: 'The damselfly\'s stocky, bulldog cousin. Hunts small fish and other insects on the bottom, then jets forward by squirting water from its abdomen. Dragonfly nymphs are the biggest single insect meal in many lakes — big trout, bass, and pike all key on them. The hatch is theatrical: nymphs crawl out on emergent plants and split open to release the adult.',
    flies: ['Nymph', 'Wooly Bugger'],
  },
  {
    id: 'hellgrammite', name: 'Hellgrammite', latin: 'Family Corydalidae',
    img: 'images/hellgrammite.png', icon: '🐛', size: '25–75 mm long', lakes: 'Cold rocky rivers',
    fact: 'Fearsome aquatic larva of the dobsonfly. Lives two or three years under rocks in fast, cold rivers eating other insects and small fish. Looks like a centipede crossed with a worm — and bites hard if handled carelessly. Smallmouth bass dinner-bell; black streamers fished slowly along the bottom imitate them.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'scud', name: 'Scud', latin: 'Order Amphipoda',
    img: 'images/scud.png', icon: '🦐', size: '5–25 mm long', lakes: 'Both lakes · tailwaters',
    fact: 'Not technically an insect — a tiny pale-orange or olive freshwater crustacean — but fly anglers lump them in. Look like miniature shrimp scuttling through weed mats. In stillwater and tailwaters where mayfly hatches are sparse, trout cruise feed on scuds non-stop. Pink and UV Scud patterns drifted slowly through weeds are deadly.',
    flies: ['Nymph'],
  },
  {
    id: 'terrestrial', name: 'Terrestrials', latin: 'Land insects',
    img: 'images/ant.png', icon: '🦗', size: '6–80 mm body', lakes: 'Summer · all waters',
    fact: 'Grasshoppers, ants, beetles, crickets, and cicadas that fall in from overhanging grass or trees. Especially important in late summer when aquatic hatches taper off. Fish them tight to the bank where wind and gravity deliver them. The hopper-dropper rig — a foam grasshopper on the surface with a nymph dangling 18-24″ below — is one of the most productive summer setups for trout AND bass.',
    flies: ['Dry Fly', 'Nymph'],
  },
  {
    id: 'crayfish', name: 'Crayfish', latin: 'Family Cambaridae',
    img: 'images/crayfish.png', icon: '🦞', size: '25–150 mm', lakes: 'Both lakes · rocky bottoms',
    fact: 'Lobster cousins that scuttle backwards along rocky bottoms in shallow water. Among the largest single food items in many warmwater lakes. Smallmouth bass adore them; pike and big brown trout eat them too. Olive and rust streamers fished slowly along the bottom — with the hook riding point-up to avoid snagging — imitate the natural retreat motion.',
    flies: ['Wooly Bugger'],
  },
];

// Bait fish — the small forage fish that gamefish eat. What's here drives
// which streamer pattern to throw and where to throw it. Surfaced in the
// Sample Net readout as well.
const FIELD_GUIDE_BAIT = [
  {
    id: 'goldenShiner', name: 'Golden Shiner', latin: 'Notemigonus crysoleucas',
    img: 'images/golden-shiner.png', icon: '🐟', size: '75–250 mm', lakes: 'Bass Lake · weed beds',
    fact: 'A deep-bodied, olive-and-gold minnow that schools through warm-water weed beds and lily-pad pockets. The largest North American shiner — big shiners are a staple meal for largemouth bass, pike, and chain pickerel. Olive-and-gold streamers (Clouser, Zonker) fished slowly along weed edges imitate a stunned or wounded shiner — the silhouette and a flash of belly are what triggers the eat.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'fatheadMinnow', name: 'Fathead Minnow', latin: 'Pimephales promelas',
    img: 'images/fathead-minnow.png', icon: '🐟', size: '50–100 mm', lakes: 'Bass Lake · logs & snags',
    fact: 'Stubby, blunt-nosed minnow built to survive almost any water — low oxygen, muddy bottoms, summer heat. Spawning males turn jet-black with a fleshy bump on the head ("fathead"). Hover in big loose schools near submerged logs, brush piles, and dock pilings. Black and olive baitfish patterns fished tight to wood structure are deadly on bass that are ambushing them from cover.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'emeraldShiner', name: 'Emerald Shiner', latin: 'Notropis atherinoides',
    img: 'images/emerald-shiner.png', icon: '🐟', size: '60–110 mm', lakes: 'Bass Lake · open water',
    fact: 'Slender, semi-translucent silver minnow with a faint emerald-green back stripe. Schools cruise open water in vast clouds, flickering as they turn in unison — a panic flash from a thousand fish at once is what attracts predators. White-and-pearl Clouser Minnows or small Zonkers ripped through the column imitate a fleeing emerald. Walleye, smallmouth, and largemouth all key on them.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'bluegillFry', name: 'Bluegill Fry', latin: 'Lepomis macrochirus (juvenile)',
    img: 'images/bluegill-fry.png', icon: '🐟', size: '20–60 mm', lakes: 'Bass Lake · lily pads',
    fact: 'Baby bluegill that hatch by the thousands in spring and hide under lily pads, dock pilings, and overhanging banks. Big bass and pike cruise the shoreline picking them off all summer. A small olive-and-yellow Wooly Bugger or a panfish-pattern streamer twitched along the pad edges imitates them — and often gets eaten by the very adult bluegill whose offspring it\'s pretending to be.',
    flies: ['Wooly Bugger', 'Nymph'],
  },
  {
    id: 'sculpin', name: 'Sculpin', latin: 'Family Cottidae',
    img: 'images/sculpin.png', icon: '🐟', size: '50–150 mm', lakes: 'Alpine Lake · rocky bottoms',
    fact: 'Big-headed, mottled-brown bottom hugger with oversized pectoral fins that act like wings to plant it against the rocks. Sculpin don\'t school — they ambush — and they almost never leave the bottom. A weighted Muddler or olive sculpin pattern crawled tight to the rocks imitates one perfectly. Browns and big rainbows in cold water inhale them. Dead-drift through pocket water or strip slowly across gravel.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'smelt', name: 'Smelt', latin: 'Family Osmeridae',
    img: 'images/smelt.png', icon: '🐟', size: '100–200 mm', lakes: 'Alpine Lake · deep water',
    fact: 'Slim, silver, slightly translucent forage fish of deep cold lakes — the primary food of lake trout and big landlocked salmon. Smelt school by the thousand and migrate up the water column to feed at dusk, which is also when trout feed hardest on them. Long white-and-blue streamers (Zonker, Deceiver) on a sink-tip line dragged through the column at last light is the classic presentation.',
    flies: ['Wooly Bugger'],
  },
  {
    id: 'troutFry', name: 'Trout Fry', latin: 'Oncorhynchus / Salvelinus (juvenile)',
    img: 'images/trout-fry.png', icon: '🐟', size: '20–70 mm', lakes: 'Alpine Lake · weed edges',
    fact: 'Last year\'s trout, now finger-length and trying not to become this year\'s meal. Hide in shallow weed cover near inlets where they were born. Adult trout — and especially big browns — are unapologetic cannibals; "matuka" and parr-marked streamers stripped along weed edges trigger savage strikes. Use a slightly faster retrieve than you would for a wounded baitfish; healthy fry dart.',
    flies: ['Wooly Bugger'],
  },
];

// Fishing knowledge — fundamentals every fly angler learns. Concept-level
// entries (no portrait) covering reading water, gear, casting, fly choice,
// playing fish, and catch-and-release ethics.
const FIELD_GUIDE_KNOWLEDGE = [
  {
    id: 'matchTheHatch', name: 'Matching the Hatch', latin: 'The first rule',
    icon: '🪶', size: '—', lakes: 'Every water',
    fact: 'When fish are keyed on a specific insect they refuse anything else, no matter how pretty. The fix: identify what bugs are coming off the water — size, color, silhouette — and pick a fly that matches all three. Watch the surface for rises and the air for what\'s flying. When you can\'t see it, lift a rock or use the sample net to see what\'s in the water column.',
  },
  {
    id: 'readingWater', name: 'Reading the Water', latin: 'Where fish live',
    icon: '🌊', size: '—', lakes: 'Every water',
    fact: 'Fish hold where current delivers food while letting them rest. On streams that means seams (where fast water meets slow), pocket water behind boulders, and undercut banks. On lakes: weed lines, drop-offs, submerged structure (logs, snags), wind-blown shores, and inlet/outlet currents. The first 30 seconds at a new spot should be looking, not casting.',
  },
  {
    id: 'rodReel', name: 'Rod & Reel', latin: 'Weight and action',
    icon: '🎣', size: '#1–#14 line weight', lakes: 'Match to species',
    fact: 'Fly rods are rated by line weight: #2–#4 for tiny streams and panfish, #5–#6 for trout and bass on most water, #7–#9 for big fish or windy days, #10+ for saltwater. The rod\'s ACTION (how it flexes) matters too — slow rods bend deep and load with little line; fast rods stay stiff and cast for distance. The reel mostly stores line; the drag matters when a big fish runs.',
  },
  {
    id: 'flyLines', name: 'Fly Line Types', latin: 'Floating, sinking, in-between',
    icon: '🧶', size: 'Matched to rod weight', lakes: 'Every water',
    fact: 'A fly line\'s WEIGHT casts the fly (unlike spin gear, where the LURE casts the line). Floating lines (WF or DT) for dry flies and shallow nymphs. Sink-tip lines drop the fly to mid-water for streamers. Full-sink lines for deep stillwater work. Color matters less than the taper: weight-forward (WF) for distance, double-taper (DT) for delicate presentation.',
  },
  {
    id: 'leaderTippet', name: 'Leader & Tippet', latin: 'The invisible connection',
    icon: '🪢', size: '7.5–12 ft total · 5X–7X tippet',
    lakes: 'Every water',
    fact: 'The leader is the tapered mono between the fly line and your fly — heavier at the butt, narrowing to the fine tippet. Tippet is rated by "X": higher X = finer line (5X is about 5 lb, 7X about 2 lb). Use lighter tippet in clear water and for small flies; heavier when chasing big fish in cover. Replace the last 12–18 inches after every few flies.',
  },
  {
    id: 'flySelection', name: 'Fly Selection', latin: 'Right pattern, right time',
    icon: '🦟', size: '—', lakes: 'Every water',
    fact: 'Three quick rules. (1) Match what\'s naturally available — see Matching the Hatch. (2) When nothing\'s showing, go SMALLER than you think for clear water and BIGGER for stained. (3) Color usually matters less than profile and movement — a dead-drift natural beats a flashy pattern dragging across the current.',
  },
  {
    id: 'casting', name: 'Casting Mechanics', latin: 'The 10-and-2 myth',
    icon: '🎯', size: '—', lakes: 'Every water',
    fact: 'A fly cast is about loading the rod with line weight, then unloading it forward. Stop the rod CRISPLY at the front and back of the stroke — drifting through the stop is the #1 mistake. Keep your wrist locked; the elbow drives. The line follows the rod tip, so wherever you point at the stop is where the fly goes. Power on demand, not muscle.',
  },
  {
    id: 'setHook', name: 'Setting the Hook', latin: 'The strike',
    icon: '⚡', size: '—', lakes: 'Every water',
    fact: 'Trout: a SHORT lift of the rod tip ("trout set") drives the hook home without ripping the fly out. Bass and pike: a hard sideways "strip set" with the line hand keeps the fly buried in their jaw. Setting too hard on trout breaks tippet; setting too softly on bass means the fly pulls free. The hook should always be sharp — most "lost fish" were never actually hooked.',
  },
  {
    id: 'playLand', name: 'Playing & Landing', latin: 'Fighting fair',
    icon: '🤝', size: '—', lakes: 'Every water',
    fact: 'Keep the rod up at ~45° so it cushions runs through the bend. Apply side-pressure (rod over to one side) to turn a running fish — straight back puts max load on the tippet. Let big fish run against the reel\'s drag; don\'t palm the spool. Land the fish quickly so it recovers; an exhausted fish dies even after release. A rubber-mesh net is gentler than a hand grip.',
  },
  {
    id: 'catchRelease', name: 'Catch & Release', latin: 'Leave them swimming',
    icon: '♻️', size: '—', lakes: 'Every water',
    fact: 'Use barbless hooks (pinch the barb down with pliers). Keep the fish wet — every second out of water is brutal. Touch with wet hands only; dry skin strips their protective slime. Support the body horizontally; never hang a fish by its lower jaw. Revive in calm flow facing the current until it kicks free. Photograph quickly. The fish you release lives to be caught again.',
  },
  {
    id: 'safety', name: 'Safety', latin: 'Come home tomorrow',
    icon: '🦺', size: '—', lakes: 'Every water',
    fact: 'Wear a PFD on any boat — even an inflatable kayak. Lightning kills more anglers than anything else; off the water at the first rumble. Watch for snakes on warmwater banks and slippery rocks on coldwater streams. Hooks in skin: push it through, snip the barb, back the shank out — or just go to urgent care. Hypothermia onsets fast in alpine water; layers and a change of clothes save lives.',
  },
];

// All categories — order here defines the tab order.
const FIELD_GUIDE = {
  fish:      { label: 'Fish',         entries: FIELD_GUIDE_FISH },
  bait:      { label: 'Bait Fish',    entries: FIELD_GUIDE_BAIT },
  insects:   { label: 'Insects',      entries: FIELD_GUIDE_INSECTS },
  birds:     { label: 'Birds',        entries: FIELD_GUIDE_BIRDS },
  plants:    { label: 'Plants',       entries: FIELD_GUIDE_PLANTS },
  science:   { label: 'Lake Science', entries: FIELD_GUIDE_SCIENCE },
  knowledge: { label: 'Fly Fishing',  entries: FIELD_GUIDE_KNOWLEDGE },
};
const FIELD_GUIDE_CATEGORIES = Object.keys(FIELD_GUIDE);

let guideCategory = 'fish';
let guideIndex = 0;

function wireFieldGuide() {
  const modal = document.getElementById('guide');
  if (!modal) return;
  const openBtn  = document.getElementById('guide-button');
  const closeBtn = document.getElementById('guide-close-x');
  const prevBtn  = document.getElementById('guide-prev');
  const nextBtn  = document.getElementById('guide-next');

  openBtn?.addEventListener('click', () => {
    modal.classList.remove('hidden');
    renderGuide();
  });
  closeBtn?.addEventListener('click', () => modal.classList.add('hidden'));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

  // Active category's entries shortcut
  function activeEntries() { return FIELD_GUIDE[guideCategory].entries; }

  prevBtn?.addEventListener('click', () => {
    const len = activeEntries().length;
    guideIndex = (guideIndex - 1 + len) % len;
    renderGuide();
  });
  nextBtn?.addEventListener('click', () => {
    const len = activeEntries().length;
    guideIndex = (guideIndex + 1) % len;
    renderGuide();
  });

  // Keyboard arrows when the guide is open
  window.addEventListener('keydown', (e) => {
    if (modal.classList.contains('hidden')) return;
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'ArrowLeft')  { prevBtn?.click(); e.preventDefault(); }
    if (e.key === 'ArrowRight') { nextBtn?.click(); e.preventDefault(); }
    if (e.key === 'Escape')     { modal.classList.add('hidden'); }
  });

  // Category tab row
  const tabs = document.getElementById('guide-tabs');
  if (tabs) {
    tabs.innerHTML = FIELD_GUIDE_CATEGORIES.map(cat =>
      `<button class="guide-tab" data-cat="${cat}">${escapeHtmlGlobal(FIELD_GUIDE[cat].label)}</button>`
    ).join('');
    tabs.querySelectorAll('.guide-tab').forEach(b => {
      b.addEventListener('click', () => {
        guideCategory = b.dataset.cat;
        guideIndex = 0;
        buildGuideThumbs();
        renderGuide();
      });
    });
  }

  buildGuideThumbs();
}

// Rebuild the thumbnail strip for the current category. Called when the
// category changes (different entries) or on initial wire-up.
function buildGuideThumbs() {
  const thumbs = document.getElementById('guide-thumbs');
  if (!thumbs) return;
  const entries = FIELD_GUIDE[guideCategory].entries;
  thumbs.innerHTML = entries.map((entry, i) => {
    // Priority: entry.img (custom-supplied art) -> speciesPortraits (fish)
    // -> emoji fallback.
    const portrait = entry.img || speciesPortraits[entry.id];
    const inner = portrait
      ? `<img src="${escapeHtmlGlobal(portrait)}" alt="" />`
      : `<span class="thumb-emoji">${escapeHtmlGlobal(entry.icon || '·')}</span>`;
    return `<button class="guide-thumb" data-i="${i}" title="${escapeHtmlGlobal(entry.name)}">${inner}</button>`;
  }).join('');
  thumbs.querySelectorAll('.guide-thumb').forEach(b => {
    b.addEventListener('click', () => {
      guideIndex = parseInt(b.dataset.i, 10) || 0;
      renderGuide();
    });
  });
}

function renderGuide() {
  const entries = FIELD_GUIDE[guideCategory].entries;
  const e = entries[guideIndex];
  if (!e) return;
  const $ = (id) => document.getElementById(id);

  // Highlight active category tab
  document.querySelectorAll('#guide-tabs .guide-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.cat === guideCategory);
  });

  // Portrait: entry.img first (custom-supplied), then the fish
  // speciesPortraits map, then fall back to the entry.icon emoji.
  const portrait = e.img || speciesPortraits[e.id];
  const portraitWrap = document.querySelector('#guide .guide-portrait-wrap');
  const img = $('guide-portrait');
  if (portrait && img) {
    img.src = portrait; img.alt = e.name;
    img.style.display = '';
    if (portraitWrap) portraitWrap.querySelector('.guide-emoji')?.remove();
  } else if (img) {
    img.style.display = 'none';
    if (portraitWrap) {
      let emojiEl = portraitWrap.querySelector('.guide-emoji');
      if (!emojiEl) {
        emojiEl = document.createElement('div');
        emojiEl.className = 'guide-emoji';
        portraitWrap.appendChild(emojiEl);
      }
      emojiEl.textContent = e.icon || '📖';
    }
  }

  if ($('guide-name'))   $('guide-name').textContent  = e.name;
  if ($('guide-latin'))  $('guide-latin').textContent = e.latin;
  if ($('guide-meta'))   $('guide-meta').innerHTML =
    `<span>Size</span><span>${escapeHtmlGlobal(e.size)}</span>` +
    `<span>Found in</span><span>${escapeHtmlGlobal(e.lakes)}</span>`;
  if ($('guide-fact'))   $('guide-fact').textContent = e.fact;
  if ($('guide-flies'))  $('guide-flies').innerHTML  = (e.flies || [])
    .map(f => `<span class="guide-fly-chip">${escapeHtmlGlobal(f)}</span>`).join('');
  if ($('guide-pageno')) $('guide-pageno').textContent = `${guideIndex + 1} / ${entries.length}`;
  // Highlight current thumb + scroll it into view
  document.querySelectorAll('#guide-thumbs .guide-thumb').forEach((b, i) => {
    b.classList.toggle('active', i === guideIndex);
    if (i === guideIndex) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  });
}

function drawChatBubble(cx, cy, text) {
  push();
  translate(cx, cy - 56);
  if (typeof zoom === 'number' && zoom > 0) scale(1 / zoom);
  textAlign(CENTER, CENTER);
  textSize(12);
  textFont('-apple-system, system-ui, sans-serif');
  const w = Math.max(40, textWidth(text) + 18);
  const h = 22;
  noStroke();
  fill(245, 245, 240, 235);
  rectMode(CENTER);
  rect(0, 0, w, h, 6);
  // Pointer below
  triangle(-5, h/2 - 1, 5, h/2 - 1, 0, h/2 + 6);
  rectMode(CORNER);
  fill(30, 40, 35, 240);
  text(text, 0, 1);
  pop();
}

