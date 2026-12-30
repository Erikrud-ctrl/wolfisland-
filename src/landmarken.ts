import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { delat } from './delat'
import { HOJD_TROTTOAR, narmasteGata, punkter, vattenniva, type Hus, type Karta, type Ruta } from './karta'
import { medLampljus } from './ljus'
import type { Terrang } from './terrang'
import { berg, text, type Fasadsort } from './texturer'
import { minstaRektangel } from './varld'

type Lada = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, vinkel: number, friktion?: number) => void
interface Egen {
  h: number
  v: number
  t?: string
  val: { sort: Fasadsort; farg: string; butik: boolean }
  skylt?: string
  /** färg på brutet tak med takkupor */ brutet?: string
}

/** Hus med egen fasad. Mått och material är uppskattade, formen kommer från kartan. */
const EGNA: Record<string, Egen> = {
  'Olidans kraftverk': { h: 21, v: 2, t: 'kontor', val: { sort: 'kraftverk', farg: '#b9b4a8', butik: false }, skylt: 'OLIDAN' },
  'Hojums kraftverk': { h: 17, v: 2, t: 'kontor', val: { sort: 'kraftverk', farg: '#d2b890', butik: false }, skylt: 'HOJUM' },
  'Trollhättans kyrka': { h: 11.5, v: 1, t: 'kyrka', val: { sort: 'gotik', farg: '#a7a39b', butik: false } },
  'Oden Galleria': { h: 13.5, v: 3, val: { sort: 'tegel', farg: '#d9c4a0', butik: true }, skylt: 'ODEN' },
  'Trollhättans Stadshus': { h: 15, v: 4, val: { sort: 'tegel', farg: '#a5563f', butik: false }, skylt: 'STADSHUSET' },
  'Högskolan Väst': { h: 15.5, v: 4, val: { sort: 'glasvagg', farg: '#e2e4e2', butik: false }, skylt: 'HÖGSKOLAN VÄST' },
  'Kårhuset': { h: 15.5, v: 4, t: 'offentlig', val: { sort: 'tegel', farg: '#8a5546', butik: false } },
  'Folkets hus': { h: 14, v: 3, val: { sort: 'tegel', farg: '#c79a6c', butik: true }, skylt: 'FOLKETS HUS' },
}

/** Husen runt Drottningtorget efter foton på Wikimedia Commons. De saknar namn i kartan och hittas på läget. */
const TORGET: [number, number, Egen][] = [
  [115, 23.5, { h: 16.5, v: 5, val: { sort: 'puts', farg: '#ece9e0', butik: true }, brutet: '#6fa088' }],
  [88.4, 10.2, { h: 16, v: 5, val: { sort: 'tegel', farg: '#a8705a', butik: true }, brutet: '#a14d32' }],
  [73.2, -16.8, { h: 16.5, v: 5, val: { sort: 'tegel', farg: '#85695a', butik: true }, brutet: '#3f3c3d' }],
  [22.4, 78.3, { h: 8, v: 2, val: { sort: 'glasvagg', farg: '#5a4a3c', butik: false }, skylt: 'RESECENTRUM' }],
]

export function egenFasad(h: Hus): Egen | undefined {
  if (h.n && EGNA[h.n]) return EGNA[h.n]
  const p = h.p[0]
  if (Math.abs(p[0]) > 16000 || Math.abs(p[1]) > 16000) return
  let [x, z] = [0, 0]
  for (let i = 0; i < p.length; i += 2) {
    x += p[i] / 50 / p.length
    z -= p[i + 1] / 50 / p.length
  }
  return TORGET.find(([a, b]) => Math.hypot(a - x, b - z) < 3)?.[2]
}

