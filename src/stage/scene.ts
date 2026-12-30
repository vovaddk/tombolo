/** The wooden map in WebGL. One scene for the whole page; it draws only when something has changed. */
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { MOST_SHEETS } from '../core/config.ts';
import { WATER } from '../core/palette.ts';
import { toStock } from '../core/place.ts';
import type { Plan } from '../core/plan.ts';
import { pointInRing } from '../core/polygons.ts';
import { missingAt, type Missing } from '../core/slice.ts';
import type { Stand } from '../core/travel.ts';
import { drawBoard } from '../draw/board.ts';
import { STRIDE, buildMesh, stockGrid } from './mesh.ts';
import { cutFace } from './slice.ts';
import { clamp01, reducedMotion, smooth, type Label, type Mark, type Stage, type StageHost } from './types.ts';
import { aim, between, cover, frame, type Pose } from './view.ts';
import { depthMaterial, lineMaterial, setWoods, tableMaterial, woodMaterial, woodUniforms } from './wood.ts';

const FOV = 16;
/** Smallest lettering on the boards, CSS pixels. */
const LEAST_TEXT = 15;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const TURN = rad(-28);
/** Height of the sun above the table at each place, degrees. */
const SUN = [56, 40, 48, 64, 58, 56];
const PLACE = { map: 0, coast: 1, lost: 2, lift: 3, cut: 4, order: 5 } as const;

