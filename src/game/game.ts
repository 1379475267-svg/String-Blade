import type { Sound } from '../audio/sound'
import type { Sketch } from '../draw/sketch'
import type { Lang, Strings } from '../i18n'
import { type ChordName, INK, roleOf, ROMAN } from '../music/chords'
import { FOLK, type Stage } from './stages'

export const W = 960
export const H = 540
const GROUND = 440
const HERO_X = 160
const RING_X = 340
const LANE_Y = 318
const BOSS_X = 790
/** Drawing scale for the hero and the monsters (the art is drawn at 1x, then enlarged around its feet). */
const HERO_K = 1.3
const MOB_K = 1.25
const INK_BLACK = '#2b2522'
const PENCIL = '#9c8f7e'

export type Phase = 'intro' | 'march' | 'bossIntro' | 'boss' | 'won' | 'lost'
export type Source = 'mic' | 'midi' | 'key'
export type StrumDir = 'D' | 'U' | 'any'

type Enemy = { id: number; x: number; speed: number; chords: ChordName[]; idx: number; r: number; flash: number }
type Note = {
  id: number
  chord: ChordName
  tHit: number
  done: boolean
  kind: 'chord' | 'arrow'
  /** The boss plays ghost notes by itself; the player answers the others. */
  ghost: boolean
  dir?: 'D' | 'U'
  bar: number
}
/** One bar of a call-and-response phrase in a 'resolve' stage. */
type Bar = { t0: number; chord: ChordName; setup: ChordName[]; answerChord: ChordName; isAnswer: boolean; deceptive: boolean; arrows: number; hit: number; answerHit: boolean; settled: boolean }
type Splat = { x: number; y: number; vx: number; vy: number; r: number; color: string; life: number; max: number }
type Stain = { id: number; x: number; y: number; r: number; color: string }
type Floater = { x: number; y: number; text: string; color: string; life: number; size: number }
type Slash = { x1: number; y1: number; x2: number; y2: number; color: string; life: number }

export class Game {
  readonly stage: Stage
  readonly slow: boolean
  phase: Phase = 'intro'
  hearts = 5
  score = 0
  combo = 0
  maxCombo = 0
  kills = 0
  bossHp: number
  t = 0

  private phaseT = 0
  private enemies: Enemy[] = []
  private notes: Note[] = []
  private splats: Splat[] = []
  private stains: Stain[] = []
  private floaters: Floater[] = []
  private slashes: Slash[] = []
  private spawnIn = 1.4
  private nextId = 1
  private shake = 0
  private heroHurt = 0
  private heroDash = 0
  private bossX = W + 220
  private bossHurt = 0
  private bossLunge = 0
  private firstHit = 0
  private nextNoteAt = 0
  private noteIndex = 0
  /** Stored tension in 'resolve' stages (0-100); a tonic chord turns it into one big blast. */
  tension = 0
  private history: ChordName[] = []
  private bars: Bar[] = []
  private phraseIdx = 0
  private barInPhrase = 0
  private nextBarAt = 0
  private lastQ = -5
  private readonly sound: Sound
  private readonly s: Strings
  private readonly lang: Lang

  constructor(stage: Stage, slow: boolean, sound: Sound, s: Strings, lang: Lang) {
    this.stage = stage
    this.slow = slow
    this.sound = sound
    this.s = s
    this.lang = lang
    this.bossHp = stage.boss.hp
  }

  /** Seconds since the current phase began (the app waits a moment after winning or losing). */
  get phaseTime() {
    return this.phaseT
  }

  get stars() {
    return this.hearts >= 5 ? 3 : this.hearts >= 3 ? 2 : 1
  }

  private get speedK() {
    return this.slow ? 0.7 : 1
  }
  private get beat() {
    return this.stage.boss.beat * (this.slow ? 1.3 : 1)
  }
  private get travel() {
    return this.slow ? 3.2 : 2.6
  }
  private get window() {
    return this.slow ? 0.42 : 0.32
  }

  /** The monster closest to the hero, if any (used by the title-page demo). */
  nearestEnemy() {
    return [...this.enemies].sort((a, b) => a.x - b.x)[0] ?? null
  }

  /** Dev only: jump straight to the boss (for screenshots). */
  skipToBoss() {
    this.kills = this.stage.kills
    this.enemies = []
    this.setPhase('bossIntro')
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.phaseT = 0
  }

  // ------------------------------------------------------------------ simulation

  update(dt: number) {
    this.t += dt
    this.phaseT += dt
    this.shake = Math.max(0, this.shake - dt * 40)
    this.heroHurt -= dt
    this.heroDash -= dt
    this.bossHurt -= dt
    this.bossLunge -= dt
    for (const e of this.enemies) e.flash -= dt

    for (const p of this.splats) {
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 700 * dt
      if (p.y > GROUND + 6) {
        p.y = GROUND + 6
        p.vx *= 0.4
        p.vy *= -0.2
      }
    }
    this.splats = this.splats.filter((p) => p.life > 0)
    for (const f of this.floaters) f.life -= dt
    this.floaters = this.floaters.filter((f) => f.life > 0)
    for (const sl of this.slashes) sl.life -= dt
    this.slashes = this.slashes.filter((sl) => sl.life > 0)

    switch (this.phase) {
      case 'intro':
        if (this.phaseT > 1.8) this.setPhase('march')
        break
      case 'march':
        this.updateMarch(dt)
        break
      case 'bossIntro':
        this.bossX += (BOSS_X - this.bossX) * Math.min(1, dt * 2.2)
        if (this.phaseT > 2.6) {
          this.setPhase('boss')
          this.firstHit = this.t + this.travel + 0.6
          this.nextNoteAt = this.firstHit
          this.nextBarAt = this.firstHit
          this.noteIndex = 0
          this.lastQ = -5
        }
        break
      case 'boss':
        if (this.stage.mode === 'resolve') this.updateBossResolve()
        else this.updateBoss()
        break
      default:
        break
    }
  }

