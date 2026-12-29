import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { delat } from './delat'
import { HOJD_TROTTOAR, type Ruta } from './karta'
import { medLampljus } from './ljus'
import type { Terrang } from './terrang'
import * as tex from './texturer'
import { kopia, type Valtbar } from './valtbart'
import { fotoyta, type Lada, type Visa } from './varld'

/**
 * Tegelvillan i svängen på Lokes väg, med garage, stenlagd gård, terrass och häck.
 * Allt räknas i husets egna riktningar: u längs nocken (bort från gatan) och w ut från entrésidan.
 */
const MITT = { x: 6941, z: -8000.2 }
const V = Math.PI / 4
const R2 = Math.SQRT1_2
const varld = (u: number, w: number): [number, number] => [MITT.x + (u + w) * R2, MITT.z + (w - u) * R2]
const lokal = (x: number, z: number): [number, number] => [(x - MITT.x - (z - MITT.z)) * R2, (x - MITT.x + (z - MITT.z)) * R2]

/** Byggnader på kartan som ersätts: huset, garaget och grannens garage, som [u, w] för mitten */
const ERSATTS: [number, number][] = [[0, 0], [-9.7, -8.8], [-19.1, -7.4]]
export const ersattsAvLokes = (p: number[]) => {
  let [x, y] = [0, 0]
  for (let i = 0; i < p.length; i += 2) {
    x += p[i] / 100 / (p.length / 2)
    y += p[i + 1] / 100 / (p.length / 2)
  }
  const [u, w] = lokal(x, -y)
  return ERSATTS.some(([a, b]) => Math.hypot(a - u, b - w) < 2)
}
/** Gården ska vara fri från träd och parkerade bilar */
export const paGarden = (x: number, z: number) => {
  const [u, w] = lokal(x, z)
  return u > -26 && u < 9 && w > -6 && w < 15
}
export function rojLokes(ruta: Ruta) {
  ruta.trad = ruta.trad.filter(([x, y]) => !paGarden(x / 100, -y / 100))
  ruta.gran = ruta.gran.filter(([x, y]) => !paGarden(x / 100, -y / 100))
}

const GRA = '#868d92'
const GRA_LIST = '#7b8287'
const VIT = '#ecebe6'
const ROD = '#8e2a20'
const SVART = '#17191b'
const TRA = '#c4a56c'

