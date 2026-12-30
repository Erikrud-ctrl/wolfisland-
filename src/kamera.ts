import type RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import type { Bilmodell } from './bilar'

export type Lage = 'nara' | 'langt' | 'huv'
const LAGEN: Lage[] = ['langt', 'nara', 'huv']

export class Foljekamera {
  readonly kamera = new THREE.PerspectiveCamera(60, 1, 0.15, 14000)
  lage: Lage = 'langt'
  /** Startsidans kameraplats och vad den ser på, i meter från kartans mitt */
  vyplats: [number, number, number, number] = [-168, -168, -134, -224]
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
    this.avstand = 99
    this.skak = 0
  }

  /** Garaget: bilen snett bakifrån eller framifrån, i den fria delen av bilden. */
  visaUpp(pos: THREE.Vector3, riktning: number, tid: number, m: Bilmodell) {
    const smal = this.kamera.aspect < 0.95
    const v = riktning + Math.PI - 0.55 - tid * 0.11
    const d = m.langd * (smal ? 2.6 : 1.3)
    this.kamera.fov = 42
    const h = new THREE.Vector3(Math.cos(v), 0, -Math.sin(v))
    this.kamera.position.set(pos.x + Math.sin(v) * d, 0, pos.z + Math.cos(v) * d)
    this.kamera.position.y = Math.max(pos.y + 1.45 + m.hojd * 0.15, this.mark(this.kamera.position.x, this.kamera.position.z) + 0.7)
    this.kamera.lookAt(pos.x - h.x * (smal ? 0 : d * 0.15), pos.y + (smal ? 0.55 : 0.32), pos.z - h.z * (smal ? 0 : d * 0.15))
    this.kamera.updateProjectionMatrix()
  }

  /** Startsidan: en långsam panorering över staden. */
  vy(tid: number) {
    const k = this.kamera
    k.fov = 46
    const [x, z, mx, mz] = this.vyplats
    const s = Math.sin(tid * 0.05) * 1.6
    k.position.set(x + s, this.mark(x + s, z) + 3.4, z)
    k.lookAt(mx + s * 0.4, this.mark(mx, mz) + 5.5, mz)
    k.updateProjectionMatrix()
  }

  folj(dt: number, pos: THREE.Vector3, rot: THREE.Quaternion, fart: number, hast: THREE.Vector3, m: Bilmodell, varld: RAPIER.World, R: typeof RAPIER, kropp: RAPIER.RigidBody, nitro = false) {
    const k = this.kamera
    const fram = new THREE.Vector3(0, 0, 1).applyQuaternion(rot)
    this.skak = Math.max(0, this.skak - dt * 2.2)
    // Lite darr i hög fart och under nitro
    const s = this.skak * this.skak * 0.22 + Math.min(0.012, Math.max(0, Math.abs(fart) - 22) * 0.0006) + (nitro ? 0.012 : 0)
    const skaka = new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s)
    const malFov = (k.aspect < 0.9 ? 74 : 58) + Math.min(24, Math.abs(fart) * 0.48) + (nitro ? 11 : 0)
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
      mal = bilv + skillnad * 0.6
    } else if (fart < -2.5) mal = bilv + Math.PI
    this.riktning += vinkelskillnad(mal, this.riktning) * (1 - Math.exp(-dt * (fart < -2.5 ? 2.6 : 4.6)))

    const langt = this.lage === 'langt'
    // Rakt bakifrån, lågt och nära nog att bilen fyller nedre tredjedelen av bilden
    const onskat = m.langd / 2 + (langt ? 5.1 : 2.9) + Math.min(0.9, Math.abs(fart) * 0.02) + (nitro ? 0.5 : 0)
    const hojd = m.hojd + (langt ? 1.12 : 0.45) - Math.min(0.32, Math.abs(fart) * 0.008)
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
    this.blick.set(pos.x + Math.sin(this.riktning) * 3.2, pos.y + 1.05, pos.z + Math.cos(this.riktning) * 3.2)
    k.lookAt(this.blick)
    k.updateProjectionMatrix()
  }
}

export function vinkelskillnad(a: number, b: number) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}
