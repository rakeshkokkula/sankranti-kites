import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/yatra-one/400.css'
import '@fontsource/mallanna/400.css'
import './style.css'
import { buildWorld, glowTex } from './world.js'
import { createKites } from './kites.js'
import { createShake } from './shake.js'
import { createAudio } from './audio.js'

const qs = new URLSearchParams(location.search)
const BASE = import.meta.env.BASE_URL
const $ = (id) => document.getElementById(id)
const touch = matchMedia('(pointer: coarse)').matches

// ---------- renderer / scene ----------
const canvas = $('scene')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap

const scene = new THREE.Scene()
const FOG_DAY = new THREE.Color('#ecd3b0'), FOG_EVE = new THREE.Color('#8f5d6a')
scene.fog = new THREE.Fog(FOG_DAY.clone(), 70, 560)

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 3000)
const CAM = new THREE.Vector3(0, 1.7, 3.6)
const LOOK = new THREE.Vector3(0, 12, -55)
const HAND = new THREE.Vector3(0.45, 1.45, 2.0)
function fit() {
  camera.aspect = innerWidth / innerHeight
  camera.fov = camera.aspect < 1 ? 70 : 52
  camera.updateProjectionMatrix()
}
fit()
camera.position.copy(CAM); camera.lookAt(LOOK)

// light: low winter-afternoon sun, then dusk
const hemi = new THREE.HemisphereLight('#d6e6ff', '#a88b6e', 1.3)
scene.add(hemi)
const sun = new THREE.DirectionalLight('#ffd9a8', 2.6)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 220 })
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03
scene.add(sun, sun.target)
const SUN_DAY = new THREE.Vector3(60, 40, -90).normalize(), SUN_EVE = new THREE.Vector3(75, 5, -90).normalize()
const sunDir = new THREE.Vector3()
const C = (h) => new THREE.Color(h)
const L = {
  hemiSky: [C('#d6e6ff'), C('#6a6aa6')], hemiGround: [C('#a88b6e'), C('#3c2c36')], hemiI: [1.3, 0.6],
  sun: [C('#ffd9a8'), C('#ff8a50')], sunI: [2.6, 1.0],
}

const world = buildWorld(scene)
const kites = createKites(scene, { rooftops: world.rooftops, hand: HAND })
kites.setResolution(innerWidth, innerHeight)
const shake = createShake()
const audio = createAudio()

// sparks where two lines rub
const sparks = []
for (let i = 0; i < 40; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(3, 2.2, 1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }))
  s.scale.setScalar(0.5); s.userData = { life: 0, v: new THREE.Vector3() }
  scene.add(s); sparks.push(s)
}
let sparkI = 0
function spark(p) {
  const s = sparks[sparkI++ % sparks.length]
  s.position.copy(p); s.userData.life = 0.45
  s.userData.v.set((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6)
}

// ---------- post ----------
const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.6, 0.92)
composer.addPass(bloom)
composer.addPass(new OutputPass())

addEventListener('resize', () => {
  fit()
  renderer.setSize(innerWidth, innerHeight)
  composer.setSize(innerWidth, innerHeight)
  kites.setResolution(innerWidth, innerHeight)
  world.petals.mat.uniforms.px.value = renderer.getPixelRatio() * innerHeight / 900
})
world.petals.mat.uniforms.px.value = renderer.getPixelRatio() * innerHeight / 900

// ---------- greeting text ----------
const clean = (s) => (s || '').replace(/[<>]/g, '').trim().slice(0, 28)
const to = clean(qs.get('to')), from = clean(qs.get('from'))
if (to) $('toName').textContent = to
if (from) $('fromLine').textContent = `from ${from}`
// on GitHub Pages this same page is served for every missing URL, so offer a way home
const onIndex = location.pathname === BASE || location.pathname === BASE + 'index.html'
if (!onIndex) { $('home').hidden = false; $('home').href = BASE }

// ---------- state ----------
const state = { phase: 'lost', progress: 0, eve: qs.has('evening') ? 1 : 0, eveTarget: qs.has('evening') ? 1 : 0, kats: 0, champ: false }
$('eveBtn').setAttribute('aria-pressed', String(state.eveTarget === 1))
const sway = { x: 0, vx: 0, y: 0, vy: 0 }

const HINT_LOST = touch
  ? 'Phone ni gattiga shake cheyyandi, gaali tho mee patam tirigi vasthundhi'
  : 'Browser window ni pattukoni shake cheyyandi, gaali tho mee patam tirigi vasthundhi'
$('shakeHint').textContent = HINT_LOST
if (touch && shake.state.motionNeedsPermission) $('motionBtn').hidden = false
$('motionBtn').onclick = async () => { audio.unlock(); await shake.enableMotion(); if (shake.state.motionOn) $('motionBtn').hidden = true }

const HINT_FLY = touch
  ? 'Drag chesi egaraveyyandi · vere dhaaraniki cross chesi Kat cheyyandi'
  : 'Mouse tho egaraveyyandi · click pattukunte kheench · vere dhaaraniki cross chesi Kat cheyyandi'

