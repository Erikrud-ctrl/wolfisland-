import { ShapeUtils, Vector2 } from 'three'

/** En polygon: ytterring följt av hål. Varje ring är [x, y, x, y …] i centimeter, x österut och y norrut. */
export type Ringar = number[][]

export interface Hus {
  p: Ringar
  /** typ */ t: string
  /** våningar */ v: number
  /** höjd i meter */ h: number
  /** slumptal 0–1 som är samma varje gång */ s: number
  /** 1 om huset ligger inom spelområdet */ k: number
  /** namn */ n?: string
}

export interface Gata {
  k: string
  b: number
  n?: string
  p: number[]
}

export interface Karta {
  kalla: string
  mitt: [number, number]
  halv: number
  kuliss: number
  vatten: Ringar[]
  land: Ringar[]
  vag: Ringar[]
  trottoar: Ringar[]
  gard: Ringar[]
  gras: Ringar[]
  kantsten: number[][]
  kaj: number[][]
  brokant: number[][]
  racke: number[][]
  streck: number[][]
  zebra: [number, number, number][]
  hus: Hus[]
  gator: Gata[]
  trad: [number, number][]
  lyktor: [number, number, number][]
}

/** Punkt i spelvärlden: x österut, z söderut, i meter. */
export interface Punkt {
  x: number
  z: number
}

export const HOJD_VAG = 0
export const HOJD_TROTTOAR = 0.1
export const HOJD_VATTEN = -1.7
export const HOJD_BOTTEN = -7

export async function laddaKarta(): Promise<Karta> {
  const svar = await fetch('./karta.json')
  if (!svar.ok) throw new Error(`Kartan kunde inte laddas (${svar.status})`)
  return svar.json()
}

export function punkter(ring: number[]): Punkt[] {
  const ut: Punkt[] = []
  for (let i = 0; i < ring.length; i += 2) ut.push({ x: ring[i] / 100, z: -ring[i + 1] / 100 })
  return ut
}

/** Delar upp polygoner i trianglar med ovansidan uppåt. */
export function triangulera(polygoner: Ringar[], y: number): { pos: number[]; index: number[] } {
  const pos: number[] = []
  const index: number[] = []
  for (const ringar of polygoner) {
    const [ytter, ...hal] = ringar.map((r) => punkter(r).map((p) => new Vector2(p.x, p.z)))
    const start = pos.length / 3
    const alla = [ytter, ...hal].flat()
    for (const p of alla) pos.push(p.x, y, p.y)
    for (const [a, b, c] of ShapeUtils.triangulateShape(ytter, hal)) {
      const A = alla[a]
      const B = alla[b]
      const C = alla[c]
      const kryss = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)
      if (kryss < 0) index.push(start + a, start + b, start + c)
      else if (kryss > 0) index.push(start + a, start + c, start + b)
    }
  }
  return { pos, index }
}

export function iPolygon(ringar: Ringar, x: number, z: number): boolean {
  const px = x * 100
  const py = -z * 100
  let inne = false
  for (const r of ringar) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if (r[i + 1] > py !== r[j + 1] > py && px < ((r[j] - r[i]) * (py - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inne = !inne
    }
  }
  return inne
}

export interface GatuTraff {
  gata: Gata
  avstand: number
  x: number
  z: number
  /** riktning längs gatan, radianer runt y-axeln (0 = söderut, +z) */
  riktning: number
}

export function narmasteGata(gator: Gata[], x: number, z: number, filter: (g: Gata) => boolean = () => true): GatuTraff | null {
  let bast: GatuTraff | null = null
  for (const gata of gator) {
    if (!filter(gata)) continue
    const p = gata.p
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i] / 100
      const az = -p[i + 1] / 100
      const dx = p[i + 2] / 100 - ax
      const dz = -p[i + 3] / 100 - az
      const l2 = dx * dx + dz * dz
      if (l2 === 0) continue
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2))
      const nx = ax + dx * t
      const nz = az + dz * t
      const avstand = Math.hypot(x - nx, z - nz)
      if (!bast || avstand < bast.avstand) bast = { gata, avstand, x: nx, z: nz, riktning: Math.atan2(dx, dz) }
    }
  }
  return bast
}

/** Närmaste plats att ställa tillbaka bilen på: en gata som inte går över vatten och inte ligger vid kartkanten. */
export function aterstallningsplats(karta: Karta, x: number, z: number, onskadRiktning = 0): { x: number; z: number; riktning: number } {
  const grans = karta.halv - 25
  const kx = Math.max(-grans, Math.min(grans, x))
  const kz = Math.max(-grans, Math.min(grans, z))
  let bast = { x: 0, z: 0, riktning: 0 }
  let langst = Infinity
  for (const g of karta.gator) {
    if (g.k === 'service' || g.k === 'pedestrian') continue
    const p = punkter(g.p)
    for (let i = 0; i + 1 < p.length; i++) {
      const l = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z)
      const n = Math.max(1, Math.ceil(l / 5))
      for (let j = 0; j <= n; j++) {
        const px = p[i].x + ((p[i + 1].x - p[i].x) * j) / n
        const pz = p[i].z + ((p[i + 1].z - p[i].z) * j) / n
        const d = Math.hypot(px - kx, pz - kz)
        if (d >= langst || Math.abs(px) > grans || Math.abs(pz) > grans) continue
        if (karta.vatten.some((v) => iPolygon(v, px, pz))) continue
        langst = d
        bast = { x: px, z: pz, riktning: Math.atan2(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z) }
      }
    }
  }
  if (Math.cos(bast.riktning - onskadRiktning) < 0) bast.riktning += Math.PI
  return bast
}
