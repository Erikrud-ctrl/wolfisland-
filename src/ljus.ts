import * as THREE from 'three'
import type { Terrang } from './terrang'

export type Tid = 'dag' | 'solnedgang' | 'kvall' | 'natt'

type Ton = [farg: string, styrka: number]

export interface Ljussattning {
  namn: string
  /** Klockslag i minuter */ klocka: number
  /** solens eller månens höjd och väderstreck i grader */ hojd: number
  vader: number
  farg: string
  styrka: number
  miljo: number
  exponering: number
  /** Himlens färg rakt upp, halvvägs, vid horisonten och mot solen */ himmel: [Ton, Ton, Ton, Ton]
  /** Molnens ljusa sida, mot solen och i skugga */ moln: [Ton, Ton, Ton]
  molnighet: number
  stjarnor: number
  dimma: string
  dimtathet: number
  /** 0 torr, 1 regnvåt */ vata: number
  /** andel av full styrka på tända fönster */ fonster: number
  /** Grundljus utan riktning */ fyllnad: number
  lampor: number
  stralkastare: number
  bloom: number
  /** Färgmättnad, kontrast och mörkare hörn i den färdiga bilden */ ton: [number, number, number]
}

export const TIDER: Record<Tid, Ljussattning> = {
  dag: {
    namn: 'Dag', klocka: 13 * 60 + 20, hojd: 38, vader: 148, farg: '#fff0d8', styrka: 4.3, miljo: 0.75, exponering: 1.02,
    himmel: [['#2f74d0', 0.72], ['#6fabe4', 0.9], ['#bcd6ea', 0.98], ['#e6e9e6', 1.05]], moln: [['#ffffff', 1.05], ['#fff7e8', 1.15], ['#a4b4c8', 0.95]], molnighet: 0.4, stjarnor: 0,
    dimma: '#b9d0e2', dimtathet: 0.0005, vata: 0, fonster: 0, fyllnad: 0.95, lampor: 0, stralkastare: 0, bloom: 0.05, ton: [0.98, 1.04, 0.22],
  },
  solnedgang: {
    namn: 'Solnedgång', klocka: 20 * 60 + 40, hojd: 9, vader: 258, farg: '#ffc088', styrka: 4.2, miljo: 0.8, exponering: 1.05,
    himmel: [['#3f70b8', 0.62], ['#94a6c8', 0.78], ['#e6bfa0', 0.95], ['#ffa958', 1.7]], moln: [['#ffd3ae', 1.05], ['#ffb066', 1.5], ['#8585a4', 0.75]], molnighet: 0.45, stjarnor: 0,
    dimma: '#cfae9c', dimtathet: 0.0007, vata: 0.12, fonster: 0.35, fyllnad: 0.95, lampor: 0, stralkastare: 0.5, bloom: 0.1, ton: [0.92, 1.04, 0.28],
  },
  kvall: {
    namn: 'Kväll', klocka: 21 * 60 + 50, hojd: 24, vader: 236, farg: '#8aa4f2', styrka: 0.55, miljo: 1.0, exponering: 1.38,
    himmel: [['#0b3f9c', 0.4], ['#1a63c4', 0.5], ['#4a88cc', 0.56], ['#f0a878', 0.72]], moln: [['#3f74b8', 0.46], ['#a88fa8', 0.6], ['#173a74', 0.4]], molnighet: 0.38, stjarnor: 0.15,
    dimma: '#2c5590', dimtathet: 0.0007, vata: 0.22, fonster: 1, fyllnad: 0.52, lampor: 1.35, stralkastare: 1, bloom: 0.12, ton: [0.86, 1.08, 0.34],
  },
  natt: {
    namn: 'Natt', klocka: 23 * 60 + 55, hojd: 40, vader: 200, farg: '#8fb0ff', styrka: 0.3, miljo: 0.95, exponering: 1.6,
    himmel: [['#081634', 0.16], ['#0f2654', 0.22], ['#1c3664', 0.27], ['#3c4c78', 0.3]], moln: [['#1c2e50', 0.2], ['#2a3a58', 0.24], ['#0a1426', 0.14]], molnighet: 0.42, stjarnor: 1,
    dimma: '#101d38', dimtathet: 0.0011, vata: 0.75, fonster: 0.9, fyllnad: 0.55, lampor: 1.1, stralkastare: 1, bloom: 0.2, ton: [1.12, 1.08, 0.42],
  },
}

