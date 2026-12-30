/** Where the camera stands at each place, so that the picture fills the room the text leaves. */
import type { PerspectiveCamera } from 'three';

export interface Room {
  /** Free part of the canvas, in CSS pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Pose {
  /** Point looked at, millimetres. */
  x: number;
  y: number;
  z: number;
  distance: number;
  /** Radians: round the table, and up from it. */
  turn: number;
  tilt: number;
  /** Middle of the picture on the canvas, CSS pixels. */
  cx: number;
  cy: number;
}

export interface Block {
  /** Half sizes east-west and north-south, and the height, millimetres. */
  hx: number;
  hz: number;
  height: number;
}

type Triple = [number, number, number];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function axes(turn: number, tilt: number): { back: Triple; right: Triple; up: Triple } {
  const back: Triple = [Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)];
  const right: Triple = [Math.cos(turn), 0, -Math.sin(turn)];
  const up: Triple = [-Math.sin(turn) * Math.sin(tilt), Math.cos(tilt), -Math.cos(turn) * Math.sin(tilt)];
  return { back, right, up };
}

/** The nearest pose from which the whole block is inside the room. */
export function frame(block: Block, turn: number, tilt: number, room: Room, canvasHeight: number, fov: number): Pose {
  const { back, right, up } = axes(turn, tilt);
  // Pixels per unit at distance 1.
  const focal = canvasHeight / 2 / Math.tan((fov * Math.PI) / 360);
  const corners: Triple[] = [];
  for (const x of [-block.hx, block.hx]) for (const y of [0, block.height]) for (const z of [-block.hz, block.hz]) corners.push([x, y, z]);
  const target: Triple = [0, block.height / 2, 0];
  let distance = (4 * Math.max(block.hx, block.hz, block.height) * focal) / Math.min(room.w, room.h);
  for (let round = 0; round < 12; round++) {
    let left = Infinity;
    let top = Infinity;
    let far = -Infinity;
    let low = -Infinity;
    for (const corner of corners) {
      const from: Triple = [corner[0] - target[0], corner[1] - target[1], corner[2] - target[2]];
      const depth = Math.max(distance * 0.1, distance - dot(from, back));
      const px = (dot(from, right) * focal) / depth;
      const py = (dot(from, up) * focal) / depth;
      left = Math.min(left, px);
      far = Math.max(far, px);
      top = Math.min(top, py);
      low = Math.max(low, py);
    }
    const sx = ((left + far) / 2 / focal) * distance;
    const sy = ((top + low) / 2 / focal) * distance;
    for (let axis = 0; axis < 3; axis++) target[axis] += right[axis] * sx + up[axis] * sy;
    distance *= Math.max((far - left) / room.w, (low - top) / room.h);
  }
  return { x: target[0], y: target[1], z: target[2], distance, turn, tilt, cx: room.x + room.w / 2, cy: room.y + room.h / 2 };
}

/** Straight down on the map, so that it fills the whole room and runs over its edges. */
export function cover(side: number, room: Room, height: number, fov: number, spare: number): Pose {
  const focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  const scale = (Math.max(room.w, room.h) / side) * spare;
  return { x: 0, y: 0, z: 0, distance: focal / scale, turn: 0, tilt: Math.PI / 2, cx: room.x + room.w / 2, cy: room.y + room.h / 2 };
}

export function between(a: Pose, b: Pose, t: number): Pose {
  const mix = (u: number, v: number) => u + (v - u) * t;
  return {
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    z: mix(a.z, b.z),
    // Distances are felt as ratios.
    distance: Math.exp(mix(Math.log(a.distance), Math.log(b.distance))),
    turn: mix(a.turn, b.turn),
    tilt: mix(a.tilt, b.tilt),
    cx: mix(a.cx, b.cx),
    cy: mix(a.cy, b.cy),
  };
}

export function aim(camera: PerspectiveCamera, pose: Pose, width: number, height: number): void {
  const { back } = axes(pose.turn, pose.tilt);
  camera.position.set(pose.x + back[0] * pose.distance, pose.y + back[1] * pose.distance, pose.z + back[2] * pose.distance);
  // North is up in the picture. This holds from straight above, too, where "up" itself would not.
  camera.up.set(-Math.sin(pose.turn), 0, -Math.cos(pose.turn));
  camera.lookAt(pose.x, pose.y, pose.z);
  camera.near = pose.distance / 20;
  camera.far = pose.distance * 6;
  camera.aspect = width / height;
  camera.setViewOffset(width, height, width / 2 - pose.cx, height / 2 - pose.cy, width, height);
}
