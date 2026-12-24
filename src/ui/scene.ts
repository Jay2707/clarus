import * as T from 'three';
import clauses from '../app/clauses.json';
import type { Kind } from '../rag/types';
import { KIND, side } from './bits';

const HEIGHT = 1.414; // sheets are A4, one unit wide
const DARK = '#0e3b48';
const PAPER: Record<Kind, string> = {
  grant: '#ffffff', wait: '#f8df8b', limit: '#f4b9bd', exclusion: '#f0ad62', duty: '#b4dcc0', definition: '#cddde1', info: '#cddde1',
};
/** The maternity promise, and the two clauses its wording points to. They get sharper paper. */
const STARS = ['3.9', '6.5', '5.5'];
const MARKED: Record<string, RegExp> = { '3.9': /clause 5\.5|clause 6\.5/g, '6.5': /24 months/g, '5.5': /₹35,000|₹50,000/g };

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
/** The same scatter on every visit. */
const noise = (i: number, k: number) => ((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1 + 1) % 1;

function draw(ctx: CanvasRenderingContext2D, clause: (typeof clauses)[number], x: number, y: number, w: number, h: number) {
  const u = w / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.fillStyle = PAPER[clause.kind as Kind];
  ctx.fillRect(0, 0, w, h);
  // The punched, perforated top edge
  ctx.fillStyle = '#0a2a34';
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc((i + 0.5) * (w / 12), 5 * u, 1.5 * u, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 50; i++) ctx.fillRect(i * 2 * u, 10 * u, u, 0.35 * u);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#12262c';
  ctx.font = `400 ${17 * u}px Marcellus`;
  ctx.fillText(clause.id.startsWith('p') ? '' : clause.id, 9 * u, 32 * u);
  let line = 46 * u;
  const wrap = (text: string, step: number, marks?: RegExp) => {
    const lit = new Set([...(marks ? text.matchAll(marks) : [])].flatMap((m) => [...m[0]].map((_, i) => m.index + i)));
    let at = 9 * u;
    let pos = 0;
    for (const word of text.split(/(?<= )/)) {
      const size = ctx.measureText(word).width;
      if (at + ctx.measureText(word.trimEnd()).width > w - 8 * u) {
        at = 9 * u;
        line += step;
      }
      if (lit.has(pos)) {
        ctx.fillStyle = '#ffd84d';
        ctx.fillRect(at - u * 0.6, line - step * 0.72, size, step * 0.95);
        ctx.fillStyle = '#12262c';
      }
      ctx.fillText(word, at, line);
      at += size;
      pos += word.length;
    }
  };
  ctx.font = `400 ${8.6 * u}px Marcellus`;
  wrap(clause.title, 10 * u);
  line += 11 * u;
  ctx.font = `450 ${5.1 * u}px "Hanken Grotesk Variable", Arial, sans-serif`;
  wrap(clause.text, 7.2 * u, MARKED[clause.id]);
  ctx.globalAlpha = 0.65;
  ctx.font = `600 ${4.2 * u}px "Hanken Grotesk Variable", Arial, sans-serif`;
  ctx.fillText(KIND[clause.kind as Kind], 9 * u, h - 8 * u);
  ctx.restore();
}

/** Curved paper drawn from one large picture of many sheets. The back shows the same wording, the right way round. */
function paper(which: typeof clauses, cols: number, rows: number, w: number, h: number, anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = cols * w;
  canvas.height = rows * h;
  const ctx = canvas.getContext('2d')!;
  which.forEach((c, i) => draw(ctx, c, (i % cols) * w, Math.floor(i / cols) * h, w, h));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = anisotropy;

  const shape = new T.PlaneGeometry(1, HEIGHT, 14, 6);
  shape.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(which.flatMap((_, i) => [(i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / rows])), 2));
  const look = new T.InstancedBufferAttribute(new Float32Array(which.length * 2), 2); // curl, brightness
  shape.setAttribute('look', look);

  const curl = (shader: { vertexShader: string }) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 cell; attribute vec2 look; varying vec2 vCell; varying vec2 vSheet; varying float vLit;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(-2. * look.x * (position.x + .5), 0., 1.));')
      .replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.z += look.x * (position.x + .5) * (position.x + .5); vCell = cell; vSheet = uv; vLit = look.y;');
  };
  const material = new T.MeshStandardMaterial({ map, roughness: 0.82, side: T.DoubleSide });
  material.onBeforeCompile = (shader) => {
    curl(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCell; varying vec2 vSheet; varying float vLit;')
      .replace('#include <map_fragment>', `vec2 spot = vec2(gl_FrontFacing ? vSheet.x : 1. - vSheet.x, vSheet.y); diffuseColor.rgb *= texture2D(map, vCell + spot * vec2(${(1 / cols).toFixed(6)}, ${(1 / rows).toFixed(6)})).rgb * vLit;`);
  };
  // Without a key of its own, three.js would give every paper the first one's grid.
  material.customProgramCacheKey = () => `${cols}x${rows}`;
  const shadow = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
  shadow.onBeforeCompile = curl;
  const mesh = new T.InstancedMesh(shape, material, which.length);
  mesh.customDepthMaterial = shadow;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, look, free: () => (map.dispose(), shape.dispose(), material.dispose(), shadow.dispose(), mesh.dispose()) };
}

