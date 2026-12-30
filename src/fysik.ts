import type RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import type { Bilmodell } from './bilar'
import { sparvidd } from './bilkaross'
import type { Underlag } from './varld'

export const STEG = 1 / 120
const G = 9.81

export interface Reglage {
  gas: number
  broms: number
  /** -1 höger, 1 vänster */ ratt: number
  handbroms: boolean
  nitro?: boolean
}

/** Markens höjd och vattenytan på en plats */
export interface Mark {
  hojd(x: number, z: number): number
  vatten(x: number, z: number): number | null
}
const PLATT: Mark = { hojd: () => 0, vatten: () => null }

export interface Hjul {
  fast: THREE.Vector3
  fram: boolean
  driven: boolean
  kontakt: boolean
  tryck: number
  forraTryck: number
  last: number
  varv: number
  vinkel: number
  /** 0–1, hur mycket däcket glider */ slir: number
  underlag: Underlag
  punkt: THREE.Vector3
}

const FRIKTION: Record<Underlag, number> = { asfalt: 1, sten: 0.92, grus: 0.72, gras: 0.55 }
const RULLMOTSTAND: Record<Underlag, number> = { asfalt: 0.014, sten: 0.02, grus: 0.035, gras: 0.09 }

/**
 * Bilarna är livligare än i verkligheten: mer drag, bättre grepp och en ratt som svarar direkt.
 * Skillnaderna mellan modellerna är kvar, men de svagaste får mest hjälp.
 */
const drag = (m: Bilmodell) => Math.max(1.15, 1.85 - m.hk * 0.0014)
const GREPP = 1.32

/** Däckets sidkraft som andel av greppet. Toppar vid ca 8 graders avdriftsvinkel och avtar sedan. */
export function dackkurva(vinkel: number) {
  return Math.sin(1.45 * Math.atan(11.5 * vinkel))
}

/** Motorns vridmoment i Nm vid fullgas. */
export function vridmoment(m: Bilmodell, varv: number) {
  if (varv > m.varvMax) return 0
  const x = varv / m.varvMax
  const topp = m.diesel ? 0.42 : 0.55
  const form = 1 - (m.diesel ? 1.35 : 1.0) * (x - topp) ** 2 * (x < topp ? 1.5 : 1)
  // Aldrig mer än vad effekten räcker till
  const grans = (m.hk * 735.5) / Math.max(60, (varv * Math.PI) / 30)
  return Math.min(m.nm * form, grans)
}

export class Bilfysik {
  kropp: RAPIER.RigidBody
  hjul: Hjul[]
  styrvinkel = 0
  vaxel = 1
  varv = 900
  gasUt = 0
  /** Kvar i tanken, 0–1 */ nitro = 1
  nitroPa = false
  bromsar = false
  /** m/s framåt */ fart = 0
  iVatten = 0
  private yta = 0
  readonly modell: Bilmodell
  private R: typeof RAPIER
  private varld: RAPIER.World
  private underlag: Map<number, Underlag>
  private vaxlar = 0
  private back = false
  private fjaderlangd = 0.2
  private styvhet: [number, number]
  private dampning: [number, number]
  private vilotryck = 0.1
  private mark: Mark
  private pos = new THREE.Vector3()
  private rot = new THREE.Quaternion()

