import { ersattsAvLokes, paGarden } from './lokes'
import { horn, kopia, stallUpp, taNer, type Valtbar } from './valtbart'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { BILAR } from './bilar'
import { brunnar, grus, overgang } from './texturer'
import { byggParkerad, markskugga } from './bilkaross'
import { delat } from './delat'
import { byggFjarrbil } from './fjarrbil'
import { HOJD_TROTTOAR, HOJD_VAG, narmasteGata, punkter, tillKant, vattenniva, type Karta, type Ruta } from './karta'
import { medLampljus } from './ljus'
import type { Terrang } from './terrang'
import type { Bygge } from './varld'

type Lada = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, vinkel: number, friktion?: number) => void

interface Bit { ax: number; az: number; bx: number; bz: number; b: number; g: number }

const BILFARG = ['#1a1c1f', '#8d9296', '#b9bcba', '#c9c9c3', '#5c6266', '#7d1c1c', '#1d3a6e', '#2f4a3a', '#a08e6c', '#23344a', '#b8bcbe', '#40464b']

/** Slumptal som alltid blir likadana för samma plats. */
const slump = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return s - Math.floor(s)
}

/** Parkerade bilar, cyklar, papperskorgar, affischpelare, elskåp och gatuskyltar. */
interface Plats { m: THREE.Matrix4; f: THREE.Color; x: number; z: number }
const sorter = BILAR.filter((b) => ['kantig', 'herrgard', 'sedan', 'smabil', 'suv', 'skapbil'].includes(b.id))
const alltpark: Set<Plats>[] = sorter.map(() => new Set())
const lack = () => delat('parklack', () => medLampljus(new THREE.MeshPhysicalMaterial({ metalness: 0.5, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.05 })))
const ovrigt = () => delat('parkovrigt', () => medLampljus(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 })))
const rutglas = () => delat('parkglas', () => medLampljus(new THREE.MeshPhysicalMaterial({ color: '#0b0f12', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.01 })))
/** På mobil ritas hela bilen i ett svep: hörnfärgen säger vad som är plåt, glas och övrigt */
const helbil = () => delat('parkhel', () => {
  const m = medLampljus(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.15 }))
  const forut = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    forut.call(m, s, r)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sort; varying float vSort;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n vSort = sort;\n #ifdef USE_INSTANCING_COLOR\n vColor.rgb = sort > 0.75 ? instanceColor.rgb : color.rgb;\n #endif')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSort;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = vSort > 0.75 ? 0.22 : vSort > 0.25 ? 0.07 : 0.6;')
  }
  m.customProgramCacheKey = () => 'helbil'
  return m
})
function helform(b: { plat: THREE.BufferGeometry; resten: THREE.BufferGeometry; rutor: THREE.BufferGeometry }) {
  const g = mergeGeometries(([[b.plat, 1, '#ffffff'], [b.rutor, 0.5, '#0b0f12'], [b.resten, 0, '']] as const).map(([d, sort, f]) => {
    const n = d.getAttribute('position').count
    const c = new THREE.Color(f || '#fff')
    if (f) d.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3))
    d.setAttribute('sort', new THREE.BufferAttribute(new Float32Array(n).fill(sort), 1))
    return d
  }))
  return mergeVertices(g, 1e-3)
}

/** Varje bil vet var den ligger i de grova näten, så att den kan bytas mot en fin variant på nära håll */
const grova = new Map<Plats, [THREE.InstancedMesh, number][]>()
const fina: { platser: Set<Plats>; nat: THREE.InstancedMesh[]; visas: Plats[] }[] = []
const NARA = 2
export const finaBilar = new THREE.Group()

/** De fina bilarna byggs en i taget efter laddningen */
export function byggFina(mobil: boolean, n = 0) {
  const b = byggParkerad(sorter[n], mobil, !mobil)
  const nat = (mobil ? ([[helform(b), helbil()]] as const) : ([[b.plat, lack()], [b.rutor, rutglas()], [b.resten, ovrigt()]] as const)).map(([g, mat]) => {
    const nt = new THREE.InstancedMesh(g, mat, NARA)
    nt.count = 0
    nt.frustumCulled = false
    nt.castShadow = mat === lack() || mobil
    nt.receiveShadow = true
    nt.layers.set(1)
    finaBilar.add(nt)
    return nt
  })
  fina.push({ platser: alltpark[n], nat, visas: [] })
  if (n + 1 < sorter.length) setTimeout(byggFina, 400, mobil, n + 1)
}
const gomd = new THREE.Matrix4().makeScale(0, 0, 0)
export function uppdateraFina(k: THREE.Vector3) {
  for (const f of fina) {
    const nya: Plats[] = []
    for (const p of f.platser) if (Math.hypot(p.x - k.x, p.z - k.z) < 34) nya.push(p)
    nya.sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))
    nya.length = Math.min(NARA, nya.length)
    if (nya.length === f.visas.length && nya.every((p) => f.visas.includes(p))) continue
    for (const [lista, dold] of [[f.visas, false], [nya, true]] as const)
      for (const p of lista) for (const [nt, i] of grova.get(p) ?? []) {
        nt.setMatrixAt(i, dold ? gomd : p.m)
        nt.instanceMatrix.needsUpdate = true
      }
    f.visas = nya
    for (const nt of f.nat) {
      nya.forEach((p, i) => {
        nt.setMatrixAt(i, p.m)
        nt.setColorAt(i, nt.material !== ovrigt() && nt.material !== rutglas() ? p.f : new THREE.Color('#ffffff'))
      })
      nt.count = nya.length
      nt.instanceMatrix.needsUpdate = true
      if (nt.instanceColor) nt.instanceColor.needsUpdate = true
    }
  }
}

