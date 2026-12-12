import { Sketch } from '../draw/sketch'
import { type ChordName, INK, SHAPES } from '../music/chords'

/** Draw a hand-drawn chord box: six strings, four frets, finger dots, x/o markers. */
export const drawChart = (canvas: HTMLCanvasElement, chord: ChordName, seed: number, scale = 1) => {
  const dpr = window.devicePixelRatio || 1
  const w = 120
  const h = 132
  canvas.width = w * scale * dpr
  canvas.height = h * scale * dpr
  canvas.style.width = `${w * scale}px`
  canvas.style.height = `${h * scale}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const sk = new Sketch(ctx)
  sk.seed(seed, true)
  const left = 22
  const top = 26
  const gap = 15
  const fret = 24
  const pencil = { width: 1.3, rough: 0.8, color: '#4a3f35' }
  sk.line(left, top, left + gap * 5, top, { ...pencil, width: 3.5 })
  for (let f = 1; f <= 4; f += 1) sk.line(left, top + f * fret, left + gap * 5, top + f * fret, pencil)
  for (let s = 0; s < 6; s += 1) sk.line(left + s * gap, top, left + s * gap, top + fret * 4, pencil)
  const shape = SHAPES[chord]
  shape.frets.forEach((f, s) => {
    const x = left + s * gap
    if (f === 'x') {
      sk.line(x - 4, top - 14, x + 4, top - 6, { width: 1.6, color: '#a3243b' })
      sk.line(x + 4, top - 14, x - 4, top - 6, { width: 1.6, color: '#a3243b' })
    } else if (f === 0) {
      sk.circle(x, top - 10, 4, { width: 1.4 })
    } else {
      const y = top + (f - 0.5) * fret
      sk.wash(x, y, 6.5, INK[chord], 0.85)
      sk.circle(x, y, 6.5, { width: 1.4, color: INK[chord] })
      if (shape.fingers[s]) sk.text(shape.fingers[s], x, y + 0.5, { size: 10, color: '#fffaf0', weight: '700' })
    }
  })
}
