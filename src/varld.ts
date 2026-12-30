import { ersattsAvLokes, rojLokes } from './lokes'
import { taNer } from './valtbart'
import type RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { delat, slang } from './delat'
import { byggFjarran } from './fjarran'
import { DJUP, HOJD_TROTTOAR, HOJD_VAG, forsniva, laddaRuta, punkter, triangulera, vattenniva, type Fjarran, type Hus, type Karta, type Punkt, type Ringar, type Ruta } from './karta'
import { byggFors } from './fors'
import { byggLandmarken, egenFasad } from './landmarken'
import { byggLandsbygd } from './landsbygd'
import { Lampkarta, lampljus, medLampljus, type Ljussattning } from './ljus'
import { byggFina, byggRekvisita, finaBilar, uppdateraFina, uppfartsgrus } from './rekvisita'
import { byggSkog, granform } from './skog'
import { Terrang } from './terrang'
import * as tex from './texturer'

export type Underlag = 'asfalt' | 'sten' | 'grus' | 'gras'

export interface Varld {
  grupp: THREE.Group
  underlag: Map<number, Underlag>
  terrang: Terrang
  uppdatera(dt: number, kamera: THREE.Vector3, bil: THREE.Vector3, synfalt?: THREE.Frustum): void
  kompilera: Kompilera | null
  ljussatt(l: Ljussattning): void
  /** Bygger allt runt en plats innan spelet går vidare */
  gorKlart(x: number, z: number, framsteg: (andel: number) => Promise<void>): Promise<void>
  /** Om marken på en plats är byggd */
  klar(x: number, z: number): boolean
  antal(): { byggda: number; ko: number }
}

type Miljo = { mobil: boolean; tid: { value: number }; natt: { value: number } }
export type Bygge<T = void> = Generator<void, T>

interface Byggd {
  grupp: THREE.Group
  kropp: RAPIER.RigidBody
  handtag: number[]
  lampor: [number, number][]
  uppdatera(dt: number, kamera: THREE.Vector3): void
  slapp(): void
}

type Rapier = typeof RAPIER

