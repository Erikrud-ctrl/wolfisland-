import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import type { Karta } from './karta'
import type { Terrang } from './terrang'

export type Tid = 'dag' | 'kvall' | 'natt'

export interface Ljussattning {
  namn: string
  /** solens eller månens höjd och väderstreck i grader */ hojd: number
  vader: number
  farg: string
  styrka: number
  miljo: number
  exponering: number
  dimma: string
  dimtathet: number
  /** 0 torr, 1 regnvåt */ vata: number
  /** andel av full styrka på tända fönster */ fonster: number
  lampor: number
  stralkastare: number
  bloom: number
  natthimmel: number
}

export const TIDER: Record<Tid, Ljussattning> = {
  dag: { namn: 'Dag', hojd: 28, vader: 148, farg: '#ffe2b8', styrka: 8.5, miljo: 0.6, exponering: 0.36, dimma: '#c9d6df', dimtathet: 0.0006, vata: 0, fonster: 0, lampor: 0, stralkastare: 0, bloom: 0, natthimmel: 0 },
  kvall: { namn: 'Kväll', hojd: 1.6, vader: 262, farg: '#ff9a55', styrka: 1.5, miljo: 1.0, exponering: 0.62, dimma: '#5a5668', dimtathet: 0.0011, vata: 0.9, fonster: 1.05, lampor: 1, stralkastare: 1, bloom: 0.42, natthimmel: 0.55 },
  natt: { namn: 'Natt', hojd: 38, vader: 200, farg: '#8fa8d8', styrka: 0.5, miljo: 0.75, exponering: 0.8, dimma: '#10151f', dimtathet: 0.0016, vata: 1, fonster: 0.75, lampor: 1.15, stralkastare: 1, bloom: 0.5, natthimmel: 1 },
}

