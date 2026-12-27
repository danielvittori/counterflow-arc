import { memo, useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'

// Scene coordinates match the engraving. Only the new foreground marks are animated.
const W = 1672,
  H = 941,
  TAU = Math.PI * 2
const { sin, cos, pow } = Math
const ink = '#153957'
const paper = '#fff6db'
type Ctx = CanvasRenderingContext2D
const frac = (v: number) => v - Math.floor(v)
const random = (n: number) => frac(sin(n * 25.87 + 9.91) * 5174.74)
function glow(c: Ctx, x: number, y: number, r: number, color: string, power: number) {
  const halo = c.createRadialGradient(x, y, 0, x, y, r)
  halo.addColorStop(0, color)
  halo.addColorStop(1, 'rgba(255,168,64,0)')
  c.globalAlpha = power
  c.fillStyle = halo
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function gleam(c: Ctx, x: number, y: number, r: number, a: number) {
  c.globalAlpha = a
  c.fillStyle = '#fffce9'
  c.beginPath()
  c.moveTo(x, y - r)
  c.quadraticCurveTo(x + 0.5, y - 0.5, x + r * 0.68, y)
  c.quadraticCurveTo(x + 0.5, y + 0.5, x, y + r)
  c.quadraticCurveTo(x - 0.5, y + 0.5, x - r * 0.68, y)
  c.quadraticCurveTo(x - 0.5, y - 0.5, x, y - r)
  c.fill()
}
function liberty(c: Ctx, t: number) {
  const wind = 2.8 * sin(3.2 * t) + 1.4 * sin(7 * t)
  const pulse = 0.5 + 0.26 * sin(t * 4.8) + 0.14 * sin(t * 11) + 0.1 * cos(t * 16)
  glow(c, 106, 223, 56 + 15 * pulse, '#ffec93', 0.6 + 0.26 * pulse)
  c.save()
  c.translate(106, 234)
  // Two independently moving tongues of fire above the bronze cup.
  for (let i = 0; i < 2; i++) {
    const h = (i ? 17 : 28) + (i ? 3 : 6) * pulse
    const w = i ? 5.7 : 8.5
    const bend = i ? -wind * 0.5 : wind
    c.globalAlpha = 1
    c.beginPath()
    c.moveTo(-w * 0.68, 0)
    c.bezierCurveTo(-w * 1.35, -7, -w, -12, -w * 0.58, -16)
    c.quadraticCurveTo(-w * 0.68, -10, -w * 0.24, -10)
    c.bezierCurveTo(-w * 0.48, -18, bend + 6, -h + 6, bend + 2, -h)
    c.bezierCurveTo(bend + 11, -h + 10, 1, -11, w * 0.82, -14)
    c.quadraticCurveTo(w * 1.35, -5, w * 0.55, 0)
    c.closePath()
    c.fillStyle = i ? '#fffbd9' : '#ffc545'
    c.fill()
    if (!i) {
      c.strokeStyle = '#b74216'
      c.lineWidth = 0.85
      c.stroke()
    }
  }
  c.restore()
  for (let i = 0; i < 9; i++) {
    const k = frac(t * (0.4 + random(i) * 0.45) + random(i + 33))
    const x = 106 + 6 * sin(5 * k + i) + k * (i - 2) * 3
    c.globalAlpha = sin(Math.PI * k) * 0.95
    c.fillStyle = paper
    c.beginPath()
    c.ellipse(x, 218 - k * (23 + 4 * i), 0.6 + random(i), 1.6 + random(i), -0.32, 0, TAU)
    c.fill()
  }
  // Light catches the raised arm, the crown and the ironwork across the water.
  glow(c, 107, 248, 23, '#ffd283', 0.32 * pulse)
  gleam(c, 151, 296, 7, pow(Math.max(0, cos(0.98 * t)), 10))
  gleam(c, 105, 242, 5, 0.25 + 0.6 * pulse)
  const beacon = pow(Math.max(0, cos(1.05 * t)), 8)
  glow(c, 1575, 217, 24, '#ffb341', beacon)
  gleam(c, 1575, 217, 11, beacon)
  for (let i = 0; i < 14; i++) {
    const k = random(i + 14),
      y = 281 + 197 * k
    const x = 1575 + (i % 2 === 0 ? 1 : -1) * (10 + 36 * k * k)
    gleam(c, x, y, 4.6, pow(Math.max(0, sin(1.6 * t + i * 3.8)), 16) * 0.93)
  }
}
function gull(c: Ctx, x: number, y: number, scale: number, phase: number, tilt: number, night: boolean) {
  c.save()
  c.translate(x, y)
  c.rotate(tilt)
  c.scale(scale, scale)
  // Long glides between strokes. Tips lag the leading edges on the downstroke.
  const burst = pow(0.5 + 0.5 * sin(phase * 0.92), 2)
  const lift = sin(phase * 6.1) * burst,
    tip = sin(phase * 6.1 - 0.63) * burst
  c.fillStyle = night ? '#eed9b6' : ink
  c.beginPath()
  c.moveTo(0, 1.8)
  c.quadraticCurveTo(-9, -7 + lift * 9, -19, -5 + tip * 12)
  c.quadraticCurveTo(-12, -10 + lift * 10, 0, -1.7)
  c.quadraticCurveTo(10, -10 + lift * 8, 18, -6 + tip * 11)
  c.quadraticCurveTo(9, -7 + lift * 8, 2, 1.2)
  c.lineTo(3, 2.4)
  c.lineTo(-2, 2.8)
  c.closePath()
  c.fill()
  c.restore()
}
function flight(c: Ctx, t: number, night: boolean) {
  for (let i = 0; i < 6; i++) {
    const near = i < 3,
      j = i % 3,
      dir = near ? 1 : -1
    const u = frac(t / (near ? 76 : 99) + (near ? 0.193 : 0.229))
    const x = (near ? u : 1 - u) * (W + 300) - 150 - j * dir * 43
    const y = (near ? 190 : 284) + j * 16 + 35 * sin(u * TAU * 1.35 + j * 0.36) + 8 * cos(t * 0.57 + j)
    c.globalAlpha = night ? 0.55 : near ? 0.92 : 0.75
    gull(
      c,
      x,
      y,
      (near ? 0.86 : 0.61) - 0.085 * j,
      t + j * 1.25 + (near ? 0 : 4),
      sin(t * 0.72 + j) * 0.14 + dir * 0.06,
      night,
    )
  }
}
function starlight(c: Ctx, t: number) {
  for (let i = 0; i < 62; i++) {
    const x = random(i + 630) * W,
      y = random(i + 820) * 468
    if ((x < 285 && y > 158) || (x > 1520 && y > 212)) continue
    const pulse = 0.5 + 0.5 * sin(t * (0.7 + random(i)) + i * 3.1)
    if (i % 5 === 0) gleam(c, x, y, 1.4 + 3.1 * pulse, 0.12 + 0.68 * pulse)
    else {
      c.globalAlpha = 0.22 + 0.6 * pulse
      c.fillStyle = paper
      c.beginPath()
      c.arc(x, y, 0.44 + 0.58 * random(21 + i), 0, TAU)
      c.fill()
    }
  }
  const u = (t + 8) % 19
  if (u > 1.45) return
  const x = 1502 - u * 274,
    y = 132 + u * 125
  const trail = c.createLinearGradient(x, y, x + 127, y - 58)
  trail.addColorStop(0, '#ffeabd')
  trail.addColorStop(1, '#ffeabd00')
  const fade = sin((u / 1.45) * Math.PI)
  c.globalAlpha = fade * 0.9
  c.strokeStyle = trail
  c.lineWidth = 1.6
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x + 127, y - 58)
  c.stroke()
  glow(c, x, y, 9, '#ffecba', fade)
  gleam(c, x, y, 4.2, fade)
}
const swells = [
  'M0 855Q51 882 115 881T244 880Q291 879 314 914',
  'M278 818Q363 855 470 824T635 803Q696 759 820 805',
  'M337 795C460 777 477 721 624 775',
  'M721 877C921 897 1027 808 1140 839S1298 894 1425 870',
  'M965 775C1066 766 1115 731 1212 755S1369 799 1467 779',
  'M1072 916Q1160 842 1287 900T1500 898Q1602 934 1678 888',
  'M52 695Q157 680 224 716M1504 796Q1564 697 1667 791',
]
function sea(c: Ctx, t: number, paths: Path2D[]) {
  c.strokeStyle = paper
  c.lineCap = 'round'
  paths.forEach((path, i) => {
    c.globalAlpha = 0.38 + 0.2 * sin(t * 1.44 + i)
    c.lineWidth = 1.5 + (i % 3) * 0.65
    c.setLineDash([12, 5, 3, 7, 32, 89, 6, 6, 19, 141])
    c.lineDashOffset = (i % 2 === 0 ? 1 : -1) * t * 24
    c.stroke(path)
  })
  c.setLineDash([])
  for (let i = 0; i < 142; i++) {
    const depth = pow(random(30 + i), 1.55)
    const phase = t * (1.9 + random(600 + i) * 1.5) + i * 4.37
    const x = random(402 + i) * W + sin(phase * 0.34) * (6 + 8 * depth),
      y = 675 + depth * 260 + 2 * sin(phase * 0.75)
    if (y < 800 && x > 1293 && x < 1397) continue
    const a = pow(0.5 + 0.5 * cos(phase), 4)
    if (a < 0.055) continue
    const width = (2 + random(i) * 11) * (1 + depth) * a
    c.globalAlpha = a * 0.83
    c.fillStyle = paper
    c.beginPath()
    c.ellipse(x, y, width, 0.6 + depth, -0.05 + 0.095 * cos(phase + i), 0, TAU)
    c.fill()
    if (i % 6 === 0) gleam(c, x, y, (4 + depth * 4) * a, a)
  }
  // Broken vermilion and gold reflections below the sail.
  for (let i = 0; i < 18; i++) {
    const k = frac(t * 0.16 + i / 18),
      u = sin(i * 18.75 + t * 1.8)
    c.globalAlpha = 0.8 * sin(k * Math.PI)
    c.fillStyle = i % 3 ? '#ff7335' : '#ffd39a'
    c.beginPath()
    c.ellipse(1355 + u * (8 + 16 * k), 801 + k * 59, 4 + 10 * random(i), 1.15, 0.095 * u, 0, TAU)
    c.fill()
  }
  for (let i = 0; i < 58; i++) {
    const k = frac(t * (0.31 + random(i) * 0.35) + random(i * 53))
    const right = i % 2,
      x = (right ? 1568 : 117) + (random(i + 10) - 0.5) * 133 + 30 * k
    const y = (right ? 752 : 704) + 18 * sin(i) - (14 + 26 * random(i)) * 4 * k * (1 - k)
    c.globalAlpha = sin(k * Math.PI) * 0.74
    c.fillStyle = paper
    c.beginPath()
    c.arc(x, y, 0.5 + random(i + 67) * 1.7, 0, TAU)
    c.fill()
  }
}
const preference = 'counterflow:scenery'
export const Harbor = memo(function Harbor({ night }: { night: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [paused, setPaused] = useState(() => {
    try {
      return localStorage.getItem(preference) === 'paused'
    } catch {
      return false
    }
  })
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const elapsed = useRef(0)
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(mq.matches)
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    if (reduced || paused) {
      ctx.clearRect(0, 0, W, H)
      return
    }
    const paths = swells.map((d) => new Path2D(d))
    let frame = 0,
      last = 0
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      if (now - last < 33) return
      elapsed.current += Math.min(0.08, (now - last) / 1000)
      last = now
      ctx.clearRect(0, 0, W, H)
      if (night) starlight(ctx, elapsed.current)
      liberty(ctx, elapsed.current)
      flight(ctx, elapsed.current, night)
      sea(ctx, elapsed.current, paths)
    }
    const visibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden) frame = requestAnimationFrame(draw)
    }
    visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [paused, reduced, night])
  const label = paused ? 'Play scenery' : 'Pause scenery'
  return (
    <>
      <div className="art" aria-hidden="true">
        <div className="engraving">
          <canvas width={W} height={H} ref={ref} />
        </div>
      </div>
      {!reduced && (
        <button
          type="button"
          className="motion-toggle"
          title={label}
          aria-label={label}
          onClick={() => {
            setPaused(!paused)
            try {
              localStorage.setItem(preference, !paused ? 'paused' : 'playing')
            } catch {
              /* Optional preference */
            }
          }}
        >
          {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
        </button>
      )}
    </>
  )
})
