import { ALL_CHORDS, type ChordName, NOTES } from '../music/chords'

export type MidiState = 'off' | 'asking' | 'on' | 'none' | 'unsupported' | 'denied'

type MidiInputLike = { onmidimessage: ((e: { data: Uint8Array | null }) => void) | null }
type MidiAccessLike = { inputs: Map<string, MidiInputLike> }

/** MIDI keyboards: a chord fires as soon as all three of its notes are held (any octave, any inversion). */
export class Midi {
  state: MidiState = 'off'
  onChord: (chord: ChordName) => void = () => {}
  /** Every note-on, so a MIDI keyboard can also play the strum rhythm (no direction). */
  onStrum: () => void = () => {}
  private held = new Set<number>()
  private lastAt = 0
  private strumAt = 0

  async start() {
    const nav = navigator as Navigator & { requestMIDIAccess?: () => Promise<MidiAccessLike> }
    if (!nav.requestMIDIAccess) {
      this.state = 'unsupported'
      return
    }
    this.state = 'asking'
    try {
      const access = await nav.requestMIDIAccess()
      let count = 0
      for (const input of access.inputs.values()) {
        input.onmidimessage = (e) => this.handle(e.data)
        count += 1
      }
      this.state = count ? 'on' : 'none'
    } catch {
      this.state = 'denied'
    }
  }

  private handle(data: Uint8Array | null) {
    if (!data || data.length < 3) return
    const [status, note, velocity] = data
    const cmd = status & 0xf0
    const pc = note % 12
    if (cmd === 0x90 && velocity > 0) {
      this.held.add(pc)
      const now = performance.now()
      if (now - this.strumAt > 90) {
        this.strumAt = now
        this.onStrum()
      }
      if (now - this.lastAt < 220) return
      // Of the chords whose notes are all held, take the one with the most notes (Cmaj7 beats C).
      const match = ALL_CHORDS.filter((c) => NOTES[c].every((n) => this.held.has(n))).sort((x, y) => NOTES[y].length - NOTES[x].length)
      if (match.length) {
        this.lastAt = now
        this.onChord(match[0])
      }
    } else if (cmd === 0x80 || (cmd === 0x90 && velocity === 0)) {
      this.held.delete(pc)
    }
  }
}