export function* byggRekvisita(ruta: Ruta, karta: Karta, T: Terrang, grupp: THREE.Group, lada: Lada, mobil: boolean): Bygge<{ uppdatera(k: THREE.Vector3): void; slapp(): void }> {
  if (!ruta.kor) return { uppdatera() {}, slapp() {} }
  const [VAST, NORR, OST, SODER] = karta.lage(ruta.i, ruta.j)
  const iRuta = (x: number, z: number) => x >= VAST && x < OST && z >= NORR && z < SODER
  const stad = ruta.i < 3 && ruta.j < 4
  // Rutnät över gatorna för att snabbt se om en plats är fri
  const RUTA = 30
  const nat = new Map<string, Bit[]>()
  const gator = ruta.gator.map((g) => ({ ...g, p: punkter(g.p) }))
  gator.forEach((g, nr) => {
    for (let i = 0; i + 1 < g.p.length; i++) {
      const [a, b] = [g.p[i], g.p[i + 1]]
      const bit: Bit = { ax: a.x, az: a.z, bx: b.x, bz: b.z, b: g.b, g: nr }
      for (let x = Math.floor((Math.min(a.x, b.x) - 14) / RUTA); x <= Math.floor((Math.max(a.x, b.x) + 14) / RUTA); x++)
        for (let z = Math.floor((Math.min(a.z, b.z) - 14) / RUTA); z <= Math.floor((Math.max(a.z, b.z) + 14) / RUTA); z++) {
          const k = `${x}|${z}`
          if (!nat.has(k)) nat.set(k, [])
          nat.get(k)!.push(bit)
        }
    }
  })
  const till = (s: Bit, x: number, z: number) => {
    const [dx, dz] = [s.bx - s.ax, s.bz - s.az]
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(s.ax + dx * t - x, s.az + dz * t - z)
  }
  /** Avståndet till närmaste körbanekant, utom för en viss gata */
  const tillGata = (x: number, z: number, utom = -1) => Math.min(20, ...(nat.get(`${Math.floor(x / RUTA)}|${Math.floor(z / RUTA)}`) ?? []).filter((s) => s.g !== utom).map((s) => till(s, x, z) - s.b / 2))
  const hus = new Map<string, { x: number; z: number }[][]>()
  for (const h of ruta.hus) {
    const p = punkter(h.p[0])
    const [x0, x1, z0, z1] = [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.z)), Math.max(...p.map((q) => q.z))]
    for (let x = Math.floor((x0 - 2) / RUTA); x <= Math.floor((x1 + 2) / RUTA); x++) for (let z = Math.floor((z0 - 2) / RUTA); z <= Math.floor((z1 + 2) / RUTA); z++) {
      const k = `${x}|${z}`
      if (!hus.has(k)) hus.set(k, [])
      hus.get(k)!.push(p)
    }
  }
  const friFranHus = (x: number, z: number, d: number) => !paGarden(x, z) && (hus.get(`${Math.floor(x / RUTA)}|${Math.floor(z / RUTA)}`) ?? []).every((p) => {
    let inne = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if (p[i].z > z !== p[j].z > z && x < ((p[j].x - p[i].x) * (z - p[i].z)) / (p[j].z - p[i].z) + p[i].x) inne = !inne
      if (till({ ax: p[i].x, az: p[i].z, bx: p[j].x, bz: p[j].z, b: 0, g: 0 }, x, z) < d) return false
    }
    return !inne
  })
  yield
  const upptaget: [number, number, number][] = [
    ...ruta.gran.map(([x, y]): [number, number, number] => [x / 100, -y / 100, 1.2]),
    ...ruta.lyktor.map(([x, y]): [number, number, number] => [x / 100, -y / 100, 0.5]),
    ...ruta.trad.map(([x, y]): [number, number, number] => [x / 100, -y / 100, 0.7]),
  ]
  const rutor = new Map<string, [number, number, number][]>()
  const ta = (p: [number, number, number]) => {
    const k = `${Math.floor(p[0] / 8)}|${Math.floor(p[1] / 8)}`
    if (!rutor.has(k)) rutor.set(k, [])
    rutor.get(k)!.push(p)
  }
  upptaget.forEach(ta)
  const ledigt = (x: number, z: number, r: number) => {
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [a, b, q] of rutor.get(`${Math.floor(x / 8) + i}|${Math.floor(z / 8) + j}`) ?? []) if (Math.hypot(a - x, b - z) < r + q) return false
    return true
  }

  // Allt delas upp i rutor som bara ritas när kameran är i närheten
  const BIT = 95
  const nara: { n: THREE.Object3D; x: number; z: number; r: number }[] = []
  const iRutor = <P extends { x: number; z: number }>(lista: P[], r: number, bygg: (del: P[]) => THREE.InstancedMesh[]) => {
    const bitar = new Map<string, P[]>()
    for (const p of lista) {
      const k = `${Math.floor(p.x / BIT)}|${Math.floor(p.z / BIT)}`
      if (!bitar.has(k)) bitar.set(k, [])
      bitar.get(k)!.push(p)
    }
    for (const [k, del] of bitar)
      for (const n of bygg(del)) {
        const [i, j] = k.split('|').map(Number)
        n.computeBoundingSphere()
        grupp.add(n)
        nara.push({ n, x: (i + 0.5) * BIT, z: (j + 0.5) * BIT, r })
      }
  }

  // --- Parkerade bilar längs gatorna ---------------------------------------------------
  const platser: Plats[][] = sorter.map(() => [])
  const upp = new THREE.Vector3(0, 1, 0)
  for (const [nr, g] of gator.entries()) {
    yield
    if (!['residential', 'tertiary', 'unclassified', 'secondary', 'living_street'].includes(g.k) || g.b < 6.5 || (!stad && g.k !== 'residential')) continue
    const sida = slump(nr) > 0.5 ? 1 : -1
    let s = 4 + slump(nr + 0.3) * 5
    let langs = 0
    for (let i = 0; i + 1 < g.p.length; i++) {
      const [a, b] = [g.p[i], g.p[i + 1]]
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      for (; s < langs + L; s += 6.1) {
        const nyckel = nr * 31.7 + s
        if (slump(nyckel) > (g.k === 'residential' ? 0.42 : 0.24)) continue
        const t = s - langs
        const n = Math.floor(slump(nyckel * 2.71 + 5.3) * 1.25 * sorter.length) % sorter.length
        const m = sorter[n]
        const [ux, uz] = [(b.x - a.x) / L, (b.z - a.z) / L]
        const ut = (g.b / 2 - m.bredd / 2 - 0.1) * sida
        const [x, z] = [a.x + ux * t - uz * ut, a.z + uz * t + ux * ut]
        if (!iRuta(x, z) || tillKant(karta, x, z) < 14 || Math.hypot(x, z) < 14) continue
        if (t < m.langd / 2 || L - t < m.langd / 2) continue
        if (vattenniva(karta, x, z) !== null) continue
        if (tillGata(x, z, nr) < 5.5 || !friFranHus(x, z, 2) || !ledigt(x, z, 1.6)) continue
        if (ruta.zebra.some(([zx, zy]) => Math.hypot(zx / 100 - x, -zy / 100 - z) < 8)) continue
        // Kaj, bro och ramp får inga bilar
        const nor = new THREE.Vector3(...T.normal(x, z))
        if (nor.y < 0.985) continue
        const riktning = Math.atan2(ux, uz) + (sida > 0 ? Math.PI : 0) + (slump(nyckel + 9) - 0.5) * 0.05
        const rot = new THREE.Quaternion().setFromUnitVectors(upp, nor).multiply(new THREE.Quaternion().setFromAxisAngle(upp, riktning))
        const y = T.hojd(x, z) + HOJD_VAG
        platser[n].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), rot, new THREE.Vector3(1, 1, 1)), f: new THREE.Color(BILFARG[Math.floor(slump(nyckel * 1.618 + 77.7) * BILFARG.length)]), x, z })
        lada(x, y + m.hojd * 0.45, z, m.bredd / 2 - 0.03, m.hojd * 0.45, m.langd / 2 - 0.05, riktning, 0.3)
        ta([x, z, 2.4])
      }
      langs += L
    }
  }

  // --- Bilar på uppfarterna till villorna -------------------------------------------
  const uppfart: { pos: number[]; uv: number[]; index: number[] } = { pos: [], uv: [], index: [] }
  if (!stad) for (const [nr, h] of ruta.hus.entries()) {
    if (nr % 10 === 0) yield
    if (h.t !== 'villa' || ersattsAvLokes(h.p[0]) || slump(nr * 3.1 + h.s) < 0.25) continue
    const p = punkter(h.p[0])
    const c = { x: p.reduce((a, q) => a + q.x, 0) / p.length, z: p.reduce((a, q) => a + q.z, 0) / p.length }
    if (!iRuta(c.x, c.z)) continue
    const v = narmasteGata(ruta.gator, c.x, c.z, (g) => g.k !== 'pedestrian')
    if (!v || v.avstand > 38 || v.avstand < 9) continue
    const [ux, uz] = [(c.x - v.x) / v.avstand, (c.z - v.z) / v.avstand]
    for (const sida of slump(nr) > 0.5 ? [5.5, -5.5, 8, -8] : [-5.5, 5.5, -8, 8]) {
      const n = Math.floor(slump(nr * 2.71 + 5.3) * sorter.length)
      const m = sorter[n]
      const fram = v.gata.b / 2 + m.langd / 2 + 1.6
      const [x, z] = [v.x + ux * fram - uz * sida, v.z + uz * fram + ux * sida]
      const nor = new THREE.Vector3(...T.normal(x, z))
      if (tillGata(x, z) < m.langd / 2 - 0.4 || !friFranHus(x, z, 2.2) || !ledigt(x, z, 1.7) || nor.y < 0.97 || vattenniva(karta, x, z) !== null || tillKant(karta, x, z) < 10) continue
      const riktning = Math.atan2(ux, uz) + (slump(nr + 9) > 0.5 ? Math.PI : 0)
      const y = T.hojd(x, z) + HOJD_TROTTOAR
      platser[n].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromUnitVectors(upp, nor).multiply(new THREE.Quaternion().setFromAxisAngle(upp, riktning)), new THREE.Vector3(1, 1, 1)), f: new THREE.Color(BILFARG[Math.floor(slump(nr * 1.618 + 77.7) * BILFARG.length)]), x, z })
      lada(x, y + m.hojd * 0.45, z, m.bredd / 2 - 0.03, m.hojd * 0.45, m.langd / 2 - 0.05, riktning, 0.3)
      ta([x, z, 2.4])
      // Grusad uppfart från gatan in under bilen
      const [a0, a1] = [v.gata.b / 2 - 0.1, fram + m.langd / 2 + 1]
      const [ox, oz] = [v.x - uz * sida, v.z + ux * sida]
      const hk = ([[a0, -1.6], [a1, -1.6], [a1, 1.6], [a0, 1.6]] as const).map(([l, b]): [number, number] => [ox + ux * l - uz * b, oz + uz * l + ux * b])
      T.skar(hk, (bit) => {
        const bas = uppfart.pos.length / 3
        for (const [px, pz] of bit) {
          uppfart.pos.push(px, T.hojd(px, pz) + HOJD_TROTTOAR + 0.012, pz)
          uppfart.uv.push(px / 4, pz / 4)
        }
        for (let k = 1; k + 1 < bit.length; k++) uppfart.index.push(bas, bas + k, bas + k + 1)
      })
      break
    }
  }
  if (uppfart.index.length) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(uppfart.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uppfart.uv, 2))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(uppfart.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    g.setIndex(uppfart.index)
    const n = new THREE.Mesh(g, uppfartsgrus())
    n.receiveShadow = true
    grupp.add(n)
  }
  yield
  if (mobil) {
    // Skuggfläckarna under alla bilar i en bit ritas tillsammans
    const flack = delat('parkskugga alla', () => {
      const n = markskugga({ ...sorter[0], bredd: 1, langd: 1, overhang: 0, hjulbas: 1 })
      n.geometry.userData.delad = (n.material as THREE.Material).userData.delad = true
      return n
    })
    iRutor(platser.flatMap((l, n) => l.map((p) => ({ x: p.x, z: p.z, p, m: sorter[n] }))), 90, (lista) => {
      const nt = new THREE.InstancedMesh(flack.geometry, flack.material as THREE.Material, lista.length)
      lista.forEach(({ p, m }, i) => nt.setMatrixAt(i, new THREE.Matrix4().makeScale(m.bredd, 1, m.langd).premultiply(new THREE.Matrix4().makeTranslation(0, 0, m.overhang + m.hjulbas / 2 - m.langd / 2)).premultiply(p.m)))
      nt.renderOrder = 1
      return [nt]
    })
    for (const [n, m] of sorter.entries()) {
      if (!platser[n].length) continue
      const form = delat(`helbil ${m.id}`, () => {
        const g = helform(byggFjarrbil(m))
        g.userData.delad = true
        return g
      })
      iRutor(platser[n], 160, (lista) => {
        const nt = new THREE.InstancedMesh(form, helbil(), lista.length)
        lista.forEach((p, i) => {
          nt.setMatrixAt(i, p.m)
          nt.setColorAt(i, p.f)
          grova.set(p, [[nt, i]])
        })
        return [nt]
      })
      yield
    }
  }
  for (const [n, m] of sorter.entries()) {
    if (mobil || !platser[n].length) continue
    for (const p of platser[n]) alltpark[n].add(p)
    const { plat, resten, rutor: glasytor } = delat(`parkerad ${m.id}`, () => {
      const b = byggParkerad(m, mobil)
      for (const g of [b.plat, b.resten, b.rutor]) g.userData.delad = true
      return b
    })
    const sk = delat(`parkskugga ${m.id}`, () => {
      const n = markskugga(m)
      n.geometry.userData.delad = (n.material as THREE.Material).userData.delad = true
      return n
    })
    iRutor(platser[n], mobil ? 150 : 210, (lista) =>
      ([[plat, lack()], [glasytor, rutglas()], [resten, ovrigt()], [sk.geometry, sk.material as THREE.Material]] as const).map(([g, mat]) => {
        const nt = new THREE.InstancedMesh(g, mat, lista.length)
        lista.forEach((p, i) => {
          nt.setMatrixAt(i, p.m)
          if (mat === lack()) nt.setColorAt(i, p.f)
          if (mat !== sk.material) grova.set(p, [...(grova.get(p) ?? []), [nt, i]])
        })
        nt.castShadow = mat === lack()
        nt.receiveShadow = mat !== sk.material
        nt.renderOrder = mat === sk.material ? 1 : 0
        return nt
      }),
    )
    yield
  }

  // --- Smådelar på trottoaren ------------------------------------------------------------
  const { korg, skap, stall, pelare, gemensam } = delat('smadelar', smadelar)
  /** Det som välter när man kör på det */
  const latta: Valtbar[] = []
  const satt = (g: THREE.BufferGeometry, lista: { x: number; z: number; v: number }[], [hx, hy, hz]: number[], vikt = 0) => {
    iRutor(lista, mobil ? 110 : 190, (del) => {
      const n = new THREE.InstancedMesh(g, gemensam, del.length)
      const m = new THREE.Matrix4()
      del.forEach(({ x, z, v }, i) => {
        const y = T.hojd(x, z) + HOJD_TROTTOAR
        n.setMatrixAt(i, m.makeRotationY(v).setPosition(x, y, z))
        if (vikt) latta.push({ x, y, z, r: Math.min(hx, 0.7), vikt, kant: hz, tippar: hx > hz ? v : undefined, visa: kopia(n, i) })
        else lada(x, y + hy, z, hx, hy, hz, v)
      })
      n.castShadow = n.receiveShadow = true
      return [n]
    })
  }
  const fri = (x: number, z: number, r: number) => tillKant(karta, x, z) > 5 && vattenniva(karta, x, z) === null && tillGata(x, z) > r * 0.6 + 0.15 && friFranHus(x, z, r) && ledigt(x, z, r * 0.8)
  const korgar: { x: number; z: number; v: number }[] = []
  const skapen: typeof korgar = []
  const stallen: typeof korgar = []
  const pelarna: typeof korgar = []
  ruta.lyktor.forEach(([cx, cy, lv], i) => {
    // Lyktans arm pekar mot gatan. Längs gatan är vinkelrätt mot den.
    const [x, z, ux, uz] = [cx / 100, -cy / 100, Math.cos(lv), -Math.sin(lv)]
    const plats = (l: number, in_: number) => ({ x: x - uz * l - ux * in_, z: z + ux * l - uz * in_, v: Math.atan2(ux, uz) })
    const lagg = (lista: typeof korgar, p: { x: number; z: number; v: number }, r: number) => {
      if (!fri(p.x, p.z, r)) return
      lista.push(p)
      ta([p.x, p.z, r])
    }
    const s = slump(i * 3.3)
    if (s < 0.4) lagg(korgar, plats(1.3, 0), 0.3)
    if (slump(i * 5.1) < 0.12) lagg(skapen, plats(-3.4, 0.9), 0.7)
    if (slump(i * 7.7) < 0.2) lagg(stallen, plats(5.2, 0.7), 1.3)
    if (slump(i * 9.1) < 0.05) lagg(pelarna, plats(-5, 1), 0.9)
  })
  for (const t of ruta.torg) {
    const p = punkter(t[0])
    p.forEach((q, i) => {
      const [mx, mz] = [p.reduce((s, a) => s + a.x, 0) / p.length, p.reduce((s, a) => s + a.z, 0) / p.length]
      const d = Math.hypot(mx - q.x, mz - q.z)
      const pl = { x: q.x + ((mx - q.x) / d) * 6, z: q.z + ((mz - q.z) / d) * 6, v: i }
      const lista = i % 3 === 0 ? pelarna : i % 3 === 1 ? stallen : korgar
      if (fri(pl.x, pl.z, 1.3)) {
        lista.push(pl)
        ta([pl.x, pl.z, 1.3])
      }
    })
  }
  satt(korg, korgar, [0.22, 0.45, 0.22], 25)
  satt(skap, skapen, [0.55, 0.7, 0.22])
  satt(stall, stallen, [1.6, 0.4, 0.6], 90)
  satt(pelare, pelarna, [0.55, 1.6, 0.55])

  yield
  byggGatuskyltar(gator, T, grupp, (x, z, r) => iRuta(x, z) && fri(x, z, r), latta)
  yield
  if (stad) byggBrunnar(ruta, karta, gator, T, grupp, iRuta)
  byggOvergangar(ruta, T, grupp, fri, latta)
  if (ruta.kor) stallUpp(latta)
  return {
    uppdatera(k: THREE.Vector3) {
      for (const p of nara) p.n.visible = Math.hypot(p.x - k.x, p.z - k.z) < p.r + BIT * 0.7
    },
    slapp() {
      taNer(latta)
      platser.forEach((lista, n) => lista.forEach((p) => {
        alltpark[n].delete(p)
        grova.delete(p)
      }))
    },
  }
}

