// Furniture for the AI Home Planner's drawings: where the bed, sofa, kitchen
// counter, WC or car goes in each room, worked out here from the room's
// size and the side its door is on, so the AI only has to plan the rooms.
// The 2D plan and the 3D view both draw from these. Sizes are in feet;
// rooms are { x, y, w, h } with x from the left and y from the front.

// Space kept free along the walls, and the width of a door's swing.
const GAP = 0.3;
const DOOR = 3;
const EPS = 1e-6;

// How tall each kind of item is in the 3D view.
export const ITEM_HEIGHTS = {
  bed: 1.8,
  wardrobe: 7,
  'side-table': 1.8,
  sofa: 2.8,
  armchair: 2.8,
  'coffee-table': 1.4,
  'tv-unit': 1.8,
  rug: 0.05,
  counter: 2.9,
  stove: 3,
  sink: 3,
  fridge: 6,
  'dining-table': 2.5,
  chair: 1.6,
  wc: 1.4,
  basin: 2.8,
  shower: 0.2,
  desk: 2.5,
  shelf: 6,
  'puja-unit': 3.2,
  car: 4.6,
  plant: 2.6,
  washer: 3,
  dresser: 3,
  'shoe-rack': 3,
  bench: 1.5,
  'round-table': 2.4,
};

// Furniture is placed in a frame turned so the room's door is on the near
// wall: u runs along that wall (length L) and v away from it (depth M),
// towards the "head" wall opposite the door. These say which side of the
// room each side of the frame is.
const SIDE_MAP = {
  front: { head: 'back', door: 'front', low: 'left', high: 'right' },
  back: { head: 'front', door: 'back', low: 'left', high: 'right' },
  left: { head: 'right', door: 'left', low: 'front', high: 'back' },
  right: { head: 'left', door: 'right', low: 'front', high: 'back' },
};

const toRoom = (room, side, r) => {
  switch (side) {
    case 'back':
      return { x: room.x + r.u, y: room.y + room.h - r.v - r.h, w: r.w, h: r.h };
    case 'left':
      return { x: room.x + r.v, y: room.y + r.u, w: r.h, h: r.w };
    case 'right':
      return { x: room.x + room.w - r.v - r.h, y: room.y + r.u, w: r.h, h: r.w };
    default:
      return { x: room.x + r.u, y: room.y + r.v, w: r.w, h: r.h };
  }
};

const overlaps = (a, b) =>
  a.u < b.u + b.w - EPS && b.u < a.u + a.w - EPS && a.v < b.v + b.h - EPS && b.v < a.v + a.h - EPS;