/** Himmel med skymning och stjärnor, som blandas över den vanliga himlen. */
function natthimmel() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { natt: { value: 1 }, sol: { value: new THREE.Vector3(1, 0, 0) } },
    vertexShader: 'varying vec3 vR; void main(){ vR = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vR; uniform float natt; uniform vec3 sol;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float brus(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(vec3(i,0.)), h(vec3(i+vec2(1,0),0.)), f.x), mix(h(vec3(i+vec2(0,1),0.)), h(vec3(i+vec2(1,1),0.)), f.x), f.y); }
      void main(){
        vec3 r = normalize(vR); float y = max(r.y, 0.0);
        float mot = 0.5 + 0.5 * dot(normalize(r.xz + 1e-4), normalize(sol.xz));
        // Kväll: varmt band vid horisonten där solen gått ned, djupblått uppåt
        vec3 kvall = mix(vec3(0.22,0.16,0.21), vec3(1.15,0.42,0.16), pow(mot, 3.0));
        kvall = mix(kvall, vec3(0.19,0.16,0.30), smoothstep(0.0, 0.22, y));
        kvall = mix(kvall, vec3(0.05,0.10,0.26), smoothstep(0.12, 0.65, y));
        vec3 nat = mix(vec3(0.075,0.068,0.075), vec3(0.012,0.02,0.045), smoothstep(0.0, 0.45, y));
        vec3 c = mix(kvall, nat, step(0.9, natt));
        vec2 p = r.xz / (r.y + 0.12) * 1.6;
        float m = brus(p) * 0.5 + brus(p * 2.3) * 0.3 + brus(p * 5.1) * 0.2;
        float moln = smoothstep(0.48, 0.78, m) * smoothstep(0.0, 0.12, r.y);
        c = mix(c, mix(mix(vec3(0.13,0.12,0.2), vec3(1.0,0.34,0.22), pow(mot, 2.0) * (1.0 - smoothstep(0.1, 0.6, y))), vec3(0.03,0.032,0.042), step(0.9, natt)), moln * 0.75);
        vec3 q = floor(r * 190.0); float s = step(0.9975, h(q));
        c += s * (1.0 - moln) * step(0.9, natt) * h(q + 3.0) * 0.6 * smoothstep(0.05, 0.3, r.y);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export class Ljus {
  readonly sol = new THREE.DirectionalLight('#fff', 1)
  readonly solrikt = new THREE.Vector3()
  nu: Ljussattning = TIDER.dag
  private himmel = new Sky()
  private natt = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), natthimmel())
  private pmrem: THREE.PMREMGenerator
  private miljo?: THREE.WebGLRenderTarget
  private scen: THREE.Scene
  private renderare: THREE.WebGLRenderer
  private rackvidd: number

  constructor(scen: THREE.Scene, renderare: THREE.WebGLRenderer, mobil: boolean) {
    this.scen = scen
    this.renderare = renderare
    this.pmrem = new THREE.PMREMGenerator(renderare)
    this.himmel.scale.setScalar(2900)
    this.natt.scale.setScalar(2900)
    this.natt.frustumCulled = false
    this.natt.renderOrder = -1
    this.rackvidd = mobil ? 55 : 85
    this.sol.castShadow = true
    this.sol.shadow.mapSize.setScalar(mobil ? 1536 : 3072)
    const s = this.rackvidd
    Object.assign(this.sol.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: 520 })
    this.sol.shadow.bias = -0.0004
    this.sol.shadow.normalBias = 0.05
    scen.add(this.sol, this.sol.target, this.himmel, this.natt)
    scen.fog = new THREE.FogExp2('#fff', 0.001)
  }

  satt(tid: Tid) {
    const l = (this.nu = TIDER[tid])
    this.solrikt.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - l.hojd), THREE.MathUtils.degToRad(l.vader))
    const u = this.himmel.material.uniforms
    u.rayleigh.value = 1.5
    u.mieCoefficient.value = 0.007
    u.mieDirectionalG.value = 0.82
    u.sunPosition.value.copy(this.solrikt)
    const nm = this.natt.material
    nm.uniforms.natt.value = l.natthimmel
    nm.uniforms.sol.value.copy(this.solrikt)
    this.himmel.visible = l.natthimmel === 0
    this.natt.visible = !this.himmel.visible

    const s = new THREE.Scene()
    const [h, n] = [this.himmel, this.natt]
    const [hp, np] = [h.position.clone(), n.position.clone()]
    h.position.set(0, 0, 0)
    n.position.set(0, 0, 0)
    s.add(h, n)
    u.showSunDisc.value = 0 // solskivan ger annars vita prickar i speglingarna
    this.miljo?.dispose()
    this.miljo = this.pmrem.fromScene(s, 0, 1, 4000)
    u.showSunDisc.value = 1
    h.position.copy(hp)
    n.position.copy(np)
    this.scen.add(h, n)
    this.scen.environment = this.miljo.texture
    this.scen.environmentIntensity = l.miljo
    this.renderare.toneMappingExposure = l.exponering
    this.sol.color.set(l.farg)
    this.sol.intensity = l.styrka
    const f = this.scen.fog as THREE.FogExp2
    f.color.set(l.dimma)
    f.density = l.dimtathet
    // Lågt stående sol ger extremt långa skuggor. Ljuset lyfts något för skuggornas skull.
    if (l.hojd < 9) this.solrikt.setFromSphericalCoords(1, THREE.MathUtils.degToRad(81), THREE.MathUtils.degToRad(l.vader))
  }

  /** Skuggan följer kameran i hela steg, så att kanterna inte flimrar. */
  folj(k: THREE.Camera, mark: number) {
    const s = 4
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(k.quaternion).setY(0).normalize().multiplyScalar(this.rackvidd * 0.55).add(k.position)
    this.sol.target.position.set(Math.round(f.x / s) * s, Math.round(mark / s) * s, Math.round(f.z / s) * s)
    this.sol.position.copy(this.sol.target.position).addScaledVector(this.solrikt, 260)
    this.himmel.position.set(k.position.x, 0, k.position.z)
    this.natt.position.set(k.position.x, 0, k.position.z)
  }
}

