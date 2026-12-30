/** Wood, and the movement of every piece, added to the standard material of Three.js. */
import {
  Color,
  DoubleSide,
  LineBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  RGBADepthPacking,
  Vector3,
  Vector4,
  type IUniform,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { MOST_SHEETS } from '../core/config.ts';
import { WATER, lookOf } from '../core/palette.ts';
import type { Plan } from '../core/plan.ts';

export interface WoodUniforms extends Record<string, IUniform> {
  /** Per sheet: movement east, up and south in millimetres, and how brightly it is lit. */
  uSheet: IUniform<Vector4[]>;
  uFace: IUniform<Vector3[]>;
  uGrain: IUniform<Vector3[]>;
  uBurnt: IUniform<Vector3[]>;
  /** 0 in the stack, 1 on the stock sheets. */
  uFlat: IUniform<number>;
  uArc: IUniform<number>;
}

const SHEETS = MOST_SHEETS + 2;

export function woodUniforms(): WoodUniforms {
  const list = () => Array.from({ length: SHEETS }, () => new Vector3());
  return {
    uSheet: { value: Array.from({ length: SHEETS }, () => new Vector4(0, 0, 0, 1)) },
    uFace: { value: list() },
    uGrain: { value: list() },
    uBurnt: { value: list() },
    uFlat: { value: 0 },
    uArc: { value: 0 },
  };
}

export function setWoods(uniforms: WoodUniforms, plan: Plan): void {
  const colour = new Color();
  plan.sheets.forEach((_, i) => {
    const look = lookOf(plan.sheets, i);
    for (const [uniform, hex] of [
      [uniforms.uFace, look.face],
      [uniforms.uGrain, look.grain],
      [uniforms.uBurnt, look.burnt],
    ] as const) {
      colour.set(hex);
      uniform.value[i].set(colour.r, colour.g, colour.b);
    }
  });
}

const VERTEX_HEAD = /* glsl */ `
attribute float aSheet;
attribute vec2 aMove; // turned, delay
attribute vec2 aFrom;
attribute vec2 aTo;
uniform vec4 uSheet[${SHEETS}];
uniform float uFlat;
uniform float uArc;
float travelled() {
  float t = clamp(uFlat * 1.55 - aMove.y * 0.55, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
mat2 quarter(float t) {
  float a = aMove.x * t * 1.5707963;
  return mat2(cos(a), sin(a), -sin(a), cos(a));
}
vec3 placed(vec3 p) {
  vec4 move = uSheet[int(aSheet + 0.5)];
  float t = travelled();
  vec2 centre = mix(aFrom + move.xz, aTo, t);
  vec2 local = quarter(t) * (p.xz - aFrom);
  float up = mix(move.y, 0.6 + max(0.0, move.w - 1.0) * 60.0, t) + uArc * 4.0 * t * (1.0 - t) * (0.55 + aMove.y);
  return vec3(centre.x + local.x, p.y + up, centre.y + local.y);
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform vec3 uFace[${SHEETS}];
uniform vec3 uGrain[${SHEETS}];
uniform vec3 uBurnt[${SHEETS}];
uniform vec4 uSheet[${SHEETS}];
varying vec3 vWood;
varying float vSide;
flat varying int vSheet;
`;

const NOISE = /* glsl */ `
float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
// Growth rings of a peeled or sliced log: long, slightly wandering bands with fine pores in them.
float grain(vec2 p, float seed) {
  p += seed * vec2(37.7, 91.3);
  float wander = noise(p * vec2(0.006, 0.02)) * 26.0 + noise(p * vec2(0.02, 0.07)) * 5.0;
  float bands = fract((p.y + wander) * 0.085);
  bands = smoothstep(0.0, 0.75, bands) * (1.0 - smoothstep(0.86, 1.0, bands));
  float pores = noise(p * vec2(0.09, 2.6));
  return clamp(bands * 0.62 + pores * 0.42 - 0.12, 0.0, 1.0);
}
`;

function vertex(shader: WebGLProgramParametersWithUniforms, uniforms: WoodUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
    .replace('#include <begin_vertex>', 'vec3 transformed = placed(position);');
}

export function woodMaterial(uniforms: WoodUniforms): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ shadowSide: DoubleSide });
  material.onBeforeCompile = (shader) => {
    vertex(shader, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWood;\nvarying float vSide;\nflat varying int vSheet;')
      .replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal = normal;\nobjectNormal.xz = quarter(travelled()) * normal.xz;\nvWood = position;\nvSide = 1.0 - normal.y;\nvSheet = int(aSheet + 0.5);',
      );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}${NOISE}`).replace(
      '#include <color_fragment>',
      /* glsl */ `
      float lines = grain(vWood.xz, float(vSheet));
      vec3 wood = mix(uFace[vSheet], uGrain[vSheet], lines * 0.62);
      // The side is burnt by the laser, more where the beam comes out.
      vec3 side = mix(uBurnt[vSheet], uGrain[vSheet], 0.10 + 0.16 * noise(vec2(vWood.x + vWood.z, vWood.y * 0.4) * 1.7));
      diffuseColor.rgb = mix(wood, side, step(0.5, vSide)) * min(uSheet[vSheet].w, 1.12);`,
    );
  };
  return material;
}

/** The board that the map lies on: the same dye as the sea, without an end. */
export function tableMaterial(): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ color: WATER });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTable;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTable = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vTable;\n${NOISE}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= 1.04 - 0.16 * grain(vTable, 3.0);');
  };
  return material;
}

export function depthMaterial(uniforms: WoodUniforms): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.onBeforeCompile = (shader) => vertex(shader, uniforms);
  return material;
}

export function lineMaterial(uniforms: WoodUniforms): LineBasicMaterial {
  const material = new LineBasicMaterial({ color: 0x24120a, transparent: true, opacity: 0.5, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    vertex(shader, uniforms);
    // A hair above the face, so that the line is not swallowed by it.
    shader.vertexShader = shader.vertexShader.replace('placed(position)', 'placed(position + vec3(0.0, 0.05, 0.0))');
  };
  return material;
}