export function byggLokes(T: Terrang, grupp: THREE.Group, visa: Visa, lada: Lada, miljo: { mobil: boolean; natt: { value: number } }, malat: THREE.Material): Valtbar[] {
  const m = new THREE.Matrix4().makeRotationY(V).setPosition(MITT.x, 0, MITT.z)
  const mark = (u: number, w: number) => T.hojd(...varld(u, w)) + HOJD_TROTTOAR
  const delar: THREE.BufferGeometry[] = []
  const teglet: THREE.BufferGeometry[] = []
  const taken: THREE.BufferGeometry[] = []
  const glas: THREE.BufferGeometry[] = []
  const hackar: THREE.BufferGeometry[] = []
  const fargad = (g: THREE.BufferGeometry, farg: string) => {
    const q = g.index ? g.toNonIndexed() : g
    const c = new THREE.Color(farg)
    q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: q.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
    q.deleteAttribute('uv')
    return q
  }
  const laggTill = (g: THREE.BufferGeometry, farg: string, plats?: THREE.Matrix4) => {
    if (plats) g.applyMatrix4(plats)
    delar.push(fargad(g, farg).applyMatrix4(m))
  }
  /** Låda med mitten i u, w och underkant och överkant i höjd över havet */
  const klots = (u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, farg: string) => laggTill(new THREE.BoxGeometry(u1 - u0, y1 - y0, w1 - w0).translate((u0 + u1) / 2, (y0 + y1) / 2, (w0 + w1) / 2), farg)
  const fast = (u0: number, u1: number, y0: number, y1: number, w0: number, w1: number) => {
    const [x, z] = varld((u0 + u1) / 2, (w0 + w1) / 2)
    lada(x, (y0 + y1) / 2, z, (u1 - u0) / 2, (y1 - y0) / 2, (w1 - w0) / 2, V)
  }
  /** Var en vägg sitter och åt vilket håll den vetter; delarna ritas i väggens plan */
  const vagg = {
    fram: (u: number, y: number, w: number) => new THREE.Matrix4().makeTranslation(u, y, w),
    bak: (u: number, y: number, w: number) => new THREE.Matrix4().makeRotationY(Math.PI).setPosition(u, y, w),
    gata: (u: number, y: number, w: number) => new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(u, y, w),
    bort: (u: number, y: number, w: number) => new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(u, y, w),
  }
  const fonster = (p: THREE.Matrix4, b: number, h: number, karm: string, rutor = 1) => {
    const k = 0.08
    for (const e of [-1, 1]) {
      laggTill(new THREE.BoxGeometry(b + k * 2, k, 0.12).translate(0, (e * (h + k)) / 2, 0.03), karm, p)
      laggTill(new THREE.BoxGeometry(k, h, 0.12).translate((e * (b + k)) / 2, 0, 0.03), karm, p)
    }
    for (let i = 1; i < rutor; i++) laggTill(new THREE.BoxGeometry(0.06, h, 0.08).translate(-b / 2 + (b * i) / rutor, 0, 0.035), karm, p)
    glas.push(new THREE.PlaneGeometry(b, h).translate(0, 0, 0.045).applyMatrix4(p).applyMatrix4(m))
  }
  /** Stående lockpanel: slät vägg med smala ribbor utanpå. topp ger höjden längs väggen. */
  const panel = (p: THREE.Matrix4, b: number, topp: (x: number) => number, hal: [number, number, number, number][] = []) => {
    const form = new THREE.Shape([new THREE.Vector2(-b / 2, 0), new THREE.Vector2(b / 2, 0), new THREE.Vector2(b / 2, topp(b / 2)), new THREE.Vector2(0, topp(0)), new THREE.Vector2(-b / 2, topp(-b / 2))])
    laggTill(new THREE.ShapeGeometry(form), GRA, p)
    const n = Math.round(b / (miljo.mobil ? 0.44 : 0.22))
    for (let i = 0; i <= n; i++) {
      const x = -b / 2 + (b * i) / n
      if (hal.some(([a, c]) => x > a && x < c)) continue
      const h = topp(x)
      laggTill(new THREE.BoxGeometry(0.05, h, 0.03).translate(x, h / 2, 0.015), GRA_LIST, p)
    }
  }
  const tegelvagg = (p: THREE.Matrix4, punkter: [number, number][]) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(punkter.map((q) => new THREE.Vector2(...q))))
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.3, uv.getY(i) / 1.3)
    teglet.push(g.applyMatrix4(p).applyMatrix4(m))
  }
  /** Ett takfall: fyra hörn moturs sett ovanifrån, från takfoten till nocken */
  const takfall = (h: [number, number, number][]) => {
    const [a, b, c, d] = h.map((q) => new THREE.Vector3(...q))
    const [bredd, djup] = [a.distanceTo(b) / 2.4, b.distanceTo(c) / 2.4]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((q) => q.toArray()), 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, bredd, 0, bredd, djup, 0, 0, bredd, djup, 0, djup], 2))
    g.computeVertexNormals()
    taken.push(g.applyMatrix4(m))
  }
  /** Sned bräda från en punkt till en annan, för vindskivor */
  const brada = (a: [number, number, number], b: [number, number, number], h: number, t: number, farg: string) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
    const l = p.distanceTo(q)
    const vrid = new THREE.Matrix4().lookAt(q, p, new THREE.Vector3(0, 1, 0)).setPosition(p.clone().add(q).multiplyScalar(0.5))
    laggTill(new THREE.BoxGeometry(t, h, l), farg, vrid)
  }

  // --- Huset ----------------------------------------------------------------------
  const [L, B] = [7, 4.05]
  const golv = 7
  const fot = golv + 2.55
  const LUT = 0.55
  const nock = fot + B * LUT
  const ned = 4.6
  tegelvagg(vagg.gata(-L, golv - 0.3, 0), [[-B, 0], [B, 0], [B, fot - golv + 0.3], [0, nock - golv + 0.3], [-B, fot - golv + 0.3]])
  tegelvagg(vagg.bort(L, golv - 0.3, 0), [[-B, 0], [B, 0], [B, fot - golv + 0.3], [0, nock - golv + 0.3], [-B, fot - golv + 0.3]])
  panel(vagg.fram(0, golv - 0.3, B), L * 2, () => fot - golv + 0.3)
  panel(vagg.bak(0, golv - 0.3, -B), L * 2, () => fot - golv + 0.3)
  klots(-L + 0.03, L - 0.03, ned, golv - 0.28, -B + 0.03, B - 0.03, '#33383b')
  fast(-L, L, ned, fot + 1, -B, B)
  // Utbyggnad bredvid entrén, under samma takfall
  const [bu0, bu1, bw] = [2.6, 6.4, B + 1.1]
  const bfot = fot - 1.1 * LUT
  panel(vagg.fram((bu0 + bu1) / 2, golv - 0.6, bw), bu1 - bu0, () => bfot - golv + 0.6)
  for (const [u, p] of [[bu0, vagg.gata], [bu1, vagg.bort]] as const) panel(p(u, golv - 0.6, B + 0.55), 1.1, () => bfot - golv + 0.6)
  klots(bu0 + 0.03, bu1 - 0.03, ned, golv - 0.5, B, bw - 0.03, '#33383b')
  fast(bu0, bu1, ned, bfot, B, bw)
  // Tak med vita vindskivor
  const UT = 0.45
  const y = (w: number) => fot - (Math.abs(w) - B) * LUT + 0.14
  takfall([[-L - UT, y(B + UT), B + UT], [L + UT, y(B + UT), B + UT], [L + UT, y(0), 0], [-L - UT, y(0), 0]])
  takfall([[L + UT, y(B + UT), -B - UT], [-L - UT, y(B + UT), -B - UT], [-L - UT, y(0), 0], [L + UT, y(0), 0]])
  takfall([[bu0 - 0.3, y(bw + UT), bw + UT], [bu1 + 0.3, y(bw + UT), bw + UT], [bu1 + 0.3, y(B), B], [bu0 - 0.3, y(B), B]])
  for (const e of [-1, 1]) for (const s of [-1, 1]) {
    brada([e * (L + UT), y(B + UT) - 0.1, s * (B + UT)], [e * (L + UT), y(0) - 0.1, 0], 0.24, 0.05, VIT)
    brada([e * (L + UT / 2), y(B + UT) - 0.1, s * (B + UT)], [e * (L + UT / 2), y(0) - 0.1, 0], 0.03, UT, '#d6d5cf')
  }
  for (const u of [bu0 - 0.3, bu1 + 0.3]) brada([u, y(bw + UT) - 0.1, bw + UT], [u, y(B + UT) - 0.1, B + UT], 0.2, 0.05, VIT)
  for (const s of [-1, 1]) klots(-L - UT, L + UT, y(B + UT) - 0.17, y(B + UT) - 0.05, s * (B + UT) - 0.06, s * (B + UT) + 0.06, SVART)
  klots(0.8, 1.5, nock - 0.8, nock + 0.75, 0.5, 1.1, SVART)
  klots(0.72, 1.58, nock + 0.72, nock + 0.8, 0.42, 1.18, '#26292b')
  // Källarfönster, klotlampa, räcke och nytt timmer mot gatan
  fonster(vagg.gata(-L + 0.02, 6.35, -1.9), 0.85, 0.42, VIT)
  fonster(vagg.gata(-L + 0.02, 6.28, 1.9), 0.95, 0.5, ROD, 2)
  laggTill(new THREE.SphereGeometry(0.15, 16, 12).translate(-L - 0.2, golv + 0.45, 0.1), '#f2f1ec')
  klots(-L - 0.2, -L, golv + 0.28, golv + 0.33, 0.07, 0.13, SVART)
  for (let i = 0; i <= 16; i++) klots(-L - 0.94, -L - 0.915, 5.6, 6.75, -0.6 + i * 0.22, -0.575 + i * 0.22, SVART)
  for (const h of [6.7, 6.1]) klots(-L - 0.95, -L - 0.9, h, h + 0.05, -0.62, 2.95, SVART)
  for (let i = -3; i < 4; i++) klots(-L - 1.5, -L - 1.32, 5.62 + i * 0.16, 5.77 + i * 0.16, -3.6, 4.4, i % 2 ? TRA : '#cdb07a')
  fast(-L - 1.5, -L - 1.3, 5, 6.25, -3.6, 4.4)
  // Fönster och dörr på entrésidan
  fonster(vagg.fram(-5.6, golv + 1.45, B), 1.3, 1.25, VIT, 2)
  fonster(vagg.fram(-3.3, golv + 1.65, B), 1.5, 0.75, VIT, 3)
  fonster(vagg.fram(4.5, golv + 1.2, bw), 1.7, 1.2, VIT, 2)
  const dorr = vagg.fram(-0.9, golv + 1.05, B)
  laggTill(new THREE.BoxGeometry(1.15, 2.2, 0.08).translate(0, 0.02, 0.03), VIT, dorr)
  laggTill(new THREE.BoxGeometry(0.95, 2.05, 0.1).translate(0, 0, 0.05), '#6e3a2a', dorr)
  laggTill(new THREE.BoxGeometry(0.04, 0.2, 0.08).translate(0.38, 0, 0.12), '#b9bcbc', dorr)
  fonster(vagg.fram(1.2, golv + 1.5, B), 0.7, 1, VIT)
  // Baksidan och bortre gaveln syns inte från gatan och är antagna
  for (const u of [-5, -1.8, 1.8, 5]) fonster(vagg.bak(u, golv + 1.4, -B), 1.4, 1.2, VIT, 2)

  // --- Terrass med trappa, möbler och insynsskydd -----------------------------------
  const ter = 6.4
  klots(-3.6, 2.6, 5, ter, B, 8.6, '#8d8d89')
  klots(-4.3, -3.6, 5, ter - 0.35, B + 0.4, 8.2, '#85857f')
  fast(-3.6, 2.6, 5, ter, B, 8.6)
  for (let i = 0; i < 4; i++) klots(-2.6, 1.6, ter, golv - 0.03 - i * 0.15, B, B + 1.2 + i * 0.32, i % 2 ? '#81705d' : '#8b7965')
  for (let i = 0; i < 8; i++) klots(2.45, 2.5, ter + 0.08 + i * 0.16, ter + 0.2 + i * 0.16, bw + 0.05, 8.6, '#b7b1a5')
  for (const w of [bw + 0.1, 6.9, 8.5]) klots(2.5, 2.6, ter, ter + 1.4, w - 0.05, w + 0.05, '#a59f93')
  const bord = new THREE.Matrix4().makeTranslation(1, ter, 7.4)
  laggTill(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 20).translate(0, 0.68, 0), '#24272a', bord)
  laggTill(new THREE.CylinderGeometry(0.03, 0.2, 0.68, 8).translate(0, 0.34, 0), '#24272a', bord)
  for (const e of [-1, 1]) {
    laggTill(new THREE.CylinderGeometry(0.3, 0.24, 0.05, 14).translate(0, 0.42, e * 0.85), SVART, bord)
    laggTill(new THREE.CylinderGeometry(0.34, 0.3, 0.42, 14, 1, true, e > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI).translate(0, 0.62, e * 0.87), SVART, bord)
    for (const a of [-0.2, 0.2]) laggTill(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 5).translate(a, 0.21, e * 0.85), SVART, bord)
  }
  for (const [u, w] of [[-0.6, 8.2], [-1.3, 8.25]]) {
    laggTill(new THREE.CylinderGeometry(0.26, 0.17, 0.45, 16).translate(u, ter + 0.22, w), '#b9b9b5')
    for (let i = 0; i < 7; i++) laggTill(new THREE.IcosahedronGeometry(0.15, 0).translate(u + Math.cos(i * 2.4) * 0.13, ter + 0.55 + (i % 3) * 0.08, w + Math.sin(i * 2.4) * 0.13), i % 2 ? '#46602f' : '#577339')
  }
  // Lyktan vid trappan
  for (const a of [-0.14, 0.14]) for (const b of [-0.14, 0.14]) klots(-3 + a - 0.012, -3 + a + 0.012, ter, ter + 1.05, 6.2 + b - 0.012, 6.2 + b + 0.012, VIT)
  for (const h of [0.02, 0.5, 1.02]) klots(-3.16, -2.84, ter + h, ter + h + 0.03, 6.04, 6.36, VIT)

  // --- Garaget: grå panel, röda knutar och vit port ----------------------------------
  const [gu, gb, gw0, gw1] = [-9.75, 2.65, -12.65, -4.95]
  const gg = 6.38
  const gfot = gg + 2.3
  const GL = 0.42
  const gnock = gfot + gb * GL
  panel(vagg.fram(gu, gg, gw1), gb * 2, (x) => gfot - gg + (gb - Math.abs(x)) * GL)
  panel(vagg.bak(gu, gg, gw0), gb * 2, (x) => gfot - gg + (gb - Math.abs(x)) * GL)
  for (const [u, p] of [[gu - gb, vagg.gata], [gu + gb, vagg.bort]] as const) panel(p(u, gg, (gw0 + gw1) / 2), gw1 - gw0, () => gfot - gg)
  klots(gu - gb + 0.02, gu + gb - 0.02, 5, gg + 0.04, gw0 + 0.02, gw1 - 0.02, '#5a5e60')
  fast(gu - gb, gu + gb, 5, gfot + 0.5, gw0, gw1)
  const gy = (u: number) => gfot + (gb - Math.abs(u - gu)) * GL + 0.12
  const GU = 0.35
  takfall([[gu + gb + GU, gy(gu + gb + GU), gw1 + GU], [gu + gb + GU, gy(gu + gb + GU), gw0 - GU], [gu, gy(gu), gw0 - GU], [gu, gy(gu), gw1 + GU]])
  takfall([[gu - gb - GU, gy(gu + gb + GU), gw0 - GU], [gu - gb - GU, gy(gu + gb + GU), gw1 + GU], [gu, gy(gu), gw1 + GU], [gu, gy(gu), gw0 - GU]])
  for (const w of [gw0 - GU, gw1 + GU]) for (const s of [-1, 1]) brada([gu + s * (gb + GU), gy(gu + gb + GU) - 0.1, w], [gu, gy(gu) - 0.1, w], 0.24, 0.05, ROD)
  for (const s of [-1, 1]) {
    klots(gu + s * gb - 0.07, gu + s * gb + 0.07, gg, gfot, gw1 - 0.07, gw1 + 0.06, ROD)
    klots(gu + s * (gb + GU) - 0.06, gu + s * (gb + GU) + 0.06, gy(gu + gb + GU) - 0.16, gy(gu + gb + GU) - 0.04, gw0 - GU, gw1 + GU, SVART)
  }
  klots(gu - 2.05, gu + 1.95, gg + 2.12, gg + 2.24, gw1, gw1 + 0.06, ROD)
  for (const u of [-2.05, 0.68, 0.92, 1.88]) klots(gu + u - 0.06, gu + u + 0.06, gg, gg + 2.2, gw1, gw1 + 0.06, ROD)
  for (let i = 0; i < 5; i++) klots(gu - 1.98, gu + 0.62, gg + 0.02 + i * 0.42, gg + 0.42 + i * 0.42, gw1 + 0.01, gw1 + 0.05, VIT)
  klots(gu - 0.75, gu - 0.6, gg + 0.55, gg + 0.6, gw1 + 0.05, gw1 + 0.09, SVART)
  klots(gu + 0.98, gu + 1.82, gg + 0.03, gg + 2.1, gw1 + 0.01, gw1 + 0.05, VIT)
  for (const u of [1.24, 1.56]) for (const h of [0.55, 1.2]) klots(gu + u - 0.06, gu + u + 0.06, gg + h, gg + h + 0.5, gw1 + 0.04, gw1 + 0.06, SVART)
  klots(gu + 0.05, gu + 0.35, gnock - 0.62, gnock - 0.5, gw1, gw1 + 0.12, SVART)
  // Valvporten mellan garaget och huset
  const port = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 2.25), new THREE.Vector2(-0.5, 2.25)])
  const valv = new THREE.Path().moveTo(-0.34, 0.02).lineTo(0.34, 0.02).lineTo(0.34, 1.65)
  valv.absarc(0, 1.65, 0.34, 0, Math.PI, false)
  port.holes.push(valv as THREE.Path)
  laggTill(new THREE.ExtrudeGeometry(port, { depth: 0.08, bevelEnabled: false }), '#c9ccca', vagg.gata(-L - 0.02, gg - 0.1, -4.5))

  // --- Grannens tegelgarage med svarta portar -----------------------------------------
  const [nu0, nu1, nw0, nw1] = [-23.55, -14.7, -10.9, -3.7]
  const nh = 8.7
  tegelvagg(vagg.fram((nu0 + nu1) / 2, 5.4, nw1), [[-4.42, 0], [4.42, 0], [4.42, nh - 5.4], [-4.42, nh - 5.4]])
  tegelvagg(vagg.bak((nu0 + nu1) / 2, 5.4, nw0), [[-4.42, 0], [4.42, 0], [4.42, nh - 5.4], [-4.42, nh - 5.4]])
  tegelvagg(vagg.gata(nu0, 5.4, (nw0 + nw1) / 2), [[-3.6, 0], [3.6, 0], [3.6, nh - 5.4], [-3.6, nh - 5.4]])
  tegelvagg(vagg.bort(nu1, 5.4, (nw0 + nw1) / 2), [[-3.6, 0], [3.6, 0], [3.6, nh - 5.4], [-3.6, nh - 5.4]])
  klots(nu0 - 0.03, nu1 + 0.03, 5, 6.1, nw0 - 0.03, nw1 + 0.03, '#c9c8c2')
  klots(nu0 - 0.3, nu1 + 0.3, nh - 0.08, nh + 0.16, nw0 - 0.3, nw1 + 0.3, VIT)
  klots(nu0 - 0.33, nu1 + 0.33, nh + 0.16, nh + 0.22, nw0 - 0.33, nw1 + 0.33, '#2c2f33')
  for (const u of [-21.6, -17.3]) {
    klots(u - 1.3, u + 1.3, 5.9, 8.15, nw1, nw1 + 0.06, SVART)
    for (let i = 1; i < 5; i++) klots(u - 1.3, u + 1.3, 5.9 + i * 0.45, 5.92 + i * 0.45, nw1 + 0.05, nw1 + 0.07, '#303437')
  }
  fast(nu0, nu1, 5, nh, nw0, nw1)

  // --- Släpvagnen framför garaget -------------------------------------------------------
  const sy = mark(-13.5, -3.2)
  const slap = new THREE.Matrix4().makeRotationY(0.12).setPosition(-13.55, sy, -4)
  for (const [b, h, l, x, yy, z] of [[1.25, 0.05, 2.1, 0, 0.5, 0], [0.04, 0.34, 2.1, -0.62, 0.68, 0], [0.04, 0.34, 2.1, 0.62, 0.68, 0], [1.25, 0.34, 0.04, 0, 0.68, 1.05], [1.25, 0.34, 0.04, 0, 0.68, -1.05], [0.07, 0.07, 1.3, 0, 0.45, -1.7]]) laggTill(new THREE.BoxGeometry(b, h, l).translate(x, yy, z), '#a4abb0', slap)
  for (const e of [-1, 1]) {
    laggTill(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 18).rotateZ(Math.PI / 2).translate(e * 0.74, 0.28, 0.1), SVART, slap)
    laggTill(new THREE.BoxGeometry(0.16, 0.1, 0.03).translate(e * 0.5, 0.45, 1.07), '#b3241c', slap)
  }

  // --- Häckar och brevlåda --------------------------------------------------------------
  const hack = (u0: number, u1: number, w0: number, w1: number, h: number) => {
    const [lu, lw] = [u1 - u0, w1 - w0]
    const tat = miljo.mobil ? 2 : 4
    const g = new THREE.BoxGeometry(lu, h, lw, Math.ceil(lu * tat), Math.ceil(h * tat), Math.ceil(lw * tat))
    const [p, uv, no] = [g.getAttribute('position'), g.getAttribute('uv'), g.getAttribute('normal')]
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [p.getX(i) + (u0 + u1) / 2, p.getY(i), p.getZ(i) + (w0 + w1) / 2]
      const k = Math.sin(a * 5.1 + b * 3) * Math.sin(b * 6.3 + c * 4.7) * 0.07 + Math.sin(a * 13 + c * 11 + b * 9) * 0.045
      uv.setXY(i, (Math.abs(no.getX(i)) > 0.5 ? c : a) / 1.4, (Math.abs(no.getY(i)) > 0.5 ? c : b) / 1.4)
      const rund = b > h / 2 - 0.2 ? 0.94 : 1
      p.setXYZ(i, (u0 + u1) / 2 + (a - (u0 + u1) / 2) * rund + k, mark(a, c) + h / 2 - 0.1 + b + k, (w0 + w1) / 2 + (c - (w0 + w1) / 2) * rund + k)
    }
    g.computeVertexNormals()
    hackar.push(g.toNonIndexed().applyMatrix4(m))
    const niva = mark((u0 + u1) / 2, (w0 + w1) / 2)
    fast(u0, u1, niva - 1, niva + h, w0, w1)
  }
  hack(-10.8, -9.2, 11.4, 19, 1.9)
  hack(-9.2, 3.4, 10.4, 11.9, 2.1)
  const by = mark(-11.3, 11.1)
  klots(-11.45, -11.12, by, by + 1.15, 10.9, 11.25, '#565c60')
  klots(-11.47, -11.1, by + 1.15, by + 1.2, 10.88, 11.27, '#43484b')
  klots(-11.46, -11.44, by + 0.85, by + 0.89, 10.96, 11.19, SVART)

  // --- Markytor: stenlagd gård och asfalterad infart ---------------------------------------
  const yta = (hornen: [number, number][], skala: number, mat: THREE.Material, y0: number) => {
    const [pos, uv, nor, index]: number[][] = [[], [], [], []]
    T.skar(hornen.map(([u, w]) => varld(u, w)), (bit) => {
      const bas = pos.length / 3
      for (const [x, z] of bit) {
        const [u, w] = lokal(x, z)
        pos.push(x, T.hojd(x, z) + HOJD_TROTTOAR + y0, z)
        uv.push(u / skala, w / skala)
        nor.push(...T.normal(x, z))
      }
      for (let k = 1; k + 1 < bit.length; k++) index.push(bas, bas + k + 1, bas + k)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setIndex(index)
    visa(g, mat)
  }
  const over = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const
  const sten = delat('lokes sten', () => medLampljus(fotoyta('plattor', '#b9aca0', 0.95, 1, miljo.mobil, over)))
  const asf = delat('lokes asfalt', () => medLampljus(fotoyta('asfalt', '#8f8d8c', 0.88, 0.7, miljo.mobil, over)))
  yta([[-14, 6.4], [-12.6, -4.95], [-7, -4.95], [-7, 6.4]], 1, sten, 0.02)
  yta([[-14, 6.4], [-3.6, 6.4], [-3.6, 10.6], [-14, 10.6]], 1, sten, 0.02)
  yta([[-7, B], [-3.6, B], [-3.6, 6.4], [-7, 6.4]], 1, sten, 0.02)
  yta([[-23.4, nw1], [-15.6, nw1], [-15.1, 6.2], [-23.4, 6.2]], 4.6, asf, 0.015)
  yta([[-26.2, 9.9], [-23.4, 6.2], [-14, 6.2], [-21.2, 12.2]], 4.6, asf, 0.015)
  yta([[-14, 6.2], [-14, 10.6], [-17, 17], [-21.2, 12.2]], 4.6, asf, 0.015)

  visa(mergeGeometries(delar), malat, true)
  visa(mergeGeometries(teglet), delat('lokes tegel', () => medLampljus(fotoyta('tegel', '#e6d0c6', 0.9, 1, miljo.mobil, { side: THREE.DoubleSide }))), true)
  visa(mergeGeometries(taken), delat('lokes tak', () => medLampljus(new THREE.MeshStandardMaterial({ map: tex.takpannor(), color: '#5a5a5e', roughness: 0.95, envMapIntensity: 0.5, side: THREE.DoubleSide }))), true)
  visa(mergeGeometries(hackar), delat('lokes hack', () => medLampljus(new THREE.MeshStandardMaterial({ map: tex.foto('gras.jpg'), color: '#a9c56c', roughness: 1 }))), true)
  visa(mergeGeometries(glas), delat('lokes glas', () => {
    const g = new THREE.MeshStandardMaterial({ color: '#27323a', roughness: 0.08, metalness: 0.3, emissive: '#ffb868' })
    g.onBeforeRender = () => void (g.emissiveIntensity = miljo.natt.value * 0.7)
    return g
  }))

  // --- Staket och soptunnor, som välter om man kör på dem -----------------------------------
  const latta: Valtbar[] = []
  const satt = (g: THREE.BufferGeometry, platser: [number, number, number][], r: number, vikt: number, kant: number, avlang: boolean) => {
    const n = new THREE.InstancedMesh(g, malat, platser.length)
    platser.forEach(([u, w, vrid], i) => {
      const [x, z] = varld(u, w)
      const h = mark(u, w)
      n.setMatrixAt(i, new THREE.Matrix4().makeRotationY(V + vrid).setPosition(x, h, z))
      latta.push({ x, y: h, z, r, vikt, kant, tippar: avlang ? V + vrid : undefined, visa: kopia(n, i) })
    })
    n.castShadow = n.receiveShadow = true
    n.computeBoundingSphere()
    grupp.add(n)
  }
  const staket: THREE.BufferGeometry[] = []
  for (let i = 0; i < 12; i++) {
    const x = -0.77 + i * 0.14
    staket.push(fargad(new THREE.BoxGeometry(0.09, 0.78, 0.022).translate(x, 0.45, 0.03), '#3b2a20'), fargad(new THREE.ConeGeometry(0.063, 0.09, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.25).translate(x, 0.885, 0.03), '#3b2a20'))
  }
  for (const h of [0.25, 0.7]) staket.push(fargad(new THREE.BoxGeometry(1.7, 0.07, 0.04).translate(0, h, 0), '#33241b'))
  staket.push(fargad(new THREE.BoxGeometry(0.08, 0.95, 0.08).translate(0.8, 0.47, -0.02), '#33241b'))
  satt(mergeGeometries(staket), [-2.2, -0.5, 1.2, 2.9].map((w): [number, number, number] => [-14.95 + (w + 2.2) * 0.06, w, -Math.PI / 2]), 0.5, 25, 0.05, true)
  const tunna = [
    fargad(new THREE.CylinderGeometry(0.41, 0.34, 0.92, 4, 1).rotateY(Math.PI / 4).translate(0, 0.52, 0), '#24282b'),
    fargad(new THREE.BoxGeometry(0.62, 0.06, 0.68).translate(0, 1.01, 0.02), '#2d3135'),
    fargad(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6).rotateZ(Math.PI / 2).translate(0, 0.98, -0.36), '#2d3135'),
    ...[-0.24, 0.24].map((x) => fargad(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).rotateZ(Math.PI / 2).translate(x, 0.1, -0.28), SVART)),
  ]
  satt(mergeGeometries(tunna), [[-14.5, 4.75, 0.1], [-13.85, 4.9, 0.05]], 0.3, 40, 0.3, false)
  return latta
}
