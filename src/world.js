import * as THREE from 'three'

// ---------- helpers ----------
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const rand = mulberry32(1501)
export const R = (a, b) => a + (b - a) * rand()
export const pick = (arr) => arr[Math.floor(rand() * arr.length)]

export function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export const glowTex = canvasTex(128, 128, (g, w) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, w, w)
})

const C = (hex) => new THREE.Color(hex)

// ---------- sky dome ----------
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { eve: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() }, t: { value: 0 } },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: `uniform float eve, t; uniform vec3 sunDir; varying vec3 vDir;
      vec3 L(vec3 c){ return pow(c, vec3(2.2)); }
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 top = mix(L(vec3(.25,.50,.83)), L(vec3(.09,.10,.27)), eve);
        vec3 mid = mix(L(vec3(.56,.74,.92)), L(vec3(.47,.27,.47)), eve);
        vec3 hor = mix(L(vec3(1.0,.87,.68)), L(vec3(1.0,.55,.30)), eve);
        float hh = max(h, 0.0);
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.16, hh));
        col = mix(col, top, smoothstep(0.1, 0.7, hh));
        if (h < 0.0) col = hor * mix(1.0, 0.75, smoothstep(0.0, -0.25, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        vec3 sunCol = mix(vec3(1.0, .80, .55), vec3(1.0, .42, .18), eve);
        col += sunCol * (pow(s, 5.0) * 0.28 + pow(s, 60.0) * 0.6);
        col += sunCol * smoothstep(0.9990, 0.9994, s) * 6.0;
        if (eve > 0.01 && h > 0.04) {
          vec3 q = floor(d * 320.0);
          float st = step(0.9972, hash(q));
          col += vec3(st) * eve * eve * smoothstep(0.04, 0.35, h) * (0.55 + 0.45 * sin(t * 2.0 + hash(q + 1.0) * 40.0));
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
  const m = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), mat)
  m.renderOrder = -10
  m.frustumCulled = false
  return m
}

// ---------- clouds ----------
const cloudTex = canvasTex(256, 128, (g, w, h) => {
  const r2 = mulberry32(77)
  for (let i = 0; i < 26; i++) {
    const x = 40 + r2() * (w - 80), y = h * 0.55 + (r2() - 0.5) * 34, r = 18 + r2() * 34
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, w, h)
  }
})

// ---------- city with world-space windows ----------
function cityMaterial(eveU) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uEve = eveU
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4; wn = mat3(instanceMatrix) * wn;
        #endif
        vWP = (modelMatrix * wp4).xyz; vWN = normalize(mat3(modelMatrix) * wn);`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uEve;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float vert = 1.0 - step(0.5, abs(vWN.y));
        float hc = abs(vWN.x) > 0.5 ? vWP.z : vWP.x;
        float fy = fract(vWP.y / 3.1), fx = fract(hc / 2.6);
        float win = vert * step(0.36, fy) * step(fy, 0.8) * step(0.26, fx) * step(fx, 0.74);
        vec3 cell = vec3(floor(vWP.y / 3.1), floor(hc / 2.6), floor(vWP.x * 0.05) + floor(vWP.z * 0.05) * 13.0 + vWN.x * 3.0 + vWN.z * 7.0);
        float hsh = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb *= mix(1.0, 0.45, win);
        if (vWN.y > 0.5) diffuseColor.rgb *= 0.86;
        float litW = win * step(0.5, hsh);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.6, 0.26) * litW * uEve * (0.7 + 0.8 * hsh);`)
  }
  return mat
}

function makeCity(scene, eveU) {
  const PALETTE = ['#f4ead9', '#ecd9c0', '#f2d7b8', '#e6c7b4', '#d8e1dc', '#f0e2a8', '#ead2d7', '#d9dde8', '#f7f2ea', '#e9c98f', '#cfe0e6', '#f3c9a8']
  const blocks = []
  const GROUND = -16
  for (let gx = -15; gx <= 15; gx++) for (let gz = -1; gz <= 20; gz++) {
    const cx = gx * 17 + R(-3, 3), cz = -gz * 17 + R(-3, 3) - 4
    if (Math.abs(cx) < 15 && cz > -16) continue // our own building and the lane in front
    if (rand() < 0.1) continue
    const w = R(8, 14), d = R(8, 14)
    const dist = Math.hypot(cx, cz)
    const top = dist < 45 ? R(-11, -3.5) : R(-8, 1) + Math.min(dist / 140, 1) * R(0, 12)
    blocks.push({ x: cx, z: cz, w, d, top, color: pick(PALETTE) })
  }
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0)
  const mat = cityMaterial(eveU)
  const city = new THREE.InstancedMesh(box, mat, blocks.length + 260)
  const m = new THREE.Matrix4(), col = new THREE.Color()
  let n = 0
  const rooms = []
  const tanks = []
  const rooftops = []
  for (const b of blocks) {
    m.compose(new THREE.Vector3(b.x, GROUND, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, b.top - GROUND, b.d))
    city.setMatrixAt(n, m); city.setColorAt(n, col.set(b.color).offsetHSL(0, 0, R(-0.04, 0.03))); n++
    if (rand() < 0.4 && n < blocks.length + 250) {
      const rx = b.x + R(-b.w * 0.25, b.w * 0.25), rz = b.z + R(-b.d * 0.25, b.d * 0.25)
      rooms.push({ x: rx, z: rz, y: b.top, color: b.color })
    }
    if (rand() < 0.65) tanks.push(new THREE.Vector3(b.x + R(-b.w * 0.3, b.w * 0.3), b.top, b.z + R(-b.d * 0.3, b.d * 0.3)))
    rooftops.push(new THREE.Vector3(b.x, b.top + 1.2, b.z))
  }
  for (const r of rooms) {
    if (n >= city.count) break
    m.compose(new THREE.Vector3(r.x, r.y, r.z), new THREE.Quaternion(), new THREE.Vector3(3.2, 2.8, 3.2))
    city.setMatrixAt(n, m); city.setColorAt(n, col.set(r.color).offsetHSL(0, 0, -0.06)); n++
  }
  city.count = n
  city.instanceMatrix.needsUpdate = true
  scene.add(city)

  // black water tanks on the roofs (the classic Hyderabad skyline)
  const tankGeo = new THREE.CylinderGeometry(0.75, 0.8, 1.5, 12); tankGeo.translate(0, 0.75, 0)
  const tankMesh = new THREE.InstancedMesh(tankGeo, new THREE.MeshLambertMaterial({ color: '#25272d' }), tanks.length)
  tanks.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); tankMesh.setMatrixAt(i, m) })
  scene.add(tankMesh)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshLambertMaterial({ color: '#8f8577' }))
  ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND
  scene.add(ground)
  return { rooftops }
}

// ---------- our terrace ----------
function concreteTex() {
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#c4bbae'; g.fillRect(0, 0, w, h)
    const r2 = mulberry32(9)
    for (let i = 0; i < 2600; i++) {
      const v = 150 + r2() * 70
      g.fillStyle = `rgba(${v},${v - 6},${v - 14},${0.08 + r2() * 0.12})`
      const s = 1 + r2() * 4; g.fillRect(r2() * w, r2() * h, s, s)
    }
    for (let i = 0; i < 9; i++) {
      const x = r2() * w, y = r2() * h, r = 20 + r2() * 70
      const gr = g.createRadialGradient(x, y, 0, x, y, r)
      gr.addColorStop(0, 'rgba(90,80,70,.12)'); gr.addColorStop(1, 'rgba(90,80,70,0)')
      g.fillStyle = gr; g.fillRect(0, 0, w, h)
    }
    g.strokeStyle = 'rgba(80,70,60,.25)'; g.lineWidth = 2
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke() }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(3.6, 2.6)
  return t
}

function rangoliTex() {
  return canvasTex(1024, 1024, (g, w) => {
    const c = w / 2
    const ring = (r, n, fn) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.save(); g.translate(c + Math.cos(a) * r, c + Math.sin(a) * r); g.rotate(a); fn(i); g.restore() } }
    const petal = (len, wid, fill) => { g.beginPath(); g.moveTo(-len / 2, 0); g.quadraticCurveTo(0, -wid, len / 2, 0); g.quadraticCurveTo(0, wid, -len / 2, 0); g.fillStyle = fill; g.fill(); g.lineWidth = 5; g.strokeStyle = '#fffaf0'; g.stroke() }
    // white kolam loop
    g.beginPath()
    for (let i = 0; i <= 720; i++) { const a = (i / 720) * Math.PI * 2, r = 440 + 26 * Math.sin(a * 16); g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r) }
    g.lineWidth = 9; g.strokeStyle = '#fffaf0'; g.stroke()
    ring(470, 16, () => { g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fillStyle = '#fffaf0'; g.fill() })
    ring(392, 16, () => petal(120, 48, '#d61f69'))
    ring(392, 16, () => { g.beginPath(); g.arc(0, 0, 12, 0, 7); g.fillStyle = '#ffd21f'; g.fill() })
    g.beginPath(); g.arc(c, c, 318, 0, 7); g.lineWidth = 34; g.strokeStyle = '#ffb21f'; g.stroke()
    ring(318, 32, () => { g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fillStyle = '#fffaf0'; g.fill() })
    ring(238, 12, () => petal(130, 52, '#ff7a12'))
    ring(238, 12, (i) => { g.rotate(Math.PI / 12 * (i % 2)); })
    // green star
    g.beginPath()
    for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 90 : 170; g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r) }
    g.fillStyle = '#23a050'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#fffaf0'; g.stroke()
    g.beginPath(); g.arc(c, c, 82, 0, 7); g.fillStyle = '#2557c9'; g.fill(); g.lineWidth = 6; g.stroke()
    ring(52, 8, () => petal(40, 18, '#ffd21f'))
    g.beginPath(); g.arc(c, c, 20, 0, 7); g.fillStyle = '#d61f69'; g.fill()
    // powdery grain
    const img = g.getImageData(0, 0, w, w), d = img.data, r2 = mulberry32(5)
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) d[i] = Math.max(0, d[i] - r2() * 110)
    g.putImageData(img, 0, 0)
  })
}

function makeTerrace(scene) {
  const g = new THREE.Group()
  const wallCol = '#efe0c2', capCol = '#d9c19b'
  const floor = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.3, 10.4), new THREE.MeshLambertMaterial({ map: concreteTex() }))
  floor.position.set(0, -0.15, 0); floor.receiveShadow = true
  g.add(floor)
  // the building under us
  const body = new THREE.Mesh(new THREE.BoxGeometry(14.4, 15.7, 10.4), new THREE.MeshLambertMaterial({ color: wallCol }))
  body.position.set(0, -8.15, 0); g.add(body)

  const wallMat = new THREE.MeshLambertMaterial({ color: wallCol }), capMat = new THREE.MeshLambertMaterial({ color: capCol })
  const wall = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.78, d), wallMat); m.position.set(x, 0.39, z); m.castShadow = m.receiveShadow = true; g.add(m)
    const c = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.08, d + 0.08), capMat); c.position.set(x, 0.82, z); c.castShadow = true; g.add(c)
  }
  wall(14.4, 0.22, 0, -5.09)
  wall(0.22, 10.4, -7.09, 0)
  wall(0.22, 10.4, 7.09, 0)

  // black water tank on a brick stand
  const prof = []
  for (let i = 0; i <= 14; i++) { const y = (i / 14) * 1.5; prof.push(new THREE.Vector2(0.74 + (i % 2 ? 0.035 : 0) - (i === 14 ? 0.25 : 0), y)) }
  const tank = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), new THREE.MeshStandardMaterial({ color: '#1d1f24', roughness: 0.55 }))
  tank.position.set(5.0, 0.45, -2.6); tank.castShadow = true; g.add(tank)
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.12, 16), tank.material); lid.position.set(5.0, 2.0, -2.6); g.add(lid)
  const stand = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 1.7), new THREE.MeshLambertMaterial({ color: '#a4553b' }))
  stand.position.set(5.0, 0.225, -2.6); stand.castShadow = stand.receiveShadow = true; g.add(stand)

  // clothesline with a saree, a towel and a shirt
  const poleMat = new THREE.MeshLambertMaterial({ color: '#7b6a58' })
  ;[-0.4, -4.4].forEach((z) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), poleMat); p.position.set(-6.2, 1.1, z); p.castShadow = true; g.add(p) })
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 4, 4), poleMat); rope.rotation.x = Math.PI / 2; rope.position.set(-6.2, 2.15, -2.4); g.add(rope)
  const cloths = []
  ;[['#f5b400', 1.5, 1.6, -3.4], ['#d0244f', 0.8, 0.9, -1.9], ['#3f7fd8', 0.7, 0.75, -1.1]].forEach(([c, w, h, z]) => {
    const geo = new THREE.PlaneGeometry(w, h, 6, 6); geo.translate(0, -h / 2, 0); geo.rotateY(Math.PI / 2)
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }))
    m.position.set(-6.2, 2.15, z); m.castShadow = true; g.add(m)
    cloths.push({ m, base: geo.attributes.position.array.slice(), h, ph: rand() * 6 })
  })

  // rangoli in front of us
  const rangoli = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), new THREE.MeshLambertMaterial({ map: rangoliTex(), transparent: true, depthWrite: false }))
  rangoli.rotation.x = -Math.PI / 2; rangoli.position.set(0.2, 0.012, -2.7); rangoli.receiveShadow = true
  g.add(rangoli)

  // a few clay pots along the wall
  const potMat = new THREE.MeshLambertMaterial({ color: '#b5582f' })
  ;[[-2.6, -4.6], [-3.3, -4.55], [3.4, -4.6]].forEach(([x, z], i) => {
    const pp = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pp.push(new THREE.Vector2(0.18 + Math.sin(t * Math.PI) * 0.14 - t * 0.05, t * 0.42)) }
    const pot = new THREE.Mesh(new THREE.LatheGeometry(pp, 14), potMat); pot.position.set(x, 0, z); pot.castShadow = true; g.add(pot)
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.26 + i * 0.04, 8, 6), new THREE.MeshLambertMaterial({ color: '#3d8b3d' }))
    leaf.scale.y = 1.3; leaf.position.set(x, 0.62, z); leaf.castShadow = true; g.add(leaf)
  })

  // Bhogi bonfire corner: logs (always) + fire (evening)
  const fire = new THREE.Group(); fire.position.set(-4.4, 0, -3.3)
  const logMat = new THREE.MeshLambertMaterial({ color: '#4a3424' })
  for (let i = 0; i < 6; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.1, 6), logMat)
    const a = (i / 6) * Math.PI * 2
    l.position.set(Math.cos(a) * 0.18, 0.3, Math.sin(a) * 0.18); l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); l.castShadow = true
    fire.add(l)
  }
  const brickMat = new THREE.MeshLambertMaterial({ color: '#9c4a32' })
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.14), brickMat); b.position.set(Math.cos(a) * 0.62, 0.07, Math.sin(a) * 0.62); b.rotation.y = -a; fire.add(b) }
  const flames = []
  for (let i = 0; i < 26; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: i % 3 ? '#ff7a1a' : '#ffd36b', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }))
    s.userData = { ph: i / 26, dx: R(-0.25, 0.25), dz: R(-0.25, 0.25), sp: R(0.9, 1.5) }
    fire.add(s); flames.push(s)
  }
  const fireLight = new THREE.PointLight('#ff8a3c', 0, 16, 1.6); fireLight.position.set(0, 1.1, 0); fire.add(fireLight)
  g.add(fire)

  scene.add(g)
  return { cloths, flames, fireLight, fire }
}

// ---------- sky lanterns (evening) ----------
const lanternTex = canvasTex(64, 96, (g) => {
  const gr = g.createRadialGradient(32, 52, 2, 32, 52, 40)
  gr.addColorStop(0, 'rgba(255,220,140,.9)'); gr.addColorStop(1, 'rgba(255,140,40,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 96)
  g.beginPath(); g.moveTo(20, 30); g.lineTo(44, 30); g.lineTo(40, 70); g.lineTo(24, 70); g.closePath()
  g.fillStyle = 'rgba(255,190,90,1)'; g.fill()
  g.fillStyle = 'rgba(255,250,220,1)'; g.fillRect(28, 62, 8, 6)
})

// ---------- marigold petals blown by the wind ----------
function makePetals() {
  const N = 420, BOX = { x: 30, y: 12, z: 34 }
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), rnd = new Float32Array(N)
  const cols = [C('#ff8f1f'), C('#ffc21a'), C('#ff6a00'), C('#ff4f8b')]
  for (let i = 0; i < N; i++) {
    pos.set([R(-BOX.x / 2, BOX.x / 2), R(0.2, BOX.y), R(-BOX.z + 2, 2)], i * 3)
    const c = cols[i % 9 === 0 ? 3 : i % 3]; col.set([c.r, c.g, c.b], i * 3); rnd[i] = rand()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1))
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, vertexColors: true,
    uniforms: { px: { value: 1 }, vis: { value: 0.25 }, t: { value: 0 } },
    vertexShader: `uniform float px, t; attribute float rnd; varying vec3 vC; varying float vR;
      void main(){ vC = color; vR = rnd; vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_PointSize = (0.55 + rnd * 0.5) * px * 60.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float vis, t; varying vec3 vC; varying float vR;
      void main(){ vec2 p = gl_PointCoord - .5; float a = t * (2.0 + vR * 4.0) + vR * 6.28;
        p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p; p.x *= 2.2;
        float d = length(p); if (d > .5) discard;
        gl_FragColor = vec4(pow(vC, vec3(1.0)), vis * smoothstep(.5, .3, d)); }`,
  })
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false
  return { pts, pos, rnd, N, BOX, mat }
}

// ---------- build ----------
export function buildWorld(scene) {
  const eveU = { value: 0 }
  const sky = makeSky(); scene.add(sky)

  const clouds = []
  for (let i = 0; i < 16; i++) {
    const a = R(-1.45, 1.45), d = R(620, 820)
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: R(0.55, 0.9) }))
    s.position.set(Math.sin(a) * d, R(70, 260), -Math.cos(a) * d)
    const w = R(260, 460); s.scale.set(w, w * 0.42, 1)
    s.userData = { a, d, sp: R(0.002, 0.005) }
    scene.add(s); clouds.push(s)
  }

  const { rooftops } = makeCity(scene, eveU)
  const terrace = makeTerrace(scene)

  const lanterns = []
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: lanternTex, transparent: true, depthWrite: false, opacity: 0, color: new THREE.Color(2.2, 1.8, 1.4) }))
    s.scale.set(1.6, 2.4, 1)
    s.userData = { x: R(-120, 120), z: R(-60, -260), u: rand(), sp: R(0.008, 0.016), ph: rand() * 6 }
    scene.add(s); lanterns.push(s)
  }

  const petals = makePetals(); scene.add(petals.pts)

  const dayCloud = C('#ffffff'), eveCloud = C('#f2a59c'), tmp = new THREE.Color()

  function update(dt, t, env) {
    const { eve, wind, gust, swayX } = env
    eveU.value = eve
    sky.material.uniforms.eve.value = eve
    sky.material.uniforms.t.value = t
    sky.material.uniforms.sunDir.value.copy(env.sunDir)
    sky.position.copy(env.camPos)

    tmp.copy(dayCloud).lerp(eveCloud, eve)
    clouds.forEach((c) => {
      c.userData.a += c.userData.sp * dt * (1 + gust * 4)
      if (c.userData.a > 1.5) c.userData.a = -1.5
      c.position.x = Math.sin(c.userData.a) * c.userData.d; c.position.z = -Math.cos(c.userData.a) * c.userData.d
      c.material.color.copy(tmp)
    })

    // clothes flap
    terrace.cloths.forEach((c) => {
      const a = c.m.geometry.attributes.position.array, b = c.base
      for (let i = 0; i < a.length; i += 3) {
        const down = -b[i + 1] / c.h
        a[i] = b[i] + down * (Math.sin(t * (2.4 + wind * 3) + b[i + 2] * 2.5 + c.ph + down * 2) * (0.06 + wind * 0.28) + swayX * 0.5 * down)
        a[i + 1] = b[i + 1] + down * down * (wind * 0.1)
      }
      c.m.geometry.attributes.position.needsUpdate = true
    })

    // bonfire
    const f = terrace
    f.fireLight.intensity = eve * (8 + Math.sin(t * 17) * 2 + Math.sin(t * 7.3) * 2)
    f.flames.forEach((s) => {
      const { ph, dx, dz, sp } = s.userData
      const u = (t * 0.9 * sp + ph) % 1
      s.position.set(dx * (1 - u) + Math.sin(t * 5 + ph * 30) * 0.08 + swayX * u * 0.6, 0.35 + u * 1.6, dz * (1 - u))
      s.scale.setScalar((0.9 - u * 0.55) * 1.1)
      s.material.opacity = eve * Math.sin(u * Math.PI) * 0.6
    })

    // lanterns rise slowly and drift with the wind
    lanterns.forEach((s) => {
      const d = s.userData
      d.u += dt * d.sp
      if (d.u > 1) { d.u = 0; d.x = R(-120, 120); d.z = R(-60, -260) }
      d.x += (wind * 2.2 + swayX * 3) * dt
      s.position.set(d.x + Math.sin(t * 0.6 + d.ph) * 1.5, -4 + d.u * 120, d.z)
      s.material.opacity = eve * Math.min(1, d.u * 8) * (0.85 + Math.sin(t * 6 + d.ph) * 0.15)
    })

    // petals
    const p = petals.pos, B = petals.BOX
    const vx = swayX * 10 + Math.sin(t * 0.3) * 0.4, vz = -(1.2 + gust * 9), vy = gust * 1.2
    for (let i = 0; i < petals.N; i++) {
      const r = petals.rnd[i], j = i * 3
      p[j] += (vx * (0.6 + r) + Math.sin(t * 2 + r * 40) * (0.4 + gust * 2)) * dt
      p[j + 1] += (vy * (r - 0.3) + Math.cos(t * 1.7 + r * 30) * 0.35 - 0.25) * dt
      p[j + 2] += vz * (0.5 + r) * dt
      if (p[j + 2] < -B.z + 2) p[j + 2] += B.z
      if (p[j + 2] > 2.5) p[j + 2] -= B.z
      if (p[j] > B.x / 2) p[j] -= B.x; if (p[j] < -B.x / 2) p[j] += B.x
      if (p[j + 1] < 0.1) p[j + 1] = B.y; if (p[j + 1] > B.y) p[j + 1] = 0.2
    }
    petals.pts.geometry.attributes.position.needsUpdate = true
    petals.mat.uniforms.t.value = t
    petals.mat.uniforms.vis.value += (Math.min(0.95, 0.18 + gust * 1.1) - petals.mat.uniforms.vis.value) * Math.min(1, dt * 3)
  }

  return { rooftops, update, petals, terrace }
}
