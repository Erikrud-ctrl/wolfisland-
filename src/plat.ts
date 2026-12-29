import type { Bilmodell } from './bilar'

/**
 * Bilens plåt som en matematisk yta. Sidoprofilen, ovanifrån-formen och hytten
 * slås ihop med mjuka radier, och ytan räknas om till trianglar.
 * s = meter bakåt från fronten, y = höjd, w = sidled från mitten.
 */
export type V6 = [number, number, number, number, number, number]
type P2 = [number, number]

const mjuk = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function runda(p: P2[], varv: number, andel = 0.22) {
  for (let v = 0; v < varv; v++) {
    const ut: P2[] = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i]
      const b = p[(i + 1) % p.length]
      ut.push([a[0] + (b[0] - a[0]) * andel, a[1] + (b[1] - a[1]) * andel], [b[0] - (b[0] - a[0]) * andel, b[1] - (b[1] - a[1]) * andel])
    }
    p = ut
  }
  return p
}

/** Avståndet till en sluten kontur, negativt innanför, förberäknat i ett rutnät. */
function kontur(p: P2[], L: number, H: number) {
  const c = 0.018
  const x0 = -0.4
  const y0 = -0.2
  const nx = Math.ceil((L + 0.8) / c) + 1
  const ny = Math.ceil((H + 0.6) / c) + 1
  const t = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * c
      const y = y0 + j * c
      let d = Infinity
      let inne = false
      for (let k = 0, q = p.length - 1; k < p.length; q = k++) {
        const [ax, ay] = p[q]
        const [bx, by] = p[k]
        const ex = bx - ax
        const ey = by - ay
        const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)))
        const dx = x - ax - ex * u
        const dy = y - ay - ey * u
        d = Math.min(d, dx * dx + dy * dy)
        if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * ex) inne = !inne
      }
      t[j * nx + i] = inne ? -Math.sqrt(d) : Math.sqrt(d)
    }
  return (x: number, y: number) => {
    const u = Math.max(0, Math.min(nx - 1.001, (x - x0) / c))
    const v = Math.max(0, Math.min(ny - 1.001, (y - y0) / c))
    const i = u | 0
    const j = v | 0
    const a = u - i
    const b = v - j
    const k = j * nx + i
    return (t[k] * (1 - a) + t[k + 1] * a) * (1 - b) + (t[k + nx] * (1 - a) + t[k + nx + 1] * a) * b
  }
}

/** Snitt av två former med rundad kant. */
const snitt = (a: number, b: number, r: number) => Math.min(-r, Math.max(a, b)) + Math.hypot(Math.max(0, r + a), Math.max(0, r + b))

export class Plat {
  readonly retro: boolean
  readonly B: number
  readonly midja: number
  private m: Bilmodell
  private sida: (x: number, y: number) => number
  private hytt: (x: number, y: number) => number

  constructor(m: Bilmodell) {
    this.m = m
    this.retro = !!m.retro
    this.B = m.bredd / 2
    this.midja = m.hytt[0][1]
    const L = m.langd
    this.sida = kontur(runda([...m.kaross, [L - 0.16, m.markfri], [0.16, m.markfri]], 2, this.retro ? 0.14 : 0.2), L, m.hojd)
    const h = m.hytt
    this.hytt = kontur(runda([[h[0][0] + 0.02, this.midja - 0.28], ...h, [h.at(-1)![0] - 0.02, this.midja - 0.28]], 2, 0.2), L, m.hojd)
  }

  /** Karossens halva bredd ovanifrån. */
  planbredd(s: number) {
    const L = this.m.langd
    const ta = this.retro ? 0.09 : this.m.id === 'skapbil' || this.m.id === 'pickup' ? 0.12 : 0.17
    const f = Math.max(0, 1 - s / 0.95)
    const pot = this.retro ? 2.6 : 2.7
    const b = Math.max(0, 1 - (L - s) / 0.95)
    return this.B * (1 - ta * f ** pot - ta * (this.m.id === 'skapbil' || this.m.id === 'pickup' ? 0.25 : 0.75) * b ** pot)
  }

  /** Hyttens halva bredd på en viss höjd. */
  hyttbredd(y: number) {
    const u = (y - this.midja) / (this.m.hojd - this.midja)
    return this.B - (this.retro ? 0.06 : 0.075) - this.m.smalna * this.B * (0.72 * u + 0.28 * u * u)
  }

