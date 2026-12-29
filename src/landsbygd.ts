import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { delat } from './delat'
import { HOJD_TROTTOAR, narmasteGata, punkter, type Karta, type Ruta } from './karta'
import { medLampljus } from './ljus'
import type { Terrang } from './terrang'
import * as tex from './texturer'
import { Byggare, minstaRektangel, type Bygge, type Lada, type Visa } from './varld'

/** Skyltar längs vägen: meter från Trollhättan, färdriktning (1 = mot Vargön) och text */
const VAGSKYLTAR: [number, 1 | -1, string[]][] = [
  [1500, 1, ['Vargön 12']], [5200, 1, ['Vargön 8']], [8200, 1, ['Vargön 5']], [10650, 1, ['Vargön']],
  [10650, -1, ['Trollhättan 11']], [7400, -1, ['Trollhättan 7']], [4300, -1, ['Trollhättan']],
]

/** Fotbollsplanen som får läktare, strålkastare och klubbhus, i meter från kartans mitt */
const HEMMAPLAN = { x: 6519, z: -9360 }

type Miljo = { mobil: boolean; tid: { value: number }; natt: { value: number } }

const fargad = (g: THREE.BufferGeometry, farg: string) => {
  const q = g.index ? g.toNonIndexed() : g
  const c = new THREE.Color(farg)
  q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: q.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
  q.deleteAttribute('uv')
  return q
}
const malat = () => delat('malat', () => medLampljus(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide })))
const lyser = (miljo: Miljo) => delat('planljus', () => {
  const m = new THREE.MeshStandardMaterial({ color: '#d8d8d0', emissive: '#fff4dc' })
  m.onBeforeRender = () => void (m.emissiveIntensity = miljo.natt.value * 6)
  return m
})
/** En smal stång mellan två punkter */
const stang = (a: number[], b: number[], r: number, farg: string, sidor = 5) => {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
  const g = new THREE.CylinderGeometry(r, r, p.distanceTo(q), sidor, 1, true)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()))
  return fargad(g.translate(...p.add(q).multiplyScalar(0.5).toArray()), farg)
}

