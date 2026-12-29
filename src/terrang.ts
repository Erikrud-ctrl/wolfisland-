import type { Fjarran, Kartindex, Ruta } from './karta'

type P2 = [number, number]

/** Delar en konvex polygon längs linjen a*x + b*z = c. Ger delen under och delen över linjen. */
export function dela(p: P2[], a: number, b: number, c: number): [P2[], P2[]] {
  const under: P2[] = []
  const over: P2[] = []
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    const d0 = a * p[i][0] + b * p[i][1] - c
    const d1 = a * q[0] + b * q[1] - c
    if (d0 <= 1e-7) under.push(p[i])
    if (d0 >= -1e-7) over.push(p[i])
    if ((d0 < -1e-7 && d1 > 1e-7) || (d0 > 1e-7 && d1 < -1e-7)) {
      const t = d0 / (d0 - d1)
      const m: P2 = [p[i][0] + (q[0] - p[i][0]) * t, p[i][1] + (q[1] - p[i][1]) * t]
      under.push(m)
      over.push(m)
    }
  }
  return [under.length > 2 ? under : [], over.length > 2 ? over : []]
}

/**
 * Markens höjd. Ytan är uppbyggd av trianglar i ett rutnät, och allt som ligger
 * på marken delas längs samma linjer. Då följer gator, gräs och kanter exakt samma yta.
 */
export class Terrang {
  readonly ruta: number
  private x0: number
  private z0: number
  private nx: number
  private nz: number
  private y: Float32Array
  private index: Kartindex

  constructor(t: Kartindex) {
    this.ruta = t.ruta
    const n = t.sida / t.ruta
    const i = t.rutor.map((r) => r[0])
    const j = t.rutor.map((r) => r[1])
    const [i0, i1, j0, j1] = [Math.min(...i), Math.max(...i), Math.min(...j), Math.max(...j)]
    // En punkts marginal runt om, för rutornas ram
    this.nx = (i1 - i0 + 1) * n + 3
    this.nz = (j1 - j0 + 1) * n + 3
    this.x0 = t.x0 + i0 * t.sida - t.ruta
    this.z0 = -(t.y0 + (j1 + 1) * t.sida) - t.ruta
    this.y = new Float32Array(this.nx * this.nz)
    this.index = t
  }

  /** Ungefärliga höjder överallt, tills rutorna har lästs in. */
  grovt(f: Fjarran) {
    const z = heltal16(f.z)
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++) {
        const u = Math.max(0, Math.min(f.nx - 1.001, (this.x0 + i * this.ruta - f.x0) / f.steg))
        const v = Math.max(0, Math.min(f.ny - 1.001, (-(this.z0 + j * this.ruta) - f.y0) / f.steg))
        const k = Math.floor(v) * f.nx + Math.floor(u)
        const [a, b] = [u % 1, v % 1]
        this.y[j * this.nx + i] = ((z[k] * (1 - a) + z[k + 1] * a) * (1 - b) + (z[k + f.nx] * (1 - a) + z[k + f.nx + 1] * a) * b) / 10
      }
  }

  /** Lägger in en rutas höjder. Kartan räknar rader norrut, spelet räknar z söderut. */
  lagg(r: Ruta) {
    const t = this.index
    const n = t.sida / t.ruta + 3
    const i0 = Math.round((t.x0 + r.i * t.sida - t.ruta - this.x0) / t.ruta)
    const j0 = Math.round((-(t.y0 + r.j * t.sida - t.ruta) - this.z0) / t.ruta)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.y[(j0 - j) * this.nx + i0 + i] = r.z[j * n + i] / 100
  }

  hojd(x: number, z: number) {
    const u = Math.max(0, Math.min(this.nx - 1.0001, (x - this.x0) / this.ruta))
    const v = Math.max(0, Math.min(this.nz - 1.0001, (z - this.z0) / this.ruta))
    const i = Math.floor(u)
    const j = Math.floor(v)
    const a = u - i
    const b = v - j
    const k = j * this.nx + i
    const y = this.y
    return a + b <= 1
      ? y[k] + (y[k + 1] - y[k]) * a + (y[k + this.nx] - y[k]) * b
      : y[k + this.nx + 1] + (y[k + this.nx] - y[k + this.nx + 1]) * (1 - a) + (y[k + 1] - y[k + this.nx + 1]) * (1 - b)
  }

  /** Mjuk normal för skuggning. */
  normal(x: number, z: number, d = 7): [number, number, number] {
    const nx = (this.hojd(x - d, z) - this.hojd(x + d, z)) / (2 * d)
    const nz = (this.hojd(x, z - d) - this.hojd(x, z + d)) / (2 * d)
    const l = Math.hypot(nx, 1, nz)
    return [nx / l, 1 / l, nz / l]
  }

  /** Delar en konvex polygon längs terrängens trianglar. */
  skar(p: P2[], ut: (bit: P2[]) => void) {
    const r = this.ruta
    let x0 = Infinity
    let x1 = -Infinity
    for (const q of p) {
      x0 = Math.min(x0, q[0])
      x1 = Math.max(x1, q[0])
    }
    let rest = p
    for (let i = Math.floor((x0 - this.x0) / r + 1e-6); rest.length && this.x0 + i * r < x1 - 1e-6; i++) {
      const [kolumn, hoger] = dela(rest, 1, 0, this.x0 + (i + 1) * r)
      rest = hoger
      if (!kolumn.length) continue
      let z0 = Infinity
      let z1 = -Infinity
      for (const q of kolumn) {
        z0 = Math.min(z0, q[1])
        z1 = Math.max(z1, q[1])
      }
      let rest2 = kolumn
      for (let j = Math.floor((z0 - this.z0) / r + 1e-6); rest2.length && this.z0 + j * r < z1 - 1e-6; j++) {
        const [cell, nedre] = dela(rest2, 0, 1, this.z0 + (j + 1) * r)
        rest2 = nedre
        if (!cell.length) continue
        for (const bit of dela(cell, 1, 1, this.x0 + i * r + this.z0 + j * r + r)) if (bit.length) ut(bit)
      }
    }
  }

  /** Punkter längs en sträcka, med brytpunkter där terrängen byter lutning. */
  langs(ax: number, az: number, bx: number, bz: number): P2[] {
    const t = [0, 1]
    const r = this.ruta
    const linje = (a: number, b: number, bas: number) => {
      if (Math.abs(b - a) < 1e-9) return
      const lo = Math.ceil((Math.min(a, b) - bas) / r)
      const hi = Math.floor((Math.max(a, b) - bas) / r)
      for (let i = lo; i <= hi; i++) t.push((bas + i * r - a) / (b - a))
    }
    linje(ax, bx, this.x0)
    linje(az, bz, this.z0)
    linje(ax + az, bx + bz, this.x0 + this.z0)
    const s = t.filter((v) => v >= 0 && v <= 1).sort((a, b) => a - b)
    const ut: P2[] = []
    let forra = -1
    for (const v of s) {
      if (v - forra < 1e-5) continue
      forra = v
      ut.push([ax + (bx - ax) * v, az + (bz - az) * v])
    }
    return ut
  }
}

/** Heltal på 16 bitar ur en base64-text. */
export function heltal16(t: string) {
  const b = atob(t)
  const ut = new Int16Array(b.length / 2)
  for (let i = 0; i < ut.length; i++) ut[i] = b.charCodeAt(i * 2) | (b.charCodeAt(i * 2 + 1) << 8)
  return ut
}