  private updateMarch(dt: number) {
    const st = this.stage
    this.spawnIn -= dt
    if (this.spawnIn <= 0 && this.enemies.length < 4 && this.kills + this.enemies.length < st.kills) {
      this.spawn()
      this.spawnIn = (st.spawnEvery / this.speedK) * (0.8 + Math.random() * 0.4)
    }
    // Walk, but never bump into the monster in front, so chord tags never overlap.
    this.enemies.sort((a, b) => a.x - b.x)
    this.enemies.forEach((e, i) => {
      e.x -= e.speed * dt
      const front = this.enemies[i - 1]
      if (front) e.x = Math.max(e.x, front.x + (front.r + e.r) * MOB_K + 46)
    })
    for (const e of [...this.enemies]) {
      if (e.x <= HERO_X + 70) {
        this.enemies = this.enemies.filter((o) => o !== e)
        this.splatAt(e.x, GROUND - e.r * MOB_K, INK_BLACK, 10)
        this.hurt()
        // A monster that got through still counts toward the stage, so it can always be finished.
        this.kills += 1
      }
    }
    if (this.phase === 'march' && this.kills >= st.kills && this.enemies.length === 0) {
      this.setPhase('bossIntro')
    }
  }

  private updateBoss() {
    const prog = this.stage.boss.progression
    while (this.nextNoteAt <= this.t + this.travel + 0.1) {
      this.notes.push({ id: this.nextId++, chord: prog[this.noteIndex % prog.length], tHit: this.nextNoteAt, done: false, kind: 'chord', ghost: false, bar: -1 })
      this.noteIndex += 1
      this.nextNoteAt += this.beat
    }
    for (const n of this.notes) {
      if (!n.done && this.t > n.tHit + this.window) {
        n.done = true
        this.floater(RING_X, LANE_Y - 50, this.s.missed, '#a3243b', 22)
        this.bossLunge = 0.45
        this.hurt()
      }
    }
    this.notes = this.notes.filter((n) => !n.done || this.t < n.tHit + 1)
    if (this.bossHp <= 0 && this.phase === 'boss') {
      this.setPhase('won')
      this.notes = []
      this.sound.win()
      for (let i = 0; i < 4; i += 1) this.splatAt(BOSS_X + (Math.random() - 0.5) * 120, GROUND - 90 + (Math.random() - 0.5) * 80, INK_BLACK, 16)
    }
  }

  /** Call and response: the boss plays a phrase, the player answers with the chord that finishes it. */
  private updateBossResolve() {
    const st = this.stage
    const phrases = st.boss.phrases ?? []
    const strum = st.strum ?? FOLK
    const quarter = this.beat / 4
    if (!phrases.length) return

    while (this.nextBarAt <= this.t + this.travel + 0.1) {
      const phrase = phrases[this.phraseIdx % phrases.length]
      const isAnswer = this.barInPhrase >= phrase.setup.length
      const chord = isAnswer ? phrase.answer : phrase.setup[this.barInPhrase]
      const at = this.nextBarAt
      this.bars.push({ t0: at, chord, setup: phrase.setup, answerChord: phrase.answer, isAnswer, deceptive: !!phrase.deceptive, arrows: strum.length, hit: 0, answerHit: false, settled: !isAnswer })
      const bar = this.bars.length - 1
      this.notes.push({ id: this.nextId++, kind: 'chord', chord, tHit: at, done: false, ghost: !isAnswer, bar })
      for (const sp of strum) {
        this.notes.push({ id: this.nextId++, kind: 'arrow', dir: sp.dir, chord, tHit: at + sp.q * quarter, done: false, ghost: !isAnswer, bar })
      }
      if (isAnswer) {
        this.phraseIdx += 1
        this.barInPhrase = 0
      } else {
        this.barInPhrase += 1
      }
      this.nextBarAt += this.beat
    }

    // The boss plays its own bars as they reach the ring; the player's bars are judged.
    for (const n of this.notes) {
      if (n.done) continue
      if (n.ghost) {
        if (this.t >= n.tHit) {
          n.done = true
          this.sound.strum(n.chord, { up: n.dir === 'U', gain: n.kind === 'chord' ? 0.2 : 0.11 })
          if (n.kind === 'chord') this.bossLunge = 0.16
        }
      } else if (this.t > n.tHit + this.window && n.kind === 'chord') {
        n.done = true
        this.floater(RING_X, LANE_Y - 50, this.s.missed, '#a3243b', 22)
        this.bossLunge = 0.45
        this.hurt()
      } else if (this.t > n.tHit + (this.slow ? 0.3 : 0.2) && n.kind === 'arrow') {
        n.done = true
      }
    }
    // A bar the player played perfectly (chord and every strum) earns a groove bonus.
    for (const b of this.bars) {
      if (b.settled || this.t < b.t0 + this.beat) continue
      b.settled = true
      if (b.answerHit && b.hit >= b.arrows && this.bossHp > 0) {
        this.bossHp = Math.max(0, this.bossHp - 1)
        this.score += 250
        this.floater(RING_X + 40, LANE_Y + 100, this.s.groove, '#c98a2b', 26)
        this.sound.perfect()
      }
    }
    this.backing(quarter)
    this.notes = this.notes.filter((n) => !n.done || this.t < n.tHit + 1)
    if (this.bossHp <= 0 && this.phase === 'boss') {
      this.setPhase('won')
      this.notes = []
      this.sound.win()
      for (let i = 0; i < 4; i += 1) this.splatAt(BOSS_X + (Math.random() - 0.5) * 120, GROUND - 90 + (Math.random() - 0.5) * 80, INK_BLACK, 16)
    }
  }

