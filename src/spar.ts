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

const ROK = 60

/** Avgasrök: mjuka puffar som växer och tunnas ut. */
export class Avgasrok {
  readonly nat: THREE.Points
  private pos = new Float32Array(ROK * 3)
  private liv = new Float32Array(ROK)
  private styrka = new Float32Array(ROK)
  private fart: THREE.Vector3[] = Array.from({ length: ROK }, () => new THREE.Vector3())
  private nr = 0
  private vanta = 0
  private ljus = { value: 1 }
  private hojd = { value: 600 }

  constructor() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('liv', new THREE.BufferAttribute(this.liv, 1))
    g.setAttribute('styrka', new THREE.BufferAttribute(this.styrka, 1))
    this.nat = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ljus: this.ljus, hojd: this.hojd },
      vertexShader: 'attribute float liv, styrka; uniform float hojd; varying float vA; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vA = liv * styrka * smoothstep(3.6, 6.0, -p.z); gl_PointSize = liv > 0.0 ? (0.16 + (1.0 - liv) * 0.6) * hojd / -p.z : 0.0; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float ljus; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.86, 0.84, 0.82) * ljus, max(0.0, 1.0 - d) * vA * 0.34); }',
    }))
    this.nat.frustumCulled = false
  }

  uppdatera(dt: number, b: Bilfysik, pos: THREE.Vector3, rot: THREE.Quaternion, skarmhojd: number, morkt: boolean) {
    this.hojd.value = skarmhojd
    this.ljus.value = morkt ? 0.5 : 1
    for (let i = 0; i < ROK; i++) {
      if (this.liv[i] <= 0) continue
      this.liv[i] = Math.max(0, this.liv[i] - dt * 0.85)
      this.fart[i].multiplyScalar(1 - dt * 1.6)
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.fart[i].getComponent(k) * dt
    }
    this.vanta -= dt
    if (this.vanta < 0 && Math.abs(b.fart) < 22 && b.iVatten === 0) {
      this.vanta = 0.07
      const m = b.modell
      for (const s of m.id === 'sport' || m.vinge ? [-1, 1] : [-1]) {
        const i = (this.nr = (this.nr + 1) % ROK)
        const p = new THREE.Vector3(s * m.bredd * 0.31, m.markfri + 0.06, -(m.langd - m.overhang - m.hjulbas / 2)).applyQuaternion(rot).add(pos)
        this.pos.set([p.x, p.y, p.z], i * 3)
        this.fart[i].set((Math.random() - 0.5) * 0.3, 0.25, -0.9 - b.gasUt).applyQuaternion(rot).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(rot), b.fart * 0.5)
        this.liv[i] = 1
        this.styrka[i] = 0.45 + b.gasUt * 0.55
      }
    }
    for (const k of ['position', 'liv', 'styrka']) this.nat.geometry.getAttribute(k).needsUpdate = true
  }
}