// --- Gatlyktornas sken -------------------------------------------------------------

/**
 * Över tusen gatlyktor är för många för riktiga ljuskällor. Deras sken målas i
 * stället i en bild över staden, som mark, hus, träd och bil läser av där de står.
 */
export const lampljus = {
  karta: { value: null as THREE.Texture | null },
  mark: { value: null as THREE.Texture | null },
  ram: { value: new THREE.Vector4() },
  styrka: { value: 0 },
}

export function byggLampkarta(karta: Karta, T: Terrang, extra: [number, number][]) {
  const [x0, y0, x1, y1] = karta.ram
  const marg = 60
  const [vx, vz, bx, bz] = [x0 - marg, -y1 - marg, x1 - x0 + marg * 2, y1 - y0 + marg * 2]
  lampljus.ram.value.set(vx, vz, bx, bz)
  const c = document.createElement('canvas')
  c.width = c.height = 2048
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 2048, 2048)
  g.globalCompositeOperation = 'lighter'
  const lampor: [number, number][] = [...karta.lyktor.map(([x, y, v]): [number, number] => [x / 100 + Math.cos(v) * 1.1, -y / 100 - Math.sin(v) * 1.1]), ...extra]
  for (const [x, z] of lampor) {
    const px = ((x - vx) / bx) * 2048
    const pz = ((z - vz) / bz) * 2048
    const rad = (17 / bx) * 2048
    const gr = g.createRadialGradient(px, pz, 0, px, pz, rad)
    gr.addColorStop(0, 'rgba(255,255,255,.82)')
    gr.addColorStop(0.22, 'rgba(255,255,255,.5)')
    gr.addColorStop(0.55, 'rgba(255,255,255,.13)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr
    g.fillRect(px - rad, pz - rad, rad * 2, rad * 2)
  }
  const t = new THREE.CanvasTexture(c)
  t.flipY = false
  lampljus.karta.value = t
  const n = 160
  const d = new Uint16Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = THREE.DataUtils.toHalfFloat(T.hojd(vx + ((i + 0.5) / n) * bx, vz + ((j + 0.5) / n) * bz))
  const m = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType)
  m.minFilter = m.magFilter = THREE.LinearFilter
  m.needsUpdate = true
  lampljus.mark.value = m
}

/** Kopplar in gatlyktornas sken i ett material. */
export function medLampljus<M extends THREE.Material>(m: M): M {
  const forra = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    forra.call(m, s, r)
    Object.assign(s.uniforms, { lampkarta: lampljus.karta, lampmark: lampljus.mark, lampram: lampljus.ram, lampstyrka: lampljus.styrka })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampP;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       vec4 lampP = vec4(transformed, 1.0);
       #ifdef USE_INSTANCING
         lampP = instanceMatrix * lampP;
       #endif
       vLampP = (modelMatrix * lampP).xyz;`,
    )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLampP; uniform sampler2D lampkarta; uniform sampler2D lampmark; uniform vec4 lampram; uniform float lampstyrka;')
      .replace(
        '#include <opaque_fragment>',
        `if (lampstyrka > 0.0) {
           vec2 lampuv = (vLampP.xz - lampram.xy) / lampram.zw;
           float over = vLampP.y - texture2D(lampmark, lampuv).r;
           vec3 nv = inverseTransformDirection(normal, viewMatrix);
           float sken = texture2D(lampkarta, lampuv).r * smoothstep(10.0, 3.0, over) * mix(0.55, 1.0, max(nv.y, 0.0));
           outgoingLight += diffuseColor.rgb * vec3(1.0, 0.66, 0.36) * sken * lampstyrka * 2.6;
         }
         #include <opaque_fragment>`,
      )
  }
  const nyckel = m.customProgramCacheKey.bind(m)
  const id = forra.toString().length
  m.customProgramCacheKey = () => `${nyckel()}|lamp${id}|${m.uuid}`
  return m
}