/** Gruset på uppfarterna. Tar tid att måla, så det görs under laddningen. */
export const uppfartsgrus = () => delat('uppfart', () => medLampljus(new THREE.MeshStandardMaterial({ map: grus(), color: '#cfc9c0', roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })))

function smadelar() {
  const upp = new THREE.Vector3(0, 1, 0)
  const fargad = (g: THREE.BufferGeometry, f: string) => {
    const q = g.index ? g.toNonIndexed() : g
    const c = new THREE.Color(f)
    q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: q.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
    q.deleteAttribute('uv')
    return q
  }
  const box = (b: number, h: number, l: number, x: number, y: number, z: number, f: string) => fargad(new THREE.BoxGeometry(b, h, l).translate(x, y, z), f)
  const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, f: string, n = 14) => fargad(new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z), f)
  const ror = (a: number[], b: number[], r: number, f: string) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
    const g = new THREE.CylinderGeometry(r, r, p.distanceTo(q), 5)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(upp, q.clone().sub(p).normalize()))
    return fargad(g.translate(...p.add(q).multiplyScalar(0.5).toArray()), f)
  }
  const cykel = (x: number, f: string) => {
    const g: THREE.BufferGeometry[] = []
    for (const z of [-0.52, 0.52]) g.push(fargad(new THREE.TorusGeometry(0.33, 0.02, 4, 16).rotateY(Math.PI / 2).translate(x, 0.35, z), '#151617'))
    const [vev, sadel, styre, bak, fram] = [[x, 0.32, -0.06], [x, 0.86, -0.2], [x, 0.9, 0.34], [x, 0.35, -0.52], [x, 0.35, 0.52]]
    g.push(ror(vev, sadel, 0.017, f), ror(vev, [x, 0.76, 0.36], 0.019, f), ror([x, 0.76, -0.17], [x, 0.8, 0.35], 0.017, f), ror(bak, [x, 0.76, -0.17], 0.012, f), ror(bak, vev, 0.012, f), ror(styre, fram, 0.017, f))
    g.push(box(0.13, 0.05, 0.25, x, 0.9, -0.22, '#1d1a18'), box(0.5, 0.025, 0.03, x, 0.95, 0.3, '#8f9497'))
    return g
  }
  const korg = mergeGeometries([cyl(0.25, 0.21, 0.78, 0, 0.44, 0, '#1f6b3c'), cyl(0.27, 0.27, 0.07, 0, 0.84, 0, '#184f2e'), cyl(0.18, 0.18, 0.03, 0, 0.885, 0, '#0c0f0d')])
  const skap = mergeGeometries([box(1.1, 1.25, 0.42, 0, 0.72, 0, '#6d7a70'), box(1.16, 0.06, 0.48, 0, 1.37, 0, '#59645c'), box(0.012, 1.1, 0.43, 0, 0.72, 0.004, '#3c443f'), box(1.0, 0.1, 0.36, 0, 0.05, 0, '#3f4240')])
  const stall = mergeGeometries([...['#a33327', '#2d6a78', '#30343a', '#c9c4b4', '#3d5c39'].flatMap((f, i) => cykel(i * 0.62 - 1.24, f)), box(3.4, 0.04, 0.04, 0, 0.08, 0.6, '#8f9497'), ...[-1.5, 1.5].map((x) => box(0.05, 0.7, 0.05, x, 0.35, 0.6, '#8f9497'))])
  const pelare = mergeGeometries([cyl(0.62, 0.68, 0.35, 0, 0.17, 0, '#22372e', 24), cyl(0.58, 0.58, 2.5, 0, 1.6, 0, '#e8dfc9', 24), cyl(0.72, 0.62, 0.2, 0, 2.93, 0, '#22372e', 24), fargad(new THREE.ConeGeometry(0.72, 0.6, 24).translate(0, 3.33, 0), '#2f5a49'),
    ...['#b3362c', '#24568a', '#d6a02a', '#2b2c30', '#7a4a7c', '#d9d3c4'].map((f, i) => fargad(new THREE.CylinderGeometry(0.592, 0.592, i % 2 ? 1.1 : 1.6, 6, 1, true, (i / 6) * 6.283, 0.86).translate(0, i % 2 ? 1.5 : 1.7, 0), f))])
  const gemensam = medLampljus(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide }))
  for (const o of [korg, skap, stall, pelare, gemensam]) o.userData.delad = true
  return { korg, skap, stall, pelare, gemensam }
}