/** Samlar fyrhörningar och trianglar till en geometri. */
export class Byggare {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  farg: number[] = []
  index: number[] = []
  /** läggs till höjden på allt som byggs */
  bas = 0
  fyr(p: number[][], n: number[], uv: number[][], f?: THREE.Color) {
    const s = this.pos.length / 3
    for (let i = 0; i < p.length; i++) {
      this.pos.push(p[i][0], p[i][1] + this.bas, p[i][2])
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
function variera(m: THREE.MeshStandardMaterial, styrka: number, vata?: { value: number }, berg = false) {
  m.onBeforeCompile = (s) => {
    s.uniforms.vata = vata ?? { value: 0 }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBrant;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvBrant = normal.y;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBrant; uniform float vata;')
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         // Vattenpölar i svackorna och en blöt film på resten
         float pol = smoothstep(0.5, 0.62, texture2D(map, vMapUv * 0.031).g / max(textureLod(map, vMapUv, 9.0).g, 0.01) * 0.5 + 0.06 * (texture2D(map, vMapUv * 0.21).g - 0.3));
         roughnessFactor = mix(roughnessFactor, mix(0.32, 0.13, pol), vata);
         diffuseColor.rgb *= 1.0 - vata * mix(0.34, 0.6, pol);`,
      )
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       vec3 stor = texture2D(map, vMapUv * 0.063).rgb * texture2D(map, vMapUv.yx * 0.171).rgb;
       float medel = dot(textureLod(map, vMapUv, 9.0).rgb, vec3(0.333));
       diffuseColor.rgb *= mix(1.0, clamp(dot(stor, vec3(0.333)) / (medel * medel), 0.45, 1.7), ${styrka.toFixed(2)});
       ${berg ? 'float klippa = smoothstep(0.86, 0.74, vBrant); float g0 = dot(diffuseColor.rgb, vec3(0.333)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.25, 1.18, 1.1) * g0 * (0.7 + 6.0 * texture2D(map, vMapUv * vec2(0.4, 0.09)).g), klippa);' : ''}`,
    )
  }
  return medLampljus(m)
}

const PUTS = ['#e3cf9f', '#e6dfcd', '#d9b98c', '#dcd6c8', '#ece9e0', '#e0d8c8', '#cbb08e', '#dcc9a4', '#c3c8c8', '#d3a78c']
const TEGEL = ['#b06450', '#9c5546', '#caa276', '#8f5548', '#d2b48a', '#ac6c56']
const TRA = ['#8c2f22', '#e9e4d6', '#e2c98b', '#b9c3bd', '#f1efe8', '#93a29a']
const CENTRUMTEGEL = ['#8a5546', '#a8705a', '#85695a', '#9c6a58', '#cfab7c', '#8a6050', '#b07a64']
const PLAT = ['#c9ccce', '#8f999f', '#b7b1a4', '#7c8b95']
/** Taken i Trollhättan är nästan alla av orangerött tegel (flygfoton på Wikimedia Commons) */
const TAKFARG = ['#a8502f', '#b05a36', '#9a4630', '#b4623c', '#4a4b4f', '#a4522f', '#8f4330']
/** Villorna från sjuttiotalet nedanför Halleberg: mörkt trä och tegel, bruna och svarta tak */
const VARGON_TRA = ['#4d3628', '#5b2a22', '#3f3632', '#7a2c22', '#6b4a34', '#8c2f22', '#c98a3c']
const VARGON_TAK = ['#4a3630', '#3b3533', '#553a32', '#46413e', '#5e3b32', '#8e3a2c']
const VILLA_LJUS = ['#efe9dc', '#e6cf94', '#f1efe8', '#d9b46a', '#8c2f22', '#ead9b4', '#e9e4d6', '#c7cdc6', '#dcae74']
const iVargon = (x: number) => x > 5000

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

/** Gemensamma reglage för material som alla rutor delar */
const vata = { value: 0 }
const fonster = { value: 0 }
const lampstyrka = { value: 0 }
const lampvata = { value: 0 }
const lampmarkniva = { value: 0 }
const gloder = new THREE.MeshBasicMaterial({ color: '#ffd9a0' })
gloder.userData.delad = true

type Bild = 'aker' | 'stangsel'
const bild = (namn: Bild) => delat(`bild ${namn}`, tex[namn])
type Foto = 'tegel' | 'asfalt' | 'plattor' | 'grus' | 'skogsmark' | 'berg'
/** Fotograferad yta med relief. Mobilen klarar sig utan reliefen. */
export const fotoyta = (namn: Foto, farg: string, roughness: number, relief: number, mobil: boolean, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({
    map: delat(`foto ${namn}`, () => tex.foto(`${namn}.webp`)),
    normalMap: mobil ? null : delat(`relief ${namn}`, () => tex.foto(`${namn}_relief.webp`, false)),
    normalScale: new THREE.Vector2(relief, relief), color: farg, roughness, ...extra,
  })

/** Gör i ordning det som bara behövs på landet redan under laddningen, så att bilden inte hackar när man lämnar stan */
function forbered(renderare: THREE.WebGLRenderer, mobil: boolean) {
  for (const n of ['aker', 'stangsel'] as const) renderare.initTexture(bild(n))
  for (const m of Object.values(delat('fasader', () => fasadmaterial(mobil)))) for (const t of texturerI(m)) renderare.initTexture(t)
  renderare.initTexture(uppfartsgrus().map!)
  const g = granform(mobil)
  for (const m of [g.gren, g.siluett]) renderare.initTexture(m.map!)
}

/** Bygger en ruta i små steg, så att bilden inte hackar när bilen kör in i nya områden. */
function* byggRuta(ruta: Ruta, karta: Karta, T: Terrang, R: Rapier, varld: RAPIER.World, underlag: Map<number, Underlag>, miljo: Miljo): Bygge<Byggd> {
  rojLokes(ruta)
  const grupp = new THREE.Group()
  const fast = varld.createRigidBody(R.RigidBodyDesc.fixed())
  const handtag: number[] = []
  const [VAST, NORR, OST, SODER] = karta.lage(ruta.i, ruta.j)
  const stad = ruta.i < 3 && ruta.j < 4

  const visa = (g: THREE.BufferGeometry, m: THREE.Material, kasta = false, ta = true) => {
    const n = new THREE.Mesh(g, m)
    n.castShadow = kasta
    n.receiveShadow = ta
    n.matrixAutoUpdate = false
    grupp.add(n)
    return n
  }
  const lada = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, vinkel: number, friktion = 0.35) => {
    if (!ruta.kor) return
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
  const markyta = function* (poly: Ringar[], y: number, m: THREE.Material, skala: number, u?: Underlag): Bygge {
    if (!poly.length) return
    const BIT = 250
    const platt = triangulera(poly, 0)
    const bitar = new Map<string, { pos: number[]; nor: number[]; uv: number[]; index: number[]; nr: Map<number, number> }>()
    yield
    for (let i = 0; i < platt.index.length; i += 3) {
      if (i % 300 === 0) yield
      const tri = [0, 1, 2].map((k) => [platt.pos[platt.index[i + k] * 3], platt.pos[platt.index[i + k] * 3 + 2]] as [number, number])
      T.skar(tri, (p) => {
        const nyckel = `${Math.floor((p[0][0] - VAST) / BIT)}|${Math.floor((p[0][1] - NORR) / BIT)}`
        let g = bitar.get(nyckel)
        if (!g) bitar.set(nyckel, (g = { pos: [], nor: [], uv: [], index: [], nr: new Map() }))
        const nr = p.map(([x, z]) => {
          const id = Math.round((x - VAST + 100) * 200) * 2e6 + Math.round((z - NORR + 100) * 200)
          let n = g.nr.get(id)
          if (n === undefined) {
            g.nr.set(id, (n = g.pos.length / 3))
            g.pos.push(x, T.hojd(x, z) + y, z)
            g.nor.push(...T.normal(x, z))
            g.uv.push(x / skala, z / skala)
          }
          return n
        })
        for (let k = 1; k + 1 < p.length; k++) g.index.push(nr[0], nr[k], nr[k + 1])
      })
    }
    for (const b of bitar.values()) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
      g.setIndex(b.index)
      visa(g, m)
      if (u && ruta.kor) {
        // I lagom stora bitar, annars tar en stor yta så lång tid att bilden stannar upp
        for (let i = 0; i < b.index.length; i += 2400) {
          const nr = new Map<number, number>()
          const pos: number[] = []
          const index = b.index.slice(i, i + 2400).map((v) => {
            let n = nr.get(v)
            if (n === undefined) {
              nr.set(v, (n = nr.size))
              pos.push(b.pos[v * 3], b.pos[v * 3 + 1], b.pos[v * 3 + 2])
            }
            return n
          })
          const k = varld.createCollider(R.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(index)).setFriction(0.5), fast)
          underlag.set(k.handle, u)
          handtag.push(k.handle)
          yield
        }
      }
      yield
    }
  }
  /** Marktextur med relief. Mobilen klarar sig utan. */
  const yta = (map: THREE.Texture, roughness: number, hojd: number) => new THREE.MeshStandardMaterial({ map, roughness, normalMap: miljo.mobil ? null : tex.reliefAv(map, hojd) })
  const asfalt = delat('asfalt', () => variera(fotoyta('asfalt', '#bdb7b0', 0.9, 0.6, miljo.mobil), 0.22, vata))
  const plattor = delat('plattor', () => variera(fotoyta('plattor', '#e4e0da', 0.92, 0.8, miljo.mobil), 0.3, vata))
  const sten = delat('sten', () => variera(yta(tex.gatsten(), 0.9, 2.6), 0.4, vata))
  const torgsten = delat('torgsten', () => variera(yta(tex.torgsten(), 0.85, 2.2), 0.25, vata))
  const gras = delat('gras', () => variera(new THREE.MeshStandardMaterial({ map: tex.foto('gras.jpg'), color: '#f2ffb8', roughness: 1 }), 0.45, undefined, true))
  const betong = delat('betong', () => new THREE.MeshStandardMaterial({ map: tex.betong(), roughness: 0.92 }))
  yield* markyta(ruta.vag, HOJD_VAG, asfalt, 4.6, 'asfalt')
  yield* markyta(ruta.trottoar, HOJD_TROTTOAR, plattor, 2.8, 'sten')
  yield* markyta(ruta.torg, HOJD_TROTTOAR, torgsten, 9.6, 'sten')
  yield* markyta(ruta.gard, HOJD_TROTTOAR, sten, 3.4, 'sten')
  yield* markyta(ruta.gras, HOJD_TROTTOAR, gras, 6, 'gras')
  if (ruta.aker.length) yield* markyta(ruta.aker, HOJD_TROTTOAR, delat('aker', () => variera(new THREE.MeshStandardMaterial({ map: bild('aker'), roughness: 1 }), 0.4)), 9, 'gras')
  if (ruta.skogsmark.length) yield* markyta(ruta.skogsmark, HOJD_TROTTOAR, delat('skogsmark', () => variera(fotoyta('skogsmark', '#76804f', 1, 1, miljo.mobil), 0.5)), 4, 'gras')
  if (ruta.planyta.length) yield* markyta(ruta.planyta, HOJD_TROTTOAR, delat('planyta', () => variera(new THREE.MeshStandardMaterial({ map: tex.foto('gras.jpg'), color: '#b9e08a', roughness: 1 }), 0.25)), 5, 'gras')
  const grus = delat('grus', () => variera(fotoyta('grus', '#cfc8bd', 1, 1, miljo.mobil), 0.4, vata))
  yield* markyta(ruta.grus, HOJD_TROTTOAR * 0.4, grus, 4, 'grus')
  yield* markyta(ruta.banvall, HOJD_TROTTOAR, delat('ballast', () => variera(fotoyta('grus', '#938b86', 1, 1, miljo.mobil), 0.3, vata)), 2.2, 'grus')
  // Ett lager strax under täcker hårfina springor mellan ytorna
  yield* markyta(ruta.land, HOJD_VAG - 0.04, asfalt, 4.6, 'asfalt')

  // --- Kanter: kantsten, kajer och brosidor --------------------------------
  const kant = new Byggare()
  const kanter = (b: Byggare, linjer: number[][], y0: (x: number, z: number) => number, y1: number, skala = 2.4) => {
    for (const l of linjer) {
      const p = punkter(l)
      let s = 0
      for (let i = 0; i + 1 < p.length; i++) {
        const q = T.langs(p[i].x, p[i].z, p[i + 1].x, p[i + 1].z)
        for (let k = 0; k + 1 < q.length; k++) {
          const [ax, az] = q[k]
          const [bx, bz] = q[k + 1]
          const L = Math.hypot(bx - ax, bz - az)
          if (L < 0.005) continue
          const [A0, B0] = [y0(ax, az), y0(bx, bz)]
          const [A1, B1] = [T.hojd(ax, az) + y1, T.hojd(bx, bz) + y1]
          b.fyr(
            [[ax, A0, az], [bx, B0, bz], [bx, B1, bz], [ax, A1, az]],
            [(bz - az) / L, 0, -(bx - ax) / L],
            [[s / skala, A0 / skala], [(s + L) / skala, B0 / skala], [(s + L) / skala, B1 / skala], [s / skala, A1 / skala]],
          )
          s += L
        }
      }
    }
  }
  // Under vattenytan: följ närmaste vattennivå, forsen längs klippkanten och kanalen längs kajen
  const markunder = (d: number) => (x: number, z: number) => T.hojd(x, z) + d
  // Kajsten i staden, jordstrand på landet
  const strand = new Byggare()
  kanter(stad ? kant : strand, ruta.kaj, (x, z) => Math.min(-2, T.hojd(x, z) - 1) - DJUP, HOJD_TROTTOAR)
  if (strand.index.length) visa(strand.geometri(), delat('strand', () => fotoyta('berg', '#a89a80', 1, 1, miljo.mobil, { side: THREE.DoubleSide })))
  kanter(kant, ruta.brokant, markunder(-0.95), HOJD_TROTTOAR + 0.02)
  const klippa = new Byggare()
  kanter(klippa, ruta.klippa, (_, z) => forsniva(karta, z) - DJUP, HOJD_TROTTOAR, 5)
  if (klippa.index.length) visa(klippa.geometri(), delat('klippa', () => fotoyta('berg', '#ffffff', 0.95, 1, miljo.mobil, { side: THREE.DoubleSide })))
  const kantmaterial = delat('kant', () => medLampljus(new THREE.MeshStandardMaterial({ map: betong.map, color: '#efe3d0', roughness: 0.85, side: THREE.DoubleSide })))
  if (kant.index.length) visa(kant.geometri(), kantmaterial)
  // Vägkanten på landet: asfaltens sida ned mot grus och gräs
  const vren = new Byggare()
  kanter(vren, ruta.vagkant, markunder(-0.05), HOJD_TROTTOAR * 0.4)
  if (vren.index.length) visa(vren.geometri(), delat('vagkant', () => medLampljus(new THREE.MeshStandardMaterial({ map: grus.map, color: '#8a8472', roughness: 1, side: THREE.DoubleSide }))))
  yield
  // Ljus kantsten ovanpå trottoarkanten
  const topp = new Byggare()
  kanter(topp, ruta.kantsten, markunder(-0.04), HOJD_TROTTOAR + 0.014, 9.6)
  /** Ett smalt band på marken, till exempel kantsten eller målade streck. */
  const band = (b: Byggare, l: number[], halv: number, y: number, inat = 0) => {
    const p = punkter(l)
    let s = 0
    for (let i = 0; i + 1 < p.length; i++) {
      const L = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z)
      if (L < 0.05) continue
      const nx = ((p[i + 1].z - p[i].z) / L) * halv
      const nz = (-(p[i + 1].x - p[i].x) / L) * halv
      const q = T.langs(p[i].x - nx * inat, p[i].z - nz * inat, p[i + 1].x - nx * inat, p[i + 1].z - nz * inat)
      for (let k = 0; k + 1 < q.length; k++) {
        const [ax, az] = q[k]
        const [bx, bz] = q[k + 1]
        const [ya, yb] = [T.hojd(ax, az) + y, T.hojd(bx, bz) + y]
        const s2 = s + Math.hypot(bx - ax, bz - az) / 9.6
        b.fyr([[bx - nx, yb, bz - nz], [bx + nx, yb, bz + nz], [ax + nx, ya, az + nz], [ax - nx, ya, az - nz]], [0, 1, 0], [[s2, 0], [s2, 0.9], [s, 0.9], [s, 0]])
        s = s2
      }
    }
  }
  for (const l of ruta.kantsten) band(topp, l, 0.16, HOJD_TROTTOAR + 0.014, 0.94)
  if (topp.index.length) visa(topp.geometri(), delat('kantsten', () => medLampljus(new THREE.MeshStandardMaterial({ map: tex.kantsten(), roughness: 0.85, side: THREE.DoubleSide }))))
  yield

