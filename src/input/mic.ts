import { ALL_CHORDS, CHORDS, type ChordName, NOTES } from '../music/chords'

export type MicState = 'off' | 'asking' | 'on' | 'denied'

/**
 * Microphone chord detection.
 * Each frame: FFT energy is folded into 12 pitch classes, scored against every triad template (and the player's
 * own calibration, if any), then smoothed by voting over the last frames. A chord is "played" on its attack:
 * when the voted chord changes, or the same chord rings out again after a quiet moment or a new strum.
 */
export class Mic {
  state: MicState = 'off'
  level = 0
  current: ChordName | null = null
  confidence = 0
  onChord: (chord: ChordName) => void = () => {}
  /** Fires on every pick/strum attack, whether or not a chord was recognised (direction is not detected). */
  onStrum: () => void = () => {}
  /**
   * Only these chords are considered. Narrowing it to the chords on screen makes 7th chords usable at all:
   * Cmaj7 and C, or Am7 and C6, share almost all their notes.
   */
  candidates: ChordName[] = CHORDS

  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private stream: MediaStream | null = null
  private freq = new Uint8Array(1024)
  private time = new Uint8Array(2048)
  private votes: Array<{ chord: ChordName | null; score: number }> = []
  private profiles = new Map<ChordName, number[]>()
  private calibration: { chord: ChordName; frames: number[][]; done: (ok: boolean) => void } | null = null
  private lastEmitted: ChordName | null = null
  private lastEmitAt = 0
  private quietSince = 0
  private armed = true
  private levelAvg = 0
  private lastStrumAt = 0

  async start() {
    if (this.state === 'on' || this.state === 'asking') return
    this.state = 'asking'
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      this.ctx = new AudioContext()
      const source = this.ctx.createMediaStreamSource(this.stream)
      this.analyser = this.ctx.createAnalyser()
      this.analyser.fftSize = 4096
      this.analyser.smoothingTimeConstant = 0.6
      this.freq = new Uint8Array(this.analyser.frequencyBinCount)
      this.time = new Uint8Array(this.analyser.fftSize)
      source.connect(this.analyser)
      this.state = 'on'
    } catch {
      this.state = 'denied'
    }
  }

  async stop() {
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.ctx && this.ctx.state !== 'closed') await this.ctx.close()
    this.ctx = null
    this.analyser = null
    this.stream = null
    this.votes = []
    this.current = null
    this.level = 0
    this.state = 'off'
  }

  /** Record ~0.8 s of the player strumming `chord` and remember how it sounds on their guitar. */
  calibrate(chord: ChordName, done: (ok: boolean) => void) {
    this.calibration?.done(false)
    this.calibration = { chord, frames: [], done }
  }

  get calibrating() {
    return this.calibration ? { chord: this.calibration.chord, progress: this.calibration.frames.length / 48 } : null
  }

  exportProfiles(): Partial<Record<ChordName, number[]>> {
    return Object.fromEntries(this.profiles)
  }

  importProfiles(saved: Partial<Record<ChordName, number[]>> | undefined) {
    for (const chord of ALL_CHORDS) {
      const p = saved?.[chord]
      if (Array.isArray(p) && p.length === 12) this.profiles.set(chord, p)
    }
  }

  hasProfile(chord: ChordName) {
    return this.profiles.has(chord)
  }

  /** Call once per animation frame. */
  tick(now: number) {
    if (!this.analyser || !this.ctx) return
    this.analyser.getByteFrequencyData(this.freq)
    this.analyser.getByteTimeDomainData(this.time)

    let sum = 0
    for (const v of this.time) {
      const c = (v - 128) / 128
      sum += c * c
    }
    this.level = Math.sqrt(sum / this.time.length)
    const rising = this.level > 0.05 && this.level > this.levelAvg * 1.9
    this.levelAvg = this.levelAvg * 0.92 + this.level * 0.08
    if (rising && now - this.lastStrumAt > 110) {
      this.lastStrumAt = now
      this.onStrum()
    }

    const energy = new Array<number>(12).fill(0)
    if (this.level >= 0.025) {
      const binHz = this.ctx.sampleRate / this.analyser.fftSize
      for (let i = 2; i < this.freq.length; i += 1) {
        const f = i * binHz
        if (f < 75) continue
        if (f > 1400) break
        const pc = (((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12)
        const e = this.freq[i] / 255
        energy[pc] += e * e
      }
    }
    const total = energy.reduce((a, b) => a + b, 0)

    let best: ChordName | null = null
    let bestScore = 0
    if (total > 0) {
      const norm = energy.map((e) => e / total)
      if (this.calibration) {
        this.calibration.frames.push(norm)
        if (this.calibration.frames.length >= 48) this.finishCalibration()
      }
      for (const chord of this.candidates) {
        const tones = NOTES[chord]
        const inChord = tones.reduce((a, n) => a + energy[n], 0)
        const nearby = tones.reduce((a, n) => a + (energy[(n + 11) % 12] + energy[(n + 1) % 12]) * 0.18, 0)
        // A chord only counts if every one of its notes is actually ringing: the weakest note vs the average note.
        const weakest = Math.min(...tones.map((n) => energy[n]))
        const coverage = Math.min(1, weakest / (inChord / tones.length || 1))
        const template = ((inChord - nearby) / total) * (0.55 + 0.45 * coverage)
        const profile = this.profiles.get(chord)
        const score = profile ? template * 0.55 + cosine(norm, profile) * 0.45 : template
        if (score > bestScore) {
          bestScore = score
          best = chord
        }
      }
    }

    this.votes.push({ chord: bestScore > 0.34 ? best : null, score: bestScore })
    if (this.votes.length > 7) this.votes.shift()
    const tally = new Map<ChordName, number>()
    for (const v of this.votes) if (v.chord) tally.set(v.chord, (tally.get(v.chord) ?? 0) + v.score)
    let voted: ChordName | null = null
    let votedScore = 0
    for (const [c, s] of tally) if (s > votedScore) [voted, votedScore] = [c, s]
    const agreeing = this.votes.filter((v) => v.chord === voted).length
    if (!voted || agreeing < 3 || votedScore < 1.1) voted = null

    this.current = voted
    this.confidence = Math.min(1, bestScore)

    // Attack detection: decide when a ringing chord counts as a new strum.
    if (!voted) {
      if (!this.quietSince) this.quietSince = now
      if (now - this.quietSince > 120) this.armed = true
    } else {
      this.quietSince = 0
    }
    if (rising && now - this.lastEmitAt > 280) this.armed = true
    if (voted && !this.calibration && (voted !== this.lastEmitted || this.armed) && now - this.lastEmitAt > 200) {
      this.lastEmitted = voted
      this.lastEmitAt = now
      this.armed = false
      this.onChord(voted)
    }
  }

  private finishCalibration() {
    const cal = this.calibration
    if (!cal) return
    const avg = new Array<number>(12).fill(0)
    for (const f of cal.frames) for (let i = 0; i < 12; i += 1) avg[i] += f[i] / cal.frames.length
    this.profiles.set(cal.chord, avg)
    this.calibration = null
    cal.done(true)
  }
}

const cosine = (a: number[], b: number[]) => {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}
