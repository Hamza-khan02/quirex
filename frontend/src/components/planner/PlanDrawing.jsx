import React, { forwardRef, useMemo } from 'react';
import { ROOM_LOOK, isOpen, feetInches, sizeText } from '../../config/planner';
import { furnishRoom, stairsOf } from './furniture';
import { SIDE_NORMAL, doorWidth, edgeOf, windowsOf } from './openings';

// SVG units per foot.
const S = 10;
const INK = '#2B2A5E';
const WALL = '#44436A';
const LINE = '#8A88A8';
const GLASS = '#6F9BD8';
const DOOR_GAP_FILL = '#FBFBFE';

const shortName = (room) => ROOM_LOOK[room.type]?.label ?? room.name;
const NEAR = 0.05;

// A room's label: its name (or a shorter one) and size, as big as fits, and
// the box it takes up, in feet with y from the front.
const labelSpec = (room, font) => {
  const fit = (text, share) => Math.min(font, (room.w * share) / (text.length * 0.56));
  let name = room.name;
  let size = fit(name, 0.88);
  if (size < font * 0.6) {
    name = shortName(room);
    size = fit(name, 0.9);
  }
  if (size < font * 0.42 || room.h < size * 1.4) return null;
  const dims = sizeText(room);
  const dimSize = Math.min(size * 0.8, fit(dims, 0.9));
  const showDims = room.h >= size * 3 && dimSize >= font * 0.4;
  const cx = room.x + room.w / 2;
  const cy = room.y + room.h / 2;
  const half = Math.max(name.length * 0.3 * size, showDims ? dims.length * 0.29 * dimSize : 0) + size * 0.12;
  const box = showDims
    ? { left: cx - half, right: cx + half, bottom: cy - size * 1.3, top: cy + size }
    : { left: cx - half, right: cx + half, bottom: cy - size * 0.65, top: cy + size * 0.5 };
  return { room, name, size, dims, dimSize, showDims, cx, cy, box };
};

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.bottom < b.top && a.top > b.bottom;
const inside = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

// The arrow into the main door (from, to, head size, in feet) and where
// the word ENTRY fits: beside the arrow and clear of the label of the area
// outside the door, or past the arrow's tail when the door is in the front
// wall of the plot or flat (`below`: how far below the plan that needs).
// The word is left out where it doesn't fit.
const entrySpec = (room, rooms, labels, font, W, D) => {
  const side = room.door;
  const [x1, y1, x2, y2] = edgeOf(room, side);
  const [nx, ny] = SIDE_NORMAL[side];
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const onEdge = (side === 'front' && my < NEAR) || (side === 'back' && my > D - NEAR) || (side === 'left' && mx < NEAR) || (side === 'right' && mx > W - NEAR);
  const size = font * 0.75;
  const height = size * 0.72;
  const width = size * 3.4;
  const head = font * 0.6;
  const arrow = (reach, end) => ({ from: [mx + nx * reach, my + ny * reach], to: [mx + nx * end, my + ny * end], head });

  if (onEdge) {
    // Beyond the side and back walls are the dimension lines: a short arrow.
    if (side !== 'front') return { ...arrow(font * 1.3, font * 0.3), text: null };
    const reach = Math.max(3.2, font * 2.7);
    const baseline = -reach - 0.3 - height;
    return { ...arrow(reach, 0.5), text: { x: mx, y: baseline, anchor: 'middle', size }, below: -baseline + font * 0.6 };
  }

  const outside = rooms.find((other) => other !== room && inside(other, mx + nx * 0.5, my + ny * 0.5));
  // The arrow stays inside the area outside the door.
  const space = !outside
    ? Infinity
    : ny < 0
      ? my - outside.y
      : ny > 0
        ? outside.y + outside.h - my
        : nx < 0
          ? mx - outside.x
          : outside.x + outside.w - mx;
  const reach = Math.max(1.5, Math.min(Math.max(3.2, font * 2.7), space - 0.3));
  const spec = arrow(reach, 0.5);
  const keepOut = labels.find((item) => item?.room === outside)?.box;
  const fits = (b) =>
    (!keepOut || !overlaps(b, keepOut)) &&
    (!outside || (b.left >= outside.x + 0.2 && b.right <= outside.x + outside.w - 0.2 && b.bottom >= outside.y + 0.1 && b.top <= outside.y + outside.h - 0.1));
  const tries = [];
  if (nx === 0) {
    // A door in a front or back wall: the word to one side of the arrow,
    // away from the middle of the area outside first.
    const mid = my + ny * (reach + 0.5) * 0.5;
    const bottom = mid - height / 2;
    const away = mx >= (keepOut ? (keepOut.left + keepOut.right) / 2 : mx) ? 1 : -1;
    for (const dir of [away, -away]) {
      const starts = [mx + dir * 0.45];
      if (keepOut) starts.push(dir > 0 ? keepOut.right + 0.3 : keepOut.left - 0.3);
      for (const start of starts) {
        const left = dir > 0 ? start : start - width;
        tries.push({ box: { left, right: left + width, bottom, top: bottom + height }, text: { x: start, y: bottom, anchor: dir > 0 ? 'start' : 'end', size } });
      }
    }
  } else {
    // A door in a side wall: the word above the arrow, or under it.
    const mid = mx + nx * (reach + 0.5) * 0.5;
    for (const bottom of [my + 0.4, my - 0.4 - height]) {
      tries.push({ box: { left: mid - width / 2, right: mid + width / 2, bottom, top: bottom + height }, text: { x: mid, y: bottom, anchor: 'middle', size } });
    }
  }
  const chosen = tries.find((item) => fits(item.box));
  return { ...spec, text: chosen?.text ?? null };
};