interface Pose { at: T.Vector3; turn: T.Quaternion; size: number; curl: number; lit: number }
type Formation = (i: number, time: number) => Pose;
const euler = new T.Euler();
const pose = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, size = 1, curl = 0.06, lit = 1): Pose =>
  ({ at: new T.Vector3(x, y, z), turn: new T.Quaternion().setFromEuler(euler.set(rx, ry, rz, 'YXZ')), size, curl, lit });

const N = clauses.length;
const sides = clauses.map((c) => side(c.kind as Kind));
const rank = sides.map((s, i) => sides.slice(0, i).filter((x) => x === s).length);
const star = clauses.map((c) => STARS.indexOf(c.id));

/** One formation and one camera for each act. `tall` is a phone held upright. */
function acts(tall: boolean): { sheets: Formation[]; camera: [T.Vector3, T.Vector3][] } {
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
  /** The policy stood on end and opened all the way round. */
  const fan: Formation = (i, time) => {
    const a = (i / N) * Math.PI * 2 + time * 0.09;
    const r = 0.78;
    return pose(Math.cos(a) * r, 0, Math.sin(a) * r, 0, -a, 0, 1.36, 0.16 + 0.07 * Math.sin(i * 1.9 + time * 0.8), 1);
  };
  /** Torn loose and circling. */
  const storm: Formation = (i, time) => {
    const a = i * 2.399 + time * (0.07 + 0.05 * noise(i, 1));
    const r = (tall ? 1.5 : 3.1) + (tall ? 1 : 1.5) * noise(i, 2);
    // One ring above and one below, which leaves the number behind them in view.
    const y = (i % 2 ? 1 : -1) * (1 + 2.5 * noise(i, 3)) + 0.18 * Math.sin(time * 0.6 + i);
    return pose(Math.cos(a) * r, y, Math.sin(a) * r, (noise(i, 4) - 0.5) * 0.8, Math.PI / 2 - a + (noise(i, 5) - 0.5) * 1.1, (noise(i, 6) - 0.5) * 0.9, 0.95, 0.3 * (noise(i, 7) - 0.3), 1);
  };
  /** A curved wall: what gives above, what takes back below. */
  const wall: Formation = (i, time) => {
    if (sides[i] === 'neutral') return pose((noise(i, 1) - 0.5) * 16, (noise(i, 2) - 0.5) * 8, -9, 0, 0, 0, 0);
    const give = sides[i] === 'give';
    const cols = tall ? 8 : give ? 12 : 14;
    const row = Math.floor(rank[i] / cols);
    const inRow = give ? 24 : 42;
    const width = Math.min(cols, inRow - row * cols);
    const a = ((rank[i] % cols) - (width - 1) / 2) * (tall ? 0.067 : 0.145);
    const R = tall ? 15 : 7.6;
    const [first, step] = tall ? [2.24, 1.4] : [2.15, 1.5];
    const y = give ? first + (Math.ceil(24 / cols) - 1 - row) * step : -first - row * step;
    const sway = 0.03 * Math.sin(time * 0.9 + i * 0.7);
    return pose(Math.sin(a) * R, y + sway, R - Math.cos(a) * R - 1, 0, -a, sway * 0.6, tall ? 0.9 : 0.97, 0.07 + sway, 1);
  };
  const far = (i: number, time: number, lit: number) => {
    const s = storm(i, time * 0.6);
    return { ...s, at: s.at.clone().multiplyScalar(2.2).add(v(0, 0, -15)), lit };
  };
  /** The promise in front, with the clauses it points to. */
  const chain: Formation = (i, time) => {
    const bob = 0.025 * Math.sin(time * 0.8 + i);
    if (star[i] < 0) return far(i, time, 0.75);
    if (tall) return [pose(0, 0.62 + bob, 0, 0, 0.06, 0, 1.18, 0.05), pose(-0.56, -1.15 + bob, 0.15, 0, 0.14, 0.03, 0.98, 0.08), pose(0.56, -1.05 + bob, 0, 0, -0.12, -0.03, 0.98, 0.08)][star[i]];
    return [pose(0.1, -0.06 + bob, 0, 0, 0.14, 0.01, 1.42, 0.06), pose(1.98, -0.78 + bob, 0.1, 0, -0.24, -0.03, 1.08, 0.1), pose(1.92, 0.76 + bob, -0.2, 0, -0.2, 0.03, 1.08, 0.1)][star[i]];
  };
  /** Everything back in one pile, with the answer on top. */
  const pile: Formation = (i, time) => {
    const x = tall ? 0 : 1.05;
    const y = tall ? 0.62 : 0;
    const bob = 0.02 * Math.sin(time * 0.7);
    const turn = new T.Quaternion().setFromEuler(euler.set(-0.32, tall ? -0.2 : -0.46, tall ? 0.05 : 0.1, 'YXZ'));
    const top = star[i] >= 0;
    const depth = top ? [0.12, 0.08, 0.04][star[i]] : -0.02 - ((i * 37) % N) * 0.011;
    const [dx, dy, dz] = top ? [[0, 0, 0], [0.16, -0.24, -0.06], [0.32, -0.5, -0.12]][star[i]] : [(noise(i, 1) - 0.5) * 0.09, (noise(i, 2) - 0.5) * 0.07, (noise(i, 3) - 0.5) * 0.09];
    const at = v(dx, dy, depth).applyQuaternion(turn).multiplyScalar(1.3).add(v(x, y + bob, 0));
    return { at, turn: turn.multiply(new T.Quaternion().setFromEuler(euler.set(0, 0, dz))), size: 1.3, curl: 0.015, lit: 1 };
  };
  return {
    sheets: [fan, storm, wall, chain, pile],
    camera: tall
      ? [[v(0, 1.7, 11), v(0, -1, 0)], [v(0, 0, 9.6), v(0, -0.9, 0)], [v(0, -1.67, 26), v(0, -1.67, 0)], [v(0, -1, 9), v(0, -1, 0)], [v(0, -0.7, 8), v(0, -0.7, 0)]]
      : [[v(0, 2.7, 6.3), v(0, 0.62, 0)], [v(0.4, 0.9, 8.8), v(0, 0, 0)], [v(0, -0.75, 18.5), v(0, -0.75, 0)], [v(0, 0.05, 5.1), v(0, 0.05, 0)], [v(0, 0.1, 4.7), v(0, -0.05, 0)]],
  };
}