/** Det som hör till landsvägen och Vargön: järnväg, kraftledningar, kantstolpar, fotbollsplaner och smältverket. */
export function* byggLandsbygd(ruta: Ruta, karta: Karta, T: Terrang, grupp: THREE.Group, visa: Visa, lada: Lada, miljo: Miljo): Bygge {
  // --- Järnväg ---------------------------------------------------------------------
  if (ruta.rals.length) {
    const rals = new Byggare()
    const slipers: THREE.Matrix4[] = []
    for (const l of ruta.rals) {
      const p = punkter(l)
      let kvar = 0.3
      for (let i = 0; i + 1 < p.length; i++) {
        const L = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z)
        if (L < 0.05) continue
        const [ux, uz] = [(p[i + 1].x - p[i].x) / L, (p[i + 1].z - p[i].z) / L]
        for (; kvar < L; kvar += miljo.mobil ? 1.2 : 0.65) {
          const [x, z] = [p[i].x + ux * kvar, p[i].z + uz * kvar]
          slipers.push(new THREE.Matrix4().makeRotationY(Math.atan2(ux, uz)).setPosition(x, T.hojd(x, z) + HOJD_TROTTOAR + 0.02, z))
        }
        kvar -= L
        const q = T.langs(p[i].x, p[i].z, p[i + 1].x, p[i + 1].z)
        for (let k = 0; k + 1 < q.length; k++)
          for (const sida of [0.75, -0.75]) {
            const P = ([x, z]: [number, number], o: number, y: number) => [x - uz * o, T.hojd(x, z) + HOJD_TROTTOAR + y, z + ux * o]
            const uv = [[0, 0], [1, 0], [1, 1], [0, 1]]
            rals.fyr([P(q[k + 1], sida - 0.036, 0.17), P(q[k + 1], sida + 0.036, 0.17), P(q[k], sida + 0.036, 0.17), P(q[k], sida - 0.036, 0.17)], [0, 1, 0], uv)
            for (const s of [1, -1]) rals.fyr([P(q[k], sida + 0.036 * s, 0), P(q[k + 1], sida + 0.036 * s, 0), P(q[k + 1], sida + 0.036 * s, 0.17), P(q[k], sida + 0.036 * s, 0.17)], [-uz * s, 0, ux * s], uv)
          }
      }
    }
    if (rals.index.length) visa(rals.geometri(), delat('rals', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#8a7f78', roughness: 0.35, metalness: 0.8, side: THREE.DoubleSide }))))
    const n = new THREE.InstancedMesh(delat('sliper', () => new THREE.BoxGeometry(2.5, 0.12, 0.24)), delat('slipersmaterial', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#8d8880', roughness: 1 }))), slipers.length)
    slipers.forEach((m, i) => n.setMatrixAt(i, m))
    n.receiveShadow = true
    n.computeBoundingSphere()
    grupp.add(n)
    yield
  }

  // --- Vägvisare ---------------------------------------------------------------------------
  if (ruta.kor) {
    const p = punkter(karta.index.rutt)
    let s = 0
    for (let i = 0; i + 1 < p.length; i++) {
      const L = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z)
      for (const [vid, hall, rader] of VAGSKYLTAR) {
        if (vid < s || vid >= s + L) continue
        const t = (vid - s) / L
        const [ux, uz] = [((p[i + 1].x - p[i].x) / L) * hall, ((p[i + 1].z - p[i].z) / L) * hall]
        const [mx, mz] = [p[i].x + (p[i + 1].x - p[i].x) * t, p[i].z + (p[i + 1].z - p[i].z) * t]
        if (karta.nyckel(mx, mz) !== `${ruta.i}_${ruta.j}`) continue
        const o = (narmasteGata(ruta.gator, mx, mz, (g) => g.k !== 'pedestrian')?.gata.b ?? 8) / 2 + 2.6
        // Höger sida i färdriktningen, vänd mot den som kommer
        const [x, z] = [mx - uz * o, mz + ux * o]
        const [y, v] = [T.hojd(x, z), Math.atan2(-ux, -uz)]
        const h = 0.75 * rader.length
        const m = delat(`vagskylt ${rader}`, () => medLampljus(new THREE.MeshStandardMaterial({ map: tex.vagskylt(rader, '#1450a0', '#ffffff'), roughness: 0.4 })))
        visa(new THREE.PlaneGeometry(3, h).translate(0, 1.9 + h / 2, 0.06).rotateY(v).translate(x, y, z), m, true)
        visa(mergeGeometries([
          fargad(new THREE.BoxGeometry(3, h, 0.03).translate(0, 1.9 + h / 2, 0.03), '#8d9391'),
          ...[-1, 1].map((e) => fargad(new THREE.CylinderGeometry(0.045, 0.045, 1.95 + h, 8).translate(e, (1.95 + h) / 2, 0), '#8d9391')),
        ]).rotateY(v).translate(x, y, z), malat(), true)
        lada(x, y + 1, z, 1.1, 1.2, 0.08, v)
      }
      s += L
    }
  }

  // --- Kantstolpar med reflexer --------------------------------------------------------
  if (ruta.stolpar.length) {
    const stolpe = delat('kantstolpe', () => mergeGeometries([
      fargad(new THREE.BoxGeometry(0.11, 0.95, 0.07).translate(0, 0.47, 0), '#e9e9e4'),
      fargad(new THREE.BoxGeometry(0.115, 0.2, 0.075).translate(0, 0.78, 0), '#17181a'),
    ]))
    const reflex = delat('stolpreflex', () => new THREE.BoxGeometry(0.06, 0.13, 0.09).translate(0, 0.78, 0))
    const lyst = delat('reflexmaterial', () => {
      const m = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff2d8', roughness: 0.3 })
      m.onBeforeRender = () => void (m.emissiveIntensity = miljo.natt.value * 0.9)
      return m
    })
    const [a, b] = [new THREE.InstancedMesh(stolpe, malat(), ruta.stolpar.length), new THREE.InstancedMesh(reflex, lyst, ruta.stolpar.length)]
    const m = new THREE.Matrix4()
    ruta.stolpar.forEach(([cx, cy, v], i) => {
      const [x, z] = [cx / 100, -cy / 100]
      // Den breda sidan vänds mot trafiken
      m.makeRotationY(v + Math.PI / 2).setPosition(x, T.hojd(x, z), z)
      a.setMatrixAt(i, m)
      b.setMatrixAt(i, m)
    })
    for (const n of [a, b]) {
      n.computeBoundingSphere()
      grupp.add(n)
    }
  }

  // --- Kraftledningar och mast ------------------------------------------------------------
  const stal = '#7f8789'
  const torn: THREE.BufferGeometry[] = []
  const H = 27
  for (const [typ, cx, cy, v] of ruta.saker) {
    if (typ !== 'kraftstolpe' && typ !== 'mast') continue
    const [x, z] = [cx / 100, -cy / 100]
    const delar: THREE.BufferGeometry[] = []
    const hojd = typ === 'mast' ? 72 : H
    const halv = (y: number) => (typ === 'mast' ? 0.9 : y < 17 ? 2.4 - (y / 17) * 1.7 : 0.7)
    const steg = typ === 'mast' ? 6 : 4.5
    for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const [c, d] = [-b, a]
      delar.push(stang([a * halv(0), 0, b * halv(0)], [a * halv(17), Math.min(17, hojd), b * halv(17)], 0.09, stal, 4), stang([a * halv(17), 17, b * halv(17)], [a * halv(hojd), hojd, b * halv(hojd)], 0.07, stal, 4))
      for (let y = 0; y + steg <= hojd; y += steg) delar.push(stang([a * halv(y), y, b * halv(y)], [c * halv(y + steg), y + steg, d * halv(y + steg)], 0.04, stal, 3))
    }
    if (typ === 'kraftstolpe') {
      for (const s of [1, -1]) {
        delar.push(stang([0, H - 6, 0], [0, H - 5.4, s * 7], 0.09, stal, 4), stang([0, H - 3.6, 0], [0, H - 5.4, s * 7], 0.06, stal, 4))
        for (const u of [6.6, 3.4]) delar.push(stang([0, H - 5.5, s * u], [0, H - 7.4, s * u], 0.09, '#5b4034', 6))
      }
      lada(x, T.hojd(x, z) + 2, z, 2.3, 2, 2.3, v)
    } else lada(x, T.hojd(x, z) + 3, z, 1, 3, 1, v)
    torn.push(mergeGeometries(delar).applyMatrix4(new THREE.Matrix4().makeRotationY(v).setPosition(x, T.hojd(x, z) - 0.2, z)))
  }
  if (torn.length) visa(mergeGeometries(torn), malat(), true)
  if (ruta.kraft.length) {
    const pos: number[] = []
    for (const l of ruta.kraft) {
      const [a, b] = punkter(l)
      const L = Math.hypot(b.x - a.x, b.z - a.z)
      if (L < 8) continue
      const [nx, nz] = [-(b.z - a.z) / L, (b.x - a.x) / L]
      const [ya, yb] = [T.hojd(a.x, a.z) + H - 7.4, T.hojd(b.x, b.z) + H - 7.4]
      const n = Math.max(4, Math.ceil(L / 22))
      const P = (t: number, o: number) => [a.x + (b.x - a.x) * t + nx * o, ya + (yb - ya) * t - Math.min(9, L * 0.03) * 4 * t * (1 - t), a.z + (b.z - a.z) * t + nz * o]
      for (const o of [-6.6, -3.4, 3.4, 6.6]) for (let i = 0; i < n; i++) pos.push(...P(i / n, o), ...P((i + 1) / n, o))
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    const n = new THREE.LineSegments(g, delat('ledning', () => new THREE.LineBasicMaterial({ color: '#15181b' })))
    grupp.add(n)
  }
  yield

  // --- Fotbollsplaner ---------------------------------------------------------------------
  for (const pl of ruta.planer) {
    const p = punkter(pl)
    const r = minstaRektangel(p)
    if (r.l < 40) continue
    const [c, s] = [Math.cos(r.v), Math.sin(r.v)]
    const P = (u: number, w: number) => ({ x: r.cx + u * c - w * s, z: r.cz + u * s + w * c })
    const [hl, hb] = [r.l / 2 - 1.5, r.b / 2 - 1.5]
    const f = r.b / 64
    const linjer = new Byggare()
    const linje = (a: [number, number], b: [number, number]) => {
      const [A, B] = [P(...a), P(...b)]
      const L = Math.hypot(B.x - A.x, B.z - A.z)
      const [nx, nz] = [((B.z - A.z) / L) * 0.06, (-(B.x - A.x) / L) * 0.06]
      const q = T.langs(A.x, A.z, B.x, B.z)
      for (let k = 0; k + 1 < q.length; k++) {
        const [[ax, az], [bx, bz]] = [q[k], q[k + 1]]
        const [ya, yb] = [T.hojd(ax, az) + HOJD_TROTTOAR + 0.015, T.hojd(bx, bz) + HOJD_TROTTOAR + 0.015]
        linjer.fyr([[bx - nx, yb, bz - nz], [bx + nx, yb, bz + nz], [ax + nx, ya, az + nz], [ax - nx, ya, az - nz]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]])
      }
    }
    const ruta4 = (u0: number, u1: number, w: number) => {
      linje([u0, -w], [u1, -w])
      linje([u1, -w], [u1, w])
      linje([u1, w], [u0, w])
    }
    linje([-hl, -hb], [hl, -hb])
    linje([-hl, hb], [hl, hb])
    linje([0, -hb], [0, hb])
    const mal: THREE.BufferGeometry[] = []
    for (const e of [1, -1]) {
      linje([e * hl, -hb], [e * hl, hb])
      ruta4(e * hl, e * (hl - 16.5 * f), 20.2 * f)
      ruta4(e * hl, e * (hl - 5.5 * f), 9.2 * f)
      // Mål med nät
      const m = P(e * hl, 0)
      const y = T.hojd(m.x, m.z) + HOJD_TROTTOAR
      const mt = new THREE.Matrix4().makeRotationY(-r.v).setPosition(m.x, y, m.z)
      const [b, h, d] = [3.66, 2.44, 1.9 * e]
      for (const g of [stang([0, 0, -b], [0, h, -b], 0.06, '#f4f4f0', 8), stang([0, 0, b], [0, h, b], 0.06, '#f4f4f0', 8), stang([0, h, -b], [0, h, b], 0.06, '#f4f4f0', 8)]) mal.push(g.applyMatrix4(mt))
      for (let i = 0; i <= 12; i++) {
        const w = -b + (i / 12) * b * 2
        mal.push(stang([0, h, w], [d, 0, w], 0.012, '#d5d8d6', 3).applyMatrix4(mt))
        if (i <= 6) mal.push(stang([(d * i) / 6, h * (1 - i / 6), -b], [(d * i) / 6, h * (1 - i / 6), b], 0.012, '#d5d8d6', 3).applyMatrix4(mt))
      }
      for (const w of [-b, b]) {
        const q = new THREE.Vector3(0, 0, w).applyMatrix4(mt)
        lada(q.x, y + 1.2, q.z, 0.07, 1.2, 0.07, 0)
      }
      for (const w of [-hb, hb]) {
        const q = P(e * hl, w)
        mal.push(stang([q.x, T.hojd(q.x, q.z), q.z], [q.x, T.hojd(q.x, q.z) + 1.6, q.z], 0.02, '#f0c419', 5))
      }
    }
    for (let i = 0; i < 40; i++) {
      const [a, b] = [(i / 40) * 6.283, ((i + 1) / 40) * 6.283]
      linje([Math.cos(a) * 9.15 * f, Math.sin(a) * 9.15 * f], [Math.cos(b) * 9.15 * f, Math.sin(b) * 9.15 * f])
    }
    visa(linjer.geometri(), delat('planlinjer', () => medLampljus(new THREE.MeshStandardMaterial({ color: '#e6e8e2', roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))))
    visa(mergeGeometries(mal), malat(), true)
    if (Math.hypot(r.cx - HEMMAPLAN.x, r.cz - HEMMAPLAN.z) < 25) byggHemmaplan(T, visa, lada, miljo, r, P)
    yield
  }

  if (karta.nyckel(6941, -8000) === `${ruta.i}_${ruta.j}`) byggLokes(T, visa, lada)

  // --- Smältverket: skorstenar med rök och en skylt på den största hallen -----------------------
  for (const h of ruta.hus) {
    if (h.t !== 'verk') continue
    const p = punkter(h.p[0])
    const r = minstaRektangel(p)
    if (r.l * r.b < 1600) continue
    const stor = r.l * r.b > 9000
    const bas = Math.min(...p.map((q) => T.hojd(q.x, q.z)))
    const [c, s] = [Math.cos(r.v), Math.sin(r.v)]
    const delar: THREE.BufferGeometry[] = []
    const munnar: number[] = []
    for (let i = 0; i < (stor ? 4 : 1); i++) {
      const u = stor ? -r.l * 0.36 + i * r.l * 0.24 : r.l * 0.2
      const [x, z] = [r.cx + u * c, r.cz + u * s]
      const topp = h.h + (stor ? 24 + (i % 2) * 9 : 12)
      delar.push(fargad(new THREE.CylinderGeometry(1.1, 1.7, topp - h.h + 2, 18, 1, true).translate(x, bas + (topp + h.h - 2) / 2, z), i % 2 ? '#a4a29c' : '#8a6c5e'))
      for (const y of [topp - 1, topp - 4]) delar.push(fargad(new THREE.CylinderGeometry(1.2, 1.24, 0.7, 18, 1, true).translate(x, bas + y, z), '#a3382c'))
      if (stor) munnar.push(x, bas + topp, z)
      // Rör och filter på taket
      delar.push(fargad(new THREE.BoxGeometry(7, 4, 6).rotateY(-r.v).translate(x + s * 9, bas + h.h + 2, z - c * 9), '#7d878b'), stang([x, bas + h.h + 3, z], [x + s * 9, bas + h.h + 3, z - c * 9], 0.8, '#949c9e', 10))
    }
    visa(mergeGeometries(delar), malat(), true)
    if (!stor) continue
    const n = new THREE.Points(new THREE.BufferGeometry(), delat('rok', () => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { tid: miljo.tid, natt: miljo.natt },
      vertexShader: 'attribute float fas; uniform float tid; varying float vA; void main(){ float t = fract(tid * 0.035 + fas); vec3 p = position + vec3(t * 34.0 + sin(fas * 50.0) * 4.0 * t, 3.0 + t * 38.0, t * 12.0 + cos(fas * 70.0) * 4.0 * t); vA = smoothstep(0.0, 0.06, t) * (1.0 - t); vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(380.0, (2.0 + t * 15.0) * projectionMatrix[1][1] * 420.0 / -m.z); gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float vA; uniform float natt; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(mix(vec3(0.82, 0.83, 0.85), vec3(0.16, 0.16, 0.2), natt), a * a * vA * 0.2); }',
    })))
    const [pos, fas]: number[][] = [[], []]
    for (let i = 0; i < munnar.length; i += 3) for (let k = 0; k < 26; k++) {
      pos.push(munnar[i], munnar[i + 1], munnar[i + 2])
      fas.push(k / 26 + i * 0.01)
    }
    n.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    n.geometry.setAttribute('fas', new THREE.Float32BufferAttribute(fas, 1))
    n.frustumCulled = false
    grupp.add(n)
    for (const e of [1, -1]) {
      const m = delat('verkskylt', () => {
        const t = tex.text('SMÄLTVERKET', 900, '#ffffff', '#1c3a5e')
        const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', roughness: 0.6 })
        m.onBeforeRender = () => void (m.emissiveIntensity = miljo.natt.value * 0.8)
        return m
      })
      visa(new THREE.PlaneGeometry(22, 3.9).rotateY(e > 0 ? -r.v : -r.v + Math.PI).translate(r.cx - s * (r.b / 2 + 0.5) * e, bas + h.h * 0.72, r.cz + c * (r.b / 2 + 0.5) * e), m)
    }
  }
}