// One item per call; each tries its places in order. `against` is the side
// of the item that backs onto a wall (head, door, low or high).
const TEMPLATES = {
  bedroom({ L, M, put }) {
    const bedW = L >= 11 && M >= 11 ? 6 : L >= 9 ? 5 : 3.5;
    const bed =
      put('bed', [{ u: (L - bedW) / 2, v: M - GAP - 6.5, w: bedW, h: 6.5, against: 'head' }]) ??
      put('bed', [{ u: GAP, v: M - GAP - 6.5, w: 3.5, h: 6.5, against: 'head' }]);
    if (bed) {
      put('side-table', [{ u: bed.u - 1.7, v: M - GAP - 1.5, w: 1.5, h: 1.5, against: 'head' }]);
      put('side-table', [{ u: bed.u + bed.w + 0.2, v: M - GAP - 1.5, w: 1.5, h: 1.5, against: 'head' }]);
    }
    // A wardrobe on a side wall before the bed, or else beside the door.
    const length = Math.min(6, M - 6.5 - 2 * GAP - 1.2);
    const besideDoor = Math.min(6, L / 2 - DOOR / 2 - GAP - 0.4);
    put('wardrobe', [
      length >= 3 && { u: GAP, v: GAP, w: 2, h: length, against: 'low' },
      length >= 3 && { u: L - GAP - 2, v: GAP, w: 2, h: length, against: 'high' },
      besideDoor >= 2.5 && { u: GAP, v: GAP, w: besideDoor, h: 2, against: 'door' },
      besideDoor >= 2.5 && { u: L - GAP - besideDoor, v: GAP, w: besideDoor, h: 2, against: 'door' },
    ]);
    if (L >= 12 && M >= 12) {
      put('desk', [
        { u: L - GAP - 1.8, v: M / 2 - 2, w: 1.8, h: 3.5, against: 'high' },
        { u: GAP, v: M / 2 - 2, w: 1.8, h: 3.5, against: 'low' },
      ]);
    }
  },

  living({ L, M, put, decorate }) {
    const sofaW = Math.min(L >= 14 ? 8 : 7, L - 2 * GAP - 1);
    const sofa = sofaW >= 5 ? put('sofa', [{ u: (L - sofaW) / 2, v: M - GAP - 3, w: sofaW, h: 3, against: 'head' }]) : null;
    if (sofa) {
      decorate('rug', { u: L / 2 - 3, v: sofa.v - 5.2, w: 6, h: 5 }, 0);
      const table = put('coffee-table', [{ u: L / 2 - 1.75, v: sofa.v - 1.5 - 2, w: 3.5, h: 2 }]);
      if (table) {
        put('armchair', [{ u: table.u - 1 - 2.6, v: table.v - 0.3, w: 2.6, h: 2.6, against: 'low' }]);
        put('armchair', [{ u: table.u + table.w + 1, v: table.v - 0.3, w: 2.6, h: 2.6, against: 'high' }]);
      }
    }
    put('tv-unit', [
      { u: L - GAP - 5, v: GAP, w: 5, h: 1.5, against: 'door' },
      { u: GAP, v: GAP, w: 5, h: 1.5, against: 'door' },
      { u: L - GAP - 1.5, v: Math.max(GAP, (M - 5) / 2 - 1), w: 1.5, h: 5, against: 'high' },
      { u: GAP, v: Math.max(GAP, (M - 5) / 2 - 1), w: 1.5, h: 5, against: 'low' },
    ]);
    put('plant', [
      { u: GAP, v: M - GAP - 1.6, w: 1.6, h: 1.6 },
      { u: L - GAP - 1.6, v: M - GAP - 1.6, w: 1.6, h: 1.6 },
    ]);
  },

  kitchen({ L, M, put, decorate }) {
    const top = put('counter', [{ u: GAP, v: M - GAP - 2, w: L - 2 * GAP, h: 2, against: 'head' }]);
    const sideLength = M - 2 * GAP - 2;
    const side = put('counter', [
      { u: GAP, v: GAP, w: 2, h: sideLength, against: 'low' },
      { u: L - GAP - 2, v: GAP, w: 2, h: sideLength, against: 'high' },
      { u: GAP, v: DOOR + 0.4, w: 2, h: sideLength - DOOR - 0.1, against: 'low' },
      { u: L - GAP - 2, v: DOOR + 0.4, w: 2, h: sideLength - DOOR - 0.1, against: 'high' },
    ]);
    if (top) decorate('stove', { u: top.u + top.w * 0.55, v: top.v + 0.2, w: 2.4, h: 1.6 }, 2);
    if (side && side.h >= 3) decorate('sink', { u: side.u + 0.25, v: side.v + side.h / 2 - 1, w: 1.5, h: 2 }, 2);
    else if (top) decorate('sink', { u: top.u + Math.max(0.3, top.w * 0.15), v: top.v + 0.25, w: 2, h: 1.5 }, 2);
    put('fridge', [
      { u: L - GAP - 2.5, v: GAP, w: 2.5, h: 2.5, against: 'door' },
      { u: GAP, v: GAP, w: 2.5, h: 2.5, against: 'door' },
      { u: L - GAP - 2.5, v: M - GAP - 2 - 2.6, w: 2.5, h: 2.5, against: 'high' },
    ]);
  },

  dining({ L, M, put }) {
    const big = Math.max(L, M) >= 9 && Math.min(L, M) >= 7.5;
    const [long, short] = big ? [5.5, 3] : [3.5, 3];
    const [w, h] = L >= M ? [long, short] : [short, long];
    // Clear of the door if it can be, with room for chairs behind it.
    const table = put('dining-table', [
      { u: (L - w) / 2, v: Math.min(Math.max((M - h) / 2, DOOR + 1.6), M - GAP - 1.6 - h), w, h },
      { u: (L - w) / 2, v: (M - h) / 2, w, h },
    ]);
    if (!table) return;
    const chair = 1.4;
    const along = L >= M;
    const seats = big ? [0.2, 0.8] : [0.5];
    for (const at of seats) {
      if (along) {
        const u = table.u + table.w * at - chair / 2;
        put('chair', [{ u, v: table.v - chair - 0.2, w: chair, h: chair }]);
        put('chair', [{ u, v: table.v + table.h + 0.2, w: chair, h: chair }]);
      } else {
        const v = table.v + table.h * at - chair / 2;
        put('chair', [{ u: table.u - chair - 0.2, v, w: chair, h: chair }]);
        put('chair', [{ u: table.u + table.w + 0.2, v, w: chair, h: chair }]);
      }
    }
    if (big) {
      const mid = along ? table.v + table.h / 2 - chair / 2 : table.u + table.w / 2 - chair / 2;
      if (along) {
        put('chair', [{ u: table.u - chair - 0.2, v: mid, w: chair, h: chair }]);
        put('chair', [{ u: table.u + table.w + 0.2, v: mid, w: chair, h: chair }]);
      } else {
        put('chair', [{ u: mid, v: table.v - chair - 0.2, w: chair, h: chair }]);
        put('chair', [{ u: mid, v: table.v + table.h + 0.2, w: chair, h: chair }]);
      }
    }
  },

  bathroom({ L, M, put }) {
    put('wc', [
      { u: GAP, v: M - GAP - 2.3, w: 1.6, h: 2.3, against: 'head' },
      { u: L - GAP - 1.6, v: M - GAP - 2.3, w: 1.6, h: 2.3, against: 'head' },
    ]);
    if (L >= 5 && M >= 6) {
      put('shower', [
        { u: L - GAP - 3, v: M - GAP - 3, w: 3, h: 3 },
        { u: GAP, v: M - GAP - 3 - 2.6, w: 3, h: 3 },
      ]);
    }
    put('basin', [
      { u: GAP, v: GAP + 0.2, w: 1.4, h: 1.8, against: 'low' },
      { u: L - GAP - 1.4, v: GAP + 0.2, w: 1.4, h: 1.8, against: 'high' },
      { u: L - GAP - 1.8, v: M - GAP - 1.4, w: 1.8, h: 1.4, against: 'head' },
      { u: GAP, v: M / 2 - 0.9, w: 1.4, h: 1.8, against: 'low' },
    ]);
  },

  puja({ L, M, put, decorate }) {
    const unit = put('puja-unit', [{ u: (L - Math.min(3, L - 2 * GAP)) / 2, v: M - GAP - 1.5, w: Math.min(3, L - 2 * GAP), h: 1.5, against: 'head' }]);
    if (unit) decorate('rug', { u: L / 2 - 1.5, v: unit.v - 2.3, w: 3, h: 2 }, 0);
  },

  study({ L, M, put }) {
    const desk = put('desk', [{ u: (L - 4) / 2, v: M - GAP - 2, w: 4, h: 2, against: 'head' }]);
    if (desk) put('chair', [{ u: L / 2 - 0.8, v: desk.v - 1.9, w: 1.6, h: 1.6 }]);
    put('shelf', [
      { u: GAP, v: GAP + 0.3, w: 1.2, h: Math.min(4, M - 2 * GAP - 2.6), against: 'low' },
      { u: L - GAP - 1.2, v: GAP + 0.3, w: 1.2, h: Math.min(4, M - 2 * GAP - 2.6), against: 'high' },
    ]);
  },

  dressing({ L, M, put }) {
    put('wardrobe', [{ u: GAP, v: M - GAP - 2, w: L - 2 * GAP, h: 2, against: 'head' }]);
    put('dresser', [
      { u: GAP, v: GAP + 0.3, w: 1.6, h: 3, against: 'low' },
      { u: L - GAP - 1.6, v: GAP + 0.3, w: 1.6, h: 3, against: 'high' },
    ]);
  },

  store({ L, M, put }) {
    put('shelf', [{ u: GAP, v: M - GAP - 1.5, w: L - 2 * GAP, h: 1.5, against: 'head' }]);
    put('shelf', [
      { u: GAP, v: GAP + 0.3, w: 1.5, h: M - 2 * GAP - 2, against: 'low' },
      { u: L - GAP - 1.5, v: GAP + 0.3, w: 1.5, h: M - 2 * GAP - 2, against: 'high' },
    ]);
  },

  utility({ L, M, put }) {
    put('washer', [{ u: GAP, v: M - GAP - 2.2, w: 2.2, h: 2.2, against: 'head' }]);
    put('counter', [
      { u: GAP + 2.4, v: M - GAP - 1.8, w: Math.min(3, L - 2 * GAP - 2.4), h: 1.8, against: 'head' },
    ]);
  },

  foyer({ L, M, put }) {
    put('shoe-rack', [
      { u: GAP, v: Math.max(GAP, M / 2 - 1.5), w: 1.2, h: 3, against: 'low' },
      { u: L - GAP - 1.2, v: Math.max(GAP, M / 2 - 1.5), w: 1.2, h: 3, against: 'high' },
    ]);
    put('plant', [{ u: L - GAP - 1.5, v: M - GAP - 1.5, w: 1.5, h: 1.5 }]);
  },

  balcony({ L, M, put }) {
    put('plant', [{ u: GAP, v: GAP, w: 1.5, h: 1.5 }]);
    put('plant', [{ u: L - GAP - 1.5, v: M - GAP - 1.5, w: 1.5, h: 1.5 }]);
    if (L >= 7 && M >= 3.5) {
      const table = put('round-table', [{ u: L / 2 - 0.9, v: M / 2 - 0.9, w: 1.8, h: 1.8 }]);
      if (table) {
        put('chair', [{ u: table.u - 1.7, v: M / 2 - 0.75, w: 1.5, h: 1.5 }]);
        put('chair', [{ u: table.u + table.w + 0.2, v: M / 2 - 0.75, w: 1.5, h: 1.5 }]);
      }
    }
  },

  garden({ L, M, put }) {
    const size = Math.min(2.2, L / 3, M / 3);
    put('plant', [{ u: GAP, v: GAP, w: size, h: size }]);
    put('plant', [{ u: L - GAP - size, v: GAP, w: size, h: size }]);
    put('plant', [{ u: GAP, v: M - GAP - size, w: size, h: size }]);
    put('plant', [{ u: L - GAP - size, v: M - GAP - size, w: size, h: size }]);
    if (L >= 10 && M >= 8) put('bench', [{ u: L / 2 - 2, v: M - GAP - 1.5, w: 4, h: 1.5, against: 'head' }]);
  },

  terrace({ L, M, put }) {
    put('plant', [{ u: GAP, v: M - GAP - 2, w: 2, h: 2 }]);
    put('plant', [{ u: L - GAP - 2, v: M - GAP - 2, w: 2, h: 2 }]);
    if (L >= 10 && M >= 7) {
      const table = put('round-table', [{ u: L / 2 - 1.2, v: M / 2 - 1.2, w: 2.4, h: 2.4 }]);
      if (table) {
        put('chair', [{ u: table.u - 1.8, v: M / 2 - 0.75, w: 1.5, h: 1.5 }]);
        put('chair', [{ u: table.u + table.w + 0.3, v: M / 2 - 0.75, w: 1.5, h: 1.5 }]);
      }
    }
  },

  parking({ L, M, put }) {
    // The car along the longer side, its bonnet towards the road.
    const upright = M >= L;
    const width = Math.min(6, (upright ? L : M) - 1);
    const length = Math.min(14, (upright ? M : L) - 1);
    if (width < 4.5 || length < 10) return;
    put('car', [
      upright
        ? { u: (L - width) / 2, v: (M - length) / 2, w: width, h: length, against: 'head' }
        : { u: (L - length) / 2, v: (M - width) / 2, w: length, h: width, against: 'high' },
    ]);
  },
};

