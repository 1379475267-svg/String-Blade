/**
 * Hand-drawn canvas primitives. Every stroke is drawn twice with small random offsets, like a pencil going over
 * a line again. The randomness is seeded by a key plus the current "boil" frame, so shapes stay still between
 * frames and wobble a few times a second, the way hand-drawn animation does.
 */
export type Stroke = {
  color?: string
  width?: number
  rough?: number
  passes?: number
  alpha?: number
}

const mulberry32 = (a: number) => () => {
  a |= 0
  a = (a + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export const FONT = '"Kai", "LXGW WenKai", "KaiTi", "STKaiti", serif'

export class Sketch {
  readonly ctx: CanvasRenderingContext2D
  /** Boil frame: change it a few times a second to make every shape wobble. */
  frame = 0
  private rand: () => number = mulberry32(1)

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx
  }

  /** Same key + same boil frame = same wobble. */
  seed(key: number, still = false) {
    this.rand = mulberry32(Math.imul(key | 0, 7919) + (still ? 0 : this.frame * 104729))
    return this
  }

  r(amount: number) {
    return (this.rand() - 0.5) * 2 * amount
  }

  random() {
    return this.rand()
  }

  line(x1: number, y1: number, x2: number, y2: number, s: Stroke = {}) {
    const { color = '#2b2522', width = 2, rough = 1.4, passes = 2, alpha = 0.92 } = s
    const ctx = this.ctx
    const len = Math.hypot(x2 - x1, y2 - y1) || 1
    const nx = -(y2 - y1) / len
    const ny = (x2 - x1) / len
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (let p = 0; p < passes; p += 1) {
      const bend = this.r(Math.min(len * 0.025, 4) * rough)
      ctx.globalAlpha = alpha * (p === 0 ? 1 : 0.55)
      ctx.lineWidth = width * (p === 0 ? 1 : 0.7)
      ctx.beginPath()
      ctx.moveTo(x1 + this.r(rough), y1 + this.r(rough))
      ctx.quadraticCurveTo((x1 + x2) / 2 + nx * bend, (y1 + y2) / 2 + ny * bend, x2 + this.r(rough), y2 + this.r(rough))
      ctx.stroke()
    }
    ctx.restore()
  }

  poly(points: Array<[number, number]>, closed: boolean, s: Stroke = {}) {
    for (let i = 0; i < points.length - (closed ? 0 : 1); i += 1) {
      const a = points[i]
      const b = points[(i + 1) % points.length]
      this.line(a[0], a[1], b[0], b[1], s)
    }
  }

  /** An imperfect closed loop around (cx, cy); radius wobbles with `lumpy`. */
  private loopPath(cx: number, cy: number, rx: number, ry: number, lumpy: number, overshoot: number) {
    const ctx = this.ctx
    const steps = 28
    const start = this.random() * Math.PI * 2
    const phase = this.random() * 10
    ctx.beginPath()
    for (let i = 0; i <= steps + overshoot; i += 1) {
      const a = start + (i / steps) * Math.PI * 2
      const k = 1 + Math.sin(a * 3 + phase) * lumpy * 0.5 + Math.sin(a * 5 + phase * 2) * lumpy * 0.3
      const x = cx + Math.cos(a) * rx * k
      const y = cy + Math.sin(a) * ry * k
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
  }

  circle(cx: number, cy: number, r: number, s: Stroke & { ry?: number; lumpy?: number } = {}) {
    const { color = '#2b2522', width = 2, rough = 1, passes = 2, alpha = 0.92, ry = r, lumpy = 0.04 } = s
    const ctx = this.ctx
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineCap = 'round'
    for (let p = 0; p < passes; p += 1) {
      ctx.globalAlpha = alpha * (p === 0 ? 1 : 0.5)
      ctx.lineWidth = width * (p === 0 ? 1 : 0.7)
      this.loopPath(cx + this.r(rough), cy + this.r(rough), r + this.r(rough), ry + this.r(rough), lumpy, 2)
      ctx.stroke()
    }
    ctx.restore()
  }

  /** Watercolour-ish wash: a soft, slightly lumpy fill. */
  wash(cx: number, cy: number, r: number, color: string, alpha = 0.28, ry = r, lumpy = 0.08) {
    const ctx = this.ctx
    ctx.save()
    ctx.fillStyle = color
    ctx.globalAlpha = alpha
    this.loopPath(cx + this.r(1.5), cy + this.r(1.5), r, ry, lumpy, 0)
    ctx.fill()
    ctx.globalAlpha = alpha * 0.6
    this.loopPath(cx + this.r(3), cy + this.r(3), r * 0.92, ry * 0.92, lumpy * 1.5, 0)
    ctx.fill()
    ctx.restore()
  }

  /** Pencil hatching inside a circle. */
  hatch(cx: number, cy: number, r: number, color: string, gap = 6, angle = -0.8, ry = r, width = 1.2) {
    const ctx = this.ctx
    ctx.save()
    this.loopPath(cx, cy, r, ry, 0.05, 0)
    ctx.clip()
    const ca = Math.cos(angle)
    const sa = Math.sin(angle)
    const span = Math.max(r, ry) * 1.5
    for (let d = -span; d <= span; d += gap) {
      const x1 = cx + ca * -span - sa * d
      const y1 = cy + sa * -span + ca * d
      const x2 = cx + ca * span - sa * d
      const y2 = cy + sa * span + ca * d
      this.line(x1, y1, x2, y2, { color, width, rough: 1.2, passes: 1, alpha: 0.6 })
    }
    ctx.restore()
  }

  rect(x: number, y: number, w: number, h: number, s: Stroke = {}) {
    this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, s)
  }

  /** Paper card: cream fill plus a pencil outline. */
  card(x: number, y: number, w: number, h: number, fill = '#fffaf0', s: Stroke = {}) {
    const ctx = this.ctx
    ctx.save()
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.moveTo(x + this.r(1), y + this.r(1))
    ctx.lineTo(x + w + this.r(1), y + this.r(1))
    ctx.lineTo(x + w + this.r(1), y + h + this.r(1))
    ctx.lineTo(x + this.r(1), y + h + this.r(1))
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    this.rect(x, y, w, h, { width: 1.6, ...s })
  }

  text(str: string, x: number, y: number, o: { size?: number; color?: string; align?: CanvasTextAlign; alpha?: number; tilt?: number; weight?: string } = {}) {
    const { size = 20, color = '#2b2522', align = 'center', alpha = 1, tilt = 0, weight = '400' } = o
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(x, y)
    ctx.rotate(tilt + this.r(0.015))
    ctx.font = `${weight} ${size}px ${FONT}`
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(str, 0, 0)
    ctx.restore()
  }
}
