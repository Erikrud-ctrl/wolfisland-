import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { delat } from './delat'
import type { Ruta } from './karta'
import { medLampljus } from './ljus'
import type { Terrang } from './terrang'
import * as tex from './texturer'
import type { Bygge, Lada } from './varld'

const BIT = 125

/** Två sorters gran: grenverk i våningar på nära håll, tre korslagda bilder längre bort. */
function granformer(mobil: boolean) {
  const grenar: THREE.BufferGeometry[] = []
  const VANINGAR = mobil ? 9 : 15
  for (let v = 0; v < VANINGAR; v++) {
    const t = v / VANINGAR
    const n = Math.round((mobil ? 5 : 7) - t * 2)
    const langd = 0.19 * (1 - t) ** 0.85 + 0.03
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + v * 2.4
      const l = langd * (0.78 + 0.44 * Math.abs(Math.sin(v * 7.3 + i * 3.1)))
      // Grenarna hänger brant nedåt och ligger om lott som ett täcke
      const g = new THREE.PlaneGeometry(l * 0.92, l * 1.25, 2, 2).translate(0, l * 0.6, 0)
      const p = g.getAttribute('position')
      for (let k = 0; k < p.count; k++) p.setZ(k, -Math.abs(p.getX(k)) * 0.5 + (p.getY(k) / l) ** 2 * l * -0.16)
      const lut = 0.62 + 0.24 * Math.sin(v * 3.7 + i * 5.1) - t * 0.25
      grenar.push(g.rotateX(Math.PI / 2 + lut).rotateY(a).translate(0, 0.1 + t * 0.87 + 0.012 * Math.sin(i * 4.3 + v), 0))
    }
  }
  for (const v of [0, Math.PI / 2]) grenar.push(new THREE.PlaneGeometry(0.07, 0.14).rotateY(v).translate(0, 0.96, 0))
  const nara = mergeGeometries(grenar.map((g) => g.toNonIndexed()))
  const bort = mergeGeometries([0, 1, 2].map((i) => new THREE.PlaneGeometry(0.4, 1).translate(0, 0.5, 0).rotateY((i * Math.PI) / 3)))
  // Normalerna pekar ut från stammen, vilket ger mjuk rund skuggning
  for (const [g, inne] of [[nara, true], [bort, false]] as const) {
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const farg = new Float32Array(p.count * 3)
    const d = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i))
      d.set(p.getX(i), 0.09 + 0.05 * p.getY(i), p.getZ(i)).normalize()
      n.setXYZ(i, d.x, d.y, d.z)
      farg.fill(inne ? 0.42 + Math.min(0.68, (r / (0.24 * (1.12 - p.getY(i)) + 0.03)) * 0.68) : 0.86, i * 3, i * 3 + 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(farg, 3))
    g.userData.delad = true
  }
  const material = (map: THREE.Texture, namn: string) => {
    const m = new THREE.MeshStandardMaterial({ map, color: '#d9e6b8', envMapIntensity: 0.55, vertexColors: true, alphaTest: 0.35, alphaToCoverage: !mobil, side: THREE.DoubleSide, roughness: 1 })
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        // Barr är matta: utan detta blir de mörka barren gråa i solen
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.003); material.specularF90 = 0.02;')
    }
    medLampljus(m).name = namn
    m.userData.delad = true
    return m
  }
  const stam = new THREE.CylinderGeometry(0.004, 0.016, 0.95, 6, 1, true).translate(0, 0.475, 0)
  const bark = medLampljus(new THREE.MeshStandardMaterial({ color: '#4c3c2e', roughness: 1 }))
  stam.userData.delad = bark.userData.delad = true
  return { nara, bort, stam, bark, gren: material(tex.grangren(), 'gran'), siluett: material(tex.gransiluett(), 'gransiluett') }
}

export const granform = (mobil: boolean) => delat('gran', () => granformer(mobil))

export function* byggSkog(ruta: Ruta, T: Terrang, grupp: THREE.Group, lada: Lada, mobil: boolean): Bygge<(k: THREE.Vector3) => void> {
  const F = granform(mobil)
  const bitar = new Map<string, [number, number][]>()
  ruta.gran.forEach(([cx, cy], i) => {
    if (mobil && i % 2 === 0 && !ruta.kor) return
    const [x, z] = [cx / 100, -cy / 100]
    const k = `${Math.floor(x / BIT)}|${Math.floor(z / BIT)}`
    if (!bitar.has(k)) bitar.set(k, [])
    bitar.get(k)!.push([x, z])
  })
  const nivaer: { nara: THREE.Object3D[]; bort: THREE.Object3D; x: number; z: number }[] = []
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const f = new THREE.Color()
  const upp = new THREE.Vector3(0, 1, 0)
  for (const lista of bitar.values()) {
    yield
    const grenar = new THREE.InstancedMesh(F.nara, F.gren, lista.length)
    const stammar = new THREE.InstancedMesh(F.stam, F.bark, lista.length)
    const bort = new THREE.InstancedMesh(F.bort, F.siluett, lista.length)
    lista.forEach(([x, z], j) => {
      const a = Math.abs((Math.sin(x * 12.9898 + z * 7.233) * 43758.5453) % 1)
      const hojd = 9 + a * 11
      const y = T.hojd(x, z)
      const bredd = hojd * (0.82 + ((a * 17) % 1) * 0.45)
      m.compose(new THREE.Vector3(x, y - 0.25, z), q.setFromAxisAngle(upp, a * 40), new THREE.Vector3(bredd, hojd, bredd))
      for (const n of [grenar, stammar, bort]) n.setMatrixAt(j, m)
      f.setHSL(0.22 + ((a * 13) % 1) * 0.08, 0.22, 0.5 + ((a * 5) % 1) * 0.24)
      grenar.setColorAt(j, f)
      bort.setColorAt(j, f)
      lada(x, y + 2, z, 0.2, 2, 0.2, 0)
    })
    for (const n of [grenar, stammar, bort]) {
      n.castShadow = true
      n.receiveShadow = n === stammar
      n.computeBoundingSphere()
      grupp.add(n)
    }
    const mitt = lista.reduce((s, p) => [s[0] + p[0] / lista.length, s[1] + p[1] / lista.length], [0, 0])
    nivaer.push({ nara: [grenar, stammar], bort, x: mitt[0], z: mitt[1] })
  }
  const granser = mobil ? 85 : 125
  return (k) => {
    for (const t of nivaer) {
      const nara = Math.hypot(t.x - k.x, t.z - k.z) < granser
      for (const n of t.nara) n.visible = nara
      t.bort.visible = !nara
    }
  }
}
