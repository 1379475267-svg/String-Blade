import { Sound } from '../audio/sound'
import { Sketch } from '../draw/sketch'
import { Game, H, type Source, type StrumDir, W } from '../game/game'
import { STAGES } from '../game/stages'
import { defaultLang, type Lang, STRINGS, type Strings } from '../i18n'
import { Mic } from '../input/mic'
import { Midi } from '../input/midi'
import { ALL_CHORDS, CHORDS, type ChordName, INK } from '../music/chords'
import { drawChart } from './chart'

type Screen = 'title' | 'stages' | 'game' | 'practice'
type Save = {
  unlocked: number
  best: Record<string, { score: number; stars: number }>
  slow: boolean
  lang?: Lang
  muted?: boolean
  profiles?: Partial<Record<ChordName, number[]>>
}

const SAVE_KEY = 'stringblade-v2'
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

const loadSave = (): Save => {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as Partial<Save>
    return { unlocked: raw.unlocked ?? 1, best: raw.best ?? {}, slow: raw.slow ?? false, lang: raw.lang, muted: raw.muted, profiles: raw.profiles }
  } catch {
    return { unlocked: 1, best: {}, slow: false }
  }
}

export class App {
  private readonly root: HTMLElement
  private readonly sound = new Sound()
  private readonly mic = new Mic()
  private readonly midi = new Midi()
  private save: Save = loadSave()
  private lang: Lang
  private screen: Screen = 'title'
  private game: Game | null = null
  private stageIndex = 0
  private paused = false
  private ended = false
  private sk: Sketch | null = null
  private last = performance.now()
  private hudKey = ''
  private practiceKey = ''
  /** Attract-mode game that plays itself on the title page. */
  private demo: { game: Game; sk: Sketch } | null = null
  private readonly quiet = Object.assign(new Sound(), { muted: true })

  constructor(root: HTMLElement) {
    this.root = root
    this.lang = this.save.lang ?? defaultLang()
    this.sound.muted = !!this.save.muted
    this.mic.importProfiles(this.save.profiles)
    this.mic.onChord = (c) => this.chord(c, 'mic')
    this.midi.onChord = (c) => this.chord(c, 'midi')
    this.mic.onStrum = () => this.strum('any', 'mic')
    this.midi.onStrum = () => this.strum('any', 'midi')
    root.addEventListener('click', (e) => this.click(e))
    window.addEventListener('keydown', (e) => this.key(e))
    this.show('title')
    requestAnimationFrame((t) => this.frame(t))
  }

  private get s(): Strings {
    return STRINGS[this.lang]
  }

  private persist() {
    this.save.lang = this.lang
    this.save.muted = this.sound.muted
    this.save.profiles = this.mic.exportProfiles()
    localStorage.setItem(SAVE_KEY, JSON.stringify(this.save))
  }

  // ------------------------------------------------------------------ input routing

  private strum(dir: StrumDir, source: Source) {
    if (this.screen === 'game' && this.game && !this.paused) this.game.onStrum(dir, source)
  }

  private chord(chord: ChordName, source: Source) {
    if (source !== 'mic') this.sound.strum(chord)
    if (this.screen === 'game' && this.game && !this.paused) {
      const ok = this.game.onChord(chord, source)
      this.flash(`[data-chord="${chord}"]`, ok ? 'hit' : 'nope')
    } else if (this.screen === 'practice') {
      this.flash(`[data-card="${chord}"]`, 'hit')
    }
  }

  private flash(selector: string, cls: string) {
    const el = this.root.querySelector<HTMLElement>(selector)
    if (!el) return
    el.classList.remove('hit', 'nope')
    void el.offsetWidth
    el.classList.add(cls)
  }

  private key(e: KeyboardEvent) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const target = e.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
    if (e.key === 'Escape' && this.screen === 'game') {
      this.togglePause()
      return
    }
    if (this.screen === 'game' && this.game && !this.paused && (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      this.sound.unlock()
      this.strum(e.key === 'ArrowUp' ? 'U' : 'D', 'key')
      return
    }
    const n = Number(e.key)
    const pool = this.screen === 'game' ? STAGES[this.stageIndex].chords : CHORDS
    if (n >= 1 && n <= pool.length) {
      this.sound.unlock()
      this.chord(pool[n - 1], 'key')
    }
  }

