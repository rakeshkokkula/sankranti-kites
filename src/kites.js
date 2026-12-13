import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { rand, R, pick } from './world.js'

const N = 28 // points per kite line
const COLORS = ['#e8283c', '#ff8a12', '#ffd21f', '#23a84a', '#1f6fe5', '#8a2be2', '#ff4fa3', '#ffffff', '#16161c', '#12b5b0']
const DESIGNS = ['split', 'top', 'eye', 'chess', 'band', 'moon']
const MANJA = ['#ffffff', '#ff5a8a', '#ffe14d', '#7fd3ff', '#ff3b3b', '#b6ff7a']
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)

// ---------- paper kite texture: a diamond drawn inside a square, corners cut by alphaTest ----------
function kiteTexture(design, a, b, label) {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d'), m = 128
  const diamond = () => { g.beginPath(); g.moveTo(m, 3); g.lineTo(253, m); g.lineTo(m, 253); g.lineTo(3, m); g.closePath() }
  g.save(); diamond(); g.clip()
  g.fillStyle = a; g.fillRect(0, 0, 256, 256)
  g.fillStyle = b
  switch (design) {
    case 'split': g.fillRect(m, 0, m, 256); break
    case 'top': g.beginPath(); g.moveTo(0, m + 4); g.quadraticCurveTo(m, m - 42, 256, m + 4); g.lineTo(256, 0); g.lineTo(0, 0); g.fill(); break
    case 'eye': g.beginPath(); g.arc(m, m + 10, 50, 0, 7); g.fill(); g.fillStyle = a; g.beginPath(); g.arc(m, m + 10, 20, 0, 7); g.fill(); break
    case 'chess': g.fillRect(0, 0, m, m); g.fillRect(m, m, m, m); break
    case 'band':
      g.beginPath(); g.moveTo(0, 150); g.lineTo(150, 0); g.lineTo(196, 0); g.lineTo(0, 196); g.fill()
      g.beginPath(); g.moveTo(256, 106); g.lineTo(106, 256); g.lineTo(60, 256); g.lineTo(256, 60); g.fill(); break
    case 'moon': g.beginPath(); g.arc(m, 82, 46, 0, 7); g.fill(); g.fillStyle = a; g.beginPath(); g.arc(m + 18, 72, 40, 0, 7); g.fill(); break
  }
  // paper fibres
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rand() * 0.04})`; g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 6, 1) }
  if (label) {
    g.font = '400 84px "Yatra One", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.lineWidth = 10; g.strokeStyle = 'rgba(90,10,40,.55)'; g.strokeText(label, m, m + 16)
    g.fillStyle = '#ffffff'; g.fillText(label, m, m + 16)
  }
  // bamboo spine and bow
  g.strokeStyle = 'rgba(80,45,15,.75)'; g.lineWidth = 4
  g.beginPath(); g.moveTo(m, 0); g.lineTo(m, 256); g.stroke()
  g.beginPath(); g.moveTo(4, m + 4); g.quadraticCurveTo(m, m - 44, 252, m + 4); g.stroke()
  g.restore()
  diamond(); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.35)'; g.stroke()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

function tailGeo(S) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -S * 0.44, 0, -S * 0.14, -S * 0.66, 0, S * 0.14, -S * 0.66, 0], 3))
  g.computeVertexNormals()
  return g
}

const lineMats = []
function makeKite(scene, o) {
  const S = o.size
  const geo = new THREE.PlaneGeometry(S, S, 10, 10)
  const base = geo.attributes.position.array.slice()
  const mat = new THREE.MeshStandardMaterial({ map: o.tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveMap: o.tex, emissiveIntensity: 0.28 })
  const mesh = new THREE.Mesh(geo, mat)
  const tail = new THREE.Mesh(tailGeo(S), new THREE.MeshStandardMaterial({ color: o.tail, side: THREE.DoubleSide, roughness: 0.85, emissive: o.tail, emissiveIntensity: 0.25 }))
  const inner = new THREE.Group(); inner.add(mesh, tail)
  const group = new THREE.Group(); group.add(inner); scene.add(group)
  const lineGeo = new LineGeometry(); const pts = new Float32Array(N * 3); lineGeo.setPositions(pts)
  const lineMat = new LineMaterial({ color: o.line, linewidth: o.lineWidth, transparent: true, opacity: 0.92, worldUnits: false })
  lineMats.push(lineMat)
  const line = new Line2(lineGeo, lineMat); line.frustumCulled = false; scene.add(line)
  return {
    S, geo, base, group, inner, tail, line, lineGeo, pts, mat,
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), show: new THREE.Vector3(),
    anchor: null, home: new THREE.Vector3(), mode: 'fly', ph: rand() * 100, roll: 0, tilt: 0.5, spin: 0,
    pech: 0, timer: 0, u: 0, drawn: 1, sx: 0, svx: 0, sy: 0, svy: 0, sk: R(5, 12), attack: 0, attackIn: R(3, 9), atkOff: new THREE.Vector3(),
  }
}

function deform(k, t, amp) {
  const a = k.geo.attributes.position.array, b = k.base, h = k.S / 2
  for (let i = 0; i < a.length; i += 3) {
    const nx = b[i] / h, ny = b[i + 1] / h
    a[i + 2] = -0.17 * k.S * nx * nx + Math.sin(t * 9 + ny * 2.4 + nx * 1.6 + k.ph) * amp * k.S * (0.2 + Math.abs(nx) * 0.8)
  }
  k.geo.attributes.position.needsUpdate = true
  k.geo.computeVertexNormals()
  k.tail.rotation.x = Math.sin(t * 13 + k.ph) * (0.25 + amp * 5)
}

function writeLine(k, count = N) {
  const arr = k.lineGeo.attributes.instanceStart.data.array, p = k.pts
  let j = 0
  for (let i = 0; i < N - 1; i++) {
    const a = i * 3
    arr[j++] = p[a]; arr[j++] = p[a + 1]; arr[j++] = p[a + 2]; arr[j++] = p[a + 3]; arr[j++] = p[a + 4]; arr[j++] = p[a + 5]
  }
  k.lineGeo.attributes.instanceStart.data.needsUpdate = true
  k.lineGeo.instanceCount = Math.max(1, count - 1)
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3()

// line from anchor A (t=0) up to the kite K (t=1), sagging under its own weight
function lineTaut(k, A, K, sagK, swayX, t) {
  const dist = A.distanceTo(K), sag = dist * sagK
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1), s = 4 * u * (1 - u)
    _v.lerpVectors(A, K, u)
    _v.y -= sag * s * (1.2 - u * 0.4)
    _v.x += s * (swayX * dist * 0.05 + Math.sin(t * 1.3 + k.ph + u * 3) * dist * 0.004)
    k.pts.set([_v.x, _v.y, _v.z], i * 3)
  }
}
// a cut line hanging from the kite and streaming downwind
function lineLoose(k, K, t, len = 20) {
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1)
    k.pts.set([
      K.x + Math.sin(t * 2.1 + u * 6 + k.ph) * u * 1.6 - k.vel.x * u * 0.6,
      K.y - len * u + u * u * 4,
      K.z + u * u * len * 0.35 + Math.cos(t * 1.7 + u * 5 + k.ph) * u * 0.8,
    ], (N - 1 - i) * 3)
  }
}

export function createKites(scene, { rooftops, hand }) {
  const near = rooftops.filter((r) => r.z < -16 && r.z > -52 && Math.abs(r.x) < 55)
  const far = rooftops.filter((r) => r.z < -55 && r.z > -210 && Math.abs(r.x) < -r.z * 0.6)

  const ai = []
  const freshLook = () => {
    const a = pick(COLORS); let b = pick(COLORS); while (b === a) b = pick(COLORS)
    return { a, b, design: pick(DESIGNS) }
  }
  function placeFighter(k) {
    k.anchor = pick(near).clone()
    k.home.set(R(-24, 24), R(17, 34), R(-58, -74))
  }
  function placeFar(k) {
    k.anchor = pick(far).clone()
    k.home.set(k.anchor.x + R(-22, 22), R(30, 70), k.anchor.z - R(35, 85))
    k.home.x = THREE.MathUtils.clamp(k.home.x, k.home.z * 0.62, -k.home.z * 0.62)
  }
  for (let i = 0; i < 16; i++) {
    const f = i < 5
    const look = freshLook()
    const k = makeKite(scene, { size: f ? 5.2 : R(6.5, 9), tex: kiteTexture(look.design, look.a, look.b), tail: look.b, line: pick(MANJA), lineWidth: f ? 1.7 : 1.2 })
    k.fighter = f
    f ? placeFighter(k) : placeFar(k)
    k.pos.copy(k.home)
    ai.push(k)
  }

  // the page's own kite
  const player = makeKite(scene, { size: 5.6, tex: kiteTexture('top', '#ff3d7f', '#ffd21f', '404'), tail: '#ffd21f', line: '#ff2e74', lineWidth: 2.6 })
  player.mode = 'lost'
  const LOST = new THREE.Vector3(12, 36, -118), CATCH = new THREE.Vector3(5, 24, -55)
  player.pos.copy(LOST)
  player.drawn = 0
  // the broken end of our line, still tied to the spool in our hand
  const stub = makeKite(scene, { size: 0.01, tex: player.mat.map, tail: '#000', line: '#ff2e74', lineWidth: 2.6 })
  stub.group.visible = false

  // spool (charkhi) in our hand
  const spool = new THREE.Group()
  const wood = new THREE.MeshLambertMaterial({ color: '#b07a45' })
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 16), new THREE.MeshLambertMaterial({ color: '#ff2e74' }))
  drum.rotation.z = Math.PI / 2; spool.add(drum)
  ;[-0.11, 0.11].forEach((x) => { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 16), wood); d.rotation.z = Math.PI / 2; d.position.x = x; spool.add(d) })
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 6), wood); handle.rotation.z = Math.PI / 2; spool.add(handle)
  spool.position.copy(hand).add(new THREE.Vector3(0.05, -0.12, 0.05)); spool.scale.setScalar(0.6)
  scene.add(spool)

  const aim = new THREE.Vector3().copy(CATCH)
  let pull = false, idle = 0

  function respawn(k) {
    const look = freshLook()
    k.mat.map.dispose()
    const tex = kiteTexture(look.design, look.a, look.b)
    k.mat.map = tex; k.mat.emissiveMap = tex; k.mat.needsUpdate = true
    k.tail.material.color.set(look.b); k.tail.material.emissive.set(look.b)
    k.fighter ? placeFighter(k) : placeFar(k)
    k.mode = 'rise'; k.u = 0; k.pech = 0; k.timer = 0; k.attack = 0
    k.pos.copy(k.anchor); k.vel.set(0, 0, 0)
    k.line.visible = true; k.group.visible = true
  }

  function spring(k, target, kk, c, dt) {
    _w.subVectors(target, k.pos).multiplyScalar(kk)
    k.vel.addScaledVector(_w, dt).multiplyScalar(Math.exp(-c * dt))
    k.pos.addScaledVector(k.vel, dt)
  }

  // each kite wobbles on its own spring when the window is shaken, so they lag and swing like they're on strings
  function swaySpring(k, env, dt) {
    const ax = -k.sk * k.sx - 2.2 * k.svx - env.shakeVX * 55
    const ay = -k.sk * k.sy - 2.2 * k.svy + env.shakeVY * 35
    k.svx += ax * dt; k.svy += ay * dt
    k.sx += k.svx * dt; k.sy += k.svy * dt
  }

  function update(dt, t, env) {
    const amp = 0.012 + env.wind * 0.03 + env.gust * 0.05

    for (const k of ai) {
      swaySpring(k, env, dt)
      if (k.mode === 'fly' || k.mode === 'rise') {
        _v.copy(k.home)
        _v.x += Math.sin(t * 0.21 + k.ph) * 7 + Math.sin(t * 0.53 + k.ph * 2) * 3
        _v.y += Math.sin(t * 0.33 + k.ph * 3) * 4 + Math.sin(t * 0.9 + k.ph) * 1.2
        if (k.fighter && player.mode === 'fly') {
          k.attackIn -= dt
          if (k.attackIn < 0 && k.attack <= 0 && ai.filter((q) => q.attack > 0).length < 2) { k.attack = R(3.5, 6); k.atkOff.set(R(-10, 10), R(-7, 3), R(-12, -4)) }
          if (k.attack > 0) {
            k.attack -= dt
            _v.copy(player.pos).add(k.atkOff)
            _v.x += Math.sin(t * 1.4 + k.ph) * 4
            if (k.attack <= 0) k.attackIn = R(4, 10)
          }
        }
        if (k.mode === 'rise') {
          k.u = Math.min(1, k.u + dt / 7)
          _w.copy(k.anchor).lerp(_v, ease(k.u))
          k.pos.lerp(_w, 1 - Math.exp(-dt * 3))
          if (k.u >= 1) k.mode = 'fly'
        } else spring(k, _v, 2.2, 1.6, dt)
        k.show.copy(k.pos); k.show.x += k.sx; k.show.y += k.sy
        k.roll += (THREE.MathUtils.clamp(-k.vel.x * 0.07 - k.svx * 0.05, -1, 1) - k.roll) * Math.min(1, dt * 4)
        k.tilt = 0.55 + Math.sin(t * 1.1 + k.ph) * 0.08
        k.group.position.copy(k.show); k.group.lookAt(k.anchor); k.inner.rotation.set(-k.tilt, 0, k.roll)
        lineTaut(k, k.anchor, k.show, 0.07, k.sx * 0.05 + env.swayX, t)
        writeLine(k)
      } else if (k.mode === 'loose') {
        k.timer += dt
        k.vel.y = Math.max(k.vel.y - 1.1 * dt, -3.2)
        k.vel.x += (env.swayX * 8 + Math.sin(t * 0.7 + k.ph) * 1.5) * dt
        k.vel.z -= 0.8 * dt
        k.vel.multiplyScalar(Math.exp(-0.25 * dt))
        k.pos.addScaledVector(k.vel, dt)
        k.spin += dt * (1.6 + Math.sin(t + k.ph))
        k.show.copy(k.pos)
        k.group.position.copy(k.show)
        _w.copy(k.show).add(_v.set(Math.sin(k.spin) * 10, -6, 10))
        k.group.lookAt(_w); k.inner.rotation.set(Math.sin(k.spin * 0.7) * 1.2, 0, k.spin)
        lineLoose(k, k.show, t)
        writeLine(k)
        if (k.timer > 13 || k.pos.y < -14) respawn(k)
      }
      deform(k, t, amp * (k.mode === 'loose' ? 2.5 : 1))
    }

    // ---- our kite ----
    const p = player
    swaySpring(p, env, dt)
    if (p.mode === 'lost') {
      const q = ease(Math.min(env.progress, 1))
      _v.lerpVectors(LOST, CATCH, q)
      _v.x += Math.sin(t * 0.4) * 5 * (1 - q); _v.y += Math.sin(t * 0.6) * 2.5 * (1 - q)
      spring(p, _v, 1.6, 1.8, dt)
      p.show.copy(p.pos); p.show.x += p.sx * 1.2; p.show.y += p.sy
      p.spin += dt * (1.3 * (1 - q) + 0.05)
      p.group.position.copy(p.show)
      _w.copy(hand).add(_v.set(Math.sin(p.spin) * 40 * (1 - q), Math.cos(p.spin * 0.8) * 25 * (1 - q), 0))
      p.group.lookAt(_w); p.inner.rotation.set(-0.5 + Math.sin(p.spin * 1.3) * 0.6 * (1 - q), 0, Math.sin(p.spin) * 2.4 * (1 - q))
      lineLoose(p, p.show, t, 16)
      writeLine(p)
      // our broken line: rises from the spool, then flops over the wall
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1)
        stub.pts.set([
          hand.x + u * 0.9 + Math.sin(t * 2.3 + u * 5) * u * 0.35 + p.sx * 0.02 * u,
          hand.y + u * 2.1 - u * u * 3.1 + Math.sin(t * 3.1 + u * 7) * u * 0.12,
          hand.z - u * 7.2,
        ], i * 3)
      }
      writeLine(stub)
    } else {
      // flying: follow the aim point, pull to climb faster
      idle += dt
      _v.copy(aim)
      _v.x += Math.sin(t * 0.7) * 1.6; _v.y += Math.sin(t * 1.1) * 1.1
      if (idle > 5) { _v.x += Math.sin(t * 0.35) * 9; _v.y += Math.sin(t * 0.5) * 4 }
      spring(p, _v, pull ? 10 : 5.5, pull ? 3.6 : 4.2, dt)
      p.show.copy(p.pos); p.show.x += p.sx * 0.7; p.show.y += p.sy * 0.6
      p.roll += (THREE.MathUtils.clamp(-p.vel.x * 0.05 - p.svx * 0.04, -1.1, 1.1) - p.roll) * Math.min(1, dt * 6)
      p.tilt = 0.45 + THREE.MathUtils.clamp(p.vel.y * 0.02, -0.25, 0.3)
      p.group.position.copy(p.show); p.group.lookAt(hand); p.inner.rotation.set(-p.tilt, 0, p.roll)
      p.drawn = Math.min(1, p.drawn + dt / 0.7)
      lineTaut(p, hand, p.show, pull ? 0.018 : 0.05, env.swayX, t)
      writeLine(p, 2 + Math.floor(ease(p.drawn) * (N - 2)))
      spool.rotation.x += dt * (p.vel.length() * 0.6 + (pull ? 6 : 0))
    }
    deform(p, t, amp * (p.mode === 'lost' ? 2.2 : 1))
    spool.rotation.z = Math.sin(t * 1.3) * 0.05 + p.sx * 0.01
  }

  // ---- cutting: lines crossing on screen, at about the same depth ----
  const PA = new Float32Array(N * 3), QA = new Float32Array(N * 3)
  function project(k, cam, out) {
    for (let i = 0; i < N; i++) {
      _v.fromArray(k.pts, i * 3).applyMatrix4(cam.matrixWorldInverse)
      const depth = -_v.z
      _v.applyMatrix4(cam.projectionMatrix)
      out[i * 3] = _v.x * cam.aspect; out[i * 3 + 1] = _v.y; out[i * 3 + 2] = depth
    }
  }
  function cross(P, Q) {
    for (let i = 0; i < N - 1; i++) {
      const a = i * 3, ax = P[a], ay = P[a + 1], bx = P[a + 3], by = P[a + 4]
      if (P[a + 2] < 0.5) continue
      for (let j = 0; j < N - 1; j++) {
        const c = j * 3, cx = Q[c], cy = Q[c + 1], dx = Q[c + 3], dy = Q[c + 4]
        if (Q[c + 2] < 0.5) continue
        const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx)
        if (Math.abs(den) < 1e-9) continue
        const s = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den
        const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den
        if (s >= 0 && s <= 1 && u >= 0 && u <= 1) {
          return { i, s }
        }
      }
    }
    return null
  }
  const contactPoint = new THREE.Vector3()
  let cooldown = 2
  function checkCuts(dt, cam) {
    const res = { contact: null, cuts: [] }
    if (player.mode !== 'fly') { cooldown = 2; return res }
    cooldown -= dt
    if (cooldown > 0) return res
    project(player, cam, PA)
    const speed = Math.min(player.vel.length() / 14, 1)
    // only one tangle at a time: the kite we've been rubbing longest
    let best = null, bestHit = null
    for (const k of ai) {
      if (k.mode === 'loose') continue
      project(k, cam, QA)
      const hit = QA[(N - 1) * 3 + 2] > 115 ? null : cross(PA, QA) // too far away to reach
      if (hit && (!best || k.pech > best.pech)) { best = k; bestHit = hit }
      else if (!hit) k.pech = Math.max(0, k.pech - dt * 0.4)
    }
    if (best) {
      // pulling (holding the click / finger) while moving cuts fastest
      best.pech += dt * (pull ? 1.25 : 0.5) * (0.6 + speed * 0.9)
      _v.fromArray(player.pts, bestHit.i * 3); _w.fromArray(player.pts, bestHit.i * 3 + 3)
      contactPoint.lerpVectors(_v, _w, bestHit.s)
      res.contact = contactPoint
      if (best.pech >= 1) {
        best.mode = 'loose'; best.timer = 0; best.pech = 0; best.attack = 0
        best.vel.set(player.vel.x * 0.3 + R(-2, 2), R(1, 3), R(-3, -1))
        res.cuts.push(best)
        cooldown = 1.2
      }
    }
    return res
  }

  return {
    ai, player, update, checkCuts,
    setAim(v, isPull) { aim.copy(v); pull = isPull; idle = 0 },
    setPull(v) { pull = v },
    catchKite() {
      player.mode = 'fly'; player.drawn = 0
      stub.line.visible = false
      aim.copy(player.pos)
    },
    redrawLabel() {
      const tex = kiteTexture('top', '#ff3d7f', '#ffd21f', '404')
      player.mat.map = tex; player.mat.emissiveMap = tex; player.mat.needsUpdate = true
    },
    setResolution(w, h) { lineMats.forEach((m) => m.resolution.set(w, h)) },
  }
}