// The SVG plan of one floor, front (road or main door) at the bottom.
const PlanDrawing = forwardRef(({ plan, floor, furnished = true, title }, ref) => {
  const { width: W, depth: D } = plan;
  const rooms = floor.rooms;
  const font = Math.min(3.4, Math.max(0.95, Math.max(W, D) / 34));
  const wall = Math.max(0.35, font * 0.36) * S;
  const X = (x) => x * S;
  const Y = (y) => (D - y) * S;
  const box = (r) => ({ x: X(r.x), y: Y(r.y + r.h), width: r.w * S, height: r.h * S });

  const furniture = useMemo(() => (furnished ? rooms.flatMap((room) => furnishRoom(room)) : []), [rooms, furnished]);
  const stairs = useMemo(() => rooms.filter((room) => room.type === 'staircase').map((room) => stairsOf(room)), [rooms]);
  const labels = rooms.map((room) => labelSpec(room, font));
  const isGround = plan.floors[0] === floor;
  const entrance = isGround ? rooms.find((room) => room.id === plan.entrance && room.door !== 'none') : null;
  const entry = entrance ? entrySpec(entrance, rooms, labels, font, W, D) : null;
  // A main door in the front wall of the plot or flat has its arrow below
  // the plan, so the road band moves down to make room for it.
  const bandGap = entry?.below ?? font * 1.2;
  const pad = { top: font * 3.4, right: font * 4.6, bottom: bandGap + font * 3.2, left: font * 3.4 };

  // A door: the wall cut open, the leaf and its swing into the room.
  const door = (room) => {
    const side = room.door;
    const width = doorWidth(room, plan.entrance);
    if (!width) return null;
    const [x1, y1, x2, y2] = edgeOf(room, side);
    const length = Math.hypot(x2 - x1, y2 - y1);
    const ax = (x2 - x1) / length;
    const ay = (y2 - y1) / length;
    const [nx, ny] = SIDE_NORMAL[side];
    // Into the room is against the side's outward normal.
    const ix = -nx;
    const iy = -ny;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const hinge = [mx - (ax * width) / 2, my - (ay * width) / 2];
    const jamb = [mx + (ax * width) / 2, my + (ay * width) / 2];
    const leaf = [hinge[0] + ix * width, hinge[1] + iy * width];
    // Screen y points down, so the plan's y flips.
    const sx = (p) => X(p[0]);
    const sy = (p) => Y(p[1]);
    const cross = ix * -ay - -iy * ax;
    const horizontal = side === 'front' || side === 'back';
    const gap = horizontal
      ? { x: X(Math.min(hinge[0], jamb[0])), y: Y(my) - wall * 0.8, width: width * S, height: wall * 1.6 }
      : { x: X(mx) - wall * 0.8, y: Y(Math.max(hinge[1], jamb[1])), width: wall * 1.6, height: width * S };
    return (
      <g key={`door-${room.id}`} className="dh-plan-door">
        <rect {...gap} fill={DOOR_GAP_FILL} />
        <line x1={sx(hinge)} y1={sy(hinge)} x2={sx(leaf)} y2={sy(leaf)} stroke={WALL} strokeWidth={S * 0.12} />
        <path
          d={`M ${sx(leaf)} ${sy(leaf)} A ${width * S} ${width * S} 0 0 ${cross > 0 ? 1 : 0} ${sx(jamb)} ${sy(jamb)}`}
          fill="none"
          stroke={LINE}
          strokeWidth={S * 0.06}
          strokeDasharray={`${S * 0.3} ${S * 0.2}`}
        />
      </g>
    );
  };

  const windowMark = (room, { side, size }) => {
    const [x1, y1, x2, y2] = edgeOf(room, side);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const horizontal = side === 'front' || side === 'back';
    const half = (size * S) / 2;
    const t = wall * 0.75;
    return (
      <g key={`window-${room.id}-${side}`}>
        {horizontal ? (
          <>
            <rect x={X(mx) - half} y={Y(my) - t} width={half * 2} height={t * 2} fill="#FFFFFF" stroke={WALL} strokeWidth={S * 0.05} />
            <line x1={X(mx) - half} y1={Y(my)} x2={X(mx) + half} y2={Y(my)} stroke={GLASS} strokeWidth={S * 0.1} />
          </>
        ) : (
          <>
            <rect x={X(mx) - t} y={Y(my) - half} width={t * 2} height={half * 2} fill="#FFFFFF" stroke={WALL} strokeWidth={S * 0.05} />
            <line x1={X(mx)} y1={Y(my) - half} x2={X(mx)} y2={Y(my) + half} stroke={GLASS} strokeWidth={S * 0.1} />
          </>
        )}
      </g>
    );
  };

  // A room's name and its size.
  const label = (spec) => {
    if (!spec) return null;
    const { room, name, size, dims, dimSize, showDims } = spec;
    const cx = X(spec.cx);
    const cy = Y(spec.cy);
    return (
      <text
        key={`label-${room.id}`}
        x={cx}
        y={showDims ? cy - size * S * 0.15 : cy + size * S * 0.35}
        textAnchor="middle"
        stroke="#FFFFFF"
        strokeWidth={size * S * 0.22}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        <tspan fontSize={size * S} fontWeight="700" fill={INK}>{name}</tspan>
        {showDims && (
          <tspan x={cx} dy={size * S * 1.15} fontSize={dimSize * S} fill="#5A5880">{dims}</tspan>
        )}
      </text>
    );
  };

  const northAngle = { back: 0, right: 90, front: 180, left: 270 }[
    Object.keys(plan.sides).find((side) => plan.sides[side] === 'north')
  ];
  const viewBox = [-pad.left * S, -pad.top * S, (W + pad.left + pad.right) * S, (D + pad.top + pad.bottom) * S].join(' ');
  const roomList = rooms.map((room) => `${room.name} ${sizeText(room)}`).join(', ');

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      className="dh-plan-svg"
      role="img"
      aria-label={`${floor.name} of ${title}: ${roomList}`}
      fontFamily="'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif"
    >
      <title>{`${title} – ${floor.name}`}</title>
      <rect x={-pad.left * S} y={-pad.top * S} width={(W + pad.left + pad.right) * S} height={(D + pad.top + pad.bottom) * S} fill="#FFFFFF" />

      {/* Plot or flat outline */}
      <rect x={0} y={0} width={W * S} height={D * S} fill="#FAFAFD" stroke={LINE} strokeWidth={S * 0.08} strokeDasharray={`${S * 0.6} ${S * 0.4}`} />

      {rooms.map((room) => (
        <rect key={`fill-${room.id}`} {...box(room)} fill={ROOM_LOOK[room.type]?.fill ?? '#F6F6F9'} data-room={room.type} />
      ))}

      {/* Furniture */}
      <g className="dh-plan-furniture" stroke={LINE} strokeWidth={S * 0.07} fill="#FFFFFF">
        {furniture.map((item, index) => (
          <FurnitureSymbol key={index} item={item} box={box} />
        ))}
      </g>

      {/* Stairs */}
      {stairs.map((stair, index) => (
        <g key={`stairs-${index}`} stroke={LINE} strokeWidth={S * 0.07} fill="#FFFFFF">
          {stair.landing && <rect {...box(stair.landing)} />}
          {stair.flights.map((flight, f) => (
            <Flight key={f} flight={flight} box={box} X={X} Y={Y} font={font} first={f === 0} />
          ))}
        </g>
      ))}

      {/* Walls: open areas get a light dashed edge instead */}
      {rooms.map((room) =>
        isOpen(room) ? (
          <rect key={`wall-${room.id}`} {...box(room)} fill="none" stroke={LINE} strokeWidth={S * 0.06} strokeDasharray={`${S * 0.4} ${S * 0.3}`} />
        ) : (
          <rect key={`wall-${room.id}`} {...box(room)} fill="none" stroke={WALL} strokeWidth={wall} strokeLinejoin="miter" />
        )
      )}
      {rooms.flatMap((room) => windowsOf(room, rooms).map((spec) => windowMark(room, spec)))}
      {rooms.filter((room) => !isOpen(room)).map(door)}

      {labels.map(label)}

      {/* Overall sizes */}
      <Dimension x1={0} y1={-pad.top * 0.45 * S} x2={W * S} y2={-pad.top * 0.45 * S} text={feetInches(W)} font={font} />
      <Dimension x1={-pad.left * 0.45 * S} y1={0} x2={-pad.left * 0.45 * S} y2={D * S} text={feetInches(D)} font={font} vertical />

      {/* The road (or the flat's door side) along the front */}
      <g>
        <rect x={-pad.left * 0.2 * S} y={D * S + bandGap * S} width={(W + pad.left * 0.2) * S} height={font * 2.4 * S} rx={font * 0.6 * S} fill="#ECEBF2" />
        <text x={(W / 2) * S} y={D * S + (bandGap + font * 1.55) * S} textAnchor="middle" fontSize={font * 0.95 * S} fontWeight="700" letterSpacing={font * 0.25 * S} fill="#6E6C8F">
          {plan.kind === 'plot' ? `ROAD · ${plan.sides.front.toUpperCase()}` : `MAIN DOOR SIDE · ${plan.sides.front.toUpperCase()}`}
        </text>
      </g>

      {entry && <EntryArrow entry={entry} X={X} Y={Y} />}

      {/* North arrow */}
      <g transform={`translate(${(W + pad.right * 0.55) * S} ${pad.top * 0.1 * S}) rotate(${northAngle})`}>
        <circle r={font * 1.5 * S} fill="#FFFFFF" stroke={LINE} strokeWidth={S * 0.08} />
        <path d={`M 0 ${-font * 1.25 * S} L ${font * 0.55 * S} ${font * 0.7 * S} L 0 ${font * 0.3 * S} L ${-font * 0.55 * S} ${font * 0.7 * S} Z`} fill={INK} />
        <text y={-font * 1.85 * S} textAnchor="middle" fontSize={font * 1.05 * S} fontWeight="700" fill={INK} transform={`rotate(${-northAngle} 0 ${-font * 2.2 * S})`}>N</text>
      </g>
    </svg>
  );
});

