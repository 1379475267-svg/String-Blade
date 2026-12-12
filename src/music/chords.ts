export type ChordName =
  | 'C' | 'G' | 'Am' | 'Em' | 'D' | 'Dm' | 'E' | 'A' | 'F'
  | 'Dm7' | 'G7' | 'Cmaj7' | 'Am7' | 'Fmaj7'

/** The nine triads, in keyboard order (keys 1-9). */
export const CHORDS: ChordName[] = ['C', 'G', 'Am', 'Em', 'D', 'Dm', 'E', 'A', 'F']
/** Seventh chords used by the "resolve" stage. */
export const SEVENTHS: ChordName[] = ['Dm7', 'G7', 'Cmaj7', 'Am7', 'Fmaj7']
export const ALL_CHORDS: ChordName[] = [...CHORDS, ...SEVENTHS]

/**
 * What a chord does in C major / A minor:
 *  - tonic: home. Playing it releases stored tension.
 *  - lead: pulls towards home (the more it pulls, the more tension it stores).
 *  - rest: stable, neither builds nor releases.
 */
export type Role = 'tonic' | 'lead' | 'rest'
export const ROLE: Partial<Record<ChordName, { role: Role; tension: number }>> = {
  C: { role: 'tonic', tension: 0 },
  Cmaj7: { role: 'tonic', tension: 0 },
  Dm7: { role: 'lead', tension: 18 },
  G7: { role: 'lead', tension: 38 },
}
export const roleOf = (c: ChordName) => ROLE[c] ?? { role: 'rest' as Role, tension: 0 }

/** Pitch classes (C = 0) of each triad. */
export const NOTES: Record<ChordName, number[]> = {
  C: [0, 4, 7],
  G: [7, 11, 2],
  Am: [9, 0, 4],
  Em: [4, 7, 11],
  D: [2, 6, 9],
  Dm: [2, 5, 9],
  E: [4, 8, 11],
  A: [9, 1, 4],
  F: [5, 9, 0],
  Dm7: [2, 5, 9, 0],
  G7: [7, 11, 2, 5],
  Cmaj7: [0, 4, 7, 11],
  Am7: [9, 0, 4, 7],
  Fmaj7: [5, 9, 0, 4],
}

/** Root note (pitch class) of each chord, for the bass line. */
export const ROOT: Record<ChordName, number> = {
  C: 0, G: 7, Am: 9, Em: 4, D: 2, Dm: 2, E: 4, A: 9, F: 5,
  Dm7: 2, G7: 7, Cmaj7: 0, Am7: 9, Fmaj7: 5,
}

/** Roman-numeral function in C major, shown under boss phrases. */
export const ROMAN: Partial<Record<ChordName, string>> = {
  Cmaj7: 'Imaj7', C: 'I', Dm7: 'ii7', G7: 'V7', G: 'V', Am7: 'vi7', Am: 'vi', Fmaj7: 'IVmaj7', F: 'IV', Em: 'iii', Dm: 'ii',
}

/** Watercolour inks, one per chord, readable on cream paper. */
export const INK: Record<ChordName, string> = {
  C: '#c8553d',
  G: '#2f5d8a',
  Am: '#7b3f61',
  Em: '#4a7c3a',
  D: '#c98a2b',
  Dm: '#5b4b8a',
  E: '#2a7f7a',
  A: '#9c5a2f',
  F: '#a3243b',
  Dm7: '#5b4b8a',
  G7: '#2f5d8a',
  Cmaj7: '#c8553d',
  Am7: '#7b3f61',
  Fmaj7: '#a3243b',
}

export type Shape = { frets: Array<number | 'x'>; fingers: string[] }

/** Open-position guitar shapes, low E string first. */
export const SHAPES: Record<ChordName, Shape> = {
  C: { frets: ['x', 3, 2, 0, 1, 0], fingers: ['', '3', '2', '', '1', ''] },
  G: { frets: [3, 2, 0, 0, 0, 3], fingers: ['2', '1', '', '', '', '3'] },
  Am: { frets: ['x', 0, 2, 2, 1, 0], fingers: ['', '', '2', '3', '1', ''] },
  Em: { frets: [0, 2, 2, 0, 0, 0], fingers: ['', '2', '3', '', '', ''] },
  D: { frets: ['x', 'x', 0, 2, 3, 2], fingers: ['', '', '', '1', '3', '2'] },
  Dm: { frets: ['x', 'x', 0, 2, 3, 1], fingers: ['', '', '', '2', '3', '1'] },
  E: { frets: [0, 2, 2, 1, 0, 0], fingers: ['', '2', '3', '1', '', ''] },
  A: { frets: ['x', 0, 2, 2, 2, 0], fingers: ['', '', '1', '2', '3', ''] },
  F: { frets: [1, 3, 3, 2, 1, 1], fingers: ['1', '3', '4', '2', '1', '1'] },
  Dm7: { frets: ['x', 'x', 0, 2, 1, 1], fingers: ['', '', '', '2', '1', '1'] },
  G7: { frets: [3, 2, 0, 0, 0, 1], fingers: ['3', '2', '', '', '', '1'] },
  Cmaj7: { frets: ['x', 3, 2, 0, 0, 0], fingers: ['', '3', '2', '', '', ''] },
  Am7: { frets: ['x', 0, 2, 0, 1, 0], fingers: ['', '', '2', '', '1', ''] },
  Fmaj7: { frets: ['x', 'x', 3, 2, 1, 0], fingers: ['', '', '3', '2', '1', ''] },
}

/** MIDI note of each open string, low E to high E. */
export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]

/** MIDI notes the shape sounds, for the built-in strum. */
export const voicing = (chord: ChordName): number[] =>
  SHAPES[chord].frets.flatMap((fret, i) => (fret === 'x' ? [] : [OPEN_STRINGS[i] + fret]))
