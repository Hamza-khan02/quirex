// Doors and windows of a planned room, shared by the 2D plan and the 3D
// view. Rooms are { x, y, w, h } in feet, x from the left and y from the
// front (the road or main door).
import { isOpen } from '../../config/planner';

// The outward direction of each side.
export const SIDE_NORMAL = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] };
export const isAcross = (side) => side === 'front' || side === 'back';

// A side as a segment: [x1, y1, x2, y2].
export const edgeOf = (room, side) => {
  if (side === 'front') return [room.x, room.y, room.x + room.w, room.y];
  if (side === 'back') return [room.x, room.y + room.h, room.x + room.w, room.y + room.h];
  if (side === 'left') return [room.x, room.y, room.x, room.y + room.h];
  return [room.x + room.w, room.y, room.x + room.w, room.y + room.h];
};

const sideLength = (room, side) => (isAcross(side) ? room.w : room.h);

// The room just outside the middle of a side, if any.
const roomOutside = (room, side, rooms) => {
  const [x1, y1, x2, y2] = edgeOf(room, side);
  const [nx, ny] = SIDE_NORMAL[side];
  const px = (x1 + x2) / 2 + nx * 0.2;
  const py = (y1 + y2) / 2 + ny * 0.2;
  return rooms.find((other) => other !== room && px > other.x && px < other.x + other.w && py > other.y && py < other.y + other.h);
};

// The width of a room's door: the main door is wider, a bathroom's
// narrower. 0 when the room has no door or the side is too short.
export const doorWidth = (room, entranceId) => {
  if (room.door === 'none' || isOpen(room)) return 0;
  const width = Math.min(room.id === entranceId ? 3.5 : room.type === 'bathroom' ? 2.5 : 3, sideLength(room, room.door) - 0.8);
  return width >= 1.8 ? width : 0;
};

// Windows go in the middle of outside walls and walls onto open areas,
// not on the door's side; a bathroom gets a small ventilator.
// [{ side, size }]
export const windowsOf = (room, rooms) => {
  if (isOpen(room) || room.type === 'passage') return [];
  return ['front', 'back', 'left', 'right']
    .filter((side) => side !== room.door)
    .filter((side) => {
      const outside = roomOutside(room, side, rooms);
      return !outside || isOpen(outside);
    })
    .map((side) => {
      const length = sideLength(room, side);
      const size = room.type === 'bathroom' ? Math.min(2, length - 1) : Math.min(4, length * 0.5);
      return size >= 1.5 ? { side, size } : null;
    })
    .filter(Boolean);
};