export class WebglStage implements Stage {
  readonly kind = 'webgl';
  private readonly host: StageHost;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV);
  private readonly sun = new DirectionalLight(0xffffff, 1);
  private readonly fog = new Fog(WATER, 1, 2);
  private readonly uniforms = woodUniforms();
  private readonly wood = new Mesh(new BufferGeometry(), woodMaterial(this.uniforms));
  private readonly edges = new LineSegments(new BufferGeometry(), lineMaterial(this.uniforms));
  /** Everything south of this plane is taken away, to look inside. */
  private readonly saw = new Plane(new Vector3(0, 0, -1), 1e6);
  private readonly face = new Group();
  private readonly boards = new Group();
  private plan: Plan | null = null;
  private poses: Pose[] = [];
  private grid: ReturnType<typeof stockGrid> = [];
  private shape = 1;
  /** Height of the lifted stack over the width of the map: taller on a tall screen. */
  private spread = 0.92;
  private turned = 0;
  private stand: Stand = { index: 0, part: 0, pan: 0 };
  /** Millimetres from the north edge of the map. */
  private slice = 0;
  private sawn = NaN;
  private missing: Missing | null = null;
  private readonly out = new Float32Array(MOST_SHEETS + 2);
  private sheet: number | null = null;
  private dawn = 0;
  private asked = 0;
  private before = 0;
  private boardsDrawn = false;
  private busy = false;
  private readonly measure: ResizeObserver;
  private readonly stop = new AbortController();
  private ends: { turned: number; points: [number, number][] } | null = null;
  private width = 0;
  private height = 0;

  constructor(host: StageHost) {
    this.host = host;
    this.renderer = new WebGLRenderer({ canvas: host.canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(new Color(WATER));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.localClippingEnabled = true;
    this.scene.fog = this.fog;

    this.scene.add(new AmbientLight(0xfff6ec, 1), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 2;

    this.wood.castShadow = true;
    this.wood.receiveShadow = true;
    this.wood.material.clippingPlanes = [this.saw];
    this.wood.material.clipShadows = true;
    this.edges.material.clippingPlanes = [this.saw];
    this.wood.customDepthMaterial = depthMaterial(this.uniforms);
    this.wood.frustumCulled = false;
    this.edges.frustumCulled = false;
    this.edges.renderOrder = 5;

    const table = new Mesh(new PlaneGeometry(1, 1), tableMaterial());
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.8;
    table.scale.setScalar(30000);
    table.receiveShadow = true;
    this.scene.add(table, this.boards, this.wood, this.edges, this.face);

    this.measure = new ResizeObserver(() => this.resize());
    this.measure.observe(host.canvas);
    document.addEventListener('visibilitychange', () => this.draw(), { signal: this.stop.signal });
    this.listen();
  }

  setPlan(plan: Plan): void {
    // The first light comes up over the map once.
    if (!this.plan) this.dawn = reducedMotion() ? 1 : 0;
    this.plan = plan;
    this.ends = null;
    this.out.fill(0);
    this.sheet = null;
    this.sawn = NaN;
    setWoods(this.uniforms, plan);
    this.build();
    this.draw();
  }

  private build(): void {
    const { plan } = this;
    if (!plan) return;
    const mesh = buildMesh(plan, this.shape);
    const buffer = new InterleavedBuffer(mesh.data, STRIDE);
    const parts: [string, number, number][] = [
      ['position', 3, 0],
      ['normal', 3, 3],
      ['aSheet', 1, 6],
      ['aMove', 2, 7],
      ['aFrom', 2, 9],
      ['aTo', 2, 11],
    ];
    const make = (index: Uint32Array) => {
      const geometry = new BufferGeometry();
      for (const [name, size, offset] of parts) geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
      geometry.setIndex(new BufferAttribute(index, 1));
      geometry.boundingSphere = new Sphere(new Vector3(), 1e5);
      return geometry;
    };
    this.wood.geometry.dispose();
    this.edges.geometry.dispose();
    this.wood.geometry = make(mesh.index);
    this.edges.geometry = make(mesh.lines);
    this.grid = stockGrid(plan.stocks.length, plan.stockSize.w, plan.stockSize.h, this.shape);
    this.boardsDrawn = false;
    this.clear(this.boards);
    this.pose();
  }

  private texture(canvas: HTMLCanvasElement): CanvasTexture {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return texture;
  }

  private clear(group: Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      if (child instanceof Mesh || child instanceof LineSegments) {
        child.material.map?.dispose();
        child.material.dispose();
        child.geometry.dispose();
      }
    }
  }

  /** The stock boards are drawn when they are first needed. */
  private drawBoards(): void {
    const { plan } = this;
    if (!plan) return;
    const { w, h } = plan.stockSize;
    const scale = Math.min(1500, 5200 / Math.sqrt(plan.stocks.length)) / w;
    const least = (LEAST_TEXT * this.grid[0].width) / this.host.rooms()[PLACE.cut].w;
    plan.stocks.forEach((_, i) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const context = canvas.getContext('2d');
      if (!context) return;
      drawBoard(context, plan, i, { scale, only: null, pieces: false, least });
      const mesh = new Mesh(new PlaneGeometry(w, h), new MeshLambertMaterial({ map: this.texture(canvas), transparent: true }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(this.grid[i].x + w / 2, -0.3, this.grid[i].y + h / 2);
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      this.boards.add(mesh);
    });
    this.boardsDrawn = true;
  }

  private get gap(): number {
    const { plan } = this;
    return plan ? (plan.side * this.spread) / Math.max(1, plan.sheets.length - 1) : 0;
  }

  private pose(): void {
    const { plan, width, height } = this;
    if (!plan || width === 0) return;
    const rooms = this.host.rooms();
    const half = plan.side / 2;
    const stack = plan.sheets.length * plan.thickness;
    const turn = TURN + this.turned;
    const first = this.grid[0];
    const above = Math.PI / 2;
    const tall = rooms[PLACE.lift].h / rooms[PLACE.lift].w;
    this.spread = Math.min(1.75, Math.max(0.92, tall * 1.45 - 0.52));
    // A wide room gets a wide, low view.
    const wide = clamp01((rooms[PLACE.coast].w / rooms[PLACE.coast].h - 1.2) / 0.8);
    this.poses = [
      cover(plan.side, { x: 0, y: 0, w: width, h: height }, height, FOV, 1.03),
      frame({ hx: half, hz: half, height: stack }, rad(-20 + 6 * wide) + this.turned, rad(40 - 13 * wide), rooms[PLACE.coast], height, FOV),
      frame({ hx: half, hz: 1, height: stack * 1.2 }, 0, rad(15), rooms[PLACE.lost], height, FOV),
      frame({ hx: half, hz: half, height: stack + plan.side * this.spread }, turn, rad(21), rooms[PLACE.lift], height, FOV),
      frame({ hx: first.width / 2, hz: first.height / 2, height: 0 }, 0, above, rooms[PLACE.cut], height, FOV),
      cover(plan.side, rooms[PLACE.order], height, FOV, 1),
    ];
  }

  private resize(): void {
    const { canvas } = this.host;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 2 || height < 2) return;
    this.width = width;
    this.height = height;
    // At most about four million points a frame: beyond that the eye gains less than the battery loses.
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4.2e6 / (width * height))));
    this.renderer.setSize(width, height, false);
    this.arrange();
    if (this.plan) this.render(performance.now());
  }

  /** Text or window have changed size: find new places for the picture. */
  arrange(): void {
    if (this.width === 0) return;
    const room = this.host.rooms()[PLACE.cut];
    this.shape = room.w / room.h;
    const { plan } = this;
    if (plan) {
      const next = stockGrid(plan.stocks.length, plan.stockSize.w, plan.stockSize.h, this.shape);
      if (next[0].width !== this.grid[0]?.width) this.build();
    }
    this.pose();
    this.draw();
  }

  travel(stand: Stand): void {
    this.stand = stand;
    this.draw();
  }

  setSlice(slice: number): void {
    this.slice = slice;
    this.draw();
  }

  setSheet(sheet: number | null): void {
    this.sheet = sheet;
    this.draw();
  }

  turnBy(radians: number): void {
    this.turned += radians;
    this.pose();
    this.draw();
  }

  /** Asks for one frame; frames follow each other while something still moves. */
  private draw(): void {
    if (this.asked || document.hidden || !this.plan || this.width === 0) return;
    this.before = 0;
    this.setBusy(true);
    this.asked = requestAnimationFrame(this.tick);
  }

  private setBusy(busy: boolean): void {
    if (busy === this.busy) return;
    this.busy = busy;
    this.host.onBusy(busy);
  }

  private readonly tick = (now: number): void => {
    this.asked = 0;
    const moving = this.render(now);
    if (moving && !document.hidden) this.asked = requestAnimationFrame(this.tick);
    else {
      // What one frame costs, for the tests and the README.
      const { calls, triangles } = this.renderer.info.render;
      this.host.canvas.dataset.cost = `${calls} ${triangles}`;
      this.setBusy(false);
    }
  };

  private render(now: number): boolean {
    const { plan, uniforms, poses, stand } = this;
    if (!plan || poses.length === 0) return false;
    const passed = this.before ? Math.min(100, now - this.before) : 16;
    this.before = now;
    let moving = false;
    if (this.dawn < 1) {
      this.dawn = Math.min(1, this.dawn + passed / 1500);
      moving = true;
    }

    const here = stand.index + stand.part;
    const opened = clamp01(here - PLACE.lost);
    // On the way to the last place the pieces go straight back into the stack.
    const lift = here > PLACE.cut ? 0 : smooth(opened);
    const flat = here > PLACE.cut ? smooth(PLACE.order - here) : smooth(here - PLACE.lift);
    const count = plan.sheets.length;
    const turn = TURN + this.turned;

    const rate = reducedMotion() ? 1 : 1 - Math.exp(-passed / 130);
    const { side, thickness } = plan;
    const [rightX, rightZ, nearX, nearZ] = [Math.cos(turn), -Math.sin(turn), Math.sin(turn), Math.cos(turn)];
    for (let i = 0; i < count; i++) {
      const goal = this.sheet === i ? 1 : 0;
      const next = this.out[i] + (goal - this.out[i]) * rate;
      const still = Math.abs(goal - next) < 0.002;
      this.out[i] = still ? goal : next;
      if (!still) moving = true;
      const a = this.out[i];
      const rise = smooth(lift * 1.5 - 0.5 * (1 - i / Math.max(1, count - 1)));
      const along = a * side * 0.42 * lift;
      const near = a * side * 0.15 * lift;
      const light = flat > 0 && this.sheet !== null ? 1 + (a > 0.5 ? 0.06 * a : -0.45 * flat * Math.min(1, this.most())) : 1 + 0.05 * a;
      uniforms.uSheet.value[i].set(rightX * along + nearX * near, i * thickness + rise * i * this.gap, rightZ * along + nearZ * near, light);
    }
    uniforms.uFlat.value = flat;
    uniforms.uArc.value = side * 0.5;

    // The saw comes in from the south edge on the way to its place and goes out again on the way on.
    const sawing = stand.index === PLACE.coast ? smooth(stand.part * 1.8 - 0.8) : stand.index === PLACE.lost ? 1 - smooth(stand.part * 2.4) : 0;
    const south = side / 2;
    const at = south + (this.slice - side) * sawing;
    this.saw.constant = sawing > 0 ? at : 1e6;
    this.cut(plan, sawing > 0 ? at : NaN, sawing);

    const camera = this.posed(at);
    aim(this.camera, camera, this.width, this.height);
    this.fog.near = camera.distance * 1.25;
    this.fog.far = camera.distance * 2.6;
    this.light(camera, flat);

    this.boards.visible = flat > 0;
    if (flat > 0 && !this.boardsDrawn) this.drawBoards();
    for (const child of this.boards.children as Mesh<PlaneGeometry, MeshLambertMaterial>[]) child.material.opacity = smooth(flat * 2.4);

    this.renderer.render(this.scene, this.camera);
    this.host.onFrame(this.labels(opened, here), sawing > 0.9 ? this.mark(plan, at) : null);
    return moving;
  }

  /** Between two places; the picture of a place moves up with its text. */
  private posed(saw: number): Pose {
    const { poses, stand } = this;
    const at = (index: number, pan: number): Pose => {
      const pose = poses[index];
      return { ...pose, cy: pose.cy - pan, z: index === PLACE.lost ? pose.z + saw : pose.z };
    };
    const from = at(stand.index, stand.pan);
    return stand.part === 0 ? from : between(from, at(stand.index + 1, 0), stand.part);
  }

  private cut(plan: Plan, at: number, strength: number): void {
    this.face.visible = !Number.isNaN(at);
    if (Number.isNaN(at)) return;
    if (at !== this.sawn) {
      this.sawn = at;
      this.clear(this.face);
      this.face.add(...cutFace(plan, at + plan.side / 2));
      this.missing = missingAt(plan, at + plan.side / 2);
    }
    for (const child of this.face.children as Mesh<BufferGeometry, MeshBasicMaterial>[]) {
      if (child.userData.fades) child.material.opacity = child.userData.fades * strength;
    }
  }

  private mark(plan: Plan, at: number): Mark | null {
    const { missing } = this;
    if (!missing) return null;
    const point = new Vector3();
    const seen = (x: number, rise: number): [number, number] => {
      point.set(x - plan.side / 2, rise, at).project(this.camera);
      return [((point.x + 1) / 2) * this.width, ((1 - point.y) / 2) * this.height];
    };
    const [summit, high] = seen(missing.summit, missing.high);
    const [clear, low] = seen(missing.clear, missing.low);
    return { metres: missing.metres, summit, clear, low, high };
  }

  private most(): number {
    let most = 0;
    for (const a of this.out) most = Math.max(most, a);
    return most;
  }

  /** Light from the upper left of the picture, whichever way the table is turned. A level face is always lit alike. */
  private light(camera: Pose, flat: number): void {
    const { plan, sun, stand } = this;
    if (!plan) return;
    const next = SUN[Math.min(SUN.length - 1, stand.index + 1)];
    const degrees = SUN[stand.index] + (next - SUN[stand.index]) * stand.part;
    const risen = 1 - (1 - this.dawn) ** 3;
    const height = rad(16 + (degrees - 16) * risen);
    sun.intensity = (Math.PI - 1) / Math.sin(height);
    const first = this.grid[0];
    const half = plan.side / 2;
    const lifted = clamp01(1 - Math.abs(stand.index + stand.part - PLACE.lift));
    const reach = Math.max(half * (1.5 + 1.1 * this.spread * lifted), flat * Math.hypot(first.width, first.height) * 0.56);
    sun.target.position.set(0, plan.side * 0.35 * this.spread * lifted, 0);
    sun.position.copy(sun.target.position);
    const across = Math.cos(height) * reach * 3;
    const turn = camera.turn;
    sun.position.x += (-0.8 * Math.cos(turn) - 0.6 * Math.sin(turn)) * across;
    sun.position.z += (0.8 * Math.sin(turn) - 0.6 * Math.cos(turn)) * across;
    sun.position.y += Math.sin(height) * reach * 3;
    sun.target.updateMatrixWorld();
    const { shadow } = sun;
    shadow.camera.left = -reach;
    shadow.camera.right = reach;
    shadow.camera.top = reach;
    shadow.camera.bottom = -reach;
    shadow.camera.near = 1;
    shadow.camera.far = reach * 6;
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.0005;
    shadow.normalBias = (reach / 1024) * 1.1;
  }

  private labels(opened: number, here: number): Label[] {
    const { plan, camera } = this;
    if (!plan) return [];
    const strength = smooth(opened * 3 - 2) * (1 - smooth((here - PLACE.lift) * 4));
    if (strength === 0) return [];
    const point = new Vector3();
    return this.findEnds(plan).map(([x, z], i) => {
      const move = this.uniforms.uSheet.value[i];
      point.set(x + move.x, move.y + plan.thickness, z + move.z).project(camera);
      return { sheet: i, x: ((point.x + 1) / 2) * this.width, y: ((1 - point.y) / 2) * this.height, strength };
    });
  }

  /** The point of each sheet that is furthest right in the picture. */
  private findEnds(plan: Plan): [number, number][] {
    if (this.ends && this.ends.turned === this.turned) return this.ends.points;
    const cos = Math.cos(TURN + this.turned);
    const sin = Math.sin(TURN + this.turned);
    const half = plan.side / 2;
    const points = plan.sheets.map(({ pieces }) => {
      let most = -Infinity;
      let end: [number, number] = [0, 0];
      for (const { outline } of pieces) {
        for (let i = 0; i < outline.length; i += 2) {
          const x = outline[i] - half;
          const z = outline[i + 1] - half;
          const right = x * cos - z * sin;
          if (right > most) {
            most = right;
            end = [x, z];
          }
        }
      }
      return end;
    });
    this.ends = { turned: this.turned, points };
    return points;
  }

  /** Which sheet is under a point of the canvas? Worked out from the outlines themselves. */
  private pick(px: number, py: number): number | null {
    const { plan, camera } = this;
    const here = this.stand.index + this.stand.part;
    if (!plan || here < PLACE.lift - 0.2 || here > PLACE.cut + 0.2) return null;
    const origin = camera.position.clone();
    const ray = new Vector3((px / this.width) * 2 - 1, 1 - (py / this.height) * 2, 0.5).unproject(camera).sub(origin).normalize();
    const at = (y: number) => {
      const t = (y - origin.y) / ray.y;
      return new Vector2(origin.x + ray.x * t, origin.z + ray.z * t);
    };
    if (here > PLACE.lift + 0.5) {
      const spot = at(plan.thickness);
      for (const place of plan.placed) {
        const home = this.grid[place.stock];
        const x = spot.x - home.x;
        const y = spot.y - home.y;
        if (x < place.x || y < place.y || x > place.x + place.w || y > place.y + place.h) continue;
        const piece = plan.sheets[place.sheet].pieces[place.piece];
        const move = toStock(piece, place);
        const ring: number[] = [];
        for (let i = 0; i < piece.outline.length; i += 2) ring.push(...move(piece.outline[i], piece.outline[i + 1]));
        if (pointInRing(x, y, ring)) return place.sheet;
      }
      return null;
    }
    const order = plan.sheets.map((_, i) => i).reverse();
    if (this.sheet !== null) order.unshift(this.sheet);
    for (const i of order) {
      const move = this.uniforms.uSheet.value[i];
      const spot = at(move.y + plan.thickness);
      const x = spot.x - move.x + plan.side / 2;
      const y = spot.y - move.z + plan.side / 2;
      for (const piece of plan.sheets[i].pieces) {
        if (pointInRing(x, y, piece.outline) && !piece.holes.some((hole) => pointInRing(x, y, hole))) return i;
      }
    }
    return null;
  }

  private listen(): void {
    const { canvas } = this.host;
    const { signal } = this.stop;
    let from: { x: number; y: number; id: number; moved: boolean } | null = null;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button === 0 && Math.abs(this.stand.index + this.stand.part - PLACE.lift) < 0.4)
          from = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (!from || from.id !== event.pointerId) return;
        const dx = event.clientX - from.x;
        if (!from.moved && Math.hypot(dx, event.clientY - from.y) < 6) return;
        if (!from.moved) canvas.setPointerCapture(event.pointerId);
        from.moved = true;
        from.x = event.clientX;
        this.turnBy(-dx * 0.006);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (event) => {
        if (!from || !from.moved) {
          const box = canvas.getBoundingClientRect();
          this.host.onPick(this.pick(event.clientX - box.left, event.clientY - box.top));
        }
        from = null;
      },
      { signal },
    );
    canvas.addEventListener('pointercancel', () => (from = null), { signal });
  }

  dispose(): void {
    cancelAnimationFrame(this.asked);
    this.stop.abort();
    this.measure.disconnect();
    this.clear(this.boards);
    this.clear(this.face);
    this.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof LineSegments) {
        object.geometry.dispose();
        object.material.dispose();
      }
    });
    this.wood.customDepthMaterial?.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
  }
}