  avstand(s: number, y: number, w: number) {
    const m = this.m
    const a = Math.abs(w)
    const L = m.langd
    const q = (a / this.B) ** 2
    const rak = this.retro || m.id === 'skapbil' ? 0.55 : 1

    // Fronten och aktern är välvda sedda ovanifrån, huven är lätt välvd i sidled
    let se = s - 0.13 * rak * q * (1 - mjuk(0, 1.1, s)) + 0.09 * rak * q * (1 - mjuk(0, 0.9, L - s))
    const stot = m.kaross[1][1]
    const band = Math.exp(-(((y - stot) / 0.1) ** 4))
    const ut = (this.retro ? 0.035 : 0.014) * band
    if (s < 0.6) se += ut
    else if (s > L - 0.6) se -= ut
    // Stötfångaren skjuter ut en bit utanför plåten ovanför
    if (!this.retro && !m.flak && m.id !== 'skapbil') {
      if (s > L - 0.6) se += 0.03 * mjuk(stot + 0.12, stot + 0.145, y)
      else if (s < 0.6) se -= 0.012 * mjuk(stot + 0.13, stot + 0.15, y) * mjuk(0.3, 0.36, a)
    }
    const valv = m.flak && s > m.hytt.at(-1)![0] ? 0 : 0.035 * rak * q + (this.retro ? 0 : 0.012 * mjuk(0.5, 0.62, a / this.B) * mjuk(0.35, 0.8, s))
    // Huven: en upphöjd mittdel mellan två veck som löper mot vindrutan
    const huv = mjuk(0.3, 0.6, s) * (1 - mjuk(m.hytt[0][0] - 0.12, m.hytt[0][0] + 0.02, s))
    const vb = this.B * (0.44 + 0.2 * (s / m.hytt[0][0]))
    const dom = m.flak && s > m.hytt.at(-1)![0] ? 0 : huv * ((this.retro ? 0.009 : 0.016) * mjuk(vb - 0.014, vb + 0.014, a) - (this.retro ? 0 : 0.01) * Math.exp(-(((a - vb - 0.05) / 0.04) ** 2)))
    const ds = this.sida(se, y + valv + dom)

    // Sidan: bredast strax under mitten, med veck och hjulbågar
    const ym = m.markfri + (this.midja - m.markfri) * 0.5
    let inat = y > ym ? 0.05 * ((y - ym) / (this.midja - ym)) ** 2 : 0.06 * ((ym - y) / (ym - m.markfri)) ** 2
    const mitt = mjuk(0.35, 0.8, s) * mjuk(0.35, 0.8, L - s)
    const veck = this.midja - 0.13 + 0.02 * (s / L - 0.5)
    inat += (this.retro ? 0.008 : 0.019) * mitt * mjuk(veck - 0.012, veck + 0.012, y)
    // Skålad yta strax under vecket fångar ljuset
    if (!this.retro) inat += 0.008 * mitt * Math.exp(-(((y - veck + 0.075) / 0.05) ** 2))
    if (!this.retro) {
      const mellan = mjuk(m.overhang + 0.5, m.overhang + 0.95, s) * mjuk(m.overhang + 0.45, m.overhang + 0.9, m.overhang * 2 + m.hjulbas - s)
      const lag = m.markfri + 0.2 + 0.07 * (s / L)
      inat += 0.026 * mellan * mjuk(lag - 0.014, lag + 0.02, y) * (1 - mjuk(lag + 0.04, lag + 0.3, y))
    }
    let bage = 0
    for (const axel of [m.overhang, m.overhang + m.hjulbas]) {
      const r = Math.hypot(s - axel, y - m.hjulradie) - m.hjulradie - 0.055
      bage = Math.max(bage, Math.exp(-((r / (this.retro ? 0.045 : 0.085)) ** 2)))
    }
    inat -= (this.retro ? 0.014 : m.vinge ? 0.05 : 0.026) * bage
    if (this.retro && (s < 0.6 || s > L - 0.6)) inat -= 0.028 * band
    const kaross = snitt(ds, a - this.planbredd(s) + inat, this.retro ? 0.028 : 0.045)

    // Hytten
    const h = m.hytt
    const fram = 1 - mjuk(h[0][0], h[2][0] + 0.2, s)
    const bak = mjuk(h.at(-3)![0], h.at(-1)![0], s)
    const sh = s - 0.11 * rak * q * fram + 0.08 * rak * q * bak
    const dh = snitt(this.hytt(sh, y + 0.03 * q), a - this.hyttbredd(y) + 0.03 * rak * bak, this.retro ? 0.034 : 0.048)
    // Mjuk sammanfogning i midjelinjen
    const k = 0.02
    const u = Math.max(0, k - Math.abs(kaross - dh)) / k
    return Math.min(kaross, dh) - u * u * k * 0.25
  }