const nollfarg = () => ({ value: new THREE.Color() })

/** Målad himmel: fyra toner från zenit till horisont, sken mot solen, moln och stjärnor. */
function himmelsmaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { h0: nollfarg(), h1: nollfarg(), h2: nollfarg(), h3: nollfarg(), m0: nollfarg(), m1: nollfarg(), m2: nollfarg(), sol: { value: new THREE.Vector3(1, 0, 0) }, moln: { value: 0.4 }, stjarnor: { value: 0 }, skiva: { value: 1 } },
    vertexShader: 'varying vec3 vR; void main(){ vR = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `
      varying vec3 vR; uniform vec3 h0, h1, h2, h3, m0, m1, m2, sol; uniform float moln, stjarnor, skiva;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float brus(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float lager(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * brus(p); p = mat2(1.6,1.2,-1.2,1.6) * p; a *= 0.5; } return s; }
      void main(){
        vec3 r = normalize(vR); float y = max(r.y, 0.0);
        vec2 rh = normalize(r.xz + 1e-5), sh = normalize(sol.xz + 1e-5);
        float mot = 0.5 + 0.5 * dot(rh, sh);
        vec3 c = mix(h1, h0, smoothstep(0.18, 0.85, y));
        c = mix(h2, c, smoothstep(0.0, 0.3, y));
        c = mix(c, h3, pow(mot, 5.0) * exp(-y * 7.0));
        float vid = max(dot(r, sol), 0.0);
        c += h3 * pow(vid, 60.0) * 0.35 * skiva;
        vec2 p = r.xz / (r.y + 0.16) * 1.15;
        float a = lager(p + vec2(3.1, 7.7)), b = lager(p * 1.02 + sh * 0.12 + vec2(3.1, 7.7));
        float k = smoothstep(0.62 - moln * 0.34, 0.86 - moln * 0.2, a) * smoothstep(0.015, 0.2, r.y);
        float ljus = clamp(0.5 + (a - b) * 5.0, 0.0, 1.0);
        vec3 mf = mix(m2, mix(m0, m1, pow(mot, 2.0)), ljus);
        c = mix(c, mf, k * 0.86);
        vec3 q = floor(r * 210.0); float s = step(0.9982, h(q.xy + q.z * 17.0));
        c += s * (1.0 - k) * stjarnor * (0.25 + 0.75 * h(q.yz)) * 0.5 * smoothstep(0.08, 0.35, r.y);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export class Ljus {
  readonly sol = new THREE.DirectionalLight('#fff', 1)
  private fyllnad = new THREE.HemisphereLight('#fff', '#fff', 0)
  readonly solrikt = new THREE.Vector3()
  nu: Ljussattning = TIDER.dag
  private himmel = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), himmelsmaterial())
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
    this.himmel.frustumCulled = false
    this.himmel.renderOrder = -1
    this.rackvidd = mobil ? 55 : 85
    this.sol.castShadow = true
    this.sol.shadow.mapSize.setScalar(mobil ? 1536 : 3072)
    const s = this.rackvidd
    Object.assign(this.sol.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: 520 })
    this.sol.shadow.bias = -0.0004
    this.sol.shadow.normalBias = 0.05
    this.sol.shadow.radius = 2
    scen.add(this.sol, this.sol.target, this.himmel, this.fyllnad)
    scen.fog = new THREE.FogExp2('#fff', 0.001)
  }

  satt(tid: Tid) {
    const l = (this.nu = TIDER[tid])
    this.solrikt.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - l.hojd), THREE.MathUtils.degToRad(l.vader))
    const u = this.himmel.material.uniforms
    l.himmel.forEach(([f, s], i) => (u[`h${i}`].value as THREE.Color).set(f).multiplyScalar(s * 1.25))
    l.moln.forEach(([f, s], i) => (u[`m${i}`].value as THREE.Color).set(f).multiplyScalar(s * 1.25))
    u.sol.value.copy(this.solrikt)
    u.moln.value = l.molnighet
    u.stjarnor.value = l.stjarnor

    // Himlen lyser upp staden. Under horisonten ligger en varm markton, som annars skulle bli himmelsblå.
    const s = new THREE.Scene()
    const pos = this.himmel.position.clone()
    this.himmel.position.set(0, 0, 0)
    const mark = new THREE.Mesh(new THREE.CircleGeometry(2000, 40).rotateX(-Math.PI / 2).translate(0, -8, 0), new THREE.MeshBasicMaterial({ color: l.lampor ? '#3d3026' : '#77706a', toneMapped: false }))
    s.add(this.himmel, mark)
    u.skiva.value = 0
    this.miljo?.dispose()
    this.miljo = this.pmrem.fromScene(s, 0, 1, 4000)
    u.skiva.value = 1
    this.himmel.position.copy(pos)
    this.scen.add(this.himmel)
    this.scen.environment = this.miljo.texture
    this.scen.environmentIntensity = l.miljo
    this.renderare.toneMappingExposure = l.exponering * (this.renderare.toneMapping === THREE.CustomToneMapping && !l.lampor ? 1.16 : 1)
    this.sol.color.set(l.farg)
    this.sol.intensity = l.styrka
    // Ett jämnt grundljus håller skuggsidorna läsbara även när solen har gått ned
    this.fyllnad.color.set(l.lampor ? '#8fb0e6' : '#ffffff')
    this.fyllnad.groundColor.set(l.lampor ? '#b99a78' : '#c9b8a4')
    this.fyllnad.intensity = l.fyllnad
    const f = this.scen.fog as THREE.FogExp2
    f.color.set(l.dimma).multiplyScalar(l.lampor ? 0.55 : 1)
    f.density = l.dimtathet
  }

  /** Skuggan följer kameran i hela steg, så att kanterna inte flimrar. */
  folj(k: THREE.Camera, mark: number) {
    const s = 4
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(k.quaternion).setY(0).normalize().multiplyScalar(this.rackvidd * 0.55).add(k.position)
    this.sol.target.position.set(Math.round(f.x / s) * s, Math.round(mark / s) * s, Math.round(f.z / s) * s)
    this.sol.position.copy(this.sol.target.position).addScaledVector(this.solrikt, 260)
    this.himmel.position.set(k.position.x, 0, k.position.z)
  }
}

