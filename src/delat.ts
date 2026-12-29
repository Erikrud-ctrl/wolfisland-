import * as THREE from 'three'

const skafferi = new Map<string, unknown>()

/**
 * Material, texturer och former som alla rutor använder görs bara en gång.
 * De märks så att de blir kvar när en ruta släpps.
 */
export function delat<T>(nyckel: string, gor: () => T): T {
  let v = skafferi.get(nyckel) as T | undefined
  if (v === undefined) {
    skafferi.set(nyckel, (v = gor()))
    const q = v as { isBufferGeometry?: boolean; isMaterial?: boolean; userData?: Record<string, unknown> }
    if (q.isBufferGeometry || q.isMaterial) q.userData!.delad = true
  }
  return v
}

/** Frigör allt i en grupp som inte är delat med andra rutor. */
export function slang(grupp: THREE.Object3D) {
  grupp.traverse((o) => {
    const n = o as THREE.Mesh
    if (!n.geometry) return
    if (!n.geometry.userData.delad) n.geometry.dispose()
    for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
      if (m.userData.delad) continue
      ;(m as THREE.MeshStandardMaterial).map?.dispose()
      m.dispose()
    }
    if ((n as THREE.InstancedMesh).isInstancedMesh) (n as THREE.InstancedMesh).dispose()
  })
  grupp.removeFromParent()
}