  // --- Vatten --------------------------------------------------------------
  const vattenmaterial = delat('vatten', () => new THREE.MeshStandardMaterial({ color: '#1a2f33', envMapIntensity: 0.7, roughness: 0.16, metalness: 0, normalMap: delat('vagor', tex.vagor), normalScale: new THREE.Vector2(0.2, 0.2) }))
  const botten: { pos: number[]; index: number[] } = { pos: [], index: [] }
  for (const v of ruta.vatten) {
    if (v.y === undefined) continue
    const { pos, index } = triangulera([v.p], v.y / 100)
    const g = new THREE.BufferGeometry()
    const uv: number[] = []
    for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 13, -pos[i + 2] / 13)
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    g.setIndex(index)
    visa(g, vattenmaterial)
    const bas = botten.pos.length / 3
    botten.pos.push(...pos.map((p, i) => (i % 3 === 1 ? p - DJUP : p)))
    botten.index.push(...index.map((i) => i + bas))
  }
  if (ruta.kor && botten.index.length) varld.createCollider(R.ColliderDesc.trimesh(new Float32Array(botten.pos), new Uint32Array(botten.index)), fast)
  yield
  const fors = ruta.vatten.some((v) => v.y === undefined) ? byggFors(ruta, karta, T, R, varld, fast, grupp, miljo) : null
  // Kajväggar som bilen inte kan köra igenom när den ligger i vattnet
  for (const [linjer, lugnt] of [[ruta.kaj, true], [ruta.klippa, false]] as const)
    for (const l of linjer) {
      const p = punkter(l)
      for (let i = 0; i + 1 < p.length; i++) {
        const [a, b] = [p[i], p[i + 1]]
        const L = Math.hypot(b.x - a.x, b.z - a.z)
        if (L < 0.05) continue
        const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2]
        const y1 = Math.min(T.hojd(a.x, a.z), T.hojd(b.x, b.z)) - 0.8
        const y0 = (lugnt ? Math.min(-2, y1 - 1) : forsniva(karta, mz)) - DJUP
        if (y1 > y0) lada(mx, (y0 + y1) / 2, mz, L / 2, (y1 - y0) / 2, 0.15, Math.atan2(-(b.z - a.z), b.x - a.x))
      }
    }

  // --- Vägmarkering ----------------------------------------------------------
  const mark = new Byggare()
  const Y = HOJD_VAG + 0.012
  for (const l of ruta.streck) band(mark, l, 0.07, Y)
  for (const l of ruta.kantlinje) band(mark, l, 0.06, Y)
  yield
  for (const [cx, cy, v] of ruta.zebra) {
    const ux = Math.cos(v) * 0.25
    const uz = -Math.sin(v) * 0.25
    const wx = Math.sin(v) * 1.5
    const wz = Math.cos(v) * 1.5
    const x = cx / 100
    const z = -cy / 100
    T.skar([[x - ux - wx, z - uz - wz], [x + ux - wx, z + uz - wz], [x + ux + wx, z + uz + wz], [x - ux + wx, z - uz + wz]], (p) =>
      mark.fyr(p.map(([a, b]) => [a, T.hojd(a, b) + Y, b]), [0, 1, 0], p.map(() => [0, 0])),
    )
  }
  const farg = delat('vagfarg', () => {
  const farg = medLampljus(new THREE.MeshStandardMaterial({ color: '#c9c9c2', roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  const farglampa = farg.onBeforeCompile
  farg.onBeforeCompile = (s, r) => {
    farglampa.call(farg, s, r)
    // Färgen vänder alltid uppåt och är sliten av däcken, så att asfalten syns igenom
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 sl = mod(vLampP.xz, 96.0);
        float sli = fract(sin(dot(floor(sl * 24.0), vec2(12.9898, 78.233))) * 43758.5453) * 0.5 + fract(sin(dot(floor(sl * 7.0), vec2(39.3, 11.1))) * 24634.63) * 0.5;
        diffuseColor.rgb *= mix(0.4, 1.0, smoothstep(0.12, 0.34, sli)) * (0.86 + 0.14 * sin(sl.x * 1.3 + 2.0 * sin(sl.y * 0.9)));`)
  }
  return farg
  })
  if (mark.index.length) visa(mark.geometri(), farg)
  yield

  yield* byggHus(ruta, T, visa, lada, miljo)
  const trad = yield* byggTrad(ruta, T, grupp, lada, miljo.mobil)
  const skog = yield* byggSkog(ruta, T, grupp, lada, miljo.mobil)
  const lyktor = byggLyktor(ruta, T, grupp, lada)
  yield
  const rekvisita = yield* byggRekvisita(ruta, karta, T, grupp, lada, miljo.mobil)
  const landmarken = byggLandmarken(ruta, karta, T, grupp, lada, miljo)
  yield
  yield* byggLandsbygd(ruta, karta, T, grupp, visa, lada, miljo)
  yield

  // Mark som fortsätter nedåt längs kartans ytterkant, så att himlen inte syns i glipan mot det grova landskapet
  const sockel = new Byggare()
  for (const [a, b, x0, z0, dx, dz] of [[0, 1, VAST, NORR, 1, 0], [0, -1, VAST, SODER, 1, 0], [-1, 0, VAST, NORR, 0, 1], [1, 0, OST, NORR, 0, 1]])
    if (!karta.finns.has(`${ruta.i + a}_${ruta.j + b}`))
      for (let s = 0; s < karta.index.sida; s += 12.5) {
        const [ax, az, bx, bz] = [x0 + dx * s, z0 + dz * s, x0 + dx * (s + 12.5), z0 + dz * (s + 12.5)]
        const [ya, yb] = [T.hojd(ax, az) + 0.1, T.hojd(bx, bz) + 0.1]
        sockel.fyr([[ax, ya - 70, az], [bx, yb - 70, bz], [bx, yb, bz], [ax, ya, az]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]])
      }
  if (sockel.index.length) visa(sockel.geometri(), delat('sockel', () => new THREE.MeshStandardMaterial({ color: '#39402a', roughness: 1, side: THREE.DoubleSide })))

  // --- Räcken på broar och runt spelområdet ------------------------------------
  const delar: THREE.BufferGeometry[] = []
  const stang = (a: THREE.Vector3, b: THREE.Vector3, h: number, t: number) => {
    const L = a.distanceTo(b)
    const g = new THREE.BoxGeometry(t, h, L + t * 0.5)
    g.applyMatrix4(new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5)))
    delar.push(g)
  }
  const racke = (p: Punkt[], hojd: number, glest: boolean) => {
    let rest = 0
    for (let i = 0; i + 1 < p.length; i++) {
      const q = T.langs(p[i].x, p[i].z, p[i + 1].x, p[i + 1].z)
      for (let k = 0; k + 1 < q.length; k++) {
        const [ax, az] = q[k]
        const [bx, bz] = q[k + 1]
        const L = Math.hypot(bx - ax, bz - az)
        if (L < 0.05) continue
        const [ya, yb] = [T.hojd(ax, az), T.hojd(bx, bz)]
        const punkt = (y: number) => [new THREE.Vector3(ax, ya + y, az), new THREE.Vector3(bx, yb + y, bz)] as const
        if (glest) stang(...punkt(hojd - 0.16), 0.3, 0.06)
        else for (const f of [1, 0.7, 0.4]) stang(...punkt(HOJD_TROTTOAR + (hojd - HOJD_TROTTOAR) * f), 0.05, 0.05)
        const steg = glest ? 4 : 2
        for (; rest < L; rest += steg) {
          const [x, z] = [ax + ((bx - ax) * rest) / L, az + ((bz - az) * rest) / L]
          const g = new THREE.BoxGeometry(0.08, hojd + 0.1, 0.08)
          g.translate(x, T.hojd(x, z) + hojd / 2 - 0.05, z)
          delar.push(g)
        }
        rest -= L
        lada((ax + bx) / 2, (ya + yb) / 2 + hojd / 2, (az + bz) / 2, L / 2, hojd / 2 + 0.2 + Math.abs(yb - ya) / 2, 0.08, Math.atan2(-(bz - az), bx - ax), 0.2)
      }
    }
  }
  for (const l of ruta.racke) racke(punkter(l), 1.15, false)
  const torr = (x: number, z: number) => vattenniva(karta, x, z) === null
  // Spelområdets kant: räcke i staden, viltstängsel på landet
  const grannar: [number, number, number, number, number, number, 'x' | 'z', number, number][] = [
    [0, 1, VAST, NORR, 1, 0, 'z', NORR, 1], [0, -1, VAST, SODER, 1, 0, 'z', SODER, -1], [-1, 0, VAST, NORR, 0, 1, 'x', VAST, 1], [1, 0, OST, NORR, 0, 1, 'x', OST, -1],
  ]
  const sidor = ruta.kor ? grannar.filter(([a, b]) => karta.finns.get(`${ruta.i + a}_${ruta.j + b}`) !== true) : []
  const L = karta.index.sida
  const stangsel = new Byggare()
  for (const [, , ax, az, dx, dz] of sidor) {
    for (let s = 0; s < L; s += 4) {
      const a = { x: ax + dx * s, z: az + dz * s }
      const b = { x: a.x + dx * 4, z: a.z + dz * 4 }
      if (!torr(a.x, a.z) || !torr(b.x, b.z)) continue
      if (stad) racke([a, b], 0.75, true)
      else {
        const [ya, yb] = [T.hojd(a.x, a.z), T.hojd(b.x, b.z)]
        stangsel.fyr([[a.x, ya, a.z], [b.x, yb, b.z], [b.x, yb + 2, b.z], [a.x, ya + 2, a.z]], [dz, 0, dx], [[0, 0], [1, 0], [1, 1], [0, 1]])
      }
    }
    // Osynlig vägg ovanför räcket, så att spelområdet alltid tar slut här
    const [mx, mz] = [ax + (dx * L) / 2, az + (dz * L) / 2]
    lada(mx, T.hojd(mx, mz), mz, dx ? L / 2 : 0.2, 90, dz ? L / 2 : 0.2, 0, 0.1)
  }
  if (stangsel.index.length) visa(stangsel.geometri(), delat('stangsel', () => medLampljus(new THREE.MeshStandardMaterial({ map: bild('stangsel'), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8 }))))
  if (delar.length) visa(mergeGeometries(delar), delat('racke', () => new THREE.MeshStandardMaterial({ color: '#8c9294', roughness: 0.45, metalness: 0.75 })), true)
  yield

  // Vägbommar där gatorna lämnar området
  const bommar: THREE.BufferGeometry[] = []
  for (const g of sidor.length ? ruta.gator : []) {
    const p = punkter(g.p)
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]]
      for (const [, , , , , , axel, sida, inatt] of sidor) {
          if (a[axel] - sida === 0 || (a[axel] - sida) * (b[axel] - sida) >= 0) continue
          const t = (sida - a[axel]) / (b[axel] - a[axel])
          const x = a.x + (b.x - a.x) * t
          const z = a.z + (b.z - a.z) * t
          if (x < VAST - 0.1 || x > OST + 0.1 || z < NORR - 0.1 || z > SODER + 0.1) continue
          const inat = inatt * 0.5
          const bredd = g.b + 1.5
          const bom = new THREE.BoxGeometry(axel === 'x' ? 0.12 : bredd, 0.34, axel === 'x' ? bredd : 0.12)
          bom.translate(x + (axel === 'x' ? inat : 0), T.hojd(x, z) + 1.0, z + (axel === 'z' ? inat : 0))
          const upos = bom.getAttribute('position')
          const uv = bom.getAttribute('uv')
          for (let j = 0; j < upos.count; j++) uv.setXY(j, (axel === 'x' ? upos.getZ(j) : upos.getX(j)) + upos.getY(j), 0)
          bommar.push(bom)
        }
    }
  }
  if (bommar.length) visa(mergeGeometries(bommar), delat('bommar', bommaterial), true)

  varld.propagateModifiedBodyPositionsToColliders()
  return {
    grupp,
    kropp: fast,
    handtag,
    lampor: lyktor.platser,
    uppdatera(dt, kamera) {
      fors?.uppdatera(dt, kamera)
      landmarken.uppdatera(dt)
      trad(kamera)
      skog(kamera)
      rekvisita.uppdatera(kamera)
    },
    slapp() {
      rekvisita.slapp()
      taNer(grupp.userData.latta ?? [])
    },
  }
}

function bommaterial() {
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
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 })
}

/** Håller världen runt bilen byggd: rutor läses in och byggs framför den och släpps bakom den. */
/** Gör materialen i en ny ruta klara i bakgrunden innan de visas */
export type Kompilera = (g: THREE.Object3D) => Promise<unknown>

/** Alla texturer som ett material använder */
const texturerI = (m: THREE.Material) => Object.values(m).filter((v): v is THREE.Texture => v instanceof THREE.Texture && !!v.image && !(v as THREE.CubeTexture).isRenderTargetTexture)

export function byggVarld(karta: Karta, fjarr: Fjarran, R: Rapier, varld: RAPIER.World, renderare: THREE.WebGLRenderer, miljo: Miljo): Varld {
  const grupp = new THREE.Group()
  const underlag = new Map<number, Underlag>()
  const T = new Terrang(karta.index)
  T.grovt(fjarr)
  const fjarran = byggFjarran(karta, fjarr)
  grupp.add(fjarran.grupp, finaBilar)
  setTimeout(byggFina, 600, miljo.mobil)
  forbered(renderare, miljo.mobil)
  const lampkarta = new Lampkarta(renderare, miljo.mobil)
  const [LADDA, SLAPP] = miljo.mobil ? [330, 520] : [560, 800]
  const byggda = new Map<string, Byggd>()
  const pagar = new Map<string, Promise<void>>()
  const inlasta: { nyckel: string; ruta: Ruta }[] = []
  let nu: { nyckel: string; bygge: Bygge<Byggd>; ruta: Ruta } | null = null
  /** Färdigbyggd ruta som visas lite i taget, så att grafikkortet hinner med */
  let visas: { nyckel: string; ruta: Ruta; b: Byggd; kvar: THREE.Object3D[]; prov: THREE.Object3D[]; bilder: THREE.Texture[]; redo: boolean; ute: number; klart(): void } | null = null
  let snabbt = false
  let kompilera: Kompilera | null = null
  const uppladdat = new WeakSet<THREE.Texture>()
  let nyaLampor = true
  const fokus = new THREE.Vector3(Infinity, 0, 0)

  const till = (nyckel: string) => {
    const [i, j] = nyckel.split('_').map(Number)
    return karta.till(i, j, fokus.x, fokus.z)
  }
  const bestall = (i: number, j: number) => {
    const nyckel = `${i}_${j}`
    if (byggda.has(nyckel) || pagar.has(nyckel) || nu?.nyckel === nyckel || visas?.nyckel === nyckel) return
    pagar.set(nyckel, laddaRuta(i, j, karta.finns.get(nyckel)!).then((ruta) => void inlasta.push({ nyckel, ruta }), (fel) => {
      console.warn(fel)
      pagar.delete(nyckel)
    }))
  }
  const onskade = (radie: number) =>
    karta.index.rutor.map(([i, j]) => ({ i, j, d: karta.till(i, j, fokus.x, fokus.z) })).filter((r) => r.d < radie).sort((a, b) => a.d - b.d)

  /** Tar nästa byggsteg. Ger falskt när det inte finns något att göra. */
  const steg = () => {
    if (visas) {
      const v = visas
      if (!v.redo) {
        const o = snabbt || !kompilera ? undefined : v.prov.pop()
        if (o) {
          // Ett material per bild, och grafikkortet arbetar vidare i bakgrunden
          v.ute++
          const klar = () => void v.ute--
          kompilera!(o).then(klar, klar)
          return false
        }
        if (v.ute > 0 && !snabbt) return false
        v.klart()
      }
      if (!snabbt && v.bilder.length) {
        renderare.initTexture(v.bilder.pop()!)
        return false
      }
      for (const o of v.kvar.splice(0, snabbt ? Infinity : 7)) {
        v.b.grupp.add(o)
        o.updateMatrixWorld(true)
      }
      if (v.kvar.length) return false
      byggda.set(v.nyckel, v.b)
      pagar.delete(v.nyckel)
      fjarran.ruta(v.ruta.i, v.ruta.j, true)
      nyaLampor ||= v.b.lampor.length > 0
      visas = null
      return true
    }
    if (!nu) {
      if (!inlasta.length) return false
      inlasta.sort((a, b) => till(a.nyckel) - till(b.nyckel))
      const { nyckel, ruta } = inlasta.shift()!
      if (till(nyckel) > SLAPP) {
        pagar.delete(nyckel)
        return true
      }
      T.lagg(ruta)
      karta.lagg(ruta)
      nu = { nyckel, ruta, bygge: byggRuta(ruta, karta, T, R, varld, underlag, miljo) }
    }
    const { value, done } = nu.bygge.next()
    if (done) {
      const b = value as Byggd
      const bilder = new Set<THREE.Texture>()
      // Ett föremål av varje sort räcker för att göra materialens program klara
      const prov = new Map<string, THREE.Object3D>()
      b.grupp.traverse((o) => {
        if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) {
          prov.set(`${m.uuid}|${o instanceof THREE.InstancedMesh}|${o.receiveShadow}`, o)
          for (const t of texturerI(m)) if (!uppladdat.has(t)) bilder.add(t)
        }
      })
      for (const t of bilder) uppladdat.add(t)
      const v = { nyckel: nu.nyckel, ruta: nu.ruta, b, kvar: [] as THREE.Object3D[], prov: [...prov.values()], bilder: [...bilder], redo: false, ute: 0, klart() {} }
      // Inget i en ruta flyttar sig, så matriserna räknas bara en gång
      b.grupp.updateMatrixWorld(true)
      b.grupp.updateMatrixWorld = () => {}
      v.klart = () => {
        if (v.redo) return
        v.kvar = [...b.grupp.children]
        b.grupp.clear()
        grupp.add(b.grupp)
        v.redo = true
      }
      visas = v
      nu = null
    }
    return true
  }
  const slapp = () => {
    for (const [nyckel, b] of byggda) {
      if (till(nyckel) < SLAPP) continue
      const [i, j] = nyckel.split('_').map(Number)
      fjarran.ruta(i, j, false)
      b.slapp()
      slang(b.grupp)
      varld.removeRigidBody(b.kropp)
      for (const h of b.handtag) underlag.delete(h)
      byggda.delete(nyckel)
      karta.slapp(nyckel)
      nyaLampor ||= b.lampor.length > 0
      return
    }
  }
  const syn = new THREE.Box3()
  const lampor = () => [...byggda.values()].flatMap((b) => b.lampor)
  let vanta = 0

  return {
    grupp,
    underlag,
    terrang: T,
    klar: (x, z) => {
      const n = karta.nyckel(x, z)
      return byggda.has(n) || !karta.finns.has(n)
    },
    antal: () => ({ byggda: byggda.size, ko: pagar.size }),
    async gorKlart(x, z, framsteg) {
      fokus.set(x, 0, z)
      const nara = onskade(miljo.mobil ? 200 : 330)
      for (const r of nara) bestall(r.i, r.j)
      let t = performance.now()
      snabbt = true
      while (nara.some((r) => !byggda.has(`${r.i}_${r.j}`))) {
        if (!steg()) await new Promise((r) => setTimeout(r, 15))
        if (performance.now() - t > 60) {
          await framsteg(nara.filter((r) => byggda.has(`${r.i}_${r.j}`)).length / nara.length)
          // En ruta som inte gick att hämta beställs igen
          for (const r of nara) bestall(r.i, r.j)
          t = performance.now()
        }
      }
      snabbt = false
      lampkarta.uppdatera(x, z, T, lampor, true)
      nyaLampor = false
    },
    get kompilera() {
      return kompilera
    },
    set kompilera(k) {
      kompilera = k
    },
    uppdatera(dt, kamera, bil, synfalt) {
      const vagor = delat('vagor', tex.vagor)
      vagor.offset.x = (vagor.offset.x + dt * 0.035) % 1
      vagor.offset.y = (vagor.offset.y + dt * 0.06) % 1
      lampmarkniva.value = T.hojd(kamera.x, kamera.z)
      for (const [nyckel, b] of byggda) {
        const [i, j] = nyckel.split('_').map(Number)
        const [vast, norr, ost, soder] = karta.lage(i, j)
        syn.min.set(vast - 20, -120, norr - 20)
        syn.max.set(ost + 20, 260, soder + 20)
        // Rutor bakom kameran hoppas över helt, om de inte är så nära att de kan kasta skugga in i bilden
        b.grupp.visible = !synfalt || karta.till(i, j, kamera.x, kamera.z) < 70 || synfalt.intersectsBox(syn)
        if (b.grupp.visible) b.uppdatera(dt, kamera)
      }
      uppdateraFina(kamera)
      fokus.copy(bil)
      if ((vanta -= dt) <= 0) {
        vanta = 0.3
        for (const r of onskade(LADDA)) if (pagar.size < 3) bestall(r.i, r.j)
        slapp()
      }
      // Några millisekunder per bild räcker, utom när marken framför bilen saknas
      const fram = nu && till(nu.nyckel) < 60 ? 14 : 4
      const t = performance.now()
      while (steg() && performance.now() - t < fram);
      lampkarta.uppdatera(bil.x, bil.z, T, lampor, nyaLampor)
      nyaLampor = false
    },
    ljussatt(l) {
      vata.value = lampvata.value = l.vata
      fonster.value = l.fonster
      lampstyrka.value = l.lampor
      miljo.natt.value = l.lampor > 0 ? 1 : 0
      lampljus.styrka.value = l.lampor
      gloder.color.set(l.lampor > 0 ? '#ffd9a0' : '#8c8c88').multiplyScalar(l.lampor > 0 ? 5 : 1)
      fjarran.ljussatt(l.lampor)
    },
  }
}

export type Visa = (g: THREE.BufferGeometry, m: THREE.Material, kasta?: boolean, ta?: boolean) => THREE.Mesh
export type Lada = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, vinkel: number, friktion?: number) => void

function fasadval(h: Hus): { sort: tex.Fasadsort; farg: string; butik: boolean } {
  const s = h.s
  switch (h.t) {
    case 'villa':
      return s < 0.7 ? { sort: 'panel', farg: valj(TRA, s, 1), butik: false } : { sort: 'puts', farg: valj(PUTS, s, 1), butik: false }
    case 'lada':
      return { sort: 'slat', farg: s < 0.75 ? '#8c2f22' : '#b9b3a4', butik: false }
    case 'verk':
      return { sort: 'plat', farg: valj(['#8fb0b4', '#b5aa98', '#7f98a0', '#a39a8c', '#c9cbc6'], s, 1), butik: false }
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
      // Centrum är mest byggt mellan 1930 och 1970: rött, brunt och gult tegel och slät ljus puts
      return s < 0.52 ? { sort: 'tegel', farg: valj(CENTRUMTEGEL, s, 1), butik: (s * 71) % 1 < 0.6 } : { sort: 'puts', farg: valj(PUTS, s, 1), butik: (s * 71) % 1 < 0.6 }
    default:
      return s < 0.34 ? { sort: 'tegel', farg: valj(TEGEL, s, 1), butik: false } : { sort: 'puts', farg: valj(PUTS, s, 1), butik: false }
  }
}

/** Flyttar in en ring lika långt från alla kanter. Ger null om formen är för trång. */
function krymp(p: Punkt[], d: number): Punkt[] | null {
  const ren = p.filter((q, i) => Math.hypot(q.x - p[(i + 1) % p.length].x, q.z - p[(i + 1) % p.length].z) > 0.4)
  if (ren.length !== p.length || p.length > 40) return null
  const ut = p.map((q, i) => {
    const a = p[(i + p.length - 1) % p.length]
    const b = p[(i + 1) % p.length]
    const [l1, l2] = [Math.hypot(q.x - a.x, q.z - a.z), Math.hypot(b.x - q.x, b.z - q.z)]
    const n1 = [(q.z - a.z) / l1, -(q.x - a.x) / l1]
    const n2 = [(b.z - q.z) / l2, -(b.x - q.x) / l2]
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1]
    if (k < 0.35) return null
    return { x: q.x + ((n1[0] + n2[0]) / k) * d, z: q.z + ((n1[1] + n2[1]) / k) * d }
  })
  if (ut.some((q) => !q)) return null
  const u = ut as Punkt[]
  // Alla kanter måste behålla sin riktning, annars har formen vikt sig
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length
    if ((p[j].x - p[i].x) * (u[j].x - u[i].x) + (p[j].z - p[i].z) * (u[j].z - u[i].z) <= 0.2) return null
  }
  return u
}

const PLATTAK = ['#a14d32', '#a8553a', '#3c3f46', '#96472f', '#ad5b3d', '#4d7a6c', '#9c4a30', '#a2502f']

function byggMansard(hamta: (sort: string, x: number, z: number) => Byggare, ytter: Punkt[], inre: Punkt[], h0: number, s: number, farg: THREE.Color, mx: number, mz: number, takfarg = valj(PLATTAK, s, 7)) {
  const H = 2.9
  const tf = new THREE.Color(takfarg)
  const sida = hamta(tf.r > tf.b * 2 ? 'pannor' : 'plattak', mx, mz)
  const vit = new THREE.Color('#f0eadc').lerp(farg, 0.3)
  const q = [[0, 0], [0.05, 0], [0.05, 0.03], [0, 0.03]]
  for (let i = 0; i < ytter.length; i++) {
    const j = (i + 1) % ytter.length
    const [a, b, c, d] = [ytter[i], ytter[j], inre[j], inre[i]]
    const L = Math.hypot(b.x - a.x, b.z - a.z)
    const n = [-(b.z - a.z) / L, 0, (b.x - a.x) / L]
    const lut = Math.hypot(H, 1.7)
    sida.fyr([[a.x, h0, a.z], [b.x, h0, b.z], [c.x, h0 + H, c.z], [d.x, h0 + H, d.z]], [(n[0] * H) / lut, 1.7 / lut, (n[2] * H) / lut], [[0, 0], [L / 2.4, 0], [L / 2.4 - 0.7, 1.4], [0.7, 1.4]], tf)
    // Takkupor med fönster
    const u = [(b.x - a.x) / L, (b.z - a.z) / L]
    const antal = Math.floor((L - 3) / 4.3)
    for (let k = 0; k < antal; k++) {
      const t = (L - (antal - 1) * 4.3) / 2 + k * 4.3
      const P = (du: number, ut: number, y: number) => [a.x + u[0] * (t + du) - n[0] * ut, h0 + y, a.z + u[1] * (t + du) - n[2] * ut]
      const [w, y0, y1, f] = [0.72, 0.5, 2.15, 0.22]
      const ram = hamta('slat', mx, mz)
      hamta('kupa', mx, mz).fyr([P(-w, f, y0), P(w, f, y0), P(w, f, y1), P(-w, f, y1)], n, [[k + i * 7, 0], [k + i * 7 + 1, 0], [k + i * 7 + 1, 1], [k + i * 7, 1]], vit)
      ram.fyr([P(w, f, y0), P(w, 1.4, y0), P(w, 1.4, y1), P(w, f, y1)], [u[0], 0, u[1]], q, tf)
      ram.fyr([P(-w, 1.4, y0), P(-w, f, y0), P(-w, f, y1), P(-w, 1.4, y1)], [-u[0], 0, -u[1]], q, tf)
      ram.fyr([P(-w - 0.12, f - 0.14, y1), P(w + 0.12, f - 0.14, y1), P(w + 0.12, 1.6, y1 + 0.2), P(-w - 0.12, 1.6, y1 + 0.2)], [0, 1, 0], q, tf)
      ram.fyr([P(-w - 0.12, f - 0.14, y1 - 0.14), P(w + 0.12, f - 0.14, y1 - 0.14), P(w + 0.12, f - 0.14, y1), P(-w - 0.12, f - 0.14, y1)], n, q, vit)
    }
  }
  const { pos, index } = triangulera([[inre.flatMap((p) => [p.x * 100, -p.z * 100])]], 0)
  const b = hamta('platt', mx, mz)
  const bas = b.pos.length / 3
  for (let i = 0; i < pos.length; i += 3) {
    b.pos.push(pos[i], h0 + H + b.bas, pos[i + 2])
    b.nor.push(0, 1, 0)
    b.uv.push(pos[i] / 5, pos[i + 2] / 5)
    b.farg.push(tf.r * 1.6, tf.g * 1.6, tf.b * 1.6)
  }
  b.index.push(...index.map((i) => i + bas))
  // Skorstenar längs takets mitt
  const rekt = minstaRektangel(inre)
  const [c, si] = [Math.cos(rekt.v), Math.sin(rekt.v)]
  const mur = hamta('tegel', mx, mz)
  const mf = new THREE.Color('#a86a52')
  for (let k = 0; k < Math.min(5, Math.floor(rekt.l / 9)); k++) {
    const uu = -rekt.l / 2 + 4 + k * 9
    const ww = ((k % 2) - 0.5) * rekt.b * 0.3
    if (!iRing(inre, rekt.cx + uu * c - ww * si, rekt.cz + uu * si + ww * c)) continue
    const P = (du: number, dw: number, y: number) => [rekt.cx + (uu + du) * c - (ww + dw) * si, h0 + H + y, rekt.cz + (uu + du) * si + (ww + dw) * c]
    const [w, e, y] = [0.65, 0.4, 1.5]
    const hn = [[-w, -e], [w, -e], [w, e], [-w, e]]
    for (let m = 0; m < 4; m++) {
      const [p0, p1] = [hn[m], hn[(m + 1) % 4]]
      const nl = [[0, -1], [1, 0], [0, 1], [-1, 0]][m]
      mur.fyr([P(p1[0], p1[1], 0), P(p0[0], p0[1], 0), P(p0[0], p0[1], y), P(p1[0], p1[1], y)], [nl[0] * c - nl[1] * si, 0, nl[0] * si + nl[1] * c], [[0, 0.02], [0.04, 0.02], [0.04, 0.1], [0, 0.1]], mf)
    }
    hamta('slat', mx, mz).fyr(hn.map(([p, r]) => P(p * 1.12, r * 1.15, y)).reverse(), [0, 1, 0], q, new THREE.Color('#2e2c2b'))
  }
}

function iRing(p: Punkt[], x: number, z: number) {
  let inne = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i].z > z !== p[j].z > z && x < ((p[j].x - p[i].x) * (z - p[i].z)) / (p[j].z - p[i].z) + p[i].x) inne = !inne
  return inne
}

function* byggHus(ruta: Ruta, T: Terrang, visa: Visa, lada: Lada, miljo: { mobil: boolean }): Bygge {
  let markniva = 0
  const BIT = 300
  const vaggar = new Map<string, Byggare>()
  const hamta = (sort: string, x: number, z: number) => {
    const nyckel = `${sort}|${Math.floor(x / BIT)}|${Math.floor(z / BIT)}`
    let b = vaggar.get(nyckel)
    if (!b) vaggar.set(nyckel, (b = new Byggare()))
    b.bas = markniva
    return b
  }

  let nr = 0
  for (const hus of ruta.hus) {
    if (nr++ % 12 === 0) yield
    if (ersattsAvLokes(hus.p[0])) continue
    const egen = egenFasad(hus)
    const h = egen ? { ...hus, ...egen } : { ...hus }
    // Större villor i Vargön är enplanshus från sjuttiotalet, de små är äldre och högre
    const lagt = !egen && h.t === 'villa' && iVargon(h.p[0][0] / 100) && ringArea(punkter(h.p[0])) > 105 && h.v > 1
    if (lagt) [h.v, h.h] = [1, 3.3]
    const ringar = h.p.map(punkter)
    // I en slänt räknas höjden från den övre sidan, och en hög grund når ned till den nedre
    const nivaer = ringar[0].map((p) => T.hojd(p.x, p.z))
    const lagst = Math.min(...nivaer) - 0.1
    markniva = Math.max(lagst, Math.max(...nivaer) - 1.6)
    const grund = markniva - lagst
    const ytter = ringar[0]
    const { x: mx, z: mz } = ytter[0]
    const ljus = 0.9 + ((h.s * 31) % 1) * 0.16

    if (h.t === 'tak') {
      // Skärmtak: skiva på stolpar
      const { pos, index } = triangulera([h.p], h.h + markniva)
      const b = hamta('platt', mx, mz)
      const f = new THREE.Color('#a9aba6')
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
      // Stolpar en bit in från hörnen
      const [cx, cz] = [ytter.reduce((s, p) => s + p.x, 0) / ytter.length, ytter.reduce((s, p) => s + p.z, 0) / ytter.length]
      const satta: number[][] = []
      const fs = new THREE.Color('#6f7476')
      for (const p of ytter) {
        const L = Math.hypot(cx - p.x, cz - p.z) || 1
        const [x, z] = [p.x + ((cx - p.x) / L) * 0.4, p.z + ((cz - p.z) / L) * 0.4]
        if (satta.some(([a, c]) => Math.hypot(a - x, c - z) < 2)) continue
        satta.push([x, z])
        const r = 0.07
        for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [ax, az, bx, bz] = [x + nx * r + nz * r, z + nz * r - nx * r, x + nx * r - nz * r, z + nz * r + nx * r]
          under.fyr([[bx, -0.3 - grund, bz], [ax, -0.3 - grund, az], [ax, h.h - 0.2, az], [bx, h.h - 0.2, bz]], [nx, 0, nz], [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]], fs)
        }
        lada(x, h.h / 2 + markniva, z, 0.08, h.h / 2, 0.08, 0)
      }
      continue
    }

    const val = egen?.val ?? fasadval(h)
    if (!egen && h.t === 'villa') val.farg = valj(lagt ? VARGON_TRA : VILLA_LJUS, h.s, 1)
    const farg = new THREE.Color(val.farg).multiplyScalar(ljus)
    const vaning = h.h / h.v
    const butik = val.butik && h.v > 1
    // Bottenvåningen är butiker eller huggen sten med valv
    const botten = butik ? ('butik') : ''
    const rekt = minstaRektangel(ytter)
    const fyllnad = ringArea(ytter) / rekt.area
    const sadel = !egen?.brutet && ringar.length === 1 && fyllnad > 0.8 && rekt.b < 17 && rekt.b > 2 && !['kontor', 'hall', 'verk'].includes(h.t)
    const vagghojd = sadel && h.t === 'villa' ? h.h - 0.6 : h.h

    const lister: [Punkt, Punkt, number[], number][] = []
    for (const r of ringar) {
      for (let i = 0; i < r.length; i++) {
        const [a, b] = [r[i], r[(i + 1) % r.length]]
        const L = Math.hypot(b.x - a.x, b.z - a.z)
        if (L < 0.03) continue
        // I kartans koordinater går ytterringen moturs, så utsidan ligger till höger
        const n = [-(b.z - a.z) / L, 0, (b.x - a.x) / L]
        const fack = L < 2 ? 0 : Math.max(1, Math.round(L / (tex.EGNA_FACK[val.sort] ?? tex.FACK)))
        const u0 = fack ? Math.floor(h.s * 400) + i * 3 + (Math.floor(h.s * 13 + i) % 4) / 4 : -L / 2 / 14
        const u1 = fack ? u0 + fack / 4 : L / 2 / 14
        const vagg = (sort: string, y0: number, y1: number, v0: number, v1: number, f: THREE.Color) =>
          hamta(sort, mx, mz).fyr([[a.x, y0, a.z], [b.x, y0, b.z], [b.x, y1, b.z], [a.x, y1, a.z]], n, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], f)
        if (grund > 0.05) vagg('slat', -grund, 0, 0, grund / 6, new THREE.Color('#8f8a82'))
        if (butik) {
          vagg(botten, 0, vaning, i % 2 && botten === 'butik' ? 0.5 : 0, i % 2 && botten === 'butik' ? 1 : 0.5, farg.clone().lerp(new THREE.Color('#fff6e6'), 0.45))
          if (L > 1) lister.push([a, b, n, vaning])
          vagg(val.sort, vaning, vagghojd, 0, (vagghojd - vaning) / vaning / 2, farg)
        } else vagg(val.sort, 0, vagghojd, 0, vagghojd / vaning / 2, farg)

        if (L > 0.25) {
          const cx = (a.x + b.x) / 2 - n[0] * 0.3
          const cz = (a.z + b.z) / 2 - n[2] * 0.3
          lada(cx, markniva + (h.h - grund) / 2, cz, L / 2, (h.h + grund) / 2 + 0.5, 0.3, Math.atan2(-(b.z - a.z), b.x - a.x))
        }
      }
    }

    if (['kontor', 'hall', 'garage', 'verk', 'lada'].indexOf(h.t) < 0 && h.v > 1) for (let i = 0; i < ytter.length; i++) {
      const [a, b] = [ytter[i], ytter[(i + 1) % ytter.length]]
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      if (L > 1) lister.push([a, b, [-(b.z - a.z) / L, 0, (b.x - a.x) / L], vagghojd - 0.12])
    }
    // Utskjutande lister mellan våningarna och under taket
    for (const [a, b, n, y] of lister) {
      const topp = y > vagghojd - 0.3
      const [d, t] = topp ? [0.26, 0.24] : [0.08, 0.16]
      const f = farg.clone().lerp(new THREE.Color('#fff8ec'), 0.55)
      const list = hamta('slat', mx, mz)
      const A = [a.x + n[0] * d, a.z + n[2] * d]
      const B = [b.x + n[0] * d, b.z + n[2] * d]
      const q = [[0, 0], [0.05, 0], [0.05, 0.03], [0, 0.03]]
      list.fyr([[A[0], y - t / 2, A[1]], [B[0], y - t / 2, B[1]], [B[0], y + t / 2, B[1]], [A[0], y + t / 2, A[1]]], n, q, f)
      list.fyr([[A[0], y + t / 2, A[1]], [B[0], y + t / 2, B[1]], [b.x, y + t / 2, b.z], [a.x, y + t / 2, a.z]], [0, 1, 0], q, f)
      list.fyr([[a.x, y - t / 2, a.z], [b.x, y - t / 2, b.z], [B[0], y - t / 2, B[1]], [A[0], y - t / 2, A[1]]], [0, -1, 0], q, f.clone().multiplyScalar(0.6))
    }

    // Stenhus får brutet tak med takkupor, om formen tillåter det
    const mansard = egen?.brutet ? krymp(ytter, 1.7) : !sadel && !egen && h.v >= 3 && ['stenhus', 'offentlig', 'hus', 'flerbostad'].includes(h.t) && h.s < 0.82 ? krymp(ytter, 1.7) : null
    if (mansard && ringar.length === 1) {
      byggMansard(hamta, ytter, mansard, vagghojd, h.s, farg, mx, mz, egen?.brutet)
      continue
    }

    if (sadel) {
      // Sadeltak på den minsta omslutande rektangeln
      const lut = h.t === 'kyrka' ? 1.1 : h.t === 'garage' ? 0.35 : lagt ? 0.4 : h.t === 'villa' ? 0.78 : 0.55
      const ut = 0.35
      const hl = rekt.l / 2 + ut
      const hb = rekt.b / 2 + ut
      const y0 = vagghojd - ut * lut
      const y1 = vagghojd + (rekt.b / 2) * lut
      const c = Math.cos(rekt.v)
      const s = Math.sin(rekt.v)
      const P = (u: number, w: number, y: number) => [rekt.cx + u * c - w * s, y, rekt.cz + u * s + w * c]
      const tf = new THREE.Color(valj(lagt ? VARGON_TAK : TAKFARG, h.s, 3)).multiplyScalar(1.35)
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
      if (h.t === 'villa') {
        // Skorsten strax bredvid nocken
        const mur = hamta('slat', mx, mz)
        const uu = (((h.s * 53) % 1) - 0.5) * rekt.l * 0.5
        const mf = new THREE.Color(h.s < 0.5 ? '#8a5a48' : '#4a4a4c')
        const hn = [[-0.4, -0.3], [0.4, -0.3], [0.4, 0.3], [-0.4, 0.3]]
        const q = [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]]
        for (let k = 0; k < 4; k++) {
          const [p0, p1] = [hn[k], hn[(k + 1) % 4]]
          const nl = [[0, -1], [1, 0], [0, 1], [-1, 0]][k]
          mur.fyr([P(uu + p1[0], p1[1], y1 - 0.5), P(uu + p0[0], p0[1], y1 - 0.5), P(uu + p0[0], p0[1], y1 + 0.75), P(uu + p1[0], p1[1], y1 + 0.75)], [nl[0] * c - nl[1] * s, 0, nl[0] * s + nl[1] * c], q, mf)
        }
        mur.fyr(hn.map(([a, b]) => P(uu + a * 1.15, b * 1.15, y1 + 0.75)).reverse(), [0, 1, 0], q, new THREE.Color('#222224'))
      }
    } else {
      const { pos, index } = triangulera([h.p], h.h + markniva)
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

  const material = delat('fasader', () => fasadmaterial(miljo.mobil))
  for (const [nyckel, b] of vaggar) {
    visa(b.geometri(), material[nyckel.split('|')[0]], true)
    yield
  }
}

function fasadmaterial(mobil: boolean) {
  const material: Record<string, THREE.Material> = {
    platt: new THREE.MeshStandardMaterial({ map: tex.takpapp(), vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
    plattak: new THREE.MeshStandardMaterial({ map: tex.falsatPlat(), vertexColors: true, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }),
    pannor: new THREE.MeshStandardMaterial({ map: tex.takpannor(), vertexColors: true, roughness: 0.8 }),
  }
  for (const sort of [...tex.FASADER, 'kupa'] as const) {
    const { karta: map, grovhet, relief: normalMap } = sort === 'kupa' ? { ...tex.takkupa(), relief: null } : tex.fasad(sort, !mobil)
    const m = new THREE.MeshStandardMaterial({ map, roughnessMap: grovhet, normalMap, vertexColors: true, roughness: 0.92 })
    const andel = { butik: 0.88, valv: 0.5, kontor: 0.42, glasvagg: 0.55, kraftverk: 0.75, gotik: 0.9, plat: 0.2, kupa: 0.4 }[sort as string] ?? 0.45
    const val: Record<string, string> = {
      RUTNAT: sort === 'kupa' ? '1.0, 1.0' : '4.0, 2.0',
      ANDEL: andel.toFixed(2),
      MORKER: sort === 'butik' ? '0.06' : '0.012',
      DJUPET: sort === 'butik' ? '4.5' : '3.4',
      HYLLOR: sort === 'butik' ? HYLLOR : MOBLER,
      FRAMFOR: sort === 'butik' ? VAROR : GARDIN,
    }
    m.onBeforeCompile = (s) => {
      s.uniforms.fonster = fonster
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float fonster;')
        // Väder och smuts: fläckar, rinningar och en mörkare fot mot trottoaren
        .replace('#include <color_fragment>', `#include <color_fragment>
         {
           vec2 vp = vec2(vLampP.x + vLampP.z, vLampP.y);
           float fl = 0.5 + 0.25 * sin(vp.x * 0.71 + 2.3 * sin(vp.y * 0.43)) + 0.25 * sin(vp.y * 0.97 + 1.9 * sin(vp.x * 0.37));
           float rinn = 0.5 + 0.5 * sin(vp.x * 5.3 + 3.0 * sin(vp.x * 1.7) + 0.6 * sin(vp.y * 0.8));
           float fot = vLampP.y - texture2D(lampmark, (vLampP.xz - lampram.xy) / lampram.zw).r;
           diffuseColor.rgb *= 0.8 + 0.2 * fl - 0.07 * rinn * rinn;
           diffuseColor.rgb *= mix(vec3(0.58, 0.55, 0.52), vec3(1.0), smoothstep(-0.1, 1.3, fot + 0.35 * fl));
         }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${RUM.replace(/RUTNAT|ANDEL|MORKER|DJUPET|HYLLOR|FRAMFOR/g, (k) => val[k])}`)
    }
    material[sort] = m
  }
  for (const m of Object.values(material)) medLampljus(m).userData.delad = true
  return material
}

// Butikens väggar är hyllor med varor, lägenhetens har tavlor och möbler
const HYLLOR = `vec2 h = v * vec2(15.0, 6.0); vec2 hc = floor(h); vec2 hf = fract(h);
             float a = fract(sin(dot(hc + cell * 7.0, vec2(41.3, 289.1))) * 43758.5453);
             vec3 vara = vec3(0.4, 0.34, 0.27) + 0.17 * cos(6.2831 * (a * 3.0 + vec3(0.0, 0.25, 0.42)));
             rum = hf.y < 0.1 ? vec3(0.5, 0.36, 0.22) : mix(vagg * 0.3, vara, step(hf.y, 0.45 + a * 0.45) * step(0.08, hf.x) * step(hf.x, 0.92));`
const MOBLER = `float a = fract(t1 * 311.0 + (t == tt.z ? 0.0 : 0.37));
             float ramx = abs(v.x - 0.3 - a * 0.4), ramy = abs(v.y - 0.62);
             if (ramx < 0.13 && ramy < 0.12) rum = ramx > 0.115 || ramy > 0.1 ? vec3(0.16, 0.1, 0.06) : mix(vec3(0.3, 0.42, 0.5), vec3(0.75, 0.55, 0.35), fract(a * 7.0));
             else if (v.y < 0.22 + 0.16 * step(0.5, fract(a * 5.0 + floor(v.x * 3.0) * 0.41))) rum = mix(vec3(0.3, 0.18, 0.1), vec3(0.42, 0.44, 0.48), fract(a * 3.0));`
const GARDIN = `float fall = 0.86 + 0.14 * sin(fu.x * 190.0);
           float dra = 0.13 + 0.16 * fract(t1 * 91.0);
           float tyg = max(step(fu.x, 0.31 + dra * 0.45), step(0.69 - dra * 0.45, fu.x)) * step(0.3, t2);
           rum = mix(rum, vec3(0.92, 0.84, 0.72) * fall * 0.95, tyg * 0.8);`
const VAROR = `vec2 sk = vec2(fu.x + d.x * 0.5 / d.z * 0.2, fu.y + d.y * 0.5 / d.z * 0.2);
           float sc = floor(sk.x * 11.0), sa = fract(sin(sc * 17.3 + cell.x * 5.1 + cell.y * 31.0) * 43758.5453);
           float sx = abs(fract(sk.x * 11.0) - 0.5);
           if (sk.y < 0.13 + sa * 0.2 && sx < 0.4) rum = (vec3(0.5, 0.42, 0.34) + 0.24 * cos(6.2831 * (sa * 2.0 + vec3(0.0, 0.2, 0.36)))) * (1.25 - sx);
           if (sk.y < 0.13) rum = vec3(0.55, 0.42, 0.3);`
/** Rummet innanför varje fönster. Väggar, golv, tak och möbler räknas ut ur blickens riktning. */
const RUM = `         // Bakom rutan finns ett rum: följ blicken in till vägg, golv eller tak
         float glasyta = 1.0 - smoothstep(0.3, 0.7, texelRoughness.g);
         if (glasyta > 0.01) {
           vec2 rn = vRoughnessMapUv * vec2(RUTNAT);
           vec2 cell = floor(rn + 0.001);
           vec2 fu = fract(rn);
           float t1 = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
           float t2 = fract(t1 * 57.31), t3 = fract(t1 * 191.7);
           vec3 nw = inverseTransformDirection(normalize(vNormal), viewMatrix);
           vec3 tw = normalize(cross(vec3(0.0, 1.0, 0.0), nw) + vec3(0.00001));
           float langs = dot(vLampP, tw);
           float vand = dFdx(rn.x) * dFdx(langs) + dFdy(rn.x) * dFdy(langs) < 0.0 ? -1.0 : 1.0;
           vec3 blick = normalize(vLampP - cameraPosition);
           vec3 d = vec3(dot(blick, tw) * vand, blick.y, max(-dot(blick, nw), 0.03)) / vec3(3.1, 3.1, DJUPET);
           vec3 tt = vec3((d.x > 0.0 ? 1.0 - fu.x : fu.x) / max(abs(d.x), 0.0001), (d.y > 0.0 ? 1.0 - fu.y : fu.y) / max(abs(d.y), 0.0001), 1.0 / d.z);
           float t = min(tt.x, min(tt.y, tt.z));
           vec3 traff = vec3(fu, 0.0) + d * t;
           vec3 vagg = t2 < 0.4 ? vec3(0.78, 0.68, 0.52) : t2 < 0.7 ? vec3(0.72, 0.74, 0.68) : vec3(0.82, 0.78, 0.74);
           vec3 rum = vagg;
           if (t == tt.y) rum = d.y > 0.0 ? vec3(0.95, 0.92, 0.86) : vec3(0.36, 0.23, 0.13);
           else {
             vec2 v = t == tt.z ? traff.xy : traff.zy;
             HYLLOR
           }
           vec3 lampa = (traff - vec3(0.5, 0.96, 0.5)) * vec3(3.1, 3.1, DJUPET);
           float sprid = 0.35 + 1.7 / (1.0 + dot(lampa, lampa) * 1.1);
           vec3 ton = t3 < 0.72 ? mix(vec3(1.0, 0.6, 0.27), vec3(1.0, 0.78, 0.5), t3 * 1.3) : vec3(0.88, 0.95, 1.0);
           rum *= sprid;
           FRAMFOR
           float tant = fonster * step(1.0 - ANDEL, t1);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.155, 0.18), glasyta);
           metalnessFactor = mix(metalnessFactor, 0.4, glasyta);
           totalEmissiveRadiance += glasyta * rum * (tant * ton * (0.2 + t3 * 0.26) + MORKER + 0.04 * (1.0 - fonster));
         }
         totalEmissiveRadiance += texelRoughness.r * vec3(1.0, 0.9, 0.72) * 0.9 * fonster;`

const TRADBIT = 130
function tradformer(mobil: boolean) {
  // Kronan består av grenar med löv som pekar utåt. Normalerna följer kronans form, vilket ger mjuk skuggning
  const slump = (i: number, k: number) => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1)
  const utat = new THREE.Vector3(0, 1, 0)
  const byggKrona = (antal: number) => {
    const skivor: THREE.BufferGeometry[] = []
    for (let i = 0; i < antal; i++) {
      const y = 1 - (1.85 * (i + 0.5)) / antal
      const v = i * 2.39996
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const d = new THREE.Vector3(Math.cos(v) * r, y, Math.sin(v) * r)
      const s = (antal < 40 ? 1.12 : 0.78) + slump(i, 1) * 0.3
      const g = new THREE.PlaneGeometry(s, s).translate(0, s * 0.42, 0).rotateY(slump(i, 2) * 6.28)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(utat, d.clone().add(new THREE.Vector3(slump(i, 3) - 0.5, 0.35, slump(i, 4) - 0.5)).normalize()))
      const inat = 0.18 + slump(i, 5) * 0.34
      g.translate(d.x * inat, d.y * inat, d.z * inat)
      const p = g.getAttribute('position')
      const n = g.getAttribute('normal')
      const farg = new Float32Array(p.count * 3)
      const t = new THREE.Vector3()
      for (let j = 0; j < p.count; j++) {
        t.fromBufferAttribute(p, j)
        // Mörkare inne i kronan och på undersidan
        farg.fill(Math.min(1.15, 0.3 + 0.62 * t.length() + 0.22 * t.y), j * 3, j * 3 + 3)
        t.add(new THREE.Vector3(0, 0.3, 0)).normalize()
        n.setXYZ(j, t.x, t.y, t.z)
      }
      g.setAttribute('color', new THREE.BufferAttribute(farg, 3))
      skivor.push(g)
    }
    return mergeGeometries(skivor)
  }
  // Glesare krona på håll, tätare nära kameran
  const gles = byggKrona(24)
  const krona = mobil ? gles : byggKrona(64)
  const delar: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.13, 0.25, 1, 9, 1, true).translate(0, 0.5, 0)]
  if (!mobil)
    for (let i = 0; i < 5; i++) {
      const v = i * 1.31
      delar.push(new THREE.CylinderGeometry(0.03, 0.085, 0.75, 5, 1, true).translate(0, 0.375, 0).rotateZ(-0.75 - (i % 2) * 0.3).scale(1.6, 0.85, 1.6).rotateY(v).translate(0, 0.62 + i * 0.07, 0))
    }
  const stam = mergeGeometries(delar)
  const lovmaterial = new THREE.MeshStandardMaterial({ map: tex.foto('lov.webp'), color: '#a8a896', vertexColors: true, alphaTest: 0.4, alphaToCoverage: !mobil, side: THREE.DoubleSide, roughness: 0.75 })
  // Behåll normalerna utåt även på skivornas baksidor, annars får kronan ljusa kanter
  lovmaterial.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.01); material.specularF90 = 0.1;')
  }
  medLampljus(lovmaterial)
  const bark = tex.foto('bark.jpg')
  bark.repeat.set(1, 2)
  const stammaterial = medLampljus(new THREE.MeshStandardMaterial({ map: bark, color: '#c9bba8', roughness: 1 }))

  for (const o of [gles, krona, stam, lovmaterial, stammaterial]) o.userData.delad = true
  return { gles, krona, stam, lovmaterial, stammaterial }
}

function* byggTrad(ruta: Ruta, T: Terrang, grupp: THREE.Group, lada: Lada, mobil: boolean): Bygge<(k: THREE.Vector3) => void> {
  const { gles, krona, stam, lovmaterial, stammaterial } = delat('trad', () => tradformer(mobil))
  const nivaer: { nara: THREE.Object3D; bort: THREE.Object3D; x: number; z: number }[] = []
  const bitar = new Map<string, [number, number, number][]>()
  ruta.trad.forEach(([cx, cy]) => {
    const i = Math.abs(cx * 7 + cy * 13) % 9973
    if (mobil && i % 3 === 0 && !ruta.kor) return
    const x = cx / 100
    const z = -cy / 100
    const k = `${Math.floor(x / TRADBIT)}|${Math.floor(z / TRADBIT)}`
    if (!bitar.has(k)) bitar.set(k, [])
    bitar.get(k)!.push([x, z, i])
  })
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const f = new THREE.Color()
  const upp = new THREE.Vector3(0, 1, 0)
  for (const lista of bitar.values()) {
    yield
    const kronor = new THREE.InstancedMesh(krona, lovmaterial, lista.length)
    const stammar = new THREE.InstancedMesh(stam, stammaterial, lista.length)
    lista.forEach(([x, z, i], j) => {
      const s = (Math.sin(i * 12.9898) * 43758.5453) % 1
      const a = Math.abs(s)
      const hojd = 6.5 + a * 6
      const bredd = 2.1 + ((a * 7) % 1) * 1.3
      q.setFromAxisAngle(upp, a * 40)
      const y = T.hojd(x, z)
      m.compose(new THREE.Vector3(x, y + hojd * 0.66, z), q, new THREE.Vector3(bredd, hojd * 0.38, bredd))
      kronor.setMatrixAt(j, m)
      f.setHSL(0.13 + ((a * 13) % 1) * 0.08, 0.18, 0.4 + ((a * 5) % 1) * 0.14)
      kronor.setColorAt(j, f)
      m.compose(new THREE.Vector3(x, y - 0.2, z), q, new THREE.Vector3(1 + a * 0.6, hojd * 0.6, 1 + a * 0.6))
      stammar.setMatrixAt(j, m)
      lada(x, y + 2, z, 0.17, 2, 0.17, 0)
    })
    const alla = [kronor, stammar]
    if (!mobil) {
      const enkla = new THREE.InstancedMesh(gles, lovmaterial, lista.length)
      enkla.instanceMatrix = kronor.instanceMatrix
      enkla.instanceColor = kronor.instanceColor
      alla.push(enkla)
      const mitt = lista.reduce((s, p) => [s[0] + p[0] / lista.length, s[1] + p[1] / lista.length], [0, 0])
      nivaer.push({ nara: kronor, bort: enkla, x: mitt[0], z: mitt[1] })
    }
    for (const n of alla) {
      n.castShadow = true
      n.receiveShadow = n === stammar
      n.computeBoundingSphere()
      grupp.add(n)
    }
  }
  return (k: THREE.Vector3) => {
    for (const t of nivaer) {
      t.nara.visible = Math.hypot(t.x - k.x, t.z - k.z) < TRADBIT * 0.7 + 45
      t.bort.visible = !t.nara.visible
    }
  }
}

function lyktformer() {
  const stolpe = new THREE.CylinderGeometry(0.055, 0.1, 7.6, 7, 1, true).translate(0, 3.8, 0)
  const arm = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 6).rotateX(Math.PI / 2 - 0.12).translate(0, 7.55, 0.5)
  const huvud = new THREE.SphereGeometry(0.27, 10, 4, 0, 6.3, 0, 1.6).scale(1, 0.7, 1).translate(0, 7.46, 1.15)
  const former = {
    stolpe: mergeGeometries([stolpe, arm, huvud]),
    glas: new THREE.SphereGeometry(0.22, 10, 4, 0, 6.3, 1.5, 1.65).translate(0, 7.46, 1.15),
    // Två runda lampor på en låg stolpe för torgen
    torg: mergeGeometries([new THREE.CylinderGeometry(0.045, 0.09, 3.9, 8).translate(0, 1.95, 0), new THREE.CylinderGeometry(0.16, 0.2, 0.3, 10).translate(0, 0.15, 0)]),
    klot: new THREE.SphereGeometry(0.2, 14, 10).translate(0, 4.05, 0),
    metall: medLampljus(new THREE.MeshStandardMaterial({ color: '#726c4c', roughness: 0.55, metalness: 0.25 })),
  }
  for (const f of Object.values(former)) f.userData.delad = true
  return former
}

function byggLyktor(ruta: Ruta, T: Terrang, grupp: THREE.Group, lada: Lada) {
  const former = delat('lyktor', lyktformer)
  const plats = torglampor(ruta)
  const platser: [number, number][] = [...ruta.lyktor.map(([x, y, v]): [number, number] => [x / 100 + Math.cos(v) * 1.1, -y / 100 - Math.sin(v) * 1.1]), ...plats]
  if (!platser.length) return { platser }
  const antal = ruta.lyktor.length
  const n = new THREE.InstancedMesh(former.stolpe, former.metall, antal)
  const glas = new THREE.InstancedMesh(former.glas, gloder, antal)
  const torg = new THREE.InstancedMesh(former.torg, former.metall, plats.length)
  const klot = new THREE.InstancedMesh(former.klot, gloder, plats.length)
  const m = new THREE.Matrix4()
  const ljus: number[] = []
  ruta.lyktor.forEach(([cx, cy, v], i) => {
    const x = cx / 100
    const z = -cy / 100
    const y = T.hojd(x, z)
    m.makeRotationY(Math.atan2(Math.cos(v), -Math.sin(v))).setPosition(x, y, z)
    n.setMatrixAt(i, m)
    glas.setMatrixAt(i, m)
    ljus.push(x + Math.cos(v) * 1.15, y + 7.36, z - Math.sin(v) * 1.15, y)
    lada(x, y + 2, z, 0.09, 2, 0.09, 0)
  })
  plats.forEach(([x, z], i) => {
    const y = T.hojd(x, z) + 0.1
    m.makeTranslation(x, y, z)
    torg.setMatrixAt(i, m)
    klot.setMatrixAt(i, m)
    ljus.push(x, y + 4.05, z, y)
    lada(x, y + 2, z, 0.1, 2, 0.1, 0)
  })
  for (const q of [n, glas, torg, klot]) {
    if (!q.count) continue
    q.castShadow = q === n || q === torg
    q.computeBoundingSphere()
    grupp.add(q)
  }

  // Sken runt lampan, och lampans spegling i den våta gatan
  const plan = (namn: string, vertex: string, fragment: string) => {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('lampa', new THREE.InstancedBufferAttribute(new Float32Array(ljus), 4))
    const p = new THREE.Mesh(g, delat(namn, () => new THREE.ShaderMaterial({ uniforms: { styrka: lampstyrka, vata: lampvata, mark: lampmarkniva }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: vertex, fragmentShader: fragment, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })))
    p.frustumCulled = false
    grupp.add(p)
    return p
  }
  plan(
    'gloria',
    `attribute vec4 lampa; varying vec2 vU; varying float vA; void main(){ vU = position.xy; vec4 p = viewMatrix * vec4(lampa.xyz, 1.0); float d = -p.z; vA = smoothstep(420.0, 60.0, d); p.xy += position.xy * (0.9 + d * 0.012); p.z += 0.5; gl_Position = projectionMatrix * p; if (d > 430.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    `varying vec2 vU; varying float vA; uniform float styrka; void main(){ float d = length(vU); float a = pow(max(0.0, 1.0 - d), 3.0); gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * a * vA * styrka * 0.5, 1.0); }`,
  )
  plan(
    'lampspegling',
    `attribute vec4 lampa; varying vec2 vU; varying float vA; uniform float mark;
     void main(){
       vU = position.xy; vec2 mot = lampa.xz - cameraPosition.xz; float d = length(mot); vec2 r = mot / max(d, 0.01);
       float hk = max(0.4, cameraPosition.y - mark); float hl = lampa.y - lampa.w;
       float t = hk / (hk + hl); float l = d * t;
       // Strimman sträcks ut mot kameran, som på en våt gata
       float ut = l + position.y * l * 0.42; vec2 p = cameraPosition.xz + r * ut + vec2(-r.y, r.x) * position.x * (0.22 + d * 0.0055);
       float y = mix(mark, lampa.w, clamp(ut / max(d, 0.01), 0.0, 1.0)) + 0.05;
       vA = smoothstep(150.0, 40.0, d) * smoothstep(2.0, 9.0, d);
       gl_Position = projectionMatrix * viewMatrix * vec4(p.x, y, p.y, 1.0); if (d > 155.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    `varying vec2 vU; varying float vA; uniform float styrka; uniform float vata; void main(){ float a = pow(max(0.0, 1.0 - abs(vU.x)), 2.0) * pow(max(0.0, 1.0 - abs(vU.y)), 1.3); gl_FragColor = vec4(vec3(1.0, 0.62, 0.3) * a * vA * styrka * vata * 0.42, 1.0); }`,
  )

  return { platser }
}

/** Lampor runt torgen. */
function torglampor(ruta: Ruta): [number, number][] {
  const ut: [number, number][] = []
  for (const t of ruta.torg) {
    const p = punkter(t[0])
    if (ringArea(p) < 900) continue
    const mx = p.reduce((s, q) => s + q.x, 0) / p.length
    const mz = p.reduce((s, q) => s + q.z, 0) / p.length
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length]
      const L = Math.hypot(q.x - p[i].x, q.z - p[i].z)
      for (let s = 9; s < L - 4; s += 17) {
        const x = p[i].x + ((q.x - p[i].x) * s) / L
        const z = p[i].z + ((q.z - p[i].z) * s) / L
        const d = Math.hypot(mx - x, mz - z)
        const r: [number, number] = [x + ((mx - x) / d) * 3, z + ((mz - z) / d) * 3]
        if (ut.every(([a, b]) => Math.hypot(a - r[0], b - r[1]) > 11)) ut.push(r)
      }
    }
  }
  return ut
}