/** Brunnslock mitt i gatan och gallerbrunnar längs kantstenen. */
function byggBrunnar(ruta: Ruta, karta: Karta, gator: { k: string; b: number; p: { x: number; z: number }[] }[], T: Terrang, grupp: THREE.Group, iRuta: (x: number, z: number) => boolean) {
  const pos: number[] = []
  const uv: number[] = []
  const satta: [number, number][] = []
  const lagg = (x: number, z: number, ux: number, uz: number, a: number, b: number, lock: boolean) => {
    if (satta.some(([p, q]) => Math.hypot(p - x, q - z) < 12) || !iRuta(x, z) || tillKant(karta, x, z) < 2) return
    satta.push([x, z])
    const h = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => {
      const [px, pz] = [x + ux * a * i - uz * b * j, z + uz * a * i + ux * b * j]
      return [px, T.hojd(px, pz) + HOJD_VAG + 0.012, pz]
    })
    const t = [[0, 0], [0.5, 0], [0.5, 1], [0, 1]].map(([p, q]) => [p + (lock ? 0 : 0.5), q])
    for (const i of [0, 2, 1, 0, 3, 2]) {
      pos.push(...h[i])
      uv.push(...t[i])
    }
  }
  for (const g of gator) {
    if (g.b < 4.5 || g.k === 'pedestrian') continue
    let kvar = 14
    for (let i = 0; i + 1 < g.p.length; i++) {
      const [a, b] = [g.p[i], g.p[i + 1]]
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      if (L < 0.1) continue
      const [ux, uz] = [(b.x - a.x) / L, (b.z - a.z) / L]
      for (; kvar < L; kvar += 47) {
        const o = Math.sin(kvar * 3.7 + a.x) > 0 ? 1.1 : -1.1
        lagg(a.x + ux * kvar - uz * o, a.z + uz * kvar + ux * o, ux, uz, 0.36, 0.36, true)
      }
      kvar -= L
    }
  }
  for (const l of ruta.kantsten) {
    const p = punkter(l)
    let kvar = 9
    for (let i = 0; i + 1 < p.length; i++) {
      const L = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z)
      if (L < 0.1) continue
      const [ux, uz] = [(p[i + 1].x - p[i].x) / L, (p[i + 1].z - p[i].z) / L]
      for (; kvar < L; kvar += 38) if (kvar > 0.5) lagg(p[i].x + ux * kvar + uz * 0.27, p[i].z + uz * kvar - ux * 0.27, ux, uz, 0.3, 0.22, false)
      kvar -= L
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  if (!pos.length) return
  const n = new THREE.Mesh(g, delat('brunnar', () => medLampljus(new THREE.MeshStandardMaterial({ map: brunnar(), transparent: true, depthWrite: false, roughness: 0.45, metalness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }))))
  n.receiveShadow = true
  grupp.add(n)
}