PlanDrawing.displayName = 'PlanDrawing';

// A dimension line with end ticks and its length.
const Dimension = ({ x1, y1, x2, y2, text, font, vertical = false }) => {
  const tick = font * 0.5 * S;
  return (
    <g stroke={LINE} strokeWidth={S * 0.07}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      {vertical ? (
        <>
          <line x1={x1 - tick} y1={y1} x2={x1 + tick} y2={y1} />
          <line x1={x2 - tick} y1={y2} x2={x2 + tick} y2={y2} />
          <text
            x={x1 - font * 0.45 * S}
            y={(y1 + y2) / 2}
            textAnchor="middle"
            fontSize={font * 0.9 * S}
            fill={INK}
            stroke="none"
            transform={`rotate(-90 ${x1 - font * 0.45 * S} ${(y1 + y2) / 2})`}
          >
            {text}
          </text>
        </>
      ) : (
        <>
          <line x1={x1} y1={y1 - tick} x2={x1} y2={y1 + tick} />
          <line x1={x2} y1={y2 - tick} x2={x2} y2={y2 + tick} />
          <text x={(x1 + x2) / 2} y={y1 - font * 0.45 * S} textAnchor="middle" fontSize={font * 0.9 * S} fill={INK} stroke="none">
            {text}
          </text>
        </>
      )}
    </g>
  );
};