/** Plays the policy on the canvas of `gl`. `scroll` says which act it is at, 0 to 4, with fractions on the way between two. */
export async function play(gl: WebGL2RenderingContext, scroll: () => number, still: boolean): Promise<() => void> {
  const canvas = gl.canvas as HTMLCanvasElement;
  await Promise.all(['400 20px Marcellus', '450 20px "Hanken Grotesk Variable"', '600 20px "Hanken Grotesk Variable"'].map((f) => document.fonts.load(f, '₹aé')));
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  const scene = new T.Scene();
  const fog = (scene.fog = new T.Fog(DARK, 7, 24));
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 60);

  const cell = Math.min(362, Math.floor(Math.min(renderer.capabilities.maxTextureSize, 4096) / 10));
  const grain = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const all = paper(clauses, 10, 8, cell, Math.floor(cell * HEIGHT), grain);
  const stars = paper(STARS.map((id) => clauses.find((c) => c.id === id)!), 3, 1, 900, Math.floor(900 * HEIGHT), grain);
  scene.add(all.mesh, stars.mesh);

  scene.add(new T.HemisphereLight('#e3f3f7', '#2b5a68', 1.35));
  const key = new T.DirectionalLight('#fff3df', 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0012;
  key.shadow.normalBias = 0.05;
  key.shadow.radius = 5;
  scene.add(key, key.target);
  const rim = new T.DirectionalLight('#57c7dd', 2.4);
  rim.position.set(-4, 2, -6);
  const fill = new T.DirectionalLight('#fff8ec', 1.5);
  fill.position.set(-3, 0.5, 6);
  scene.add(rim, fill);

  const floor = new T.Mesh(new T.CircleGeometry(7, 48), new T.ShadowMaterial({ opacity: 0.55 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.98;
  floor.receiveShadow = true;
  scene.add(floor);

  // Lines of light from the promise to the two clauses it names. They start at its edge, because light does not show on white paper.
  const thread = new T.MeshBasicMaterial({ color: '#7fe6fb', transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  const layers = [[0.006, 1], [0.013, 0.2], [0.024, 0.09], [0.04, 0.045]].map(([r, strength]) => ({ r, strength, material: thread.clone() }));
  const threads = [1, 2].flatMap((to) => layers.map((layer) => ({ to, ...layer, mesh: new T.Mesh(new T.BufferGeometry(), layer.material) })));
  threads.forEach(({ mesh }) => scene.add(mesh));

  const dust = new T.Points(
    new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(Array.from({ length: 900 }, (_, i) => (noise(i, 9) - 0.5) * 14)), 3)),
    new T.PointsMaterial({ color: '#a9dbe6', size: 0.018, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  scene.add(dust);

  let script = acts(false);
  let tall = false;
  let detail = 1;
  const size = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setPixelRatio(Math.min(devicePixelRatio, w < 700 ? 1.6 : 1.75) * detail);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    tall = w / h < 0.85;
    // Between a phone and a wide screen, open the lens so the sides still fit.
    camera.fov = tall ? 38 : 36 * clamp(1.7 / camera.aspect, 1, 1.5);
    camera.updateProjectionMatrix();
    script = acts(tall);
  };

  const pointer = new T.Vector2();
  const lean = new T.Vector2();
  const point = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5);
  };

  const matrix = new T.Matrix4();
  const scale = new T.Vector3();
  const nudge = new T.Vector3();
  const look = new T.Vector3();
  const placed: Pose[] = [];
  const place = (i: number, act: number, t: number, time: number): Pose => {
    const a = script.sheets[act](i, time);
    if (t <= 0) return a;
    const b = script.sheets[act + 1](i, time);
    if (t >= 1) return b;
    // Sheets leave one after another, and swing wide on the way.
    const own = ease(clamp(t * 1.55 - 0.55 * noise(i, 8 + act)));
    const swing = Math.sin(own * Math.PI) * (star[i] >= 0 ? 0.25 : 0.9);
    a.at.lerp(b.at, own).add(nudge.set((noise(i, 21) - 0.5) * swing, (noise(i, 22) - 0.5) * swing, swing * 0.8 * noise(i, 23)));
    a.turn.slerp(b.turn, own);
    a.size += (b.size - a.size) * own;
    a.curl += (b.curl - a.curl) * own + swing * 0.12;
    a.lit += (b.lit - a.lit) * own;
    return a;
  };
  /** A point on a curled sheet, from its middle. */
  const spot = (p: Pose, x: number, y: number) => new T.Vector3(x, y, 0.03 + p.curl * (x + 0.5) ** 2).multiplyScalar(p.size).applyQuaternion(p.turn).add(p.at);

  let s = scroll();
  const render = (time: number) => {
    const act = Math.min(3, Math.floor(s));
    const t = clamp((s - act - 0.2) / 0.6);
    for (let i = 0; i < N; i++) {
      const p = (placed[i] = place(i, act, t, time));
      const [own, slot] = star[i] >= 0 ? [stars, star[i]] : [all, i];
      own.mesh.setMatrixAt(slot, matrix.compose(p.at, p.turn, scale.setScalar(p.size)));
      own.look.setXY(slot, p.curl, p.lit);
      if (star[i] >= 0) all.mesh.setMatrixAt(i, matrix.makeScale(0, 0, 0));
    }
    for (const { mesh, look: seen } of [all, stars]) mesh.instanceMatrix.needsUpdate = seen.needsUpdate = true;

    const move = ease(t);
    camera.position.lerpVectors(script.camera[act][0], script.camera[act + 1][0], move);
    look.lerpVectors(script.camera[act][1], script.camera[act + 1][1], move);
    lean.lerp(pointer, 0.05);
    const reach = camera.position.distanceTo(look);
    camera.position.x += lean.x * reach * 0.16;
    camera.position.y -= lean.y * reach * 0.1;
    camera.lookAt(look);
    // The wall is seen from far off and must not fade into the dark, so the fog starts behind what the camera looks at.
    fog.near = reach + 1.5;
    fog.far = reach + 14;
    // Straight on for the wall, from the side for the rest, so the paper keeps its shape.
    key.position.set(look.x + 3.2 * clamp(Math.abs(s - 2) * 2, 0.1), look.y + 5.5, look.z + 4.5);
    key.target.position.copy(look);
    const span = s > 1.4 && s < 2.75 ? (tall ? 13 : 9.5) : 3.6;
    if (key.shadow.camera.right !== span) {
      Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.1, far: 30 });
      key.shadow.camera.updateProjectionMatrix();
    }
    floor.material.opacity = 0.55 * clamp(1 - s * 3);
    dust.rotation.y = time * 0.012;
    dust.position.y = s * 0.6;

    const drawn = clamp((s - 2.72) / 0.25) * clamp((3.28 - s) / 0.12);
    for (const { to, r, strength, material, mesh } of threads) {
      mesh.visible = drawn > 0;
      material.opacity = drawn * strength;
      if (!drawn) continue;
      const promise = placed[star.indexOf(0)];
      const target = placed[star.indexOf(to)];
      const from = tall ? spot(promise, to === 1 ? -0.25 : 0.25, -HEIGHT / 2) : spot(promise, 0.5, to === 2 ? -0.1 : -0.19);
      const end = tall ? spot(target, 0, HEIGHT / 2) : spot(target, -0.5, to === 2 ? 0.1 : 0.25);
      const middle = from.clone().lerp(end, 0.5).add(nudge.set(0, tall ? 0 : to === 2 ? 0.2 : -0.2, 0.2));
      const path = new T.QuadraticBezierCurve3(from, middle, end);
      mesh.geometry.dispose();
      mesh.geometry = new T.TubeGeometry(path, 40, r, 8);
      mesh.geometry.setDrawRange(0, Math.max(1, Math.ceil(40 * drawn)) * 8 * 6);
    }
    renderer.render(scene, camera);
  };

  let frame = 0;
  let before = 0;
  let pace = 16;
  let shown = true;
  const start = performance.now();
  const clock = () => (still ? 0 : (performance.now() - start) / 1000);
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    // The camera follows the scroll with a little weight, at the same pace on every screen.
    const target = scroll();
    const passed = Math.min(now - before, 100);
    s += (target - s) * (1 - Math.exp(-passed / 130));
    before = now;
    // A device that cannot keep up gets a softer picture, then no shadows, rather than a slow one.
    pace += (passed - pace) * 0.05;
    if (pace > 36 && key.castShadow) {
      if (detail < 0.6) key.castShadow = false;
      else detail *= 0.75;
      pace = 16;
      size();
    }
    render(clock());
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (!still && shown) frame = requestAnimationFrame(tick);
  };
  const resized = new ResizeObserver(() => (size(), render(clock())));
  const seen = new IntersectionObserver(([e]) => ((shown = e.isIntersecting), run()));
  size();
  resized.observe(canvas);
  seen.observe(canvas);
  if (!still) addEventListener('pointermove', point);
  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    seen.disconnect();
    removeEventListener('pointermove', point);
    threads.forEach(({ mesh }) => mesh.geometry.dispose());
    all.free();
    stars.free();
    renderer.dispose();
  };
}
