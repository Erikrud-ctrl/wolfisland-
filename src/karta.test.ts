import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { aterstallningsplats, Karta, narmasteGata, punkter, tillKant, triangulera, vattenniva, type Kartindex, type Ruta } from './karta'
import { Terrang } from './terrang'

const las = (namn: string) => JSON.parse(readFileSync(new URL(`../public/karta/${namn}.json`, import.meta.url), 'utf8'))
const index: Kartindex = las('index')
const karta = new Karta(index)
const terrang = new Terrang(index)
const rutor: Ruta[] = index.rutor.map(([i, j, k]) => ({ ...las(`${i}_${j}`), i, j, kor: !!k }))
for (const r of rutor) {
  karta.lagg(r)
  terrang.lagg(r)
}
const STAD = '1_2'

describe('kartan över Trollhättan och Vargön', () => {
  it('täcker centrum, fallen och Olidan och anger källorna', () => {
    expect(tillKant(karta, 0, 0)).toBeGreaterThan(400)
    expect(tillKant(karta, -917, 1001)).toBeGreaterThan(0)
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain('Copernicus DEM')
    expect(index.kalla).toContain('OpenStreetMap')
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain('https://www.openstreetmap.org/copyright')
  })

  it('innehåller kända gator, hus och vatten', () => {
    const namn = new Set(karta.gator.map((g) => g.n))
    for (const n of ['Strandgatan', 'Storgatan', 'Drottninggatan', 'Föreningsgatan', 'Flygfältsvägen', 'Storegårdsvägen', 'Hallebergsvägen', 'Lokes väg']) expect(namn).toContain(n)
    const hus = new Set(rutor.flatMap((r) => r.hus.map((h) => h.n)))
    for (const n of ['Olidans kraftverk', 'Hojums kraftverk', 'Trollhättans kyrka', 'Oden Galleria', 'Trollhättans Stadshus', 'Högskolan Väst', 'Folkets hus']) expect(hus).toContain(n)
  })

  it('ger trianglar vars yta stämmer med polygonernas', () => {
    const { pos, index } = triangulera(karta.rutor.get(STAD)!.vag, 0)
    let yta = 0
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
      const n = (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2])
      expect(n).toBeGreaterThan(0) // ovansidan uppåt
      yta += n / 2
    }
    const ring = (r: number[]) => {
      let s = 0
      for (let i = 0; i < r.length; i += 2) s += r[i] * r[(i + 3) % r.length] - r[(i + 2) % r.length] * r[i + 1]
      return Math.abs(s) / 2e4
    }
    const facit = karta.rutor.get(STAD)!.vag.reduce((s, [y, ...hal]) => s + ring(y) - hal.reduce((t, h) => t + ring(h), 0), 0)
    expect(Math.abs(yta - facit) / facit).toBeLessThan(0.01)
  })

  it('ställer alltid tillbaka bilen på torr gata inom området', () => {
    for (let x = -1100; x <= 600; x += 170)
      for (let z = -600; z <= 1180; z += 170) {
        const p = aterstallningsplats(karta, x, z)
        expect(tillKant(karta, p.x, p.z)).toBeGreaterThanOrEqual(25)
        expect(vattenniva(karta, p.x, p.z)).toBeNull()
        expect(narmasteGata(karta.gator, p.x, p.z)!.avstand).toBeLessThan(0.1)
      }
  })

  it('har en sammanhängande väg till Vargön på körbar, byggd och torr mark', () => {
    const p = punkter(index.rutt)
    let langd = 0
    for (let i = 0; i + 1 < p.length; i++) {
      const L = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z)
      langd += L
      for (let s = 0; s < L; s += 5) {
        const [x, z] = [p[i].x + ((p[i + 1].x - p[i].x) * s) / L, p[i].z + ((p[i + 1].z - p[i].z) * s) / L]
        expect(karta.finns.get(karta.nyckel(x, z)), `${x},${z}`).toBe(true)
        expect(narmasteGata(karta.gator, x, z, (g) => g.k !== 'pedestrian')!.avstand, `${x},${z}`).toBeLessThan(1)
        const w = vattenniva(karta, x, z)
        if (w !== null) expect(terrang.hojd(x, z)).toBeGreaterThan(w + 0.7)
      }
    }
    expect(langd).toBeGreaterThan(12000)
  })

  it('har höjder som möts i skarven mellan rutorna', () => {
    const n = Math.round(index.sida / index.ruta)
    const v = (r: Ruta, a: number, b: number) => r.z[(b + 1) * (n + 3) + a + 1]
    for (const r of rutor) {
      const ost = karta.rutor.get(`${r.i + 1}_${r.j}`)
      const norr = karta.rutor.get(`${r.i}_${r.j + 1}`)
      for (let k = 0; k <= n; k++) {
        if (ost) expect(v(r, n, k)).toBe(v(ost, 0, k))
        if (norr) expect(v(r, k, n)).toBe(v(norr, k, 0))
      }
    }
  })
})

describe('terrängen', () => {
  const t = terrang

  it('har rätt höjd på kända platser', () => {
    // Meter relativt 40 m över havet
    expect(t.hojd(0, 0)).toBeGreaterThan(1)
    expect(t.hojd(0, 0)).toBeLessThan(10)
    expect(t.hojd(-900, 0)).toBeGreaterThan(35)
    expect(t.hojd(-917, 1001)).toBeLessThan(-15)
  })

  it('ligger ovanför vattnet på alla bilvägar', () => {
    for (const g of karta.gator) {
      if (g.k === 'pedestrian') continue
      for (const p of punkter(g.p)) {
        const w = vattenniva(karta, p.x, p.z)
        if (w !== null && tillKant(karta, p.x, p.z) > 0) expect(t.hojd(p.x, p.z) - w, `${g.n} ${p.x},${p.z}`).toBeGreaterThan(0.7)
      }
    }
  })

  it('delar trianglar utan att ytan ändras, och varje bit är plan', () => {
    let yta = 0
    t.skar([[-3, 2], [71, 9], [20, 88]], (p) => {
      for (let i = 1; i + 1 < p.length; i++) yta += Math.abs((p[i][0] - p[0][0]) * (p[i + 1][1] - p[0][1]) - (p[i + 1][0] - p[0][0]) * (p[i][1] - p[0][1])) / 2
      const c = [0, 1].map((k) => p.reduce((s, q) => s + q[k], 0) / p.length)
      const medel = p.reduce((s, q) => s + t.hojd(q[0], q[1]), 0) / p.length
      expect(t.hojd(c[0], c[1])).toBeCloseTo(medel, 3)
    })
    expect(yta).toBeCloseTo(Math.abs(74 * 86 - 23 * 7) / 2, 2)
  })
})
