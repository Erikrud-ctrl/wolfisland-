import type RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { delat } from './delat'
import { DJUP, forsniva, iPolygon, triangulera, type Karta, type Ruta } from './karta'
import { dela, type Terrang } from './terrang'
import { berg } from './texturer'

/** Fallen: vattenytan följer den uppmätta nivån genom ravinen, med skum där den lutar. */
export function byggFors(ruta: Ruta, karta: Karta, T: Terrang, R: typeof RAPIER, varld: RAPIER.World, fast: RAPIER.RigidBody, grupp: THREE.Group, miljo: { tid: { value: number }; natt: { value: number } }) {
  const pos: number[] = []
  const skum: number[] = []
  const index: number[] = []
  const brytlinjer = karta.index.fors.map(([y]) => -y).sort((a, b) => a - b)
  const lutning = (z: number) => (forsniva(karta, z - 4) - forsniva(karta, z + 4)) / 8
  for (const v of ruta.vatten) {
    if (v.y !== undefined) continue
    const platt = triangulera([v.p], 0)
    for (let i = 0; i < platt.index.length; i += 3) {
      const tri = [0, 1, 2].map((k) => [platt.pos[platt.index[i + k] * 3], platt.pos[platt.index[i + k] * 3 + 2]] as [number, number])
      T.skar(tri, (bit) => {
        // Dela även där vattennivån byter lutning
        let rest = bit
        const ut = (p: [number, number][]) => {
          const s = pos.length / 3
          for (const [x, z] of p) {
            pos.push(x, forsniva(karta, z), z)
            skum.push(Math.min(1, lutning(z) * 5))
          }
          for (let k = 1; k + 1 < p.length; k++) index.push(s, s + k, s + k + 1)
        }
        for (const l of brytlinjer) {
          const [fore, efter] = dela(rest, 0, 1, l)
          if (fore.length) ut(fore)
          rest = efter
          if (!rest.length) break
        }
        if (rest.length) ut(rest)
      })
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('skum', new THREE.Float32BufferAttribute(skum, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  const m = new THREE.MeshStandardMaterial({ color: '#26393a', envMapIntensity: 0.6, roughness: 0.14 })
  m.onBeforeCompile = (s) => {
    s.uniforms.tid = miljo.tid
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float skum; varying float vSkum; varying vec3 vP; uniform float tid;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkum = skum; vP = position; transformed.y += skum * 0.22 * sin(position.x * 1.3 + tid * 5.0) * sin(position.z * 0.9 - tid * 7.0);')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vSkum; varying vec3 vP; uniform float tid;
        float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float br(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fl = tid * (2.0 + vSkum * 7.0);
        float n1 = br(vec2(vP.x * 0.9, vP.z * 0.35 - fl * 0.35)) * 0.55 + br(vec2(vP.x * 2.6, vP.z * 0.9 - fl * 0.9)) * 0.45;
        float vitt = smoothstep(0.98 - vSkum * 1.05, 1.15 - vSkum * 0.72, n1 + 0.08);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.92), vitt);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.85, vitt);')
      .replace('#include <normal_fragment_maps>', `
        vec2 gr = vec2(br(vP.xz * 1.4 + vec2(0.0, -fl * 0.5)) - 0.5, br(vP.xz * 1.4 + vec2(9.0, -fl * 0.5)) - 0.5) * 0.35;
        normal = normalize(normal + (viewMatrix * vec4(gr.x, 0.0, gr.y, 0.0)).xyz);`)
  }
  m.customProgramCacheKey = () => 'fors'
  const nat = new THREE.Mesh(g, delat('fors', () => m))
  nat.receiveShadow = true
  grupp.add(nat)
  if (ruta.kor) varld.createCollider(R.ColliderDesc.trimesh(new Float32Array(pos.map((p, i) => (i % 3 === 1 ? p - DJUP : p))), new Uint32Array(index)), fast)

  // Stenblock i forsen, tätast där det är brant
  const SIDA = karta.index.sida
  const [VAST, NORR] = karta.lage(ruta.i, ruta.j)
  let fro = 71 + ruta.i * 7 + ruta.j * 31 + 40
  const rnd = () => (fro = (fro * 16807) % 2147483647) / 2147483647
  const sten = new THREE.IcosahedronGeometry(1, 1)
  const sp = sten.getAttribute('position')
  for (let i = 0; i < sp.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(sp, i)
    const f = 0.8 + 0.28 * Math.sin(p.x * 3.1 + p.y * 2.3) * Math.cos(p.z * 2.7 - p.y) + 0.08 * Math.sin(p.x * 9 + p.z * 7)
    sp.setXYZ(i, p.x * f, p.y * f * 0.75, p.z * f)
  }
  sten.computeVertexNormals()
  const platser: THREE.Matrix4[] = []
  const ytor = ruta.vatten.filter((v) => v.y === undefined)
  for (let i = 0; i < 9000 && platser.length < 300; i++) {
    const x = VAST + rnd() * SIDA
    const z = NORR + rnd() * SIDA
    if (rnd() > lutning(z) * 7 + 0.03 || !ytor.some((v) => iPolygon(v.p, x, z))) continue
    const s = 0.5 + rnd() ** 3 * 2.6
    platser.push(new THREE.Matrix4().compose(new THREE.Vector3(x, forsniva(karta, z) - s * 0.25, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 0.6, rnd() * 6.3, rnd() * 0.6)), new THREE.Vector3(s * (0.8 + rnd() * 0.7), s, s)))
  }
  const block = new THREE.InstancedMesh(sten, delat('forssten', () => new THREE.MeshStandardMaterial({ map: berg(), color: '#8f8a84', roughness: 0.7 })), platser.length)
  platser.forEach((p, i) => block.setMatrixAt(i, p))
  block.castShadow = block.receiveShadow = true
  block.computeBoundingSphere()
  grupp.add(block)

  // Vattendimma vid de brantaste fallen
  const dpos: number[] = []
  const dfas: number[] = []
  for (let i = 0; i < 6000 && dfas.length < 130; i++) {
    const x = VAST + rnd() * SIDA
    const z = NORR + rnd() * SIDA
    if (lutning(z - 5) < 0.12 || !ytor.some((v) => iPolygon(v.p, x, z))) continue
    dpos.push(x, forsniva(karta, z) + 0.5, z)
    dfas.push(rnd())
  }
  const dg = new THREE.BufferGeometry()
  dg.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3))
  dg.setAttribute('fas', new THREE.Float32BufferAttribute(dfas, 1))
  const dimma = new THREE.Points(
    dg,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tid: miljo.tid, natt: miljo.natt },
      vertexShader: 'attribute float fas; uniform float tid; varying float vA; void main(){ float t = fract(tid * 0.16 + fas); vec3 p = position + vec3(sin(fas * 40.0) * 3.0 * t, t * 7.0, 2.5 * t); vA = sin(t * 3.1416); vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(420.0, (2.5 + t * 6.0) * projectionMatrix[1][1] * 420.0 / -m.z); gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float vA; uniform float natt; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(mix(vec3(0.9, 0.95, 1.0), vec3(0.2, 0.21, 0.26), natt), a * a * vA * 0.17); }',
    }),
  )
  dimma.frustumCulled = false
  grupp.add(dimma)

  return {
    uppdatera(_dt: number, kamera: THREE.Vector3) {
      dimma.visible = Math.hypot(kamera.x + 600, kamera.z - 200) < 700
    },
  }
}
