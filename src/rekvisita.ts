import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BILAR } from './bilar'
import { byggParkerad } from './bilkaross'
import { HOJD_TROTTOAR, HOJD_VAG, punkter, tillKant, vattenniva, type Karta } from './karta'
import { medLampljus } from './ljus'
import type { Terrang } from './terrang'

type Lada = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, vinkel: number, friktion?: number) => void

interface Bit { ax: number; az: number; bx: number; bz: number; b: number; g: number }

const BILFARG = ['#1a1c1f', '#8d9296', '#c9ccca', '#e4e4df', '#5c6266', '#7d1c1c', '#1d3a6e', '#2f4a3a', '#a08e6c', '#23344a', '#b8bcbe', '#40464b']

/** Slumptal som alltid blir likadana för samma plats. */
const slump = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return s - Math.floor(s)
}

/** Parkerade bilar, cyklar, papperskorgar, affischpelare, elskåp och gatuskyltar. */
export function byggRekvisita(karta: Karta, T: Terrang, grupp: THREE.Group, lada: Lada, mobil: boolean) {
  // Rutnät över gatorna för att snabbt se om en plats är fri
  const RUTA = 30
  const nat = new Map<string, Bit[]>()
  const gator = karta.gator.map((g) => ({ ...g, p: punkter(g.p) }))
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
  for (const h of karta.hus) {
    const p = punkter(h.p[0])
    const [x0, x1, z0, z1] = [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.z)), Math.max(...p.map((q) => q.z))]
    for (let x = Math.floor((x0 - 2) / RUTA); x <= Math.floor((x1 + 2) / RUTA); x++) for (let z = Math.floor((z0 - 2) / RUTA); z <= Math.floor((z1 + 2) / RUTA); z++) {
      const k = `${x}|${z}`
      if (!hus.has(k)) hus.set(k, [])
      hus.get(k)!.push(p)
    }
  }
  const friFranHus = (x: number, z: number, d: number) => (hus.get(`${Math.floor(x / RUTA)}|${Math.floor(z / RUTA)}`) ?? []).every((p) => {
    let inne = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if (p[i].z > z !== p[j].z > z && x < ((p[j].x - p[i].x) * (z - p[i].z)) / (p[j].z - p[i].z) + p[i].x) inne = !inne
      if (till({ ax: p[i].x, az: p[i].z, bx: p[j].x, bz: p[j].z, b: 0, g: 0 }, x, z) < d) return false
    }
    return !inne
  })
  const upptaget: [number, number, number][] = [
    ...karta.lyktor.map(([x, y]): [number, number, number] => [x / 100, -y / 100, 0.5]),
    ...karta.trad.map(([x, y]): [number, number, number] => [x / 100, -y / 100, 0.7]),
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
  interface Plats { m: THREE.Matrix4; f: THREE.Color; x: number; z: number }
  const sorter = BILAR.filter((b) => ['kantig', 'herrgard', 'sedan', 'smabil', 'suv', 'skapbil'].includes(b.id))
  const platser: Plats[][] = sorter.map(() => [])
  const upp = new THREE.Vector3(0, 1, 0)
  gator.forEach((g, nr) => {
    if (!['residential', 'tertiary', 'unclassified', 'secondary', 'living_street'].includes(g.k) || g.b < 6.5) return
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
        if (tillKant(karta, x, z) < 14 || Math.hypot(x, z) < 14) continue
        if (t < m.langd / 2 || L - t < m.langd / 2) continue
        if (vattenniva(karta, x, z) !== null) continue
        if (tillGata(x, z, nr) < 5.5 || !friFranHus(x, z, 2) || !ledigt(x, z, 1.6)) continue
        if (karta.zebra.some(([zx, zy]) => Math.hypot(zx / 100 - x, -zy / 100 - z) < 8)) continue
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
  })
  const lack = medLampljus(new THREE.MeshPhysicalMaterial({ metalness: 0.25, roughness: 0.42, clearcoat: mobil ? 0 : 1, clearcoatRoughness: 0.05 }))
  const ovrigt = medLampljus(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 }))
  sorter.forEach((m, n) => {
    const { plat, resten } = byggParkerad(m, mobil)
    iRutor(platser[n], mobil ? 170 : 300, (lista) =>
      ([[plat, lack], [resten, ovrigt]] as const).map(([g, mat]) => {
        const nt = new THREE.InstancedMesh(g, mat, lista.length)
        lista.forEach((p, i) => {
          nt.setMatrixAt(i, p.m)
          if (mat === lack) nt.setColorAt(i, p.f)
        })
        nt.castShadow = mat === lack
        nt.receiveShadow = true
        return nt
      }),
    )
  })

  // --- Smådelar på trottoaren ------------------------------------------------------------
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
  const satt = (g: THREE.BufferGeometry, lista: { x: number; z: number; v: number }[], [hx, hy, hz]: number[]) => {
    iRutor(lista, mobil ? 110 : 190, (del) => {
      const n = new THREE.InstancedMesh(g, gemensam, del.length)
      const m = new THREE.Matrix4()
      del.forEach(({ x, z, v }, i) => {
        const y = T.hojd(x, z) + HOJD_TROTTOAR
        n.setMatrixAt(i, m.makeRotationY(v).setPosition(x, y, z))
        lada(x, y + hy, z, hx, hy, hz, v)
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
  karta.lyktor.forEach(([cx, cy, lv], i) => {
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
  for (const t of karta.torg) {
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
  satt(korg, korgar, [0.22, 0.45, 0.22])
  satt(skap, skapen, [0.55, 0.7, 0.22])
  satt(stall, stallen, [1.6, 0.4, 0.6])
  satt(pelare, pelarna, [0.55, 1.6, 0.55])

  byggGatuskyltar(gator, T, grupp, fri, lada)
  return {
    bilar: platser.reduce((s, p) => s + p.length, 0),
    uppdatera(k: THREE.Vector3) {
      for (const p of nara) p.n.visible = Math.hypot(p.x - k.x, p.z - k.z) < p.r + BIT * 0.7
    },
  }
}

/** Blå skyltar med gatans namn på en stolpe vid varje korsning. */
function byggGatuskyltar(gator: { n?: string; k: string; b: number; p: { x: number; z: number }[] }[], T: Terrang, grupp: THREE.Group, fri: (x: number, z: number, r: number) => boolean, lada: Lada) {
  const namn = [...new Set(gator.map((g) => g.n).filter((n): n is string => !!n))]
  const RAD = 64
  const KOL = 2
  const rader = Math.ceil(namn.length / KOL)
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
        lada(x, y + 1.3, z, 0.05, 1.3, 0.05, 0)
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
  grupp.add(new THREE.Mesh(mergeGeometries(skyltar), m))
  const st = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 2.65, 8).translate(0, 1.32, 0), medLampljus(new THREE.MeshStandardMaterial({ color: '#8d9391', roughness: 0.5, metalness: 0.5 })), stolpar.length)
  stolpar.forEach((q, i) => st.setMatrixAt(i, q))
  st.castShadow = true
  st.computeBoundingSphere()
  grupp.add(st)
}
