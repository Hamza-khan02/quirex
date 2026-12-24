import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ROOM_LOOK, isOpen } from '../../config/planner';
import { ITEM_HEIGHTS, furnishRoom, stairsOf } from './furniture';
import { doorWidth, edgeOf, isAcross, windowsOf } from './openings';

// Heights in feet.
const FLOOR_HEIGHT = 10;
const SLAB = 0.45;
const WALL_HEIGHT = FLOOR_HEIGHT - SLAB;
const WALL = 0.45;
const DOOR_TOP = 7;
const SILL = 3;
const WINDOW_TOP = 7;

const FLOOR_COLOURS = {
  living: '#E7DCCB',
  dining: '#E7DCCB',
  foyer: '#E7DCCB',
  passage: '#E2DED6',
  bedroom: '#C9A27A',
  dressing: '#C9A27A',
  study: '#C9A27A',
  kitchen: '#D9D4CC',
  utility: '#D4D0C8',
  store: '#D4D0C8',
  bathroom: '#BFD8E2',
  puja: '#EBD9A8',
  staircase: '#D8D4CC',
  balcony: '#CFC7BC',
  terrace: '#CFC7BC',
  garden: '#8DBA74',
  parking: '#B9B6C4',
  open: '#C9C7D2',
};

const ITEM_COLOURS = {
  bed: '#EDEAF7',
  wardrobe: '#B88A5E',
  'side-table': '#A97B52',
  sofa: '#7D97CF',
  armchair: '#E59B72',
  'coffee-table': '#A97B52',
  'tv-unit': '#6B584A',
  rug: '#E5D3C0',
  counter: '#ECEAF1',
  stove: '#2F2F3A',
  sink: '#B9D3EA',
  fridge: '#E6E9EF',
  'dining-table': '#A97B52',
  chair: '#8A6A4E',
  wc: '#FFFFFF',
  basin: '#FFFFFF',
  shower: '#BFD9EE',
  desk: '#A97B52',
  shelf: '#B88A5E',
  'puja-unit': '#E3B341',
  car: '#C2453F',
  washer: '#E6E9EF',
  dresser: '#B88A5E',
  'shoe-rack': '#B88A5E',
  bench: '#A97B52',
  'round-table': '#A97B52',
};