  /** The little band: count-in ticks, then kick, hi-hat and a bass note on the chord of the bar. */
  private backing(quarter: number) {
    const q = Math.floor((this.t - this.firstHit) / quarter)
    while (this.lastQ < q) {
      this.lastQ += 1
      const n = ((this.lastQ % 4) + 4) % 4
      if (this.lastQ < 0) {
        this.sound.tick(n === 0)
        continue
      }
      this.sound.hat(n === 0)
      if (n === 0 || n === 2) this.sound.kick()
      const bar = this.bars[Math.floor(this.lastQ / 4)]
      if (bar && (n === 0 || n === 2)) this.sound.bass(bar.chord, n === 0 ? 0.34 : 0.22)
    }
  }

  private chordBossResolve(chord: ChordName, source: Source) {
    const tPlay = this.t - (source === 'mic' ? 0.15 : 0)
    const note = this.notes
      .filter((n) => n.kind === 'chord' && !n.ghost && !n.done && Math.abs(tPlay - n.tHit) <= this.window)
      .sort((a, b) => Math.abs(tPlay - a.tHit) - Math.abs(tPlay - b.tHit))[0]
    if (!note) return false
    if (note.chord !== chord) {
      this.combo = 0
      this.floater(RING_X, LANE_Y - 50, this.s.wrong, '#a3243b', 22)
      this.sound.miss()
      return false
    }
    note.done = true
    const bar = this.bars[note.bar]
    if (bar) bar.answerHit = true
    const perfect = Math.abs(tPlay - note.tHit) <= (this.slow ? 0.15 : 0.11)
    const deceptive = !!bar?.deceptive
    this.bossHp = Math.max(0, this.bossHp - (perfect ? 2 : 1) - (deceptive ? 1 : 0))
    this.gain(perfect ? 300 : 150)
    this.bossHurt = 0.3
    this.slashTo(BOSS_X - 40, GROUND - 110, INK[chord])
    this.splatAt(BOSS_X - 50, GROUND - 110, INK[chord], perfect ? 14 : 8)
    this.floater(RING_X, LANE_Y - 52, perfect ? this.s.perfect : this.s.good, perfect ? '#c98a2b' : INK_BLACK, perfect ? 28 : 22)
    if (deceptive) this.floater(RING_X + 20, LANE_Y - 96, this.s.deceptive, '#7b3f61', 30)
    if (roleOf(chord).role === 'tonic') this.sound.resolve(chord)
    else this.sound.hit()
    if (perfect) this.sound.perfect()
    return true
  }

  private spawn() {
    const st = this.stage
    const pick = () => st.chords[Math.floor(Math.random() * st.chords.length)]
    let chords: ChordName[]
    if (st.patterns?.length) {
      chords = [...st.patterns[Math.floor(Math.random() * st.patterns.length)]]
    } else {
      const first = pick()
      chords = [first]
      if (st.chords.length > 1 && Math.random() < st.twin) {
        let second = pick()
        while (second === first) second = pick()
        chords.push(second)
      }
    }
    const runner = chords.length === 1 && Math.random() < 0.22
    this.enemies.push({
      id: this.nextId++,
      x: W + 40,
      speed: st.speed * this.speedK * (runner ? 1.45 : 1) * (0.92 + Math.random() * 0.16),
      chords,
      idx: 0,
      r: runner ? 22 : chords.length > 2 ? 42 : chords.length > 1 ? 36 : 30,
      flash: 0,
    })
  }

  private hurt() {
    this.hearts -= 1
    this.heroHurt = 0.6
    this.shake = 12
    this.combo = 0
    this.sound.hurt()
    if (this.hearts <= 0) {
      this.hearts = 0
      this.enemies = []
      this.notes = []
      this.setPhase('lost')
    }
  }

  // ------------------------------------------------------------------ player input

  /** A chord came in from any input. Returns whether it landed. */
  onChord(chord: ChordName, source: Source): boolean {
    if (this.phase === 'march') return this.chordMarch(chord)
    if (this.phase === 'boss') return this.stage.mode === 'resolve' ? this.chordBossResolve(chord, source) : this.chordBoss(chord, source)
    return false
  }

  /** A strum came in (a key press with a direction, or a mic / MIDI attack without one). */
  onStrum(dir: StrumDir, source: Source): boolean {
    if (this.phase !== 'boss' || this.stage.mode !== 'resolve') return false
    const tPlay = this.t - (source === 'mic' ? 0.15 : 0)
    const reach = this.slow ? 0.3 : 0.2
    const n = this.notes
      .filter((o) => o.kind === 'arrow' && !o.ghost && !o.done && Math.abs(tPlay - o.tHit) <= reach)
      .sort((a, b) => Math.abs(tPlay - a.tHit) - Math.abs(tPlay - b.tHit))[0]
    if (!n) return false
    if (dir !== 'any' && n.dir !== dir) return false
    n.done = true
    const bar = this.bars[n.bar]
    if (bar) bar.hit += 1
    this.score += 30 + Math.min(this.combo, 20) * 2
    this.sound.hat(true)
    this.sound.strum(n.chord, { up: n.dir === 'U', gain: 0.16 })
    this.floater(RING_X, LANE_Y + (n.dir === 'U' ? 62 : -62), n.dir === 'U' ? '↑' : '↓', '#c98a2b', 22)
    return true
  }

