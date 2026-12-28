import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { aterstallningsplats, iPolygon, narmasteGata, triangulera, type Karta } from './karta'

const karta: Karta = JSON.parse(readFileSync(new URL('../public/karta.json', import.meta.url), 'utf8'))

describe('kartan över Trollhättan', () => {
  it('täcker 1 x 1 km och anger OpenStreetMap som källa', () => {
    expect(karta.halv).toBe(500)
    expect(karta.kalla).toContain('OpenStreetMap')
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain('https://www.openstreetmap.org/copyright')
  })

  it('innehåller kända gator, hus och vatten', () => {
    const namn = new Set(karta.gator.map((g) => g.n))
    for (const n of ['Strandgatan', 'Storgatan', 'Drottninggatan', 'Föreningsgatan']) expect(namn).toContain(n)
    expect(karta.hus.filter((h) => h.k).length).toBeGreaterThan(200)
    expect(karta.vatten.length).toBeGreaterThan(0)
  })

  it('ger trianglar vars yta stämmer med polygonernas', () => {
    const { pos, index } = triangulera(karta.vag, 0)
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
    const facit = karta.vag.reduce((s, [y, ...hal]) => s + ring(y) - hal.reduce((t, h) => t + ring(h), 0), 0)
    expect(Math.abs(yta - facit) / facit).toBeLessThan(0.01)
  })

  it('ställer alltid tillbaka bilen på torr gata inom området', () => {
    for (let x = -600; x <= 600; x += 150)
      for (let z = -600; z <= 600; z += 150) {
        const p = aterstallningsplats(karta, x, z)
        expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThanOrEqual(475)
        expect(karta.vatten.some((v) => iPolygon(v, p.x, p.z))).toBe(false)
        expect(narmasteGata(karta.gator, p.x, p.z)!.avstand).toBeLessThan(0.1)
      }
  })
})