  constructor(
    R: typeof RAPIER,
    varld: RAPIER.World,
    modell: Bilmodell,
    underlag: Map<number, Underlag>,
    plats: { x: number; z: number; riktning: number },
    mark: Mark = PLATT,
  ) {
    this.mark = mark
    this.R = R
    this.varld = varld
    this.modell = modell
    this.underlag = underlag
    const m = modell
    const L = m.langd
    const troghet = {
      x: (m.vikt * (L * L + m.hojd * m.hojd)) / 13,
      y: (m.vikt * (L * L + m.bredd * m.bredd)) / 12.5,
      z: (m.vikt * (m.bredd * m.bredd + m.hojd * m.hojd)) / 10,
    }
    // Kroppens origo ligger på marken mitt mellan axlarna
    const tpz = (m.viktFram - 0.5) * m.hjulbas
    this.kropp = varld.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(plats.x, mark.hojd(plats.x, plats.z) + 0.12, plats.z)
        .setRotation(this.lutning(plats))
        .setAdditionalMassProperties(m.vikt, { x: 0, y: m.tpHojd, z: tpz }, troghet, { x: 0, y: 0, z: 0, w: 1 })
        .setAngularDamping(0.12)
        .setCcdEnabled(true)
        .setCanSleep(false),
    )
    const mitt = m.overhang + m.hjulbas / 2 - L / 2
    const under = m.markfri + 0.06
    const midja = m.hytt[0][1]
    const form = (d: RAPIER.ColliderDesc, y: number, z: number) =>
      varld.createCollider(d.setTranslation(0, y, z).setDensity(0).setFriction(0.3).setRestitution(0.1).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m.vikt * 25), this.kropp)
    form(R.ColliderDesc.roundCuboid(m.bredd / 2 - 0.12, (midja - under) / 2 - 0.1, L / 2 - 0.12, 0.1), (midja + under) / 2, mitt)
    const [h0, h1] = [m.hytt[1][0], m.hytt.at(-2)![0]]
    form(R.ColliderDesc.roundCuboid(m.bredd / 2 - 0.25, (m.hojd - midja) / 2, (h1 - h0) / 2, 0.05), (midja + m.hojd) / 2 - 0.05, m.overhang + m.hjulbas / 2 - (h0 + h1) / 2)

    const lastF = (m.vikt * m.viktFram) / 2
    const lastB = (m.vikt * (1 - m.viktFram)) / 2
    const w = 2 * Math.PI * m.fjader
    this.styvhet = [lastF * w * w, lastB * w * w * 1.1]
    this.dampning = [2 * 0.42 * lastF * w, 2 * 0.42 * lastB * w]
    this.vilotryck = G / (w * w)
    const sx = sparvidd(m) / 2
    this.hjul = [0, 1, 2, 3].map((i) => ({
      fast: new THREE.Vector3(i % 2 === 0 ? sx : -sx, m.hjulradie + this.fjaderlangd, i < 2 ? m.hjulbas / 2 : -m.hjulbas / 2),
      fram: i < 2,
      driven: m.drivning === 'fyr' || (m.drivning === 'fram') === i < 2,
      kontakt: false,
      tryck: this.vilotryck,
      forraTryck: this.vilotryck,
      last: 0,
      varv: 0,
      vinkel: 0,
      slir: 0,
      underlag: 'asfalt' as Underlag,
      punkt: new THREE.Vector3(),
    }))
  }

  /** Hur långt hjulnavet sitter ovanför kroppens origo, för visningen. */
  hjulhojd(i: number) {
    return this.modell.hjulradie + this.hjul[i].tryck - this.vilotryck
  }

  flytta(plats: { x: number; z: number; riktning: number }) {
    this.kropp.setTranslation({ x: plats.x, y: this.mark.hojd(plats.x, plats.z) + 0.15, z: plats.z }, true)
    this.kropp.setRotation(this.lutning(plats), true)
    this.kropp.setLinvel({ x: 0, y: 0, z: 0 }, true)
    this.kropp.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.kropp.setLinearDamping(0)
    this.kropp.setAngularDamping(0.12)
    this.iVatten = 0
    this.vaxel = 1
    this.back = false
    this.styrvinkel = 0
    for (const h of this.hjul) h.varv = 0
  }

  /** Bilens läge på en plats, lutad som marken. */
  private lutning(p: { x: number; z: number; riktning: number }) {
    const d = 1.5
    const n = new THREE.Vector3(this.mark.hojd(p.x - d, p.z) - this.mark.hojd(p.x + d, p.z), 2 * d, this.mark.hojd(p.x, p.z - d) - this.mark.hojd(p.x, p.z + d)).normalize()
    const upp = new THREE.Vector3(0, 1, 0)
    const q = new THREE.Quaternion().setFromUnitVectors(upp, n).multiply(new THREE.Quaternion().setFromAxisAngle(upp, p.riktning))
    return { x: q.x, y: q.y, z: q.z, w: q.w }
  }

  get backar() {
    return this.back
  }

  get valtad() {
    const r = this.kropp.rotation()
    return 1 - 2 * (r.x * r.x + r.z * r.z) < 0.35
  }

  get kuggar() {
    return this.back ? 'R' : String(this.vaxel)
  }

  taBort() {
    this.varld.removeRigidBody(this.kropp)
  }

  steg(r: Reglage) {
    const m = this.modell
    const k = this.kropp
    const t = k.translation()
    const q = k.rotation()
    this.pos.set(t.x, t.y, t.z)
    this.rot.set(q.x, q.y, q.z, q.w)
    const fram = new THREE.Vector3(0, 0, 1).applyQuaternion(this.rot)
    const upp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.rot)
    const lv = k.linvel()
    const hast = new THREE.Vector3(lv.x, lv.y, lv.z)
    const v = (this.fart = hast.dot(fram))
    const avdrift = Math.abs(v) > 4 ? Math.atan2(hast.dot(new THREE.Vector3(1, 0, 0).applyQuaternion(this.rot)), Math.abs(v)) : 0

    if (this.vatten(hast)) return

    // --- Förarens reglage ------------------------------------------------
    if (r.broms > 0.1 && r.gas < 0.1 && v < 0.6) this.back = true
    if (r.gas > 0.1 && v > -0.6) this.back = false
    const gas = this.back ? r.broms : r.gas
    const broms = this.back ? r.gas : r.broms
    this.bromsar = broms > 0.05
    this.gasUt = gas

    // Rattutslaget begränsas till vad däcken orkar med i farten. Vid sladd släpps mer styrvinkel in åt rätt håll.
    const maxVinkel = 0.62
    const lim = Math.min(maxVinkel, Math.atan((m.hjulbas * m.grepp * GREPP * G) / Math.max(1, v * v)) + 0.085)
    const mal = Math.max(-maxVinkel, Math.min(maxVinkel, r.ratt * lim + (v > 4 ? avdrift * 0.55 : 0)))
    // Full ratt på en knapp fjärdedels sekund, oavsett fart
    const takt = (r.ratt === 0 ? lim / 0.13 + 0.8 : lim / 0.2 + 0.5) * STEG
    this.styrvinkel += Math.max(-takt, Math.min(takt, mal - this.styrvinkel))

    // --- Fjädring -----------------------------------------------------------
    const ner = upp.clone().negate()
    const max = this.fjaderlangd + m.hjulradie + this.vilotryck
    const normal = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)]
    this.hjul.forEach((h, i) => {
      const p = h.fast.clone().applyQuaternion(this.rot).add(this.pos)
      const traff = this.varld.castRayAndGetNormal(new this.R.Ray(p, ner), max, false, undefined, undefined, undefined, k)
      h.forraTryck = h.tryck
      if (traff && traff.normal.y > 0.5) {
        const langd = traff.timeOfImpact
        h.kontakt = true
        h.punkt.copy(p).addScaledVector(ner, langd)
        h.tryck = max - langd
        h.underlag = this.underlag.get(traff.collider.handle) ?? 'asfalt'
        normal[i].set(traff.normal.x, traff.normal.y, traff.normal.z)
      } else {
        h.kontakt = false
        h.tryck = Math.max(0, h.tryck - STEG * 1.5)
        h.last = 0
      }
    })
    for (let i = 0; i < 4; i++) {
      const h = this.hjul[i]
      if (!h.kontakt) continue
      const a = h.fram ? 0 : 1
      const andra = this.hjul[i ^ 1]
      const kravning = (h.tryck - andra.tryck) * this.styvhet[a] * 0.55
      const fart = Math.max(-3, Math.min(3, (h.tryck - h.forraTryck) / STEG))
      const bump = h.tryck > this.vilotryck + 0.12 ? (h.tryck - this.vilotryck - 0.12) * this.styvhet[a] * 6 : 0
      h.last = Math.max(0, Math.min(m.vikt * G * 1.6, h.tryck * this.styvhet[a] + fart * this.dampning[a] + kravning + bump))
    }

    // --- Drivlina -------------------------------------------------------------
    const drivna = this.hjul.filter((h) => h.driven)
    const hjulvarv = Math.abs(drivna.reduce((s, h) => s + h.varv, 0) / drivna.length)
    const utv = (this.back ? m.vaxlar[0] : m.vaxlar[this.vaxel - 1]) * m.slutvaxel
    const malvarv = Math.max(850 + gas * 900 * Math.max(0, 1 - Math.abs(v) / 5), (hjulvarv * utv * 30) / Math.PI)
    this.varv += (Math.min(malvarv, m.varvMax * 1.02) - this.varv) * Math.min(1, STEG * 14)
    this.vaxlar = Math.max(0, this.vaxlar - STEG)
    if (!this.back && this.vaxlar === 0) {
      const upp2 = m.varvMax * (0.62 + 0.33 * gas)
      const naraNer = (n: number) => (hjulvarv * m.vaxlar[n - 1] * m.slutvaxel * 30) / Math.PI
      const kors = this.hjul.some((h) => h.driven && h.slir > 0.6)
      if (this.varv > upp2 && this.vaxel < m.vaxlar.length && !kors) {
        this.vaxel++
        this.vaxlar = 0.2
      } else if (this.vaxel > 1 && naraNer(this.vaxel - 1) < m.varvMax * (0.42 + 0.3 * gas)) {
        this.vaxel--
        this.vaxlar = 0.17
      }
    }
    let kraft = 0
    if (this.vaxlar < 0.12 || this.back) kraft = gas * vridmoment(m, this.varv) * utv * 0.88 * drag(m)
    if (this.back) kraft = -Math.min(kraft, m.vikt * 3.2 * m.hjulradie) * (v < -9 ? 0 : 1)
    // Motorbroms
    if (gas < 0.05 && Math.abs(v) > 1.5) kraft -= Math.sign(v) * m.nm * 0.13 * utv
    // Nitro: en extra knuff som räcker några sekunder och sedan fylls på långsamt
    this.nitroPa = !!r.nitro && gas > 0.2 && !this.back && this.nitro > 0.02
    this.nitro = Math.max(0, Math.min(1, this.nitro + (this.nitroPa ? -STEG / 3.5 : r.nitro ? 0 : STEG / 14)))
    if (this.nitroPa && this.hjul.some((h) => h.kontakt)) {
      const F = m.vikt * 6 * STEG
      k.applyImpulse({ x: fram.x * F, y: fram.y * F, z: fram.z * F }, true)
    }
    const drivPerHjul = kraft / drivna.length / m.hjulradie

    // --- Däckkrafter ------------------------------------------------------------
    // Alla krafter räknas ut först och läggs på samtidigt, annars drar bilen snett
    const krafter: [THREE.Vector3, THREE.Vector3][] = []
    const tp = k.worldCom()
    this.hjul.forEach((h, i) => {
      if (!h.kontakt || h.last <= 0) {
        h.slir = 0
        h.varv += ((h.driven ? drivPerHjul : 0) * m.hjulradie) / 1.2 * STEG
        h.varv *= 1 - STEG * (broms > 0.1 ? 8 : 0.6)
        h.varv = Math.max(-150, Math.min(150, h.varv))
        h.vinkel += h.varv * STEG
        return
      }
      const n = normal[i]
      const vinkel = h.fram ? this.styrvinkel : 0
      const langs = fram.clone().applyAxisAngle(upp, vinkel)
      langs.addScaledVector(n, -langs.dot(n)).normalize()
      const tvars = new THREE.Vector3().crossVectors(n, langs)
      const vp = k.velocityAtPoint(h.punkt)
      const pv = new THREE.Vector3(vp.x, vp.y, vp.z)
      const vl = pv.dot(langs)
      const vt = pv.dot(tvars)
      // Greppet ökar lite långsammare än lasten, som på riktiga däck
      const nominell = (m.vikt * G) / 4
      const mu = m.grepp * GREPP * FRIKTION[h.underlag] * (1.06 - 0.06 * Math.min(2.5, h.last / nominell))
      const tak = mu * h.last
      const hjulmassa = h.last / G + 20
      const stopp = (hjulmassa / STEG) * 0.35

      let fx = h.driven ? drivPerHjul : 0
      let last = false
      if (broms > 0) {
        const fordelning = h.fram ? 0.66 : 0.34
        const b = Math.min((broms * m.vikt * G * 1.05 * fordelning) / 2, tak * 0.93) // låsningsfria bromsar
        fx -= Math.sign(vl) * Math.min(b, Math.abs(vl) * stopp)
      }
      if (r.handbroms && !h.fram) last = true
      fx -= Math.sign(vl) * Math.min(RULLMOTSTAND[h.underlag] * h.last, Math.abs(vl) * stopp)
      if (gas < 0.05 && !last && Math.abs(vl) < 0.5) fx -= vl * stopp * 0.15

      let ft: number
      let spinn = 0
      if (last) {
        // Låst hjul: kraften verkar rakt mot glidriktningen
        const g = Math.hypot(vl, vt)
        const f = Math.min(tak * 0.5, g * stopp)
        fx = g > 1e-4 ? (-vl / g) * f : 0
        ft = g > 1e-4 ? (-vt / g) * f : 0
        h.slir = Math.min(1, g / 5)
      } else {
        const alfa = Math.atan2(vt, Math.max(Math.abs(vl), 1.2))
        ft = -Math.sign(vt) * Math.min(Math.abs(dackkurva(alfa)) * tak, Math.abs(vt) * stopp)
        if (Math.abs(fx) > tak) {
          spinn = Math.min(1, Math.abs(fx) / tak - 1)
          fx = Math.sign(fx) * tak * (1 - 0.12 * spinn)
        }
        // Friktionscirkeln: den som gasar eller bromsar hårt får mindre sidgrepp
        const kvar = Math.sqrt(Math.max(0.1, 1 - (fx / tak) ** 2))
        ft = Math.sign(ft) * Math.min(Math.abs(ft), tak * kvar)
        h.slir = Math.max(spinn, Math.min(1, Math.max(0, Math.abs(alfa) - 0.13) * 4) * Math.min(1, Math.abs(v) / 5))
      }
      const malVarv = last ? 0 : vl / m.hjulradie + Math.sign(fx) * spinn * 32
      h.varv += (malVarv - h.varv) * Math.min(1, STEG * 45)
      h.vinkel += h.varv * STEG

      const kraft = n.clone().multiplyScalar(h.last).addScaledVector(langs, fx).addScaledVector(tvars, ft)
      // Angreppspunkten lyfts en bit mot tyngdpunkten, motsvarar hjulupphängningens krängningscentrum
      const p = h.punkt.clone()
      p.y += (tp.y - p.y) * 0.45
      krafter.push([kraft.multiplyScalar(STEG), p])
    })
    for (const [kraft, p] of krafter) k.applyImpulseAtPoint(kraft, p, true)

    // Hjälp på traven: bilen vrider sig dit ratten pekar. I en sladd släpper hjälpen, så att den går att hålla.
    const fast = this.hjul.filter((h) => h.kontakt).length / 4
    if (fast > 0.4 && Math.abs(v) > 1.5) {
      const w = k.angvel()
      const gir = w.x * upp.x + w.y * upp.y + w.z * upp.z
      const mest = (m.grepp * GREPP * G * 0.95) / Math.abs(v)
      let mal2 = Math.max(-mest, Math.min(mest, (v * Math.tan(this.styrvinkel)) / m.hjulbas))
      if (r.handbroms) mal2 = r.ratt * Math.min(2.3, mest * 1.9)
      const sladd = Math.abs(avdrift)
      const styrka = r.handbroms ? 4.5 : sladd > 0.22 ? 2.2 : 7
      const I = (m.vikt * (m.langd * m.langd + m.bredd * m.bredd)) / 12.5
      const T = Math.max(-9, Math.min(9, (mal2 - gir) * styrka)) * I * fast * STEG
      k.applyTorqueImpulse({ x: upp.x * T, y: upp.y * T, z: upp.z * T }, true)
    }

    // Luftmotstånd
    const fart = hast.length()
    if (fart > 0.5) k.applyImpulse(hast.multiplyScalar(-0.5 * 1.25 * m.cda * fart * STEG), true)
  }

  /** Hanterar bilen när den hamnat i vattnet. Ger true när däcken inte längre har kontakt med marken. */
  private vatten(hast: THREE.Vector3): boolean {
    // Vattenytan behöver bara slås upp när bilen är under marknivån
    if (this.iVatten === 0 && this.pos.y > this.mark.hojd(this.pos.x, this.pos.z) - 0.6) return false
    const yta = this.mark.vatten(this.pos.x, this.pos.z)
    if (yta !== null) this.yta = yta
    else if (this.iVatten === 0) return false
    if (this.iVatten === 0 && this.pos.y > this.yta + 0.6) return false
    const m = this.modell
    if (this.iVatten === 0) {
      this.kropp.setLinearDamping(1.6)
      this.kropp.setAngularDamping(1.8)
    }
    this.iVatten += STEG
    const under = Math.min(1, Math.max(0, (this.yta - this.pos.y) / 0.9))
    // Flyter först och tar sedan in vatten
    const lyft = under * m.vikt * G * Math.max(0.55, 1.5 - this.iVatten * 0.45)
    const p = new THREE.Vector3(0, m.tpHojd + 0.4, 0.25).applyQuaternion(this.rot).add(this.pos)
    this.kropp.applyImpulseAtPoint({ x: 0, y: lyft * STEG, z: 0 }, p, true)
    if (hast.y < -3) this.kropp.applyImpulse({ x: 0, y: under * m.vikt * 30 * STEG, z: 0 }, true)
    this.gasUt = 0
    this.varv = Math.max(0, this.varv - 1500 * STEG)
    for (const h of this.hjul) {
      h.kontakt = false
      h.slir = 0
      h.tryck = Math.max(0, h.tryck - STEG)
    }
    return true
  }
}