function showHint(text, ms = 7000) {
  const h = $('hint'); h.textContent = text; h.classList.add('show')
  clearTimeout(showHint.t); showHint.t = setTimeout(() => h.classList.remove('show'), ms)
}

function fxText(worldPos, html, cls = 'kat') {
  const v = worldPos.clone().project(camera)
  const el = document.createElement('div')
  el.className = cls === 'kat' ? 'kat' : 'kat catch'
  el.innerHTML = html
  el.style.left = `${THREE.MathUtils.clamp((v.x * 0.5 + 0.5) * innerWidth, 70, innerWidth - 70)}px`
  el.style.top = `${THREE.MathUtils.clamp((-v.y * 0.5 + 0.5) * innerHeight, 110, innerHeight - 140)}px`
  $('fx').appendChild(el)
  setTimeout(() => el.remove(), 1500)
}

function catchKite() {
  if (state.phase !== 'lost') return
  state.phase = 'fly'
  state.progress = 1
  kites.catchKite()
  audio.chime()
  fxText(kites.player.pos, 'Dorikindhi!', 'catch')
  document.body.classList.add('found')
  $('shake').classList.add('hidden')
  document.title = to ? `Happy Sankranti, ${to}` : 'Happy Sankranti'
  setTimeout(() => {
    document.body.classList.add('flying')
    $('kats').hidden = false
    showHint(HINT_FLY, 9000)
  }, 2600)
}

function onKat(k) {
  state.kats++
  audio.kat()
  fxText(k.pos, `Kat!<small>${state.kats === 1 ? 'mee first kat' : state.kats + ' patangulu'}</small>`)
  const el = $('kats'); el.querySelector('b').textContent = state.kats
  if (state.kats >= 3) el.querySelector('small').textContent = ''
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump')
  if (state.kats === 3 && !state.champ) {
    state.champ = true
    setTimeout(() => { $('champ').hidden = false }, 1300)
  }
}
$('champMore').onclick = () => { $('champ').hidden = true }
$('champWish').onclick = () => { $('champ').hidden = true; openWish() }

// ---------- input ----------
const ndc = new THREE.Vector2(0.15, 0.25)
const ray = new THREE.Raycaster()
const PLANE = new THREE.Plane(new THREE.Vector3(0, 0, 1), 55) // z = -55
const aimPt = new THREE.Vector3()
let pressed = false, last = null

function setAimFromNdc(isPull) {
  ray.setFromCamera(ndc, camera)
  if (!ray.ray.intersectPlane(PLANE, aimPt)) return
  aimPt.y = THREE.MathUtils.clamp(aimPt.y, 9, 50)
  kites.setAim(aimPt, isPull)
}
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock()
  pressed = true; canvas.setPointerCapture(e.pointerId)
  last = { x: e.clientX, y: e.clientY, t: performance.now() }
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  if (state.phase === 'fly') setAimFromNdc(true)
})
canvas.addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  if (state.phase === 'fly' && (pressed || e.pointerType === 'mouse')) setAimFromNdc(pressed)
  if (state.phase === 'lost' && pressed && last) {
    // a fast swipe also makes wind
    const now = performance.now(), dt = Math.max(8, now - last.t) / 1000
    shake.feed((e.clientX - last.x) / dt / 2600, (e.clientY - last.y) / dt / 2600)
    last = { x: e.clientX, y: e.clientY, t: now }
  }
})
const release = () => { pressed = false; last = null; kites.setPull(false) }
canvas.addEventListener('pointerup', release)
canvas.addEventListener('pointercancel', release)

$('gustBtn').onclick = () => { audio.unlock(); shake.puff(1.25) }
$('eveBtn').onclick = () => {
  state.eveTarget = state.eveTarget ? 0 : 1
  $('eveBtn').setAttribute('aria-pressed', String(!!state.eveTarget))
}
$('musicBtn').onclick = () => {
  audio.playing ? audio.stopMusic() : audio.startMusic()
  $('musicBtn').setAttribute('aria-pressed', String(audio.playing))
}
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return
  if (e.code === 'KeyG') $('gustBtn').click()
  if (e.code === 'KeyE') $('eveBtn').click()
  if (e.code === 'KeyM') $('musicBtn').click()
})

// ---------- wish link ----------
const dlg = $('wishDlg')
function openWish() { $('wishMsg').textContent = ''; $('wishTo').value = to; $('wishFrom').value = from; dlg.showModal() }
$('wishBtn').onclick = openWish
$('wishForm').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'go') return
  e.preventDefault()
  const u = new URL(BASE, location.origin)
  const t = clean($('wishTo').value), f = clean($('wishFrom').value)
  if (t) u.searchParams.set('to', t)
  if (f) u.searchParams.set('from', f)
  const url = u.toString()
  try {
    if (navigator.share && touch) { await navigator.share({ title: 'Happy Sankranti', text: 'Nee kosam oka patam egaresanu. Window shake chey!', url }); dlg.close(); return }
    await navigator.clipboard.writeText(url)
    $('wishMsg').textContent = 'Link copy ayyindi. Paste chesi pampandi!'
  } catch { $('wishMsg').textContent = url }
})