const SPEGELKOD = `#include <lights_fragment_maps>
  #ifdef USE_CLEARCOAT
    if (spegelpa > 0.5) {
      vec3 sr = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
      clearcoatRadiance = min(textureLod(spegelkub, sr, 1.1).rgb, vec3(6.0));
      radiance = min(textureLod(spegelkub, sr, 3.6).rgb, vec3(4.0));
    }
  #endif`

// --- Gatlyktornas sken -------------------------------------------------------------

/** Så stort område runt bilen som gatljusets bild täcker, i meter */
const LAMPBREDD = 1500

/**
 * Över tusen gatlyktor är för många för riktiga ljuskällor. Deras sken målas i
 * stället i en bild över området runt bilen, som mark, hus, träd och bil läser av där de står.
 */
export const lampljus = {
  karta: { value: null as THREE.Texture | null },
  mark: { value: null as THREE.Texture | null },
  ram: { value: new THREE.Vector4(0, 0, 1, 1) },
  styrka: { value: 0 },
  /** Stadens samlade sken, som når även dit ingen lykta står */ grund: { value: 0.1 },
}

export class Lampkarta {
  private mal: THREE.WebGLRenderTarget
  private scen = new THREE.Scene()
  private kam = new THREE.OrthographicCamera(-LAMPBREDD / 2, LAMPBREDD / 2, LAMPBREDD / 2, -LAMPBREDD / 2, 0, 10)
  private nat: THREE.InstancedMesh | null = null
  private form = new THREE.PlaneGeometry(68, 68)
  private sken = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; void main(){ float d = length(vU); float a = d < 0.22 ? mix(0.82, 0.5, d / 0.22) : d < 0.55 ? mix(0.5, 0.13, (d - 0.22) / 0.33) : mix(0.13, 0.0, min(1.0, (d - 0.55) / 0.45)); gl_FragColor = vec4(vec3(a), 1.0); }',
  })
  private hojder = new Uint16Array(160 * 160)
  private x = Infinity
  private z = Infinity
  private renderare: THREE.WebGLRenderer

  constructor(renderare: THREE.WebGLRenderer, mobil: boolean) {
    this.renderare = renderare
    this.mal = new THREE.WebGLRenderTarget(mobil ? 1024 : 2048, mobil ? 1024 : 2048, { depthBuffer: false })
    lampljus.karta.value = this.mal.texture
    const m = new THREE.DataTexture(this.hojder, 160, 160, THREE.RedFormat, THREE.HalfFloatType)
    m.minFilter = m.magFilter = THREE.LinearFilter
    lampljus.mark.value = m
    this.kam.position.z = 5
  }

  /** Målar om när bilen har kommit en bit eller när rutor har tillkommit. */
  uppdatera(x: number, z: number, T: Terrang, lampor: () => [number, number][], nytt: boolean) {
    if (!nytt && Math.hypot(x - this.x, z - this.z) < 160) return
    this.x = x
    this.z = z
    const H = LAMPBREDD / 2
    lampljus.ram.value.set(x - H, z - H, LAMPBREDD, LAMPBREDD)
    const nara = lampor().filter(([a, b]) => Math.abs(a - x) < H + 34 && Math.abs(b - z) < H + 34)
    // Ute på landet är det mörkt mellan lyktorna, i staden aldrig riktigt
    const tatt = nara.filter(([a, b]) => Math.hypot(a - x, b - z) < 420).length
    lampljus.grund.value = 0.035 + 0.14 * Math.min(1, tatt / 110)
    this.nat?.dispose()
    this.scen.clear()
    this.nat = new THREE.InstancedMesh(this.form, this.sken, Math.max(1, nara.length))
    this.nat.count = nara.length
    this.nat.frustumCulled = false
    const m = new THREE.Matrix4()
    nara.forEach(([a, b], i) => this.nat!.setMatrixAt(i, m.makeTranslation(a - x, b - z, 0)))
    this.scen.add(this.nat)
    const r = this.renderare
    const forra = r.getRenderTarget()
    const farg = r.getClearColor(new THREE.Color())
    const alfa = r.getClearAlpha()
    r.setRenderTarget(this.mal)
    r.setClearColor(0x000000, 1)
    r.clear()
    r.render(this.scen, this.kam)
    r.setRenderTarget(forra)
    r.setClearColor(farg, alfa)
    for (let j = 0; j < 160; j++) for (let i = 0; i < 160; i++) this.hojder[j * 160 + i] = THREE.DataUtils.toHalfFloat(T.hojd(x - H + ((i + 0.5) / 160) * LAMPBREDD, z - H + ((j + 0.5) / 160) * LAMPBREDD))
    lampljus.mark.value!.needsUpdate = true
  }
}

