import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Bilmodell } from './bilar'
import { medLampljus } from './ljus'
import { Plat, halvplan, klipp, type V6 } from './plat'
import { skylt } from './texturer'

export interface Bilvisning {
  grupp: THREE.Group
  /** Hjul i ordningen vänster fram, höger fram, vänster bak, höger bak */
  hjul: THREE.Group[]
  broms?: THREE.Material
  lack: THREE.MeshPhysicalMaterial
  ljus(tant: boolean, bromsar: boolean, backar: boolean): void
  slang(): void
  /** Finns bara på bilar som måste hämtas */ klar?: Promise<boolean>
}

type P2 = [number, number]
const ATLAS = 2048
const PX = 380

function duk(b: number, h: number, bak = '#fff') {
  const c = document.createElement('canvas')
  c.width = b
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = bak
  g.fillRect(0, 0, b, h)
  return { c, g }
}
const textur = (c: HTMLCanvasElement, farg = true) => {
  const t = new THREE.CanvasTexture(c)
  if (farg) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Skarvar i plåten: dörrar, huv, baklucka och tanklucka. Sida, ovansida, front och akter har var sin yta i bilden. */
function skarvar(m: Bilmodell, midja: number) {
  const { c, g } = duk(ATLAS, ATLAS)
  g.lineJoin = 'round'
  const drag = (p: P2[], till: (q: P2) => P2, slut = false) => {
    for (const [bredd, farg, dx] of [[7, 'rgba(255,255,255,.7)', 1.6], [5.4, 'rgba(0,0,0,.38)', 0], [2.7, '#030303', 0]] as const) {
      g.strokeStyle = farg
      g.lineWidth = bredd
      g.beginPath()
      p.forEach((q, i) => {
        const [x, y] = till(q)
        g[i ? 'lineTo' : 'moveTo'](x + dx, y + dx)
      })
      if (slut) g.closePath()
      g.stroke()
    }
  }
  const sida = ([s, y]: P2): P2 => [s * PX, (2.3 - y) * PX]
  const ovan = ([s, w]: P2): P2 => [s * PX, 880 + w * PX]
  const fram = ([w, y]: P2): P2 => [w * PX, 1270 + (2 - y) * PX]
  const bak = ([w, y]: P2): P2 => [500 + w * PX, 1270 + (2 - y) * PX]
  const rh = m.hjulradie + 0.055
  const bakaxel = m.overhang + m.hjulbas
  const topp = m.hojd + 0.1
  const botten = m.markfri + 0.11
  // Dörrar. Den bakre följer hjulbågen.
  const d = dorrlagen(m)
  for (let i = 0; i + 1 < d.length; i++) {
    const [a, b] = [d[i], d[i + 1]]
    const kurva: P2[] = [[a, topp], [a, midja], [a - 0.02, midja - 0.3], [a, botten], [b, botten]]
    if (b > bakaxel - rh - 0.12) {
      const s = kurva.pop()!
      kurva.push([bakaxel - rh - 0.13, botten], [bakaxel - rh - 0.1, m.hjulradie + 0.12], [bakaxel - rh * 0.72, m.hjulradie + rh * 0.86], [s[0], midja - 0.12])
    }
    kurva.push([b, midja], [b, topp])
    drag(kurva, sida)
  }
  if (m.id === 'skapbil') {
    drag([[2.35, 0.42], [2.35, 2.05], [3.65, 2.05], [3.65, 0.42]], sida, true)
    drag([[3.65, 1.25], [5.05, 1.25]], sida)
  }
  // Tanklucka
  const ts = Math.min(m.langd - 0.5, bakaxel + 0.12)
  const ty = midja - 0.17
  if (!m.flak) drag([[ts - 0.075, ty - 0.07], [ts + 0.075, ty - 0.07], [ts + 0.075, ty + 0.07], [ts - 0.075, ty + 0.07]], sida, true)
  // Huv
  const h0 = m.hytt[0][0] - 0.03
  const hb = m.bredd / 2 - 0.12
  drag([[0.2, hb * 0.82], [0.55, hb], [h0, hb * 1.02]], ovan)
  drag([[h0, 0], [h0 + 0.02, hb * 0.6], [h0 + 0.05, hb * 1.02]], ovan)
  drag([[0, m.framljus.y + m.framljus.h * 0.62], [hb * 0.85, m.framljus.y + m.framljus.h * 0.62]], fram)
  // Baklucka
  const kombi = m.hytt.at(-1)![0] > m.langd - 0.35
  const yL = m.markfri + (kombi ? 0.3 : 0.38)
  const wl = m.bredd / 2 - 0.13
  if (m.flak) drag([[0, midja + 0.1], [wl, midja + 0.1], [wl, 0.66], [0, 0.66]], bak)
  else if (m.id === 'skapbil') {
    drag([[0.004, 0.45], [0.004, 2.1]], bak)
    drag([[0.8, 0.45], [0.8, 2.05], [0, 2.05]], bak)
    drag([[0, 0.45], [0.8, 0.45]], bak)
  } else {
    drag([[0, yL], [wl * 0.86, yL], [wl, yL + 0.1], [wl, topp]], bak)
    if (!kombi) {
      const s0 = m.hytt.at(-1)![0] + 0.03
      drag([[s0, 0], [s0, wl], [m.langd, wl]], ovan)
    } else drag([[m.hytt.at(-3)![0] + 0.12, 0], [m.hytt.at(-3)![0] + 0.12, 0.9]], ovan)
  }
  return textur(c)
}

/** Dörrarnas kanter i längdled. */
function dorrlagen(m: Bilmodell): number[] {
  const f = m.rutor[0][0][0] - 0.13
  if (m.id === 'skapbil' || m.id === 'sport') return [f, m.id === 'sport' ? 2.92 : 2.24]
  const mitt = m.rutor[0].at(-1)![0] + 0.04
  if (m.id === 'kantig' || m.id === 'smabil') return [f, mitt]
  return [f, mitt, Math.min(m.rutor[1].at(-1)![0] + 0.02, m.overhang + m.hjulbas + 0.02)]
}

function framlykta(retro: boolean) {
  const { c, g } = duk(512, 256, retro ? '#c9ced1' : '#0d0f11')
  const e = duk(512, 256, '#000')
  const lampa = (x: number, y: number, r: number) => {
    const s = g.createRadialGradient(x, y, 0, x, y, r)
    for (const [t, f] of [[0, '#ffffff'], [0.35, '#b9c4cc'], [0.6, '#515a61'], [0.78, '#e8edf0'], [0.9, '#7c868d'], [1, '#15181a']] as const) s.addColorStop(t, f)
    g.fillStyle = s
    g.beginPath()
    g.arc(x, y, r, 0, 7)
    g.fill()
    const q = e.g.createRadialGradient(x, y, 0, x, y, r * 0.95)
    q.addColorStop(0, '#fff')
    q.addColorStop(0.45, '#fff')
    q.addColorStop(1, '#201c16')
    e.g.fillStyle = q
    e.g.beginPath()
    e.g.arc(x, y, r * 0.95, 0, 7)
    e.g.fill()
  }
  if (retro) {
    lampa(180, 128, 120)
    // Räfflat glas och orange blinkers ytterst
    for (let x = 0; x < 390; x += 11) {
      g.fillStyle = x % 22 ? 'rgba(255,255,255,.28)' : 'rgba(30,36,40,.24)'
      g.fillRect(x, 0, 5, 256)
    }
    g.fillStyle = 'rgba(40,46,50,.4)'
    for (let y = 60; y < 256; y += 66) g.fillRect(0, y, 390, 3)
    g.fillStyle = '#d2670c'
    g.fillRect(400, 0, 112, 256)
    g.fillStyle = 'rgba(255,190,90,.5)'
    for (let y = 0; y < 256; y += 16) g.fillRect(400, y, 112, 6)
    g.strokeStyle = '#16181a'
    g.lineWidth = 12
    g.strokeRect(0, 0, 512, 256)
    g.fillRect(392, 0, 8, 256)
  } else {
    const s = g.createLinearGradient(0, 0, 0, 256)
    s.addColorStop(0, '#24282c')
    s.addColorStop(1, '#0a0b0d')
    g.fillStyle = s
    g.fillRect(0, 0, 512, 256)
    g.strokeStyle = 'rgba(190,200,208,.4)'
    g.lineWidth = 3
    for (const y of [70, 190]) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(512, y - 20)
      g.stroke()
    }
    lampa(170, 140, 74)
    lampa(345, 128, 74)
    // Varselljus
    for (const [k, f] of [[g, '#f4f8fb'], [e.g, '#fff']] as const) {
      k.strokeStyle = f
      k.lineWidth = 17
      k.lineCap = 'round'
      k.beginPath()
      k.moveTo(26, 226)
      k.lineTo(440, 214)
      k.lineTo(486, 60)
      k.stroke()
    }
  }
  return { karta: textur(c), sken: textur(e.c) }
}