export function byggLandmarken(ruta: Ruta, karta: Karta, T: Terrang, grupp: THREE.Group, lada: Lada, miljo: { tid: { value: number }; natt: { value: number } }) {
  const sten = delat('lm sten', () => medLampljus(new THREE.MeshStandardMaterial({ map: berg(), color: '#b9b5ac', roughness: 0.95 })))
  const stal = delat('lm stal', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#3f6675', roughness: 0.5, metalness: 0.4 })))
  const betong = delat('lm betong', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#8f8c86', roughness: 0.95 })))
  const plat = delat('lm plat', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#43504a', roughness: 0.6, metalness: 0.3 })))
  const brons = delat('lm brons', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#5a4a35', roughness: 0.42, metalness: 0.75 })))
  const tra = delat('lm tra', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#7c5535', roughness: 0.8 })))
  const visa = (g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material) => {
    const lista = (Array.isArray(g) ? g : [g]).map((q) => (q.index ? q.toNonIndexed() : q))
    if (!lista.length) return
    const n = new THREE.Mesh(mergeGeometries(lista), m)
    n.castShadow = n.receiveShadow = true
    grupp.add(n)
  }
  const blink: { m: THREE.MeshBasicMaterial; fas: number; farg: THREE.Color }[] = []

  // --- Klocktornet på det röda tegelhuset vid Drottningtorget, och bokstäverna framför -----------
  if (ruta.hus.some((h) => h.n === 'Kårhuset')) {
    const [x, z] = [100, 122]
    const v = Math.atan2(30.1, 35.9)
    const y = T.hojd(x, z)
    const tegel = delat('lm torntegel', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#6b3a2e', roughness: 0.95 })))
    const koppar = delat('lm koppar', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#5f9a83', roughness: 0.7 })))
    const satt = (g: THREE.BufferGeometry, dy: number) => g.rotateY(v).translate(x, y + dy, z)
    visa([satt(new THREE.BoxGeometry(4.6, 21, 4.6), 10.5), satt(new THREE.CylinderGeometry(2.7, 2.9, 4.6, 8), 23.2)], tegel)
    visa([
      satt(new THREE.BoxGeometry(5, 0.35, 5), 21.1), satt(new THREE.CylinderGeometry(3.05, 3.05, 0.35, 8), 25.6),
      satt(new THREE.CylinderGeometry(1.9, 2.8, 1.5, 8), 26.5), satt(new THREE.SphereGeometry(1.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 27.2),
      satt(new THREE.CylinderGeometry(0.05, 0.08, 6, 6), 31), satt(new THREE.BoxGeometry(1.3, 0.4, 0.04), 33),
    ], koppar)
    const tavla = delat('lm urtavla', () => {
      const d = document.createElement('canvas')
      d.width = d.height = 256
      const g = d.getContext('2d')!
      g.fillStyle = '#20302c'
      g.fillRect(0, 0, 256, 256)
      g.strokeStyle = g.fillStyle = '#f3efdf'
      for (let i = 0; i < 12; i++) {
        g.save()
        g.translate(128, 128)
        g.rotate((i * Math.PI) / 6)
        g.fillRect(-5, -118, 10, i % 3 ? 20 : 34)
        g.restore()
      }
      g.lineCap = 'round'
      for (const [a, l, b] of [[-0.9, 62, 13], [1.1, 96, 8]]) {
        g.lineWidth = b
        g.beginPath()
        g.moveTo(128, 128)
        g.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l)
        g.stroke()
      }
      const t = new THREE.CanvasTexture(d)
      t.colorSpace = THREE.SRGBColorSpace
      const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffe9c0', roughness: 0.6 })
      m.onBeforeRender = () => void (m.emissiveIntensity = miljo.natt.value * 0.9)
      return m
    })
    visa([0, 1, 2, 3].map((k) => satt(new THREE.CircleGeometry(1.5, 28).translate(0, 0, 2.34).rotateY((k * Math.PI) / 2), 18.6)), tavla)
    lada(x, y + 10, z, 2.3, 10, 2.3, v)

    const mur = new THREE.BoxGeometry(17, 0.9, 0.5).rotateY(v + Math.PI / 2 + Math.PI).translate(93.5, T.hojd(93.5, 136) + 0.55, 136)
    visa(mur, sten)
    const bokstaver = delat('lm trollywood', () => {
      const m = new THREE.MeshStandardMaterial({ map: text('TROLLYWOOD', 900, '#ffffff', null, '800 150px sans-serif'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, emissive: '#ffffff' })
      m.emissiveMap = m.map
      m.onBeforeRender = () => void (m.emissiveIntensity = miljo.natt.value * 0.5)
      return m
    })
    visa(new THREE.PlaneGeometry(16, 2.6).rotateY(v - Math.PI / 2).translate(93.5, T.hojd(93.5, 136) + 2.2, 136), bokstaver)
    lada(93.5, T.hojd(93.5, 136) + 0.6, 136, 8.5, 0.6, 0.3, v + Math.PI / 2)
  }

  // --- Skyltar ------------------------------------------------------------------
  const entre = { glas: [] as THREE.BufferGeometry[], ram: [] as THREE.BufferGeometry[], tak: [] as THREE.BufferGeometry[], ljus: [] as THREE.BufferGeometry[] }
  for (const h of ruta.hus) {
    const e = egenFasad(h)
    if (!e?.skylt) continue
    const p = punkter(h.p[0])
    const bas = Math.min(...p.map((q) => T.hojd(q.x, q.z)))
    const kanter = p
      .map((a, i) => {
        const b = p[(i + 1) % p.length]
        const L = Math.hypot(b.x - a.x, b.z - a.z)
        const n = { x: -(b.z - a.z) / (L || 1), z: (b.x - a.x) / (L || 1) }
        const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
        const g = narmasteGata(ruta.gator, m.x + n.x * 9, m.z + n.z * 9)
        return { L, n, m, d: g ? g.avstand : 99 }
      })
      .filter((k) => k.L > 13)
      .sort((a, b) => b.L - b.d * 0.8 - (a.L - a.d * 0.8))
    const pxb = 60 + e.skylt.length * 72
    const bredd = (1.5 * pxb) / 160
    for (const k of kanter.slice(0, h.n === 'Oden Galleria' ? 4 : 2)) {
      const m = new THREE.MeshStandardMaterial({ map: text(e.skylt, pxb, '#fff', null), transparent: true, emissive: '#fff', roughness: 0.6 })
      m.emissiveMap = m.map
      m.onBeforeRender = () => void (m.emissiveIntensity = miljo.natt.value * 1.6)
      const s = new THREE.Mesh(new THREE.PlaneGeometry(bredd, 1.5), m)
      s.position.set(k.m.x + k.n.x * 0.24, bas + (e.h / e.v) * (e.v > 2 ? 1.45 : 1) + 0.4, k.m.z + k.n.z * 0.24)
      s.rotation.y = Math.atan2(k.n.x, k.n.z)
      s.name = `skylt ${e.skylt}`
      grupp.add(s)

      // Entré: glasparti i två våningar med dörrar, ram och ett upplyst skärmtak
      const mt = new THREE.Matrix4().makeRotationY(s.rotation.y).setPosition(k.m.x, T.hojd(k.m.x + k.n.x * 2, k.m.z + k.n.z * 2) + HOJD_TROTTOAR, k.m.z + k.n.z * 0.02)
      const lagg = (lista: THREE.BufferGeometry[], b: number, hh: number, d: number, x: number, y: number, z: number) => lista.push(new THREE.BoxGeometry(b, hh, d).translate(x, y, z).applyMatrix4(mt))
      const B = h.n === 'Oden Galleria' ? 9 : 6
      const H = Math.min(e.h / e.v, 4.4) - 0.35
      lagg(entre.glas, B, H, 0.5, 0, H / 2, 0.2)
      for (let i = 0; i <= 6; i++) lagg(entre.ram, 0.09, H, 0.09, -B / 2 + (B * i) / 6, H / 2, 0.46)
      for (const y of [0.05, 2.35, H]) lagg(entre.ram, B + 0.1, 0.1, 0.1, 0, y, 0.46)
      for (const x of [-0.12, 0.12]) lagg(entre.ram, 0.035, 1.1, 0.05, x, 1.1, 0.54)
      lagg(entre.tak, B + 1.4, 0.22, 2, 0, H + 0.12, 1)
      lagg(entre.ljus, B + 0.8, 0.03, 0.14, 0, H - 0.005, 1.6)
    }
  }
  visa(entre.ram, plat)
  visa(entre.tak, plat)
  const entreglas = new THREE.MeshStandardMaterial({ color: '#26343a', roughness: 0.05, emissive: '#ffd9a0' })
  entreglas.onBeforeRender = () => void (entreglas.emissiveIntensity = miljo.natt.value * 0.6)
  visa(entre.glas, entreglas)
  const takljus = new THREE.MeshStandardMaterial({ color: '#dddddd', emissive: '#ffe2b0' })
  takljus.onBeforeRender = () => void (takljus.emissiveIntensity = miljo.natt.value * 4)
  visa(entre.ljus, takljus)

  // --- Trollhättans kyrka: 40 meter högt torn, småtorn och strävpelare ---------------
  const kyrka = ruta.hus.find((h) => h.n === 'Trollhättans kyrka')
  if (kyrka) {
    const p = punkter(kyrka.p[0])
    const r = minstaRektangel(p)
    const bas = Math.min(...p.map((q) => T.hojd(q.x, q.z))) - 0.2
    const [c, s] = [Math.cos(r.v), Math.sin(r.v)]
    // Tornet står i den ände där planen har minst antal hörn (koret är mångkantigt)
    const langs = p.map((q) => (q.x - r.cx) * c + (q.z - r.cz) * s)
    const ande = langs.filter((l) => l > r.l * 0.3).length <= langs.filter((l) => l < -r.l * 0.3).length ? 1 : -1
    const M = (u: number, w: number) => new THREE.Vector3(r.cx + u * c - w * s, bas, r.cz + u * s + w * c)
    const stalla = (g: THREE.BufferGeometry, u: number, w: number, y: number) => {
      const o = M(u, w)
      return g.rotateY(-r.v).translate(o.x, bas + y, o.z)
    }
    const tu = ande * (r.l / 2 - 4)
    const murar: THREE.BufferGeometry[] = [stalla(new THREE.BoxGeometry(8, 21, 8), tu, 0, 10.5)]
    const spiror: THREE.BufferGeometry[] = [stalla(new THREE.ConeGeometry(4.6, 16.5, 8), tu, 0, 21 + 8.25)]
    for (const a of [1, -1])
      for (const b of [1, -1]) {
        murar.push(stalla(new THREE.CylinderGeometry(0.75, 0.75, 24, 8), tu + a * 3.8, b * 3.8, 12))
        spiror.push(stalla(new THREE.ConeGeometry(0.95, 5, 8), tu + a * 3.8, b * 3.8, 26.5))
      }
    const kors = [new THREE.BoxGeometry(0.16, 2.4, 0.16), new THREE.BoxGeometry(1.3, 0.16, 0.16).translate(0, 0.4, 0)].map((g) => stalla(g, tu, 0, 38.8))
    for (let u = -r.l / 2 + 3; u < r.l / 2 - 3; u += 4.6)
      for (const b of [1, -1]) murar.push(stalla(new THREE.BoxGeometry(0.9, 8.5, 1.5), u, b * (r.b / 2 + 0.3), 4.25))
    visa(murar, sten)
    visa(spiror, plat)
    visa(kors, brons)
    const o = M(tu, 0)
    lada(o.x, bas + 10, o.z, 4, 11, 4, -r.v)
    // Tornur på alla fyra sidor
    const ur = new THREE.MeshStandardMaterial({ color: '#f3efe2', emissive: '#ffe9bd', roughness: 0.5 })
    ur.onBeforeRender = () => void (ur.emissiveIntensity = miljo.natt.value * 0.9)
    const klockor: THREE.BufferGeometry[] = []
    for (let i = 0; i < 4; i++) {
      const g = new THREE.CircleGeometry(1.15, 24).translate(0, 0, 4.05).rotateY((i * Math.PI) / 2)
      klockor.push(stalla(g, tu, 0, 17.5))
    }
    visa(klockor, ur)
  }

  // --- Klaffbron --------------------------------------------------------------------
  const mitt = narmasteGata(ruta.gator, -257, -14, (g) => g.n === 'Klaffbron')
  if (mitt && karta.nyckel(-257, -14) === `${ruta.i}_${ruta.j}`) {
    const v = mitt.riktning
    const f = new THREE.Vector3(Math.sin(v), 0, Math.cos(v))
    const h = new THREE.Vector3(Math.cos(v), 0, -Math.sin(v))
    // Hitta kanalens stränder längs bron
    const mo = new THREE.Vector3(-257, 0, -14)
    const sok = (r: number) => {
      let s = 0
      while (s < 60 && vattenniva(karta, mo.x + f.x * s * r, mo.z + f.z * s * r) !== null) s += 0.5
      return s * r
    }
    const [s1, s0] = [sok(1), sok(-1)]
    const P = (langs: number, sida: number, y: number) => {
      const q = mo.clone().addScaledVector(f, langs).addScaledVector(h, sida)
      return q.setY(T.hojd(q.x, q.z) + y)
    }
    const B = 13.5
    const balkar: THREE.BufferGeometry[] = []
    const stang = (a: THREE.Vector3, b: THREE.Vector3, br: number, ho: number) => {
      const g = new THREE.BoxGeometry(br, ho, a.distanceTo(b))
      g.applyMatrix4(new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5)))
      balkar.push(g)
    }
    for (const sida of [-B, B]) {
      // Grova sidobalkar som är högst vid ledpunkten
      stang(P(s0 - 2, sida, 0.35), P(s1 + 2, sida, 0.35), 0.45, 1.3)
      stang(P(s0 - 2, sida, -0.9), P(s1 + 2, sida, -0.9), 0.6, 0.35)
      for (let s = s0; s <= s1; s += 2.4) stang(P(s, sida, -0.8), P(s + 0.01, sida, 0.98), 0.62, 0.16)
      for (const [s, r] of [[s0 - 3, 1], [s1 + 3, -1]]) {
        const a = P(s, sida, 0)
        balkar.push(new THREE.BoxGeometry(1.6, 2.1, 3).applyMatrix4(new THREE.Matrix4().makeRotationY(v).setPosition(a.x, a.y + 0.8, a.z)))
        lada(a.x, a.y + 0.8, a.z, 0.8, 1.05, 1.5, v)
        void r
      }
    }
    visa(balkar, stal)
    // Klaffskarv tvärs över vägen
    const skarv = [-0.09, 0.09].map((d) => {
      const a = P((s0 + s1) / 2 + d, -B, 0.025)
      const b = P((s0 + s1) / 2 + d, B, 0.025)
      const g = new THREE.BoxGeometry(0.07, 0.02, a.distanceTo(b))
      g.applyMatrix4(new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5)))
      return g
    })
    visa(skarv, new THREE.MeshStandardMaterial({ color: '#2a2c2e', metalness: 0.7, roughness: 0.5 }))
    // Bropelare
    visa([s0, s1].map((s) => {
      const a = P(s, 0, -4.2)
      return new THREE.BoxGeometry(B * 2 + 2, 7, 2.6).applyMatrix4(new THREE.Matrix4().makeRotationY(v).setPosition(a.x, a.y, a.z))
    }), betong)
    // Manöverhus med fönster runt om
    const hus = P(s1 + 5, B + 3.6, 0)
    const rot = (g: THREE.BufferGeometry, y: number) => g.applyMatrix4(new THREE.Matrix4().makeRotationY(v).setPosition(hus.x, hus.y + y, hus.z))
    visa([rot(new THREE.BoxGeometry(3, 3.4, 3), 1.7)], betong)
    visa([rot(new THREE.BoxGeometry(4.4, 0.25, 4.4), 3.5), rot(new THREE.BoxGeometry(4.8, 0.3, 4.8), 6.15), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => new THREE.BoxGeometry(0.16, 2.5, 0.16).translate(a * 1.95, 0, b * 1.95))).map((g) => rot(g, 4.85))], stal)
    const ruta = new THREE.MeshStandardMaterial({ color: '#1b262c', roughness: 0.05, emissive: '#ffcf8a' })
    ruta.onBeforeRender = () => void (ruta.emissiveIntensity = miljo.natt.value * 0.7)
    visa([rot(new THREE.BoxGeometry(3.85, 2.4, 3.85), 4.85)], ruta)
    lada(hus.x, hus.y + 3, hus.z, 1.6, 3, 1.6, v)
    // Uppfällda bommar och röda blinkljus på båda sidor
    const bom = (() => {
      const c = document.createElement('canvas')
      c.width = 4
      c.height = 64
      const g = c.getContext('2d')!
      g.fillStyle = '#f2f2ee'
      g.fillRect(0, 0, 4, 64)
      g.fillStyle = '#c42a1c'
      g.fillRect(0, 0, 4, 32)
      const t = new THREE.CanvasTexture(c)
      t.wrapT = THREE.RepeatWrapping
      t.repeat.y = 4
      t.colorSpace = THREE.SRGBColorSpace
      return medLampljus(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }))
    })()
    const bommar: THREE.BufferGeometry[] = []
    const skap: THREE.BufferGeometry[] = []
    const lampor: THREE.BufferGeometry[] = []
    for (const s of [s0 - 8, s1 + 8])
      for (const sida of [-1, 1]) {
        const a = P(s, sida * (B - 0.6), HOJD_TROTTOAR)
        skap.push(new THREE.BoxGeometry(0.45, 1.2, 0.45).translate(a.x, a.y + 0.6, a.z))
        bommar.push(new THREE.BoxGeometry(0.1, 7.5, 0.14).applyMatrix4(new THREE.Matrix4().makeRotationY(v).multiply(new THREE.Matrix4().makeRotationZ(sida * 0.12)).setPosition(a.x, a.y + 4.8, a.z)))
        lampor.push(new THREE.SphereGeometry(0.11, 10, 8).translate(a.x, a.y + 1.4, a.z))
        lada(a.x, a.y + 0.6, a.z, 0.25, 0.7, 0.25, 0)
      }
    visa(bommar, bom)
    visa(skap, stal)
    const rott = new THREE.MeshBasicMaterial({ color: '#ff2a18' })
    blink.push({ m: rott, fas: 0, farg: new THREE.Color('#ff2a18') })
    visa(lampor, rott)
  }

  // --- Föremål från kartan: bänkar, fontäner, konst, trafikljus och hållplatser -----------
  const bankar: THREE.BufferGeometry[] = []
  const ben: THREE.BufferGeometry[] = []
  const socklar: THREE.BufferGeometry[] = []
  const figurer: THREE.BufferGeometry[] = []
  const stolpar: THREE.BufferGeometry[] = []
  const strale: number[] = []
  const signal: THREE.BufferGeometry[][][] = [0, 1].map(() => [[], [], []])
  const skyltar: THREE.BufferGeometry[] = []
  for (const [typ, cx, cy, vinkel] of ruta.saker) {
    const [x, z] = [cx / 100, -cy / 100]
    const y = T.hojd(x, z) + HOJD_TROTTOAR
    const till = new THREE.Matrix4().makeRotationY(vinkel).setPosition(x, y, z)
    const g = (q: THREE.BufferGeometry) => q.applyMatrix4(till)
    if (typ === 'bank') {
      for (const [dy, dz] of [[0.45, -0.16], [0.45, 0], [0.45, 0.16], [0.68, -0.27], [0.85, -0.31]]) bankar.push(g(new THREE.BoxGeometry(1.8, dy > 0.5 ? 0.11 : 0.04, dy > 0.5 ? 0.04 : 0.13).translate(0, dy, dz)))
      for (const s of [-0.75, 0.75]) ben.push(g(new THREE.BoxGeometry(0.06, 0.45, 0.42).translate(s, 0.22, -0.04)))
      lada(x, y + 0.4, z, 0.9, 0.4, 0.3, vinkel)
    } else if (typ === 'fontan') {
      socklar.push(g(new THREE.CylinderGeometry(3.4, 3.6, 0.55, 28, 1, true).translate(0, 0.27, 0)), g(new THREE.TorusGeometry(3.45, 0.2, 8, 32).rotateX(Math.PI / 2).translate(0, 0.55, 0)), g(new THREE.CylinderGeometry(0.7, 1.1, 1.2, 14).translate(0, 0.6, 0)))
      const vy = new THREE.Mesh(new THREE.CircleGeometry(3.4, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#27454b', roughness: 0.08 }))
      vy.position.set(x, y + 0.42, z)
      grupp.add(vy)
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * 6.28 + 0.5
        figurer.push(g(new THREE.CapsuleGeometry(0.3, 0.7, 4, 10).translate(Math.cos(a) * 0.45, 1.75, Math.sin(a) * 0.45)), g(new THREE.SphereGeometry(0.24, 12, 10).translate(Math.cos(a) * 0.5, 2.45, Math.sin(a) * 0.5)))
      }
      for (let i = 0; i < 90; i++) strale.push(x, y + 0.5, z, (i % 9) / 9 * 6.283, Math.floor(i / 9) / 10)
      lada(x, y + 0.4, z, 2.7, 0.6, 2.7, 0)
    } else if (typ === 'konst') {
      socklar.push(g(new THREE.BoxGeometry(1.1, 1, 1.1).translate(0, 0.5, 0)))
      const s = Math.abs(cx % 3)
      figurer.push(g((s === 0 ? new THREE.TorusKnotGeometry(0.5, 0.16, 60, 8) : s === 1 ? new THREE.CapsuleGeometry(0.28, 1.3, 6, 12) : new THREE.IcosahedronGeometry(0.75, 1).scale(0.7, 1.3, 0.6)).translate(0, 2, 0)))
      lada(x, y + 0.7, z, 0.55, 0.7, 0.55, vinkel)
    } else if (typ === 'signal') {
      stolpar.push(new THREE.CylinderGeometry(0.06, 0.07, 3.2, 8).translate(x, y + 1.6, z))
      for (const r of [0, Math.PI]) {
        const mt = new THREE.Matrix4().makeRotationY(vinkel + Math.PI / 2 + r).setPosition(x, y, z)
        stolpar.push(new THREE.BoxGeometry(0.3, 0.92, 0.2).translate(0, 2.95, 0.12).applyMatrix4(mt))
        const fas = Math.abs(Math.sin(vinkel)) > 0.7 ? 0 : 1
        for (let i = 0; i < 3; i++) signal[fas][i].push(new THREE.CircleGeometry(0.1, 14).translate(0, 3.24 - i * 0.29, 0.225).applyMatrix4(mt))
      }
      lada(x, y + 1.5, z, 0.08, 1.5, 0.08, 0)
    } else if (typ === 'busstopp') {
      stolpar.push(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 8).translate(x, y + 1.45, z))
      skyltar.push(new THREE.BoxGeometry(0.5, 0.5, 0.04).translate(0, 2.65, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(vinkel).setPosition(x, y, z)))
    }
  }
  visa(bankar, tra)
  visa(ben, plat)
  visa(socklar, sten)
  visa(figurer, brons)
  visa(stolpar, plat)
  visa(skyltar, delat('buss', () => medLampljus(new THREE.MeshStandardMaterial({ map: text('BUSS', 256, '#fff', '#1f4aa8', '800 84px sans-serif'), roughness: 0.5 }))))
  const SF = ['#ff2716', '#ffb515', '#1fe06a']
  const signalmat = signal.map((fas) =>
    fas.map((lista, i) => {
      const m = new THREE.MeshBasicMaterial({ color: SF[i] })
      visa(lista, m)
      return m
    }),
  )
  if (strale.length) {
    const n = strale.length / 5
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => strale[Math.floor(i / 3) * 5 + (i % 3)]), 3))
    g.setAttribute('v', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => strale[Math.floor(i / 2) * 5 + 3 + (i % 2)]), 2))
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { tid: miljo.tid, natt: miljo.natt },
      vertexShader: 'attribute vec2 v; uniform float tid; varying float vA; void main(){ float t = fract(tid * 0.8 + v.y); vec3 p = position + vec3(cos(v.x), 0.0, sin(v.x)) * (3.0 - t * 2.4) + vec3(0.0, 4.4 * t * (1.0 - t) * 1.7, 0.0); vA = 1.0 - t * 0.5; vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(60.0, 260.0 * (0.4 + t * 0.6) * 0.6 / -m.z); gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float vA; uniform float natt; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(vec3(0.95), vec3(0.75, 0.7, 0.62), natt), (1.0 - smoothstep(0.2, 1.0, d)) * vA * 0.6); }',
    }))
    p.frustumCulled = false
    grupp.add(p)
  }

  return {
    uppdatera(_dt: number) {
      const t = miljo.tid.value
      for (const b of blink) b.m.color.copy(b.farg).multiplyScalar(miljo.natt.value ? 1.6 : 0.8)
      // Trafikljusen växlar i två motsatta faser
      signalmat.forEach((fas, i) => {
        const s = (t + i * 14) % 28
        const pa = [s >= 14, (s >= 11.5 && s < 14) || s >= 26.5, s < 11.5]
        fas.forEach((m, j) => m.color.set(SF[j]).multiplyScalar(pa[j] ? (miljo.natt.value ? 4 : 1.5) : 0.08))
      })
    },
  }
}
