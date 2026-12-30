import * as THREE from 'three'
import type { Fjarran, Karta } from './karta'
import { heltal16 } from './terrang'

/** gräs, åker, tätort, skog, vatten */
const FARG = ['#66743c', '#b89f68', '#6b6a55', '#2b3d20', '#2f5a7c'].map((f) => new THREE.Color(f))

/**
 * Landskapet på håll med verkliga höjder: Hunneberg, Halleberg, älven och skogarna.
 * Där en ruta är byggd skärs det bort, så att det bara syns bortom de detaljerade delarna.
 */
export function byggFjarran(karta: Karta, f: Fjarran) {
  const grupp = new THREE.Group()
  const { x0, y0, sida, rutor } = karta.index
  const i0 = Math.min(...rutor.map((r) => r[0]))
  const j0 = Math.min(...rutor.map((r) => r[1]))
  const nx = Math.max(...rutor.map((r) => r[0])) - i0 + 1
  const ny = Math.max(...rutor.map((r) => r[1])) - j0 + 1
  const mask = new Uint8Array(nx * ny)
  const maskbild = new THREE.DataTexture(mask, nx, ny, THREE.RedFormat)
  maskbild.unpackAlignment = 1
  maskbild.minFilter = maskbild.magFilter = THREE.NearestFilter
  maskbild.needsUpdate = true
  const ram = new THREE.Vector4(x0 + i0 * sida, y0 + j0 * sida, nx * sida, ny * sida)

  const z = heltal16(f.z)
  const sort = Uint8Array.from(atob(f.sort), (c) => c.charCodeAt(0))
  const hojd = (i: number, j: number) => z[Math.max(0, Math.min(f.ny - 1, j)) * f.nx + Math.max(0, Math.min(f.nx - 1, i))] / 10
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.8 })
  m.onBeforeCompile = (s) => {
    s.uniforms.fmask = { value: maskbild }
    s.uniforms.fram = { value: ram }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vF; uniform sampler2D fmask; uniform vec4 fram;\nfloat fh(vec2 p){ return fract(sin(dot(mod(p, 97.0), vec2(12.9898, 78.233))) * 43758.5453); }\nfloat fb(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(fh(i), fh(i+vec2(1,0)), f.x), mix(fh(i+vec2(0,1)), fh(i+vec2(1,1)), f.x), f.y); }')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        vec2 fuv = (vec2(vF.x, -vF.z) - fram.xy) / fram.zw;
        vec2 fk = 40.0 / fram.zw;
        // Landskapet går fyrtio meter in under en byggd ruta som saknar granne, så att det aldrig blir ett hål
        if (fuv.x > 0.0 && fuv.y > 0.0 && fuv.x < 1.0 && fuv.y < 1.0 && min(min(texture2D(fmask, fuv + fk).r, texture2D(fmask, fuv - fk).r), min(texture2D(fmask, fuv + vec2(fk.x, -fk.y)).r, texture2D(fmask, fuv + vec2(-fk.x, fk.y)).r)) > 0.5) discard;`)
      // Dungar och trädkronor syns som ljusare och mörkare fläckar; branta sidor är berg
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= 0.62 + 0.42 * fb(vF.xz * 0.09) + 0.34 * fb(vF.xz * 0.021);
        vec3 fn = normalize(cross(dFdx(vF), dFdy(vF)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.18, 0.165) * (0.6 + 0.8 * fb(vec2((vF.x + vF.z) * 0.14, vF.y * 0.05))), smoothstep(0.93, 0.8, abs(fn.y)));`)
  }
  m.customProgramCacheKey = () => 'fjarran'
  const BIT = 30
  const ljus: number[] = []
  for (let bj = 0; bj < f.ny - 1; bj += BIT)
    for (let bi = 0; bi < f.nx - 1; bi += BIT) {
      const pos: number[] = []
      const farg: number[] = []
      const nor: number[] = []
      const index: number[] = []
      const [w, h] = [Math.min(BIT, f.nx - 1 - bi) + 1, Math.min(BIT, f.ny - 1 - bj) + 1]
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const [a, b] = [bi + i, bj + j]
          const s = sort[b * f.nx + a]
          const x = f.x0 + a * f.steg
          const y = f.y0 + b * f.steg
          pos.push(x, hojd(a, b) - (s === 4 ? 0.5 : 1), -y)
          const c = FARG[s] ?? FARG[0]
          farg.push(c.r, c.g, c.b)
          const n = new THREE.Vector3(hojd(a - 1, b) - hojd(a + 1, b), 2 * f.steg, hojd(a, b + 1) - hojd(a, b - 1)).normalize()
          nor.push(n.x, n.y, n.z)
          if (s === 2) for (let k = 0; k < 3; k++) ljus.push(x + ((a * 37 + k * 61) % 97) - 48, hojd(a, b) + 6, -y + ((b * 53 + k * 29) % 97) - 48)
          if (i && j) {
            const k = j * w + i
            index.push(k - w - 1, k - w, k, k - w - 1, k, k - 1)
          }
        }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(farg, 3))
      g.setIndex(index)
      const n = new THREE.Mesh(g, m)
      n.matrixAutoUpdate = false
      grupp.add(n)
    }

  // Ljus från samhällen på håll
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(ljus, 3))
  const styrka = { value: 0 }
  const lampor = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { styrka },
    vertexShader: 'varying float vA; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.0); float d = -m.z; vA = smoothstep(700.0, 1100.0, d) * smoothstep(9000.0, 2500.0, d); gl_PointSize = clamp(3200.0 / d, 1.4, 3.0); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying float vA; uniform float styrka; void main(){ gl_FragColor = vec4(vec3(1.0, 0.72, 0.42) * vA * styrka * 0.8, 1.0); }',
  }))
  lampor.frustumCulled = false
  grupp.add(lampor)

  return {
    grupp,
    /** Visar eller döljer landskapet där en ruta ligger */
    ruta(i: number, j: number, byggd: boolean) {
      mask[(j - j0) * nx + i - i0] = byggd ? 255 : 0
      maskbild.needsUpdate = true
    },
    ljussatt(lampstyrka: number) {
      styrka.value = lampstyrka
      lampor.visible = lampstyrka > 0
    },
  }
}