function baklykta(retro: boolean, stende: boolean) {
  const { c, g } = duk(512, 256, '#6d0a0c')
  const e = duk(512, 256, '#1d0202')
  const falt = (x: number, y: number, b: number, h: number, f: string, sken: string) => {
    g.fillStyle = f
    g.fillRect(x, y, b, h)
    g.fillStyle = 'rgba(255,255,255,.13)'
    for (let i = 0; i < b; i += 14) g.fillRect(x + i, y, 5, h)
    g.fillStyle = 'rgba(0,0,0,.16)'
    for (let i = 0; i < h; i += 14) g.fillRect(x, y + i, b, 4)
    e.g.fillStyle = sken
    e.g.fillRect(x, y, b, h)
  }
  if (retro) {
    if (stende) {
      falt(8, 6, 496, 74, '#c3580c', '#120500')
      falt(8, 86, 496, 104, '#a40f10', '#ff1c10')
      falt(8, 196, 496, 54, '#c8c4be', '#0a0a0a')
    } else {
      falt(330, 10, 172, 236, '#c3580c', '#120500')
      falt(130, 10, 194, 236, '#a40f10', '#ff1c10')
      falt(10, 10, 114, 236, '#c8c4be', '#0a0a0a')
    }
    g.strokeStyle = '#141414'
    g.lineWidth = 9
    g.strokeRect(0, 0, 512, 256)
  } else {
    const s = g.createLinearGradient(0, 0, 0, 256)
    s.addColorStop(0, '#5d0709')
    s.addColorStop(1, '#330406')
    g.fillStyle = s
    g.fillRect(0, 0, 512, 256)
    for (const [k, f] of [[g, '#d8231f'], [e.g, '#ff2414']] as const) {
      k.strokeStyle = f
      k.lineWidth = 26
      k.lineJoin = k.lineCap = 'round'
      k.beginPath()
      if (stende) {
        k.moveTo(90, 34)
        k.lineTo(410, 34)
        k.lineTo(410, 222)
        k.lineTo(90, 222)
      } else {
        k.moveTo(20, 60)
        k.lineTo(470, 60)
        k.lineTo(470, 200)
        k.lineTo(230, 200)
      }
      k.stroke()
    }
    falt(stende ? 100 : 60, stende ? 96 : 104, stende ? 230 : 330, 56, '#8a1113', '#a01008')
    falt(stende ? 100 : 60, 172, 120, 32, '#c4c0ba', '#080808')
  }
  return { karta: textur(c), sken: textur(e.c) }
}

function grill(sort: 'galler' | 'natmonster') {
  const { c, g } = duk(256, 128, '#060707')
  if (sort === 'galler')
    for (let y = 4; y < 128; y += 21) {
      const s = g.createLinearGradient(0, y, 0, y + 11)
      s.addColorStop(0, '#5a6064')
      s.addColorStop(1, '#141618')
      g.fillStyle = s
      g.fillRect(0, y, 256, 10)
    }
  else {
    g.strokeStyle = '#33383b'
    g.lineWidth = 2.5
    for (let i = -128; i < 256; i += 15) {
      g.beginPath()
      g.moveTo(i, 0)
      g.lineTo(i + 128, 128)
      g.moveTo(i + 128, 0)
      g.lineTo(i, 128)
      g.stroke()
    }
  }
  return textur(c)
}

/** Samlar trianglar per material. */
class Yta {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  geometri() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    return g
  }
}

/**
 * Bygger en bil av måtten i modellen. Origo ligger på marken mitt mellan
 * axlarna, +z är framåt, +y uppåt och +x åt vänster.
 */