// ---------- loop ----------
const clock = new THREE.Clock()
const lookNow = LOOK.clone()
const tmpC = new THREE.Color()
let t = 0, lastWhoosh = 0, prevGust = 0, started = false

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05)
  t += dt

  const s = shake.update(dt)
  // global wobble spring for the scene (camera, lines, clothes)
  sway.vx += (-14 * sway.x - 3 * sway.vx - s.vx * 9) * dt
  sway.vy += (-14 * sway.y - 3 * sway.vy + s.vy * 6) * dt
  sway.x += sway.vx * dt; sway.y += sway.vy * dt
  const gust = s.gust
  const wind = 0.3 + gust
  if (gust > 0.35 && gust > prevGust + 0.12 && t - lastWhoosh > 0.4) { audio.whoosh(gust); lastWhoosh = t }
  prevGust = gust
  audio.wind(gust)

  if (state.phase === 'lost' && started) {
    state.progress = Math.min(1, state.progress + gust * dt * 0.36)
    $('shake').querySelector('.meter i').style.width = `${state.progress * 100}%`
    if (state.progress >= 1) catchKite()
  }

  // evening
  state.eve += (state.eveTarget - state.eve) * Math.min(1, dt * 0.8)
  const e = state.eve
  sunDir.copy(SUN_DAY).lerp(SUN_EVE, e).normalize()
  sun.position.copy(sunDir).multiplyScalar(120); sun.target.position.set(0, 0, 0)
  sun.color.copy(L.sun[0]).lerp(L.sun[1], e); sun.intensity = THREE.MathUtils.lerp(L.sunI[0], L.sunI[1], e)
  hemi.color.copy(L.hemiSky[0]).lerp(L.hemiSky[1], e); hemi.groundColor.copy(L.hemiGround[0]).lerp(L.hemiGround[1], e)
  hemi.intensity = THREE.MathUtils.lerp(L.hemiI[0], L.hemiI[1], e)
  scene.fog.color.copy(FOG_DAY).lerp(FOG_EVE, e)
  renderer.toneMappingExposure = 1 + e * 0.15
  bloom.strength = 0.4 + e * 0.35

  // camera: breathing + a nudge when shaken + gently follows our kite
  const kp = kites.player.show
  lookNow.lerp(tmpV.set(LOOK.x + (state.phase === 'fly' ? kp.x * 0.12 : 0), LOOK.y + (state.phase === 'fly' ? (kp.y - 24) * 0.12 : 0), LOOK.z), 1 - Math.exp(-dt * 1.5))
  camera.position.set(CAM.x + sway.x * 0.05 + Math.sin(t * 0.4) * 0.03, CAM.y + Math.sin(t * 0.55) * 0.025 + sway.y * 0.03, CAM.z)
  camera.lookAt(lookNow.x + sway.x * 0.6, lookNow.y + sway.y * 0.4, lookNow.z)
  camera.updateMatrixWorld()

  const env = { eve: e, wind, gust, swayX: sway.x, shakeVX: s.vx, shakeVY: s.vy, progress: state.progress, sunDir, camPos: camera.position }
  world.update(dt, t, env)
  kites.update(dt, t, env)

  const res = kites.checkCuts(dt, camera)
  audio.scrape(!!res.contact)
  if (res.contact && Math.random() < 0.6) spark(res.contact)
  res.cuts.forEach(onKat)
  sparks.forEach((sp) => {
    const u = sp.userData
    if (u.life <= 0) { sp.material.opacity = 0; return }
    u.life -= dt; sp.position.addScaledVector(u.v, dt); u.v.y -= 9 * dt
    sp.material.opacity = Math.max(0, u.life / 0.45)
  })

  composer.render()
  requestAnimationFrame(frame)
}
const tmpV = new THREE.Vector3()

Promise.all([document.fonts.load('400 84px "Yatra One"'), document.fonts.load('400 20px "Mallanna"'), document.fonts.ready]).catch(() => {}).then(() => {
  kites.redrawLabel()
  frame()
  setTimeout(() => { $('loader').classList.add('gone') }, 300)
  setTimeout(() => { started = true; $('shake').classList.remove('hidden'); $('controls').classList.remove('hidden') }, 1800)
})

// capture hooks for the reel
window.__kites = {
  state, camera, kites, shake, audio,
  gust: (v = 1.2, dir = 1) => shake.feed(dir * v, 0),
  catchNow: catchKite,
  aim: (x, y, pull = false) => { ndc.set(x, y); setAimFromNdc(pull) },
  setEvening: (v) => { state.eveTarget = v ? 1 : 0; state.eve = state.eveTarget },
}