  normal(s: number, y: number, w: number): [number, number, number] {
    const e = 0.016
    const a = this.avstand(s + e, y, w) - this.avstand(s - e, y, w)
    const b = this.avstand(s, y + e, w) - this.avstand(s, y - e, w)
    const c = this.avstand(s, y, w + e) - this.avstand(s, y, w - e)
    const l = Math.hypot(a, b, c) || 1
    return [a / l, b / l, c / l]
  }

  /** Första träffen med plåten längs en riktning. */
  strale(p: [number, number, number], r: [number, number, number], max = 3): number {
    let t = 0
    for (let i = 0; i < 160 && t < max; i++) {
      const d = this.avstand(p[0] + r[0] * t, p[1] + r[1] * t, p[2] + r[2] * t)
      if (d < 0.0008) break
      t += Math.max(0.001, d * 0.7)
    }
    return t
  }
  ytaW(s: number, y: number) {
    return this.B + 0.2 - this.strale([s, y, this.B + 0.2], [0, 0, -1])
  }
  ytaS(y: number, w: number, fram: boolean) {
    return fram ? -0.3 + this.strale([-0.3, y, w], [1, 0, 0], 5) : this.m.langd + 0.3 - this.strale([this.m.langd + 0.3, y, w], [-1, 0, 0], 5)
  }
  ytaY(s: number, w: number) {
    return this.m.hojd + 0.3 - this.strale([s, this.m.hojd + 0.3, w], [0, -1, 0])
  }

  /** Trianglar med hörn [s, y, w, normal]. */
  trianglar(c: number): [V6, V6, V6][] {
    const m = this.m
    const [x0, y0, z0] = [-0.1, m.markfri - 0.06, -this.B - 0.08]
    const nx = Math.ceil((m.langd + 0.2) / c) + 1
    const ny = Math.ceil((m.hojd - y0 + 0.08) / c) + 1
    const nz = Math.ceil((this.B * 2 + 0.16) / c) + 1
    const f = new Float32Array(nx * ny * nz)
    const id = (i: number, j: number, k: number) => (k * ny + j) * nx + i
    // Långt från plåten räcker ett grovt värde per block om 4 x 4 x 4 punkter
    const G = 4
    for (let k = 0; k < nz; k += G)
      for (let j = 0; j < ny; j += G)
        for (let i = 0; i < nx; i += G) {
          const d = this.avstand(x0 + (i + 1.5) * c, y0 + (j + 1.5) * c, z0 + (k + 1.5) * c)
          const nara = Math.abs(d) < c * 7
          for (let kk = k; kk < Math.min(nz, k + G); kk++)
            for (let jj = j; jj < Math.min(ny, j + G); jj++)
              for (let ii = i; ii < Math.min(nx, i + G); ii++) f[id(ii, jj, kk)] = nara ? this.avstand(x0 + ii * c, y0 + jj * c, z0 + kk * c) : d
        }
    const nr = new Int32Array(nx * ny * nz).fill(-1)
    const horn: V6[] = []
    for (let k = 0; k + 1 < nz; k++)
      for (let j = 0; j + 1 < ny; j++)
        for (let i = 0; i + 1 < nx; i++) {
          let n = 0
          let [sx, sy, sz] = [0, 0, 0]
          const kant = (a: number[], b: number[]) => {
            const fa = f[id(i + a[0], j + a[1], k + a[2])]
            const fb = f[id(i + b[0], j + b[1], k + b[2])]
            if (fa < 0 === fb < 0) return
            const t = fa / (fa - fb)
            sx += a[0] + (b[0] - a[0]) * t
            sy += a[1] + (b[1] - a[1]) * t
            sz += a[2] + (b[2] - a[2]) * t
            n++
          }
          const g = f[id(i, j, k)]
          if (Math.abs(g) > c * 3) continue
          for (const [a, b] of KANTER) kant(a, b)
          if (!n) continue
          let p: [number, number, number] = [x0 + (i + sx / n) * c, y0 + (j + sy / n) * c, z0 + (k + sz / n) * c]
          let q = this.normal(...p)
          for (let v = 0; v < 2; v++) {
            if (v) q = this.normal(...p)
            const d = this.avstand(...p)
            p = [p[0] - q[0] * d, p[1] - q[1] * d, p[2] - q[2] * d]
          }
          nr[id(i, j, k)] = horn.length
          horn.push([...p, ...q])
        }
    const ut: [V6, V6, V6][] = []
    const grannar: number[] = []
    const fyr = (a: number, b: number, d: number, e: number, vand: boolean) => {
      if (a < 0 || b < 0 || d < 0 || e < 0) return
      grannar.push(a, b, b, d, d, e, e, a)
      const [A, B, C, D] = vand ? [horn[a], horn[e], horn[d], horn[b]] : [horn[a], horn[b], horn[d], horn[e]]
      ut.push([A, B, C], [A, C, D])
    }
    for (let k = 1; k + 1 < nz; k++)
      for (let j = 1; j + 1 < ny; j++)
        for (let i = 1; i + 1 < nx; i++) {
          const g = f[id(i, j, k)] < 0
          if (g !== f[id(i + 1, j, k)] < 0) fyr(nr[id(i, j - 1, k - 1)], nr[id(i, j, k - 1)], nr[id(i, j, k)], nr[id(i, j - 1, k)], !g)
          if (g !== f[id(i, j + 1, k)] < 0) fyr(nr[id(i - 1, j, k - 1)], nr[id(i - 1, j, k)], nr[id(i, j, k)], nr[id(i, j, k - 1)], !g)
          if (g !== f[id(i, j, k + 1)] < 0) fyr(nr[id(i - 1, j - 1, k)], nr[id(i, j - 1, k)], nr[id(i, j, k)], nr[id(i - 1, j, k)], !g)
        }
    // Jämnar ut normalerna så att speglingarna flyter, men behåller skarpa veck
    for (let v = 0; v < 6; v++) {
      const sum = horn.map((h) => [h[3], h[4], h[5]])
      for (let i = 0; i < grannar.length; i += 2) {
        const [p, q] = [grannar[i], grannar[i + 1]]
        const [P, Q] = [horn[p], horn[q]]
        const w = Math.max(0, (P[3] * Q[3] + P[4] * Q[4] + P[5] * Q[5] - 0.82) / 0.18)
        for (let k = 0; k < 3; k++) {
          sum[p][k] += Q[k + 3] * w
          sum[q][k] += P[k + 3] * w
        }
      }
      horn.forEach((h, i) => {
        const [x, y, z] = sum[i]
        const l = Math.hypot(x, y, z) || 1
        h[3] = x / l
        h[4] = y / l
        h[5] = z / l
      })
    }
    return ut
  }
}