export function byggBil(m: Bilmodell, farg: string, mobil = false, enkel: number | false = false): Bilvisning {
  if (m.fil) return hamtaBil(m, farg)
  const grupp = new THREE.Group()
  const P = new Plat(m)
  const { B, midja, retro } = P
  const zNoll = m.overhang + m.hjulbas / 2
  const L = m.langd
  const rh = m.hjulradie + 0.055
  const inre = B - m.hjulbredd - 0.14
  const std = (o: THREE.MeshStandardMaterialParameters) => medLampljus(new THREE.MeshStandardMaterial(o))

  const lack = medLampljus(new THREE.MeshPhysicalMaterial({ color: farg, map: skarvar(m, midja), metalness: 0.62, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.02 }))
  // Ljuset når sämre in under bilen och ned mot trösklarna
  const lackkod = lack.onBeforeCompile
  lack.onBeforeCompile = (s, r) => {
    lackkod.call(lack, s, r)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBilY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBilY = position.y;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBilY;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.1, 0.72, vBilY));')
  }
  const glas = medLampljus(new THREE.MeshPhysicalMaterial({ color: '#0a1112', roughness: 0.04, metalness: 0, transparent: true, opacity: enkel ? 0.7 : retro ? 0.2 : 0.34, clearcoat: 1, clearcoatRoughness: 0.01, ior: 1.6, depthWrite: false }))
  glas.defines = { ...glas.defines, GLASRUTA: '' }
  const pianosvart = std({ color: '#08090a', roughness: 0.12 })
  const plast = std({ color: '#1a1b1d', roughness: 0.78 })
  const svart = std({ color: '#0b0b0c', roughness: 0.95, side: THREE.DoubleSide })
  const krom = std({ color: '#9fa3a5', roughness: 0.2, metalness: 1 })
  const tyg = std({ map: sommar(), color: m.id === 'herrgard' ? '#6e5438' : retro ? '#3b3632' : m.vinge ? '#2a2b2f' : '#3d3b3a', roughness: 0.92 })
  const fl = framlykta(retro)
  const stende = m.bakljus.h > m.bakljus.b
  const bl = baklykta(retro, stende)
  const lykta = new THREE.MeshPhysicalMaterial({ map: fl.karta, emissiveMap: fl.sken, emissive: '#fff3dd', roughness: 0.25, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 })
  const broms = new THREE.MeshPhysicalMaterial({ map: bl.karta, emissiveMap: bl.sken, emissive: '#ffffff', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 })
  const galler = std({ map: grill(retro || m.flak || m.id === 'skapbil' ? 'galler' : 'natmonster'), roughness: 0.4, metalness: 0.3, name: 'galler' })

  const ytor = { lack: new Yta(), krom: new Yta(), glas: new Yta(), ram: new Yta(), plast: new Yta(), lykta: new Yta(), broms: new Yta(), galler: new Yta() }
  const lagg = (y: Yta, p: V6[], uv: (q: V6) => P2, ut = 0) => {
    for (let i = 1; i + 1 < p.length; i++)
      for (const q of [p[0], p[i], p[i + 1]]) {
        y.pos.push(q[2] + q[5] * ut, q[1] + q[4] * ut, zNoll - q[0] - q[3] * ut)
        const l = Math.hypot(q[3], q[4], q[5]) || 1
        y.nor.push(q[5] / l, q[4] / l, -q[3] / l)
        y.uv.push(...uv(q))
      }
  }
  const utan = (): P2 => [0, 0]
  const lackuv = (n: number[]) => (q: V6): P2 => {
    const [a, b, c] = n.map(Math.abs)
    const y = 1 / ATLAS
    if (c > a * 0.8 && c > b * 0.7) return [q[0] * PX * y, 1 - (2.3 - q[1]) * PX * y]
    if (b > a) return n[1] < 0 ? [0.99, 0.01] : [q[0] * PX * y, 1 - (880 + Math.abs(q[2]) * PX) * y]
    return [((n[0] < 0 ? 0 : 500) + Math.abs(q[2]) * PX) * y, 1 - (1270 + (2 - q[1]) * PX) * y]
  }

  // --- Former som skärs ut ur plåten ------------------------------------------------
  const cirkel = (cs: number, cy: number, r: number): P2[] => Array.from({ length: 48 }, (_, i) => [cs + Math.cos((i / 48) * 6.28319) * r, cy + Math.sin((i / 48) * 6.28319) * r])
  const hjulhus = [m.overhang, m.overhang + m.hjulbas].map((a) => halvplan(cirkel(a, m.hjulradie, rh)))
  const sidor = m.rutor.map((r) => ({ in: halvplan(r), ut: halvplan(r, retro ? 0.013 : 0.026) }))
  const tvar = (h1: number) => {
    const y0 = midja + 0.055
    const [w0, w1] = [P.hyttbredd(y0) - 0.1, P.hyttbredd(h1) - 0.1]
    const p: P2[] = [[-0.1, y0], [w0, y0], [w1, h1], [-0.1, h1]]
    return { in: halvplan(p), ut: halvplan(p, retro ? 0.018 : 0.03) }
  }
  const vindruta = tvar(m.hytt[1][1] + 0.01)
  const bakruta = m.id === 'skapbil' ? null : tvar(m.hytt.at(-2)![1] - (m.flak ? 0.06 : 0.01))
  const f = m.framljus
  const wf1 = P.planbredd(0.27) - 0.02
  const wf0 = wf1 - f.b * (retro ? 0.95 : 0.88)
  const fh = f.h / 2
  const lyktform: P2[] = retro || f.h > 0.19 || m.flak
    ? [[wf0, f.y - fh], [wf1, f.y - fh], [wf1, f.y + fh], [wf0, f.y + fh]]
    : [[wf0, f.y - fh * 0.3], [wf0 + 0.1, f.y - fh * 1.05], [wf1, f.y - fh * 0.55], [wf1, f.y + fh * 1.45], [wf1 - 0.08, f.y + fh * 1.3], [wf0 + 0.03, f.y + fh * 0.55]]
  const lyktplan = { in: halvplan(lyktform), ut: halvplan(lyktform, 0.012) }
  const b = m.bakljus
  const wb1 = P.planbredd(L - 0.2) - 0.02
  const wb0 = wb1 - b.b
  const bakform: P2[] = retro || stende
    ? [[wb0, b.y - b.h / 2], [wb1, b.y - b.h / 2], [wb1, b.y + b.h / 2], [wb0, b.y + b.h / 2]]
    : [[wb0, b.y - b.h * 0.2], [wb0 + b.b * 0.45, b.y - b.h * 0.55], [wb1, b.y - b.h * 0.5], [wb1, b.y + b.h * 0.6], [wb0, b.y + b.h * 0.42]]
  const bakplan = { in: halvplan(bakform), ut: halvplan(bakform, 0.01) }
  const gt = m.flak || m.id === 'suv' ? 0.17 : retro ? f.h / 2 - 0.005 : f.h * 0.42
  const grillform: P2[] = m.id === 'sport' ? [] : [[-1, f.y - gt * (m.flak || m.id === 'suv' ? 1 : 1)], [wf0 - 0.07, f.y - gt], [wf0 - 0.03, f.y + gt * (gt > 0.1 ? 0.4 : 1)], [-1, f.y + gt * (gt > 0.1 ? 0.4 : 1)]]
  const lagre = m.markfri + (retro ? 0.03 : 0.07)
  const intag: P2[] = [[-1, lagre], [B * (m.id === 'sport' ? 0.8 : 0.62), lagre], [B * (m.id === 'sport' ? 0.74 : 0.7), lagre + (retro ? 0.07 : 0.14)], [-1, lagre + (retro ? 0.07 : 0.14)]]
  const grillar = [grillform, intag].filter((x) => x.length).map((x) => ({ in: halvplan(x), ut: halvplan(x, 0.014) }))
  const ramp = m.id === 'sedan' || m.id === 'suv' ? halvplan([[-0.05, b.y + b.h * 0.12], [wb0 + 0.01, b.y + b.h * 0.12], [wb0 + 0.01, b.y + b.h * 0.3], [-0.05, b.y + b.h * 0.3]]) : null
  const nederdel = retro || m.flak || m.id === 'skapbil' ? null : halvplan([[-0.05, m.markfri - 0.1], [B * 0.86, m.markfri - 0.1], [B * 0.8, m.markfri + 0.1], [B * 0.56, m.markfri + 0.2], [-0.05, m.markfri + 0.2]])
  const flak = m.flak ? { a: m.hytt.at(-1)![0] + 0.08, b: L - 0.16, w: B - 0.13 } : null
  const flakplan = flak && halvplan([[flak.a, 0], [flak.b, 0], [flak.b, flak.w], [flak.a, flak.w], [flak.a, -flak.w], [flak.b, -flak.w]])
  const stotY = m.kaross[1][1]
  const stotband = [[-1, Math.min(0.5, m.overhang - rh - 0.05)], [Math.max(L - 0.5, m.overhang + m.hjulbas + rh + 0.05), 9]].map(([a, d]) => halvplan([[a, stotY - 0.12], [d, stotY - 0.12], [d, stotY + 0.085], [a, stotY + 0.085]]))
  const plastkant = m.markfri + (retro ? 0.03 : m.id === 'suv' ? 0.17 : 0.055)

  for (const tri of P.trianglar(enkel || (mobil ? 0.034 : 0.023))) {
    // Bytet x = w, z = −s är en ren vridning, så hörnen behåller sin ordning
    let kvar: V6[][] = [[tri[0], tri[1], tri[2]]]
    const n = [0, 1, 2].map((i) => tri[0][i + 3] + tri[1][i + 3] + tri[2][i + 3]).map((x) => x / 3)
    const c = [0, 1, 2].map((i) => (tri[0][i] + tri[1][i] + tri[2][i]) / 3)
    const skar = (plan: [number, number, number][], u: 0 | 1 | 2, v: 0 | 1 | 2, ta: (p: V6[]) => void) => {
      const nya: V6[][] = []
      for (const k of kvar) {
        const [inne, ute] = klipp(k, plan, u, v)
        if (inne) ta(inne)
        nya.push(...ute)
      }
      kvar = nya
    }
    const slapp = () => {}
    if (Math.abs(c[2]) > inre) for (const h of hjulhus) skar(h, 0, 1, slapp)
    if (flakplan && n[1] > 0.6 && c[1] > midja - 0.1 && c[0] > flak!.a - 0.1) skar(flakplan, 0, 2, slapp)
    const ruta = (r: { in: [number, number, number][]; ut: [number, number, number][] }, u: 0 | 2) => {
      const forra = kvar
      kvar = forra
      const ramar: V6[][] = []
      skar(r.ut, u, 1, (p) => ramar.push(p))
      const spara = kvar
      kvar = ramar
      skar(r.in, u, 1, (p) => lagg(ytor.glas, p, utan))
      for (const p of kvar) lagg(retro ? ytor.krom : ytor.ram, p, utan, retro ? 0.004 : 0)
      kvar = spara
    }
    if (Math.abs(n[2]) > 0.45 && c[1] > midja - 0.05) for (const r of sidor) ruta(r, 0)
    if (c[1] > midja && Math.abs(n[0]) > 0.12) {
      if (n[0] < 0 && c[0] < L * 0.55) ruta(vindruta, 2)
      if (n[0] > 0 && c[0] > L * 0.45 && bakruta) ruta(bakruta, 2)
    }
    const lampa = (r: typeof lyktplan, y: Yta, ram: P2[]) => {
      const [x0, x1] = [Math.min(...ram.map((q) => q[0])), Math.max(...ram.map((q) => q[0]))]
      const [y0, y1] = [Math.min(...ram.map((q) => q[1])), Math.max(...ram.map((q) => q[1]))]
      const kanter: V6[][] = []
      skar(r.ut, 2, 1, (p) => kanter.push(p))
      const spara = kvar
      kvar = kanter
      skar(r.in, 2, 1, (p) => lagg(y, p, (q) => [(Math.abs(q[2]) - x0) / (x1 - x0), (q[1] - y0) / (y1 - y0)], 0.002))
      for (const p of kvar) lagg(ytor.ram, p, utan)
      kvar = spara
    }
    if (n[0] < -0.05 && c[0] < 0.75) {
      lampa(lyktplan, ytor.lykta, lyktform)
      for (const g of grillar) {
        const kanter: V6[][] = []
        skar(g.ut, 2, 1, (p) => kanter.push(p))
        const spara = kvar
        kvar = kanter
        skar(g.in, 2, 1, (p) => lagg(ytor.galler, p, (q) => [q[2] * 4, q[1] * 8], -0.02))
        for (const p of kvar) lagg(retro ? ytor.ram : ytor.plast, p, utan)
        kvar = spara
      }
    }
    if (n[0] > 0.05 && c[0] > L - 0.75) {
      lampa(bakplan, ytor.broms, bakform)
      // Ljusramp mellan lyktorna, och svart nederdel med diffusor
      if (ramp) skar(ramp, 2, 1, (p) => lagg(ytor.broms, p, () => [0.5, 0.765], 0.002))
      if (nederdel) skar(nederdel, 2, 1, (p) => lagg(ytor.plast, p, utan, -0.012))
    }
    skar([[0, 1, plastkant]], 0, 1, (p) => lagg(ytor.plast, p, utan))
    if (m.svartStotfangare) for (const st of stotband) skar(st, 0, 1, (p) => lagg(ytor.plast, p, utan))
    const uv = lackuv(n)
    for (const p of kvar) lagg(ytor.lack, p, uv)
  }

  const visa = (g: THREE.BufferGeometry | THREE.BufferGeometry[], mat: THREE.Material, skugga = true) => {
    const lista = (Array.isArray(g) ? g : [g]).map((q) => (q.index ? q.toNonIndexed() : q))
    if (!lista.length) return
    const o = new THREE.Mesh(lista.length > 1 ? mergeGeometries(lista) : lista[0], mat)
    o.castShadow = skugga
    o.receiveShadow = true
    grupp.add(o)
    return o
  }
  visa(ytor.lack.geometri(), lack)
  visa(ytor.ram.geometri(), pianosvart)
  if (retro) visa(ytor.krom.geometri(), krom, false)
  visa(ytor.plast.geometri(), plast)
  visa(ytor.lykta.geometri(), lykta, false)
  visa(ytor.broms.geometri(), broms, false)
  visa(ytor.galler.geometri(), galler, false)
  const glasnat = visa(ytor.glas.geometri(), glas, true)!
  glasnat.renderOrder = 5
  // Plåtens insida
  visa(mergeGeometries([ytor.lack.geometri(), ytor.ram.geometri(), ytor.plast.geometri()]), std({ color: '#1b1c1e', roughness: 1, side: THREE.BackSide }), false)

  // --- Delar -----------------------------------------------------------------------------
  // Bilar som bara syns på håll får enkla lådor och rör
  const grov = enkel !== false && enkel > 0.06
  const lada = (bb: number, h: number, l: number, x: number, y: number, s: number, r = 0.02) => (grov ? new THREE.BoxGeometry(bb, h, l) : new RoundedBoxGeometry(bb, h, l, 2, Math.min(r, bb / 2.01, h / 2.01, l / 2.01))).translate(x, y, zNoll - s)
  const ror = (p: [number, number, number][], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(([s, y, w]) => new THREE.Vector3(w, y, zNoll - s))), grov ? 4 : p.length * 4, r, grov ? 3 : 7)
  /** Ett band som följer bilens sida. */
  const sidband = (s0: number, s1: number, y: (s: number) => number, h: number, ut: number) => {
    const g: THREE.BufferGeometry[] = []
    for (const sg of [1, -1]) {
      const pos: number[] = []
      const ind: number[] = []
      const N = Math.ceil((s1 - s0) / 0.08)
      for (let i = 0; i <= N; i++) {
        const s = s0 + ((s1 - s0) * i) / N
        const [a, c] = [y(s) - h / 2, y(s) + h / 2]
        const [wa, wc] = [P.ytaW(s, a), P.ytaW(s, c)]
        for (const [w, yy] of [[wa - 0.004, a], [wa + ut, a + h * 0.15], [wc + ut, c - h * 0.15], [wc - 0.004, c]]) pos.push(sg * w, yy, zNoll - s)
        if (i < N) for (let k = 0; k < 3; k++) {
          const q = i * 4 + k
          if (sg > 0) ind.push(q, q + 4, q + 1, q + 1, q + 4, q + 5)
          else ind.push(q, q + 1, q + 4, q + 1, q + 5, q + 4)
        }
      }
      const b = new THREE.BufferGeometry()
      b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      b.setIndex(ind)
      const u = b.toNonIndexed()
      u.computeVertexNormals()
      u.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((u.getAttribute('position').count) * 2).fill(0), 2))
      g.push(u)
    }
    return g
  }

  const morkt: THREE.BufferGeometry[] = []
  const lister: THREE.BufferGeometry[] = []
  const kromade: THREE.BufferGeometry[] = []
  const lackade: THREE.BufferGeometry[] = []
  const refl: THREE.BufferGeometry[] = []
  // Hjulhusens kanter och innerskärmar
  const bagar: THREE.BufferGeometry[] = []
  for (const axel of [m.overhang, m.overhang + m.hjulbas])
    for (const sg of [1, -1]) {
      const v0 = Math.asin(Math.max(-1, (m.markfri - m.hjulradie) / rh))
      const N = 36
      const rand: { s: number; y: number; w: number }[] = []
      for (let i = 0; i <= N; i++) {
        const v = v0 + ((Math.PI - 2 * v0) * i) / N
        const [s, y] = [axel + Math.cos(v) * rh, m.hjulradie + Math.sin(v) * rh]
        rand.push({ s, y, w: P.ytaW(s, Math.max(y, m.markfri + 0.01)) })
      }
      for (const [d0, d1, mal] of [[0, 0.035, bagar], [0.035, 1, morkt]] as const) {
        const pos: number[] = []
        for (let i = 0; i < N; i++) {
          const [a, c] = [rand[i], rand[i + 1]]
          const w = (q: { w: number }, d: number) => sg * (d === 1 ? inre - 0.04 : q.w - d)
          const A = [w(a, d0), a.y, zNoll - a.s]
          const A2 = [w(a, d1), a.y, zNoll - a.s]
          const C = [w(c, d0), c.y, zNoll - c.s]
          const C2 = [w(c, d1), c.y, zNoll - c.s]
          pos.push(...(sg > 0 ? [A, A2, C, C, A2, C2] : [A, C, A2, C, C2, A2]).flat())
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2))
        g.computeVertexNormals()
        mal.push(g)
      }
      morkt.push(new THREE.CircleGeometry(rh, 28).rotateY(sg * (Math.PI / 2)).translate(sg * (inre - 0.04), m.hjulradie, zNoll - axel).toNonIndexed())
    }
  visa(bagar, m.id === 'suv' || m.svartStotfangare ? plast : std({ color: '#0f1011', roughness: 0.5, side: THREE.DoubleSide }), false)
  // Golv och underrede
  morkt.push(lada(B * 2 - 0.3, 0.05, L - 0.5, 0, m.markfri + 0.06, L / 2).toNonIndexed(), lada(inre * 2 - 0.1, m.hjulradie * 1.5, 0.5, 0, m.hjulradie + 0.1, m.overhang).toNonIndexed())

  if (m.svartStotfangare) lister.push(...sidband(m.overhang + rh + 0.03, m.overhang + m.hjulbas - rh - 0.03, () => m.markfri + 0.33, 0.075, 0.014))
  else if (m.id !== 'sport') lister.push(...sidband(m.overhang + rh + 0.05, m.overhang + m.hjulbas - rh - 0.05, () => m.markfri + 0.14, 0.03, 0.007))
  // Midjelist under sidorutorna
  const [r0, r1] = [m.rutor[0][0][0], m.rutor.at(-1)!.at(-1)![0]]
  ;(retro || m.id === 'sedan' ? kromade : lister).push(...sidband(r0 + 0.02, r1, () => m.rutor[0][0][1] - 0.022, 0.018, 0.007))

  for (const d of dorrlagen(m).slice(1))
    for (const s of [1, -1]) {
      const y = midja - (retro ? 0.1 : 0.085)
      const w = P.ytaW(d - 0.15, y)
      ;(m.svartStotfangare ? lister : lackade).push(lada(0.036, 0.03, 0.19, s * (w + 0.016), y, d - 0.15, 0.012))
      morkt.push(lada(0.008, 0.055, 0.15, s * w, y - 0.004, d - 0.15, 0.003).toNonIndexed())
    }
  // Speglar
  const spegelglas: THREE.BufferGeometry[] = []
  for (const s of [1, -1]) {
    const sp = m.rutor[0][0][0] + 0.06
    const y = midja + (m.id === 'skapbil' ? 0.24 : 0.12)
    const hs = m.id === 'skapbil' ? 0.28 : m.flak ? 0.2 : 0.135
    const w = P.ytaW(sp, midja + 0.06)
    const x = Math.max(w + 0.12, B + 0.02)
    ;(m.svartStotfangare ? lister : lackade).push(new RoundedBoxGeometry(0.2, hs, 0.1, 4, 0.042).applyMatrix4(new THREE.Matrix4().makeRotationY(s * 0.14).setPosition(s * x, y, zNoll - sp)))
    lister.push(lada(x - w + 0.02, 0.03, 0.05, (s * (x + w)) / 2, y - hs * 0.32, sp, 0.01))
    spegelglas.push(new THREE.PlaneGeometry(0.165, hs - 0.035).rotateY(Math.PI + s * 0.14).translate(s * x, y, zNoll - sp - 0.0525))
  }
  if (!enkel) visa(spegelglas, std({ color: '#aab4ba', roughness: 0.03, metalness: 1 }), false)
  // Vindrutetorkare
  if (!enkel) for (const [a, c] of [[0.55, 0.02], [0.02, -0.52]]) {
    const y0 = midja + 0.055
    const y1 = y0 + 0.05
    lister.push(ror([[P.ytaS(y0, a, true) - 0.012, y0, a], [P.ytaS(y1, (a + c) / 2, true) - 0.016, y1, (a + c) / 2], [P.ytaS(y1 - 0.01, c, true) - 0.012, y1 - 0.01, c]], 0.008))
  }
  // Takräcken och antenn
  if (m.id === 'herrgard' || m.id === 'suv') {
    for (const s of [1, -1]) {
      const w = P.hyttbredd(m.hojd) - 0.05
      const p: [number, number, number][] = []
      const [a, c] = [m.hytt[2][0] + 0.15, m.hytt.at(-3)![0] - 0.05]
      for (let i = 0; i <= 8; i++) {
        const q = a + ((c - a) * i) / 8
        p.push([q, P.ytaY(q, w) + (i === 0 || i === 8 ? 0 : 0.045), s * w])
      }
      ;(retro ? lister : kromade).push(ror(p, 0.013))
    }
  }
  if (!retro && !m.flak) {
    const s = m.hytt.at(-3)![0] - 0.12
    lackade.push(new THREE.ConeGeometry(0.035, 0.045, 12).scale(0.45, 1, 1.9).translate(0, P.ytaY(s, 0) + 0.016, zNoll - s))
  }
  if (m.vinge) {
    // Hög bakvinge på två svarta stöd, med gavlar
    const s = L - 0.24
    const y = P.ytaY(s - 0.1, 0) + 0.34
    const bb = m.bredd * 0.92
    const blad = (h: number, l: number, yy: number, ss: number, lut: number) => lister.push(new RoundedBoxGeometry(bb, h, l, 2, h * 0.48).applyMatrix4(new THREE.Matrix4().makeRotationX(lut).setPosition(0, yy, zNoll - ss)))
    blad(0.028, 0.25, y, s, 0.12)
    blad(0.02, 0.1, y + 0.055, s + 0.13, 0.42)
    for (const w of [-1, 1]) {
      lister.push(lada(0.016, 0.17, 0.36, (w * bb) / 2, y + 0.005, s + 0.03, 0.007))
      lister.push(ror([[s - 0.02, y, w * bb * 0.27], [s - 0.1, y - 0.16, w * bb * 0.27], [s - 0.2, P.ytaY(s - 0.2, w * bb * 0.27) - 0.02, w * bb * 0.27]], 0.02))
    }
    lister.push(lada(B * 1.5, 0.02, 0.24, 0, m.markfri + 0.02, 0.2, 0.008))
  }
  if (m.spoiler) {
    const s = L - (retro ? 0.17 : 0.2)
    const y = P.ytaY(s, 0)
    ;(retro ? lister : lackade).push(lada(m.bredd * 0.82, 0.03, 0.19, 0, y + (retro ? 0.045 : 0.085), s, 0.014))
    for (const w of [-0.5, 0.5]) (retro ? lister : lackade).push(lada(0.05, retro ? 0.06 : 0.1, 0.1, w * m.bredd * 0.7, y + 0.03, s, 0.01))
  }
  if (!retro && m.id !== 'skapbil' && !m.flak) lister.push(lada(B * 1.25, 0.075, 0.12, 0, m.markfri + 0.07, L - 0.17, 0.02))
  // Avgasrör
  const dubbla = m.id === 'sport' || !!m.vinge
  for (const s of dubbla ? [-1, 1] : [-1]) {
    const g = new THREE.LatheGeometry([[0.026, 0.05], [0.029, -0.06], [0.036, -0.06], [0.036, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 18)
    kromade.push(g.rotateX(Math.PI / 2).scale(m.vinge ? 2 : dubbla ? 1.3 : 1, m.vinge ? 1.6 : 1, 1).translate(s * B * 0.62, m.markfri + (m.vinge ? 0.1 : 0.06), zNoll - P.ytaS(m.markfri + 0.1, B * 0.62, false) - 0.012))
    morkt.push(new THREE.CircleGeometry(0.028, 16).rotateY(Math.PI).scale(m.vinge ? 2 : dubbla ? 1.3 : 1, m.vinge ? 1.6 : 1, 1).translate(s * B * 0.62, m.markfri + (m.vinge ? 0.1 : 0.06), zNoll - P.ytaS(m.markfri + 0.1, B * 0.62, false) - 0.03).toNonIndexed())
  }
  // Dimljus fram, reflexer bak och ett handtag över skylten
  if (!retro && !m.flak && m.id !== 'skapbil') {
    for (const s of [1, -1]) {
      const yd = lagre + 0.075
      const wd = B * 0.7
      lister.push(new THREE.CylinderGeometry(0.044, 0.044, 0.03, 20).rotateX(Math.PI / 2).translate(s * wd, yd, zNoll - P.ytaS(yd, wd, true) - 0.008))
      kromade.push(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 18).rotateX(Math.PI / 2).translate(s * wd, yd, zNoll - P.ytaS(yd, wd, true) + 0.004))
      const yr = m.markfri + 0.25
      refl.push(lada(0.16, 0.022, 0.03, s * B * 0.72, yr, P.ytaS(yr, B * 0.72, false) - 0.012, 0.005))
    }
    const yh = b.y - b.h * 0.62
    ;(m.vinge ? lister : kromade).push(lada(0.5, 0.018, 0.03, 0, yh, P.ytaS(yh, 0, false) - 0.008, 0.006))
  }
  if (refl.length) visa(refl, std({ color: '#7a0f10', roughness: 0.25 }), false)
  // Grillens ram
  if (grillform.length && !m.svartStotfangare) {
    const [a, c, d, e] = [wf0 - 0.09, f.y - gt, f.y + gt * (gt > 0.1 ? 0.4 : 1), wf0 - 0.05]
    const pkt = (w: number, y: number): [number, number, number] => [P.ytaS(y, w, true) - 0.004, y, w]
    kromade.push(ror([-1, -0.5, 0, 0.5, 1].map((t) => pkt(t * a, c)), 0.006), ror([-1, -0.5, 0, 0.5, 1].map((t) => pkt(t * e, d)), 0.006))
  }
  visa(morkt, svart, false)
  visa(lister, plast)
  visa(kromade, krom)
  if (lackade.length) {
    const l2 = visa(lackade, lack)!
    // Lösa delar ska inte få skarvar från plåtbilden
    const uv = l2.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.99, 0.01)
  }
  if (flak) {
    const [bb, l, mitt] = [flak.w * 2, flak.b - flak.a, (flak.a + flak.b) / 2]
    const golv = m.markfri + 0.36
    const y1 = P.ytaY(mitt, flak.w + 0.04)
    const g = new THREE.BoxGeometry(bb, y1 - golv, l).translate(0, (y1 + golv) / 2, zNoll - mitt)
    const ind = Array.from(g.getIndex()!.array)
    ind.splice(12, 6) // ingen ovansida
    g.setIndex(ind)
    visa(g, std({ color: '#1d1e20', roughness: 0.9, side: THREE.BackSide }))
  }

  // --- Inredning ---------------------------------------------------------------------------
  if (!enkel) {
  const inred: THREE.BufferGeometry[] = []
  const golv = m.markfri + 0.12
  const sits = midja - (m.hojd > 1.6 ? 0.42 : 0.38)
  const sFram = m.rutor[0].at(-1)![0] - 0.42
  const kupe = P.hyttbredd(midja + 0.1)
  const stol = (x: number, s: number, bb: number) => {
    inred.push(lada(bb, 0.16, 0.5, x, sits, s, 0.06))
    const lut = new THREE.Matrix4().makeRotationX(-0.24).setPosition(x, sits + 0.32, zNoll - s - 0.29)
    inred.push(new RoundedBoxGeometry(bb, 0.6, 0.13, 3, 0.055).applyMatrix4(lut))
    for (const h of bb > 0.8 ? [-bb * 0.32, bb * 0.32] : [0]) inred.push(new RoundedBoxGeometry(0.26, 0.17, 0.09, 3, 0.04).translate(x + h, Math.min(sits + 0.72, m.hojd - 0.17), zNoll - s - 0.38))
  }
  stol(0.37, sFram, 0.48)
  stol(-0.37, sFram, 0.48)
  if (m.id !== 'skapbil' && m.id !== 'sport') stol(0, Math.min(sFram + 0.86, m.hytt.at(-1)![0] - (m.flak ? 0.42 : 0.7)), kupe * 1.7)
  const panel = m.hytt[0][0] + 0.42
  inred.push(lada(kupe * 1.94, 0.24, 0.5, 0, midja - 0.1, panel, 0.08), lada(0.24, 0.34, 0.9, 0, sits, panel + 0.45, 0.05))
  inred.push(lada(kupe * 1.96, 0.02, L * 0.5, 0, golv, sFram))
  if (!m.flak && m.hytt.at(-1)![0] < L - 0.35) inred.push(lada(kupe * 1.85, 0.03, 0.5, 0, midja - 0.02, m.hytt.at(-1)![0] - 0.38, 0.01))
  visa(inred, tyg, false)
  const ratt = new THREE.TorusGeometry(0.185, 0.016, 8, 26).rotateX(-0.42).translate(0.37, midja + 0.045, zNoll - panel - 0.36)
  visa([ratt, new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12).rotateX(Math.PI / 2 - 0.42).translate(0.37, midja + 0.045, zNoll - panel - 0.35)], svart, false)
  // Förare
  const hy = Math.min(sits + 0.76, m.hojd - 0.19)
  const kropp = new THREE.CapsuleGeometry(0.175, 0.3, 6, 14).scale(1.15, 1, 0.75).translate(0.37, sits + 0.35, zNoll - sFram - 0.08)
  const armar = [0.18, -0.18].map((x) => new THREE.CapsuleGeometry(0.05, 0.42, 4, 8).rotateX(1.15).translate(0.37 + x, sits + 0.36, zNoll - sFram + 0.18))
  visa([kropp, ...armar], std({ color: '#33465a', roughness: 0.95 }), false)
  visa(new THREE.SphereGeometry(0.105, 16, 12).scale(0.88, 1.15, 1).translate(0.37, hy, zNoll - sFram - 0.09), std({ color: '#b98a6c', roughness: 0.7 }), false)
  visa(new THREE.SphereGeometry(0.115, 16, 10, 0, 6.3, 0, 1.5).scale(0.9, 1.1, 1.02).rotateX(-0.45).translate(0.37, hy + 0.015, zNoll - sFram - 0.1), std({ color: '#2d2118', roughness: 0.95 }), false)
  }

  // --- Registreringsskyltar --------------------------------------------------------
  const skyltmat = std({ map: skylt('THN 461'), roughness: 0.45 })
  const yS = Math.max(m.markfri + 0.22, stotY + (retro ? 0 : -0.02))
  const kombi = m.hytt.at(-1)![0] > L - 0.35
  const yB = m.flak ? stotY + 0.02 : retro || kombi ? Math.max(stotY + 0.19, b.y - b.h / 2 - (stende ? -0.06 : 0.1)) : stotY + 0.1
  visa([
    new THREE.PlaneGeometry(0.52, 0.114).translate(0, yS, zNoll - P.ytaS(yS, 0, true) + 0.022),
    new THREE.PlaneGeometry(0.52, 0.114).rotateY(Math.PI).translate(0, yB, zNoll - P.ytaS(yB, 0, false) - 0.022),
  ], skyltmat, false)
  visa([lada(0.535, 0.13, 0.03, 0, yS, P.ytaS(yS, 0, true) - 0.004, 0.006), lada(0.535, 0.13, 0.03, 0, yB, P.ytaS(yB, 0, false) + 0.004, 0.006)], svart, false)

  const hjul = enkel ? [] : byggHjul(m, grupp)
  if (!enkel) grupp.traverse((o) => o.layers.set(1))
  const skugga = markskugga(m)
  if (!enkel) grupp.add(skugga)
  return {
    grupp,
    hjul,
    lack,
    broms,
    ljus(tant, bromsar) {
      lykta.emissiveIntensity = tant ? 2.1 : 0.3
      broms.emissiveIntensity = (bromsar ? (tant ? 6 : 2.6) : tant ? 1.9 : 0.05) * (retro ? 0.5 : 1)
    },
    slang() {
      slapp(grupp)
    },
  }
}

