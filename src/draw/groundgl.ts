// @sys draw/groundgl [presentation]: the land layer of a chunk painted on the graphics card: draw/bake bakeChunk's picture from a WebGL2 shader
import type { World } from '../types.ts';
import { B } from '../world/biomes.ts';
import { FLOES, iceOf, INK, LIGHT, LV, meetsOther, nearIce, runsInto, TEX, WANDER } from './bake.ts';
import { PIGMENTS } from './pigments.ts';
import * as Season from './season.ts';
import type { Paint } from './paint.ts';

// bakeChunk (draw/bake) works out each texel by itself, some 260,000 a chunk, which takes a processor 50 to 100 ms and a graphics card next
// to nothing. The two paint the same rules and must be changed together: tests/browser-ground.js compares their pictures in every season.
// bakeChunk stays for a browser without WebGL2, for the tools, and as the picture to compare with.
// What a tile is (its colour in its season, its ice, its neighbours) is read here, for the tiles under the chunk, and handed over as two
// small textures; the shader works out which tile a texel lies in, the grounds' wandering edges, the brush, the light and the shore.

type GL = WebGL2RenderingContext;
type Looks = Uint8Array | null;
// A tile's kind, as bits: land by default; water, the sea's, a wood (its canopy on the overview), water painted nowhere (open and off the
// shore), land that meets another kind of ground.
const KIND = Object.freeze({ water: 1, ocean: 2, wood: 4, none: 8, meets: 16 });
// The uniforms and textures by unit, in the shader's names.
const UNIT = Object.freeze({ colours: 0, shade: 1, brush: 2, tiles: 3 });