// One flight of stairs: its treads and an arrow up the first flight.
const Flight = ({ flight, box, X, Y, font, first }) => {
  const r = box(flight);
  const lines = [];
  for (let i = 1; i < flight.steps; i += 1) {
    const share = i / flight.steps;
    lines.push(
      flight.alongY ? (
        <line key={i} x1={r.x} x2={r.x + r.width} y1={r.y + r.height * share} y2={r.y + r.height * share} />
      ) : (
        <line key={i} x1={r.x + r.width * share} x2={r.x + r.width * share} y1={r.y} y2={r.y + r.height} />
      )
    );
  }
  // The arrow runs up the middle of the flight in the direction it climbs.
  const start = flight.alongY
    ? [flight.x + flight.w / 2, flight.up > 0 ? flight.y + 0.6 : flight.y + flight.h - 0.6]
    : [flight.up > 0 ? flight.x + 0.6 : flight.x + flight.w - 0.6, flight.y + flight.h / 2];
  const end = flight.alongY
    ? [flight.x + flight.w / 2, flight.up > 0 ? flight.y + flight.h - 0.6 : flight.y + 0.6]
    : [flight.up > 0 ? flight.x + flight.w - 0.6 : flight.x + 0.6, flight.y + flight.h / 2];
  const [sx, sy, ex, ey] = [X(start[0]), Y(start[1]), X(end[0]), Y(end[1])];
  const angle = Math.atan2(ey - sy, ex - sx);
  const head = font * 0.5 * S;
  return (
    <g>
      <rect {...r} />
      {lines}
      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#3D68A8" strokeWidth={S * 0.09} />
      <path
        d={`M ${ex} ${ey} L ${ex - head * Math.cos(angle - 0.45)} ${ey - head * Math.sin(angle - 0.45)} L ${ex - head * Math.cos(angle + 0.45)} ${ey - head * Math.sin(angle + 0.45)} Z`}
        fill="#3D68A8"
        stroke="none"
      />
      {first && (
        <text x={sx} y={sy + (sy > ey ? font * 0.9 * S : -font * 0.35 * S)} textAnchor="middle" fontSize={font * 0.7 * S} fontWeight="700" fill="#3D68A8" stroke="#FFFFFF" strokeWidth={S * 0.25} paintOrder="stroke">
          UP
        </text>
      )}
    </g>
  );
};

