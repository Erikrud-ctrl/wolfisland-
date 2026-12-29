import * as THREE from 'three'
import { afterEach, expect, test } from 'vitest'
import { korPa, stallUpp, taNer, uppdateraFall, type Valtbar } from './valtbart'

const topp = new THREE.Vector3()
const skylt: Valtbar = { x: 10, y: 2, z: 5, r: 0.05, vikt: 20, visa: (m) => topp.set(10, 4.5, 5).applyMatrix4(m) }
const rak = new THREE.Quaternion()
const kor = (x: number, z: number, vx: number, vz: number) => korPa(new THREE.Vector3(x, 2, z), rak, new THREE.Vector3(vx, 0, vz), 1.7, 4.4)
afterEach(() => taNer([skylt]))

test('skylten faller i färdriktningen och ligger sedan still', () => {
  stallUpp([skylt])
  expect(kor(10, 3, 0, 8)).toBe(20)
  for (let i = 0; i < 120; i++) uppdateraFall(1 / 60)
  expect(topp.z).toBeGreaterThan(7.3)
  expect(topp.y).toBeLessThan(2.3)
  expect(topp.y).toBeGreaterThan(1.9)
  expect(kor(10, 3, 0, 8)).toBe(0)
})
test('en bil som passerar bredvid eller står still välter inget', () => {
  stallUpp([skylt])
  expect(kor(12, 5, 0, 8)).toBe(0)
  expect(kor(10, 5, 0, 0)).toBe(0)
})
test('borttagna saker kan inte välta', () => {
  stallUpp([skylt])
  taNer([skylt])
  expect(kor(10, 5, 0, 8)).toBe(0)
})
test('ett avlångt ställ tippar över sin långsida och hamnar inte under marken', () => {
  const hornen = [[-1.6, 0, -0.6], [1.6, 0, 0.6], [-1.6, 1, 0.6], [1.6, 1, -0.6]].map((p) => new THREE.Vector3(...p))
  let ny: THREE.Vector3[] = []
  const stall: Valtbar = { x: 0, y: 0, z: 0, r: 0.7, vikt: 90, kant: 0.6, tippar: 0, visa: (m) => (ny = hornen.map((h) => h.clone().applyMatrix4(m))) }
  stallUpp([stall])
  expect(korPa(new THREE.Vector3(-1.5, 0, 0), rak, new THREE.Vector3(8, 0, 1), 1.7, 4.4)).toBe(90)
  for (let i = 0; i < 120; i++) uppdateraFall(1 / 60)
  for (const h of ny) expect(h.y).toBeGreaterThan(-0.05)
  expect(Math.max(...ny.map((h) => h.y))).toBeLessThan(1.3)
})
