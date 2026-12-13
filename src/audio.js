// All sound is made with Web Audio, no files.
// Music: an original bansuri (flute) tune in raga Mohanam over a tanpura drone.
// Effects: wind bed that follows the gust, a scrape while lines rub, a snap for "Kat!", a chime on catch.

const mtof = (m) => 440 * 2 ** ((m - 69) / 12)
// [midi, beats]; 0 = rest. Mohanam in C: C D E G A
const TUNE = [
  [76, 2], [79, 1], [81, 1], [79, 2], [76, 1], [74, 1], [72, 4],
  [67, 1], [69, 1], [72, 2], [74, 1], [76, 1], [74, 2], [72, 1], [69, 1], [67, 4],
  [76, 1], [79, 1], [81, 2], [84, 2], [81, 1], [79, 1], [76, 2], [79, 2], [74, 4],
  [72, 1], [74, 1], [76, 1], [79, 1], [76, 2], [74, 2], [72, 6], [0, 2],
]
const BEAT = 0.4

export function createAudio() {
  let ctx, master, music, sfx, verb, noise, windGain, windF, scrapeGain, timer, loopAt = 0, playing = false, dronAt = 0

  function ensure() {
    if (ctx) return ctx
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    master = ctx.createGain(); master.gain.value = 0.9
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
    const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6 }
    const conv = ctx.createConvolver(); conv.buffer = ir
    verb = ctx.createGain(); verb.gain.value = 0.32; verb.connect(conv).connect(master)
    music = ctx.createGain(); music.gain.value = 0; music.connect(master); music.connect(verb)
    sfx = ctx.createGain(); sfx.gain.value = 0.85; sfx.connect(master)

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1

    const wn = ctx.createBufferSource(); wn.buffer = noise; wn.loop = true
    windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 380; windF.Q.value = 0.6
    windGain = ctx.createGain(); windGain.gain.value = 0
    wn.connect(windF).connect(windGain).connect(sfx); wn.start()

    const sn = ctx.createBufferSource(); sn.buffer = noise; sn.loop = true; sn.playbackRate.value = 0.7
    const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 3200; sf.Q.value = 2.5
    scrapeGain = ctx.createGain(); scrapeGain.gain.value = 0
    sn.connect(sf).connect(scrapeGain).connect(sfx); sn.start()
    return ctx
  }

  // ---- music ----
  function flute(freq, when, dur) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq * 2
    const vib = ctx.createOscillator(); vib.frequency.value = 5.3
    const vg = ctx.createGain(); vg.gain.setValueAtTime(0, when); vg.gain.linearRampToValueAtTime(freq * 0.012, when + Math.min(dur, 0.6))
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency)
    const g = ctx.createGain(), g2 = ctx.createGain(); g2.gain.value = 0.06
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(0.16, when + 0.07)
    g.gain.setValueAtTime(0.14, when + dur * 0.8); g.gain.linearRampToValueAtTime(0, when + dur + 0.12)
    const br = ctx.createBufferSource(); br.buffer = noise
    const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = freq * 2; bf.Q.value = 3
    const bg = ctx.createGain(); bg.gain.value = 0.05
    o.connect(g); o2.connect(g2).connect(g); br.connect(bf).connect(bg).connect(g)
    g.connect(music)
    ;[o, o2, vib, br].forEach((n) => { n.start(when); n.stop(when + dur + 0.2) })
  }
  function pluck(freq, when) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = freq * 1.003
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, when); f.frequency.exponentialRampToValueAtTime(500, when + 2.5)
    const g = ctx.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(0.035, when + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, when + 3)
    o.connect(f); o2.connect(f); f.connect(g).connect(music)
    ;[o, o2].forEach((n) => { n.start(when); n.stop(when + 3.1) })
  }
  function playTune(t0) {
    let t = t0
    for (const [m, b] of TUNE) { if (m) flute(mtof(m), t, b * BEAT * 0.95); t += b * BEAT }
    return t
  }
  function schedule() {
    const now = ctx.currentTime
    if (now > loopAt - 1.5) loopAt = playTune(Math.max(loopAt, now + 0.2))
    while (dronAt < now + 1.5) {
      // tanpura: Pa, Sa', Sa', Sa
      ;[55, 60, 60, 48].forEach((m, i) => pluck(mtof(m), dronAt + i * 0.62))
      dronAt += 4 * 0.62
    }
  }

  // ---- effects ----
  function burst(when, dur, type, freq, q, gain) {
    const n = ctx.createBufferSource(); n.buffer = noise
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, when); g.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    n.connect(f).connect(g).connect(sfx); n.start(when, Math.random()); n.stop(when + dur + 0.05)
  }
  function tone(when, f0, f1, dur, gain, type = 'sine') {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(f1, when + dur)
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, when); g.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    o.connect(g).connect(sfx); g.connect(verb); o.start(when); o.stop(when + dur + 0.05)
  }

  return {
    get ready() { return !!ctx && ctx.state === 'running' },
    get playing() { return playing },
    unlock() { ensure(); if (ctx.state !== 'running') ctx.resume() },
    startMusic() {
      ensure(); ctx.resume()
      if (loopAt < ctx.currentTime) loopAt = ctx.currentTime + 0.3
      if (dronAt < ctx.currentTime) dronAt = ctx.currentTime + 0.1
      music.gain.cancelScheduledValues(ctx.currentTime); music.gain.setTargetAtTime(0.8, ctx.currentTime, 0.5)
      clearInterval(timer); schedule(); timer = setInterval(schedule, 300)
      playing = true
    },
    stopMusic() {
      if (!ctx) return
      music.gain.setTargetAtTime(0, ctx.currentTime, 0.3); playing = false
      setTimeout(() => { if (!playing) clearInterval(timer) }, 1200)
    },
    wind(level) {
      if (!ctx) return
      windGain.gain.setTargetAtTime(0.03 + Math.min(level, 1.4) * 0.3, ctx.currentTime, 0.12)
      windF.frequency.setTargetAtTime(320 + level * 900, ctx.currentTime, 0.15)
    },
    scrape(on) { if (ctx) scrapeGain.gain.setTargetAtTime(on ? 0.12 : 0, ctx.currentTime, 0.04) },
    whoosh(s) {
      if (!ctx) return
      const t = ctx.currentTime, n = ctx.createBufferSource(); n.buffer = noise
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2
      f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1400 + s * 600, t + 0.35); f.frequency.exponentialRampToValueAtTime(260, t + 1)
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.28 * Math.min(s, 1.3), t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1)
      n.connect(f).connect(g).connect(sfx); n.start(t, Math.random()); n.stop(t + 1.2)
    },
    kat() {
      if (!ctx) return
      const t = ctx.currentTime
      burst(t, 0.07, 'highpass', 2200, 0.7, 0.6)
      tone(t, 1700, 180, 0.16, 0.22, 'triangle')
      tone(t + 0.1, 520, 880, 0.12, 0.12)
      tone(t + 0.2, 660, 1320, 0.18, 0.1)
    },
    chime() {
      if (!ctx) return
      const t = ctx.currentTime
      ;[72, 76, 79, 84].forEach((m, i) => tone(t + i * 0.09, mtof(m), mtof(m) * 0.995, 1.2, 0.12))
    },
  }
}
