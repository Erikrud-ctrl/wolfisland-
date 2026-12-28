import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { BILAR, type Bilmodell } from './bilar'
import { Bilfysik, STEG, dackkurva, type Reglage } from './fysik'

const STILLA: Reglage = { gas: 0, broms: 0, ratt: 0, handbroms: false }

function provbana(m: Bilmodell) {
  const varld = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  varld.timestep = STEG
  varld.createCollider(RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setTranslation(0, -1, 0))
  const bil = new Bilfysik(RAPIER, varld, m, new Map(), { x: 0, z: 0, riktning: 0 })
  varld.step()
  const kor = (sek: number, r: Partial<Reglage>, varje?: () => void) => {
    for (let i = 0; i < sek / STEG; i++) {
      bil.steg({ ...STILLA, ...r })
      varld.step()
      varje?.()
    }
  }
  return { bil, kor }
}

beforeAll(() => RAPIER.init())

describe('däckkurvan', () => {
  it('toppar och avtar sedan', () => {
    expect(dackkurva(0)).toBe(0)
    expect(dackkurva(0.17)).toBeGreaterThan(0.95)
    expect(dackkurva(0.8)).toBeLessThan(dackkurva(0.17))
  })
})

describe('nitro', () => {
  it('ger extra fart, tar slut och fylls på igen', () => {
    const [utan, med] = [provbana(BILAR[0]), provbana(BILAR[0])]
    for (const p of [utan, med]) p.kor(1, {})
    utan.kor(3, { gas: 1 })
    med.kor(3, { gas: 1, nitro: true })
    expect(med.bil.fart).toBeGreaterThan(utan.bil.fart + 5)
    med.kor(2, { gas: 1, nitro: true })
    expect(med.bil.nitro).toBeLessThan(0.05)
    med.kor(15, {})
    expect(med.bil.nitro).toBe(1)
  })
})

describe.each(BILAR)('$namn', (m) => {
  it('står stilla på hjulen', () => {
    const { bil, kor } = provbana(m)
    kor(3, {})
    const t = bil.kropp.translation()
    expect(Math.abs(t.y)).toBeLessThan(0.05)
    expect(Math.hypot(t.x, t.z)).toBeLessThan(0.1)
    expect(bil.hjul.every((h) => h.kontakt)).toBe(true)
  })

  it('accelererar, bromsar och backar rimligt', () => {
    const { bil, kor } = provbana(m)
    kor(1, {})
    let t100 = 0
    let tid = 0
    kor(30, { gas: 1 }, () => {
      tid += STEG
      if (!t100 && bil.fart > 100 / 3.6) t100 = tid
    })
    expect(Math.abs(bil.kropp.translation().x)).toBeLessThan(2)
    let tid2 = 0
    while (bil.fart > 100 / 3.6 && tid2 < 30) {
      kor(STEG, { broms: 1 })
      tid2 += STEG
    }
    const z = bil.kropp.translation().z
    while (bil.fart > 0.3 && tid2 < 60) {
      kor(STEG, { broms: 1 })
      tid2 += STEG
    }
    const stracka = bil.kropp.translation().z - z
    kor(3, { broms: 1 })

    expect(t100).toBeGreaterThan(3.5)
    expect(t100).toBeLessThan(18)
    expect(stracka).toBeGreaterThan(30)
    expect(stracka).toBeLessThan(62)
    expect(bil.fart).toBeLessThan(-1)
    expect(bil.fart).toBeGreaterThan(-12)
  })

  it('svänger åt rätt håll utan att välta', () => {
    const { bil, kor } = provbana(m)
    kor(1, {})
    while (bil.fart < 70 / 3.6) kor(0.1, { gas: 1 })
    let minUpp = 1
    let g = 0
    kor(2.5, { ratt: 1, gas: 0.2 }, () => {
      const r = bil.kropp.rotation()
      minUpp = Math.min(minUpp, 1 - 2 * (r.x * r.x + r.z * r.z))
      g = Math.max(g, Math.abs(bil.kropp.angvel().y * bil.fart) / 9.81)
    })

    expect(bil.kropp.translation().x).toBeGreaterThan(3)
    expect(minUpp).toBeGreaterThan(0.95)
  })
})