/** Vägmärken på båda sidor om övergångsställena. */
function byggOvergangar(ruta: Ruta, T: Terrang, grupp: THREE.Group, fri: (x: number, z: number, r: number) => boolean, latta: Valtbar[]) {
  // Strecken hör ihop i grupper: två streck under en meter från varandra är samma övergång
  const streck = ruta.zebra.map(([x, y, v]) => ({ x: x / 100, z: -y / 100, v }))
  const kvar = new Set(streck)
  const stolpar: THREE.BufferGeometry[] = []
  const skyltar: THREE.BufferGeometry[] = []
  const platser: [number, number, number][] = []
  for (const s of streck) {
    if (!kvar.delete(s)) continue
    const hop = [s]
    for (let i = 0; i < hop.length; i++) for (const o of [...kvar]) if (Math.hypot(o.x - hop[i].x, o.z - hop[i].z) < 1.4) {
      kvar.delete(o)
      hop.push(o)
    }
    if (hop.length < 3) continue
    const [ux, uz] = [Math.cos(s.v), -Math.sin(s.v)]
    const [mx, mz] = [hop.reduce((a, o) => a + o.x, 0) / hop.length, hop.reduce((a, o) => a + o.z, 0) / hop.length]
    const halv = Math.max(...hop.map((o) => Math.abs((o.x - mx) * ux + (o.z - mz) * uz)))
    for (const e of [1, -1]) {
      for (const ut of [0.7, 1.2, 1.8, 2.5, 3.4, 4.4]) {
        const [x, z] = [mx + ux * e * (halv + ut) - uz * e * 1.9, mz + uz * e * (halv + ut) + ux * e * 1.9]
        if (!fri(x, z, 0.2)) continue
        const y = T.hojd(x, z) + HOJD_TROTTOAR
        const v = Math.atan2(-uz, ux)
        platser.push([x, y, z])
        stolpar.push(new THREE.CylinderGeometry(0.032, 0.032, 2.95, 8).translate(x, y + 1.47, z), new THREE.BoxGeometry(0.62, 0.62, 0.02).translate(0, 2.6, 0).rotateY(v).translate(x, y, z))
        for (const b of [0, Math.PI]) skyltar.push(new THREE.PlaneGeometry(0.6, 0.6).translate(0, 2.6, 0.036).rotateY(b + v).translate(x, y, z))
        break
      }
    }
  }
  if (!skyltar.length) return
  const m = new THREE.Mesh(mergeGeometries(skyltar), delat('overgang', () => {
    const bild = overgang()
    return medLampljus(new THREE.MeshStandardMaterial({ map: bild, emissiveMap: bild, emissive: '#ffffff', emissiveIntensity: 0.16, roughness: 0.4 }))
  }))
  // Varje skylt har två plan om fyra hörn, och en stolpe och en platta i stolpnätet
  const st = new THREE.Mesh(mergeGeometries(stolpar), delat('stolpstal', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#8d9391', roughness: 0.5, metalness: 0.5 }))))
  st.castShadow = true
  const per = st.geometry.getAttribute('position').count / platser.length
  platser.forEach(([x, y, z], i) => {
    const [a, c] = [horn(m.geometry, i * 8, i * 8 + 8), horn(st.geometry, i * per, (i + 1) * per)]
    latta.push({ x, y, z, r: 0.05, vikt: 20, visa: (q) => (a(q), c(q)) })
  })
  grupp.add(m, st)
}

/** Blå skyltar med gatans namn på en stolpe vid varje korsning. */
function byggGatuskyltar(gator: { n?: string; k: string; b: number; p: { x: number; z: number }[] }[], T: Terrang, grupp: THREE.Group, fri: (x: number, z: number, r: number) => boolean, latta: Valtbar[]) {
  const namn = [...new Set(gator.map((g) => g.n).filter((n): n is string => !!n))]
  const RAD = 64
  const KOL = 2
  const rader = Math.ceil(namn.length / KOL)
  if (!namn.length) return
  const H = Math.min(4096, 2 ** Math.ceil(Math.log2(rader * RAD)))
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = H
  const g = c.getContext('2d')!
  const ruta = new Map<string, [number, number, number, number]>()
  namn.slice(0, Math.floor(H / RAD) * KOL).forEach((n, i) => {
    const [x, y] = [(i % KOL) * 512, Math.floor(i / KOL) * RAD]
    g.fillStyle = '#173f8f'
    g.fillRect(x, y, 512, RAD)
    g.strokeStyle = '#eef3f8'
    g.lineWidth = 3
    g.strokeRect(x + 5, y + 5, 502, RAD - 10)
    g.fillStyle = '#ffffff'
    g.font = '600 38px "Familjen Grotesk Variable", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(n, x + 256, y + RAD / 2 + 1, 480)
    ruta.set(n, [x / 1024, 1 - (y + RAD) / H, 0.5, RAD / H])
  })
  const karta = new THREE.CanvasTexture(c)
  karta.colorSpace = THREE.SRGBColorSpace
  karta.anisotropy = 8
  const skyltar: THREE.BufferGeometry[] = []
  const stolpar: THREE.Matrix4[] = []
  const satta: [string, number, number][] = []
  for (const s of gator) {
    if (!s.n || !ruta.has(s.n) || s.p.length < 2) continue
    for (const [a, b] of [[s.p[0], s.p[1]], [s.p.at(-1)!, s.p.at(-2)!]]) {
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      if (L < 3) continue
      const [ux, uz] = [(b.x - a.x) / L, (b.z - a.z) / L]
      for (const sida of [1, -1]) {
        const [x, z] = [a.x + ux * 7.5 - uz * sida * (s.b / 2 + 0.75), a.z + uz * 7.5 + ux * sida * (s.b / 2 + 0.75)]
        if (satta.some(([n, p, q]) => Math.hypot(p - x, q - z) < (n === s.n ? 70 : 6)) || !fri(x, z, 0.4)) continue
        satta.push([s.n, x, z])
        const y = T.hojd(x, z) + HOJD_TROTTOAR
        stolpar.push(new THREE.Matrix4().makeTranslation(x, y, z))
        const [u, v, du, dv] = ruta.get(s.n)!
        for (const vand of [0, Math.PI]) {
          const p = new THREE.PlaneGeometry(1.5, 0.19)
          const uv = p.getAttribute('uv')
          for (let i = 0; i < 4; i++) uv.setXY(i, u + uv.getX(i) * du, v + uv.getY(i) * dv)
          skyltar.push(p.translate(0.78, 2.5, 0.02).rotateY(vand).translate(vand ? 1.56 : 0, 0, 0).rotateY(Math.atan2(-uz, ux)).translate(x, y, z))
        }
        break
      }
    }
  }
  if (!skyltar.length) return
  const m = medLampljus(new THREE.MeshStandardMaterial({ map: karta, emissiveMap: karta, emissive: '#ffffff', emissiveIntensity: 0.12, roughness: 0.4 }))
  const namnskyltar = new THREE.Mesh(mergeGeometries(skyltar), m)
  grupp.add(namnskyltar)
  const st = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 2.65, 8).translate(0, 1.32, 0), delat('stolpstal', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#8d9391', roughness: 0.5, metalness: 0.5 }))), stolpar.length)
  stolpar.forEach((q, i) => {
    st.setMatrixAt(i, q)
    const [a, c] = [horn(namnskyltar.geometry, i * 8, i * 8 + 8), kopia(st, i)]
    const { x, y, z } = new THREE.Vector3().setFromMatrixPosition(q)
    latta.push({ x, y, z, r: 0.05, vikt: 20, visa: (k) => (a(k), c(k)) })
  })
  st.castShadow = true
  st.computeBoundingSphere()
  grupp.add(st)
}
