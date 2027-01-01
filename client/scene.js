// Bombo 3D, bolas con física propia y la bola que sale, crece y vuela a su casilla.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { T, COLORS, colorOf, ambiguous } from '../public/timing.js';

const FOV = 28, CAM_Z = 20;
const HALF_TAN = Math.tan((FOV / 2) * Math.PI / 180);
const HERO_Z = 8;
const CREAM = '#fff3da', INK = '#1b1410';
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const outBack = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const mix = (a, b, t) => a + (b - a) * t;

// Pinta la textura de una bola (número arriba y abajo) dentro del rectángulo indicado.
function paintBall(g, x0, y0, w, n, color) {
  const h = w / 2;
  g.fillStyle = color; g.fillRect(x0, y0, w, h);
  for (const cx of [x0 + w * 0.25, x0 + w * 0.75]) {
    const cy = y0 + h / 2;
    g.fillStyle = CREAM; g.beginPath(); g.arc(cx, cy, h * 0.275, 0, 7); g.fill();
    g.strokeStyle = INK; g.lineWidth = h * 0.012; g.beginPath(); g.arc(cx, cy, h * 0.25, 0, 7); g.stroke();
    const s = String(n), size = h * (s.length > 2 ? 0.2 : s.length > 1 ? 0.27 : 0.33);
    g.fillStyle = INK; g.font = `400 ${size}px "Bowlby One", "Arial Black", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const m = g.measureText(s), up = m.actualBoundingBoxAscent, y = cy + up / 2;
    g.fillText(s, cx, y);
    if (ambiguous(n)) g.fillRect(cx - m.width * 0.36, y + h * 0.022, m.width * 0.72, h * 0.018);
  }
}
function ballCanvas(n, color, w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = w / 2;
  paintBall(c.getContext('2d'), 0, 0, w, n, color);
  return c;
}
function ballTexture(n, color, w, aniso) {
  const t = new THREE.CanvasTexture(ballCanvas(n, color, w));
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

export function createScene(canvas, stage) {
  const tele = Boolean(window.bingoTele); // las teles tienen una gráfica modesta: sin reflejos ni sombras y a 720 líneas
  const small = tele || matchMedia('(pointer: coarse)').matches;
  const shiny = ({ metalness = 0, roughness = 1, clearcoat, clearcoatRoughness, ...o }) => new THREE.MeshPhongMaterial({ ...o, shininess: 90 * (1 - roughness), specular: metalness > 0.5 ? '#c79a4a' : '#5a5a5a' });
  const Standard = tele ? shiny : (o) => new THREE.MeshStandardMaterial(o);
  const Physical = tele ? shiny : (o) => new THREE.MeshPhysicalMaterial(o);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(tele ? 1280 / innerWidth : Math.min(devicePixelRatio || 1, small ? 1.75 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = !small;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 60);
  camera.position.z = CAM_Z;
  if (tele) scene.add(new THREE.HemisphereLight('#fff6e4', '#3a5a58', 1.5));
  else {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environmentIntensity = 0.55;
  }
  const key = new THREE.DirectionalLight('#ffe2b0', 2.6);
  const rim = new THREE.DirectionalLight('#ffd2b8', 0.9);
  scene.add(key, key.target, rim, rim.target);
  if (!small) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  }

  /* ---------- píxeles <-> mundo ---------- */
  let W = 1, H = 1, active = true;
  const pxAt = (z) => (2 * (CAM_Z - z) * HALF_TAN) / H; // unidades de mundo por píxel
  const place = (v, x, y, z) => v.set((x - W / 2) * pxAt(z), (H / 2 - y) * pxAt(z), z);
  const project = (v) => { const p = v.clone().project(camera); return { x: (p.x + 1) * W / 2, y: (1 - p.y) * H / 2 }; };

  /* ---------- bombo ---------- */
  const rig = new THREE.Group(); scene.add(rig);
  const gold = Standard({ color: '#e9b44c', metalness: 1, roughness: 0.22 });
  const lacquer = Standard({ color: '#b3261a', roughness: 0.28, metalness: 0.05 });
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = !small; parent.add(m); return m;
  };
  const cage = new THREE.Group(); rig.add(cage);
  const ringCut = tele ? [5, 56] : [8, 96];
  for (let i = 0; i < 9; i++) { // meridianos: pasan por el eje horizontal
    const m = add(cage, new THREE.TorusGeometry(1.015, 0.0095, ...ringCut), gold);
    m.rotation.x = (i / 9) * Math.PI;
  }
  for (const x of [-0.82, -0.45, 0, 0.45, 0.82]) {
    const m = add(cage, new THREE.TorusGeometry(Math.sqrt(1.03 - x * x), x ? 0.0095 : 0.017, ...ringCut), gold, x);
    m.rotation.y = Math.PI / 2;
  }
  for (const s of [-1, 1]) {
    const hub = add(cage, new THREE.CylinderGeometry(0.13, 0.17, 0.07, 32), lacquer, s * 1.02); hub.rotation.z = Math.PI / 2;
    const axle = add(cage, new THREE.CylinderGeometry(0.035, 0.035, 0.36, 20), gold, s * 1.17); axle.rotation.z = Math.PI / 2;
    const post = add(rig, new THREE.CylinderGeometry(0.045, 0.07, 1.55, 24), gold, s * 1.22, -0.77);
    post.rotation.z = s * 0.05;
    add(rig, new THREE.SphereGeometry(0.095, 24, 16), lacquer, s * 1.19, 0);
  }
  const arm = add(cage, new THREE.CylinderGeometry(0.028, 0.028, 0.5, 16), gold, 1.36, 0.23);
  arm.castShadow = false;
  const grip = add(cage, new THREE.CapsuleGeometry(0.06, 0.16, 8, 20), lacquer, 1.47, 0.46); grip.rotation.z = Math.PI / 2;
  const glass = add(rig, new THREE.SphereGeometry(1.0, 48, 32), Physical({
    color: '#dff5ef', transparent: true, opacity: 0.09, roughness: 0.03, clearcoat: 1, depthWrite: false,
  }));
  glass.castShadow = glass.receiveShadow = false; glass.renderOrder = 3;
  const base = add(rig, new THREE.CylinderGeometry(1.36, 1.46, 0.2, 72), lacquer, 0, -1.62); base.scale.z = 0.62;
  const trim = add(rig, new THREE.TorusGeometry(1.37, 0.025, 12, 96), gold, 0, -1.52); trim.rotation.x = Math.PI / 2; trim.scale.y = 0.62;
  const exitPath = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -1.0, 0.12), new THREE.Vector3(0, -1.36, 0.2), new THREE.Vector3(0, -1.4, 0.72));
  let chute = null;
  // En la tele cada pieza suelta cuesta: las del mismo material se funden en una
  if (tele) for (const group of [cage, rig]) {
    for (const mat of [gold, lacquer]) {
      const parts = group.children.filter((m) => m.material === mat);
      if (parts.length < 2) continue;
      const one = new THREE.Mesh(mergeGeometries(parts.map((m) => { m.updateMatrix(); return m.geometry.applyMatrix4(m.matrix); })), mat);
      parts.forEach((m) => { group.remove(m); m.geometry.dispose(); });
      group.add(one);
    }
  }
  // Y todas las bolas se dibujan de una vez, con sus números en una sola lámina
  let pack = null;
  function packBalls(total) {
    if (pack) { rig.remove(pack); pack.geometry.dispose(); pack.material.map.dispose(); pack.material.dispose(); pack.dispose(); }
    const rows = Math.ceil(total / 10), c = document.createElement('canvas'); c.width = 2560; c.height = rows * 128;
    const g = c.getContext('2d'), at = new Float32Array(total * 2);
    for (let i = 0; i < total; i++) {
      const x = i % 10, y = Math.floor(i / 10);
      paintBall(g, x * 256, y * 128, 256, lo + i, colorOf(lo + i, lo));
      at[i * 2] = x; at[i * 2 + 1] = rows - 1 - y;
    }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 2;
    const mat = Standard({ map, roughness: 0.24 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.filas = { value: rows };
      sh.vertexShader = `attribute vec2 spot; uniform float filas;\n${sh.vertexShader}`.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (uv + spot) / vec2(10.0, filas);');
    };
    mat.customProgramCacheKey = () => 'bolas'; // el mismo programa para 30 o 200 bolas: cambiar de rango no recompila
    const ball = new THREE.SphereGeometry(r, 18, 12); ball.setAttribute('spot', new THREE.InstancedBufferAttribute(at, 2));
    pack = new THREE.InstancedMesh(ball, mat, total); pack.frustumCulled = false; rig.add(pack);
  }
  const NONE = new THREE.Matrix4().makeScale(0, 0, 0), POSE = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  function drawPack() {
    for (let i = 0; i < pack.count; i++) pack.setMatrixAt(i, NONE);
    for (const b of balls) if (b.wait <= 0) pack.setMatrixAt(b.n - lo, POSE.compose(b.p, b.mesh.quaternion, ONE));
    pack.instanceMatrix.needsUpdate = true;
  }

  /* ---------- bolas ---------- */
  let balls = [], r = 0.13, geo = null, lo = 0;
  function dispose(b) { if (tele) return; rig.remove(b.mesh); b.mesh.material.map.dispose(); b.mesh.material.dispose(); }
  function makeBall(n) {
    const mesh = tele ? new THREE.Object3D() : new THREE.Mesh(geo, Standard({ map: ballTexture(n, colorOf(n, lo), 256, aniso), roughness: 0.24 }));
    mesh.castShadow = mesh.receiveShadow = !small;
    mesh.quaternion.random();
    if (!tele) rig.add(mesh);
    const p = new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * 0.75);
    return { n, mesh, p, v: new THREE.Vector3(), w: new THREE.Vector3(), wait: 0 };
  }
  // En la tele los shaders se compilan de forma asíncrona; hay que esperarlos antes de jugar,
  // porque si no la primera bola (y el contador) se quedan colgados varios segundos al dibujarlos.
  let warm = null;
  function startWarm() {
    if (!tele || warm) return;
    warm = renderer.compileAsync(scene, camera).catch(() => {});
  }
  function setBalls(numbers, total, min) {
    const nr = Math.min(0.17, Math.cbrt(0.21 / total));
    if (nr !== r || (tele && pack?.count !== total) || min !== lo || !geo) {
      balls.forEach(dispose); balls = [];
      r = nr; lo = min; painted = null; geo?.dispose();
      geo = new THREE.SphereGeometry(r, 28, 18);
      if (tele) packBalls(total);
      if (chute) { rig.remove(chute); chute.geometry.dispose(); }
      chute = add(rig, new THREE.TubeGeometry(exitPath, 24, r * 1.18, 24), Standard({ color: '#e9b44c', metalness: 1, roughness: 0.25 }));
      warm = null; startWarm(); // el bombo nuevo trae su propio programa de shader
    }
    const want = new Set(numbers);
    balls = balls.filter((b) => want.has(b.n) || (dispose(b), false));
    const have = new Set(balls.map((b) => b.n));
    for (const n of numbers) if (!have.has(n)) balls.push(makeBall(n));
    canvas.dataset.balls = balls.length;
    startWarm();
  }

  // Vacía el bombo y deja caer las bolas en cascada.
  function pour(ms = 1800) {
    balls.forEach((b, i) => {
      b.wait = 0.15 + (i / balls.length) * (ms / 1000);
      b.p.set((Math.random() - 0.5) * 0.5, 0.72 + Math.random() * 0.1, (Math.random() - 0.5) * 0.4);
      b.v.set((Math.random() - 0.5) * 1.6, -1.5, (Math.random() - 0.5) * 1.6);
      b.mesh.visible = false;
    });
    active = true;
  }

  /* ---------- física ---------- */
  let spin = 0, spinTo = 0.2, angle = 0, shuffleEnd = 0, whirlEnd = 0;
  const N = new THREE.Vector3(), rel = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion();
  let live = balls, flat = new Float64Array(0);
  function step(dt, wild) {
    const balls = live;
    const wallW = -Math.min(spin, 2.4), lim = 1 - r, g = wild ? 7.5 : 6;
    for (const b of balls) {
      b.v.y -= g * dt;
      if (wild && b.p.y < -0.25 && Math.random() < dt * 5.5) {
        b.v.y += 2.2 + Math.random() * 2.4; b.v.x += (Math.random() - 0.5) * 3; b.v.z += (Math.random() - 0.5) * 3;
      }
      b.p.addScaledVector(b.v, dt);
      const d = b.p.length();
      if (d > lim) {
        N.copy(b.p).divideScalar(d);
        b.p.copy(N).multiplyScalar(lim);
        const vn = b.v.dot(N);
        if (vn > 0) b.v.addScaledVector(N, -vn * (vn > 0.4 ? 1.45 : 1));
        // La pared gira con el bombo y arrastra las bolas (velocidad = ω × p, eje horizontal).
        tmp.set(0, -wallW * b.p.z, wallW * b.p.y);
        rel.copy(b.v).sub(tmp); rel.addScaledVector(N, -rel.dot(N));
        b.v.addScaledVector(rel, -0.045);
        tmp.copy(N).negate().cross(b.v).divideScalar(r);
        b.w.lerp(tmp, 0.2);
      }
    }
    // Los choques son lo más repetido (4.000 parejas por paso): van sobre una lista plana de números
    const min2 = 4 * r * r, n = balls.length;
    if (flat.length < n * 6) flat = new Float64Array(n * 6);
    const f = flat;
    for (let i = 0, o = 0; i < n; i++, o += 6) { const { p, v } = balls[i]; f[o] = p.x; f[o + 1] = p.y; f[o + 2] = p.z; f[o + 3] = v.x; f[o + 4] = v.y; f[o + 5] = v.z; }
    for (let i = 0; i < n; i++) {
      const a = i * 6;
      for (let j = i + 1, b = a + 6; j < n; j++, b += 6) {
        const dy = f[b + 1] - f[a + 1], dx = f[b] - f[a], dz = f[b + 2] - f[a + 2], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= min2 || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), push = (2 * r - d) * 0.5, nx = dx / d, ny = dy / d, nz = dz / d;
        f[a] -= nx * push; f[a + 1] -= ny * push; f[a + 2] -= nz * push;
        f[b] += nx * push; f[b + 1] += ny * push; f[b + 2] += nz * push;
        const vn = (f[b + 3] - f[a + 3]) * nx + (f[b + 4] - f[a + 4]) * ny + (f[b + 5] - f[a + 5]) * nz;
        if (vn < 0) {
          const k = vn * (vn < -0.5 ? 0.72 : 0.5);
          f[a + 3] += nx * k; f[a + 4] += ny * k; f[a + 5] += nz * k;
          f[b + 3] -= nx * k; f[b + 4] -= ny * k; f[b + 5] -= nz * k;
        }
        balls[i].w.multiplyScalar(0.985); balls[j].w.multiplyScalar(0.985);
      }
    }
    for (let i = 0, o = 0; i < n; i++, o += 6) { balls[i].p.set(f[o], f[o + 1], f[o + 2]); balls[i].v.set(f[o + 3], f[o + 4], f[o + 5]); }
    const damp = wild ? 0.999 : 0.992;
    for (const b of balls) {
      b.v.multiplyScalar(damp); b.w.multiplyScalar(0.995);
      const w = b.w.length();
      if (w > 0.05) b.mesh.quaternion.premultiply(q.setFromAxisAngle(tmp.copy(b.w).divideScalar(w), Math.min(w, 25) * dt));
    }
  }

  /* ---------- bola protagonista ---------- */
  const heroGeo = new THREE.SphereGeometry(1, 72, 48);
  const dim = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: '#04110f', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  dim.position.z = 6; dim.renderOrder = 5; dim.visible = false; scene.add(dim);
  const rays = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: rayTexture(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  rays.renderOrder = 6; rays.visible = false; scene.add(rays);
  function rayTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d'); g.translate(256, 256);
    const grd = g.createRadialGradient(0, 0, 60, 0, 0, 250);
    grd.addColorStop(0, 'rgba(255,214,120,.95)'); grd.addColorStop(0.5, 'rgba(255,196,84,.35)'); grd.addColorStop(1, 'rgba(255,190,70,0)');
    g.fillStyle = grd;
    for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.beginPath(); g.moveTo(0, 0); g.lineTo(-30, -256); g.lineTo(30, -256); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // Onda dorada que se abre al salir la bola y al aterrizar.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 72), new THREE.MeshBasicMaterial({ color: '#ffd069', transparent: true, depthWrite: false, toneMapped: false }));
  ring.renderOrder = 7; ring.visible = false; scene.add(ring);
  let wave = null;
  function shock(x, y, r0, r1, ms) { wave = { x, y, r0, r1, ms, t0: performance.now() }; }
  function animateRing(now) {
    const k = wave ? (now - wave.t0) / wave.ms : 1;
    ring.visible = k < 1;
    if (k >= 1) { wave = null; return; }
    const e = 1 - (1 - k) ** 3;
    place(ring.position, wave.x, wave.y, 6.6);
    ring.scale.setScalar(mix(wave.r0, wave.r1, e) * pxAt(6.6));
    ring.material.opacity = (1 - k) * 0.9;
  }
  let hero = null;
  // En la tele la bola grande es siempre la misma, ya preparada: solo cambia su número
  let star = null;
  if (tele) {
    star = new THREE.Mesh(heroGeo, Physical({ map: ballTexture(0, COLORS[0], 1024, aniso), roughness: 0.2 }));
    star.visible = false; scene.add(star);
  }
  // Pintar el número y subirlo a la gráfica se hace mientras se baraja, no en el instante en que sale la bola
  let painted = null;
  function prepare(n) {
    if (!star || hero || painted === n) return;
    paintBall(star.material.map.image.getContext('2d'), 0, 0, 1024, n, colorOf(n, lo));
    star.material.map.needsUpdate = true; renderer.initTexture(star.material.map); painted = n;
  }
  function endHero() {
    if (!hero) return;
    if (star) { star.visible = false; hero = null; dim.visible = rays.visible = false; return; }
    scene.remove(hero.mesh); hero.mesh.material.map.dispose(); hero.mesh.material.dispose();
    hero = null; dim.visible = rays.visible = false;
  }
  // target() devuelve {x, y, r} en píxeles: la casilla a la que debe volar.
  function reveal(n, target) {
    endHero();
    shuffleEnd = 0;
    const i = balls.findIndex((b) => b.n === n);
    const from = i >= 0 ? balls[i].p.clone() : new THREE.Vector3(0, -0.8, 0);
    if (i >= 0) { dispose(balls[i]); balls.splice(i, 1); }
    if (star) {
      prepare(n); star.visible = true;
      hero = { n, mesh: star, from, target, t0: performance.now(), popped: false };
      return;
    }
    const mesh = new THREE.Mesh(heroGeo, Physical({ map: ballTexture(n, colorOf(n, lo), 1024, aniso), roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }));
    scene.add(mesh);
    hero = { n, mesh, from, target, t0: performance.now(), popped: false };
  }
  const P = new THREE.Vector3();
  function animateHero(now) {
    const h = hero, t = now - h.t0, m = h.mesh;
    const big = Math.min(W * 0.3, H * 0.25);
    const cx = W / 2, cy = H * 0.46;
    let glow = 0;
    if (t < T.exit) {
      const k = t / T.exit;
      if (k < 0.45) P.lerpVectors(h.from, exitPath.v0, inOut(k / 0.45));
      else exitPath.getPoint((k - 0.45) / 0.55, P);
      m.position.copy(rig.localToWorld(P));
      m.scale.setScalar(r * rig.scale.x);
      m.rotation.set(k * 9, 0, 0);
    } else if (t < T.exit + T.grow) {
      if (!h.popped) {
        h.popped = true;
        h.mouth = rig.localToWorld(exitPath.v2.clone()); h.start = project(h.mouth);
        h.r0 = (r * rig.scale.x) / pxAt(h.mouth.z);
        shock(h.start.x, h.start.y, h.r0, big * 1.5, 700);
        burst(h.start.x, h.start.y, 18, ['#ffd069', CREAM]);
      }
      const k = (t - T.exit) / T.grow, e = inOut(k), z = mix(h.mouth.z, HERO_Z, Math.min(1, k * 4));
      const lift = Math.sin(k * Math.PI) * H * 0.08;
      place(m.position, mix(h.start.x, cx, e), mix(h.start.y, cy, e) - lift, z);
      m.scale.setScalar(Math.max(0.001, mix(h.r0, big, outBack(k)) * pxAt(z)));
      m.rotation.set((1 - e) * -11, (1 - e) * 5, 0);
      glow = e;
      if (k > 0.75 && !h.burst) { h.burst = true; burst(cx, cy, small ? 60 : 110, [colorOf(h.n, lo), CREAM, '#f2a71b']); }
    } else if (t < T.exit + T.grow + T.hold) {
      const s = (t - T.exit - T.grow) / 1000;
      place(m.position, cx, cy + Math.sin(s * 3) * 5, HERO_Z);
      m.scale.setScalar(big * pxAt(HERO_Z) * (1 + 0.05 * Math.exp(-s * 4) * Math.sin(s * 22)));
      m.rotation.set(Math.sin(s * 2.1) * 0.07, Math.sin(s * 2.6) * 0.16, 0);
      glow = 1;
    } else {
      const k = clamp01((t - T.exit - T.grow - T.hold) / T.fly), e = inOut(k);
      const to = tele ? (h.to ??= h.target?.()) : h.target?.();
      if (k >= 1 || !to) { endHero(); return; }
      const z = mix(HERO_Z, 6.5, e);
      place(m.position, mix(cx, to.x, e), mix(cy, to.y, e) - Math.sin(k * Math.PI) * H * 0.1, z);
      m.scale.setScalar(mix(big, to.r, e) * pxAt(z));
      m.rotation.set(0, e * Math.PI * 2, 0);
      if (k > 0.1 && k < 0.9) { const s = project(m.position); bit(s.x, s.y, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, Math.random() < 0.5 ? '#ffd069' : colorOf(h.n, lo), 0.55); }
      glow = 1 - e;
    }
    dim.visible = rays.visible = glow > 0;
    dim.material.opacity = glow * 0.6;
    rays.material.opacity = glow * 0.75;
    place(rays.position, cx, cy, 6.4);
    rays.scale.setScalar(big * 4.6 * pxAt(6.4) * (0.6 + glow * 0.4));
    rays.rotation.z = now * 0.00025;
  }

  /* ---------- confeti ---------- */
  const MAX = small ? 220 : 420;
  const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.19), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), MAX);
  paper.frustumCulled = false; paper.renderOrder = 8; scene.add(paper);
  const bits = Array.from({ length: MAX }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), s: 0 }));
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Color();
  let slot = 0, rain = 0;
  function bit(x, y, vx, vy, color, life) {
    const b = bits[slot];
    place(b.p, x, y, 9 + Math.random());
    b.v.set(vx, vy, (Math.random() - 0.5) * 0.6);
    b.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    b.s = 4 + Math.random() * 9; b.life = b.max = life * (0.7 + Math.random() * 0.6);
    paper.setColorAt(slot, C.set(color)); paper.instanceColor.needsUpdate = true;
    slot = (slot + 1) % MAX;
  }
  function burst(x, y, count, colors) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 4.5;
      bit(x, y, Math.cos(a) * s, Math.sin(a) * s + 1.2, colors[i % colors.length], 1.3);
    }
  }
  function celebrate(ms) { rain = performance.now() + ms; }
  function animatePaper(dt, now) {
    if (now < rain) for (let i = 0; i < (small ? 1 : 2); i++) bit(Math.random() * W, -20, (Math.random() - 0.5) * 1.5, -1 - Math.random(), COLORS[Math.floor(Math.random() * COLORS.length)], 4);
    let any = false;
    bits.forEach((b, i) => {
      if (b.life <= 0 && !b.shown) return;
      any = true;
      b.life -= dt; b.shown = b.life > 0;
      b.v.y -= 3.4 * dt; b.v.multiplyScalar(1 - 1.5 * dt);
      b.p.addScaledVector(b.v, dt);
      b.r.x += b.s * dt; b.r.y += b.s * 0.6 * dt;
      M.compose(b.p, Q.setFromEuler(b.r), S.setScalar(b.shown ? Math.min(1, b.life * 3) : 0));
      paper.setMatrixAt(i, M);
    });
    if (any) paper.instanceMatrix.needsUpdate = true;
    paper.visible = any;
    return any;
  }
  M.makeScale(0, 0, 0);
  for (let i = 0; i < MAX; i++) { paper.setMatrixAt(i, M); paper.setColorAt(i, C.set('#fff')); }

  /* ---------- encaje en la página ---------- */
  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    layout();
  }
  let spot = null, from = null, moveT0 = 0, moveMs = 1, moving = false, size = 1, zoom = 1, goal = null;
  function measure() {
    const b = stage.getBoundingClientRect();
    if (!b.width || !b.height) return null;
    const px = Math.min(b.height / 2.95, b.width / 3.2);
    return { px, x: b.left + b.width / 2, y: b.top + b.height / 2 - px * 0.36 };
  }
  // Lleva el bombo a otro hueco de la página con un vuelo suave.
  function moveTo(el, ms) {
    from = spot; stage = el; watch.disconnect(); watch.observe(el); goal = ms ? measure() : null;
    if (from && ms) { moving = true; moveT0 = performance.now(); moveMs = ms; } else layout();
  }
  function layout() {
    let to = (moving && goal) || measure(); // medir la página en cada fotograma del vuelo la obligaba a recolocarse
    if (!to) return;
    if (moving) {
      const k = clamp01((performance.now() - moveT0) / moveMs), e = inOut(k);
      to = { px: mix(from.px, to.px, e) * (1 + Math.sin(k * Math.PI) * 0.12), x: mix(from.x, to.x, e), y: mix(from.y, to.y, e) };
      if (k >= 1) moving = false;
    }
    spot = to;
    const s = size = to.px * pxAt(0);
    rig.scale.setScalar(s * zoom);
    place(rig.position, to.x, to.y, 0);
    key.position.copy(rig.position).add(tmp.set(-3, 6, 7)); key.target.position.copy(rig.position);
    rim.position.copy(rig.position).add(tmp.set(6, 1, -5)); rim.target.position.copy(rig.position);
    const c = key.shadow.camera, e = s * 2.1;
    c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = 18; c.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  const watch = new ResizeObserver(layout); watch.observe(stage);
  let mx = 0, my = 0;
  if (!small) addEventListener('pointermove', (e) => { mx = e.clientX / W - 0.5; my = e.clientY / H - 0.5; }, { passive: true });

  /* ---------- ritmo en la tele ---------- */
  // Cada tele tiene su gráfica: se prueba con todo a la vista y se queda la mayor resolución que aguanta 60 imágenes
  // por segundo. Si ni la menor llega, 30 constantes se ven mejor que 45 a saltos.
  const WIDTHS = [1280, 1120, 960, 854];
  let level = 0, gap = 0, slow = 0, checked = false;
  const setLevel = (k) => { level = k; renderer.setPixelRatio((WIDTHS[k] + 0.01) / W); };
  async function getReady() {
    if (!tele) return;
    await warm;
    const all = [star, dim, rays, ring, paper], gl = renderer.getContext(), px = new Uint8Array(4);
    const draw = () => { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    place(star.position, W / 2, H / 2, HERO_Z); star.scale.setScalar(H * 0.25 * pxAt(HERO_Z));
    place(rays.position, W / 2, H / 2, 6.4); rays.scale.setScalar(H * pxAt(6.4)); place(ring.position, W / 2, H / 2, 6.6);
    const cost = {};
    for (let k = 0; k < WIDTHS.length; k++) {
      setLevel(k); for (const m of all) m.visible = true;
      draw(); draw(); // la primera vez la gráfica termina de preparar cada material
      const t = performance.now(); for (let i = 0; i < 4; i++) draw();
      const ms = cost[WIDTHS[k]] = (performance.now() - t) / 4;
      for (const m of all) m.visible = false;
      await new Promise((r) => setTimeout(r)); // deja respirar a la página entre pruebas
      if (ms <= 10) break;
      if (k === WIDTHS.length - 1 && ms > 15) gap = 30;
    }
    if (gap) { const k = WIDTHS.findIndex((w) => cost[w] <= 26); setLevel(k < 0 ? WIDTHS.length - 1 : k); }
    // A 854 el bombo se ve dentado: si 960 cabe en un fotograma con algo de margen, compensa. Si luego se atasca, pace() baja.
    else if (level === 3 && cost[960] <= 13.5) setLevel(2);
    checked = true;
    console.info(`BINGO nitidez: ${WIDTHS[level]} px, ${gap ? 30 : 60} por segundo, ms ${JSON.stringify(cost)}`);
  }
  // Y si durante la partida se atasca de forma sostenida, baja un escalón
  function pace(ms) {
    if (!checked || ms > 250) return;
    slow = ms > (gap ? 45 : 24) ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow < 45) return;
    slow = 0;
    if (level < WIDTHS.length - 1) setLevel(level + 1); else if (!gap) gap = 30;
    console.info(`BINGO nitidez: baja a ${WIDTHS[level]} px, ${gap ? 30 : 60} por segundo`);
  }

  /* ---------- bucle ---------- */
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const busy = now < shuffleEnd || hero || now < rain || active;
    // En reposo va a ~30 imágenes por segundo: menos calor y batería en partidas largas.
    if (!busy && !tele && now - last < 30) return;
    if (gap && now - last < gap) return;
    if (tele) pace(now - last);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const wild = now < shuffleEnd;
    spin += ((wild ? 6 : now < whirlEnd ? 3.2 : spinTo) - spin) * Math.min(1, dt * (wild ? 4 : 1.8));
    angle += spin * dt; cage.rotation.x = -angle;
    for (const b of balls) if (b.wait > 0) b.wait -= dt;
    live = balls.filter((b) => b.wait <= 0);
    if (tele) { // pasos repartidos en cada fotograma: nunca más de tres, para que un retraso no arrastre al siguiente
      const n = Math.min(3, Math.max(1, Math.round(dt * 75)));
      for (let k = 0; k < n; k++) step(Math.min(dt / n, 1 / 60), wild);
    } else {
      acc += dt;
      const h = 1 / 150;
      for (let k = 0; acc >= h && k < 8; k++) { step(h, wild); acc -= h; }
      if (acc > h) acc = 0;
    }
    for (const b of balls) { b.mesh.position.copy(b.p); b.mesh.visible = b.wait <= 0; }
    if (pack) drawPack();
    if (moving) layout();
    // El bombo se acerca mientras baraja: crece la tensión.
    zoom += ((wild ? 1.07 : 1) - zoom) * Math.min(1, dt * 2.5);
    rig.scale.setScalar(size * zoom);
    const shake = wild ? 0.012 : 0;
    rig.rotation.set(0.14 + my * 0.12 + (Math.random() - 0.5) * shake, -0.3 + mx * 0.35, (Math.random() - 0.5) * shake);
    rig.updateMatrixWorld();
    if (hero) animateHero(now);
    active = animatePaper(dt, now) || spin > 0.7 || live.length < balls.length || moving;
    animateRing(now);
    renderer.render(scene, camera);
  }
  resize();
  requestAnimationFrame(frame);

  return {
    setBalls, reveal, prepare, celebrate, burst, pour, moveTo, shock, getReady,
    whirl(ms) { whirlEnd = performance.now() + ms; },
    shuffle(ms) { endHero(); shuffleEnd = performance.now() + ms; },
    setAuto(on) { spinTo = on ? 0.75 : 0.2; },
    cancel() { endHero(); shuffleEnd = 0; rain = 0; },
  };
}