const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0, 1);
}`;
const num = (v: number) => (Number.isInteger(v) ? `${v}.` : `${v}`);
const vec = (c: readonly number[]) => `vec3(${c.map(num).join(', ')})`;
// dirs: the neighbours' steps in columns and rows, for even rows and odd ones, in w.nb's order.
const fragment = (dirs: number[][][]) => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
uniform sampler2D colours, shade, brush;
uniform usampler2D tiles;
uniform vec2 origin, world, cells;
uniform float inv, R, HW, AP, STEP;
uniform int level;
uniform ivec2 first, grid;
out vec4 texel;
const ivec2 DIRS[12] = ivec2[12](${dirs.flat().map(([c, r]) => `ivec2(${c}, ${r})`)});
const vec3 ICE[3] = vec3[3](vec3(0), ${[1, 2].map((k) => vec(Season.ICE_RGB[k]!))});
const vec3 STREAK[3] = vec3[3](vec3(0), ${[1, 2].map((k) => vec(Season.ICE_STREAK[k]!))});

float brushAt(vec2 q) {
  vec2 f = floor(q), t = q - f;
  ivec2 i = ivec2(f);
  float a = texelFetch(brush, i & 255, 0).r, b = texelFetch(brush, (i + ivec2(1, 0)) & 255, 0).r,
    c = texelFetch(brush, (i + ivec2(0, 1)) & 255, 0).r, d = texelFetch(brush, (i + ivec2(1, 1)) & 255, 0).r;
  return a + (b - a) * t.x + (c - a) * t.y + (a - b - c + d) * t.x * t.y;
}
float shadeAt(vec2 p) {
  vec2 g = clamp(p / STEP, vec2(0), cells - 1.001);
  ivec2 i = ivec2(g);
  vec2 t = g - vec2(i);
  float a = texelFetch(shade, i, 0).r, b = texelFetch(shade, i + ivec2(1, 0), 0).r,
    c = texelFetch(shade, i + ivec2(0, 1), 0).r, d = texelFetch(shade, i + ivec2(1, 1), 0).r;
  return a + (b - a) * t.x + (c - a) * t.y + (a - b - c + d) * t.x * t.y;
}
// world/grid hexAt: the tile under p as column and row, or -1 off the map
ivec2 hexAt(vec2 p) {
  float x = p.x - AP, y = p.y - R, qf = (${num(Math.sqrt(3) / 3)} * x - y / 3.) / R, rf = (2. / 3. * y) / R, sf = -qf - rf,
    q = floor(qf + .5), r = floor(rf + .5), s = floor(sf + .5), dq = abs(q - qf), dr = abs(r - rf), ds = abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  int row = int(r), col = int(q) + ((row - (row & 1)) >> 1);
  return row >= 0 && row < grid.y && col >= 0 && col < grid.x ? ivec2(col, row) : ivec2(-1);
}
vec2 middle(ivec2 t) { return vec2(HW * (float(t.x) + .5 * float(t.y & 1)) + AP, 1.5 * R * float(t.y) + R); }
// how far o, from a tile's middle, lies toward its side d
float toward(vec2 o, int d) {
  int k = d % 3;
  float v = k == 0 ? o.x : k == 1 ? .5 * o.x - .866 * o.y : -.5 * o.x - .866 * o.y;
  return d < 3 ? v : -v;
}
float reach(vec2 o) { return max(abs(o.x), max(abs(toward(o, 1)), abs(toward(o, 2)))); }
// a tile's facts (tileFacts): kind bits; sides; sides by the water's edge; ice
uvec4 facts(ivec2 t) { return texelFetch(tiles, t - first, 0); }
bool is(uint bits, int bit) { return (int(bits) & bit) != 0; }
vec2 stray(vec2 p, float scale) { return vec2(brushAt(p * scale), brushAt(p * scale + vec2(97, 31))) - .5; }

// draw/bake iceAt
int iceAt(vec2 p, ivec2 t, uvec4 f, out bool pale) {
  pale = false;
  vec2 q = p + stray(p, 1.3) * ${num(2 * WANDER.far)};
  ivec2 j = hexAt(q);
  uvec4 g = j.x < 0 ? uvec4(0) : facts(j);
  bool own = j.x < 0 || !is(g.r, ${KIND.water}) || is(g.r, ${KIND.ocean}) != is(f.r, ${KIND.ocean});
  if (own) { j = t; g = f; }
  int kind = int(g.a);
  if (kind == 0) return 0;
  vec2 o = (own ? p : q) - middle(j);
  float gap = 1e9;
  for (int d = 0; d < 6; d++) if (is(g.b, 1 << d)) gap = min(gap, AP - toward(o, d));
  bool cracked = kind == ${Season.ICE.weak} && abs(brushAt(p * .35 + vec2(7, 61)) - .5) < ${num(FLOES.crack)};
  pale = cracked;
  if (gap >= ${num(FLOES.reach)}) return kind;
  float over = brushAt(p * ${num(FLOES.scale)} + vec2(41, 13)) - ${num(FLOES.open)} * (1. - gap / ${num(FLOES.reach)});
  pale = cracked || over < ${num(FLOES.rim)};
  return over < 0. ? 0 : kind;
}
// draw/bake groundAt: whether the coast's own jitter holds at o; else t is the tile whose ground is painted there, moved is whether it is a neighbour
bool groundAt(vec2 p, vec2 o, uvec4 f, inout ivec2 t, out bool moved) {
  moved = false;
  if (AP - reach(o) > ${num(WANDER.far)}) return false;
  for (int d = 0; d < 6; d++) if (is(f.b, 1 << d) && AP - toward(o, d) < ${num(WANDER.shore)}) return true;
  ivec2 j = hexAt(p + stray(p, 1.3) * ${num(2 * WANDER.far)});
  for (int d = 0; d < 6; d++)
    if (is(f.g, 1 << d) && t + DIRS[(t.y & 1) * 6 + d] == j) { t = j; moved = true; return false; }
  return false;
}
vec4 iced(vec2 p, int kind, bool pale) {
  float m = 1. + (brushAt(p * .05 + vec2(5, 11)) - .5) * .08,
    q = pale ? 1. : brushAt(p * vec2(.03, .22) + vec2(17, 3)) > .66 ? .7 : 0.;
  return vec4(mix(ICE[kind], STREAK[kind], q) * m / 255., 1);
}
vec4 shore(vec2 o, uvec4 f) {
  float md = 99.;
  for (int d = 0; d < 6; d++) if (is(f.g, 1 << d)) md = min(md, AP - toward(o, d));
  float a = max(md < 3.2 ? .86 : 0., max(0., 1. - abs(md - 7.6) / (.55 * max(1., inv * .6))) * .5) * (is(f.r, ${KIND.ocean}) ? 1. : .7);
  return a > .002 ? vec4(vec3(238, 238, 222) / 255., a) : vec4(0);
}
vec4 land(vec2 p, vec2 o, ivec2 t, uvec4 f) {
  bool far = level == 2;
  vec4 c = texelFetch(colours, t - first, 0);
  float m = 1. + (brushAt(p * .045 + vec2(7, 3)) - .5) * .07;
  if (!far) m += (brushAt(p * .8) - .5) * .035;
  else if (is(f.r, ${KIND.wood})) m *= brushAt(p * .12) > .5 ? 1.04 : .9;
  float sh = shadeAt(p) - 1., a = abs(o.x), b = abs(toward(o, 1)), e = abs(toward(o, 2)), k = 0.;
  int d = a >= b && a >= e ? 0 : b >= e ? 1 : 2;
  if (toward(o, d) <= 0.) d += 3;
  if (is(f.b, 1 << d) && !is(f.a, 1 << d)) // the coast's contour; none at the map's edge
    k = clamp((max(1.5, .8 * inv) - AP + reach(o)) / (.5 * inv), 0., 1.) * (far ? .8 : 1.);
  bool dark = sh < 0.;
  float told = (dark ? ${num(LIGHT.dark.most)} : ${num(LIGHT.lit.most)}) * tanh(abs(sh) / (dark ? ${num(LIGHT.dark.half)} : ${num(LIGHT.lit.half)})) * c.a,
    lean = told * (dark ? ${num(LIGHT.dark.lean)} : ${num(LIGHT.lit.lean)});
  vec3 rgb = c.rgb * m * (dark ? 1. - told : 1. + told) * (1. - lean) + (dark ? ${vec(LIGHT.dark.tint)} : ${vec(LIGHT.lit.tint)}) * lean;
  return vec4(mix(rgb, ${vec(INK)}, k) / 255., 1);
}
vec4 paint(vec2 p) {
  ivec2 t = hexAt(p);
  if (p.x >= world.x || p.y >= world.y || t.x < 0) return vec4(0);
  uvec4 f = facts(t);
  if (is(f.r, ${KIND.none})) return vec4(0);
  vec2 o = p - middle(t);
  bool moved, jitter = true;
  if (is(f.r, ${KIND.meets})) {
    jitter = groundAt(p, o, f, t, moved);
    if (moved) { o = vec2(0); f = facts(t); }
  }
  float edge = AP - reach(o);
  if (jitter && level == 0 && edge < 7.6) {
    vec2 q = stray(p, .09) * 3.2;
    if (edge < 2.4) {
      t = hexAt(p + q);
      if (t.x < 0) return vec4(0);
      f = facts(t);
      o = p + q - middle(t);
    } else o += q;
  }
  if (!is(f.r, ${KIND.water})) return land(p, o, t, f);
  bool pale = false;
  int ice = level == 2 ? int(f.a) : iceAt(p, t, f, pale);
  return ice != 0 ? iced(p, ice, pale) : level == 2 ? vec4(0) : shore(o, f);
}
void main() {
  // a canvas's rows run down, the card's up
  vec4 c = paint(origin + vec2(gl_FragCoord.x, ${num(TEX)} - gl_FragCoord.y) * inv);
  texel = vec4(c.rgb * c.a, c.a);
}`;