// An arrow through the main door, from outside, and the word ENTRY.
const EntryArrow = ({ entry, X, Y }) => {
  const { from, to, head, text } = entry;
  const [sx, sy, ex, ey] = [X(from[0]), Y(from[1]), X(to[0]), Y(to[1])];
  const angle = Math.atan2(ey - sy, ex - sx);
  const size = head * S;
  return (
    <g className="dh-plan-entry">
      <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#E0703F" strokeWidth={S * 0.16} />
      <path
        d={`M ${ex} ${ey} L ${ex - size * Math.cos(angle - 0.5)} ${ey - size * Math.sin(angle - 0.5)} L ${ex - size * Math.cos(angle + 0.5)} ${ey - size * Math.sin(angle + 0.5)} Z`}
        fill="#E0703F"
      />
      {text && (
        <text x={X(text.x)} y={Y(text.y)} textAnchor={text.anchor} fontSize={text.size * S} fontWeight="700" fill="#C25A2C" stroke="#FFFFFF" strokeWidth={S * 0.25} paintOrder="stroke">
          ENTRY
        </text>
      )}
    </g>
  );
};

// The side of a rectangle (in screen units) an item backs onto.
const strip = (r, against, depth) => {
  switch (against) {
    case 'back':
      return { x: r.x, y: r.y, width: r.width, height: depth };
    case 'front':
      return { x: r.x, y: r.y + r.height - depth, width: r.width, height: depth };
    case 'left':
      return { x: r.x, y: r.y, width: depth, height: r.height };
    case 'right':
      return { x: r.x + r.width - depth, y: r.y, width: depth, height: r.height };
    default:
      return null;
  }
};
const vertical = (against) => against === 'left' || against === 'right';