// Can this browser draw 3D at all? The test context is handed back at once.
const webglWorks = () => {
  try {
    const context = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
};

// The rooms of floors 0..upTo as 3D blocks: floors, walls with door and
// window openings, furniture and stairs. Feet are world units; the front
// (road) faces +z.
const buildHouse = (plan, upTo) => {
  const group = new THREE.Group();
  const W = plan.width;
  const D = plan.depth;
  const wx = (x) => x - W / 2;
  const wz = (y) => D / 2 - y;
  const materials = new Map();
  const material = (colour, options = {}) => {
    const key = `${colour}${options.opacity ?? ''}`;
    if (!materials.has(key)) {
      materials.set(key, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, metalness: 0.02, ...options }));
    }
    return materials.get(key);
  };
  // A block over a plan rectangle, from height y0 to y1.
  const block = (rect, y0, y1, colour, { shadow = true, options } = {}) => {
    const height = Math.max(0.02, y1 - y0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.02, rect.w), height, Math.max(0.02, rect.h)), material(colour, options));
    mesh.position.set(wx(rect.x + rect.w / 2), y0 + height / 2, wz(rect.y + rect.h / 2));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const cylinder = (cx, cy, radius, y0, y1, colour) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, y1 - y0, 20), material(colour));
    mesh.position.set(wx(cx), (y0 + y1) / 2, wz(cy));
    mesh.castShadow = true;
    group.add(mesh);
  };
  const sphere = (cx, cy, radius, y, colour) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), material(colour));
    mesh.position.set(wx(cx), y, wz(cy));
    mesh.castShadow = true;
    group.add(mesh);
  };
  // The part of a rectangle along one of its sides.
  const strip = (r, side, depth) => {
    if (side === 'back') return { x: r.x, y: r.y + r.h - depth, w: r.w, h: depth };
    if (side === 'front') return { x: r.x, y: r.y, w: r.w, h: depth };
    if (side === 'left') return { x: r.x, y: r.y, w: depth, h: r.h };
    if (side === 'right') return { x: r.x + r.w - depth, y: r.y, w: depth, h: r.h };
    return null;
  };

  // The ground around the plot, and the plot.
  block({ x: -40, y: -40, w: W + 80, h: D + 80 }, -0.3, -0.05, '#DCE6D3', { shadow: false });
  block({ x: 0, y: 0, w: W, h: D }, -0.05, 0, '#CFCDD9', { shadow: false });

  plan.floors.slice(0, upTo + 1).forEach((floor, level) => {
    const base = level * FLOOR_HEIGHT;
    const rooms = floor.rooms;

    // Floors: slabs upstairs, except over open areas and the stairwell.
    for (const room of rooms) {
      if (level > 0 && (room.type === 'open' || room.type === 'staircase')) continue;
      const colour = FLOOR_COLOURS[room.type] ?? ROOM_LOOK[room.type]?.fill ?? '#DDDDDD';
      if (level === 0) block(room, 0, 0.15, colour, { shadow: false });
      else block(room, base - SLAB, base + 0.05, colour, { shadow: true });
    }

    // Walls: the sides of closed rooms, joined into one wall per line, cut
    // open for doors and windows.
    const lines = new Map();
    const lineOf = (across, at) => {
      const key = `${across ? 'h' : 'v'}${at.toFixed(2)}`;
      if (!lines.has(key)) lines.set(key, { across, at, spans: [], openings: [] });
      return lines.get(key);
    };
    for (const room of rooms) {
      if (isOpen(room)) continue;
      for (const side of ['front', 'back', 'left', 'right']) {
        const [x1, y1, x2, y2] = edgeOf(room, side);
        const across = isAcross(side);
        lineOf(across, across ? y1 : x1).spans.push(across ? [x1, x2] : [y1, y2]);
      }
      const door = doorWidth(room, plan.entrance);
      if (door) {
        const [x1, y1, x2, y2] = edgeOf(room, room.door);
        const across = isAcross(room.door);
        const mid = across ? (x1 + x2) / 2 : (y1 + y2) / 2;
        lineOf(across, across ? y1 : x1).openings.push({ a: mid - door / 2, b: mid + door / 2, kind: 'door' });
      }
      for (const { side, size } of windowsOf(room, rooms)) {
        const [x1, y1, x2, y2] = edgeOf(room, side);
        const across = isAcross(side);
        const mid = across ? (x1 + x2) / 2 : (y1 + y2) / 2;
        lineOf(across, across ? y1 : x1).openings.push({ a: mid - size / 2, b: mid + size / 2, kind: 'window' });
      }
    }
    const wallPiece = (line, a, b, y0, y1, colour = '#F7F6FB', options) => {
      const rect = line.across
        ? { x: a, y: line.at - WALL / 2, w: b - a, h: WALL }
        : { x: line.at - WALL / 2, y: a, w: WALL, h: b - a };
      block(rect, base + y0, base + y1, colour, options ? { options, shadow: false } : undefined);
    };
    for (const line of lines.values()) {
      // Join overlapping spans; the ends reach into the corners.
      const spans = line.spans.sort((p, q) => p[0] - q[0]).reduce((joined, [a, b]) => {
        const last = joined.at(-1);
        if (last && a <= last[1] + 0.01) last[1] = Math.max(last[1], b);
        else joined.push([a, b]);
        return joined;
      }, []);
      const openings = line.openings
        .sort((p, q) => p.a - q.a)
        .filter((opening, index, list) => index === 0 || opening.a >= list[index - 1].b);
      for (const [a, b] of spans) {
        let at = a - WALL / 2;
        const end = b + WALL / 2;
        for (const opening of openings.filter((o) => o.a > a && o.b < b)) {
          if (opening.a > at) wallPiece(line, at, opening.a, 0, WALL_HEIGHT);
          if (opening.kind === 'door') {
            wallPiece(line, opening.a, opening.b, DOOR_TOP, WALL_HEIGHT);
          } else {
            wallPiece(line, opening.a, opening.b, 0, SILL);
            wallPiece(line, opening.a, opening.b, WINDOW_TOP, WALL_HEIGHT);
            wallPiece(line, opening.a, opening.b, SILL, WINDOW_TOP, '#9CC3EE', { transparent: true, opacity: 0.4 });
          }
          at = opening.b;
        }
        if (end > at) wallPiece(line, at, end, 0, WALL_HEIGHT);
      }
    }

    // A parapet along the outer edges of terraces and other open areas upstairs.
    if (level > 0) {
      for (const room of rooms.filter(isOpen)) {
        const onEdge = {
          front: room.y < 0.01,
          back: room.y + room.h > D - 0.01,
          left: room.x < 0.01,
          right: room.x + room.w > W - 0.01,
        };
        for (const side of Object.keys(onEdge).filter((key) => onEdge[key])) {
          block(strip(room, side, WALL), base, base + 3.2, '#F7F6FB');
        }
      }
    }

    // Furniture.
    for (const room of rooms) {
      for (const item of furnishRoom(room)) {
        const height = ITEM_HEIGHTS[item.kind] ?? 2;
        const colour = ITEM_COLOURS[item.kind] ?? '#CCCCCC';
        const cx = item.x + item.w / 2;
        const cy = item.y + item.h / 2;
        const small = Math.min(item.w, item.h);
        switch (item.kind) {
          case 'plant':
            cylinder(cx, cy, small * 0.28, base, base + 1, '#B9805A');
            sphere(cx, cy, small * 0.48, base + 1.2 + small * 0.3, '#5FA052');
            break;
          case 'round-table':
            cylinder(cx, cy, small / 2, base + height - 0.15, base + height, colour);
            cylinder(cx, cy, 0.15, base, base + height - 0.15, colour);
            break;
          case 'bed':
            block(item, base, base + 1.4, '#A97B52');
            block({ x: item.x + 0.15, y: item.y + 0.15, w: item.w - 0.3, h: item.h - 0.3 }, base + 1.4, base + 1.9, colour);
            if (item.against) block(strip(item, item.against, 0.35), base, base + 3.6, '#8A6A4E');
            break;
          case 'sofa':
          case 'armchair':
            block(item, base, base + 1.5, colour);
            if (item.against) block(strip(item, item.against, Math.min(0.8, small * 0.3)), base, base + height, colour);
            break;
          case 'car':
            block(item, base + 0.6, base + 2.4, colour);
            // The cabin, over the middle of the car's length.
            block(
              item.w > item.h
                ? { x: item.x + item.w * 0.28, y: item.y + 0.25, w: item.w * 0.45, h: item.h - 0.5 }
                : { x: item.x + 0.25, y: item.y + item.h * 0.28, w: item.w - 0.5, h: item.h * 0.45 },
              base + 2.4,
              base + height,
              '#2F3442'
            );
            break;
          case 'rug':
            block(item, base + 0.15, base + 0.2, colour, { shadow: false });
            break;
          case 'stove':
          case 'sink':
            block(item, base + ITEM_HEIGHTS.counter, base + height, colour, { shadow: false });
            break;
          default:
            block(item, base, base + height, colour);
        }
      }
    }

    // Stairs: one block per step, from this floor up to the next.
    for (const room of rooms.filter((r) => r.type === 'staircase')) {
      const { flights, landing } = stairsOf(room);
      for (const flight of flights) {
        const tread = (flight.alongY ? flight.h : flight.w) / flight.steps;
        for (let i = 0; i < flight.steps; i += 1) {
          const k = flight.up > 0 ? i : flight.steps - 1 - i;
          const rect = flight.alongY
            ? { x: flight.x, y: flight.y + k * tread, w: flight.w, h: tread }
            : { x: flight.x + k * tread, y: flight.y, w: tread, h: flight.h };
          const top = base + FLOOR_HEIGHT * (flight.from + ((flight.to - flight.from) * (i + 1)) / flight.steps);
          block(rect, base, top, '#D6D2C9');
        }
      }
      if (landing) block(landing, base, base + FLOOR_HEIGHT / 2, '#D6D2C9');
    }
  });

  // A low wall round the plot, with a gate in front of the parking.
  if (plan.kind === 'plot') {
    const ground = plan.floors[0].rooms;
    const gate = ground.find((room) => room.type === 'parking' && room.y < 0.01);
    const low = (rect) => block(rect, 0, 3.5, '#E9E6F2');
    low({ x: -WALL, y: D, w: W + 2 * WALL, h: WALL });
    low({ x: -WALL, y: -WALL, w: WALL, h: D + WALL });
    low({ x: W, y: -WALL, w: WALL, h: D + WALL });
    if (gate) {
      low({ x: -WALL, y: -WALL, w: gate.x + WALL + 0.5, h: WALL });
      low({ x: gate.x + gate.w - 0.5, y: -WALL, w: W - gate.x - gate.w + 0.5 + WALL, h: WALL });
    } else {
      low({ x: -WALL, y: -WALL, w: W + 2 * WALL, h: WALL });
    }
  }
  return { group, materials };
};

