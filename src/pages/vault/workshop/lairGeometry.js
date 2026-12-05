/**
 * Robot Lair room geometry (4 Dec 2026), all in the room picture's pixels (public/vault/lair/robot-lair.webp, 1933 x 1103).
 * Kept apart from RobotLair.js so scripts can draw it over the picture to check it
 * (scripts/vault-models/lair-geometry-debug.mjs).
 *
 * The floor is an isometric grid in the robot sprites' own projection (30 deg up, turned 45 deg): a step along world +X
 * goes down-right on screen, along world +Z down-left, both at half slope. One cell is CELL metres.
 */
export const ROOM = { src: '/vault/lair/robot-lair.webp', w: 1933, h: 1103 };
export const PX_PER_M = 340 / 2.8; // a sprite frame (2.8 m across) drawn 340 px wide
export const CELL = 0.4;
export const ORIGIN = [960, 700];
const UX = Math.SQRT1_2 * CELL * PX_PER_M;
const UY = 0.5 * Math.SQRT1_2 * CELL * PX_PER_M;

/** Floor cell (u, v) -> room px of its centre. */
export const cellToPx = (u, v) => [ORIGIN[0] + (u - v) * UX, ORIGIN[1] + (u + v) * UY];
/** Room px -> nearest floor cell. */
export const pxToCell = (x, y) => {
  const dx = (x - ORIGIN[0]) / UX;
  const dy = (y - ORIGIN[1]) / UY;
  return [Math.round((dx + dy) / 2), Math.round((dy - dx) / 2)];
};

/**
 * Collision: where a robot's feet may go. The open floor, kept clear of the walls, the plant, the armchair, the desk
 * and its chair, the barrel, the conveyor and the workbench (each poly's corners clockwise from the left).
 */
export const WALKABLE = [
  [150, 612], [300, 590], [430, 588], [560, 592], [720, 585], [800, 590], [990, 598], [1080, 600],
  [1150, 624], [1165, 700], [1555, 840], [1640, 832], [1800, 846], [1868, 808],
  [1300, 1056], [160, 622],
];

/** Point in polygon (even-odd). */
export const inside = ([x, y], poly = WALKABLE) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

/** Every walkable cell. */
export const walkableCells = () => {
  const out = [];
  for (let u = -40; u <= 40; u++) {
    for (let v = -40; v <= 40; v++) if (inside(cellToPx(u, v))) out.push([u, v]);
  }
  return out;
};

// where things happen (room px)
export const SEAT = [905, 520]; // the floor point under the desk chair: the seated robot types here
export const WORK_SPOTS = [[1165, 722], [1385, 856]]; // in front of the conveyor, facing up-right onto it
export const BENCH = [1560, 250]; // a finished product floats over the workbench
export const MAIL_SPOT = [470, 612]; // the mail bot: beside the armchair machine, facing up-right onto its screen
// the robot arm's base, on the floor right of the conveyor's end: from here its claw reaches the belt's end (picks) and
// the right end of the workbench's lower shelf (places) - see scripts/vault-models/arm-lair-sprites.mjs
export const ARM = [1634, 804];

// screens: top-left, top-right, bottom-left corners (each is a parallelogram on the picture)
export const SCREENS = {
  monLeft: [[874, 292], [951, 291], [874, 350]],
  monCentre: [[963, 270], [1084, 283], [963, 354]],
  monRight: [[1094, 310], [1150, 342], [1092, 371]],
  mail: [[543, 348], [612, 332], [549, 405]], // the armchair machine's screen, left of the window (fitted to its dark glass, 5 Dec 2026)
  sign: [[1420, 371], [1540, 410], [1420, 419]], // the black plate on the workbench
};
// the conveyor belt's centre line, from its upper-left end to its lower-right end
export const CONVEYOR = [[1205, 648], [1560, 784]];
// the workbench's lower shelf: finished orders are stored here as boxes (user: "objects end up as boxes on shelf, not
// just at the conveyor end"). SHELF[0] -> SHELF[1] is the line their bottoms stand on, behind the shelf's front lip.
export const SHELF = [[1392, 556], [1606, 632]];
export const SHELF_SLOTS = 5; // per row; a second row stacks on top