let sombild: THREE.Texture | undefined
/** Sätestyg med stoppade kanaler och sömmar. */
function sommar() {
  if (sombild) return sombild
  const { c, g } = duk(256, 256)
  for (let i = 0; i < 4; i++) {
    const l = g.createLinearGradient(i * 64, 0, i * 64 + 64, 0)
    for (const [t, f] of [[0, '#9a9a9a'], [0.04, '#e2e2e2'], [0.5, '#ffffff'], [0.96, '#dcdcdc'], [1, '#9a9a9a']] as const) l.addColorStop(t, f)
    g.fillStyle = l
    g.fillRect(i * 64, 0, 64, 256)
  }
  return (sombild = textur(c))
}

let skuggbild: THREE.Texture | undefined
/** Den mörka kontaktskuggan under en bil. */
export function markskugga(m: Bilmodell) {
  if (!skuggbild) {
    const { c, g } = duk(128, 256, '#000')
    const d = g.getImageData(0, 0, 128, 256)
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 128; x++) {
        const [a, b] = [Math.abs(x - 63.5) / 64, Math.abs(y - 127.5) / 128]
        const f = (v: number, i: number) => 1 - mjukt(i, 1, v)
        d.data[(y * 128 + x) * 4 + 3] = 235 * f(a, 0.5) * f(b, 0.72)
      }
    g.putImageData(d, 0, 0)
    skuggbild = textur(c)
  }
  const n = new THREE.Mesh(
    new THREE.PlaneGeometry(m.bredd * 1.34, m.langd * 1.14).rotateX(-Math.PI / 2).translate(0, 0.022, -(m.langd / 2 - m.overhang - m.hjulbas / 2)),
    new THREE.MeshBasicMaterial({ map: skuggbild, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  )
  n.renderOrder = 1
  n.name = 'markskugga'
  n.layers.set(1)
  return n
}
const mjukt = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** En förenklad bil att ställa ut många av: plåten för sig, resten med färg i hörnen. */
export function byggParkerad(m: Bilmodell, mobil: boolean, fin = false, tathet = fin ? 0.045 : 0.085) {
  const b = byggBil(m, '#ffffff', mobil, tathet)
  // Den fina varianten, för bilar nära kameran, har riktiga hjul
  if (fin) byggHjul(m, b.grupp)
  b.grupp.updateMatrixWorld(true)
  const plat: THREE.BufferGeometry[] = []
  const resten: THREE.BufferGeometry[] = []
  const rutor: THREE.BufferGeometry[] = []
  const mala = (g: THREE.BufferGeometry, f: THREE.Color) => {
    const n = g.getAttribute('position').count
    const c = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) c.set([f.r, f.g, f.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    return g
  }
  b.grupp.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const mat = o.material as THREE.MeshPhysicalMaterial
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
    g.applyMatrix4(o.matrixWorld)
    if (o.material === b.lack) plat.push(g)
    else if (mat.transparent) rutor.push(g)
    else if (mat.side !== THREE.BackSide) resten.push(mala(g, mat.name === 'galler' ? new THREE.Color('#141618') : mat.emissiveMap ? new THREE.Color(mat === b.broms ? '#8a1812' : '#8f979c') : mat.color))
  })
  if (!fin) for (const x of [1, -1]) for (const z of [1, -1]) {
    const plats = (g: THREE.BufferGeometry) => {
      const q = g.rotateZ(Math.PI / 2).translate((x * sparvidd(m)) / 2, m.hjulradie, (z * m.hjulbas) / 2).toNonIndexed()
      q.deleteAttribute('uv')
      return q
    }
    resten.push(mala(plats(new THREE.CylinderGeometry(m.hjulradie, m.hjulradie, m.hjulbredd, 20)), new THREE.Color('#141415')))
    resten.push(mala(plats(new THREE.CylinderGeometry(m.hjulradie * 0.66, m.hjulradie * 0.66, m.hjulbredd + 0.012, 14)), new THREE.Color('#8b9093')))
    resten.push(mala(plats(new THREE.CylinderGeometry(m.hjulradie * 0.16, m.hjulradie * 0.16, m.hjulbredd + 0.03, 8)), new THREE.Color('#33363a')))
  }
  b.slang()
  return { plat: mergeGeometries(plat), resten: mergeGeometries(resten), rutor: mergeGeometries(rutor) }
}

