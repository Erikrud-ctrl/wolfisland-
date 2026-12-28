import type RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import type { Bilmodell } from './bilar'

export type Lage = 'nara' | 'langt' | 'huv'
const LAGEN: Lage[] = ['nara', 'langt', 'huv']

export class Foljekamera {
  readonly kamera = new THREE.PerspectiveCamera(60, 1, 0.15, 3400)
  lage: Lage = 'nara'
  private riktning = 0
  private avstand = 6
  private skak = 0
  mark: (x: number, z: number) => number = () => 0
  private blick = new THREE.Vector3()

  byt() {
    this.lage = LAGEN[(LAGEN.indexOf(this.lage) + 1) % LAGEN.length]
  }

  stot(kraft: number) {
    this.skak = Math.min(1, Math.max(this.skak, kraft))
  }

  hoppa(riktning: number) {
    this.riktning = riktning
    this.skak = 0
  }

  /** Visar bilen snett framifrån i menyn. */
  visaUpp(pos: THREE.Vector3, riktning: number, tid: number, m: Bilmodell) {
    const smal = this.kamera.aspect < 0.9
    const v = riktning + 0.62 + Math.sin(tid * 0.16) * 0.42
    const d = m.langd * (smal ? 1.75 : 1.12)
    this.kamera.fov = 44
    this.kamera.position.set(pos.x + Math.sin(v) * d, 0, pos.z + Math.cos(v) * d)
    this.kamera.position.y = Math.max(pos.y + 1.05 + m.hojd * 0.2, this.mark(this.kamera.position.x, this.kamera.position.z) + 0.6)
    // Sikta under bilen så att den hamnar ovanför menytexten
    this.kamera.lookAt(pos.x, pos.y + (smal ? -0.75 : innerHeight < 480 ? -0.35 : 0.15), pos.z)
    this.kamera.updateProjectionMatrix()
  }

  folj(dt: number, pos: THREE.Vector3, rot: THREE.Quaternion, fart: number, hast: THREE.Vector3, m: Bilmodell, varld: RAPIER.World, R: typeof RAPIER, kropp: RAPIER.RigidBody) {
    const k = this.kamera
    const fram = new THREE.Vector3(0, 0, 1).applyQuaternion(rot)
    this.skak = Math.max(0, this.skak - dt * 2.2)
    const s = this.skak * this.skak * 0.22
    const skaka = new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s)
    const malFov = (k.aspect < 0.9 ? 74 : 58) + Math.min(16, Math.abs(fart) * 0.32)
    k.fov += (malFov - k.fov) * Math.min(1, dt * 4)

    if (this.lage === 'huv') {
      const p = new THREE.Vector3(0, m.hytt[0][1] + 0.22, m.overhang + m.hjulbas / 2 - m.hytt[0][0] + 0.12).applyQuaternion(rot).add(pos)
      k.position.copy(p).add(skaka.multiplyScalar(0.4))
      k.quaternion.copy(rot).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI))
      k.updateProjectionMatrix()
      return
    }

    // Kameran följer delvis färdriktningen, så att en sladd syns
    const bilv = Math.atan2(fram.x, fram.z)
    let mal = bilv
    if (fart > 4) {
      const skillnad = vinkelskillnad(Math.atan2(hast.x, hast.z), bilv)
      mal = bilv + skillnad * 0.45
    } else if (fart < -2.5) mal = bilv + Math.PI
    this.riktning += vinkelskillnad(mal, this.riktning) * (1 - Math.exp(-dt * (fart < -2.5 ? 2.6 : 4.6)))

    const langt = this.lage === 'langt'
    const onskat = (langt ? m.langd * 1.9 : m.langd * 1.12) + 0.6 + Math.min(1.6, Math.abs(fart) * 0.035)
    const hojd = m.hojd + (langt ? 2.3 : 0.75)
    const start = new THREE.Vector3(pos.x, pos.y + m.hojd + 0.25, pos.z)
    const slut = new THREE.Vector3(pos.x - Math.sin(this.riktning) * onskat, pos.y + hojd, pos.z - Math.cos(this.riktning) * onskat)
    const d = slut.clone().sub(start)
    const L = d.length()
    d.divideScalar(L)
    // Hus emellan: flytta fram kameran
    const traff = varld.castRay(new R.Ray(start, d), L + 0.3, true, undefined, undefined, undefined, kropp, (c) => c.shapeType() === R.ShapeType.Cuboid && c.halfExtents()!.x > 0.2)
    const fri = traff ? Math.max(1.4, traff.timeOfImpact - 0.35) : L
    this.avstand = fri < this.avstand ? fri : this.avstand + (fri - this.avstand) * Math.min(1, dt * 4)
    k.position.copy(start).addScaledVector(d, Math.min(this.avstand, L)).add(skaka)
    k.position.y = Math.max(k.position.y, Math.min(pos.y + 6, this.mark(k.position.x, k.position.z) + 0.5))
    this.blick.set(pos.x + Math.sin(this.riktning) * 2.2, pos.y + m.hojd * 0.72, pos.z + Math.cos(this.riktning) * 2.2)
    k.lookAt(this.blick)
    k.updateProjectionMatrix()
  }
}

export function vinkelskillnad(a: number, b: number) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}
