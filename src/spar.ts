import * as THREE from 'three'
import type { Bilfysik } from './fysik'

const MAX = 1400

/** Sladdspår på marken. De äldsta försvinner när nya ritas. */
export class Sladdspar {
  readonly nat: THREE.Mesh
  private pos = new Float32Array(MAX * 12)
  private farg = new Float32Array(MAX * 16)
  private nr = 0
  private antal = 0
  private forra: (THREE.Vector3 | null)[] = [null, null, null, null]

  constructor() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(this.farg, 4))
    const index: number[] = []
    for (let i = 0; i < MAX; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3)
    g.setIndex(index)
    g.setDrawRange(0, 0)
    this.nat = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))
    this.nat.frustumCulled = false
  }

  bryt() {
    this.forra.fill(null)
  }

  uppdatera(b: Bilfysik, rot: THREE.Quaternion) {
    b.hjul.forEach((h, i) => {
      if (!h.kontakt || h.slir < 0.3 || Math.abs(b.fart) < 1.5) return void (this.forra[i] = null)
      const f = this.forra[i]
      if (!f) return void (this.forra[i] = h.punkt.clone())
      const d = h.punkt.clone().sub(f)
      if (d.lengthSq() < 0.09) return
      if (d.lengthSq() > 9) return void (this.forra[i] = h.punkt.clone())
      const s = new THREE.Vector3(1, 0, 0).applyQuaternion(rot).multiplyScalar(b.modell.hjulbredd * 0.45)
      const y = 0.02
      this.pos.set([f.x - s.x, f.y + y, f.z - s.z, f.x + s.x, f.y + y, f.z + s.z, h.punkt.x - s.x, h.punkt.y + y, h.punkt.z - s.z, h.punkt.x + s.x, h.punkt.y + y, h.punkt.z + s.z], this.nr * 12)
      const a = Math.min(0.6, h.slir * 0.65)
      const c = h.underlag === 'gras' ? [0.16, 0.11, 0.06, a] : [0.02, 0.02, 0.02, a]
      for (let j = 0; j < 4; j++) this.farg.set(c, this.nr * 16 + j * 4)
      this.nr = (this.nr + 1) % MAX
      this.antal = Math.min(MAX, this.antal + 1)
      const g = this.nat.geometry
      g.getAttribute('position').needsUpdate = true
      g.getAttribute('color').needsUpdate = true
      g.setDrawRange(0, this.antal * 6)
      this.forra[i] = h.punkt.clone()
    })
  }
}