const hamtade = new Map<string, Promise<GLTF>>()

/** En färdig 3D-modell. Den hämtas först när bilen väljs och fylls i när den kommit. */
function hamtaBil(m: Bilmodell, farg: string): Bilvisning {
  const grupp = new THREE.Group()
  const lack = medLampljus(new THREE.MeshPhysicalMaterial({ color: farg, metalness: 0.25, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide }))
  const fram = new THREE.MeshStandardMaterial({ color: '#b9c6d2', emissive: '#dcebff', roughness: 0.2 })
  const bak = new THREE.MeshStandardMaterial({ color: '#4a0606', emissive: '#ff1a10', roughness: 0.2 })
  const hjul = [0, 1, 2, 3].map((i) => {
    const y = new THREE.Group()
    y.add(new THREE.Group())
    y.position.set(i % 2 ? -0.93 : 0.93, m.hjulradie, i < 2 ? m.hjulbas / 2 : -m.hjulbas / 2)
    grupp.add(y)
    return y
  })
  let slangd = false
  const fil = `${import.meta.env.BASE_URL}${m.fil}`
  if (!hamtade.has(fil)) hamtade.set(fil, 
    new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .register((p) => {
        // Vanliga bildelement fungerar även där sidan inte får hämta blob-adresser
        p.textureLoader = new THREE.TextureLoader(p.options.manager)
        return { name: 'bildelement' }
      })
      .loadAsync(fil))
  const klar = hamtade.get(fil)!.then((g) => {
    if (slangd) return true
    g.scene.updateMatrixWorld(true)
    const SK = 0.95
    const till = new THREE.Matrix4().makeScale(SK, SK, SK).multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.086))
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const orig = o.material as THREE.MeshStandardMaterial
      let mat: THREE.Material
      if (orig.name.startsWith('Paint 1')) mat = lack
      else if (orig.name === 'Headlight') mat = fram
      else if (orig.name === 'Brakelight') mat = bak
      else if (orig.name === 'Glass') mat = new THREE.MeshPhysicalMaterial({ color: '#0c1214', roughness: 0.02, transparent: true, opacity: 0.5, ior: 1.8, depthWrite: false })
      else mat = medLampljus(orig.clone())
      // Avpackade koordinater, så att hjulen kan flyttas till sina nav
      const kalla = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
      const n = kalla.getAttribute('position').count
      const M = till.clone().multiply(o.matrixWorld)
      const NM = new THREE.Matrix3().getNormalMatrix(o.matrixWorld)
      const pos: number[][] = [[], [], [], []]
      const nor: number[][] = [[], [], [], []]
      const uv: number[][] = [[], [], [], []]
      const arHjul = /^(Tire|Rim|Brake$|Disc)/.test(orig.name)
      const p = [0, 1, 2].map(() => new THREE.Vector3())
      const q = new THREE.Vector3()
      for (let i = 0; i < n; i += 3) {
        for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(kalla.getAttribute('position'), i + k).applyMatrix4(M)
        const h = arHjul ? (p[0].z > 0 ? 0 : 2) + (p[0].x > 0 ? 0 : 1) : 0
        const nav = hjul[h].position
        for (let k = 0; k < 3; k++) {
          if (arHjul) p[k].set(p[k].x - nav.x, p[k].y - m.hjulradie, p[k].z - (h < 2 ? m.hjulbas / 2 : -m.hjulbas / 2))
          pos[h].push(p[k].x, p[k].y, p[k].z)
          q.fromBufferAttribute(kalla.getAttribute('normal'), i + k).applyMatrix3(NM).normalize()
          nor[h].push(q.x, q.y, q.z)
          const t = kalla.getAttribute('uv')
          uv[h].push(t ? t.getX(i + k) : 0, t ? t.getY(i + k) : 0)
        }
      }
      for (let h = 0; h < 4; h++) {
        if (!pos[h].length) continue
        const b = new THREE.BufferGeometry()
        b.setAttribute('position', new THREE.Float32BufferAttribute(pos[h], 3))
        b.setAttribute('normal', new THREE.Float32BufferAttribute(nor[h], 3))
        b.setAttribute('uv', new THREE.Float32BufferAttribute(uv[h], 2))
        const nat = new THREE.Mesh(b, mat)
        nat.castShadow = orig.name !== 'Glass'
        nat.receiveShadow = true
        if (orig.name === 'Glass') nat.renderOrder = 5
        if (!arHjul) grupp.add(nat)
        else if (orig.name === 'Brake') hjul[h].add(nat)
        else hjul[h].children[0].add(nat)
      }
    })
    return true
  }).catch((fel) => {
    hamtade.delete(fil)
    console.error('Bilen kunde inte hämtas', fel)
    return false
  })
  return {
    grupp, hjul, lack, klar,
    ljus(tant, bromsar) {
      fram.emissiveIntensity = tant ? 3 : 0.8
      bak.emissiveIntensity = bromsar ? (tant ? 5 : 2.4) : tant ? 1.1 : 0.1
    },
    slang() {
      slangd = true
      slapp(grupp)
    },
  }
}

