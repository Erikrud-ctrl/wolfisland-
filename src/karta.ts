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

/** Allt som finns i en ruta på 500 meter. */
export interface Ruta {
  i: number
  j: number
  /** går att köra i; annars bara bakgrund */ kor: boolean
  /** markhöjder i cm, rad för rad från söder, med en ram av grannrutornas punkter */ z: number[]
  /** y saknas för forsen, där nivån följer fors-profilen */
  vatten: { p: Ringar; y?: number }[]
  torg: Ringar[]
  klippa: number[][]
  saker: [string, number, number, number][]
  land: Ringar[]
  vag: Ringar[]
  trottoar: Ringar[]
  gard: Ringar[]
  gras: Ringar[]
  grus: Ringar[]
  banvall: Ringar[]
  aker: Ringar[]
  skogsmark: Ringar[]
  planyta: Ringar[]
  kantsten: number[][]
  vagkant: number[][]
  kaj: number[][]
  brokant: number[][]
  racke: number[][]
  streck: number[][]
  kantlinje: number[][]
  rals: number[][]
  kraft: number[][]
  zebra: [number, number, number][]
  hus: Hus[]
  gator: Gata[]
  trad: [number, number][]
  gran: [number, number][]
  lyktor: [number, number, number][]
  stolpar: [number, number, number][]
  /** fotbollsplaner */ planer: number[][]
}

export interface Kartindex {
  kalla: string
  mitt: [number, number]
  x0: number
  y0: number
  /** rutornas sida i meter */ sida: number
  /** höjdnätets steg i meter */ ruta: number
  /** [kolumn österut, rad norrut, 1 om den går att köra i] */
  rutor: [number, number, number][]
  /** vattenytan genom fallen: [meter norrut, höjd i cm] */
  fors: [number, number][]
  /** vägen från Trollhättan till Vargön */
  rutt: number[]
}

export interface Fjarran {
  x0: number
  y0: number
  steg: number
  nx: number
  ny: number
  z: string
  sort: string
}

/** Kartan med de rutor som är inlästa just nu. */
export class Karta {
  readonly index: Kartindex
  readonly rutor = new Map<string, Ruta>()
  readonly finns = new Map<string, boolean>()
  private allaGator: Gata[] | null = null

  constructor(index: Kartindex) {
    this.index = index
    for (const [i, j, k] of index.rutor) this.finns.set(`${i}_${j}`, k === 1)
  }

  lagg(r: Ruta) {
    this.rutor.set(`${r.i}_${r.j}`, r)
    this.allaGator = null
  }

  slapp(nyckel: string) {
    this.rutor.delete(nyckel)
    this.allaGator = null
  }

  nyckel(x: number, z: number) {
    const { x0, y0, sida } = this.index
    return `${Math.floor((x - x0) / sida)}_${Math.floor((-z - y0) / sida)}`
  }

  /** Rutans läge: väst, nord, öst, syd i spelets koordinater */
  lage(i: number, j: number): [number, number, number, number] {
    const { x0, y0, sida } = this.index
    return [x0 + i * sida, -(y0 + (j + 1) * sida), x0 + (i + 1) * sida, -(y0 + j * sida)]
  }

  /** Avståndet från en punkt till en ruta */
  till(i: number, j: number, x: number, z: number) {
    const [v, n, o, s] = this.lage(i, j)
    return Math.hypot(Math.max(v - x, 0, x - o), Math.max(n - z, 0, z - s))
  }

  get gator() {
    return (this.allaGator ??= [...this.rutor.values()].flatMap((r) => r.gator))
  }
}

/** Punkt i spelvärlden: x österut, z söderut, i meter. */
export interface Punkt {
  x: number
  z: number
}

export const HOJD_VAG = 0
export const HOJD_TROTTOAR = 0.1
/** Så djupt är vattnet */
export const DJUP = 5.5

async function hamta<T>(fil: string): Promise<T> {
  // Ett nytt försök om nätet hickar till
  for (let forsok = 0; ; forsok++) {
    try {
      const svar = await fetch(`./karta/${fil}.json`)
      if (!svar.ok) throw new Error(`Kartan kunde inte laddas (${svar.status})`)
      return await svar.json()
    } catch (fel) {
      if (forsok === 2) throw fel
      await new Promise((r) => setTimeout(r, 700 * (forsok + 1)))
    }
  }
}

export const laddaIndex = () => hamta<Kartindex>('index')
export const laddaFjarran = () => hamta<Fjarran>('fjarr')
export async function laddaRuta(i: number, j: number, kor: boolean): Promise<Ruta> {
  return { ...(await hamta<Ruta>(`${i}_${j}`)), i, j, kor }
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

/** Avstånd in till spelområdets kant, negativt utanför. */
export function tillKant(karta: Karta, x: number, z: number) {
  const { x0, y0, sida } = karta.index
  const i = Math.floor((x - x0) / sida)
  const j = Math.floor((-z - y0) / sida)
  const inne = karta.finns.get(`${i}_${j}`) === true
  let d: number = sida
  for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if ((karta.finns.get(`${i + a}_${j + b}`) === true) !== inne) d = Math.min(d, karta.till(i + a, j + b, x, z))
  return inne ? d : -d
}

/** Vattenytans höjd på en plats, eller null på land. */
export function vattenniva(karta: Karta, x: number, z: number): number | null {
  for (const v of karta.rutor.get(karta.nyckel(x, z))?.vatten ?? []) if (iPolygon(v.p, x, z)) return v.y !== undefined ? v.y / 100 : forsniva(karta, z)
  return null
}

export function forsniva(karta: Karta, z: number) {
  const f = karta.index.fors
  const y = -z
  if (y >= f[0][0]) return f[0][1] / 100
  for (let i = 0; i + 1 < f.length; i++)
    if (y >= f[i + 1][0]) return (f[i + 1][1] + ((f[i][1] - f[i + 1][1]) * (y - f[i + 1][0])) / (f[i][0] - f[i + 1][0])) / 100
  return f[f.length - 1][1] / 100
}

/** Närmaste plats att ställa tillbaka bilen på: en gata som inte går över vatten och inte ligger vid kartkanten. */
export function aterstallningsplats(karta: Karta, x: number, z: number, onskadRiktning = 0): { x: number; z: number; riktning: number } {
  let bast = { x, z, riktning: onskadRiktning }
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
        const d = Math.hypot(px - x, pz - z)
        if (d >= langst || tillKant(karta, px, pz) < 25) continue
        if (vattenniva(karta, px, pz) !== null) continue
        langst = d
        bast = { x: px, z: pz, riktning: Math.atan2(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z) }
      }
    }
  }
  if (Math.cos(bast.riktning - onskadRiktning) < 0) bast.riktning += Math.PI
  return bast
}