  private click(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act], [data-chord], [data-stage], [data-cal]')
    if (!el) return
    this.sound.unlock()
    if (el.dataset.chord) {
      this.chord(el.dataset.chord as ChordName, 'key')
      return
    }
    if (el.dataset.stage) {
      const i = Number(el.dataset.stage)
      if (i < this.save.unlocked || STAGES[i].open) this.startStage(i)
      return
    }
    if (el.dataset.cal) {
      this.calibrate(el.dataset.cal as ChordName)
      return
    }
    switch (el.dataset.act) {
      case 'home':
        this.leaveGame()
        this.show('title')
        break
      case 'play':
        this.show('stages')
        break
      case 'practice':
        this.show('practice')
        break
      case 'back':
        this.leaveGame()
        this.show(this.screen === 'game' ? 'stages' : 'title')
        break
      case 'stages':
        this.leaveGame()
        this.show('stages')
        break
      case 'mic':
        void (this.mic.state === 'on' ? this.mic.stop() : this.mic.start()).then(() => this.renderChips())
        this.renderChips()
        break
      case 'midi':
        void this.midi.start().then(() => this.renderChips())
        this.renderChips()
        break
      case 'sound':
        this.sound.muted = !this.sound.muted
        this.persist()
        this.renderChips()
        break
      case 'lang':
        this.lang = this.lang === 'zh' ? 'en' : 'zh'
        this.persist()
        this.show(this.screen === 'game' ? 'stages' : this.screen)
        break
      case 'slow':
        this.save.slow = (el as HTMLInputElement).checked
        this.persist()
        break
      case 'pause':
        this.togglePause()
        break
      case 'restart':
        this.startStage(this.stageIndex)
        break
      case 'next':
        this.startStage(Math.min(this.stageIndex + 1, STAGES.length - 1))
        break
    }
  }

  // ------------------------------------------------------------------ screens

  private show(screen: Screen) {
    this.screen = screen
    document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en'
    document.title = this.lang === 'zh' ? '弦刃 · String Blade' : 'String Blade'
    const s = this.s
    const body =
      screen === 'title' ? this.titleHtml(s) : screen === 'stages' ? this.stagesHtml(s) : screen === 'practice' ? this.practiceHtml(s) : this.gameHtml(s)
    this.root.innerHTML = `
      <header class="top">
        <button class="logo" data-act="home"><span>弦刃</span><small>String Blade</small></button>
        <nav class="chips" id="chips"></nav>
      </header>
      <main class="screen screen-${screen}">${body}</main>`
    this.renderChips()
    this.demo = null
    if (screen === 'game') {
      this.mountCanvas()
      this.root.querySelectorAll<HTMLCanvasElement>('canvas[data-mini]').forEach((c, i) => drawChart(c, c.dataset.mini as ChordName, 80 + i, 0.62))
    }
    if (screen === 'title') this.mountDemo()
    if (screen === 'practice') {
      this.mic.candidates = ALL_CHORDS
      this.root.querySelectorAll<HTMLCanvasElement>('canvas[data-chart]').forEach((c, i) => drawChart(c, c.dataset.chart as ChordName, 40 + i))
      this.practiceKey = ''
    }
  }

  private renderChips() {
    const box = this.root.querySelector('#chips')
    if (!box) return
    const s = this.s
    const micText = { off: s.mic, asking: s.micAsk, on: s.micOn, denied: s.micDenied }[this.mic.state]
    const midiText = { off: s.midi, asking: s.micAsk, on: s.midiOn, none: s.midiNone, unsupported: s.midiNo, denied: s.midiNo }[this.midi.state]
    box.innerHTML = `
      <button class="chip ${this.mic.state === 'on' ? 'on' : ''} ${this.mic.state === 'denied' ? 'bad' : ''}" data-act="mic"><i class="dot"></i>${micText}</button>
      <button class="chip ${this.midi.state === 'on' ? 'on' : ''}" data-act="midi"><i class="dot"></i>${midiText}</button>
      <button class="chip ${this.sound.muted ? '' : 'on'}" data-act="sound">${s.sound} ${this.sound.muted ? '×' : '♪'}</button>
      <button class="chip" data-act="lang">${this.lang === 'zh' ? 'EN' : '中文'}</button>`
  }

  private titleHtml(s: Strings) {
    return `
      <section class="title-card">
        <h1 class="${this.lang === 'en' ? 'latin' : ''}">${esc(s.title)}</h1>
        <svg class="squiggle" viewBox="0 0 300 18" aria-hidden="true"><path d="M4 11 C 40 3, 70 16, 110 9 S 180 4, 220 10 S 270 15, 296 7"/></svg>
        <p class="sub">${esc(s.subtitle)}</p>
        <div class="paper demo"><canvas id="demo"></canvas></div>
        <div class="menu">
          <button class="btn big" data-act="play">${esc(s.play)}</button>
          <button class="btn" data-act="practice">${esc(s.practice)}</button>
        </div>
        <label class="check"><input type="checkbox" data-act="slow" ${this.save.slow ? 'checked' : ''}> ${esc(s.slow)}</label>
        <details class="how"><summary>${esc(s.how)}</summary><ol>${s.howText.map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>
      </section>`
  }

  private stagesHtml(s: Strings) {
    const cards = STAGES.map((st, i) => {
      const open = i < this.save.unlocked || !!st.open
      const best = this.save.best[st.id]
      const stars = best ? '★'.repeat(best.stars) + '☆'.repeat(3 - best.stars) : '☆☆☆'
      return `
        <button class="stage-card ${open ? '' : 'locked'} ${st.mode ? 'special' : ''}" data-stage="${i}" ${open ? '' : 'disabled'} style="--tilt:${(i % 2 ? 1 : -1) * 0.6}deg">
          <span class="num">${esc(s.stage.replace('{n}', String(i + 1)))}</span>
          <b>${esc(st.name[this.lang])}</b>
          <span class="chords">${st.chords.map((c) => `<i style="--ink:${INK[c]}">${c}</i>`).join('')}</span>
          <span class="stars">${open ? stars : esc(s.locked)}</span>
          ${best ? `<small>${esc(s.score)} ${best.score}</small>` : ''}
        </button>`
    }).join('')
    return `
      <section class="stages">
        <h2>${esc(s.stages)}</h2>
        <div class="stage-grid">${cards}</div>
        <button class="btn" data-act="home">${esc(s.back)}</button>
      </section>`
  }

  private practiceHtml(s: Strings) {
    const cards = ALL_CHORDS.map((c, i) => `
      <div class="chord-card" data-card="${c}" style="--ink:${INK[c]}">
        <div class="head"><b>${c}</b>${i < CHORDS.length ? `<kbd>${i + 1}</kbd>` : ''}</div>
        <canvas data-chart="${c}"></canvas>
        <button class="btn small" data-cal="${c}">${esc(this.mic.hasProfile(c) ? s.calibrated : s.calibrate)}</button>
      </div>`).join('')
    return `
      <section class="practice">
        <h2>${esc(s.practiceTitle)}</h2>
        <p class="hint">${esc(s.practiceHint)}</p>
        <div class="meter"><span>${esc(s.level)}</span><i class="bar"><em id="level"></em></i><span>${esc(s.heard)}</span><b id="heard">–</b></div>
        <div class="chord-grid">${cards}</div>
        <button class="btn" data-act="home">${esc(s.back)}</button>
      </section>`
  }

  private gameHtml(s: Strings) {
    const st = STAGES[this.stageIndex]
    const pads = st.chords
      .map((c, i) => `<button class="pad" data-chord="${c}" style="--ink:${INK[c]}"><canvas class="mini" data-mini="${c}"></canvas><b>${c}</b><kbd>${i + 1}</kbd></button>`)
      .join('')
    return `
      <section class="game">
        <div class="hud">
          <span class="hearts" id="hearts"></span>
          <span class="where"><b>${esc(st.name[this.lang])}</b> <em id="prog"></em></span>
          <span class="nums">${esc(s.score)} <b id="score">0</b> · ${esc(s.combo)} <b id="combo">0</b></span>
          <button class="btn small" data-act="pause">${esc(s.pause)}</button>
        </div>
        <div class="paper"><canvas id="stage"></canvas><div class="overlay" id="overlay" hidden></div></div>
        <div class="pads">${pads}</div>
        ${st.mode ? `<p class="hint tip">${esc(s.resolveHint)}</p><p class="hint tip">${esc(s.resolveBoss)}</p>` : ''}
        <p class="hint" id="heardline"></p>
      </section>`
  }

  private sketchFor(id: string) {
    const canvas = this.root.querySelector<HTMLCanvasElement>(`#${id}`)
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return null
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = W * dpr
    canvas.height = H * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    return new Sketch(ctx)
  }

  private mountCanvas() {
    this.sk = this.sketchFor('stage')
  }

  private mountDemo() {
    const sk = this.sketchFor('demo')
    if (!sk) return
    const game = new Game(STAGES[0], false, this.quiet, this.s, this.lang)
    game.hearts = 99
    this.demo = { game, sk }
  }

  /** The title-page demo cuts down whoever gets close; it never loses. */
  private runDemo(dt: number) {
    const d = this.demo
    if (!d) return
    const g = d.game
    g.update(dt)
    if (g.phase === 'march') {
      const e = g.nearestEnemy()
      if (e && e.x < 520 + Math.random() * 60) g.onChord(e.chords[e.idx], 'key')
    }
    if (g.phase === 'bossIntro' || g.phase === 'won') d.game = new Game(STAGES[0], false, this.quiet, this.s, this.lang)
    d.sk.frame = Math.floor(g.t * 6)
    g.render(d.sk)
  }

  // ------------------------------------------------------------------ game flow

  /** Dev only: start a stage and fast-forward it so a screenshot can be taken without playing. */
  debugStage(i: number, seconds: number, boss = false) {
    this.startStage(i)
    const g = this.game
    if (g && boss) g.skipToBoss()
    if (g) for (let t = 0; t < seconds; t += 1 / 60) g.update(1 / 60)
  }

  private startStage(i: number) {
    this.stageIndex = i
    this.paused = false
    this.ended = false
    this.hudKey = ''
    this.game = new Game(STAGES[i], this.save.slow, this.sound, this.s, this.lang)
    this.game.stageNumber = i + 1
    this.mic.candidates = STAGES[i].chords
    this.show('game')
  }

  private leaveGame() {
    this.game = null
    this.paused = false
  }

  private togglePause() {
    if (!this.game || this.ended) return
    this.paused = !this.paused
    const s = this.s
    const ov = this.root.querySelector<HTMLElement>('#overlay')
    if (!ov) return
    ov.hidden = !this.paused
    ov.innerHTML = this.paused
      ? `<div class="sheet"><h3>${esc(s.pause)}</h3>
          <button class="btn big" data-act="pause">${esc(s.resume)}</button>
          <button class="btn" data-act="restart">${esc(s.restart)}</button>
          <button class="btn" data-act="stages">${esc(s.quit)}</button></div>`
      : ''
  }

  private finish(g: Game) {
    this.ended = true
    const s = this.s
    const won = g.phase === 'won'
    const st = STAGES[this.stageIndex]
    if (won) {
      const prev = this.save.best[st.id]
      this.save.best[st.id] = { score: Math.max(prev?.score ?? 0, g.score), stars: Math.max(prev?.stars ?? 0, g.stars) }
      this.save.unlocked = Math.max(this.save.unlocked, Math.min(STAGES.length, this.stageIndex + 2))
      this.persist()
    }
    const hasNext = won && this.stageIndex < STAGES.length - 1
    const ov = this.root.querySelector<HTMLElement>('#overlay')
    if (!ov) return
    ov.hidden = false
    ov.innerHTML = `
      <div class="sheet ${won ? 'won' : 'lost'}">
        <h3>${esc(won ? s.won : s.lost)}</h3>
        ${won ? `<p class="stars">${'★'.repeat(g.stars)}${'☆'.repeat(3 - g.stars)}</p>` : ''}
        <p>${esc(s.score)} <b>${g.score}</b> · ${esc(s.maxCombo)} <b>${g.maxCombo}</b></p>
        ${hasNext ? `<button class="btn big" data-act="next">${esc(s.next)}</button>` : ''}
        <button class="btn ${hasNext ? '' : 'big'}" data-act="restart">${esc(s.retry)}</button>
        <button class="btn" data-act="stages">${esc(s.toStages)}</button>
      </div>`
  }

  private calibrate(chord: ChordName) {
    const s = this.s
    const btn = this.root.querySelector<HTMLButtonElement>(`[data-cal="${chord}"]`)
    if (this.mic.state !== 'on') {
      if (btn) btn.textContent = s.needMic
      return
    }
    if (btn) btn.textContent = s.calibrating
    this.mic.calibrate(chord, (ok) => {
      if (ok) this.persist()
      const b = this.root.querySelector<HTMLButtonElement>(`[data-cal="${chord}"]`)
      if (b) b.textContent = this.mic.hasProfile(chord) ? s.calibrated : s.calibrate
    })
  }

  // ------------------------------------------------------------------ per-frame

  private frame(now: number) {
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    if (this.mic.state === 'on') this.mic.tick(now)

    const g = this.game
    if (this.screen === 'game' && g && this.sk) {
      if (!this.paused) g.update(dt)
      this.sk.frame = Math.floor(g.t * 6)
      g.render(this.sk)
      this.updateHud(g)
      if (!this.ended && (g.phase === 'won' || g.phase === 'lost') && g.phaseTime > 1.6) this.finish(g)
    } else if (this.screen === 'practice') {
      this.updatePractice()
    } else if (this.screen === 'title') {
      this.runDemo(dt)
    }
    requestAnimationFrame((t) => this.frame(t))
  }

  private updateHud(g: Game) {
    const s = this.s
    const bossTime = g.phase === 'boss' || g.phase === 'bossIntro' || g.phase === 'won'
    const prog = bossTime ? s.boss : `${s.progress} ${Math.min(g.kills, g.stage.kills)}/${g.stage.kills}`
    const heard = this.mic.state === 'on' ? `${s.heard}: ${this.mic.current ?? '–'}` : ''
    const key = [g.hearts, g.score, g.combo, prog, heard].join('|')
    if (key === this.hudKey) return
    this.hudKey = key
    const set = (id: string, v: string) => {
      const el = this.root.querySelector(`#${id}`)
      if (el) el.textContent = v
    }
    set('hearts', '♥'.repeat(g.hearts) + '♡'.repeat(5 - g.hearts))
    set('score', String(g.score))
    set('combo', String(g.combo))
    set('prog', prog)
    set('heardline', heard)
  }

  private updatePractice() {
    const heard = this.mic.current
    const cal = this.mic.calibrating
    const level = Math.min(1, this.mic.level * 6)
    const key = `${heard}|${Math.round(level * 20)}|${cal ? Math.round(cal.progress * 10) : ''}`
    if (key === this.practiceKey) return
    this.practiceKey = key
    const bar = this.root.querySelector<HTMLElement>('#level')
    if (bar) bar.style.width = `${level * 100}%`
    const h = this.root.querySelector('#heard')
    if (h) h.textContent = heard ?? '–'
    this.root.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => el.classList.toggle('live', el.dataset.card === heard))
    if (cal) {
      const b = this.root.querySelector<HTMLButtonElement>(`[data-cal="${cal.chord}"]`)
      if (b) b.textContent = `${this.s.calibrating} ${Math.round(cal.progress * 100)}%`
    }
  }
}
