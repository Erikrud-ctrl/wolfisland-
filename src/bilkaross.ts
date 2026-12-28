import * as THREE from 'three'
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Bilmodell } from './bilar'
import { skylt } from './texturer'

export interface Bilvisning {
  grupp: THREE.Group
  /** Hjul i ordningen vänster fram, höger fram, vänster bak, höger bak */
  hjul: THREE.Group[]
  bromsljus: THREE.MeshStandardMaterial
  lack: THREE.MeshPhysicalMaterial
  slang(): void
}

const mjuk = (t: number) => t * t * (3 - 2 * t)

/**
 * Bygger en bil av sidoprofilen i modellen. Origo ligger på marken mitt mellan
 * axlarna, +z är framåt, +y uppåt och +x åt vänster.
 */
export function byggBil(m: Bilmodell, farg: string): Bilvisning {
  const grupp = new THREE.Group()
  const zNoll = m.overhang + m.hjulbas / 2
  const midja = m.hytt[0][1]
  const halvB = m.bredd / 2

  // Avsmalning mot fram och bak samt uppåt i hytten
  const smalna = (g: THREE.BufferGeometry) => {
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i)
      const y = p.getY(i)
      const t = Math.abs(z - (zNoll - m.langd / 2)) / (m.langd / 2)
      let f = 1 - 0.13 * mjuk(Math.max(0, Math.min(1, (t - 0.62) / 0.38)))
      if (y > midja) f *= 1 - m.smalna * ((y - midja) / (m.hojd - midja))
      else if (y < 0.5) f *= 1 - 0.05 * ((0.5 - y) / 0.3)
      else f *= 1 - 0.025 * ((y - 0.5) / Math.max(0.1, midja - 0.5))
      p.setX(i, p.getX(i) * f)
    }
    return g
  }
  /** Drar ut en sidoprofil över bilens bredd. */
  const finfordela = new TessellateModifier(0.28, 6)
  const profil = (yttre: [number, number][], bredd: number, fas: number) => {
    const s = new THREE.Shape(yttre.map(([x, y]) => new THREE.Vector2(zNoll - x, y)))
    const g = new THREE.ExtrudeGeometry(s, {
      depth: bredd - fas * 2, steps: 4, curveSegments: 10,
      bevelEnabled: fas > 0, bevelSize: fas, bevelThickness: fas, bevelOffset: -fas, bevelSegments: 3,
    })
    g.translate(0, 0, -(bredd - fas * 2) / 2)
    // (längs, upp, djup) -> (-djup, upp, längs)
    g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1))
    g.deleteAttribute('uv')
    // Fina trianglar gör att avsmalningen blir jämn i plåten
    return toCreasedNormals(smalna(finfordela.modify(g)), 0.45)
  }
  const lada = (b: number, h: number, l: number, x: number, y: number, langs: number) => {
    const g = new THREE.BoxGeometry(b, h, l, 4, 6, 4).toNonIndexed()
    g.translate(x, y, zNoll - langs)
    return smalna(g)
  }
  const visa = (g: THREE.BufferGeometry | THREE.BufferGeometry[], mat: THREE.Material) => {
    const n = new THREE.Mesh(Array.isArray(g) ? mergeGeometries(g) : g, mat)
    n.castShadow = true
    n.receiveShadow = true
    grupp.add(n)
    return n
  }

  const lack = new THREE.MeshPhysicalMaterial({ color: farg, metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.04 })
  const glas = new THREE.MeshStandardMaterial({ color: '#0b0f12', roughness: 0.04, metalness: 0.4 })
  const svart = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.75, side: THREE.DoubleSide })
  const krom = new THREE.MeshStandardMaterial({ color: '#c3c7c9', roughness: 0.22, metalness: 0.95 })
  const stralkastare = new THREE.MeshStandardMaterial({ color: '#e9eef0', roughness: 0.06, metalness: 0.3, emissive: '#fff4dc', emissiveIntensity: 0.55 })
  const bromsljus = new THREE.MeshStandardMaterial({ color: '#7d0c0c', roughness: 0.18, emissive: '#ff1a10', emissiveIntensity: 0.12 })

  // --- Kaross med hjulhus --------------------------------------------------
  const kontur: [number, number][] = [...m.kaross]
  const rh = m.hjulradie + 0.055
  const underkant = m.markfri
  const hy = m.hjulradie
  const dx = Math.sqrt(Math.max(0, rh * rh - (hy - underkant) ** 2))
  kontur.push([m.kaross[m.kaross.length - 1][0] - 0.12, underkant])
  for (const axel of [m.overhang + m.hjulbas, m.overhang]) {
    const v0 = Math.atan2(underkant - hy, dx)
    const v1 = Math.PI - v0
    for (let i = 0; i <= 18; i++) {
      const v = v0 + ((v1 - v0) * i) / 18
      kontur.push([axel + Math.cos(v) * rh, hy + Math.sin(v) * rh])
    }
  }
  kontur.push([m.kaross[0][0] + 0.12, underkant])
  visa(profil(kontur, m.bredd, 0.045), lack)

  // --- Hytt ------------------------------------------------------------------
  const hyttB = m.bredd - 0.05
  visa(profil([...m.hytt, [m.hytt.at(-1)![0], midja - 0.05], [m.hytt[0][0], midja - 0.05]], hyttB, 0.035), lack)
  const sidorutor: THREE.BufferGeometry[] = []
  for (const r of m.rutor)
    for (const s of [1, -1]) {
      const g = finfordela.modify(new THREE.ShapeGeometry(new THREE.Shape(r.map(([x, y]) => new THREE.Vector2(zNoll - x, y)))))
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count; i++) p.setXYZ(i, s * (hyttB / 2 + 0.006), p.getY(i), p.getX(i))
      smalna(g)
      g.computeVertexNormals()
      sidorutor.push(g)
    }

  // Vind- och bakruta ligger strax utanför hyttens lutande ytor
  const ruta = (a: [number, number], b: [number, number], ut: number, marg: number, x0 = 0.1 - halvB, x1 = halvB - 0.1) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const ux = (b[0] - a[0]) / L
    const uy = (b[1] - a[1]) / L
    const nx = -uy * ut
    const ny = ux * ut * Math.sign(ut)
    const g = new THREE.PlaneGeometry(1, 1, 6, 4)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5
      const v = p.getY(i) + 0.5
      const s = marg + v * (L - marg * 2)
      p.setXYZ(i, x0 + u * (x1 - x0), a[1] + uy * s + Math.abs(ny), zNoll - (a[0] + ux * s + nx))
    }
    smalna(g)
    g.computeVertexNormals()
    return g
  }
  const glasTva = glas.clone()
  glasTva.side = THREE.DoubleSide
  visa(sidorutor, glasTva)
  const h = m.hytt
  visa(ruta(h[0], h[1], 0.012, m.id === 'skapbil' ? 0.13 : 0.09), glasTva)
  if (m.id !== 'skapbil') visa(ruta(h.at(-1)!, h.at(-2)!, -0.012, 0.08), glasTva)

  // --- Detaljer -----------------------------------------------------------------
  const nos = Math.min(...m.kaross.map((p) => p[0]))
  const framVid = (y: number) => kantVid(m.kaross.slice(0, Math.ceil(m.kaross.length / 2)), y)
  const bakVid = (y: number) => kantVid(m.kaross.slice(Math.floor(m.kaross.length / 2)), y)
  const fl = m.framljus
  const bl = m.bakljus
  const xf = halvB - 0.1 - fl.b / 2
  const xb = halvB - 0.07 - bl.b / 2
  /** Platta som följer karossens front eller akter mellan två höjder. */
  const platta = (fram: boolean, y0: number, y1: number, x: number, b: number, ut = 0.008) => {
    const vid = fram ? framVid : bakVid
    const g = new THREE.PlaneGeometry(1, 1, 6, 12)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const y = y0 + (p.getY(i) + 0.5) * (y1 - y0)
      const lutning = (vid(y + 0.01) - vid(y - 0.01)) / 0.02
      const n = ut / Math.hypot(1, lutning)
      p.setXYZ(i, x + p.getX(i) * b, y + (fram ? n : -n) * lutning, zNoll - vid(y) + (fram ? n : -n))
    }
    smalna(g)
    g.computeVertexNormals()
    return g
  }
  for (const mat of [stralkastare, bromsljus]) mat.side = THREE.DoubleSide
  visa([1, -1].map((s) => platta(true, fl.y - fl.h / 2, fl.y + fl.h / 2, s * xf, fl.b)), stralkastare)
  visa([1, -1].map((s) => platta(false, bl.y - bl.h / 2, bl.y + bl.h / 2, s * xb, bl.b)), bromsljus)
  const mork: THREE.BufferGeometry[] = []
  const gb = (xf - fl.b / 2) * 2 - 0.06
  mork.push(platta(true, fl.y - fl.h * 0.45, fl.y + fl.h * 0.45, 0, gb, 0.007).toNonIndexed())
  mork.push(lada(m.bredd * 0.72, 0.12, 0.2, 0, m.markfri + 0.14, framVid(m.markfri + 0.14) + 0.09))
  // Underrede och hjulhus
  mork.push(lada(m.bredd - 0.62, m.hjulradie * 1.75 - m.markfri, m.langd - 0.7, 0, (m.hjulradie * 1.75 + m.markfri) / 2, m.langd / 2))
  mork.push(lada(m.bredd - 0.1, 0.05, m.hjulbas - rh * 2 - 0.04, 0, m.markfri - 0.005, m.overhang + m.hjulbas / 2))
  if (m.svartStotfangare) {
    const y = m.kaross[1][1] + 0.02
    mork.push(lada(m.bredd + 0.02, 0.17, 0.34, 0, y, nos + 0.14), lada(m.bredd + 0.02, 0.17, 0.34, 0, y, m.langd - 0.14))
  }
  // Dörrspringor, lister och handtag
  const sida = (langs: number, y: number, l: number, hojd: number) => {
    for (const s of [1, -1]) mork.push(lada(0.012, hojd, l, s * (halvB - 0.0045), y, langs))
  }
  const dorrar = m.rutor.length > 1 || m.id === 'skapbil' ? [m.rutor[0][0][0] - 0.12, m.rutor[0].at(-1)![0] + 0.04] : [m.rutor[0][0][0] - 0.1, 2.95]
  if (m.rutor.length > 1 && m.id !== 'kantig') dorrar.push(Math.min(m.rutor[1].at(-1)![0], m.overhang + m.hjulbas - rh - 0.02))
  for (const d of dorrar) sida(d, (midja + m.markfri) / 2 + 0.05, 0.012, midja - m.markfri - 0.16)
  sida(m.overhang + m.hjulbas / 2, m.markfri + 0.3, m.hjulbas - rh * 2 - 0.05, m.svartStotfangare ? 0.05 : 0.012)
  for (const d of dorrar.slice(1)) for (const s of [1, -1]) mork.push(lada(0.035, 0.035, 0.17, s * (halvB - 0.005), midja - 0.1, d - 0.15))
  if (m.flak) {
    const [a, b] = [m.hytt.at(-1)![0] + 0.1, m.langd - 0.22]
    mork.push(lada(m.bredd - 0.22, 0.03, b - a, 0, midja + 0.045, (a + b) / 2))
  }
  if (m.spoiler) mork.push(lada(m.bredd * 0.8, 0.035, 0.2, 0, bakVid(midja - 0.1) > 0 ? m.kaross.at(-5)![1] + 0.09 : midja, m.langd - 0.2), lada(m.bredd * 0.7, 0.1, 0.05, 0, m.kaross.at(-5)![1] + 0.04, m.langd - 0.2))
  visa(mork, svart)

  const speglar: THREE.BufferGeometry[] = []
  for (const s of [1, -1]) {
    const g = new THREE.SphereGeometry(0.1, 10, 8).toNonIndexed()
    g.scale(1.05, 0.75, 0.6)
    g.translate(s * (halvB + 0.05), midja + 0.1, zNoll - m.rutor[0][0][0] - 0.06)
    speglar.push(g)
  }
  visa(speglar, m.svartStotfangare ? svart : lack)
  const list = [-0.45, 0.4].map((k) => platta(true, fl.y + fl.h * k, fl.y + fl.h * k + 0.012, 0, gb, 0.013))
  const kromTva = krom.clone()
  kromTva.side = THREE.DoubleSide
  visa(list, kromTva)
  const rorg = new THREE.CylinderGeometry(0.035, 0.035, 0.18, 10).rotateX(Math.PI / 2)
  rorg.translate(-m.bredd * 0.28, m.markfri + 0.04, zNoll - m.langd + 0.05)
  visa(rorg, krom)

  // --- Registreringsskyltar --------------------------------------------------------
  const skyltmat = new THREE.MeshStandardMaterial({ map: skylt('THN 461'), roughness: 0.5 })
  const yS = Math.max(m.markfri + 0.24, m.kaross[1][1])
  const fram = new THREE.PlaneGeometry(0.52, 0.114).translate(0, yS, zNoll - nos + 0.045)
  const yB = m.bakljus.y - (m.bakljus.b > 0.4 ? 0.22 : 0.1)
  const bak = new THREE.PlaneGeometry(0.52, 0.114).rotateY(Math.PI).translate(0, yB, zNoll - bakVid(yB) - 0.02)
  visa([fram, bak], skyltmat)

  // --- Hjul ----------------------------------------------------------------------------
  const r = m.hjulradie
  const b = m.hjulbredd
  const falg = r * (m.id === 'sport' || m.id === 'sedan' ? 0.74 : 0.66)
  const dackProfil = [[falg, -b / 2], [r * 0.93, -b / 2], [r, -b / 2 + 0.03], [r, b / 2 - 0.03], [r * 0.93, b / 2], [falg, b / 2]].map(([x, y]) => new THREE.Vector2(x, y))
  const dack = new THREE.LatheGeometry(dackProfil, 32).rotateZ(-Math.PI / 2)
  const falgdelar: THREE.BufferGeometry[] = []
  falgdelar.push(new THREE.LatheGeometry([[falg * 0.9, b / 2 - 0.05], [falg * 0.93, b / 2 - 0.004], [falg * 1.01, b / 2 - 0.004]].map(([x, y]) => new THREE.Vector2(x, y)), 32).rotateZ(-Math.PI / 2).toNonIndexed())
  const ekrar = m.id === 'sport' ? 10 : m.svartStotfangare ? 8 : 5
  for (let i = 0; i < ekrar; i++) {
    const e = new THREE.BoxGeometry(0.03, falg * 0.86, (falg * 1.5) / ekrar + 0.012).toNonIndexed()
    e.translate(b / 2 - 0.035, falg * 0.5, 0)
    e.rotateX((i / ekrar) * Math.PI * 2)
    falgdelar.push(e)
  }
  falgdelar.push(new THREE.CylinderGeometry(falg * 0.24, falg * 0.24, 0.05, 16).rotateZ(Math.PI / 2).translate(b / 2 - 0.035, 0, 0).toNonIndexed())
  const falgG = mergeGeometries(falgdelar)
  const skiva = new THREE.CylinderGeometry(falg * 0.97, falg * 0.97, 0.02, 24).rotateZ(Math.PI / 2).translate(b / 2 - 0.09, 0, 0)
  const gummi = new THREE.MeshStandardMaterial({ color: '#151516', roughness: 0.92, side: THREE.DoubleSide })
  const aluminium = new THREE.MeshStandardMaterial({ color: '#b4b8ba', roughness: 0.32, metalness: 0.85, side: THREE.DoubleSide })
  const navmork = new THREE.MeshStandardMaterial({ color: '#26282a', roughness: 0.6, metalness: 0.5 })
  const hjul: THREE.Group[] = []
  for (let i = 0; i < 4; i++) {
    const yttre = new THREE.Group()
    const snurr = new THREE.Group()
    snurr.name = 'snurr'
    const vand = new THREE.Group()
    for (const [g, mat] of [[dack, gummi], [falgG, aluminium], [skiva, navmork]] as const) {
      const n = new THREE.Mesh(g, mat)
      n.castShadow = g === dack
      vand.add(n)
    }
    if (i % 2 === 1) vand.rotation.y = Math.PI
    snurr.add(vand)
    yttre.add(snurr)
    yttre.position.set((i % 2 === 0 ? 1 : -1) * sparvidd(m) / 2, r, (i < 2 ? 1 : -1) * (m.hjulbas / 2))
    grupp.add(yttre)
    hjul.push(yttre)
  }

  return {
    grupp,
    hjul,
    bromsljus,
    lack,
    slang() {
      grupp.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose()
          const mat = o.material as THREE.MeshStandardMaterial
          mat.map?.dispose()
          mat.dispose()
        }
      })
      grupp.removeFromParent()
    },
  }
}

export function sparvidd(m: Bilmodell) {
  return m.bredd - m.hjulbredd - 0.06
}

/** Konturens läge i längdled på en viss höjd. */
function kantVid(k: [number, number][], y: number) {
  for (let i = 0; i + 1 < k.length; i++) {
    const [a, b] = [k[i], k[i + 1]]
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])
  }
  return k[0][0]
}
