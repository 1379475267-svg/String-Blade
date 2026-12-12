import { type ChordName, ROOT, voicing } from '../music/chords'

/** All sounds are synthesised: plucked strings (Karplus-Strong) for chords, noise and tones for combat. */
export class Sound {
  muted = false
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private plucks = new Map<number, AudioBuffer>()

  private ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.7
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }

  /** Call from a click or key press so the browser lets audio start. */
  unlock() {
    this.ensure()
  }

  private pluckBuffer(midi: number) {
    const cached = this.plucks.get(midi)
    if (cached) return cached
    const ctx = this.ensure()
    const sr = ctx.sampleRate
    const freq = 440 * 2 ** ((midi - 69) / 12)
    const period = Math.max(2, Math.round(sr / freq))
    const length = Math.floor(sr * 1.8)
    const buffer = ctx.createBuffer(1, length, sr)
    const out = buffer.getChannelData(0)
    const ring = new Float32Array(period)
    for (let i = 0; i < period; i += 1) ring[i] = Math.random() * 2 - 1
    const decay = 0.996 - Math.max(0, midi - 50) * 0.00012
    let idx = 0
    for (let i = 0; i < length; i += 1) {
      const next = (idx + 1) % period
      const value = ring[idx]
      ring[idx] = (value + ring[next]) * 0.5 * decay
      out[i] = value
      idx = next
    }
    this.plucks.set(midi, buffer)
    return buffer
  }

  private play(buffer: AudioBuffer, when: number, gain: number) {
    if (!this.ctx || !this.master) return
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    const g = this.ctx.createGain()
    g.gain.value = gain
    src.connect(g).connect(this.master)
    src.start(when)
  }

  /** Strum a chord: a downstroke sweeps low to high, an upstroke high to low and a little lighter. */
  strum(chord: ChordName, o: { up?: boolean; gain?: number; delay?: number } = {}) {
    if (this.muted) return
    const ctx = this.ensure()
    const { up = false, gain = 0.22, delay = 0 } = o
    const notes = voicing(chord)
    const ordered = up ? [...notes].reverse().slice(0, 4) : notes
    ordered.forEach((midi, i) => this.play(this.pluckBuffer(midi), ctx.currentTime + delay + i * (up ? 0.012 : 0.016), up ? gain * 0.7 : gain))
  }

  /** Walking bass note on the chord's root. */
  bass(chord: ChordName, gain = 0.34) {
    if (this.muted) return
    const ctx = this.ensure()
    this.play(this.pluckBuffer(36 + ROOT[chord]), ctx.currentTime, gain)
  }

  kick() {
    this.tone('sine', 120, 42, 0.18, 0.5)
  }

  hat(accent = false) {
    this.noise(0.04, 7000, 9000, accent ? 0.16 : 0.09, 'highpass')
  }

  /** A single dry tick for the metronome. */
  tick(strong: boolean) {
    this.tone('square', strong ? 1500 : 1100, strong ? 1500 : 1100, 0.03, strong ? 0.06 : 0.035)
  }

  /** Tension rising: a thin high tone that gets higher the fuller the meter. */
  tense(level: number) {
    this.tone('triangle', 500 + level * 6, 540 + level * 6, 0.28, 0.07)
  }

  /** Home at last: a full chord, an octave-up shimmer, and a wash of air. */
  resolve(chord: ChordName) {
    if (this.muted) return
    const ctx = this.ensure()
    this.strum(chord, { gain: 0.34 })
    voicing(chord).slice(2).forEach((m, i) => this.play(this.pluckBuffer(m + 12), ctx.currentTime + 0.08 + i * 0.03, 0.14))
    this.bass(chord, 0.5)
    this.noise(0.7, 600, 6000, 0.16, 'highpass')
  }

  private noise(duration: number, from: number, to: number, gain: number, type: BiquadFilterType = 'bandpass') {
    if (this.muted) return
    const ctx = this.ensure()
    if (!this.master) return
    const len = Math.floor(ctx.sampleRate * duration)
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(from, ctx.currentTime)
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + duration)
    const g = ctx.createGain()
    g.gain.value = gain
    src.connect(filter).connect(g).connect(this.master)
    src.start()
  }

  private tone(type: OscillatorType, from: number, to: number, duration: number, gain: number, delay = 0) {
    if (this.muted) return
    const ctx = this.ensure()
    if (!this.master) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(to, t + duration)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }

  slash() {
    this.noise(0.18, 5000, 900, 0.35)
  }

  hit() {
    this.tone('sine', 160, 50, 0.22, 0.5)
    this.noise(0.08, 1200, 300, 0.25, 'lowpass')
  }

  perfect() {
    this.tone('triangle', 880, 1320, 0.12, 0.18)
  }

  miss() {
    this.tone('square', 220, 180, 0.08, 0.06)
  }

  hurt() {
    this.tone('sawtooth', 300, 90, 0.35, 0.18)
  }

  win() {
    if (this.muted) return
    const ctx = this.ensure()
    ;[60, 64, 67, 72, 76].forEach((m, i) => this.play(this.pluckBuffer(m), ctx.currentTime + i * 0.11, 0.3))
  }
}