/** Det som speglar sig i lack och glas: omgivningen filmad från bilen, en sida i taget. */
export const spegel = { kub: { value: null as THREE.CubeTexture | null }, pa: { value: 0 } }

export class Spegling {
  private mal = new THREE.WebGLCubeRenderTarget(192, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  private kam = new THREE.CubeCamera(0.4, 260, this.mal)
  private sida = 0
  private varv = 0
  private bild = 0

  constructor(renderare: THREE.WebGLRenderer) {
    this.kam.coordinateSystem = renderare.coordinateSystem
    this.kam.updateCoordinateSystem()
    spegel.kub.value = this.mal.texture
  }

  /** Allt behöver ritas om, till exempel när ljuset byts */
  om() {
    this.varv = 0
  }

  uppdatera(r: THREE.WebGLRenderer, scen: THREE.Scene, p: THREE.Vector3) {
    // Varannan bild räcker
    if (this.varv && ++this.bild % 2) return
    const forra = r.getRenderTarget()
    const skugga = r.shadowMap.autoUpdate
    r.shadowMap.autoUpdate = false
    spegel.pa.value = 0
    for (let i = this.varv ? 1 : 6; i > 0; i--) {
      this.kam.position.set(p.x, p.y + 0.95, p.z)
      this.kam.updateMatrixWorld()
      this.mal.texture.generateMipmaps = this.sida === 5
      r.setRenderTarget(this.mal, this.sida)
      r.clear()
      r.render(scen, this.kam.children[this.sida] as THREE.PerspectiveCamera)
      this.sida = (this.sida + 1) % 6
    }
    this.varv = 1
    spegel.pa.value = 1
    r.shadowMap.autoUpdate = skugga
    r.setRenderTarget(forra)
  }
}

/** Kopplar in gatlyktornas sken i ett material. */
export function medLampljus<M extends THREE.Material>(m: M): M {
  const forra = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    forra.call(m, s, r)
    Object.assign(s.uniforms, { lampkarta: lampljus.karta, lampmark: lampljus.mark, lampram: lampljus.ram, lampgrund: lampljus.grund, lampstyrka: lampljus.styrka, spegelkub: spegel.kub, spegelpa: spegel.pa })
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vLampP; uniform sampler2D lampkarta; uniform sampler2D lampmark; uniform vec4 lampram; uniform float lampstyrka; uniform float lampgrund; uniform samplerCube spegelkub; uniform float spegelpa;')
      .replace('#include <lights_fragment_maps>', SPEGELKOD)
      .replace(
        '#include <opaque_fragment>',
        `if (lampstyrka > 0.0) {
           vec2 lampuv = (vLampP.xz - lampram.xy) / lampram.zw;
           float over = vLampP.y - texture2D(lampmark, lampuv).r;
           vec3 nv = inverseTransformDirection(normal, viewMatrix);
           float innanfor = step(max(abs(lampuv.x - 0.5), abs(lampuv.y - 0.5)), 0.497);
           float sken = min(1.0, lampgrund + texture2D(lampkarta, lampuv).r * innanfor) * smoothstep(19.0, 4.0, over) * mix(0.62, 1.0, max(nv.y, 0.0));
           #ifdef USE_NORMALMAP
             // Ljuset kommer från närmaste lykta, så reliefen i ytan får en ljus och en mörk sida
             vec2 mot = vec2(texture2D(lampkarta, lampuv + vec2(3.0 / lampram.z, 0.0)).r, texture2D(lampkarta, lampuv + vec2(0.0, 3.0 / lampram.w)).r) - texture2D(lampkarta, lampuv).r;
             vec3 lyktrikt = normalize(vec3(mot.x * 14.0, 0.75, mot.y * 14.0) + 0.0001);
             vec3 slat = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
             sken *= clamp(1.0 + 1.5 * dot(nv - slat, lyktrikt), 0.35, 1.7);
             vec3 halv = normalize(lyktrikt - normalize(vLampP - cameraPosition));
             outgoingLight += vec3(1.0, 0.76, 0.5) * sken * lampstyrka * 0.35 * pow(max(dot(nv, halv), 0.0), 38.0) * (1.0 - roughnessFactor * 0.75);
           #endif
           #ifdef USE_CLEARCOAT
             // Blank lack: skenet kommer ovanifrån och lamporna speglar sig i plåten
             sken *= mix(0.3, 1.0, smoothstep(-0.25, 0.95, nv.y));
             vec3 rv = reflect(normalize(vLampP - cameraPosition), nv);
             float bl = smoothstep(0.80, 0.96, dot(rv, normalize(vec3(0.35, 0.8, 0.45)))) + 0.7 * smoothstep(0.86, 0.97, dot(rv, normalize(vec3(-0.6, 0.62, -0.3))));
             outgoingLight += vec3(1.0, 0.8, 0.56) * bl * min(sken, 0.8) * lampstyrka * 0.05;
           #endif
           outgoingLight += diffuseColor.rgb * vec3(1.0, 0.76, 0.5) * min(sken, 0.95) * lampstyrka * 1.15;
         }
         #include <opaque_fragment>
         #ifdef GLASRUTA
           gl_FragColor.a = clamp(opacity + max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) * 1.1, 0.0, 1.0);
         #endif`,
      )
  }
  const nyckel = m.customProgramCacheKey.bind(m)
  const id = forra.toString().length
  m.customProgramCacheKey = () => `${nyckel()}|lamp${id}|${m.uuid}`
  return m
}