  private gain(base: number) {
    this.combo += 1
    this.maxCombo = Math.max(this.maxCombo, this.combo)
    this.score += Math.round(base * (1 + Math.min(this.combo, 30) * 0.1))
  }

  private chordMarch(chord: ChordName) {
    const targets = this.enemies.filter((e) => e.chords[e.idx] === chord && e.x < W - 10).sort((a, b) => a.x - b.x)
    const e = targets[0]
    if (!e) {
      this.combo = 0
      this.floater(HERO_X + 40, GROUND - 130, '✗', '#a3243b', 30)
      this.sound.miss()
      return false
    }
    const cy = GROUND - (e.r + 6) * MOB_K
    this.slashTo(e.x, cy, INK[chord])
    e.idx += 1
    if (e.idx >= e.chords.length) {
      this.enemies = this.enemies.filter((o) => o !== e)
      this.kills += 1
      this.gain(100)
      this.splatAt(e.x, cy, INK_BLACK, 14)
      this.splatAt(e.x, cy, INK[chord], 6)
      this.sound.hit()
    } else {
      e.flash = 0.3
      this.gain(50)
    }
    this.floater(e.x, cy - (e.r + 60) * MOB_K, chord, INK[chord], chord.length > 3 ? 20 : 26)
    if (this.stage.mode === 'resolve') this.harmony(chord)
    return true
  }

  /** Tension and release: lead chords store tension, a tonic chord turns it into a blast across the field. */
  private harmony(chord: ChordName) {
    this.history.push(chord)
    if (this.history.length > 4) this.history.shift()
    const { role, tension } = roleOf(chord)
    if (role === 'lead') {
      this.tension = Math.min(100, this.tension + tension)
      this.sound.tense(this.tension)
      if (this.tension >= 100) {
        this.tension = 0
        this.floater(W / 2, 170, this.s.snapped, '#a3243b', 40)
        this.shake = 16
        this.hurt()
      }
    } else if (role === 'tonic' && this.tension > 0) {
      const h = this.history
      const full = h.length >= 3 && h[h.length - 3] === 'Dm7' && h[h.length - 2] === 'G7'
      const afterDominant = h[h.length - 2] === 'G7'
      const mult = full ? 2 : afterDominant ? 1.4 : 1
      const power = this.tension * mult
      this.tension = 0
      const reach = 170 + power * 9
      const gone = this.enemies.filter((e) => e.x < HERO_X + reach)
      this.enemies = this.enemies.filter((e) => e.x >= HERO_X + reach)
      for (const e of gone) {
        this.kills += 1
        this.splatAt(e.x, GROUND - (e.r + 6) * MOB_K, INK_BLACK, 12)
        this.splatAt(e.x, GROUND - (e.r + 6) * MOB_K, INK[chord], 5)
      }
      this.score += Math.round(power * 12 * (1 + Math.min(this.combo, 30) * 0.05))
      this.floater(W / 2, 170, full ? `${this.s.resolved}  ii–V–I` : this.s.resolved, '#c98a2b', full ? 48 : 40)
      for (let i = 0; i < 3; i += 1) this.slashes.push({ x1: HERO_X + 50, y1: GROUND - 90, x2: Math.min(W - 20, HERO_X + reach), y2: GROUND - 40 - i * 55, color: INK[chord], life: 0.5 })
      this.shake = 14
      this.sound.resolve(chord)
    }
  }

  private chordBoss(chord: ChordName, source: Source) {
    // The mic needs a few frames to agree on a chord, so its timing is pulled back a little.
    const tPlay = this.t - (source === 'mic' ? 0.15 : 0)
    const near = this.notes.filter((n) => !n.done && Math.abs(tPlay - n.tHit) <= this.window)
    if (!near.length) return false
    const match = near.filter((n) => n.chord === chord).sort((a, b) => Math.abs(tPlay - a.tHit) - Math.abs(tPlay - b.tHit))[0]
    if (!match) {
      this.combo = 0
      this.floater(RING_X, LANE_Y - 50, this.s.wrong, '#a3243b', 22)
      this.sound.miss()
      return false
    }
    match.done = true
    const perfect = Math.abs(tPlay - match.tHit) <= (this.slow ? 0.15 : 0.11)
    this.bossHp = Math.max(0, this.bossHp - (perfect ? 2 : 1))
    this.gain(perfect ? 300 : 150)
    this.bossHurt = 0.3
    this.slashTo(BOSS_X - 40, GROUND - 110, INK[chord])
    this.splatAt(BOSS_X - 50, GROUND - 110, INK[chord], perfect ? 12 : 7)
    this.floater(RING_X, LANE_Y - 52, perfect ? this.s.perfect : this.s.good, perfect ? '#c98a2b' : INK_BLACK, perfect ? 28 : 22)
    if (perfect) this.sound.perfect()
    this.sound.hit()
    return true
  }

  // ------------------------------------------------------------------ effects

  private slashTo(x: number, y: number, color: string) {
    this.slashes.push({ x1: HERO_X + 40 * HERO_K, y1: GROUND - 80 * HERO_K, x2: x, y2: y, color, life: 0.35 })
    this.heroDash = 0.25
    this.sound.slash()
  }

