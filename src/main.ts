import RAPIER from '@dimforge/rapier3d-compat'
import '@fontsource-variable/overpass'
import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { BILAR, LACKER } from './bilar'
import { byggBil, type Bilvisning } from './bilkaross'
import { Bilfysik, STEG } from './fysik'
import { Hud } from './hud'
import { Foljekamera } from './kamera'
import { aterstallningsplats, laddaKarta, narmasteGata } from './karta'
import { Ljud } from './ljud'
import { Sladdspar } from './spar'
import './stil.css'
import { Styrning, type Handling } from './styrning'
import { byggVarld } from './varld'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const mobil = matchMedia('(pointer: coarse)').matches

function minne(nyckel: string, varde?: string): string | null {
  try {
    if (varde !== undefined) localStorage.setItem(nyckel, varde)
    return localStorage.getItem(nyckel)
  } catch {
    return null
  }
}

async function starta() {
  const [karta] = await Promise.all([laddaKarta(), RAPIER.init()])
  $('laddtext').textContent = 'Bygger staden …'
  await new Promise((r) => setTimeout(r, 30))

  // --- Rendering -----------------------------------------------------------
  const renderare = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('duk'), antialias: true, powerPreference: 'high-performance' })
  renderare.toneMapping = THREE.ACESFilmicToneMapping
  renderare.toneMappingExposure = 0.36
  renderare.shadowMap.enabled = true
  renderare.shadowMap.type = THREE.PCFShadowMap
  let tathet = Math.min(devicePixelRatio, mobil ? 1.5 : 2)

  const scen = new THREE.Scene()
  const solrikt = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(148))
  const himmel = new Sky()
  himmel.scale.setScalar(2000)
  const hu = himmel.material.uniforms
  hu.rayleigh.value = 1.5
  hu.mieCoefficient.value = 0.007
  hu.mieDirectionalG.value = 0.82
  hu.sunPosition.value.copy(solrikt)
  const pmrem = new THREE.PMREMGenerator(renderare)
  const himmelscen = new THREE.Scene()
  himmelscen.add(himmel)
  hu.showSunDisc.value = 0 // solskivan ger annars vita och svarta prickar i speglingarna
  scen.environment = pmrem.fromScene(himmelscen, 0, 1, 3000).texture
  hu.showSunDisc.value = 1
  scen.environmentIntensity = 0.6
  scen.add(himmel)
  scen.fog = new THREE.FogExp2('#c9d6df', 0.00085)

  const sol = new THREE.DirectionalLight('#ffe2b8', 8.5)
  sol.castShadow = true
  sol.shadow.mapSize.setScalar(mobil ? 1536 : 3072)
  const SK = mobil ? 55 : 85
  Object.assign(sol.shadow.camera, { left: -SK, right: SK, top: SK, bottom: -SK, near: 10, far: 420 })
  sol.shadow.bias = -0.0004
  sol.shadow.normalBias = 0.04
  scen.add(sol, sol.target)

  // --- Värld och bil ------------------------------------------------------------
  const fysik = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  fysik.timestep = STEG
  const handelser = new RAPIER.EventQueue(true)
  const varld = byggVarld(karta, RAPIER, fysik, { mobil })
  scen.add(varld.grupp)
  const spar = new Sladdspar()
  scen.add(spar.nat)
  const hud = new Hud(karta)
  const kamera = new Foljekamera()
  const ljud = new Ljud()

  // Startplats på Strandgatan om den finns, annars närmast mitten
  const start = narmasteGata(karta.gator, -40, 330, (g) => g.n === 'Strandgatan' && g.k !== 'pedestrian') ?? narmasteGata(karta.gator, 0, 0)!
  const startplats = aterstallningsplats(karta, start.x, start.z, Math.PI)

  let bilnr = Math.max(0, BILAR.findIndex((b) => b.id === minne('kt-bil')))
  let lacknr = Math.min(LACKER.length - 1, Math.max(0, Number(minne('kt-lack') ?? 3) || 0))
  let bil!: Bilfysik
  let visning!: Bilvisning
  let lage: 'meny' | 'kor' = 'meny'

  const pos = new THREE.Vector3()
  const rot = new THREE.Quaternion()
  const fpos = new THREE.Vector3()
  const frot = new THREE.Quaternion()
  const hast = new THREE.Vector3()
  const las = () => {
    const t = bil.kropp.translation()
    const r = bil.kropp.rotation()
    const v = bil.kropp.linvel()
    pos.set(t.x, t.y, t.z)
    rot.set(r.x, r.y, r.z, r.w)
    hast.set(v.x, v.y, v.z)
  }
  const riktning = () => {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(rot)
    return Math.atan2(f.x, f.z)
  }
  const synka = () => {
    las()
    fpos.copy(pos)
    frot.copy(rot)
    kamera.hoppa(riktning())
  }

  const valjBil = (plats: { x: number; z: number; riktning: number }) => {
    bil?.taBort()
    visning?.slang()
    bil = new Bilfysik(RAPIER, fysik, BILAR[bilnr], varld.underlag, plats)
    visning = byggBil(BILAR[bilnr], LACKER[lacknr].farg)
    scen.add(visning.grupp)
    synka()
    ritaMeny()
    minne('kt-bil', BILAR[bilnr].id)
  }
  const stallTillbaka = () => {
    las()
    const p = aterstallningsplats(karta, pos.x, pos.z, riktning())
    bil.flytta(p)
    spar.bryt()
    synka()
  }

  // --- Meny ------------------------------------------------------------------------
  const DRIFT = { fram: 'Fram', bak: 'Bak', fyr: 'Fyrhjul' }
  const ritaMeny = () => {
    const m = BILAR[bilnr]
    $('bilnamn').textContent = m.namn
    $('biltext').textContent = m.text
    $('fakta').replaceChildren(
      ...[['Effekt', `${m.hk} hk`], ['Vikt', `${m.vikt.toLocaleString('sv-SE')} kg`], ['Drivning', DRIFT[m.drivning]]].map(([a, b]) => {
        const d = document.createElement('div')
        const dt = document.createElement('dt')
        const dd = document.createElement('dd')
        dt.textContent = a
        dd.textContent = b
        d.append(dt, dd)
        return d
      }),
    )
    $('lacker').querySelectorAll('button').forEach((k, i) => k.setAttribute('aria-pressed', String(i === lacknr)))
  }
  LACKER.forEach((l, i) => {
    const k = document.createElement('button')
    k.type = 'button'
    k.style.backgroundColor = l.farg
    k.setAttribute('aria-label', l.namn)
    k.onclick = () => {
      lacknr = i
      visning.lack.color.set(l.farg)
      minne('kt-lack', String(i))
      ritaMeny()
    }
    $('lacker').append(k)
  })
  const bladdra = (n: number) => {
    bilnr = (bilnr + n + BILAR.length) % BILAR.length
    las()
    valjBil({ x: pos.x, z: pos.z, riktning: riktning() })
  }
  $('forra').onclick = () => bladdra(-1)
  $('nasta').onclick = () => bladdra(1)

  const visaPekskarm = () => {
    document.body.classList.add('pekskarm')
    $('touch').hidden = false
    $('hjalp').textContent = 'Styr med vänster tumme. Gas, broms och handbroms med höger. Håll gärna mobilen liggande.'
  }
  $('hjalp').textContent = 'Kör med piltangenterna eller WASD. Mellanslag är handbroms, R ställer tillbaka bilen, C byter kamera, M stänger av ljudet.'

  const oppnaMeny = () => {
    if (lage === 'meny' || bil.iVatten > 0) return
    lage = 'meny'
    // Bilen ställs tillbaka på gatan så att den går att visa upp och byta
    stallTillbaka()
    ljud.tysta()
    $('meny').hidden = false
    $('hud').hidden = true
    ;($('kor') as HTMLButtonElement).focus({ preventScroll: true })
  }
  const kor = () => {
    ljud.starta()
    lage = 'kor'
    $('meny').hidden = true
    $('hud').hidden = false
    ;(document.activeElement as HTMLElement | null)?.blur()
    styrning.slapp()
    synka()
  }
  $('kor').onclick = kor

  const handla = (h: Handling) => {
    if (h === 'ljud') {
      const pa = ljud.vaxla()
      $('k-ljud').textContent = pa ? 'Ljud på' : 'Ljud av'
      $('k-ljud').setAttribute('aria-pressed', String(pa))
    }
    if (lage === 'meny') {
      if (h === 'meny') kor()
      return
    }
    if (h === 'meny') oppnaMeny()
    if (h === 'kamera') kamera.byt()
    if (h === 'aterstall' && bil.iVatten === 0) stallTillbaka()
  }
  const styrning = new Styrning($('touch'), handla, visaPekskarm)
  for (const [id, h] of [['k-meny', 'meny'], ['k-kamera', 'kamera'], ['k-aterstall', 'aterstall'], ['k-ljud', 'ljud']] as const)
    $(id).onclick = (e) => {
      ;(e.currentTarget as HTMLElement).blur()
      handla(h)
    }
  addEventListener('keydown', (e) => {
    if (lage !== 'meny') return
    if (e.code === 'ArrowLeft') bladdra(-1)
    if (e.code === 'ArrowRight') bladdra(1)
    if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) kor()
  })
  if (mobil) visaPekskarm()

  const storlek = () => {
    renderare.setPixelRatio(tathet)
    renderare.setSize(innerWidth, innerHeight, false)
    kamera.kamera.aspect = innerWidth / innerHeight
    kamera.kamera.updateProjectionMatrix()
  }
  addEventListener('resize', storlek)
  storlek()
  valjBil(startplats)

  // --- Spelslinga ----------------------------------------------------------------------
  const STILLA = { gas: 0, broms: 0, ratt: 0, handbroms: true }
  let forra = performance.now()
  let rest = 0
  let tid = 0
  let valtTid = 0
  let bildtid = 16
  let matning = 0

  const stega = (dt: number) => {
    const reglage = lage === 'kor' ? styrning.las(dt) : STILLA
    rest += dt
    while (rest >= STEG) {
      rest -= STEG
      fpos.copy(pos)
      frot.copy(rot)
      const forutVatten = bil.iVatten
      bil.steg(reglage)
      if (forutVatten === 0 && bil.iVatten > 0) ljud.plask()
      fysik.step(handelser)
      handelser.drainContactForceEvents((e) => {
        const kraft = e.totalForceMagnitude() / (bil.modell.vikt * 9.81)
        // Bara riktiga smällar, inte när karossen glider längs en vägg
        const styrka = Math.min(1, (kraft - 3) / 45)
        if (styrka > 0.02) {
          ljud.krock(styrka)
          kamera.stot(styrka * 1.3)
        }
      })
      las()
      spar.uppdatera(bil, rot)
    }
    if (bil.iVatten > 2.4) $('vatten').classList.add('pa')
    if (bil.iVatten > 3.1) {
      stallTillbaka()
      setTimeout(() => $('vatten').classList.remove('pa'), 120)
    }
    if (bil.iVatten === 0) {
      valtTid = bil.valtad && hast.length() < 2 ? valtTid + dt : 0
      if (valtTid > 2.2) {
        valtTid = 0
        stallTillbaka()
      }
      if (pos.y < -0.5 && !hud.iVatten(pos.x, pos.z)) stallTillbaka()
    }
  }

  const rita = (dt: number) => {
    tid += dt
    const a = rest / STEG
    const p = fpos.clone().lerp(pos, a)
    const q = frot.clone().slerp(rot, a)
    visning.grupp.position.copy(p)
    visning.grupp.quaternion.copy(q)
    bil.hjul.forEach((h, i) => {
      const n = visning.hjul[i]
      n.position.y = bil.hjulhojd(i)
      n.rotation.y = h.fram ? bil.styrvinkel : 0
      n.children[0].rotation.x = h.vinkel
    })
    visning.bromsljus.emissiveIntensity = bil.bromsar ? 2.6 : 0.15
    if (lage === 'meny') kamera.visaUpp(p, riktning(), tid, bil.modell)
    else {
      kamera.folj(dt, p, q, bil.fart, hast, bil.modell, fysik, RAPIER, bil.kropp)
      hud.uppdatera(bil, p.x, p.z, riktning(), dt)
      ljud.uppdatera(bil, true)
    }
    // Skuggan följer bilen i hela steg, så att kanterna inte flimrar
    const kp = kamera.kamera.position
    const s = 4
    const fokus = new THREE.Vector3(0, 0, -1).applyQuaternion(kamera.kamera.quaternion).setY(0).normalize().multiplyScalar(SK * 0.55).add(kp)
    sol.target.position.set(Math.round(fokus.x / s) * s, 0, Math.round(fokus.z / s) * s)
    sol.position.copy(sol.target.position).addScaledVector(solrikt, 200)
    himmel.position.set(kp.x, 0, kp.z)
    varld.uppdatera(dt)
    renderare.render(scen, kamera.kamera)
  }

  renderare.setAnimationLoop((nu) => {
    const verklig = nu - forra
    forra = nu
    const dt = Math.min(0.05, Math.max(0, verklig / 1000))
    stega(dt)
    rita(dt)
    // Sänk upplösningen stegvis om enheten inte hinner med
    if (verklig < 250) bildtid += (verklig - bildtid) * 0.04
    if ((matning += dt) > 2.5) {
      matning = 0
      if (bildtid > 24 && tathet > 0.8) {
        tathet = Math.max(0.8, tathet * 0.82)
        storlek()
      }
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ljud.tysta()
      styrning.slapp()
    }
  })

  $('meny').hidden = false
  $('laddar').classList.add('klar')
  setTimeout(() => ($('laddar').hidden = true), 600)

  // För automatiska tester i webbläsaren
  if (import.meta.env.DEV) Object.assign(window, { spel: { kamera, karta, renderare, scen, stega, get bil() { return bil }, pos } })
}

starta().catch((fel) => {
  console.error(fel)
  $('laddtext').textContent = 'Spelet kunde inte startas. Ladda om sidan, eller prova en annan webbläsare om det händer igen.'
})
