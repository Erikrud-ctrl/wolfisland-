import * as THREE from 'three'

/**
 * Lätta saker vid vägen som välter när bilen kör på dem: gatuskyltar, papperskorgar och cykelställ.
 * De har ingen fast kropp i fysiken, så bilen kan aldrig fastna mot dem.
 */
export interface Valtbar {
  x: number
  y: number
  z: number
  /** Ungefärlig radie vid marken, meter */
  r: number
  vikt: number
  /** Avstånd från mitten till kanten som saken tippar över */
  kant?: number
  /** Riktningen den helst tippar åt, för avlånga saker som cykelställ */
  tippar?: number
  /** Flyttar det som syns. Matrisen räknas från den upprättstående platsen. */
  visa: (m: THREE.Matrix4) => void
}
interface Fallande { sak: Valtbar; axel: THREE.Vector3; fot: THREE.Vector3; vinkel: number; takt: number }

const staende = new Set<Valtbar>()
const faller = new Set<Fallande>()
const LIGGER = Math.PI / 2 - 0.04

export function stallUpp(saker: Valtbar[]) {
  for (const s of saker) staende.add(s)
}
export function taNer(saker: Valtbar[]) {
  const bort = new Set(saker)
  for (const s of saker) staende.delete(s)
  for (const f of faller) if (bort.has(f.sak)) faller.delete(f)
}

/** Flyttar en sak i ett InstancedMesh. */
export function kopia(nat: THREE.InstancedMesh, i: number) {
  const bas = new THREE.Matrix4()
  nat.getMatrixAt(i, bas)
  const ny = new THREE.Matrix4()
  return (m: THREE.Matrix4) => {
    nat.setMatrixAt(i, ny.multiplyMatrices(m, bas))
    nat.instanceMatrix.needsUpdate = true
  }
}

/** Flyttar hörnen [fran, till) i ett hopslaget nät. */
export function horn(g: THREE.BufferGeometry, fran: number, till: number) {
  const p = g.getAttribute('position')
  const bas = Float32Array.from((p.array as Float32Array).subarray(fran * 3, till * 3))
  const v = new THREE.Vector3()
  return (m: THREE.Matrix4) => {
    for (let i = fran; i < till; i++) {
      v.fromArray(bas, (i - fran) * 3).applyMatrix4(m)
      p.setXYZ(i, v.x, v.y, v.z)
    }
    p.needsUpdate = true
  }
}

const inv = new THREE.Quaternion()
const d = new THREE.Vector3()

/** Välter det bilen kör på. Ger den sammanlagda vikten av det som träffades, 0 om inget. */
export function korPa(pos: THREE.Vector3, rot: THREE.Quaternion, hast: THREE.Vector3, bredd: number, langd: number) {
  const fart = Math.hypot(hast.x, hast.z)
  if (fart < 0.2) return 0
  let vikt = 0
  inv.copy(rot).invert()
  for (const s of staende) {
    if (Math.abs(s.x - pos.x) > 5 || Math.abs(s.z - pos.z) > 5) continue
    d.set(s.x - pos.x, s.y - pos.y, s.z - pos.z).applyQuaternion(inv)
    if (Math.abs(d.x) > bredd / 2 + s.r || Math.abs(d.z) > langd / 2 + s.r || Math.abs(d.y) > 1.5) continue
    staende.delete(s)
    // Faller åt det håll bilen är på väg
    let [ux, uz] = [hast.x / fart, hast.z / fart]
    if (s.tippar !== undefined) {
      const at = Math.sin(s.tippar) * ux + Math.cos(s.tippar) * uz < 0 ? -1 : 1
      ;[ux, uz] = [Math.sin(s.tippar) * at, Math.cos(s.tippar) * at]
    }
    const kant = s.kant ?? 0
    faller.add({ sak: s, axel: new THREE.Vector3(uz, 0, -ux), fot: new THREE.Vector3(s.x + ux * kant, s.y, s.z + uz * kant), vinkel: 0, takt: Math.min(14, 1.2 + fart / 0.7) })
    vikt += s.vikt
  }
  return vikt
}

const m = new THREE.Matrix4()
const flytt = new THREE.Matrix4()
export function uppdateraFall(dt: number) {
  for (const f of faller) {
    f.takt += 7 * Math.sin(f.vinkel) * dt
    f.vinkel = Math.min(LIGGER, f.vinkel + f.takt * dt)
    const { x, y, z } = f.fot
    m.makeTranslation(x, y, z).multiply(flytt.makeRotationAxis(f.axel, f.vinkel)).multiply(flytt.makeTranslation(-x, -y, -z))
    f.sak.visa(m)
    if (f.vinkel >= LIGGER) faller.delete(f)
  }
}
