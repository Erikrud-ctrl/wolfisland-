import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js'

const HORN = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/**
 * Mörkar vinklar och springor där ljuset har svårt att nå: under bilar, vid husens fot
 * och under listerna. Räknas ur bildens djup, i halv upplösning.
 */
export class Narskugga extends Pass {
  private mal = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false })
  private kamera: THREE.PerspectiveCamera
  private djup = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { tDjup: { value: null }, matt: { value: new THREE.Vector2() }, inv: { value: new THREE.Matrix4() }, skala: { value: 1 } },
    vertexShader: HORN,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDjup; uniform vec2 matt; uniform mat4 inv; uniform float skala;
      vec3 plats(vec2 u) { vec4 p = inv * vec4(vec3(u, texture2D(tDjup, u).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main() {
        vec3 p = plats(vUv);
        float bort = -p.z;
        if (bort > 140.0) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
        vec2 e = 1.0 / matt;
        vec3 h = plats(vUv + vec2(e.x, 0.0)) - p, v0 = p - plats(vUv - vec2(e.x, 0.0));
        vec3 u = plats(vUv + vec2(0.0, e.y)) - p, n0 = p - plats(vUv - vec2(0.0, e.y));
        vec3 n = normalize(cross(abs(h.z) < abs(v0.z) ? h : v0, abs(u.z) < abs(n0.z) ? u : n0));
        float brus = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float R = mix(0.75, 2.4, smoothstep(8.0, 60.0, bort));
        float rad = min(R * skala / bort, 0.16);
        float s = 0.0;
        for (int i = 0; i < 14; i++) {
          float t = (float(i) + brus) / 14.0;
          float a = 6.2831853 * (brus + float(i) * 0.381966);
          vec3 d = plats(vUv + vec2(cos(a), sin(a) * matt.x / matt.y) * rad * t) - p;
          float l = dot(d, d);
          s += max(0.0, dot(d, n) - 0.0045 * bort - 0.02) / (l + 0.02) * smoothstep(R * R * 1.6, 0.0, l);
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - s * R * 0.17, 0.0, 1.0)), 1.0);
      }`,
  })
  private ihop = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { tDiffuse: { value: null }, tSkugga: { value: null }, matt: this.djup.uniforms.matt },
    vertexShader: HORN,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform sampler2D tSkugga; uniform vec2 matt;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        float s = 0.0;
        for (int i = -2; i < 2; i++) for (int j = -2; j < 2; j++) s += texture2D(tSkugga, vUv + (vec2(i, j) + 0.5) / matt).r;
        s /= 16.0;
        // Det som lyser själv ska inte mörkas
        s = mix(s, 1.0, smoothstep(0.8, 1.6, max(c.r, max(c.g, c.b))));
        gl_FragColor = vec4(c.rgb * mix(vec3(1.0), vec3(s, s * 0.985 + 0.01, s * 0.96 + 0.025), 0.9), c.a);
      }`,
  })
  private duk = new FullScreenQuad()

  constructor(kamera: THREE.PerspectiveCamera) {
    super()
    this.kamera = kamera
  }

  setSize(b: number, h: number) {
    this.mal.setSize(Math.ceil(b / 2), Math.ceil(h / 2))
    this.djup.uniforms.matt.value.set(this.mal.width, this.mal.height)
  }

  render(r: THREE.WebGLRenderer, ut: THREE.WebGLRenderTarget, inn: THREE.WebGLRenderTarget) {
    const u = this.djup.uniforms
    u.tDjup.value = inn.depthTexture
    u.inv.value.copy(this.kamera.projectionMatrixInverse)
    u.skala.value = this.kamera.projectionMatrix.elements[0] / 2
    this.duk.material = this.djup
    r.setRenderTarget(this.mal)
    this.duk.render(r)
    this.ihop.uniforms.tDiffuse.value = inn.texture
    this.ihop.uniforms.tSkugga.value = this.mal.texture
    this.duk.material = this.ihop
    r.setRenderTarget(this.renderToScreen ? null : ut)
    this.duk.render(r)
  }
}