// The furniture of one room, drawn in this order: [{ kind, x, y, w, h,
// against }], `against` being the side of the room the item backs onto.
export const furnishRoom = (room) => {
  const template = TEMPLATES[room.type];
  if (!template) return [];
  const side = room.door === 'none' ? 'front' : room.door;
  const across = side === 'front' || side === 'back';
  const L = across ? room.w : room.h;
  const M = across ? room.h : room.w;
  // Nothing goes where the door swings open.
  const taken = room.door === 'none' ? [] : [{ u: L / 2 - DOOR / 2 - 0.2, v: 0, w: DOOR + 0.4, h: DOOR + 0.3 }];
  const items = [];
  const inside = (r) =>
    r.w > 0 && r.h > 0 && r.u >= GAP - EPS && r.v >= GAP - EPS && r.u + r.w <= L - GAP + EPS && r.v + r.h <= M - GAP + EPS;
  const add = (kind, r, layer) => {
    items.push({ kind, layer, ...toRoom(room, side, r), against: r.against ? SIDE_MAP[side][r.against] : null });
    return r;
  };
  // The first place that is inside the room and clear of everything else.
  const put = (kind, places) => {
    const place = places.find((r) => r && inside(r) && !taken.some((other) => overlaps(other, r)));
    if (!place) return null;
    taken.push(place);
    return add(kind, place, 1);
  };
  // Drawn under or on top of other furniture: a rug, a hob on a counter.
  const decorate = (kind, r, layer) => (inside(r) ? add(kind, r, layer) : null);
  template({ L, M, put, decorate });
  return items.sort((a, b) => a.layer - b.layer);
};