/** Huset på Lokes väg med veranda, knutar, altan, häck och flaggstång. */
function byggLokes(T: Terrang, visa: Visa, lada: Lada) {
  const [cx, cz, L, B] = [6941, -8000.2, 14, 8.1]
  const v = Math.PI / 4
  const bas = T.hojd(cx, cz) + HOJD_TROTTOAR
  const m = new THREE.Matrix4().makeRotationY(v).setPosition(cx, bas, cz)
  const delar: THREE.BufferGeometry[] = []
  const klots = (b: number, h: number, d: number, x: number, y: number, z: number, f: string) => delar.push(fargad(new THREE.BoxGeometry(b, h, d).translate(x, y, z), f).applyMatrix4(m))
  const vit = '#eeece4'
  const f = B / 2
  // Vita knutar och sockel
  for (const x of [-L / 2, L / 2]) for (const z of [-f, f]) klots(0.22, 5, 0.22, x, 2, z, vit)
  klots(L + 0.1, 0.9, B + 0.1, 0, -0.1, 0, '#8b8a86')
  // Veranda med trappa, stolpar, räcke, dörr och tak
  klots(3.2, 0.5, 1.9, 0, 0.2, f + 0.95, '#9a8f7e')
  for (let i = 0; i < 2; i++) klots(1.5, 0.2, 0.34, 0, 0.26 - i * 0.18, f + 2.06 + i * 0.32, '#85898a')
  for (const x of [-1.45, 1.45]) {
    klots(0.13, 2.4, 0.13, x, 1.6, f + 1.8, vit)
    klots(0.07, 0.07, 1.7, x, 1.35, f + 0.95, vit)
    for (let i = 0; i < 8; i++) klots(0.04, 0.85, 0.04, x, 0.9, f + 0.25 + i * 0.21, vit)
    if (Math.abs(x) > 1) for (let i = 0; i < 4; i++) klots(0.04, 0.85, 0.04, x - Math.sign(x) * (0.14 + i * 0.15), 0.9, f + 1.8, vit)
  }
  klots(1.25, 2.3, 0.1, 0, 1.55, f + 0.05, vit)
  klots(1, 2.1, 0.14, 0, 1.5, f + 0.06, '#2f4a3c')
  klots(0.55, 0.7, 0.16, 0, 1.95, f + 0.06, '#16202a')
  klots(0.14, 0.3, 0.16, 0.95, 2, f + 0.1, '#2a2c2e')
  for (const e of [1, -1]) delar.push(fargad(new THREE.BoxGeometry(2, 0.1, 2.3).rotateZ(-e * 0.42).translate(e * 0.88, 3.15, f + 1.05), '#3a3d42').applyMatrix4(m))
  // Altan med räcke och utemöbler på baksidan, där tomten ligger högre
  const bak = new THREE.Vector3(2, 0, -f - 1.6).applyMatrix4(m)
  m.setPosition(cx, T.hojd(bak.x, bak.z) + HOJD_TROTTOAR, cz)
  klots(6, 0.35, 3.2, 2, 0.2, -f - 1.6, '#a58a68')
  for (let i = 0; i <= 20; i++) klots(0.05, 0.8, 0.05, -1 + i * 0.3, 0.75, -f - 3.15, vit)
  klots(6, 0.08, 0.1, 2, 1.18, -f - 3.15, vit)
  klots(1.6, 0.06, 0.85, 2.4, 1.1, -f - 1.6, '#6b5a48')
  for (const x of [1.9, 2.9]) for (const z of [-0.8, 0.8]) klots(0.45, 0.5, 0.45, x, 0.62, -f - 1.6 + z, '#59605e')
  const fram = new THREE.Vector3(0, 0, f + 7).applyMatrix4(m)
  m.setPosition(cx, T.hojd(fram.x, fram.z) + HOJD_TROTTOAR, cz)
  // Häck mot gatan, brevlåda och flaggstång
  const hack = delat('hack', () => new THREE.MeshStandardMaterial({ map: tex.foto('gras.jpg'), color: '#7f9a55', roughness: 1 }))
  for (const [x, w] of [[-5.2, 6], [5.2, 6]]) {
    // Knölig form, så att häcken inte ser ut som en låda
    const h = new THREE.BoxGeometry(w, 1.5, 0.8, 30, 7, 5)
    const [hp, hu] = [h.getAttribute('position'), h.getAttribute('uv')]
    for (let i = 0; i < hp.count; i++) {
      const [a, b, c] = [hp.getX(i), hp.getY(i), hp.getZ(i)]
      const k = Math.sin(a * 7.1 + b * 3) * Math.sin(b * 8.3 + c * 5) * 0.05 + Math.sin(a * 17 + c * 13 + b * 11) * 0.03
      const rund = b > 0.6 ? 0.86 : 1
      hp.setXYZ(i, a + k, b + k, c * rund + k * (c < 0 ? -1 : 1) * 1.4)
      hu.setXY(i, (a + c) / 1.6, (b + c) / 1.6)
    }
    h.computeVertexNormals()
    visa(h.translate(x, 0.45, f + 7).applyMatrix4(m), hack, true)
    const q = new THREE.Vector3(x, 0, f + 7).applyMatrix4(m)
    lada(q.x, T.hojd(q.x, q.z) + 0.6, q.z, w / 2, 0.7, 0.4, v)
  }
  klots(0.07, 1.1, 0.07, -1.7, 0.5, f + 7.2, '#55595a')
  klots(0.4, 0.34, 0.26, -1.7, 1.15, f + 7.2, '#a22c22')
  const st = new THREE.Vector3(-5.5, 0, f + 4.2).applyMatrix4(m)
  const sy = T.hojd(st.x, st.z)
  delar.push(fargad(new THREE.CylinderGeometry(0.035, 0.07, 9, 10).translate(st.x, sy + 4.5, st.z), vit), fargad(new THREE.SphereGeometry(0.09, 10, 8).translate(st.x, sy + 9.05, st.z), '#d2a73a'))
  lada(st.x, sy + 2, st.z, 0.07, 2, 0.07, 0)
  // Vimpel i blått och gult
  const vimpel = new THREE.PlaneGeometry(3.2, 0.42, 16, 1)
  const p = vimpel.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const t = (p.getX(i) + 1.6) / 3.2
    p.setXYZ(i, t * 1.5, p.getY(i) * (1 - t * 0.85) - t * 2.3, Math.sin(t * 7) * 0.16)
  }
  const blatt = vimpel.toNonIndexed()
  const [a, g] = [new THREE.Color('#1c5fa8'), new THREE.Color('#e9bd2a')]
  blatt.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: blatt.getAttribute('position').count }, (_, i) => { const c = Math.floor(i / 6) % 16 < 5 ? a : i % 6 < 3 ? a : g; return [c.r, c.g, c.b] }).flat(), 3))
  blatt.deleteAttribute('uv')
  delar.push(blatt.translate(st.x, sy + 8.6, st.z))
  visa(mergeGeometries(delar), malat(), true)
}