export function slapp(grupp: THREE.Object3D) {
  grupp.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.geometry.dispose()
    for (const mat of [o.material].flat() as THREE.MeshStandardMaterial[]) {
      // Bilder från en hämtad modell delas och ligger kvar till nästa gång
      if (mat.map instanceof THREE.CanvasTexture) mat.map.dispose()
      if (mat.emissiveMap instanceof THREE.CanvasTexture) mat.emissiveMap.dispose()
      mat.dispose()
    }
  })
  grupp.removeFromParent()
}

function byggHjul(m: Bilmodell, grupp: THREE.Group) {
  const r = m.hjulradie
  const b = m.hjulbredd
  const modern = m.id === 'sport' || m.id === 'sedan' || m.id === 'suv'
  const falg = r * (modern ? 0.77 : m.flak ? 0.66 : 0.68)
  const v2 = (p: number[][]) => p.map(([x, y]) => new THREE.Vector2(x, y))
  const lathe = (p: number[][], n = 48) => new THREE.LatheGeometry(v2(p), n).rotateZ(-Math.PI / 2)

  // Däck med rundad skuldra och tre längsgående spår
  const profil: number[][] = [[falg - 0.004, -b / 2 + 0.012], [falg + 0.012, -b / 2 + 0.002]]
  const sk = 0.032
  profil.push([r * 0.9, -b / 2 - 0.004])
  for (let i = 0; i <= 5; i++) profil.push([r - sk + Math.sin((i / 5) * 1.5708) * sk, -b / 2 + sk - Math.cos((i / 5) * 1.5708) * sk])
  for (const x of [-0.25, 0, 0.25]) profil.push([r, x * b - 0.007], [r - 0.008, x * b - 0.005], [r - 0.008, x * b + 0.005], [r, x * b + 0.007])
  for (let i = 5; i >= 0; i--) profil.push([r - sk + Math.sin((i / 5) * 1.5708) * sk, b / 2 - sk + Math.cos((i / 5) * 1.5708) * sk])
  profil.push([r * 0.9, b / 2 + 0.004], [falg + 0.012, b / 2 - 0.002], [falg - 0.004, b / 2 - 0.012])
  const dack = lathe(profil, 56)

  const y1 = b / 2 - 0.004
  const falgdelar: THREE.BufferGeometry[] = [lathe([[falg - 0.03, -b / 2 + 0.02], [falg - 0.034, y1 - 0.045], [falg - 0.016, y1 - 0.012], [falg - 0.012, y1], [falg + 0.004, y1 + 0.001], [falg + 0.006, y1 - 0.012]]).toNonIndexed()]
  const hal: THREE.BufferGeometry[] = []
  const eker = (a0: number, a1: number, b0: number, b1: number, vinkel: number, djup: number) => {
    // Kilformad eker som buktar inåt mot navet
    const s = new THREE.Shape()
    s.moveTo(-b0 / 2, a0)
    s.lineTo(-b1 / 2, a1)
    s.lineTo(b1 / 2, a1)
    s.lineTo(b0 / 2, a0)
    s.closePath()
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 2, steps: 1 })
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const u = Math.max(0, Math.min(1, (p.getY(i) - a0) / (a1 - a0)))
      p.setZ(i, p.getZ(i) - 0.03 - djup * (1 - u) ** 1.5)
    }
    g.computeVertexNormals()
    g.rotateY(Math.PI / 2).rotateX(vinkel).translate(y1, 0, 0)
    falgdelar.push(g.index ? g.toNonIndexed() : g)
  }
  const nav = falg * 0.2
  const varv = Math.PI * 2
  if (m.id === 'sport') for (let i = 0; i < 10; i++) eker(nav * 0.7, falg - 0.012, 0.03, 0.02, (i / 10) * varv + (i % 2 ? 0.11 : -0.11), 0.035)
  else if (modern) for (let i = 0; i < 10; i++) eker(nav * 0.7, falg - 0.012, 0.034, 0.03, (Math.floor(i / 2) / 5) * varv + (i % 2 ? 0.15 : -0.15), 0.02)
  else if (m.retro || m.flak) for (let i = 0; i < 6; i++) eker(nav * 0.7, falg - 0.012, 0.055, 0.085, (i / 6) * varv, 0.008)
  else for (let i = 0; i < 7; i++) eker(nav * 0.7, falg - 0.012, 0.05, 0.06, (i / 7) * varv, 0.01)
  falgdelar.push(lathe([[0, y1 - 0.02], [nav * 0.62, y1 - 0.02], [nav * 0.7, y1 - 0.026], [nav * 1.25, y1 - 0.03], [nav * 1.35, y1 - 0.06]], 28).toNonIndexed())
  for (let i = 0; i < 5; i++) hal.push(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 6).rotateZ(Math.PI / 2).translate(y1 - 0.024, Math.cos((i / 5) * varv) * nav * 0.98, Math.sin((i / 5) * varv) * nav * 0.98))
  hal.push(lathe([[falg - 0.036, y1 - 0.05], [falg - 0.036, -b / 2 + 0.02], [0, -b / 2 + 0.02]], 28))
  const skivor = [new THREE.CylinderGeometry(falg * 0.76, falg * 0.76, 0.024, 36).rotateZ(Math.PI / 2).translate(y1 - 0.11, 0, 0)]
  const ok = new RoundedBoxGeometry(0.075, falg * 0.62, 0.085, 2, 0.02).translate(y1 - 0.108, 0, falg * 0.63)

  const std = (o: THREE.MeshStandardMaterialParameters) => medLampljus(new THREE.MeshStandardMaterial(o))
  const gummi = std({ color: '#141415', roughness: 0.88 })
  const metall = std({ color: m.id === 'sport' || m.vinge ? '#5d6165' : '#a4a9ac', roughness: 0.26, metalness: 0.85, side: THREE.DoubleSide })
  const morkt = std({ color: '#0e0f10', roughness: 0.8, side: THREE.DoubleSide })
  const stal = std({ color: '#84888b', roughness: 0.35, metalness: 0.9 })
  const okfarg = std({ color: m.id === 'sport' ? '#b01712' : '#55595c', roughness: 0.5 })
  const falgG = mergeGeometries(falgdelar)
  const halG = mergeGeometries(hal.map((g) => (g.index ? g.toNonIndexed() : g)))
  const ut: THREE.Group[] = []
  for (let i = 0; i < 4; i++) {
    const yttre = new THREE.Group()
    const snurr = new THREE.Group()
    const spegel = i % 2 === 1 ? Math.PI : 0
    const vand = new THREE.Group()
    vand.rotation.y = spegel
    for (const [g, mat] of [[dack, gummi], [falgG, metall], [halG, morkt], [skivor[0], stal]] as const) {
      const n = new THREE.Mesh(g, mat)
      n.castShadow = g === dack
      n.receiveShadow = true
      vand.add(n)
    }
    snurr.add(vand)
    const okn = new THREE.Mesh(ok, okfarg)
    okn.rotation.y = spegel
    yttre.add(snurr, okn)
    yttre.position.set(((i % 2 === 0 ? 1 : -1) * sparvidd(m)) / 2, r, (i < 2 ? 1 : -1) * (m.hjulbas / 2))
    grupp.add(yttre)
    ut.push(yttre)
  }
  return ut
}

export function sparvidd(m: Bilmodell) {
  return m.bredd - m.hjulbredd - 0.07
}