const KANTER: [number[], number[]][] = []
for (let a = 0; a < 8; a++)
  for (const b of [1, 2, 4]) if (!(a & b)) KANTER.push([[a & 1, (a >> 1) & 1, a >> 2], [(a | b) & 1, ((a | b) >> 1) & 1, (a | b) >> 2]])

/** Konvext hölje, moturs. */
export function holje(p: P2[]): P2[] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const halva = (q: P2[]) => {
    const h: P2[] = []
    for (const r of q) {
      while (h.length > 1 && (h.at(-1)![0] - h.at(-2)![0]) * (r[1] - h.at(-2)![1]) - (h.at(-1)![1] - h.at(-2)![1]) * (r[0] - h.at(-2)![0]) <= 0) h.pop()
      h.push(r)
    }
    return h.slice(0, -1)
  }
  return [...halva(s), ...halva(s.reverse())]
}

/** Flyttar ut alla sidor i en konvex polygon och ger dess halvplan. */
export function halvplan(p: P2[], ut = 0): [number, number, number][] {
  const h = holje(p)
  return h.map((a, i) => {
    const b = h[(i + 1) % h.length]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const [nx, ny] = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
    return [nx, ny, nx * a[0] + ny * a[1] + ut]
  })
}

/** Klipper en triangelbit mot en konvex form i en projektion. Ger delen innanför och delarna utanför. */
export function klipp(p: V6[], plan: [number, number, number][], u: 0 | 1 | 2, v: 0 | 1 | 2): [V6[] | null, V6[][]] {
  const ute: V6[][] = []
  let inne = p
  for (const [a, b, c] of plan) {
    const d = inne.map((q) => a * (u === 2 ? Math.abs(q[2]) : q[u]) + b * q[v] - c)
    if (d.every((x) => x <= 1e-6)) continue
    if (d.every((x) => x >= -1e-6)) return [null, [p]]
    const i1: V6[] = []
    const u1: V6[] = []
    for (let i = 0; i < inne.length; i++) {
      const j = (i + 1) % inne.length
      if (d[i] <= 0) i1.push(inne[i])
      if (d[i] >= 0) u1.push(inne[i])
      if ((d[i] < 0 && d[j] > 0) || (d[i] > 0 && d[j] < 0)) {
        const t = d[i] / (d[i] - d[j])
        const q = inne[i].map((x, k) => x + (inne[j][k] - x) * t) as V6
        i1.push(q)
        u1.push(q)
      }
    }
    if (u1.length > 2) ute.push(u1)
    inne = i1
    if (inne.length < 3) return [null, [p]]
  }
  return [inne, ute]
}