/** Idrottsplatsen: strålkastare, läktare, avbytarbänkar och klubbhus. */
function byggHemmaplan(T: Terrang, visa: Visa, lada: Lada, miljo: Miljo, r: ReturnType<typeof minstaRektangel>, P: (u: number, w: number) => { x: number; z: number }) {
  const delar: THREE.BufferGeometry[] = []
  const lampor: THREE.BufferGeometry[] = []
  const [hl, hb] = [r.l / 2, r.b / 2]
  const satt = (g: THREE.BufferGeometry, u: number, w: number, vand = 0, y?: number) => {
    const q = P(u, w)
    return g.applyMatrix4(new THREE.Matrix4().makeRotationY(-r.v + vand).setPosition(q.x, y ?? T.hojd(q.x, q.z) + HOJD_TROTTOAR, q.z))
  }
  for (const u of [-hl * 0.72, 0, hl * 0.72])
    for (const e of [1, -1]) {
      const vand = e > 0 ? Math.PI : 0
      const w = e * (hb + 5.5)
      delar.push(satt(fargad(new THREE.CylinderGeometry(0.12, 0.24, 17, 10).translate(0, 8.5, 0), '#9aa1a3'), u, w, vand), satt(fargad(new THREE.BoxGeometry(3.4, 0.16, 0.16).translate(0, 16.8, 0.1), '#7d8486'), u, w, vand))
      for (const x of [-1.3, -0.45, 0.45, 1.3]) {
        delar.push(satt(fargad(new THREE.BoxGeometry(0.62, 0.5, 0.24).rotateX(0.65).translate(x, 17, 0.25), '#30363a'), u, w, vand))
        lampor.push(satt(new THREE.PlaneGeometry(0.54, 0.42).rotateX(0.65).translate(x, 16.92, 0.42), u, w, vand))
      }
      const q = P(u, w)
      lada(q.x, T.hojd(q.x, q.z) + 3, q.z, 0.2, 3, 0.2, 0)
    }
  // Läktare i tre steg med tak mitt på ena långsidan, på en betongsockel eftersom marken sluttar bakom
  const lp = P(hl * 0.36, -(hb + 4))
  const ly = T.hojd(lp.x, lp.z) + HOJD_TROTTOAR
  delar.push(satt(fargad(new THREE.BoxGeometry(24.6, 4, 4.1).translate(0, -1.99, 0), '#96938b'), hl * 0.36, -(hb + 5.8), 0, ly))
  for (let i = 0; i < 3; i++) delar.push(satt(fargad(new THREE.BoxGeometry(24, 0.42 * (i + 1), 0.95).translate(0, 0.21 * (i + 1), 0), i % 2 ? '#a9a59b' : '#b5b1a7'), hl * 0.36, -(hb + 4.4 + i * 0.95), 0, ly), satt(fargad(new THREE.BoxGeometry(23.4, 0.07, 0.4).translate(0, 0.42 * (i + 1) + 0.05, 0), '#245c9c'), hl * 0.36, -(hb + 4.4 + i * 0.95), 0, ly))
  delar.push(satt(fargad(new THREE.BoxGeometry(25, 0.14, 4.6).rotateX(-0.09).translate(0, 3.7, 0), '#3c4a55'), hl * 0.36, -(hb + 5.6), 0, ly))
  for (const x of [-12, -4, 4, 12]) delar.push(satt(fargad(new THREE.BoxGeometry(0.14, 3.8, 0.14).translate(x, 1.9, 0), '#59636a'), hl * 0.36, -(hb + 7.5), 0, ly))
  const la = P(hl * 0.36, -(hb + 5.4))
  lada(la.x, T.hojd(la.x, la.z) + 1, la.z, 12, 1.2, 1.7, -r.v)
  for (const u of [-9, 9]) {
    for (const g of [new THREE.BoxGeometry(5, 0.08, 1.4).translate(0, 2, 0), new THREE.BoxGeometry(5, 2, 0.08).translate(0, 1, 0.7), new THREE.BoxGeometry(4.6, 0.08, 0.4).translate(0, 0.45, 0.4)]) delar.push(satt(fargad(g, '#4b6c8e'), u, hb + 3.4))
    const q = P(u, hb + 3.4)
    lada(q.x, T.hojd(q.x, q.z) + 1, q.z, 2.5, 1, 0.7, -r.v)
  }
  visa(mergeGeometries(delar), malat(), true)
  visa(mergeGeometries(lampor), lyser(miljo))
  // Skylt vid läktaren
  const q = P(-hl * 0.3, -(hb + 5))
  const y = T.hojd(q.x, q.z)
  const m = delat('klubbskylt', () => medLampljus(new THREE.MeshStandardMaterial({ map: tex.vagskylt(['WARGÖNS IK', 'Välkommen'], '#1f4f94', '#ffffff'), roughness: 0.5 })))
  // Går att läsa från båda håll
  for (const [v, d] of [[0, 0.02], [Math.PI, -0.18]]) visa(new THREE.PlaneGeometry(4.6, 2.3).rotateY(v).translate(0, 2.3, d).rotateY(-r.v).translate(q.x, y, q.z), m, true)
  visa(mergeGeometries([-2, 2].map((x) => fargad(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 8).translate(x, 1.7, -0.08), '#8d9391').applyMatrix4(new THREE.Matrix4().makeRotationY(-r.v).setPosition(q.x, y, q.z)))), malat(), true)
}