// The plan in 3D, up to the chosen floor, with the roof off: drag to turn
// it, scroll or pinch to zoom. One renderer serves the view while it is
// open; changing the floor rebuilds only the house.
const Plan3D = ({ plan, floorIndex }) => {
  const mountRef = useRef(null);
  const viewRef = useRef(null);
  const [supported] = useState(webglWorks);
  const [failed, setFailed] = useState(false);

  // The renderer, camera, lights and controls.
  useEffect(() => {
    const mount = mountRef.current;
    if (!supported || !mount) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setFailed(true);
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F1F0FA');
    scene.add(new THREE.HemisphereLight('#FFFFFF', '#B8B4CF', 1.6));
    const sun = new THREE.DirectionalLight('#FFF6E8', 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 6000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI * 0.48;
    const render = () => renderer.render(scene, camera);
    controls.addEventListener('change', render);

    const resize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    viewRef.current = { scene, sun, camera, controls, render, resize, framed: null };

    return () => {
      observer.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      renderer.dispose();
      // Hand the WebGL context back now rather than whenever the page is
      // cleaned up: browsers allow only a few at a time.
      renderer.forceContextLoss();
      renderer.domElement.remove();
      viewRef.current = null;
    };
  }, [supported]);

  // The house, up to the chosen floor.
  useEffect(() => {
    const view = viewRef.current;
    const mount = mountRef.current;
    if (!view || !mount) return undefined;
    const { group, materials } = buildHouse(plan, floorIndex);
    view.scene.add(group);

    const size = Math.max(plan.width, plan.depth);
    const top = plan.floors.length * FLOOR_HEIGHT;
    // Aim the light and, the first time, the camera at the whole house.
    if (view.framed !== plan) {
      view.framed = plan;
      const { sun, camera, controls } = view;
      sun.position.set(-size * 0.7, size * 1.4 + top, size * 0.9);
      Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: size * 6 + top });
      sun.shadow.camera.updateProjectionMatrix();
      camera.position.set(size * 0.95, size * 1.05 + top * 0.6, size * 1.25);
      controls.minDistance = size * 0.4;
      controls.maxDistance = size * 4;
    }
    view.controls.target.set(0, (floorIndex + 1) * FLOOR_HEIGHT * 0.3, 0);
    view.controls.update();
    view.resize();
    view.render();
    mount.dataset.meshes = String(group.children.length);
    mount.dataset.ready = 'true';

    return () => {
      view.scene.remove(group);
      group.traverse((object) => object.geometry?.dispose());
      for (const item of materials.values()) item.dispose();
      delete mount.dataset.ready;
    };
  }, [plan, floorIndex]);

  if (!supported || failed) {
    return <p className="dh-plan-3d-note">This browser can't show 3D (WebGL is turned off). The 2D plan has everything in it.</p>;
  }
  return (
    <div>
      <div
        ref={mountRef}
        className="dh-plan-3d"
        data-testid="plan-3d"
        role="img"
        aria-label={`3D view of ${plan.title}, up to the ${plan.floors[floorIndex].name.toLowerCase()}`}
      />
      <p className="dh-plan-3d-note">
        Drag to turn · scroll or pinch to zoom · right-drag to move{plan.floors.length > 1 ? ' · pick a floor above to see up to it' : ''}
      </p>
    </div>
  );
};

export default Plan3D;
