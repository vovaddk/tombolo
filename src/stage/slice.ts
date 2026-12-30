/** The sawn face of the stack, the ground it stands for, and the part of the hill that no sheet fills. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import { lookOf } from '../core/palette.ts';
import type { Plan } from '../core/plan.ts';
import { riseOf, sliceGround, sliceSheets } from '../core/slice.ts';

type Corner = [x: number, y: number];

function flat(quads: Corner[][], z: number, colours: Color[] | null, material: MeshBasicMaterial): Mesh {
  const position = new Float32Array(quads.length * 18);
  const colour = new Float32Array(quads.length * 18);
  let at = 0;
  quads.forEach(([a, b, c, d], i) => {
    for (const [x, y] of [a, b, c, a, c, d]) {
      position.set([x, y, z], at);
      if (colours) colours[i].toArray(colour, at);
      at += 3;
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  if (colours) geometry.setAttribute('color', new BufferAttribute(colour, 3));
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** `y` is counted in millimetres from the north edge of the map. */
export function cutFace(plan: Plan, y: number): Mesh[] {
  const { side, thickness } = plan;
  const line = Math.min(side - 1e-3, Math.max(1e-3, y));
  const z = line - side / 2;
  const wood: Corner[][] = [];
  const colours: Color[] = [];
  sliceSheets(plan, line).forEach((spans, i) => {
    const look = lookOf(plan.sheets, i);
    const face = new Color(look.face).multiplyScalar(0.94);
    const seam = new Color(look.burnt);
    const low = i * thickness;
    const high = low + thickness;
    for (const { from, to } of spans) {
      const [x0, x1] = [from - side / 2, to - side / 2];
      const box = (ax: number, ay: number, bx: number, by: number): Corner[] => [
        [ax, ay],
        [bx, ay],
        [bx, by],
        [ax, by],
      ];
      wood.push(box(x0, low, x1, high), box(x0, low, x1, low + 0.3), box(x0, low, x0 + 0.35, high), box(x1 - 0.35, low, x1, high));
      colours.push(face, seam, seam, seam);
    }
  });

  const ground = sliceGround(plan, line);
  const points = Array.from(ground, (metres, i): Corner => [(i / (ground.length - 1)) * side - side / 2, Math.max(0.2, riseOf(plan, metres))]);
  const missing: Corner[][] = [];
  const ribbon: Corner[][] = [];
  const thick = side / 560;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    missing.push([[a[0], 0], [b[0], 0], b, a]);
    const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = (-(b[1] - a[1]) / run) * thick;
    const ny = ((b[0] - a[0]) / run) * thick;
    ribbon.push([a, b, [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]]);
  }

  const cap = flat(wood, z + 0.02, colours, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }));
  const ghost = flat(missing, z - 0.05, null, new MeshBasicMaterial({ color: 0xffffff, transparent: true, side: DoubleSide, depthWrite: false, fog: false }));
  ghost.userData.fades = 0.42;
  ghost.renderOrder = 6;
  const edge = flat(ribbon, z + 0.1, null, new MeshBasicMaterial({ color: 0xffffff, transparent: true, side: DoubleSide, fog: false }));
  edge.userData.fades = 1;
  edge.renderOrder = 7;
  return [cap, ghost, edge];
}
