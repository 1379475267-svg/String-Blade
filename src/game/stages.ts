import type { ChordName } from '../music/chords'

export type Theme = 'bamboo' | 'river' | 'temple' | 'market' | 'tower'

/** One strum in a bar, in quarter-note beats after the bar's first beat (the bar's chord is the beat-0 downstroke). */
export type Strum = { q: number; dir: 'D' | 'U' }
/** The classic folk pattern: D  D U  U D U (beats 1, 2, 2&, 3&, 4, 4&). */
export const FOLK: Strum[] = [
  { q: 1, dir: 'D' },
  { q: 1.5, dir: 'U' },
  { q: 2.5, dir: 'U' },
  { q: 3, dir: 'D' },
  { q: 3.5, dir: 'U' },
]

/** The boss plays `setup`; the player must play `answer` (the chord that makes it sound finished). */
export type Phrase = { setup: ChordName[]; answer: ChordName; deceptive?: boolean }

export type Stage = {
  id: string
  name: { zh: string; en: string }
  theme: Theme
  /** Chords that ink monsters carry on their tags. */
  chords: ChordName[]
  /** Monsters to cut down before the boss shows up. */
  kills: number
  /** Walking speed in px/s (canvas is 960 wide). */
  speed: number
  /** Seconds between spawns. */
  spawnEvery: number
  /** Chance a monster carries two chords in a row. */
  twin: number
  /** The boss attacks on the beat, following this progression. */
  boss: { name: { zh: string; en: string }; progression: ChordName[]; beat: number; hp: number; phrases?: Phrase[] }
  /**
   * 'resolve' stages are about tension and release: lead chords (Dm7, G7) store tension, a tonic chord (Cmaj7)
   * releases it as one big blast, and the boss fights by call and response with a strum pattern on top.
   */
  mode?: 'resolve'
  /** Monster chord sequences for 'resolve' stages (repeat a sequence to make it more likely). */
  patterns?: ChordName[][]
  strum?: Strum[]
  /** Playable without clearing the earlier stages. */
  open?: boolean
}

export const STAGES: Stage[] = [
  {
    id: 'bamboo',
    name: { zh: '竹林', en: 'Bamboo Grove' },
    theme: 'bamboo',
    chords: ['C', 'G'],
    kills: 8,
    speed: 42,
    spawnEvery: 3.3,
    twin: 0,
    boss: { name: { zh: '墨熊', en: 'Ink Bear' }, progression: ['C', 'G', 'C', 'G'], beat: 2.4, hp: 10 },
  },
  {
    id: 'river',
    name: { zh: '渡口', en: 'Ferry Crossing' },
    theme: 'river',
    chords: ['C', 'G', 'Am', 'Em'],
    kills: 10,
    speed: 50,
    spawnEvery: 3.0,
    twin: 0.15,
    boss: { name: { zh: '水墨蛟', en: 'River Wyrm' }, progression: ['C', 'Am', 'Em', 'G'], beat: 2.2, hp: 12 },
  },
  {
    id: 'temple',
    name: { zh: '山寺', en: 'Mountain Temple' },
    theme: 'temple',
    chords: ['G', 'D', 'Em', 'C'],
    kills: 12,
    speed: 56,
    spawnEvery: 2.8,
    twin: 0.25,
    boss: { name: { zh: '石狮', en: 'Stone Lion' }, progression: ['G', 'D', 'Em', 'C'], beat: 2.0, hp: 14 },
  },
  {
    id: 'market',
    name: { zh: '夜市', en: 'Night Market' },
    theme: 'market',
    chords: ['Am', 'Dm', 'E', 'A', 'D'],
    kills: 14,
    speed: 62,
    spawnEvery: 2.6,
    twin: 0.3,
    boss: { name: { zh: '灯笼妖', en: 'Lantern Ghost' }, progression: ['Am', 'Dm', 'E', 'Am'], beat: 1.9, hp: 16 },
  },
  {
    id: 'tower',
    name: { zh: '城楼', en: 'City Tower' },
    theme: 'tower',
    chords: ['C', 'G', 'Am', 'Em', 'D', 'Dm', 'E', 'A', 'F'],
    kills: 16,
    speed: 68,
    spawnEvery: 2.4,
    twin: 0.35,
    boss: { name: { zh: '墨龙', en: 'Ink Dragon' }, progression: ['C', 'Am', 'F', 'G'], beat: 1.8, hp: 18 },
  },
  {
    id: 'home',
    name: { zh: '回家', en: 'Coming Home' },
    theme: 'tower',
    chords: ['Dm7', 'G7', 'Cmaj7', 'Am7', 'Fmaj7'],
    kills: 10,
    speed: 50,
    spawnEvery: 3.2,
    twin: 0,
    mode: 'resolve',
    open: true,
    strum: FOLK,
    patterns: [
      ['Cmaj7'],
      ['Am7'],
      ['Fmaj7'],
      ['Dm7', 'G7', 'Cmaj7'],
      ['Dm7', 'G7', 'Cmaj7'],
      ['G7', 'Cmaj7'],
      ['Fmaj7', 'G7', 'Cmaj7'],
      ['Dm7', 'G7'],
    ],
    boss: {
      name: { zh: '墨琴师', en: 'Ink Maestro' },
      progression: ['Cmaj7'],
      beat: 2.0,
      hp: 14,
      phrases: [
        { setup: ['Dm7', 'G7'], answer: 'Cmaj7' },
        { setup: ['Fmaj7', 'G7'], answer: 'Cmaj7' },
        { setup: ['Cmaj7', 'Am7', 'Dm7'], answer: 'G7' },
        { setup: ['Dm7', 'G7'], answer: 'Am7', deceptive: true },
        { setup: ['Am7', 'Dm7', 'G7'], answer: 'Cmaj7' },
      ],
    },
  },
]