// The tiles under chunk cx, cy of level l and a few round it, as [first column, first row, columns, rows]: no texel strays farther.
const SPARE = 2;
function under(w: World, l: number, cx: number, cy: number) {
  const s = LV[l].size,
    c0 = Math.max(0, Math.floor((cx * s) / w.HW) - SPARE),
    r0 = Math.max(0, Math.floor((cy * s) / (1.5 * w.R)) - SPARE),
    c1 = Math.min(w.COLS - 1, Math.ceil(((cx + 1) * s) / w.HW) + SPARE),
    r1 = Math.min(w.ROWS - 1, Math.ceil(((cy + 1) * s) / (1.5 * w.R)) + SPARE);
  return [c0, r0, c1 - c0 + 1, r1 - r0 + 1];
}
// What the shader needs of tile i, as four bytes: its KIND; its sides (a bit a side, in w.nb's order) that its ground may run over, on water
// those with land; its sides on the shore, or off the map, on water those with open water; its ice, on land its sides off the map.
function tileFacts(w: World, i: number, far: boolean, look: Looks) {
  let sides = 0,
    edge = 0,
    off = 0;
  const wet = w.water[i];
  for (let d = 0; d < 6; d++) {
    const j = w.nb[i * 6 + d];
    if (j < 0) off |= 1 << d;
    else if (wet ? !w.water[j] : !far && runsInto(w, i, j)) sides |= 1 << d;
    else if (w.water[j] && !(wet && look && iceOf(w, j, look))) edge |= 1 << d;
  }
  if (wet) {
    const shown = look && nearIce(w, i, look),
      none = (far || w.landDist[i] > 1) && !shown;
    return [
      KIND.water | (w.ocean[i] ? KIND.ocean : 0) | (none ? KIND.none : 0),
      sides,
      edge,
      look ? iceOf(w, i, look) : 0,
    ];
  }
  const wood = w.biome[i] === B.FOREST || w.biome[i] === B.PINE,
    meets = !far && meetsOther(w, i, look);
  return [(wood ? KIND.wood : 0) | (meets ? KIND.meets : 0), sides, edge | off, off];
}
// Land tile i's colour in its season, 0..255, and how strongly the relief's light tells on it.
function tileColour(w: World, P: Paint, i: number, look: Looks) {
  const own = [P.tr[i], P.tg[i], P.tb[i]],
    m = look && Season.MIX[Season.tintOf(look[i])][w.biome[i]],
    pigment = PIGMENTS[w.biome[i]];
  if (!pigment) throw new Error(`missing pigment ${w.biome[i]}`);
  return [...(m ? own.map((v, n) => v + (m[n] - v) * m[3]) : own), pigment.shade];
}
function program(gl: GL, w: World) {
  const at = 2 * w.COLS + 2, // any tile of an even row with all its neighbours, and the one below it
    dirs = [at, at + w.COLS].map((i) =>
      Array.from({ length: 6 }, (_, d) => {
        const j = w.nb[i * 6 + d];
        return [(j % w.COLS) - (i % w.COLS), Math.floor(j / w.COLS) - Math.floor(i / w.COLS)];
      }),
    ),
    p = gl.createProgram();
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment(dirs)],
  ] as const) {
    const s = gl.createShader(kind);
    if (!s) throw new Error('no shader');
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(
      `the ground's shader: ${(gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join(' ')}`,
    );
  return p;
}
// Texture t, put on its unit and filled with data, W by H: one number a texel, or four.
function fill(
  gl: GL,
  unit: number,
  t: WebGLTexture,
  W: number,
  H: number,
  data: Float32Array | Uint8Array,
  one: boolean,
) {
  const f = data instanceof Float32Array;
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  const [inside, format] = f ? (one ? [gl.R32F, gl.RED] : [gl.RGBA32F, gl.RGBA]) : [gl.RGBA8UI, gl.RGBA_INTEGER];
  gl.texImage2D(gl.TEXTURE_2D, 0, inside, W, H, 0, format, f ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return t;
}
// A painter of land chunks on gl, a WebGL2 context whose canvas is TEX by TEX: paint(w, P, l, cx, cy, look), bakeChunk's arguments, draws
// the chunk on that canvas, to be copied from it at once. Throws where the card or its driver cannot.
function groundPainter(gl: GL) {
  let made: { p: WebGLProgram; tex: Record<'colours' | 'tiles', WebGLTexture> } | null = null;
  const fixed = new WeakMap<Paint, { close: WebGLTexture; far: WebGLTexture; brush: WebGLTexture }>();
  // The world's own light and brush, sent once for its paint, which never changes them.
  function fixedOf(w: World, P: Paint) {
    let k = fixed.get(P);
    if (!k)
      fixed.set(
        P,
        (k = {
          close: fill(gl, UNIT.shade, gl.createTexture(), w.CW, w.CH, P.soft, true),
          far: fill(gl, UNIT.shade, gl.createTexture(), w.CW, w.CH, P.shade, true),
          brush: fill(gl, UNIT.brush, gl.createTexture(), 256, 256, P.tile, true),
        }),
      );
    return k;
  }
  return function paint(w: World, P: Paint, l: number, cx: number, cy: number, look: Looks = null) {
    if (!made) {
      made = { p: program(gl, w), tex: { colours: gl.createTexture(), tiles: gl.createTexture() } };
      gl.useProgram(made.p);
      for (const [name, unit] of Object.entries(UNIT)) gl.uniform1i(gl.getUniformLocation(made.p, name), unit);
    }
    const { p, tex } = made,
      far = l === 2,
      [c0, r0, cols, rows] = under(w, l, cx, cy),
      colours = new Float32Array(cols * rows * 4),
      facts = new Uint8Array(cols * rows * 4);
    for (let k = 0; k < cols * rows; k++) {
      const i = (r0 + Math.floor(k / cols)) * w.COLS + c0 + (k % cols);
      facts.set(tileFacts(w, i, far, look), k * 4);
      if (!w.water[i]) colours.set(tileColour(w, P, i, look), k * 4);
    }
    const own = fixedOf(w, P);
    fill(gl, UNIT.colours, tex.colours, cols, rows, colours, false);
    fill(gl, UNIT.tiles, tex.tiles, cols, rows, facts, false);
    gl.activeTexture(gl.TEXTURE0 + UNIT.shade);
    gl.bindTexture(gl.TEXTURE_2D, far ? own.far : own.close);
    gl.activeTexture(gl.TEXTURE0 + UNIT.brush);
    gl.bindTexture(gl.TEXTURE_2D, own.brush);
    const at = (name: string) => gl.getUniformLocation(p, name),
      s = LV[l].size;
    gl.uniform1i(at('level'), l);
    for (const [name, v] of Object.entries({ inv: 1 / LV[l].scale, R: w.R, HW: w.HW, AP: w.AP, STEP: w.STEP }))
      gl.uniform1f(at(name), v);
    gl.uniform2f(at('origin'), cx * s, cy * s);
    gl.uniform2f(at('world'), w.W, w.H);
    gl.uniform2f(at('cells'), w.CW, w.CH);
    gl.uniform2i(at('first'), c0, r0);
    gl.uniform2i(at('grid'), w.COLS, w.ROWS);
    gl.viewport(0, 0, TEX, TEX);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost() || gl.getError()) throw new Error('the graphics card did not paint the ground');
  };
}

export { groundPainter };