// Plan symbols for the furniture, in the style of an architect's drawing.
const FurnitureSymbol = ({ item, box }) => {
  const r = box(item);
  const small = Math.min(r.width, r.height);
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  switch (item.kind) {
    case 'bed': {
      const head = strip(r, item.against, small * 0.22) ?? strip(r, 'back', small * 0.22);
      const across = vertical(item.against);
      const pillow = across ? r.height : r.width;
      const pillows = pillow > 4.5 * S ? 2 : 1;
      return (
        <g>
          <rect {...r} rx={S * 0.3} />
          {Array.from({ length: pillows }, (_, i) => {
            const share = 1 / pillows;
            return across ? (
              <rect key={i} x={head.x + head.width * 0.1} y={r.y + r.height * share * i + S * 0.25} width={head.width * 0.8} height={r.height * share - S * 0.5} rx={S * 0.25} fill="#F1F0FA" />
            ) : (
              <rect key={i} x={r.x + r.width * share * i + S * 0.25} y={head.y + head.height * 0.1} width={r.width * share - S * 0.5} height={head.height * 0.8} rx={S * 0.25} fill="#F1F0FA" />
            );
          })}
          {across ? (
            <line x1={item.against === 'left' ? r.x + r.width * 0.38 : r.x + r.width * 0.62} y1={r.y} x2={item.against === 'left' ? r.x + r.width * 0.38 : r.x + r.width * 0.62} y2={r.y + r.height} />
          ) : (
            <line x1={r.x} y1={item.against === 'front' ? r.y + r.height * 0.62 : r.y + r.height * 0.38} x2={r.x + r.width} y2={item.against === 'front' ? r.y + r.height * 0.62 : r.y + r.height * 0.38} />
          )}
        </g>
      );
    }
    case 'sofa':
    case 'armchair': {
      const back = strip(r, item.against ?? 'back', small * 0.28);
      const arm = small * 0.22;
      const arms = vertical(item.against)
        ? [{ x: r.x, y: r.y, width: r.width, height: arm }, { x: r.x, y: r.y + r.height - arm, width: r.width, height: arm }]
        : [{ x: r.x, y: r.y, width: arm, height: r.height }, { x: r.x + r.width - arm, y: r.y, width: arm, height: r.height }];
      return (
        <g>
          <rect {...r} rx={S * 0.4} fill="#F3F2FC" />
          <rect {...back} rx={S * 0.3} fill="#E4E2F5" />
          {arms.map((a, i) => <rect key={i} {...a} rx={S * 0.25} fill="#E4E2F5" />)}
        </g>
      );
    }
    case 'rug':
      return <rect {...r} rx={S * 0.4} fill="#F4F1FB" strokeDasharray={`${S * 0.3} ${S * 0.25}`} />;
    case 'coffee-table':
    case 'dining-table':
    case 'desk':
    case 'bench':
    case 'side-table':
    case 'dresser':
      return <rect {...r} rx={S * 0.25} fill="#FBF6EF" />;
    case 'round-table':
      return <ellipse cx={cx} cy={cy} rx={r.width / 2} ry={r.height / 2} fill="#FBF6EF" />;
    case 'chair':
      return <rect {...r} rx={small * 0.3} />;
    case 'wardrobe':
    case 'shoe-rack':
    case 'shelf': {
      const long = r.width >= r.height;
      return (
        <g>
          <rect {...r} fill="#F7F4EE" />
          {long ? <line x1={r.x} y1={cy} x2={r.x + r.width} y2={cy} /> : <line x1={cx} y1={r.y} x2={cx} y2={r.y + r.height} />}
          {item.kind === 'wardrobe' && (long
            ? <line x1={cx} y1={r.y} x2={cx} y2={r.y + r.height} />
            : <line x1={r.x} y1={cy} x2={r.x + r.width} y2={cy} />)}
        </g>
      );
    }
    case 'tv-unit': {
      const screen = strip(r, item.against ?? 'back', small * 0.3);
      return (
        <g>
          <rect {...r} fill="#F7F4EE" />
          <rect {...screen} fill="#44436A" stroke="none" />
        </g>
      );
    }
    case 'counter':
      return <rect {...r} fill="#EEEDF3" />;
    case 'stove': {
      const dots = [[0.28, 0.3], [0.72, 0.3], [0.28, 0.7], [0.72, 0.7]];
      return (
        <g>
          <rect {...r} rx={S * 0.15} fill="#FFFFFF" />
          {dots.map(([a, b], i) => <circle key={i} cx={r.x + r.width * a} cy={r.y + r.height * b} r={small * 0.18} fill="none" />)}
        </g>
      );
    }
    case 'sink':
    case 'basin':
      return (
        <g>
          <rect {...r} rx={S * 0.25} fill="#FFFFFF" />
          <ellipse cx={cx} cy={cy} rx={r.width * 0.32} ry={r.height * 0.32} fill="#E8F2FB" />
        </g>
      );
    case 'fridge':
      return (
        <g>
          <rect {...r} fill="#FFFFFF" />
          <line x1={r.x + r.width * 0.15} y1={r.y + r.height * 0.15} x2={r.x + r.width * 0.85} y2={r.y + r.height * 0.85} />
          <line x1={r.x + r.width * 0.85} y1={r.y + r.height * 0.15} x2={r.x + r.width * 0.15} y2={r.y + r.height * 0.85} />
        </g>
      );
    case 'wc': {
      const tank = strip(r, item.against ?? 'back', small * 0.32);
      const bowlCx = item.against === 'left' ? r.x + r.width * 0.62 : item.against === 'right' ? r.x + r.width * 0.38 : cx;
      const bowlCy = item.against === 'back' ? r.y + r.height * 0.62 : item.against === 'front' ? r.y + r.height * 0.38 : cy;
      return (
        <g>
          <rect {...tank} rx={S * 0.1} fill="#FFFFFF" />
          <ellipse cx={bowlCx} cy={bowlCy} rx={vertical(item.against) ? r.width * 0.3 : r.width * 0.36} ry={vertical(item.against) ? r.height * 0.36 : r.height * 0.3} fill="#FFFFFF" />
        </g>
      );
    }
    case 'shower':
      return (
        <g>
          <rect {...r} fill="#EAF3FB" />
          <line x1={r.x} y1={r.y} x2={r.x + r.width} y2={r.y + r.height} />
          <line x1={r.x + r.width} y1={r.y} x2={r.x} y2={r.y + r.height} />
          <circle cx={cx} cy={cy} r={small * 0.08} fill="#FFFFFF" />
        </g>
      );
    case 'puja-unit':
      return (
        <g>
          <rect {...r} fill="#FDF3DD" />
          <circle cx={cx} cy={cy} r={small * 0.22} fill="#F2B544" stroke="#C98A16" />
        </g>
      );
    case 'washer':
      return (
        <g>
          <rect {...r} rx={S * 0.15} fill="#FFFFFF" />
          <circle cx={cx} cy={cy} r={small * 0.32} fill="#EEF4FB" />
        </g>
      );
    case 'plant':
      return (
        <g stroke="#5E9B53">
          <circle cx={cx} cy={cy} r={small / 2} fill="#A9D49D" />
          <circle cx={cx - small * 0.14} cy={cy - small * 0.1} r={small * 0.17} fill="#8CC27E" />
          <circle cx={cx + small * 0.15} cy={cy + small * 0.12} r={small * 0.14} fill="#8CC27E" />
        </g>
      );
    case 'car': {
      const across = r.width > r.height;
      const glass = across ? r.width * 0.16 : r.height * 0.16;
      return (
        <g>
          <rect {...r} rx={small * 0.3} fill="#E9EEF7" />
          {across ? (
            <>
              <rect x={r.x + r.width * 0.24} y={r.y + r.height * 0.14} width={glass} height={r.height * 0.72} rx={S * 0.2} fill="#C9D9EE" />
              <rect x={r.x + r.width * 0.66} y={r.y + r.height * 0.16} width={glass * 0.7} height={r.height * 0.68} rx={S * 0.2} fill="#C9D9EE" />
            </>
          ) : (
            <>
              <rect x={r.x + r.width * 0.14} y={r.y + r.height * 0.24} width={r.width * 0.72} height={glass} rx={S * 0.2} fill="#C9D9EE" />
              <rect x={r.x + r.width * 0.16} y={r.y + r.height * 0.66} width={r.width * 0.68} height={glass * 0.7} rx={S * 0.2} fill="#C9D9EE" />
            </>
          )}
        </g>
      );
    }
    default:
      return <rect {...r} />;
  }
};

export default PlanDrawing;
