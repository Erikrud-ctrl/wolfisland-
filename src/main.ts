import RAPIER from '@dimforge/rapier3d-compat'
import '@fontsource-variable/overpass'
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { BILAR, LACKER } from './bilar'
import { byggBil, type Bilvisning } from './bilkaross'
import { Bilfysik, STEG } from './fysik'
import { Hud } from './hud'
import { Foljekamera } from './kamera'
import { aterstallningsplats, laddaKarta, narmasteGata, vattenniva } from './karta'
import { Ljus, TIDER, type Tid } from './ljus'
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
  renderare.shadowMap.enabled = true
  renderare.shadowMap.type = THREE.PCFShadowMap
  let tathet = Math.min(devicePixelRatio, mobil ? 1.5 : 2)

  const scen = new THREE.Scene()
  const ljus = new Ljus(scen, renderare, mobil)
  const klocka = { tid: { value: 0 }, natt: { value: 0 } }

  // --- Värld och bil ------------------------------------------------------------
  const fysik = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  fysik.timestep = STEG
  const handelser = new RAPIER.EventQueue(true)
  const varld = byggVarld(karta, RAPIER, fysik, { mobil, ...klocka })
  scen.add(varld.grupp)
  const spar = new Sladdspar()
  scen.add(spar.nat)
  const hud = new Hud(karta)
  const kamera = new Foljekamera()
  kamera.mark = (x, z) => varld.terrang.hojd(x, z)
  const mark = { hojd: kamera.mark, vatten: (x: number, z: number) => vattenniva(karta, x, z) }

  // Sken runt starka ljus. Hoppas över på mobil, där det kostar för mycket.
  const komp = new EffectComposer(renderare, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.55, 1.9)
  komp.addPass(new RenderPass(scen, kamera.kamera))
  komp.addPass(bloom)
  komp.addPass(new OutputPass())

  // Halvljus: ett brett sken per sida, på mobil ett gemensamt
  const halvljus = (mobil ? [0] : [0.6, -0.6]).map((x) => {
    const l = new THREE.SpotLight('#ffe9c8', 0, 75, 0.6, 0.75, 1.7)
    l.position.set(x, 0.7, 2.2)
    l.target.position.set(x * 1.3, -0.35, 16)
    return l
  })
  const ljud = new Ljud()

  // Startplats på Strandgatan om den finns, annars närmast mitten
  const start = narmasteGata(karta.gator, -40, 330, (g) => g.n === 'Strandgatan' && g.k !== 'pedestrian') ?? narmasteGata(karta.gator, 0, 0)!
  const startplats = aterstallningsplats(karta, start.x, start.z, Math.PI)

  let bilnr = Math.max(0, BILAR.findIndex((b) => b.id === minne('kt-bil')))
  let lacknr = Math.min(LACKER.length - 1, Math.max(0, Number(minne('kt-lack') ?? 3) || 0))
  let bil!: Bilfysik
  let visning!: Bilvisning
  const garage = new Map<string, Bilvisning>()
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
    visning?.grupp.removeFromParent()
    bil = new Bilfysik(RAPIER, fysik, BILAR[bilnr], varld.underlag, plats, mark)
    // Byggda bilar sparas, så att det går snabbt att bläddra tillbaka. Mobiler sparar bara de senaste.
    const id = BILAR[bilnr].id
    visning = garage.get(id) ?? byggBil(BILAR[bilnr], LACKER[lacknr].farg, mobil)
    garage.delete(id)
    garage.set(id, visning)
    if (garage.size > (mobil ? 3 : BILAR.length)) {
      const [aldst, v] = garage.entries().next().value!
      v.slang()
      garage.delete(aldst)
    }
    visning.lack.color.set(LACKER[lacknr].farg)
    scen.add(visning.grupp)
    const m = BILAR[bilnr]
    for (const l of halvljus) {
      l.position.y = m.framljus.y
      l.position.z = m.hjulbas / 2 + m.overhang + 0.05
      visning.grupp.add(l, l.target)
    }
    synka()
    ritaMeny()
    minne('kt-bil', BILAR[bilnr].id)
    const v = visning
    let framme = false
    if (v.klar) setTimeout(() => !framme && visning === v && ($('biltext').textContent = 'Hämtar 3D-modellen …'), 60)
    v.klar?.then((ok) => {
      framme = true
      if (!ok) garage.delete(m.id)
      if (visning !== v) return
      if (ok) ritaMeny()
      else $('biltext').textContent = 'Bilen kunde inte hämtas. Kontrollera uppkopplingen, eller välj en annan bil.'
    })
  }
  const stallTillbaka = () => {
    las()
    const p = aterstallningsplats(karta, pos.x, pos.z, riktning())
    bil.flytta(p)
    spar.bryt()
    synka()
  }

  // --- Tid på dygnet -------------------------------------------------------------
  let tidpunkt: Tid = (minne('kt-tid') as Tid) in TIDER ? (minne('kt-tid') as Tid) : 'kvall'
  const sattTid = (t: Tid) => {
    tidpunkt = t
    minne('kt-tid', t)
    ljus.satt(t)
    varld.ljussatt(TIDER[t])
    for (const l of halvljus) l.intensity = TIDER[t].stralkastare * (mobil ? 520 : 300)
    bloom.strength = TIDER[t].bloom
    $('tider').querySelectorAll('button').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.t === t)))
  }
  for (const t of Object.keys(TIDER) as Tid[]) {
    const k = document.createElement('button')
    k.type = 'button'
    k.dataset.t = t
    k.textContent = TIDER[t].namn
    k.onclick = () => sattTid(t)
    $('tider').append(k)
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
  $('omkallor').onclick = () => $<HTMLDialogElement>('kallor').showModal()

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
    komp.setPixelRatio(tathet)
    komp.setSize(innerWidth, innerHeight)
    kamera.kamera.aspect = innerWidth / innerHeight
    kamera.kamera.updateProjectionMatrix()
  }
  addEventListener('resize', storlek)
  storlek()
  sattTid(tidpunkt)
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
      if (pos.y < mark.hojd(pos.x, pos.z) - 1.4 && mark.vatten(pos.x, pos.z) === null) stallTillbaka()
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
    visning.ljus(ljus.nu.stralkastare > 0, lage === 'kor' && bil.bromsar, bil.backar)
    if (lage === 'meny') kamera.visaUpp(p, riktning(), tid, bil.modell)
    else {
      kamera.folj(dt, p, q, bil.fart, hast, bil.modell, fysik, RAPIER, bil.kropp)
      hud.uppdatera(bil, p.x, p.z, riktning(), dt)
      ljud.uppdatera(bil, true, Math.max(0, 1 - Math.hypot(p.x + 560, p.z - 190) / 260))
    }
    klocka.tid.value = tid
    ljus.folj(kamera.kamera, mark.hojd(p.x, p.z))
    varld.uppdatera(dt, kamera.kamera.position)
    if (ljus.nu.bloom > 0 && !mobil) komp.render(dt)
    else renderare.render(scen, kamera.kamera)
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
  if (import.meta.env.DEV) Object.assign(window, { spel: { kamera, karta, renderare, scen, stega, rita, sattTid, mark, get bil() { return bil }, pos } })
}

starta().catch((fel) => {
  console.error(fel)
  $('laddtext').textContent = 'Spelet kunde inte startas. Ladda om sidan, eller prova en annan webbläsare om det händer igen.'
})