// A staircase room's flights: one straight flight, or two side by side
// with a landing at the far end (a dog-leg stair) when it is wide enough.
// Each flight { x, y, w, h, alongY, up, steps, from, to } climbs from
// `from` to `to` (shares of the floor height); `up` is +1 when it climbs
// away from the front or left wall.
export const stairsOf = (room) => {
  const alongY = room.h >= room.w;
  const long = alongY ? room.h : room.w;
  const short = alongY ? room.w : room.h;
  const rect = (a, b, length, width) =>
    alongY ? { x: room.x + b, y: room.y + a, w: width, h: length } : { x: room.x + a, y: room.y + b, w: length, h: width };
  if (short < 6) {
    return { flights: [{ ...rect(GAP, GAP, long - 2 * GAP, short - 2 * GAP), alongY, up: 1, steps: 16, from: 0, to: 1 }], landing: null };
  }
  const landing = Math.min(3.5, long / 3);
  const run = long - landing - 2 * GAP;
  const width = (short - 2 * GAP - 0.3) / 2;
  return {
    flights: [
      { ...rect(GAP, GAP, run, width), alongY, up: 1, steps: 8, from: 0, to: 0.5 },
      { ...rect(GAP, GAP + width + 0.3, run, width), alongY, up: -1, steps: 8, from: 0.5, to: 1 },
    ],
    landing: rect(GAP + run, GAP, landing, short - 2 * GAP),
  };
};
