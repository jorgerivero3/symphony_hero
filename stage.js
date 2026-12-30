// A concert hall and an orchestra whose players follow their own parts.
// Units are metres. The conductor stands at the origin, the audience is towards +z.
// In a player's own space +z is forwards (to the conductor), +x is their left, and heights count from the hip.
import { onTimeline } from './band.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
const HIP = .5, STAND = .95, UPPER = .285, FORE = .285;
const rand = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const mix = (a, b, f) => a + (b - a) * f, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = f => f * f * (3 - 2 * f);

export async function createStage(canvas) {
  const T = await import(THREE_URL), V = (x, y, z) => new T.Vector3(x, y, z);
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false; gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(36, 2, .05, 80); scene.background = new T.Color('#0b0706'); scene.fog = new T.Fog('#0b0706', 16, 42);

  // ---------- shapes ----------
  const paint = (g, color) => { const n = g.attributes.position.count, c = new T.Color(color), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };
  const join = list => {
    const parts = list.map(g => g.index ? g.toNonIndexed() : g), out = new T.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) { const size = parts.reduce((n, g) => n + g.attributes[k].array.length, 0), a = new Float32Array(size); let o = 0; for (const g of parts) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new T.BufferAttribute(a, 3)); }
    return out;
  };
  const box = (w, h, d, c, x = 0, y = 0, z = 0) => paint(new T.BoxGeometry(w, h, d).translate(x, y, z), c);
  const ball = (r, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, n = 14) => paint(new T.SphereGeometry(r, n, n * .75 | 0).scale(sx, sy, sz).translate(x, y, z), c);
  // A round bar from a to b.
  const rod = (a, b, r0, r1, c, n = 9) => { const A = V(...a), B = V(...b), L = A.distanceTo(B), g = new T.CylinderGeometry(r1, r0, L, n, 1); g.translate(0, L / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize())); return paint(g.translate(...a), c); };
  const limb = (a, b, r0, r1, c) => join([rod(a, b, r0, r1, c, 12), ball(r0, c, ...a, 1, 1, 1, 12), ball(r1, c, ...b, 1, 1, 1, 12)]);
  const lathe = (pts, c, n = 18) => paint(new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), n), c);

  const cloth = '#15151a', dark = '#0c0c0e', brass = '#d9a441', silver = '#d5d9de', ebony = '#17120f';
  const torso = join([
    lathe([[.02, -.06], [.165, -.05], [.16, .1], [.178, .28], [.196, .37], [.194, .415], [.172, .455], [.125, .488], [.075, .512], [.054, .532]], cloth, 26).scale(1, 1, .62),
    ball(.064, cloth, .172, .416, 0, 1, .92, .98), ball(.064, cloth, -.172, .416, 0, 1, .92, .98),
    paint(new T.CircleGeometry(.09, 3, -Math.PI / 2).scale(.8, 2.2, 1).rotateX(-.1).translate(0, .37, .118), '#f3f1ec'),
    ball(.02, dark, .022, .485, .098, 1.3, .8, .6, 8), ball(.02, dark, -.022, .485, .098, 1.3, .8, .6, 8),
  ]);
  const gown = join([lathe([[.02, -.08], [.18, -.06], [.15, .1], [.145, .22], [.172, .36], [.17, .41], [.15, .45], [.105, .482]], '#121216', 26).scale(1, 1, .64), ball(.06, '#121216', .158, .414, 0, 1, .92, .98), ball(.06, '#121216', -.158, .414, 0, 1, .92, .98)]);
  const skin = '#ffffff';
  const skull = new T.SphereGeometry(.1, 26, 20); { const p = skull.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / .1, low = Math.max(0, -y), k = 1 - .3 * low ** 1.6; p.setXYZ(i, p.getX(i) * .87 * k, p.getY(i) * (y < 0 ? 1.2 : 1.1), p.getZ(i) * .97 * (1 - .2 * low ** 2) + .012 * low); } skull.computeVertexNormals(); }
  const head = join([rod([0, -.19, -.015], [0, -.07, -.008], .046, .044, skin), paint(skull, skin), ball(.016, skin, 0, -.012, .096, .8, 1.25, 1, 8), ball(.018, skin, .086, -.012, 0, .5, 1.2, .9, 8), ball(.018, skin, -.086, -.012, 0, .5, 1.2, .9, 8),
    ball(.0085, '#1a1210', .031, .014, .0895, 1, 1.15, .6, 8), ball(.0085, '#1a1210', -.031, .014, .0895, 1, 1.15, .6, 8), ball(.013, '#a0584a', 0, -.054, .0835, 1.15, .28, .5, 10), box(.027, .0045, .004, '#3a2a22', .031, .037, .0885), box(.027, .0045, .004, '#3a2a22', -.031, .037, .0885)]);
  const cap = (r, th) => paint(new T.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, th).scale(.9, 1.14, 1), skin);
  // Hair: a shell that starts at the hairline and falls to a chosen length at the back.
  const mop = (front, back, thick, side = .5) => {
    const g = new T.SphereGeometry(.1, 28, 22), p = g.attributes.position, ring = y => Math.sqrt(Math.max(.0001, 1 - (y / .1) ** 2));
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), f = p.getZ(i) / .1, line = f > 0 ? mix(side * .1 - .05, front, f ** .7) : mix(side * .1 - .05, back, (-f) ** .6), under = y < line, yy = under ? line - .014 : y, k = under ? ring(yy) / Math.max(.05, ring(y)) * .84 : 1; p.setXYZ(i, p.getX(i) * .87 * k * thick, yy * 1.1 * (y > 0 ? thick + .02 : 1), (p.getZ(i) * .97 - .006 * clamp(-f * 3)) * k * thick); }
    g.computeVertexNormals(); return paint(g, skin);
  };
  const hairs = [
    mop(.062, -.055, 1.075, .42),
    join([mop(.07, -.05, 1.07, .35), ball(.042, skin, 0, .05, -.108)]),
    join([mop(.068, -.09, 1.09, .1), ball(.088, skin, 0, -.075, -.05, 1.02, 1.5, .62, 18)]),
    mop(.093, -.05, 1.05, .3),
  ];
  const upper = limb([0, 0, 0], [0, UPPER, 0], .05, .041, cloth), fore = join([limb([0, 0, 0], [0, FORE - .075, 0], .041, .031, cloth), rod([0, FORE - .08, 0], [0, FORE - .06, 0], .033, .033, '#ffffff'), ball(.034, skin, 0, FORE - .02, 0, .8, 1.3, .95, 10)]);
  const chair = [box(.42, .035, .4, dark, 0, -.045, -.03), box(.4, .3, .025, dark, 0, .27, -.235), ...[[.18, .14], [-.18, .14], [.18, -.22], [-.18, -.22]].map(([x, z]) => rod([x, -.5, z], [x, -.05, z], .011, .011, '#333'))];
  const legs = w => [1, -1].flatMap(s => [limb([.085 * s, .02, -.02], [(.1 + w) * s, .01, .37], .078, .058, cloth), limb([(.1 + w) * s, .01, .37], [(.11 + w) * s, -.42, .36], .054, .042, cloth), ball(.05, dark, (.115 + w) * s, -.462, .42, .85, .6, 1.9, 10)]);
  const seated = join([...chair, ...legs(.02)]), wide = join([...chair, ...legs(.17)]);
  const standing = join([1, -1].flatMap(s => [limb([.085 * s, 0, 0], [.1 * s, -.46, .015], .082, .056, cloth), limb([.1 * s, -.46, .015], [.105 * s, -.87, 0], .055, .042, cloth), ball(.05, dark, .11 * s, -.915, .055, .85, .6, 1.9, 10)]));
  const bright = (g, k) => { const a = g.attributes.color.array; for (let i = 0; i < a.length; i++) a[i] *= k; return g; };
  const notes = () => { const r = rand(4), out = [], flat = (w, h, c, x, y, z) => out.push(paint(new T.PlaneGeometry(w, h).translate(x, y, z), c)); for (const px of [-.111, .111]) for (let i = 0; i < 7; i++) { const y = .118 - i * .037; flat(.186, .0135, '#b9b7b0', px, y, .0115); for (let x = -.084 + r() * .01; x < .088; x += .009 + r() * .012) flat(.0045, .011, '#26242a', px + x, y + (r() - .5) * .009, .0119); } return out; };
  const desk = join([rod([0, .02, 0], [0, .78, 0], .011, .009, '#222'), ...[0, 2.1, 4.2].map(a => rod([0, .14, 0], [Math.sin(a) * .22, .01, Math.cos(a) * .22], .008, .008, '#222')), ...[box(.48, .31, .01, '#1a1a1c'), box(.48, .012, .05, '#1a1a1c', 0, -.15, .025), bright(box(.215, .285, .004, '#f3f2ee', .111, .005, .009), 1.9), bright(box(.215, .285, .004, '#f3f2ee', -.111, .005, .009), 1.9), ...notes()].map(g => g.rotateX(.38).translate(0, .93, 0))]);

  // The violin family: long axis +z from the button to the scroll, strings facing +y.
  const fiddle = (varnish, edge) => {
    const s = new T.Shape(); s.moveTo(0, 0); s.bezierCurveTo(.07, -.002, .104, .03, .104, .085); s.bezierCurveTo(.104, .125, .088, .13, .078, .137); s.bezierCurveTo(.05, .155, .05, .19, .073, .215); s.bezierCurveTo(.09, .222, .083, .235, .084, .26); s.bezierCurveTo(.086, .32, .055, .353, 0, .355); s.bezierCurveTo(-.055, .353, -.086, .32, -.084, .26); s.bezierCurveTo(-.083, .235, -.09, .222, -.073, .215); s.bezierCurveTo(-.05, .19, -.05, .155, -.078, .137); s.bezierCurveTo(-.088, .13, -.104, .125, -.104, .085); s.bezierCurveTo(-.104, .03, -.07, -.002, 0, 0);
    const plate = (d, y, c, k = 1) => paint(new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: .004, bevelSize: .003, bevelSegments: 2, curveSegments: 7 }).rotateX(Math.PI / 2).scale(k, 1, k).translate(0, y, .355 * (1 - k) / 2), c);
    const f = x => [rod([x, .0225, .15], [x * .8, .0225, .205], .0035, .003, '#1a0b05', 5)];
    return join([plate(.03, .016, varnish), plate(.034, .012, edge, .985), ...f(.036), ...f(-.036), box(.024, .012, .27, ebony, 0, .03, .325), box(.02, .018, .15, '#6b3216', 0, .014, .42), box(.032, .008, .1, ebony, 0, .026, .055), box(.034, .026, .005, '#c79a5b', 0, .03, .178), rod([0, .02, .49], [0, .008, .575], .013, .008, '#5a2912'), ball(.016, '#5a2912', 0, .006, .585, .9, 1, 1), ...[.51, .535].flatMap(z => [rod([-.03, .014, z], [.03, .014, z], .0045, .0045, ebony, 6)]), ...[-.006, -.002, .002, .006].map(x => rod([x * 1.7, .0415, .1], [x, .034, .5], .0009, .0009, '#ddd', 4))]);
  };
  const bow = join([rod([0, .012, 0], [0, .016, .73], .0048, .0034, '#4a1f10', 6), box(.006, .0012, .66, '#efe8d6', 0, 0, .37), box(.012, .02, .05, ebony, 0, .004, .02), box(.008, .02, .012, '#efe8d6', 0, .007, .725)]);
  const pipe = (L, r, c, bellR, keys) => join([rod([0, 0, 0], [0, 0, L], r * .75, r, c), rod([0, 0, L - .07], [0, 0, L], r, bellR, c, 14), rod([0, 0, -.025], [0, 0, .03], r * .3, r * .6, '#c9a877', 8), ...Array.from({ length: keys }, (_, i) => ball(.0085, silver, r * .8 * (i % 2 ? 1 : -1), r * .7, .12 + i * (L - .24) / keys, 1, .5, 1, 6)), rod([r, .004, .12], [r, .004, L - .12], .0022, .0022, silver, 5)]);
  const G = {
    violin: fiddle('#7c3a1a', '#4f210f'), viola: fiddle('#6a2f16', '#43190b'), cello: fiddle('#743517', '#47200d'), bass: fiddle('#55290f', '#371807'),
    flute: join([rod([0, 0, 0], [0, 0, .66], .0095, .0095, silver), ...Array.from({ length: 9 }, (_, i) => ball(.0095, '#eef1f4', 0, .009, .2 + i * .045, 1, .5, 1, 6)), ball(.013, silver, 0, .004, .07, 1, .6, 1.4, 8)]),
    oboe: pipe(.6, .0125, ebony, .023, 9), clarinet: pipe(.64, .015, ebony, .036, 9),
    bassoon: join([rod([0, 0, 0], [0, 0, .86], .034, .03, '#5b2412'), rod([.03, 0, .1], [.03, 0, 1.12], .021, .018, '#6b2c16'), rod([.03, 0, 1.12], [.03, 0, 1.3], .018, .026, '#6b2c16'), rod([.03, 0, 1.285], [.03, 0, 1.305], .028, .028, '#efe6d2'), rod([-.018, 0, .86], [-.05, .05, .92], .006, .005, silver), ...Array.from({ length: 8 }, (_, i) => ball(.012, silver, -.02, .028, .18 + i * .08, 1, .5, 1, 6))]),
    horn: join([paint(new T.TorusGeometry(.125, .0125, 8, 30), brass), paint(new T.TorusGeometry(.098, .0105, 8, 26).translate(.01, -.01, .022), brass), paint(new T.TorusGeometry(.07, .009, 8, 22).translate(.02, 0, .035), brass), rod([.05, .12, 0], [-.03, .33, -.12], .009, .005, brass), paint(new T.LatheGeometry([[.013, 0], [.02, .1], [.036, .18], [.075, .235], [.15, .265]].map(p => new T.Vector2(...p)), 22).rotateZ(2.15).rotateY(.55).translate(-.075, -.085, 0), brass), ...[0, 1, 2].map(i => rod([.045 + i * .028, .03, .02], [.045 + i * .028, .03, .075], .013, .013, brass))]),
    trumpet: join([rod([0, 0, 0], [0, 0, .36], .006, .0065, brass), rod([0, -.055, .08], [0, -.055, .36], .0065, .0065, brass), rod([0, -.0275, .36], [0, -.0276, .361], .03, .03, brass), rod([0, -.055, .1], [0, -.055, .33], .007, .009, brass), paint(new T.LatheGeometry([[.008, 0], [.012, .08], [.024, .13], [.062, .16]].map(p => new T.Vector2(...p)), 20).rotateX(Math.PI / 2).translate(0, 0, .34), brass), ...[.15, .185, .22].map(z => rod([0, -.09, z], [0, .035, z], .0125, .0125, brass)), ball(.012, brass, 0, 0, 0, 1, 1, .8, 10)]),
    trombone: join([rod([.045, 0, 0], [.045, 0, .62], .007, .007, brass), rod([.045, -.09, .02], [.045, -.09, .62], .007, .007, brass), rod([-.05, .05, -.2], [-.05, .05, .15], .009, .013, brass), paint(new T.LatheGeometry([[.013, 0], [.02, .14], [.045, .24], [.105, .3]].map(p => new T.Vector2(...p)), 20).rotateX(Math.PI / 2).translate(-.05, .05, .13), brass), rod([.045, -.09, .02], [-.05, .05, -.2], .008, .008, brass)]),
    slide: join([rod([.045, 0, 0], [.045, 0, .6], .0085, .0085, '#e6bd62'), rod([.045, -.09, 0], [.045, -.09, .6], .0085, .0085, '#e6bd62'), rod([.045, 0, .6], [.045, -.09, .6], .0085, .0085, '#e6bd62')]),
    tuba: join([paint(new T.TorusGeometry(.17, .035, 10, 26).scale(.85, 1.35, 1), brass), paint(new T.TorusGeometry(.1, .024, 8, 22).translate(.02, 0, .05), brass), paint(new T.LatheGeometry([[.04, 0], [.055, .2], [.09, .34], [.2, .46]].map(p => new T.Vector2(...p)), 24).translate(-.12, .1, 0), brass)]),
    timpani: null, keys: null, harp: null, voice: join([box(.3, .22, .012, '#111', 0, 0, 0), box(.28, .2, .004, '#efe9dc', 0, 0, .009)]),
  };
  const drum = join([paint(new T.SphereGeometry(.33, 26, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 1.15, 1).translate(0, .8, 0), '#b8683a'), rod([0, .8, 0], [0, .835, 0], .335, .335, '#8d8d92', 26), rod([0, .836, 0], [0, .84, 0], .318, .318, '#efe7d6', 26), ...[0, 1.57, 3.14, 4.71].map(a => rod([Math.cos(a) * .3, 0, Math.sin(a) * .3], [Math.cos(a) * .33, .8, Math.sin(a) * .33], .012, .012, '#777'))]);
  const mallet = join([rod([0, 0, -.05], [0, 0, .32], .006, .005, '#c8a26a', 6), ball(.022, '#f1ece0', 0, 0, .33)]);
  const baton = join([rod([0, 0, 0], [0, 0, .34], .0035, .0015, '#f5efe2', 6), ball(.012, '#5a2f1a', 0, 0, -.005, 1, 1, 1.6, 8)]);
  const keyboard = join([box(1.05, .16, .8, '#6d2f14', 0, .32, .72), box(.95, .02, .16, '#f0ead8', 0, .27, .36), ...[[.45, .4], [-.45, .4], [0, 1.05]].map(([x, z]) => rod([x, -.5, z], [x, .25, z], .025, .03, '#4c200e'))]);
  const harpG = join([rod([.05, -.42, .5], [.1, .95, .18], .05, .035, '#b98a3e'), rod([.05, -.42, .5], [.03, 1.15, 1.02], .02, .02, '#caa050'), rod([.1, .95, .18], [.03, 1.15, 1.02], .025, .025, '#caa050'), ...Array.from({ length: 14 }, (_, i) => { const f = (i + 1) / 15; return rod([mix(.05, .1, f), mix(-.35, .92, f), mix(.5, .2, f)], [mix(.03, .09, 1 - f), 1.1 - .12 * (1 - f), mix(.98, .24, f)], .0015, .0015, '#eee', 4); })]);

  const mat = (o = {}) => new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0, ...o });
  const M = { cloth: mat({ roughness: .92 }), skin: mat({ roughness: .62 }), hair: mat({ roughness: .75 }), wood: mat({ roughness: .42, envMapIntensity: .75 }), metal: mat({ roughness: .22, metalness: .95, envMapIntensity: 1.25 }), reed: mat({ roughness: .35, envMapIntensity: .8 }), prop: mat({ roughness: .7 }) };

  // ---------- light and reflections ----------
  { const room = new T.Scene(), lamp = (x, y, z, w, h, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    room.background = new T.Color('#1a100a'); lamp(0, 9, 2, 9, 5, '#ffe2b8', 7); lamp(-8, 4, 3, 3, 5, '#ffcf96', 3); lamp(8, 4, 3, 3, 5, '#ffd9a8', 3); lamp(0, 2, -9, 12, 3, '#a8642e', 1.2); const pm = new T.PMREMGenerator(gl); scene.environment = pm.fromScene(room, .03).texture; scene.environmentIntensity = .38; }
  scene.add(new T.HemisphereLight('#ffe9cf', '#3a2113', .55));
  const key = new T.SpotLight('#ffe6c4', 520, 34, .72, .75, 1.7); key.position.set(-2.5, 12, 6.5); key.target.position.set(0, 0, -4.8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.camera.near = 4; key.shadow.camera.far = 26; scene.add(key, key.target);
  const back = new T.SpotLight('#ffbf7d', 260, 30, .9, .9, 1.7); back.position.set(3.5, 10, -13); back.target.position.set(0, .5, -3); scene.add(back, back.target);
  const face = new T.SpotLight('#ffe9cc', 60, 14, .24, .9, 1.6); face.position.set(-1.6, 5.6, -6.5); face.target.position.set(0, 1.5, 0); scene.add(face, face.target);
  const follow = new T.SpotLight('#fff1da', 0, 24, .2, .85, 1.6); follow.position.set(0, 11, 4); scene.add(follow, follow.target);

  // ---------- the hall ----------
  const planks = (w, h, tones, line) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), r = rand(77), n = tones.count; for (let i = 0; i < n; i++) { const L = tones.l + (r() - .5) * tones.v; x.fillStyle = `hsl(${tones.h + (r() - .5) * 5} ${tones.s}% ${L}%)`; x.fillRect(i * w / n, 0, w / n, h); x.globalAlpha = tones.g; for (let k = 0; k < 22; k++) { x.fillStyle = r() > .5 ? '#000' : '#fff3df'; x.fillRect(i * w / n + r() * w / n, 0, .7 + r() * 1.6, h); } x.globalAlpha = 1; x.fillStyle = line; x.fillRect(i * w / n, 0, 1.6, h); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t; };
  const floorT = planks(1024, 256, { count: 12, h: 27, s: 40, l: 30, v: 3.5, g: .045 }, 'rgba(30,12,4,.45)'), wallT = planks(1024, 128, { count: 16, h: 25, s: 40, l: 25, v: 3, g: .04 }, 'rgba(12,5,2,.8)');
  floorT.repeat.set(.55, .55); wallT.repeat.set(5, 1);
  const floorM = new T.MeshStandardMaterial({ map: floorT, roughness: .42, envMapIntensity: .8 }), add = (g, m, sh = true) => { const x = new T.Mesh(g, m); x.receiveShadow = sh; scene.add(x); return x; };
  const half = (r0, r1, h) => { const s = new T.Shape(); s.absarc(0, 0, r1, 0, Math.PI, false); s.absarc(0, 0, r0, Math.PI, 0, true); const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 48 }); g.rotateX(-Math.PI / 2); return g; };
  const RISE = [[6.15, 7.35, .28], [7.35, 8.55, .6], [8.55, 9.8, .95], [9.8, 12.6, 1.3]];
  add(new T.ShapeGeometry(new T.Shape().moveTo(-12.6, 12.6).lineTo(12.6, 12.6).lineTo(12.6, -2.6).quadraticCurveTo(0, -4.2, -12.6, -2.6)).rotateX(-Math.PI / 2), floorM);
  RISE.forEach(([a, b, h]) => { const m = add(half(a, b, h), floorM); m.castShadow = true; });
  { const lip = add(new T.CylinderGeometry(24, 24, 1, 64, 1, true, -.55, 1.1), new T.MeshStandardMaterial({ color: '#2a1409', roughness: .7 })); lip.position.set(0, -.5, -20.6); }
  const shell = new T.MeshStandardMaterial({ map: wallT, roughness: .55, side: T.BackSide, envMapIntensity: .5 });
  add(new T.CylinderGeometry(12.6, 12.6, 6.5, 72, 1, true, Math.PI / 2, Math.PI), shell).position.y = 3.25;
  for (let i = 0; i < 4; i++) { const p = add(new T.CylinderGeometry(9, 9, 13 - i * 1.6, 30, 1, true, -.17, .34).rotateZ(Math.PI / 2).rotateX(Math.PI), new T.MeshStandardMaterial({ map: wallT, roughness: .5, side: T.DoubleSide, envMapIntensity: .5 })); p.position.set(0, 15.6 - i * .28, -10.5 + i * 3.1); p.rotation.x = .1; }
  { const pod = join([box(1.15, .2, 1.15, '#4a2412', 0, .1, 0), box(1.15, .02, 1.15, '#7a1f1c', 0, .205, 0), rod([.5, .2, .52], [.5, 1.05, .52], .014, .014, '#b08d57'), rod([-.5, .2, .52], [-.5, 1.05, .52], .014, .014, '#b08d57'), rod([-.5, 1.05, .52], [.5, 1.05, .52], .016, .016, '#b08d57')]); const m = new T.Mesh(pod, M.prop); m.castShadow = m.receiveShadow = true; scene.add(m); }
  { // the audience, seen from behind
    const r = rand(9), g = join([ball(.1, '#6b4a38', 0, .72, 0, .9, 1.15, 1, 10), ball(.24, '#3d3438', 0, .36, 0, 1, 1, .55, 10)]), seats = join([box(.52, .72, .09, '#8a2420', 0, .3, .22), box(.52, .1, .5, '#8a2420', 0, .04, 0)]), n = 9 * 26, H = new T.InstancedMesh(g, M.prop, n), S = new T.InstancedMesh(seats, M.prop, n), m = new T.Matrix4(); let k = 0, s = 0;
    for (let row = 0; row < 9; row++) for (let i = 0; i < 26; i++) { const R = 24.4 + row * 1.02, a = (i - 12.5) * .024 + (row % 2) * .012, x = Math.sin(a) * R, z = Math.cos(a) * R - 18.9, y = -1.02 + row * .1; m.makeRotationY(a).setPosition(x, y, z); S.setMatrixAt(s++, m); if (r() > .1) { m.makeRotationY(a + (r() - .5) * .3).setPosition(x + (r() - .5) * .06, y + (r() - .5) * .07, z); H.setMatrixAt(k++, m); } }
    H.count = k; scene.add(H, S); }
  { const g = new T.PlaneGeometry(60, 40).rotateX(-Math.PI / 2); add(g, new T.MeshStandardMaterial({ color: '#160b07', roughness: .95 })).position.set(0, -1.05, 20); 
    const dots = new T.InstancedMesh(new T.SphereGeometry(.045, 6, 5), new T.MeshBasicMaterial({ color: new T.Color('#ffc27a').multiplyScalar(1.6), fog: false }), 90), m = new T.Matrix4(); for (let i = 0; i < 90; i++) { const row = i % 3, a = (Math.floor(i / 3) - 14.5) * .075; m.setPosition(Math.sin(a) * 25, 2.3 + row * 2.1, Math.cos(a) * 25 - 3); dots.setMatrixAt(i, m); } scene.add(dots);
    for (let row = 0; row < 3; row++) { const b = add(new T.CylinderGeometry(25.4, 25.4, .75, 60, 1, true, -1.15, 2.3), new T.MeshStandardMaterial({ color: '#4d2512', roughness: .8, side: T.DoubleSide, emissive: '#6e3114', emissiveIntensity: .75 })); b.position.set(0, 1.75 + row * 2.1, -3); } }

  // ---------- players ----------
  let group = null, players = [], sections = [], meshes = {}, tune = [], me = null, conductor = null, parts = [];
  const TMP = { a: V(0, 0, 0), b: V(0, 0, 0), c: V(0, 0, 0), d: V(0, 0, 0), e: V(0, 0, 0), q: new T.Quaternion(), m: new T.Matrix4(), m2: new T.Matrix4() }, UP = V(0, 1, 0), ONE = V(1, 1, 1);

  // Where each kind sits: [from, to] in degrees around the conductor, first row, and how close together.
  const SEATS = { vn1: [176, 130, 2.5], vn2: [127, 93, 2.7], viola: [90, 57, 2.7], cello: [53, 11, 2.5], bass: [64, 32, 6.75], bassWide: [51, 20, 6.75] };
  const rowsFor = big => ({ flute: [0, 6.75, -1], oboe: [0, 6.75, 1], clarinet: [1, 7.95, -1], bassoon: [1, 7.95, 1], horn: [2, 9.15, -1], trumpet: [2, 9.15, 1], trombone: [3, 10.5, 1], tuba: [3, 10.5, 2], timpani: [3, 10.5, 0], keys: big ? [0, 7.2, -8] : [-1, 5.2, 0], harp: [0, 7.2, -9], voice: [3, 11.6, 0] });

  function seat(band) {
    const list = [], winds = band.filter(p => !['violin', 'viola', 'cello', 'bass', 'keys'].includes(p.kind)).length, big = winds >= 6, firsts = band.filter(p => p.kind === 'violin'), seen = {};
    const need = { vn1: 0, vn2: 0, viola: 0, cello: 0, bass: 0 }, want = big ? { vn1: 10, vn2: 8, viola: 6, cello: 6, bass: 4 } : { vn1: 4, vn2: 4, viola: 4, cello: 3, bass: 1 }, strings = [];
    for (const p of band) {
      let key = p.kind; if (key === 'percussion') continue; if (key === 'violin') key = p === firsts[0] || /1|I\b|solo|princ/i.test(p.name) && !/2|II/.test(p.name) ? 'vn1' : 'vn2';
      if (key in need) { need[key]++; strings.push([key, p]); } else { seen[p.kind] = (seen[p.kind] || 0) + 1; list.push({ p, key }); }
    }
    const groups = {}; list.forEach(x => (groups[x.key] ??= []).push(x.p));
    const at = [], ROWS = rowsFor(big);
    for (const key of Object.keys(need)) {
      const ps = strings.filter(s => s[0] === key).map(s => s[1]); if (!ps.length) continue; const [a0, a1, r0] = SEATS[key === 'bass' && groups.oboe?.length > 3 ? 'bassWide' : key], total = Math.max(ps.length, want[key]), solo = key === 'bass';
      let left = solo ? total : Math.ceil(total / 2), r = r0, n = 0;
      while (left > 0) { const span = Math.abs(a1 - a0) * Math.PI / 180, room = Math.max(1, Math.floor(span * r / (solo ? .93 : key === 'cello' ? 1.62 : 1.35))), k = Math.min(room, left);
        for (let i = 0; i < k; i++) { const f = k === 1 ? .5 : (i + .5) / k, a = mix(a0, a1, key === 'vn1' ? 1 - f : f) * Math.PI / 180;
          for (const s of solo ? [0] : [1, -1]) { if (n >= total) break; at.push({ p: ps[Math.min(ps.length - 1, Math.floor(n * ps.length / total))], key, a: a + s * .37 / r, r: r + (s ? 0 : 0), desk: solo || s > 0 ? { a, r } : null, h: solo ? RISE[0][2] : 0 }); n++; } }
        left -= k; r += solo ? 1.2 : 1.32; }
    }
    for (const [k, ps] of Object.entries(groups)) {
      const [row, r, side] = ROWS[k], h = row < 0 ? 0 : RISE[row][2], gap = k === 'voice' ? .62 : k === 'timpani' ? 1.9 : 1.22, seats = k === 'voice' ? ps.flatMap(p => Array(/solo/i.test(p.name) ? 1 : Math.max(2, Math.round(24 / ps.length))).fill(p)) : ps, n = seats.length;
      seats.forEach((p, i) => { let off = side === 0 ? (i - (n - 1) / 2) * gap : side < -7 ? -Math.max(4.7, 1.6 + (groups.flute?.length || 0) * 1.22) - (side === -9 ? 0 : (groups.harp?.length || 1) * 1.4 + .3) - i * 1.4 : Math.sign(side) * (.66 + i * gap); if (k === 'trombone' || k === 'tuba') off += (groups.timpani ? 1.5 : 0) + (k === 'tuba' ? (groups.trombone?.length || 0) * gap : 0); at.push({ p, key: k, a: Math.PI / 2 - off / r, r: r + (k === 'voice' ? (i % 2) * .5 : 0), h: h + (k === 'voice' ? (i % 2) * .22 : 0), desk: k === 'voice' || k === 'keys' || k === 'timpani' ? null : { a: Math.PI / 2 - off / r, r, one: true } }); });
    }
    return at;
  }

  const stands = k => k === 'bass' || k === 'timpani' || k === 'voice';
  const instrumentOf = k => k === 'timpani' ? 'mallet' : k === 'keys' || k === 'harp' ? null : k;
  const matOf = k => ['violin', 'viola', 'cello', 'bass', 'bassoon'].includes(k) ? M.wood : ['flute', 'horn', 'trumpet', 'trombone', 'slide', 'tuba'].includes(k) ? M.metal : ['oboe', 'clarinet'].includes(k) ? M.reed : M.prop;

  function setBand(band, bars, leads, mine) {
    if (group) { scene.remove(group); group.traverse(o => o.isInstancedMesh && o.dispose()); }
    group = new T.Group(); scene.add(group); meshes = {}; players = []; parts = onTimeline(band, bars); tune = leads; const byOrder = new Map(parts.map(p => [p.order, p])), r = rand(4242), seats = seat(parts);
    const skins = ['#dba981', '#cd9668', '#e0b491', '#b0764a', '#7d4c2f', '#5b3721', '#c48a5f', '#d8a680'], hair = ['#1b1310', '#2b1c13', '#4a2f1c', '#6b4527', '#97703f', '#6f6f73', '#99968f', '#141214'];
    const person = (o) => ({ skin: skins[r() * skins.length | 0], hairC: hair[r() * hair.length | 0], hair: r() * 4 | 0, gown: r() > .52, late: (r() - .5) * .05, sway: r() * 6.28, amp: .8 + r() * .5, size: .96 + r() * .08, ready: 0, u: .3, tilt: 0, lift: 0, hot: 0, ...o });
    for (const s of seats) {
      const x = Math.cos(s.a) * s.r, z = -Math.sin(s.a) * s.r, y = s.h, face = Math.atan2(-x, -z), up = stands(s.p.kind), q = person({ part: s.p, kind: s.p.kind, key: s.key, pos: V(x, y, z), face, hip: up ? STAND : HIP, desk: s.desk && { ...s.desk, h: s.h } });
      if (q.gown && q.hair === 3) q.hair = 2; if (!q.gown && q.hair === 1) q.hair = 0;
      q.base = new T.Matrix4().compose(V(x, y + q.hip, z), new T.Quaternion().setFromAxisAngle(UP, face), ONE); players.push(q);
    }
    conductor = person({ kind: 'conductor', pos: V(0, .21, 0), face: Math.PI, hip: STAND, hair: 0, hairC: '#b9b6b0', gown: false, size: 1.02 }); conductor.base = new T.Matrix4().compose(V(0, .21 + STAND, 0), new T.Quaternion().setFromAxisAngle(UP, Math.PI), ONE); players.push(conductor);
    const mineP = byOrder.get(mine); me = players.find(p => p.part === mineP) || null;
    // One instanced mesh for each shape.
    const count = {}, slot = (p, name, n = 1) => { count[name] ??= 0; (p.at ??= {})[name] = count[name]; count[name] += n; };
    for (const p of players) { slot(p, p.gown ? 'gown' : 'torso'); slot(p, 'head'); slot(p, 'hair' + p.hair); slot(p, 'upper', 2); slot(p, 'fore', 2); slot(p, p.kind === 'cello' ? 'wide' : p.hip === STAND ? 'standing' : 'seated'); const i = instrumentOf(p.kind); if (p.kind === 'conductor') slot(p, 'baton'); else if (i) slot(p, i, i === 'mallet' ? 2 : 1); if (['violin', 'viola', 'cello', 'bass'].includes(p.kind)) slot(p, 'bow'); if (p.kind === 'trombone') slot(p, 'slide'); if (p.desk) slot(p, 'desk'); if (p.kind === 'timpani') slot(p, 'drum', 2); if (p.kind === 'keys') slot(p, 'keyboard'); if (p.kind === 'harp') slot(p, 'harpG'); }
    const geo = { torso, gown, head, hair0: hairs[0], hair1: hairs[1], hair2: hairs[2], hair3: hairs[3], upper, fore, seated, wide, standing, desk, bow, mallet, baton, drum, keyboard, harpG, ...G }, col = new T.Color();
    for (const [name, n] of Object.entries(count)) { const m = new T.InstancedMesh(geo[name], /^hair\d/.test(name) ? M.hair : name === 'head' || name === 'fore' ? M.skin : ['torso', 'gown', 'upper', 'seated', 'wide', 'standing'].includes(name) ? M.cloth : name === 'drum' ? M.metal.clone() : matOf(name), n); if (name === 'drum') { m.material.metalness = .35; m.material.roughness = .4; } m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; meshes[name] = m; group.add(m); }
    for (const p of players) {
      const c = col.set(p.skin); meshes.head.setColorAt(p.at.head, c); meshes.fore.setColorAt(p.at.fore, c); meshes.fore.setColorAt(p.at.fore + 1, c); meshes['hair' + p.hair].setColorAt(p.at['hair' + p.hair], col.set(p.hairC));
      if (POSE[p.kind]) { const v = .82 + (p.sway % 1) * .3; meshes[p.kind].setColorAt(p.at[p.kind], col.setRGB(v, v * (.92 + p.amp * .06), v * .94)); }
      const legsN = p.kind === 'cello' ? 'wide' : p.hip === STAND ? 'standing' : 'seated'; meshes[legsN].setMatrixAt(p.at[legsN], p.base);
      if (p.desk) { const { a, r: R, one, h } = p.desk, d = R - (p.kind === 'cello' ? 1.12 : p.kind === 'timpani' ? 1.45 : one ? .92 : .95), x = Math.cos(a) * d, z = -Math.sin(a) * d; TMP.m.compose(V(x, h, z), TMP.q.setFromAxisAngle(UP, Math.atan2(x, z)), V(one ? .8 : 1, p.hip === STAND ? 1.05 : one ? .74 : .92, 1)); meshes.desk.setMatrixAt(p.at.desk, TMP.m); }
      if (p.kind === 'timpani') [-.4, .4].forEach((x, i) => meshes.drum.setMatrixAt(p.at.drum + i, TMP.m.copy(p.base).multiply(TMP.m2.makeTranslation(x, -STAND, .62))));
      if (p.kind === 'keys') meshes.keyboard.setMatrixAt(p.at.keyboard, p.base); if (p.kind === 'harp') meshes.harpG.setMatrixAt(p.at.harpG, p.base);
    }
    // Sections, for lights and cameras.
    sections = []; const by = new Map(); for (const p of players) if (p.part) { const k = p.key; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
    for (const [key, ps] of by) { const c = V(0, 0, 0); ps.forEach(p => c.add(p.pos)); c.divideScalar(ps.length); sections.push({ key, ps, c, r: Math.hypot(c.x, c.z), a: Math.atan2(-c.z, c.x), spread: Math.max(...ps.map(p => p.pos.distanceTo(c)), .6) }); }
    shot = null; gl.shadowMap.needsUpdate = true;
  }

  // ---------- movement ----------
  const find = (list, q) => { let a = -1, b = list.length; while (b - a > 1) { const c = (a + b) >> 1; if (list[c].q <= q + 1e-6) a = c; else b = c; } return a; };
  const put = (name, i, m) => meshes[name].setMatrixAt(i, m);
  const aim = (from, dir, up, scale, out) => { const z = TMP.a.copy(dir).normalize(), x = TMP.b.crossVectors(up, z).normalize(), y = TMP.c.crossVectors(z, x); return out.makeBasis(x, y, z).scale(TMP.d.setScalar(scale)).setPosition(from); };
  // Two-bone arm: from shoulder S to hand H, elbow towards pole.
  const E1 = V(0, 0, 0), D1 = V(0, 0, 0), P1 = V(0, 0, 0), bone = new T.Matrix4(), qb = new T.Quaternion();
  function arm(p, body, side, S, H, pole) {
    D1.copy(H).sub(S); let d = D1.length(); const max = UPPER + FORE - .02; if (d > max) { D1.multiplyScalar(max / d); d = max; H.copy(S).add(D1); } D1.divideScalar(d || 1);
    const a = (d * d + UPPER * UPPER - FORE * FORE) / (2 * d), h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a)); P1.copy(pole).addScaledVector(D1, -pole.dot(D1)).normalize(); E1.copy(S).addScaledVector(D1, a).addScaledVector(P1, h);
    qb.setFromUnitVectors(UP, D1.copy(E1).sub(S).normalize()); put('upper', p.at.upper + side, bone.compose(S, qb, ONE).premultiply(body));
    qb.setFromUnitVectors(UP, D1.copy(H).sub(E1).normalize()); put('fore', p.at.fore + side, bone.compose(E1, qb, ONE).premultiply(body));
  }
  const SL = V(.182, .418, 0), SR = V(-.182, .418, 0), sl = V(0, 0, 0), sr = V(0, 0, 0), hl = V(0, 0, 0), hr = V(0, 0, 0), o = V(0, 0, 0), dir = V(0, 0, 0), nor = V(0, 0, 0), b1 = V(0, 0, 0), body = new T.Matrix4(), inst = new T.Matrix4(), eu = new T.Euler(), qq = new T.Quaternion();
  const L3 = (out, a, b, f) => out.set(mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f));
  // Poses: [resting, playing]. o: where the instrument starts, d: its long axis, n: its face, l: left hand along the axis.
  const POSE = {
    violin: { o: [[.12, .06, .22], [.07, .505, .085]], d: [[.03, .95, .3], [.6, .0, .8]], n: [[-.35, -.25, .9], [-.3, .95, .05]], k: 1, bowAt: .185, l: .47, rest: [-.17, .1, .33], bd: [.12, .75, .65] },
    viola: { o: [[.12, .04, .22], [.075, .5, .085]], d: [[.03, .95, .3], [.62, -.02, .78]], n: [[-.35, -.25, .9], [-.28, .95, .05]], k: 1.13, bowAt: .21, l: .53, rest: [-.17, .1, .33], bd: [.12, .75, .65] },
    cello: { o: [[.01, -.2, .47], [.0, -.2, .45]], d: [[.17, .93, -.34], [.17, .92, -.36]], n: [[-.05, .35, .93], [-.08, .36, .92]], k: 2.05, bowAt: .4, l: .98, rest: [-.27, .12, .33], bd: [.25, -.5, .83] },
    bass: { o: [[.12, -.8, .45], [.1, -.8, .42]], d: [[.1, .98, -.14], [.08, .98, -.18]], n: [[-.25, .14, .95], [-.3, .18, .93]], k: 3.05, bowAt: .82, l: 1.42, rest: [-.27, -.1, .25], bd: [.1, -.85, .5] },
  };
  const WIND = {
    flute: { o: [[.06, .47, .3], [.085, .655, .115]], d: [[-.12, -.93, .3], [-.985, -.15, .06]], n: [[0, .3, 1], [.05, .3, 1]], l: .2, r: .48 },
    oboe: { o: [[.03, .56, .33], [0, .625, .118]], d: [[-.03, -.97, .12], [0, -.76, .65]], n: [[0, .1, 1], [0, .65, .76]], l: .2, r: .36 },
    clarinet: { o: [[.03, .58, .34], [0, .625, .118]], d: [[-.03, -.97, .1], [0, -.83, .56]], n: [[0, .1, 1], [0, .56, .83]], l: .22, r: .39 },
    bassoon: { o: [[-.3, -.26, .24], [-.27, -.1, .2]], d: [[.34, .93, .1], [.34, .93, .05]], n: [[-.3, 0, 1], [-.3, .1, .95]], l: .78, r: .46 },
    horn: { o: [[-.02, .2, .33], [-.01, .4, .265]], d: [[.35, .1, .9], [.32, .06, .94]], n: [[0, 1, -.1], [.05, 1, 0]] },
    trumpet: { o: [[.0, .2, .3], [0, .628, .118]], d: [[.05, .95, .25], [0, -.1, 1]], n: [[-.2, 0, -1], [0, 1, .1]], l: .17, r: .19 },
    trombone: { o: [[.05, .3, .25], [-.045, .63, .12]], d: [[.1, -.35, .9], [0, -.12, 1]], n: [[0, 1, .3], [0, 1, .1]] },
    tuba: { o: [[.0, .28, .3], [0, .34, .29]], d: [[0, .1, 1], [0, .05, 1]], n: [[0, 1, 0], [0, 1, 0]] },
    voice: { o: [[0, .02, .24], [0, .28, .36]], d: [[0, .15, 1], [0, .65, -.76]], n: [[0, 1, 0], [0, .76, .65]] },
  };
  const down = V(0, -1, 0), outR = V(-.75, -.6, .05), outL = V(.45, -.85, .1), celloL = V(.9, -.1, .25);

  function pose(p, q, spq, clock, dt, playing, heat) {
    const P = p.part, notes = P.notes, i = find(notes, q - p.late / spq), n = notes[i], next = notes[i + 1], on = playing && n && q < n.q + n.d, wait = next ? (next.q - q) * spq : 99, since = n ? (q - n.q - n.d) * spq : 99;
    const want = on || wait < 1.7 || (since < 2.2 && wait < 5) ? 1 : 0; p.ready += clamp(want - p.ready, -dt * .75, dt * 1.15); const f = ease(p.ready), breath = Math.exp(-((wait - .42) ** 2) / .03) * (1 - (on ? .8 : 0));
    p.hot += ((on ? 1 : 0) - p.hot) * Math.min(1, dt * 4);
    const beat = clock * 1.05 / spq, amp = p.amp * p.hot * (.45 + heat * .8), swayS = Math.sin(beat * 1.57 + p.sway * .25) * .05 * amp, swayF = .05 * f + Math.sin(beat * .79 + p.sway * .5) * .035 * amp - breath * .035, yaw = Math.sin(clock * .31 + p.sway) * .05;
    body.copy(p.base).multiply(TMP.m.compose(o.set(0, 0, 0), qq.setFromEuler(eu.set(swayF + (p.kind === 'bass' ? .16 : 0), yaw, swayS)), ONE));
    sl.copy(SL); sr.copy(SR); sl.y += breath * .02; sr.y += breath * .02; let nod = .1, turn = 0, roll = 0;
    const pitch = n ? clamp((n.pitch - P.low) / Math.max(5, P.high - P.low)) : .4;
    if (POSE[p.kind]) {
      const K = POSE[p.kind]; L3(o, K.o[0], K.o[1], f); L3(dir, K.d[0], K.d[1], f).normalize(); L3(nor, K.n[0], K.n[1], f); nor.addScaledVector(dir, -nor.dot(dir)).normalize();
      put(p.kind, p.at[p.kind], aim(o, dir, nor, K.k, inst).premultiply(body));
      const small = p.kind === 'violin' || p.kind === 'viola', reach = K.l - pitch * (small ? .1 : p.kind === 'cello' ? .3 : .34) * f, shake = on && !n.short && !n.trem ? Math.sin(clock * 36 + p.sway) * .004 : 0;
      hl.copy(o).addScaledVector(dir, (small ? reach : reach) + shake).addScaledVector(nor, small ? -.012 : .05);
      // the bow: u is how far along it the string is
      const si = find(P.strokes, q - p.late / spq), s = P.strokes[si], pz = n?.pizz && (on || wait < 4); let u = p.u;
      if (s && on) { const len = clamp(.12 + (s.end - s.q) * spq * .42, .12, .62), g = clamp((q - s.q) / Math.max(.05, s.end - s.q)), e = s.note.short ? 1 - (1 - g) ** 3 : g; u = .36 - s.dir * len / 2 + s.dir * len * e; if (s.note.trem) u = .55 + Math.sin(clock * 62 + p.sway) * .05; }
      p.u += (u - p.u) * Math.min(1, dt * 26); p.tilt += ((pitch - .5) - p.tilt) * Math.min(1, dt * 9);
      const off = on || pz ? 0 : clamp(since * .9, 0, 1) * (wait < .35 ? wait / .35 : 1); p.lift += (off * .055 - p.lift) * Math.min(1, dt * 12);
      b1.crossVectors(nor, dir); if (!small) b1.negate(); b1.normalize().addScaledVector(nor, (small ? .34 : -.24) * p.tilt * f).normalize(); // across the strings, frog to tip
      const bx = TMP.e.copy(o).addScaledVector(dir, K.bowAt * (small ? 1 : 1)).addScaledVector(nor, (small ? .045 : p.kind === 'cello' ? .095 : .14) + p.lift);
      hr.copy(bx).addScaledVector(b1, -(.05 + p.u * .66)); 
      if (pz) { const pl = clamp(1 - (q - n.q) * spq * 5); hr.copy(o).addScaledVector(dir, K.bowAt * 1.5).addScaledVector(nor, .07 + pl * .05).addScaledVector(b1, -.03); }
      D1.set(...K.rest); hr.lerpVectors(D1, hr, f); arm(p, body, 1, sr, hr, outR);
      D1.set(...K.bd).normalize(); if (pz) P1.set(.3, .5, .8).normalize(); else P1.copy(b1); dir.lerpVectors(D1, P1, f).normalize(); aim(hr, dir, Math.abs(dir.dot(nor)) > .95 ? UP : nor, 1, inst); put('bow', p.at.bow, inst.premultiply(body));
      arm(p, body, 0, sl, hl, small ? down : celloL); if (small) { turn = .34 * f; roll = .16 * f; nod = .1 + .08 * f; } else { nod = .16; turn = -.08; }
    } else if (WIND[p.kind]) {
      const K = WIND[p.kind]; L3(o, K.o[0], K.o[1], f); L3(dir, K.d[0], K.d[1], f).normalize(); L3(nor, K.n[0], K.n[1], f); nor.addScaledVector(dir, -nor.dot(dir)).normalize();
      if (on && p.kind !== 'tuba') { const w = Math.sin(beat * .9 + p.sway) * .02 * amp; dir.x += w; dir.normalize(); }
      aim(o, dir, nor, 1, inst); put(p.kind, p.at[p.kind], inst.premultiply(body)); const tap = on ? Math.sin((q - n.q) * 9 + n.pitch) * .004 : 0;
      if (p.kind === 'horn') { hl.set(.06, .04, .05).applyMatrix4(aim(o, dir, nor, 1, inst)); hr.set(-.21, -.16, -.02).applyMatrix4(inst); }
      else if (p.kind === 'trombone') { const ex = on ? .06 + (1 - pitch) * .3 : .05; p.ex = (p.ex ?? .05) + (ex - (p.ex ?? .05)) * Math.min(1, dt * 14); aim(o, dir, nor, 1, inst); hl.set(.05, -.05, .03).applyMatrix4(inst); hr.set(.045, -.045, .06 + p.ex).applyMatrix4(inst); put('slide', p.at.slide, inst.multiply(TMP.m2.makeTranslation(0, 0, .02 + p.ex)).premultiply(body)); }
      else if (p.kind === 'tuba') { aim(o, dir, nor, 1, inst); hl.set(.15, .02, 0).applyMatrix4(inst); hr.set(-.05, 0, .08).applyMatrix4(inst); }
      else if (p.kind === 'voice') { aim(o, dir, nor, 1, inst); hl.set(.14, -.06, 0).applyMatrix4(inst); hr.set(-.14, -.06, 0).applyMatrix4(inst); }
      else { hl.copy(o).addScaledVector(dir, K.l + tap).addScaledVector(nor, .012); hr.copy(o).addScaledVector(dir, K.r - tap).addScaledVector(nor, .012); if (p.kind === 'trumpet') { hl.x += .02; hr.x -= .025; hr.y += .02; } }
      arm(p, body, 1, sr, hr, outR); arm(p, body, 0, sl, hl, outL); nod = p.kind === 'voice' ? .02 : mix(.12, .03, f);
    } else if (p.kind === 'timpani') {
      [0, 1].forEach(h => { const s = h ? -1 : 1; let y = .1, x = .4 * s; const strike = n && (i % 2 === h || n.trem), next2 = next && (i + 1) % 2 === h; if (on && n.trem) y = .02 + Math.abs(Math.sin(clock * 34 + h * 1.57)) * .06; else { if (strike) y = mix(0, .16, 1 - Math.exp(-(q - n.q) * spq * 9)); if (next2 || (next?.trem)) y = wait < .3 ? .02 + .26 * Math.sin(clamp(wait / .3) * 1.57) : y; } y = mix(-.06, y, f); if (n && playing) x = mix(x, (n.pitch > (P.low + P.high) / 2 ? -.4 : .4) + s * .07, .75 * f);
        hl.set(x * .8, .02 + y, .33); arm(p, body, h, h ? sr : sl, hl, h ? outR : outL); dir.set(x - hl.x, -.12 - y * .95 + .0, .3); aim(hl, dir, UP, 1, inst); put('mallet', p.at.mallet + h, inst.premultiply(body)); }); nod = .2;
    } else { // keyboard and harp
      const w = on ? Math.sin(q * 6.28) * .03 : 0, hp = p.kind === 'harp'; hl.set(hp ? .16 : .16 + pitch * .1, hp ? .5 + w : .3 + w, hp ? .5 : .36); hr.set(hp ? -.06 : -.16 + pitch * .2, hp ? .45 - w : .3 - w, hp ? .5 : .36); arm(p, body, 0, sl, hl, outL); arm(p, body, 1, sr, hr, outR);
    }
    dress(p, nod + (on ? Math.sin(beat * 3.14 + p.sway) * .02 * p.amp : 0), turn, roll);
  }
  function dress(p, nod, turn, roll) {
    put(p.gown ? 'gown' : 'torso', p.at[p.gown ? 'gown' : 'torso'], body);
    inst.compose(o.set(0, .69, .01), qq.setFromEuler(eu.set(nod, turn, roll, 'YXZ')), ONE).premultiply(body); if (p === me && view === 'seat') inst.scale(TMP.d.setScalar(.001)); put('head', p.at.head, inst); put('hair' + p.hair, p.at['hair' + p.hair], inst); if (p === me) eye.copy(inst);
  }
  const eye = new T.Matrix4(), BEATS = { 1: [[0, -.16, .4]], 2: [[.02, -.18, .42], [-.14, -.1, .36]], 3: [[.02, -.18, .42], [-.24, -.13, .34], [-.12, -.08, .36]], 4: [[.02, -.18, .42], [.13, -.14, .4], [-.27, -.13, .32], [-.12, -.07, .36]] };
  function conduct(p, s, clock, dt) {
    const B = BEATS[s.beats] || BEATS[s.beats > 4 ? 2 : 1], nB = B.length, x = s.playing ? s.bar * nB : 0, k = Math.floor(x) % nB, f = x - Math.floor(x), a = B[k], b = B[(k + 1) % nB], g = f ** 1.7, up = Math.sin(Math.PI * Math.min(1, f * 1.08)) * (.17 + s.heat * .15), want = s.playing ? 1 : 0; p.ready += clamp(want - p.ready, -dt, dt * 1.4); const r = ease(p.ready);
    p.turn = (p.turn ?? 0) + ((s.lead ? clamp(Math.PI / 2 - s.lead.a, -.75, .75) : 0) - (p.turn ?? 0)) * Math.min(1, dt * 1.6);
    body.copy(p.base).multiply(TMP.m.compose(o.set(0, 0, 0), qq.setFromEuler(eu.set(.06 * r + Math.sin(x * Math.PI) * .012, p.turn * .8, Math.sin(clock * .7) * .02)), ONE)); sl.copy(SL); sr.copy(SR);
    hr.set(mix(-.24, mix(a[0], b[0], g) - .16, r), mix(-.1, mix(a[1], b[1], g) + .46 + up, r), mix(.1, mix(a[2], b[2], g), r)); arm(p, body, 1, sr, hr, outR); dir.set(.25 * r, mix(-.9, .25 - up * .8, r), mix(.3, 1, r)); put('baton', p.at.baton, aim(hr, dir, UP, 1, inst).premultiply(body));
    const cue = clamp(Math.sin(clock * .43) * 1.4 - .3); hl.set(mix(.24, mix(.26, -(mix(a[0], b[0], g) - .2), .5), r), mix(-.1, .34 + cue * .16 + up * .45, r), mix(.1, .34 + cue * .1, r)); arm(p, body, 0, sl, hl, outL); dress(p, .06, p.turn * .35, 0);
  }

  // ---------- cameras ----------
  let view = 'auto', shot = null, aspect = 2, cuts = 0; const camP = V(0, 3, 9), camL = V(0, 1, -4);
  const label = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.font = '600 58px -apple-system,"Segoe UI",Roboto,sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.roundRect(48, 12, 160, 78, 39); x.fill(); x.beginPath(); x.moveTo(112, 88); x.lineTo(144, 88); x.lineTo(128, 112); x.fill(); x.fillStyle = '#1c5fd4'; x.fillText('You', 128, 71); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false })); s.center.set(.5, 0); scene.add(s); return s; })();
  const polar = (a, r, h) => V(Math.cos(a) * r, h, -Math.sin(a) * r);
  function pick(s, clock) {
    const L = s.lead && sections.find(x => x === s.lead), list = []; cuts++;
    const hall = [{ p: [V(-3.4, 3.5, 8.2), V(-1.4, 3.1, 7.4)], l: V(0, .9, -4.6), f: 34 }, { p: [V(4.4, 4.6, 7.2), V(3.2, 4.2, 6.6)], l: V(-.3, .7, -4.8), f: 36 }, { p: [V(0, 5.9, 5.4), V(0, 5.2, 4.8)], l: V(0, .3, -5.2), f: 44 }][cuts % 3];
    if (!L || cuts % 3 === 1) return { ...hall, until: clock + 13, wide: true };
    if (cuts % 7 === 3) return { p: [V(-1.5, 1.95, -3.3), V(-1.1, 1.85, -2.9)], l: V(0, 1.5, 0), f: 34, until: clock + 7 };
    const w = cuts % 2 ? .34 : -.34, far = L.r > 6, d = far ? 3.5 + L.spread * .5 : clamp(1.7 + L.spread * .95, 2, 3.6), h = L.c.y + (far ? 1.95 : 1.62), a = L.a + w / Math.max(1, L.r - d) * (far ? 1 : 1.4);
    return { p: [polar(a, Math.max(.95, L.r - d), h + .15), polar(L.a + w * .3, Math.max(.95, L.r - d + .35), h)], l: V(L.c.x, L.c.y + .98, L.c.z), f: far ? 26 : 38, until: clock + 10, key: L.key };
  }
  function camera(s, clock, dt) {
    if (view === 'seat' && me) {
      const e = V(0, .075, .035).applyMatrix4(eye), to = V(.75, -.62, 1.5).applyMatrix4(TMP.m.copy(me.base).multiply(TMP.m2.makeTranslation(0, .69, 0))), look = V(0, 1.45, 0).lerp(to, .3); if (shot !== 'seat') { camP.copy(e); camL.copy(look); shot = 'seat'; }
      camP.lerp(e, Math.min(1, dt * 7)); camL.lerp(look, Math.min(1, dt * 2)); cam.position.copy(camP); cam.lookAt(camL); lens(66, .3); return;
    }
    if (view === 'debug') { lens(shot?.f ?? 40); return; }
    if (view === 'hall') { const a = Math.sin(clock * .045) * .28; cam.position.set(Math.sin(a) * 9, 3.7, Math.cos(a) * 11 - 2.8); cam.lookAt(-.15, .62, -4.6); lens(37); shot = null; return; }
    if (!shot || !shot.p || clock > shot.until || (s.playing && s.lead && shot.key && shot.key !== s.lead.key && clock > shot.from + 4) || (s.playing && s.lead && shot.wide && clock > shot.from + 8)) { shot = pick(s, clock); shot.from = clock; }
    const f = clamp((clock - shot.from) / (shot.until - shot.from)); cam.position.lerpVectors(shot.p[0], shot.p[1], ease(f)); cam.lookAt(shot.l); lens(shot.f);
  }
  const lens = (f, w = .55) => { const v = f * (aspect > 1.78 ? (1.78 / aspect) ** w : (1.78 / aspect) ** .7); if (Math.abs(cam.fov - v) > .01 || cam.aspect !== aspect || cam.inset !== inset) { cam.fov = v; cam.aspect = aspect; cam.inset = inset; if (inset) cam.setViewOffset(W, Hh, inset / 2, 0, W, Hh); else cam.clearViewOffset(); cam.updateProjectionMatrix(); } };

  // ---------- drawing ----------
  let inset = 0, odd = false, last = 0, slow = 0, dpr = Math.min(devicePixelRatio || 1, 2), W = 0, Hh = 0, time = 0;
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; if (w !== W || h !== Hh || gl.getPixelRatio() !== dpr) { W = w; Hh = h; aspect = w / h; gl.setPixelRatio(dpr); gl.setSize(w, h, false); } }
  // s: q (score quarters), bar (0..1 through the bar), beats, spq (seconds a quarter), playing
  function frame(s, now, forced) {
    if (!group) return; const dt = forced ?? Math.min(.05, (now - last) / 1000 || .016); last = now; time += dt; resize(); if (!W) return;
    const k = find(tune, s.q), t = tune[k], lp = t && players.find(p => p.part?.order === t.part); let on = 0; for (const p of parts) { const i = find(p.notes, s.q), n = p.notes[i]; if (n && s.q < n.q + n.d) on++; }
    const heat = s.playing ? on / parts.length : 0, lead = lp ? sections.find(x => x.ps.includes(lp)) : null, st = { ...s, heat, lead };
    for (const p of players) p === conductor ? conduct(p, st, time, dt) : pose(p, s.q, s.spq, time, dt, s.playing, heat);
    for (const m of Object.values(meshes)) m.instanceMatrix.needsUpdate = true;
    if (lead) { follow.target.position.lerp(TMP.e.set(lead.c.x, lead.c.y + .7, lead.c.z), Math.min(1, dt * 2.5)); follow.angle = mix(follow.angle, clamp(Math.atan((lead.spread + .5) / 11.5), .07, .3), Math.min(1, dt * 2)); } follow.intensity += ((s.playing && lead ? 420 : 0) - follow.intensity) * Math.min(1, dt * 2);
    camera(st, time, dt); label.visible = !!me && view !== 'seat' && (view === 'hall' || !!shot?.wide || shot?.key === me.key); if (label.visible) { label.position.set(me.pos.x, me.pos.y + HIP + .9, me.pos.z); const d = cam.position.distanceTo(label.position) * Math.tan(cam.fov * Math.PI / 360) * .16; label.scale.set(d * 2, d, 1); }
    odd = !odd; gl.shadowMap.needsUpdate = odd || forced != null; gl.render(scene, cam);
    if (forced == null) { slow = mix(slow, Math.min(80, now - (frame.prev ?? now)), .05); frame.prev = now; if (slow > 26 && dpr > .75 && time > 3) { dpr = Math.max(.75, dpr * .8); slow = 16; } }
  }
  return { setBand, frame, setInset: px => { inset = px; }, // width taken by the video on the right, so the picture centres in what is left
    setView: v => { view = v; shot = null; }, get info() { return { players: players.length, calls: gl.info.render.calls, triangles: gl.info.render.triangles, dpr }; }, _debug: { cam, scene, gl, set: (p, l, f = 40) => { view = 'debug'; shot = { f }; cam.position.set(...p); cam.lookAt(...l); }, players: () => players, sections: () => sections } };
}
