import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Bilmodell } from './bilar'
import { sparvidd } from './bilkaross'

/** En parkerad bil på håll: samma profil och mått som den fina, men några hundra trianglar i stället för tiotusen. */
export function byggFjarrbil(m: Bilmodell) {
  const noll = m.overhang + m.hjulbas / 2
  const b = m.bredd / 2 - 0.02
  const plat: THREE.BufferGeometry[] = []
  const resten: THREE.BufferGeometry[] = []
  const rutor: THREE.BufferGeometry[] = []
  const ren = (g: THREE.BufferGeometry) => {
    const q = g.index ? g.toNonIndexed() : g
    for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k)
    q.computeVertexNormals()
    return q
  }
  const farg = (g: THREE.BufferGeometry, f: string) => {
    const q = ren(g)
    const c = new THREE.Color(f)
    q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: q.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
    resten.push(q)
  }
  const midja = m.hytt[0][1]
  /** Halva bredden på en viss höjd: hytten smalnar av uppåt */
  const halv = (y: number) => (y <= midja ? b : b - 0.05 - (m.smalna * (y - midja)) / (m.hojd - midja))
  /** Drar en sidoprofil rakt över bilen. Kanten är fasad så att ljuset bryts längs sidan. */
  const kropp = (p: [number, number][], fas: number, bredd: (y: number) => number) => {
    const pos: number[] = []
    const mitt = [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]
    const in_ = p.map(([x, y]): [number, number] => {
      const L = Math.hypot(x - mitt[0], y - mitt[1])
      return [x + ((mitt[0] - x) / L) * fas, y + ((mitt[1] - y) / L) * fas]
    })
    const v = (x: number, y: number, s: number, ut: number) => [s * (bredd(y) - ut), y, noll - x]
    const tri = (a: number[], c: number[], d: number[]) => pos.push(...a, ...c, ...d)
    p.forEach(([x, y], i) => {
      const [x2, y2] = p[(i + 1) % p.length]
      const [a, a2] = [in_[i], in_[(i + 1) % p.length]]
      tri(v(x, y, 1, fas), v(x2, y2, -1, fas), v(x, y, -1, fas))
      tri(v(x, y, 1, fas), v(x2, y2, 1, fas), v(x2, y2, -1, fas))
      for (const s of [1, -1]) {
        const h = [v(...a, s, 0), v(x, y, s, fas), v(x2, y2, s, fas), v(...a2, s, 0)]
        for (const [e, f] of [[1, 2], [2, 3]]) tri(h[0], h[s > 0 ? f : e], h[s > 0 ? e : f])
      }
    })
    const sida = THREE.ShapeUtils.triangulateShape(in_.map((q) => new THREE.Vector2(...q)), [])
    for (const [i, j, k] of sida) for (const s of [1, -1]) {
      const h = [i, j, k].map((n) => v(...in_[n], s, 0))
      const [e, f] = [new THREE.Vector3(...h[1]).sub(new THREE.Vector3(...h[0])), new THREE.Vector3(...h[2]).sub(new THREE.Vector3(...h[0]))]
      if (e.cross(f).x * s > 0) tri(h[0], h[1], h[2])
      else tri(h[0], h[2], h[1])
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    return ren(g)
  }
  // Hjulhusen skärs ur underkanten
  const under: [number, number][] = []
  const R = m.hjulradie + 0.06
  for (const c of [m.overhang + m.hjulbas, m.overhang]) for (let i = 0; i <= 6; i++) {
    const v = (Math.PI * i) / 6
    under.push([c + Math.cos(v) * R, Math.max(m.markfri + 0.05, m.hjulradie + Math.sin(v) * R)])
  }
  plat.push(kropp([...m.kaross, ...under], 0.07, halv))
  plat.push(kropp(m.hytt, 0.03, halv))
  const plan = (h: number[][]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([h[0], h[1], h[2], h[0], h[2], h[3]].flat(), 3))
    rutor.push(ren(g))
  }
  for (const r of m.rutor) for (const s of [1, -1]) {
    for (const t of THREE.ShapeUtils.triangulateShape(r.map((q) => new THREE.Vector2(...q)), [])) {
      const h = t.map((n) => [s * (halv(r[n][1]) + 0.012), r[n][1], noll - r[n][0]])
      const [e, f] = [new THREE.Vector3(...h[1]).sub(new THREE.Vector3(...h[0])), new THREE.Vector3(...h[2]).sub(new THREE.Vector3(...h[0]))]
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute((e.cross(f).x * s > 0 ? h : [h[0], h[2], h[1]]).flat(), 3))
      rutor.push(ren(g))
    }
  }
  // Vindruta och bakruta ligger strax utanpå hytten
  const glas = (p: [number, number], q: [number, number], fram: number) => {
    const [a, c] = [0.1, 0.93].map((t) => [p[0] + (q[0] - p[0]) * t - fram * 0.02, p[1] + (q[1] - p[1]) * t + 0.02])
    const w = (y: number) => halv(y) - 0.09
    const h = [[w(a[1]), a[1], noll - a[0]], [-w(a[1]), a[1], noll - a[0]], [-w(c[1]), c[1], noll - c[0]], [w(c[1]), c[1], noll - c[0]]]
    plan(fram > 0 ? [h[1], h[0], h[3], h[2]] : h)
  }
  glas(m.hytt[0], m.hytt[1], 1)
  glas(m.hytt.at(-1)!, m.hytt.at(-2)!, -1)
  const lada = (bx: number, h: number, d: number, x: number, y: number, z: number, f: string) => farg(new THREE.BoxGeometry(bx, h, d).translate(x, y, z), f)
  for (const s of [1, -1]) {
    lada(m.framljus.b, m.framljus.h, 0.1, s * (b - 0.09 - m.framljus.b / 2), m.framljus.y, noll - 0.1, '#aeb6ba')
    lada(m.bakljus.b, m.bakljus.h, 0.1, s * (b - 0.07 - m.bakljus.b / 2), m.bakljus.y, noll - m.langd + 0.09, '#8a1812')
    lada(0.18, 0.12, 0.1, s * (b + 0.06), midja + 0.08, noll - m.hytt[0][0] - 0.38, '#1a1b1d')
  }
  if (m.svartStotfangare) for (const z of [noll - 0.03, noll - m.langd + 0.03]) lada(m.bredd - 0.06, 0.16, 0.14, 0, m.kaross[1][1], z, '#1a1b1d')
  lada(m.framljus.b * 1.5, m.framljus.h * 0.8, 0.06, 0, m.framljus.y, noll - 0.06, '#141618')
  lada(0.5, 0.11, 0.03, 0, m.kaross[1][1], noll + 0.05, '#d5d8d6')
  lada(m.bredd - 0.3, 0.2, m.langd - 0.5, 0, m.markfri + 0.12, noll - m.langd / 2, '#101112')
  for (const x of [1, -1]) for (const z of [1, -1]) {
    const hjul = (r: number, t: number, n: number, f: string) => farg(new THREE.CylinderGeometry(r, r, t, n).rotateZ(Math.PI / 2).translate((x * sparvidd(m)) / 2, m.hjulradie, (z * m.hjulbas) / 2), f)
    hjul(m.hjulradie, m.hjulbredd, 12, '#141415')
    hjul(m.hjulradie * 0.64, m.hjulbredd + 0.02, 8, '#8b9093')
  }
  return { plat: mergeGeometries(plat), resten: mergeGeometries(resten), rutor: mergeGeometries(rutor) }
}
