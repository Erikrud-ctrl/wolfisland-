import type RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { HOJD_BOTTEN, HOJD_TROTTOAR, HOJD_VAG, HOJD_VATTEN, iPolygon, punkter, triangulera, type Hus, type Karta, type Punkt, type Ringar } from './karta'
import * as tex from './texturer'

export type Underlag = 'asfalt' | 'sten' | 'gras'

export interface Varld {
  grupp: THREE.Group
  underlag: Map<number, Underlag>
  uppdatera(dt: number): void
}

type Rapier = typeof RAPIER

/** Samlar fyrhörningar och trianglar till en geometri. */
class Byggare {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  farg: number[] = []
  index: number[] = []
  fyr(p: number[][], n: number[], uv: number[][], f?: THREE.Color) {
    const s = this.pos.length / 3
    for (let i = 0; i < p.length; i++) {
      this.pos.push(...p[i])
      this.nor.push(...n)
      this.uv.push(...uv[i])
      if (f) this.farg.push(f.r, f.g, f.b)
    }
    for (let i = 1; i + 1 < p.length; i++) this.index.push(s, s + i, s + i + 1)
  }
  geometri() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    if (this.farg.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.farg, 3))
    g.setIndex(this.index)
    return g
  }
}

/** Bryter upprepningen i en marktextur genom att blanda in samma textur i mycket större skala. */
function variera(m: THREE.MeshStandardMaterial, styrka: number) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       vec3 stor = texture2D(map, vMapUv * 0.063).rgb * texture2D(map, vMapUv.yx * 0.171).rgb;
       float medel = dot(textureLod(map, vMapUv, 9.0).rgb, vec3(0.333));
       diffuseColor.rgb *= mix(1.0, clamp(dot(stor, vec3(0.333)) / (medel * medel), 0.45, 1.7), ${styrka.toFixed(2)});`,
    )
  }
  return m
}

const PUTS = ['#e8d3a4', '#efe6d2', '#d9b48a', '#c9cdc6', '#e4c1a0', '#d8d2c4', '#b9c4c4', '#e9dcc0']
const TEGEL = ['#b5674a', '#a3573f', '#c08a62', '#8f4d3c', '#c9a77a', '#ad6a50']
const TRA = ['#8c2f22', '#e9e4d6', '#e2c98b', '#b9c3bd', '#f1efe8', '#93a29a']
const PLAT = ['#c9ccce', '#8f999f', '#b7b1a4', '#7c8b95']
const TAKFARG = ['#9c4a34', '#8a3f2e', '#4a4b4f', '#5a5450', '#a8573c']

function valj<T>(lista: T[], s: number, skift = 0): T {
  return lista[Math.floor(((s * 997 + skift * 0.37) % 1) * lista.length)]
}

/** Minsta omslutande rektangel runt en ring. */
export function minstaRektangel(p: Punkt[]) {
  let bast = { area: Infinity, v: 0, cx: 0, cz: 0, l: 0, b: 0 }
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    const v = Math.atan2(q.z - p[i].z, q.x - p[i].x)
    const c = Math.cos(v)
    const s = Math.sin(v)
    let a0 = Infinity
    let a1 = -Infinity
    let b0 = Infinity
    let b1 = -Infinity
    for (const r of p) {
      const a = r.x * c + r.z * s
      const b = -r.x * s + r.z * c
      a0 = Math.min(a0, a)
      a1 = Math.max(a1, a)
      b0 = Math.min(b0, b)
      b1 = Math.max(b1, b)
    }
    const area = (a1 - a0) * (b1 - b0)
    if (area < bast.area - 0.01) {
      const am = (a0 + a1) / 2
      const bm = (b0 + b1) / 2
      bast = { area, v, cx: am * c - bm * s, cz: am * s + bm * c, l: a1 - a0, b: b1 - b0 }
    }
  }
  if (bast.b > bast.l) bast = { ...bast, v: bast.v + Math.PI / 2, l: bast.b, b: bast.l }
  return bast
}

export function ringArea(p: Punkt[]) {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    a += p[i].x * q.z - q.x * p[i].z
  }
  return Math.abs(a) / 2
}

export function byggVarld(karta: Karta, R: Rapier, varld: RAPIER.World, miljo: { mobil: boolean }): Varld {
  const grupp = new THREE.Group()
  const underlag = new Map<number, Underlag>()
  const fast = varld.createRigidBody(R.RigidBodyDesc.fixed())
  const H = karta.halv
  const YTTRE = karta.halv + karta.kuliss

  const visa = (g: THREE.BufferGeometry, m: THREE.Material, kasta = false, ta = true) => {
    const n = new THREE.Mesh(g, m)
    n.castShadow = kasta
    n.receiveShadow = ta
    n.matrixAutoUpdate = false
    grupp.add(n)
    return n
  }
  const lada = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, vinkel: number, friktion = 0.35) => {
    varld.createCollider(
      R.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(cx, cy, cz)
        .setRotation({ x: 0, y: Math.sin(vinkel / 2), z: 0, w: Math.cos(vinkel / 2) })
        .setFriction(friktion)
        .setRestitution(0.12),
      fast,
    )
  }

  // --- Mark --------------------------------------------------------------
  const markyta = (poly: Ringar[], y: number, m: THREE.Material, skala: number, u?: Underlag) => {
    const { pos, index } = triangulera(poly, y)
    const g = new THREE.BufferGeometry()
    const uv: number[] = []
    const nor: number[] = []
    for (let i = 0; i < pos.length; i += 3) {
      uv.push(pos[i] / skala, pos[i + 2] / skala)
      nor.push(0, 1, 0)
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    visa(g, m)
    if (u) {
      const k = varld.createCollider(R.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(index)).setFriction(0.5), fast)
      underlag.set(k.handle, u)
    }
  }
  const asfalt = variera(new THREE.MeshStandardMaterial({ map: tex.asfalt(), roughness: 0.93 }), 0.55)
  const plattor = variera(new THREE.MeshStandardMaterial({ map: tex.plattor(), roughness: 0.9 }), 0.3)
  const sten = variera(new THREE.MeshStandardMaterial({ map: tex.gatsten(), roughness: 0.9 }), 0.4)
  const gras = variera(new THREE.MeshStandardMaterial({ map: tex.gras(), roughness: 1 }), 0.6)
  const betong = new THREE.MeshStandardMaterial({ map: tex.betong(), roughness: 0.92 })
  markyta(karta.vag, HOJD_VAG, asfalt, 7, 'asfalt')
  markyta(karta.trottoar, HOJD_TROTTOAR, plattor, 3.2, 'sten')
  markyta(karta.gard, HOJD_TROTTOAR, sten, 3, 'sten')
  markyta(karta.gras, HOJD_TROTTOAR, gras, 6, 'gras')
  // Ett lager strax under täcker hårfina springor mellan ytorna
  markyta(karta.land, HOJD_VAG - 0.04, asfalt, 7, 'asfalt')

  // --- Kanter: kantsten, kajer och brosidor --------------------------------
  const kant = new Byggare()
  const kanter = (linjer: number[][], y0: number, y1: number) => {
    for (const l of linjer) {
      const p = punkter(l)
      for (let i = 0; i + 1 < p.length; i++) {
        const [a, b] = [p[i], p[i + 1]]
        const L = Math.hypot(b.x - a.x, b.z - a.z)
        if (L < 0.01) continue
        const n = [(b.z - a.z) / L, 0, -(b.x - a.x) / L]
        const hog = (y1 - y0) / 2.4
        kant.fyr(
          [[a.x, y0, a.z], [b.x, y0, b.z], [b.x, y1, b.z], [a.x, y1, a.z]],
          n,
          [[0, 0], [L / 2.4, 0], [L / 2.4, hog], [0, hog]],
        )
      }
    }
  }
  kanter(karta.kantsten, HOJD_VAG - 0.04, HOJD_TROTTOAR)
  kanter(karta.kaj, HOJD_BOTTEN, HOJD_TROTTOAR)
  kanter(karta.brokant, -0.95, HOJD_TROTTOAR + 0.02)
  const kantmaterial = betong.clone()
  kantmaterial.side = THREE.DoubleSide
  visa(kant.geometri(), kantmaterial)
  // Ljus kantsten ovanpå trottoarkanten
  const topp = new Byggare()
  for (const l of karta.kantsten) {
    const p = punkter(l)
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]]
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      if (L < 0.05) continue
      const nx = ((b.z - a.z) / L) * 0.13
      const nz = (-(b.x - a.x) / L) * 0.13
      const y = HOJD_TROTTOAR + 0.012
      topp.fyr(
        [[a.x - nx, y, a.z - nz], [a.x + nx, y, a.z + nz], [b.x + nx, y, b.z + nz], [b.x - nx, y, b.z - nz]],
        [0, 1, 0],
        [[0, 0], [0.1, 0], [0.1, L / 2.4], [0, L / 2.4]],
      )
    }
  }
  const toppmaterial = new THREE.MeshStandardMaterial({ map: betong.map, color: '#d8d6d0', roughness: 0.9, side: THREE.DoubleSide })
  visa(topp.geometri(), toppmaterial)

  // --- Vatten --------------------------------------------------------------
  const vagor = tex.vagor()
  vagor.repeat.set(YTTRE / 6.5, YTTRE / 6.5)
  const vatten = new THREE.Mesh(
    new THREE.PlaneGeometry(YTTRE * 2, YTTRE * 2).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#1d343a', roughness: 0.2, metalness: 0, normalMap: vagor, normalScale: new THREE.Vector2(0.2, 0.2) }),
  )
  vatten.position.y = HOJD_VATTEN
  vatten.receiveShadow = true
  grupp.add(vatten)
  varld.createCollider(R.ColliderDesc.cuboid(YTTRE, 0.5, YTTRE).setTranslation(0, HOJD_BOTTEN - 0.5, 0), fast)
  // Kajväggar som bilen inte kan köra igenom när den ligger i vattnet
  for (const l of karta.kaj) {
    const p = punkter(l)
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]]
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      if (Math.max(Math.abs(a.x), Math.abs(a.z)) > H + 20 || L < 0.05) continue
      lada((a.x + b.x) / 2, (HOJD_BOTTEN - 0.8) / 2, (a.z + b.z) / 2, L / 2, (-0.8 - HOJD_BOTTEN) / 2, 0.15, Math.atan2(-(b.z - a.z), b.x - a.x))
    }
  }

  // --- Vägmarkering ----------------------------------------------------------
  const mark = new Byggare()
  const Y = HOJD_VAG + 0.012
  const uv0 = [[0, 0], [0, 0], [0, 0], [0, 0]]
  for (const l of karta.streck) {
    const p = punkter(l)
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]]
      const L = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const nx = ((b.z - a.z) / L) * 0.07
      const nz = (-(b.x - a.x) / L) * 0.07
      mark.fyr([[a.x - nx, Y, a.z - nz], [a.x + nx, Y, a.z + nz], [b.x + nx, Y, b.z + nz], [b.x - nx, Y, b.z - nz]], [0, 1, 0], uv0)
    }
  }
  for (const [cx, cy, v] of karta.zebra) {
    const ux = Math.cos(v) * 0.25
    const uz = -Math.sin(v) * 0.25
    const wx = Math.sin(v) * 1.5
    const wz = Math.cos(v) * 1.5
    const x = cx / 100
    const z = -cy / 100
    mark.fyr(
      [[x - ux - wx, Y, z - uz - wz], [x + ux - wx, Y, z + uz - wz], [x + ux + wx, Y, z + uz + wz], [x - ux + wx, Y, z - uz + wz]],
      [0, 1, 0],
      uv0,
    )
  }
  visa(mark.geometri(), new THREE.MeshStandardMaterial({ color: '#d4d4cd', roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))

  byggHus(karta, visa, lada)
  byggTrad(karta, grupp, lada, miljo.mobil)
  byggLyktor(karta, grupp, lada)

  // --- Räcken på broar och runt spelområdet ------------------------------------
  const delar: THREE.BufferGeometry[] = []
  const stang = (a: Punkt, b: Punkt, y: number, h: number, t: number) => {
    const L = Math.hypot(b.x - a.x, b.z - a.z)
    const g = new THREE.BoxGeometry(L + t, h, t)
    g.rotateY(Math.atan2(-(b.z - a.z), b.x - a.x))
    g.translate((a.x + b.x) / 2, y, (a.z + b.z) / 2)
    delar.push(g)
  }
  const racke = (p: Punkt[], hojd: number, glest: boolean) => {
    let rest = 0
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]]
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      if (L < 0.05) continue
      if (glest) stang(a, b, hojd - 0.16, 0.3, 0.06)
      else for (const k of [1, 0.7, 0.4]) stang(a, b, HOJD_TROTTOAR + (hojd - HOJD_TROTTOAR) * k, 0.05, 0.05)
      const steg = glest ? 4 : 2
      for (; rest < L; rest += steg) {
        const g = new THREE.BoxGeometry(0.08, hojd + 0.1, 0.08)
        g.translate(a.x + ((b.x - a.x) * rest) / L, hojd / 2 - 0.05, a.z + ((b.z - a.z) * rest) / L)
        delar.push(g)
      }
      rest -= L
      if (Math.max(Math.abs(a.x), Math.abs(a.z)) < H + 20)
        lada((a.x + b.x) / 2, hojd / 2, (a.z + b.z) / 2, L / 2, hojd / 2 + 0.2, 0.08, Math.atan2(-(b.z - a.z), b.x - a.x), 0.2)
    }
  }
  for (const l of karta.racke) racke(punkter(l), 1.15, false)
  const torr = (x: number, z: number) => !karta.vatten.some((v) => iPolygon(v, x, z))
  for (const [ax, az, dx, dz] of [[-H, -H, 1, 0], [-H, H, 1, 0], [-H, -H, 0, 1], [H, -H, 0, 1]]) {
    for (let s = 0; s < H * 2; s += 4) {
      const a = { x: ax + dx * s, z: az + dz * s }
      const b = { x: a.x + dx * 4, z: a.z + dz * 4 }
      if (torr(a.x, a.z) && torr(b.x, b.z)) racke([a, b], 0.75, true)
    }
    // Osynlig vägg ovanför räcket, så att spelområdet alltid tar slut här
    lada(ax + dx * H, 0, az + dz * H, dx ? H : 0.2, 12, dz ? H : 0.2, 0, 0.1)
  }
  visa(mergeGeometries(delar), new THREE.MeshStandardMaterial({ color: '#8c9294', roughness: 0.45, metalness: 0.75 }), true)

  // Vägbommar där gatorna lämnar området
  const bommar: THREE.BufferGeometry[] = []
  for (const g of karta.gator) {
    const p = punkter(g.p)
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]]
      for (const axel of ['x', 'z'] as const)
        for (const sida of [-H, H]) {
          if (a[axel] - sida === 0 || (a[axel] - sida) * (b[axel] - sida) >= 0) continue
          const t = (sida - a[axel]) / (b[axel] - a[axel])
          const x = a.x + (b.x - a.x) * t
          const z = a.z + (b.z - a.z) * t
          if (Math.max(Math.abs(x), Math.abs(z)) > H + 0.1) continue
          const bredd = g.b + 1.5
          const bom = new THREE.BoxGeometry(axel === 'x' ? 0.12 : bredd, 0.34, axel === 'x' ? bredd : 0.12)
          bom.translate(x - (axel === 'x' ? Math.sign(sida) * 0.5 : 0), 1.0, z - (axel === 'z' ? Math.sign(sida) * 0.5 : 0))
          const upos = bom.getAttribute('position')
          const uv = bom.getAttribute('uv')
          for (let j = 0; j < upos.count; j++) uv.setXY(j, (axel === 'x' ? upos.getZ(j) : upos.getX(j)) + upos.getY(j), 0)
          bommar.push(bom)
        }
    }
  }
  if (bommar.length) {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 4
    const g = c.getContext('2d')!
    g.fillStyle = '#e8c21d'
    g.fillRect(0, 0, 64, 4)
    g.fillStyle = '#c42a1c'
    g.fillRect(0, 0, 32, 4)
    const t = new THREE.CanvasTexture(c)
    t.wrapS = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    visa(mergeGeometries(bommar), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), true)
  }

  // --- Omgivning -----------------------------------------------------------------
  const utanfor = new THREE.Shape([[-4000, -4000], [4000, -4000], [4000, 4000], [-4000, 4000]].map(([x, y]) => new THREE.Vector2(x, y)))
  utanfor.holes.push(new THREE.Path([[-YTTRE, -YTTRE], [-YTTRE, YTTRE], [YTTRE, YTTRE], [YTTRE, -YTTRE]].map(([x, y]) => new THREE.Vector2(x, y))))
  const slatt = new THREE.ShapeGeometry(utanfor)
  slatt.rotateX(-Math.PI / 2)
  visa(slatt, new THREE.MeshStandardMaterial({ color: '#46562f', roughness: 1 }), false, false)
  const n = 360
  const as = new Byggare()
  for (let i = 0; i < n; i++) {
    const h = (j: number) => 24 + 13 * Math.sin(j * 0.11) + 8 * Math.sin(j * 0.037 + 2) + 5 * Math.sin(j * 1.7) + 3 * Math.sin(j * 4.1)
    const q = (j: number, y: number) => {
      const v = (j / n) * Math.PI * 2
      return [Math.cos(v) * 1300, y, Math.sin(v) * 1300]
    }
    const v = (i / n) * Math.PI * 2
    as.fyr([q(i, -2), q(i, h(i)), q(i + 1, h((i + 1) % n)), q(i + 1, -2)], [-Math.cos(v), 0.3, -Math.sin(v)], uv0)
  }
  visa(as.geometri(), new THREE.MeshStandardMaterial({ color: '#2f3f28', roughness: 1, side: THREE.DoubleSide }), false, false)

  return {
    grupp,
    underlag,
    uppdatera(dt) {
      vagor.offset.x = (vagor.offset.x + dt * 0.035) % 1
      vagor.offset.y = (vagor.offset.y + dt * 0.06) % 1
    },
  }
}

type Visa = (g: THREE.BufferGeometry, m: THREE.Material, kasta?: boolean, ta?: boolean) => THREE.Mesh
type Lada = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, vinkel: number, friktion?: number) => void

function fasadval(h: Hus): { sort: tex.Fasadsort; farg: string; butik: boolean } {
  const s = h.s
  switch (h.t) {
    case 'villa':
      return s < 0.7 ? { sort: 'panel', farg: valj(TRA, s, 1), butik: false } : { sort: 'puts', farg: valj(PUTS, s, 1), butik: false }
    case 'garage':
      return { sort: 'slat', farg: valj(TRA, s, 2), butik: false }
    case 'hall':
      return { sort: 'plat', farg: valj(PLAT, s, 1), butik: false }
    case 'kontor':
      return s < 0.35 ? { sort: 'tegel', farg: valj(TEGEL, s, 1), butik: true } : { sort: 'kontor', farg: valj([...PLAT, '#d8cdb8'], s, 1), butik: true }
    case 'kyrka':
      return { sort: 'puts', farg: '#efe9dc', butik: false }
    case 'offentlig':
      return s < 0.6 ? { sort: 'tegel', farg: valj(TEGEL, s, 1), butik: false } : { sort: 'puts', farg: valj(PUTS, s, 1), butik: false }
    case 'stenhus':
      return s < 0.45 ? { sort: 'tegel', farg: valj(TEGEL, s, 1), butik: true } : { sort: 'puts', farg: valj(PUTS, s, 1), butik: true }
    default:
      return s < 0.5 ? { sort: 'tegel', farg: valj(TEGEL, s, 1), butik: false } : { sort: 'puts', farg: valj(PUTS, s, 1), butik: false }
  }
}

function byggHus(karta: Karta, visa: Visa, lada: Lada) {
  const BIT = 300
  const vaggar = new Map<string, Byggare>()
  const hamta = (sort: string, x: number, z: number) => {
    const nyckel = `${sort}|${Math.floor(x / BIT)}|${Math.floor(z / BIT)}`
    let b = vaggar.get(nyckel)
    if (!b) vaggar.set(nyckel, (b = new Byggare()))
    return b
  }

  for (const h of karta.hus) {
    const ringar = h.p.map(punkter)
    const ytter = ringar[0]
    const { x: mx, z: mz } = ytter[0]
    const ljus = 0.9 + ((h.s * 31) % 1) * 0.16

    if (h.t === 'tak') {
      // Skärmtak: skiva på stolpar
      const { pos, index } = triangulera([h.p], h.h)
      const b = hamta('platt', mx, mz)
      const f = new THREE.Color('#6d7174')
      const bas = b.pos.length / 3
      b.pos.push(...pos)
      for (let i = 0; i < pos.length / 3; i++) {
        b.nor.push(0, 1, 0)
        b.uv.push(pos[i * 3] / 4, pos[i * 3 + 2] / 4)
        b.farg.push(f.r, f.g, f.b)
      }
      b.index.push(...index.map((i) => i + bas))
      const under = hamta('slat', mx, mz)
      for (let i = 0; i < ytter.length; i++) {
        const [a, c] = [ytter[i], ytter[(i + 1) % ytter.length]]
        const L = Math.hypot(c.x - a.x, c.z - a.z)
        if (L < 0.05) continue
        const n = [-(c.z - a.z) / L, 0, (c.x - a.x) / L]
        under.fyr([[a.x, h.h - 0.25, a.z], [c.x, h.h - 0.25, c.z], [c.x, h.h, c.z], [a.x, h.h, a.z]], n, [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]], f)
      }
      continue
    }

    const val = fasadval(h)
    const farg = new THREE.Color(val.farg).multiplyScalar(ljus)
    const vaning = h.h / h.v
    const butik = val.butik && h.v > 1
    const rekt = minstaRektangel(ytter)
    const fyllnad = ringArea(ytter) / rekt.area
    const sadel = ringar.length === 1 && fyllnad > 0.8 && rekt.b < 17 && rekt.b > 2 && !['kontor', 'hall'].includes(h.t)
    const vagghojd = sadel && h.t === 'villa' ? h.h - 0.6 : h.h

    for (const r of ringar) {
      for (let i = 0; i < r.length; i++) {
        const [a, b] = [r[i], r[(i + 1) % r.length]]
        const L = Math.hypot(b.x - a.x, b.z - a.z)
        if (L < 0.03) continue
        // I kartans koordinater går ytterringen moturs, så utsidan ligger till höger
        const n = [-(b.z - a.z) / L, 0, (b.x - a.x) / L]
        const fack = L < 2 ? 0 : Math.max(1, Math.round(L / tex.FACK))
        const u0 = fack ? Math.floor(h.s * 13 + i) % 4 / 4 : -L / 2 / 14
        const u1 = fack ? u0 + fack / 4 : L / 2 / 14
        const vagg = (sort: string, y0: number, y1: number, v0: number, v1: number, f: THREE.Color) =>
          hamta(sort, mx, mz).fyr([[a.x, y0, a.z], [b.x, y0, b.z], [b.x, y1, b.z], [a.x, y1, a.z]], n, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], f)
        if (butik) {
          vagg('butik', 0, vaning, 0, 0.5, farg)
          vagg(val.sort, vaning, vagghojd, 0, (vagghojd - vaning) / vaning / 2, farg)
        } else vagg(val.sort, 0, vagghojd, 0, vagghojd / vaning / 2, farg)

        if (h.k && L > 0.25) {
          const cx = (a.x + b.x) / 2 - n[0] * 0.3
          const cz = (a.z + b.z) / 2 - n[2] * 0.3
          lada(cx, h.h / 2, cz, L / 2, h.h / 2 + 0.5, 0.3, Math.atan2(-(b.z - a.z), b.x - a.x))
        }
      }
    }

    if (sadel) {
      // Sadeltak på den minsta omslutande rektangeln
      const lut = h.t === 'kyrka' ? 1.1 : h.t === 'garage' ? 0.35 : 0.55
      const ut = 0.35
      const hl = rekt.l / 2 + ut
      const hb = rekt.b / 2 + ut
      const y0 = vagghojd - ut * lut
      const y1 = vagghojd + (rekt.b / 2) * lut
      const c = Math.cos(rekt.v)
      const s = Math.sin(rekt.v)
      const P = (u: number, w: number, y: number) => [rekt.cx + u * c - w * s, y, rekt.cz + u * s + w * c]
      const tf = new THREE.Color(valj(TAKFARG, h.s, 3)).multiplyScalar(1.35)
      const tak = hamta('pannor', mx, mz)
      const nl = Math.hypot(1, lut)
      for (const sida of [1, -1]) {
        const N = [(-s * sida * lut) / nl, 1 / nl, (c * sida * lut) / nl]
        const kant = [P(-hl * sida, hb * sida, y0), P(hl * sida, hb * sida, y0), P(hl * sida, 0, y1), P(-hl * sida, 0, y1)]
        const V = Math.hypot(hb, y1 - y0) / 2.4
        tak.fyr(kant, N, [[0, 0], [(hl * 2) / 2.4, 0], [(hl * 2) / 2.4, V], [0, V]], tf)
        // Undersida
        tak.fyr([...kant].reverse().map((p) => [p[0], p[1] - 0.12, p[2]]), [-N[0], -N[1], -N[2]], [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]], tf.clone().multiplyScalar(0.4))
        // Gavelspets
        const g = (rekt.l / 2) * sida
        const w = rekt.b / 2
        hamta('slat', mx, mz).fyr([P(g, w * sida, vagghojd), P(g, -w * sida, vagghojd), P(g, 0, y1)], [c * sida, 0, s * sida], [[0.0, 0], [0.05, 0], [0.02, 0.05]], farg)
      }
    } else {
      const { pos, index } = triangulera([h.p], h.h)
      const b = hamta('platt', mx, mz)
      const bas = b.pos.length / 3
      const f = new THREE.Color(valj(['#8b8b8b', '#a5a29b', '#7a7c80', '#93685a'], h.s, 5)).multiplyScalar(1.3)
      b.pos.push(...pos)
      for (let i = 0; i < pos.length / 3; i++) {
        b.nor.push(0, 1, 0)
        b.uv.push(pos[i * 3] / 5, pos[i * 3 + 2] / 5)
        b.farg.push(f.r, f.g, f.b)
      }
      b.index.push(...index.map((i) => i + bas))
      // Taksarg
      for (const r of ringar)
        for (let i = 0; i < r.length; i++) {
          const [a, c] = [r[i], r[(i + 1) % r.length]]
          const L = Math.hypot(c.x - a.x, c.z - a.z)
          if (L < 0.2) continue
          const n = [-(c.z - a.z) / L, 0, (c.x - a.x) / L]
          const o = 0.14
          const A = [a.x + n[0] * o, a.z + n[2] * o]
          const B = [c.x + n[0] * o, c.z + n[2] * o]
          const sf = new THREE.Color('#4c4f53')
          const q = [[0, 0], [0.05, 0], [0.05, 0.03], [0, 0.03]]
          const sarg = hamta('slat', mx, mz)
          sarg.fyr([[A[0], h.h - 0.12, A[1]], [B[0], h.h - 0.12, B[1]], [B[0], h.h + 0.2, B[1]], [A[0], h.h + 0.2, A[1]]], n, q, sf)
          sarg.fyr([[A[0], h.h + 0.2, A[1]], [B[0], h.h + 0.2, B[1]], [c.x - n[0] * o, h.h + 0.2, c.z - n[2] * o], [a.x - n[0] * o, h.h + 0.2, a.z - n[2] * o]], [0, 1, 0], q, sf)
        }
    }
  }

  const material: Record<string, THREE.Material> = {
    platt: new THREE.MeshStandardMaterial({ map: tex.takpapp(), vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
    pannor: new THREE.MeshStandardMaterial({ map: tex.takpannor(), vertexColors: true, roughness: 0.8 }),
  }
  for (const sort of ['puts', 'tegel', 'panel', 'kontor', 'plat', 'butik', 'slat'] as const) {
    const { karta: map, grovhet } = tex.fasad(sort)
    material[sort] = new THREE.MeshStandardMaterial({ map, roughnessMap: grovhet, vertexColors: true, roughness: 0.92 })
  }
  for (const [nyckel, b] of vaggar) visa(b.geometri(), material[nyckel.split('|')[0]], true)
}

function byggTrad(karta: Karta, grupp: THREE.Group, lada: Lada, mobil: boolean) {
  // Kronan består av korsade lövskivor med normaler som pekar utåt, vilket ger mjuk skuggning
  const skivor: THREE.BufferGeometry[] = []
  const antal = mobil ? 9 : 14
  for (let i = 0; i < antal; i++) {
    const g = new THREE.PlaneGeometry(1.5, 1.5)
    const y = 1 - (2 * (i + 0.5)) / antal
    const v = i * 2.39996
    const r = Math.sqrt(1 - y * y)
    const d = new THREE.Vector3(Math.cos(v) * r, y, Math.sin(v) * r)
    g.lookAt(d.clone().add(new THREE.Vector3(Math.sin(i * 7) * 0.5, Math.cos(i * 5) * 0.4, 0)))
    g.translate(d.x * 0.52, d.y * 0.52, d.z * 0.52)
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const t = new THREE.Vector3()
    for (let j = 0; j < p.count; j++) {
      t.fromBufferAttribute(p, j).add(new THREE.Vector3(0, 0.35, 0)).normalize()
      n.setXYZ(j, t.x, t.y, t.z)
    }
    skivor.push(g)
  }
  const krona = mergeGeometries(skivor)
  const stam = new THREE.CylinderGeometry(0.13, 0.2, 1, 6, 1, true).translate(0, 0.5, 0)
  const lovmaterial = new THREE.MeshStandardMaterial({ map: tex.lov(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 })
  // Behåll normalerna utåt även på skivornas baksidor, annars får kronan ljusa kanter
  lovmaterial.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
  }
  const stammaterial = new THREE.MeshStandardMaterial({ color: '#574a3c', roughness: 1 })

  const bitar = new Map<string, [number, number, number][]>()
  karta.trad.forEach(([cx, cy], i) => {
    if (mobil && i % 3 === 0 && Math.max(Math.abs(cx), Math.abs(cy)) > karta.halv * 100) return
    const x = cx / 100
    const z = -cy / 100
    const k = `${Math.floor(x / 190)}|${Math.floor(z / 190)}`
    if (!bitar.has(k)) bitar.set(k, [])
    bitar.get(k)!.push([x, z, i])
  })
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const f = new THREE.Color()
  const upp = new THREE.Vector3(0, 1, 0)
  for (const lista of bitar.values()) {
    const kronor = new THREE.InstancedMesh(krona, lovmaterial, lista.length)
    const stammar = new THREE.InstancedMesh(stam, stammaterial, lista.length)
    lista.forEach(([x, z, i], j) => {
      const s = (Math.sin(i * 12.9898) * 43758.5453) % 1
      const a = Math.abs(s)
      const hojd = 6.5 + a * 6
      const bredd = 2.1 + ((a * 7) % 1) * 1.3
      q.setFromAxisAngle(upp, a * 40)
      m.compose(new THREE.Vector3(x, hojd * 0.66, z), q, new THREE.Vector3(bredd, hojd * 0.38, bredd))
      kronor.setMatrixAt(j, m)
      f.setHSL(0.22 + ((a * 13) % 1) * 0.06, 0.32, 0.6 + ((a * 5) % 1) * 0.25)
      kronor.setColorAt(j, f)
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1 + a * 0.6, hojd * 0.6, 1 + a * 0.6))
      stammar.setMatrixAt(j, m)
      if (Math.max(Math.abs(x), Math.abs(z)) < karta.halv) lada(x, 2, z, 0.17, 2, 0.17, 0)
    })
    for (const n of [kronor, stammar]) {
      n.castShadow = true
      n.receiveShadow = n === stammar
      n.computeBoundingSphere()
      grupp.add(n)
    }
  }
}

function byggLyktor(karta: Karta, grupp: THREE.Group, lada: Lada) {
  const stolpe = new THREE.CylinderGeometry(0.05, 0.085, 6.2, 8).translate(0, 3.1, 0)
  const arm = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 6).rotateX(Math.PI / 2).translate(0, 6.15, 0.5)
  const huvud = new THREE.BoxGeometry(0.24, 0.1, 0.6).translate(0, 6.13, 1.15)
  const g = mergeGeometries([stolpe, arm, huvud])
  const n = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#3b4144', roughness: 0.5, metalness: 0.6 }), karta.lyktor.length)
  const m = new THREE.Matrix4()
  karta.lyktor.forEach(([cx, cy, v], i) => {
    // v är riktningen mot gatan i kartans koordinater (y norrut)
    const x = cx / 100
    const z = -cy / 100
    m.makeRotationY(Math.atan2(Math.cos(v), -Math.sin(v))).setPosition(x, 0, z)
    n.setMatrixAt(i, m)
    if (Math.max(Math.abs(x), Math.abs(z)) < karta.halv) lada(x, 2, z, 0.09, 2, 0.09, 0)
  })
  n.castShadow = true
  n.computeBoundingSphere()
  grupp.add(n)
}