  private splatAt(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2
      const v = 120 + Math.random() * 260
      const max = 0.6 + Math.random() * 0.6
      this.splats.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, r: 2 + Math.random() * 5, color, life: max, max })
    }
    this.stains.push({ id: this.nextId++, x: x + (Math.random() - 0.5) * 20, y: GROUND + 4 + Math.random() * 10, r: 12 + Math.random() * 16, color })
    if (this.stains.length > 28) this.stains.shift()
  }

  private floater(x: number, y: number, text: string, color: string, size: number) {
    this.floaters.push({ x, y, text, color, size, life: 0.9 })
  }

  // ------------------------------------------------------------------ drawing

  render(sk: Sketch) {
    const ctx = sk.ctx
    ctx.clearRect(0, 0, W, H)
    ctx.save()
    if (this.shake > 0) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake)

    this.drawBackdrop(sk)
    sk.seed(1).line(-10, GROUND, W + 10, GROUND + 2, { width: 2.6, color: '#4a3f35', rough: 2 })
    for (let i = 0; i < 16; i += 1) {
      const x = (i * 67 + 23) % W
      sk.seed(20 + i)
      sk.line(x, GROUND, x - 5, GROUND - 9, { width: 1.4, color: '#5d6b45', passes: 1 })
      sk.line(x + 3, GROUND, x + 6, GROUND - 11, { width: 1.4, color: '#5d6b45', passes: 1 })
    }
    for (const st of this.stains) sk.seed(st.id, true).wash(st.x, st.y, st.r, st.color, 0.2, st.r * 0.32, 0.2)

    if (this.phase === 'boss' || this.phase === 'bossIntro') this.drawLane(sk)
    if (this.phase === 'boss' && this.stage.mode === 'resolve') this.drawPhraseCaption(sk)
    for (const e of this.enemies) this.drawEnemy(sk, e)
    if (this.phase === 'bossIntro' || this.phase === 'boss' || (this.phase === 'won' && this.phaseT < 1.2) || (this.phase === 'lost' && this.bossX < W)) this.drawBoss(sk)
    if (this.phase === 'boss') for (const n of this.notes) this.drawNote(sk, n)
    this.drawHero(sk)

    for (const sl of this.slashes) {
      const k = sl.life / 0.35
      const cx = (sl.x1 + sl.x2) / 2
      const cy = Math.min(sl.y1, sl.y2) - 60
      ctx.save()
      ctx.lineCap = 'round'
      ctx.globalAlpha = k
      ctx.strokeStyle = sl.color
      ctx.lineWidth = 9 * k + 1
      ctx.beginPath()
      ctx.moveTo(sl.x1, sl.y1)
      ctx.quadraticCurveTo(cx, cy, sl.x2, sl.y2)
      ctx.stroke()
      ctx.strokeStyle = '#fffaf0'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(sl.x1 + 4, sl.y1 - 3)
      ctx.quadraticCurveTo(cx, cy - 4, sl.x2, sl.y2 - 3)
      ctx.stroke()
      ctx.restore()
    }
    for (const p of this.splats) {
      ctx.save()
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.4) * 0.85
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    for (const f of this.floaters) {
      sk.seed(7).text(f.text, f.x, f.y - (0.9 - f.life) * 40, { size: f.size, color: f.color, alpha: Math.min(1, f.life * 2.5), weight: '700' })
    }
    if (this.stage.mode === 'resolve' && (this.phase === 'march' || this.phase === 'intro')) this.drawTension(sk)
    this.drawBanners(sk)
    ctx.restore()
  }

  private drawBanners(sk: Sketch) {
    const name = this.stage.name[this.lang]
    const idx = this.stageNumber
    if (this.phase === 'intro' || (this.phase === 'march' && this.phaseT < 0.6)) {
      const a = this.phase === 'intro' ? Math.min(1, this.phaseT * 2) : 1 - this.phaseT / 0.6
      sk.seed(3).text(this.s.stage.replace('{n}', String(idx)), W / 2, 190, { size: 26, color: PENCIL, alpha: a })
      sk.seed(4).text(name, W / 2, 240, { size: 64, alpha: a, weight: '700' })
      sk.seed(5).line(W / 2 - 110, 280, W / 2 + 110, 278, { color: '#c8553d', width: 3, alpha: a })
    }
    if (this.phase === 'bossIntro') {
      const a = Math.min(1, this.phaseT * 1.5) * (this.phaseT > 2.1 ? Math.max(0, 1 - (this.phaseT - 2.1) * 2) : 1)
      sk.seed(6).text(`${this.stage.boss.name[this.lang]} ${this.s.bossComing}`, W / 2, 150, { size: 46, alpha: a, weight: '700', color: '#a3243b' })
    }
    if (this.phase === 'boss' || this.phase === 'bossIntro') {
      const w = 320
      const x = W / 2 - w / 2
      const y = 30
      sk.seed(8).text(this.stage.boss.name[this.lang], W / 2, y - 2, { size: 18, color: INK_BLACK })
      const ctx = sk.ctx
      ctx.save()
      ctx.fillStyle = '#a3243b'
      ctx.globalAlpha = 0.55
      ctx.fillRect(x + 2, y + 14, (w - 4) * (this.bossHp / this.stage.boss.hp), 12)
      ctx.restore()
      sk.seed(9).rect(x, y + 12, w, 16, { width: 1.8 })
    }
  }

  stageNumber = 1

  private drawBackdrop(sk: Sketch) {
    const ctx = sk.ctx
    const t = this.t
    const soft = { color: PENCIL, width: 1.6, alpha: 0.55 }
    // drifting clouds
    for (let i = 0; i < 3; i += 1) {
      const x = ((t * (6 + i * 3) + i * 380) % (W + 240)) - 120
      const y = 70 + i * 34
      sk.seed(100 + i)
      sk.circle(x, y, 26, { ...soft, ry: 14 })
      sk.circle(x + 30, y - 6, 22, { ...soft, ry: 13 })
      sk.circle(x + 56, y + 2, 18, { ...soft, ry: 10 })
    }
    switch (this.stage.theme) {
      case 'bamboo':
        for (let i = 0; i < 8; i += 1) {
          const x = 40 + i * 128 + (i % 2) * 26
          sk.seed(200 + i)
          sk.line(x, GROUND, x + 6, 20, soft)
          sk.line(x + 12, GROUND, x + 18, 20, soft)
          for (let y = GROUND - 70; y > 40; y -= 74) {
            sk.line(x - 2, y, x + 20, y - 2, soft)
            if ((y + i) % 3 === 0) {
              sk.line(x + 18, y - 2, x + 56, y - 22, { ...soft, color: '#7f8f5e' })
              sk.line(x + 18, y - 2, x + 50, y + 6, { ...soft, color: '#7f8f5e' })
            }
          }
        }
        break
      case 'river':
        sk.seed(210).line(0, 250, 300, 205, soft)
        sk.seed(211).line(300, 205, 640, 240, soft)
        sk.seed(212).line(640, 240, W, 200, soft)
        for (let row = 0; row < 4; row += 1) {
          const y = GROUND - 26 - row * 22
          for (let x = (row * 37) % 90; x < W; x += 90) {
            sk.seed(220 + row * 20 + x)
            sk.line(x, y, x + 22, y - 5, { ...soft, color: '#7c98a8' })
            sk.line(x + 22, y - 5, x + 44, y, { ...soft, color: '#7c98a8' })
          }
        }
        sk.seed(240).poly([[560, 330], [700, 330], [680, 352], [580, 352]], true, soft)
        sk.seed(241).line(630, 330, 640, 260, soft)
        sk.seed(242).poly([[640, 262], [690, 300], [636, 306]], true, soft)
        break
      case 'temple':
        sk.seed(250).poly([[-20, GROUND], [200, 150], [420, GROUND]], false, soft)
        sk.seed(251).poly([[300, GROUND], [560, 110], [820, GROUND]], false, soft)
        sk.seed(252).poly([[700, GROUND], [880, 190], [1000, GROUND]], false, soft)
        for (let i = 0; i < 4; i += 1) {
          const y = 220 + i * 46
          const w = 50 + i * 14
          sk.seed(260 + i)
          sk.poly([[640 - w, y + 18], [640, y - 6], [640 + w, y + 18]], false, { ...soft, color: '#8a5a44' })
          sk.rect(640 - w * 0.6, y + 18, w * 1.2, 26, soft)
        }
        break
      case 'market':
        for (let i = 0; i < 4; i += 1) {
          sk.seed(270 + i).rect(60 + i * 230, GROUND - 120, 150, 120, soft)
          sk.seed(275 + i).poly([[45 + i * 230, GROUND - 120], [135 + i * 230, GROUND - 160], [225 + i * 230, GROUND - 120]], false, soft)
        }
        ctx.save()
        sk.seed(280)
        ctx.strokeStyle = PENCIL
        ctx.globalAlpha = 0.5
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(0, 90)
        ctx.quadraticCurveTo(W / 2, 170, W, 90)
        ctx.stroke()
        ctx.restore()
        for (let i = 0; i < 7; i += 1) {
          const x = 70 + i * 135
          const y = 90 + 80 * (1 - ((x / W) * 2 - 1) ** 2) * 0.5 + 34
          sk.seed(290 + i)
          sk.line(x, y - 34, x, y - 18, soft)
          sk.wash(x, y, 16, '#c8553d', 0.3 + 0.08 * Math.sin(t * 3 + i), 20)
          sk.circle(x, y, 16, { ...soft, ry: 20, color: '#a3243b' })
        }
        break
      case 'tower': {
        const top = GROUND - 150
        sk.seed(300).line(0, top, W, top - 4, soft)
        for (let x = 10; x < W; x += 64) {
          sk.seed(310 + x)
          sk.rect(x, top - 24, 34, 24, soft)
        }
        sk.seed(305).poly([[560, GROUND], [560, GROUND - 90], [600, GROUND - 120], [640, GROUND - 90], [640, GROUND]], false, soft)
        sk.seed(306).poly([[470, top - 24], [600, top - 110], [730, top - 24]], false, { ...soft, color: '#8a5a44' })
        sk.seed(307).line(350, top - 24, 350, top - 120, soft)
        sk.seed(308).poly([[350, top - 120], [410 + Math.sin(t * 3) * 8, top - 106], [350, top - 92]], true, { ...soft, color: '#c8553d' })
        break
      }
    }
  }

  private drawLane(sk: Sketch) {
    const ctx = sk.ctx
    ctx.save()
    ctx.strokeStyle = PENCIL
    ctx.globalAlpha = 0.6
    ctx.lineWidth = 2
    ctx.setLineDash([10, 12])
    ctx.beginPath()
    ctx.moveTo(RING_X + 36, LANE_Y)
    ctx.lineTo(this.bossX - 80, LANE_Y)
    ctx.stroke()
    ctx.restore()
    let pulse = 0
    if (this.phase === 'boss') {
      const ph = (((this.t - this.firstHit) / this.beat) % 1 + 1) % 1
      pulse = Math.exp(-ph * 7)
    }
    sk.seed(400)
    sk.wash(RING_X, LANE_Y, 36, '#c98a2b', 0.12 + pulse * 0.25)
    sk.circle(RING_X, LANE_Y, 34 * (1 + pulse * 0.14), { width: 3 })
    sk.circle(RING_X, LANE_Y, 24, { width: 1.4, alpha: 0.5 })
  }

  private drawNote(sk: Sketch, n: Note) {
    if (n.done) return
    const x = RING_X + ((n.tHit - this.t) / this.travel) * (this.bossX - 80 - RING_X)
    if (x > this.bossX - 70) return
    sk.seed(n.id)
    if (n.kind === 'arrow') {
      const y = LANE_Y + (n.dir === 'U' ? 28 : -28)
      const color = n.ghost ? PENCIL : INK_BLACK
      if (!n.ghost) sk.wash(x, y, 13, '#c98a2b', 0.3)
      sk.circle(x, y, 13, { color, width: 2, passes: 1 })
      sk.text(n.dir === 'U' ? '↑' : '↓', x, y + 1, { size: 17, color, weight: '700' })
      return
    }
    const size = n.chord.length > 3 ? 17 : 24
    if (n.ghost) {
      sk.circle(x, LANE_Y, 26, { color: PENCIL, width: 2.2 })
      sk.text(n.chord, x, LANE_Y + 1, { size, color: PENCIL, weight: '700' })
    } else if (this.stage.mode === 'resolve') {
      sk.wash(x, LANE_Y, 28, '#c98a2b', 0.4)
      sk.circle(x, LANE_Y, 28, { color: '#c98a2b', width: 3 })
      sk.text('？', x, LANE_Y + 1, { size: 30, color: '#8a5a1a', weight: '700' })
    } else {
      sk.wash(x, LANE_Y, 26, INK[n.chord], 0.32)
      sk.circle(x, LANE_Y, 26, { color: INK[n.chord], width: 2.6 })
      sk.text(n.chord, x, LANE_Y + 1, { size, color: INK[n.chord], weight: '700' })
    }
  }

  /** Under the lane: what the boss is playing now, with Roman numerals, and a question mark for the answer. */
  private drawPhraseCaption(sk: Sketch) {
    const cur = [...this.bars].reverse().find((b) => b.t0 - 0.4 <= this.t)
    if (!cur) return
    const names = [...cur.setup.map((c) => c as string), '？']
    const romans = [...cur.setup.map((c) => ROMAN[c] ?? ''), '']
    sk.seed(55).text(names.join('  →  '), W / 2 + 30, 196, { size: 24, color: INK_BLACK, weight: '700' })
    sk.seed(56).text(romans.join('  →  '), W / 2 + 30, 224, { size: 18, color: PENCIL })
  }

  /** The tension meter: lead chords fill it, a tonic chord empties it as a blast. */
  private drawTension(sk: Sketch) {
    const ctx = sk.ctx
    const x = W - 56
    const top = 110
    const h = 250
    const k = this.tension / 100
    if (k > 0) {
      ctx.save()
      ctx.fillStyle = INK_BLACK
      ctx.globalAlpha = k * 0.12
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }
    ctx.save()
    ctx.fillStyle = k > 0.7 ? '#a3243b' : '#7b3f61'
    ctx.globalAlpha = 0.55
    ctx.fillRect(x + 2, top + h * (1 - k), 22, h * k)
    ctx.restore()
    sk.seed(60).rect(x, top, 26, h, { width: 2.2 })
    for (let i = 1; i < 4; i += 1) sk.seed(61 + i).line(x, top + (h * i) / 4, x + 8, top + (h * i) / 4, { width: 1.2, passes: 1 })
    const pulse = k > 0.7 ? 1 + Math.sin(this.t * 14) * 0.08 : 1
    sk.seed(65).text(this.s.tension, x + 13, top - 16, { size: 18 * pulse, color: k > 0.7 ? '#a3243b' : INK_BLACK, weight: '700' })
  }

  private drawHero(sk: Sketch) {
    const dash = this.heroDash > 0 ? Math.sin((this.heroDash / 0.25) * Math.PI) : 0
    const x = HERO_X + dash * 30
    const bob = Math.sin(this.t * 3) * 2
    const ink = this.heroHurt > 0 && Math.floor(this.t * 20) % 2 === 0 ? '#a3243b' : INK_BLACK
    const hipY = GROUND - 48 + bob
    const neckY = GROUND - 94 + bob
    const ctx = sk.ctx
    ctx.save()
    ctx.translate(HERO_X, GROUND)
    ctx.scale(HERO_K, HERO_K)
    ctx.translate(-HERO_X, -GROUND)
    sk.seed(901)
    sk.line(x, hipY, x - 15, GROUND, { width: 3, color: ink })
    sk.line(x, hipY, x + 13, GROUND, { width: 3, color: ink })
    sk.line(x, hipY, x + 2, neckY, { width: 3, color: ink })
    sk.wash(x + 3, neckY - 17, 13, '#f1e3c8', 0.7)
    sk.circle(x + 3, neckY - 17, 14, { width: 2.5, color: ink })
    sk.line(x - 10, neckY - 22, x + 16, neckY - 24, { color: '#c8553d', width: 3 })
    sk.line(x - 10, neckY - 22, x - 28, neckY - 15 + Math.sin(this.t * 7) * 4, { color: '#c8553d', width: 2.2 })
    sk.circle(x + 9, neckY - 18, 1.4, { width: 2, color: ink })
    sk.line(x + 1, neckY + 8, x + 16, neckY + 32, { width: 2.5, color: ink })
    // the guitar-blade: a small guitar body whose neck is a sword
    const tipX = x + (dash > 0 ? 116 : 92)
    const tipY = hipY - (dash > 0 ? 40 : 82)
    sk.wash(x + 22, hipY - 14, 16, '#b07a45', 0.6, 12)
    sk.circle(x + 22, hipY - 14, 16, { ry: 12, width: 2, color: ink })
    sk.circle(x + 24, hipY - 15, 4, { width: 1.4, color: ink })
    sk.line(x + 34, hipY - 22, tipX, tipY, { width: 4.2, color: '#6f7d86' })
    sk.line(x + 36, hipY - 25, tipX - 2, tipY - 2, { width: 1, color: '#e4ecef', passes: 1 })
    sk.line(x + 2, neckY + 8, x + 30, hipY - 20, { width: 2.5, color: ink })
    ctx.restore()
  }

  private drawEnemy(sk: Sketch, e: Enemy) {
    const r = e.r
    const step = Math.sin(this.t * 9 * (e.speed / 50) + e.id)
    const cy = GROUND - r - 6 - Math.abs(step) * 3
    const ctx = sk.ctx
    ctx.save()
    ctx.translate(e.x, GROUND)
    ctx.scale(MOB_K, MOB_K)
    ctx.translate(-e.x, -GROUND)
    sk.seed(e.id)
    sk.line(e.x - r * 0.35, cy + r * 0.8, e.x - r * 0.35 + step * 6, GROUND, { width: 2.6 })
    sk.line(e.x + r * 0.3, cy + r * 0.8, e.x + r * 0.3 - step * 6, GROUND, { width: 2.6 })
    sk.wash(e.x, cy, r, INK_BLACK, 0.8, r * 0.92, 0.14)
    sk.hatch(e.x, cy, r, INK_BLACK, 5, -0.9, r * 0.92)
    sk.circle(e.x, cy, r, { width: 2.2, lumpy: 0.12, ry: r * 0.92 })
    if (e.flash > 0) sk.circle(e.x, cy, r + 4, { width: 4, color: '#fffaf0', alpha: e.flash / 0.3 })
    for (const [ex, ey] of [[-0.42, -0.2], [-0.04, -0.24]]) {
      ctx.save()
      ctx.fillStyle = '#fffaf0'
      ctx.beginPath()
      ctx.arc(e.x + ex * r, cy + ey * r, r * 0.17, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = INK_BLACK
      ctx.beginPath()
      ctx.arc(e.x + ex * r - r * 0.06, cy + ey * r, r * 0.08, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    // chord tag on a string: one slot per chord, wide enough for names like Cmaj7
    const slot = (c: ChordName) => Math.max(46, c.length * 13 + 16)
    const widths = e.chords.map(slot)
    const gapW = 14
    const tw = widths.reduce((a, b) => a + b, 0) + gapW * (e.chords.length - 1)
    const tagY = cy - r - 50
    sk.line(e.x, cy - r * 0.85, e.x + 2, tagY + 34, { width: 1.2, passes: 1 })
    sk.card(e.x - tw / 2, tagY, tw, 34)
    let cursor = e.x - tw / 2
    e.chords.forEach((c, i) => {
      const cx = cursor + widths[i] / 2
      const done = i < e.idx
      sk.text(c, cx, tagY + 18, { size: c.length > 3 ? 19 : 24, color: done ? PENCIL : INK[c], weight: '700' })
      if (done) sk.line(cx - widths[i] / 2 + 6, tagY + 19, cx + widths[i] / 2 - 6, tagY + 16, { width: 2, color: '#a3243b', passes: 1 })
      if (i < e.chords.length - 1) sk.text('›', cursor + widths[i] + gapW / 2, tagY + 17, { size: 18, color: PENCIL })
      cursor += widths[i] + gapW
    })
    ctx.restore()
  }

  private drawBoss(sk: Sketch) {
    const lunge = this.bossLunge > 0 ? Math.sin((this.bossLunge / 0.45) * Math.PI) * 70 : 0
    const x = this.bossX - lunge
    const R = 92
    const cy = GROUND - R - 6 + Math.sin(this.t * 2) * 4
    sk.seed(777)
    for (const dx of [-50, -10, 34]) sk.line(x + dx, cy + R * 0.7, x + dx - 6, GROUND, { width: 5 })
    sk.poly([[x - 50, cy - R * 0.72], [x - 70, cy - R * 1.25], [x - 24, cy - R * 0.9]], false, { width: 3 })
    sk.poly([[x + 22, cy - R * 0.92], [x + 40, cy - R * 1.32], [x + 56, cy - R * 0.7]], false, { width: 3 })
    sk.wash(x, cy, R, INK_BLACK, 0.85, R * 0.9, 0.16)
    sk.hatch(x, cy, R, INK_BLACK, 6, -0.8, R * 0.9, 1.4)
    sk.circle(x, cy, R, { width: 3, lumpy: 0.14, ry: R * 0.9 })
    if (this.bossHurt > 0) sk.circle(x, cy, R + 6, { width: 6, color: '#fffaf0', alpha: this.bossHurt / 0.3 })
    const ctx = sk.ctx
    for (const ex of [-42, 2]) {
      ctx.save()
      ctx.fillStyle = '#fffaf0'
      ctx.beginPath()
      ctx.ellipse(x + ex, cy - 22, 14, 10, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#a3243b'
      ctx.beginPath()
      ctx.arc(x + ex - 5, cy - 21, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      sk.line(x + ex - 16, cy - 42 + (ex < 0 ? -6 : 4), x + ex + 14, cy - 36 + (ex < 0 ? 4 : -6), { width: 3.5 })
    }
    const teeth: Array<[number, number]> = []
    for (let i = 0; i <= 8; i += 1) teeth.push([x - 60 + i * 12, cy + 26 + (i % 2 ? 12 : 0)])
    ctx.save()
    ctx.fillStyle = '#fffaf0'
    ctx.beginPath()
    teeth.forEach(([tx, ty], i) => (i ? ctx.lineTo(tx, ty) : ctx.moveTo(tx, ty)))
    ctx.lineTo(x + 36, cy + 52)
    ctx.lineTo(x - 60, cy + 52)
    ctx.closePath()
    ctx.globalAlpha = 0.9
    ctx.fill()
    ctx.restore()
  }
}
