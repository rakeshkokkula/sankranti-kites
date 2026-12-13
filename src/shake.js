// Turns "shaking" into wind. Three sources:
//  - moving the browser window itself (window.screenX / screenY change while you drag it)
//  - shaking a phone (devicemotion)
//  - a fast swipe on the screen, or the Gaali button
export function createShake() {
  let lastX = window.screenX, lastY = window.screenY
  const s = { gust: 0, vx: 0, vy: 0, motionNeedsPermission: false, motionOn: false }

  function feed(nx, ny) {
    const m = Math.hypot(nx, ny)
    if (m < 0.04) return
    s.gust = Math.max(s.gust, Math.min(1.6, m))
    s.vx = nx; s.vy = ny
  }

  // phones
  let gx = 0, gy = 0, gz = 0
  function onMotion(e) {
    let ax, ay, az
    const a = e.acceleration
    if (a && a.x != null) { ax = a.x; ay = a.y; az = a.z || 0 } else {
      const g = e.accelerationIncludingGravity; if (!g || g.x == null) return
      gx += (g.x - gx) * 0.1; gy += (g.y - gy) * 0.1; gz += (g.z - gz) * 0.1
      ax = g.x - gx; ay = g.y - gy; az = g.z - gz
    }
    const mag = Math.hypot(ax, ay, az)
    if (mag > 2.5) feed(-ax / 11, ay / 11)
  }
  function listenMotion() { window.addEventListener('devicemotion', onMotion); s.motionOn = true }
  if (typeof DeviceMotionEvent !== 'undefined') {
    if (typeof DeviceMotionEvent.requestPermission === 'function') s.motionNeedsPermission = true
    else listenMotion()
  }

  return {
    state: s,
    feed,
    async enableMotion() {
      try { if ((await DeviceMotionEvent.requestPermission()) === 'granted') { listenMotion(); s.motionNeedsPermission = false } } catch {}
    },
    puff(strength = 1.2) { feed((Math.random() < 0.5 ? -1 : 1) * strength, (Math.random() - 0.5) * 0.4) },
    update(dt) {
      const x = window.screenX, y = window.screenY
      const dx = x - lastX, dy = y - lastY
      lastX = x; lastY = y
      if (dt > 0 && (dx || dy) && Math.abs(dx) < 600 && Math.abs(dy) < 600) feed(dx / dt / 1400, dy / dt / 1400)
      s.gust *= Math.exp(-dt * 1.8)
      const k = Math.exp(-dt * 10)
      s.vx *= k; s.vy *= k
      return s
    },
  }
}
