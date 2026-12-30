import { korPa, uppdateraFall } from './valtbart'
import RAPIER from '@dimforge/rapier3d-compat'
import '@fontsource-variable/familjen-grotesk'
import '@fontsource-variable/sofia-sans-extra-condensed'
import '@fontsource-variable/sofia-sans-extra-condensed/wght-italic.css'
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { BILAR, LACKER } from './bilar'
import { byggBil, type Bilvisning } from './bilkaross'
import { Bilfysik, STEG } from './fysik'
import { Hud } from './hud'
import { Foljekamera } from './kamera'
import { aterstallningsplats, Karta, laddaFjarran, laddaIndex, narmasteGata, vattenniva } from './karta'
import { Narskugga } from './narskugga'
import { Ljus, Spegling, TIDER, type Tid } from './ljus'
import { Ljud } from './ljud'
import { Avgasrok, Sladdspar } from './spar'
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

const TIPS = [
  'Tunga bilar behöver längre bromssträcka. Bromsa före kurvan, inte i den.',
  'Håll in Skift för nitro. Tanken fylls på av sig själv.',
  'Kör du i älven sjunker bilen. Den ställs tillbaka på närmaste gata.',
  'Bakhjulsdrivna bilar sladdar på handbromsen. Släpp gasen för att fånga upp dem.',
  'Forsen hörs på långt håll. Följ ljudet till kraftverken.',
]
$('laddtips').textContent = TIPS[Math.floor(Math.random() * TIPS.length)]
$('laddvag').innerHTML = '<i></i>'.repeat(44)
/** Visar hur långt laddningen har kommit och låter webbläsaren hinna rita. */
async function framsteg(procent: number, text: string) {
  $('laddtext').textContent = text
  $('laddtal').textContent = String(procent)
  ;[...$('laddvag').children].forEach((e, i) => e.classList.toggle('pa', i < (procent / 100) * 44))
  await new Promise((r) => setTimeout(r, 30))
}

type Ort = 'trollhattan' | 'vargon'
/** Var man börjar: ungefärlig plats, gatan där, färdriktning och startsidans kameraplats och mål */
const ORTER: Record<Ort, { namn: string; nara: [number, number]; gata: string; riktning: number; vy: [number, number, number, number] }> = {
  trollhattan: { namn: 'Trollhättan', nara: [-40, 330], gata: 'Strandgatan', riktning: Math.PI, vy: [-168, -168, -134, -224] },
  vargon: { namn: 'Vargön', nara: [6935, -7974], gata: 'Lokes väg', riktning: Math.PI / 2, vy: [6930, -7970, 6938, -7993] },
}

async function starta() {
  await framsteg(6, 'Laddar kartan')
  const [index, fjarr] = await Promise.all([laddaIndex(), laddaFjarran(), RAPIER.init()])
  const karta = new Karta(index)
  await framsteg(34, 'Laddar typsnitt')
  await Promise.all(['850 32px', 'italic 850 32px'].map((f) => document.fonts.load(`${f} "Sofia Sans Extra Condensed Variable"`)).concat(document.fonts.load('600 16px "Familjen Grotesk Variable"'))).catch(() => {})
  await framsteg(42, 'Bygger staden')

  // --- Rendering -----------------------------------------------------------
  const renderare = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('duk'), antialias: true, powerPreference: 'high-performance' })
  renderare.toneMapping = THREE.NeutralToneMapping
  if (mobil) {
    // Mobilen har inget eget efterbehandlingssteg, så kontrast och mättnad läggs på direkt när ytorna ritas
    THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
      'vec3 CustomToneMapping( vec3 color ) { return color; }',
      `vec3 CustomToneMapping( vec3 color ) {
        vec3 c = NeutralToneMapping( color );
        float g = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = mix( vec3( g ), c, 0.94 );
        // Mjuk kurva: djupare skuggor och kvar i högdagrarna
        c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.34 );
        return max( c * vec3( 1.02, 1.0, 0.98 ), 0.0 );
      }`,
    )
    renderare.toneMapping = THREE.CustomToneMapping
    document.body.classList.add('mobil')
  }
  renderare.shadowMap.enabled = true
  // Att läsa av felloggen för varje program får bilden att stanna upp
  renderare.debug.checkShaderErrors = import.meta.env.DEV && location.hash === '#fel'
  renderare.shadowMap.type = THREE.PCFShadowMap
  let tathet = Math.min(devicePixelRatio, mobil ? 1.75 : 2)

  const scen = new THREE.Scene()
  const ljus = new Ljus(scen, renderare, mobil)
  const spegling = mobil ? null : new Spegling(renderare)
  const klocka = { tid: { value: 0 }, natt: { value: 0 } }

  // --- Värld och bil ------------------------------------------------------------
  const fysik = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  fysik.timestep = STEG
  // Motorn letar annars efter nya mjuka kroppar bland alla väggar i varje steg. Spelet har inga.
  fysik.mapNewSoftBodies = () => {}
  const handelser = new RAPIER.EventQueue(true)
  const varld = byggVarld(karta, fjarr, RAPIER, fysik, renderare, { mobil, ...klocka })
  scen.add(varld.grupp)
  let ort: Ort = minne('kt-ort') === 'vargon' ? 'vargon' : 'trollhattan'
  await varld.gorKlart(...ORTER[ort].nara, (a) => framsteg(Math.round(42 + a * 45), 'Bygger staden'))
  await framsteg(88, 'Ställer fram bilarna')
  const spar = new Sladdspar()
  const rok = new Avgasrok()
  scen.add(spar.nat, rok.nat)
  const hud = new Hud(karta)
  const kamera = new Foljekamera()
  // Bilen ligger i ett eget lager, så att den inte speglar sig själv
  kamera.kamera.layers.enable(1)
  kamera.mark = (x, z) => varld.terrang.hojd(x, z)
  const mark = { hojd: kamera.mark, vatten: (x: number, z: number) => vattenniva(karta, x, z) }

  // Sken runt starka ljus. Hoppas över på mobil, där det kostar för mycket.
  const komp = new EffectComposer(renderare, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4) }))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.15, 0.6, 1.0)
  komp.addPass(new RenderPass(scen, kamera.kamera))
  const narskugga = new Narskugga(kamera.kamera)
  komp.addPass(narskugga)
  komp.addPass(bloom)
  komp.addPass(new OutputPass())
  // Sista steget i bilden: mättnad, kontrast och mörkare hörn
  const ton = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, ton: { value: new THREE.Vector3(1, 1, 0) }, tid: klocka.tid },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 ton; uniform float tid; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(g), c, ton.x); c = (c - 0.42) * ton.y + 0.42;
        vec2 d = (vUv - 0.5) * vec2(1.05, 0.95); c *= 1.0 - ton.z * smoothstep(0.12, 0.62, dot(d, d) * 1.5);
        // Svagt filmkorn, starkast i mellantonerna
        float korn = fract(sin(dot(gl_FragCoord.xy + fract(tid) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        c += korn * 0.035 * (1.0 - 0.6 * abs(g * 2.0 - 1.0));
        gl_FragColor = vec4(c, 1.0); }`,
  })
  komp.addPass(ton)

  // Halvljus: ett brett sken per sida, på mobil ett gemensamt
  const halvljus = (mobil ? [0] : [0.6, -0.6]).map((x) => {
    const l = new THREE.SpotLight('#ffe9c8', 0, 75, 0.6, 0.75, 1.7)
    l.position.set(x, 0.7, 2.2)
    l.target.position.set(x * 1.3, -0.35, 16)
    return l
  })
  const ljud = new Ljud()

  const startplats = () => {
    const { nara: [x, z], gata, riktning } = ORTER[ort]
    const p = narmasteGata(karta.gator, x, z, (g) => g.n === gata && g.k !== 'pedestrian') ?? { x, z }
    return aterstallningsplats(karta, p.x, p.z, riktning)
  }

  let bilnr = Math.max(0, BILAR.findIndex((b) => b.id === minne('kt-bil')))
  let lacknr = Math.min(LACKER.length - 1, Math.max(0, Number(minne('kt-lack') ?? 3) || 0))
  let bil!: Bilfysik
  let visning!: Bilvisning
  const garage = new Map<string, Bilvisning>()
  let lage: 'start' | 'meny' | 'kor' = 'start'
  let harKort = false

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
  let minuter = 0
  let tidpunkt: Tid = (minne('kt-tid2') as Tid) in TIDER ? (minne('kt-tid2') as Tid) : 'kvall'
  const sattTid = (t: Tid) => {
    tidpunkt = t
    minne('kt-tid2', t)
    ljus.satt(t)
    varld.ljussatt(TIDER[t])
    for (const l of halvljus) l.intensity = TIDER[t].stralkastare * (mobil ? 400 : 190)
    bloom.strength = TIDER[t].bloom
    ton.uniforms.ton.value.fromArray(TIDER[t].ton)
    spegling?.om()
    minuter = TIDER[t].klocka
    $('tidikon').firstElementChild!.setAttribute('d', TIDER[t].lampor ? 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z' : 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19')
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
  const ritaMeny = () => {
    const m = BILAR[bilnr]
    $('bilnamn').textContent = m.namn
    $('biltext').textContent = m.text
    // Staplarna räknas ut från samma mått som körkänslan
    const andel = (v: number, a: number, b: number) => Math.max(0.12, Math.min(1, (v - a) / (b - a)))
    const staplar: [string, number][] = [
      ['Toppfart', andel(Math.cbrt((m.hk * 735) / (0.6 * m.cda)), 42, 98)],
      ['Acceleration', andel(m.hk / m.vikt, 0.02, 0.3)],
      ['Väghållning', andel(m.grepp - m.tpHojd * 0.35, 0.5, 1.02)],
      ['Vikt', andel(m.vikt, 700, 2500)],
    ]
    $('fakta').replaceChildren(
      ...staplar.map(([a, v]) => {
        const d = document.createElement('div')
        const dt = document.createElement('dt')
        const dd = document.createElement('dd')
        dt.textContent = a
        dd.style.setProperty('--v', `${Math.round(v * 100)}%`)
        dd.setAttribute('aria-label', `${Math.round(v * 10)} av 10`)
        d.append(dt, dd)
        return d
      }),
    )
    $('flikar').querySelectorAll('button').forEach((k, i) => {
      k.setAttribute('aria-pressed', String(i === bilnr))
      if (i === bilnr && lage === 'meny') k.scrollIntoView({ block: 'nearest', inline: 'center' })
    })
    $('lacker').querySelectorAll('button').forEach((k, i) => k.setAttribute('aria-pressed', String(i === lacknr)))
  }
  LACKER.forEach((l, i) => {
    const k = document.createElement('button')
    k.type = 'button'
    const ruta = document.createElement('i')
    ruta.style.backgroundColor = l.farg
    const namn = document.createElement('span')
    namn.textContent = l.namn
    k.append(ruta, namn)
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
  BILAR.forEach((m, i) => {
    const k = document.createElement('button')
    k.type = 'button'
    k.textContent = m.namn
    k.onclick = () => i !== bilnr && bladdra(i - bilnr)
    $('flikar').append(k)
  })
  $('forra').onclick = () => bladdra(-1)
  $('nasta').onclick = () => bladdra(1)

  const visaPekskarm = () => {
    document.body.classList.add('pekskarm')
    $('touch').hidden = false
    visaKontroller(true)
  }
  const visaKontroller = (pek: boolean) => {
    const rader = pek
      ? [['Sväng', 'Pilarna till vänster'], ['Gas och broms', 'Knapparna till höger'], ['Backa', 'Håll in Broms'], ['Nitro', 'Nitro'], ['Handbroms', 'Handbroms'], ['Kamera, ljud, paus', 'Ikonerna']]
      : [['Gas', 'W eller ↑'], ['Broms och back', 'S eller ↓'], ['Sväng', 'A D eller ← →'], ['Handbroms', 'Mellanslag'], ['Nitro', 'Skift eller N'], ['Ställ tillbaka bilen', 'R'], ['Byt kamera', 'C'], ['Ljud', 'M'], ['Paus', 'Esc']]
    $('tangenter').replaceChildren(...rader.flatMap(([a, b]) => {
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = a
      dd.textContent = b
      return [dt, dd]
    }))
  }
  visaKontroller(false)

  /** Byter mellan startsidan, garaget och körningen. */
  const visaLage = (nytt: typeof lage) => {
    lage = nytt
    $('start').hidden = nytt !== 'start'
    $('meny').hidden = nytt !== 'meny'
    $('hud').hidden = nytt !== 'kor'
    $('m-kor').hidden = harKort
    $('m-fortsatt').hidden = $('m-byt').hidden = !harKort
    if (nytt !== 'kor') {
      ljud.tysta()
      styrning.slapp()
    }
    visaPanel(null)
    ritaMeny()
    const forst = nytt === 'meny' ? $('kor') : $(harKort ? 'm-fortsatt' : 'm-kor')
    if (nytt !== 'kor' && !mobil) forst.focus({ preventScroll: true })
  }
  const visaPanel = (id: string | null) => {
    for (const k of $('menylista').querySelectorAll<HTMLElement>('[data-panel]')) {
      const pa = k.dataset.panel === id
      k.setAttribute('aria-expanded', String(pa))
      $(k.dataset.panel!).hidden = !pa
    }
  }
  /** Flyttar bilen till en annan ort. Området där byggs först. */
  let flyttar = false
  const bytOrt = async (o: Ort) => {
    if (flyttar || o === ort) return
    flyttar = true
    ort = o
    minne('kt-ort', o)
    $('laddar').hidden = false
    $('laddar').classList.remove('klar')
    await framsteg(5, `Kör till ${ORTER[o].namn}`)
    await varld.gorKlart(...ORTER[o].nara, (a) => framsteg(Math.round(5 + a * 93), `Bygger ${ORTER[o].namn}`))
    kamera.vyplats = ORTER[o].vy
    bil.flytta(startplats())
    spar.bryt()
    synka()
    $('laddar').classList.add('klar')
    setTimeout(() => ($('laddar').hidden = true), 600)
    flyttar = false
  }
  const oppnaGarage = () => {
    if (bil.iVatten > 0) return
    stallTillbaka()
    visaLage('meny')
  }
  const kor = () => {
    ljud.starta()
    harKort = true
    visaLage('kor')
    ;(document.activeElement as HTMLElement | null)?.blur()
    synka()
  }
  $('kor').onclick = $('m-fortsatt').onclick = kor
  $('m-kor').onclick = $('m-byt').onclick = oppnaGarage
  $('tillbaka').onclick = () => visaLage('start')
  $('omkallor').onclick = $('m-kallor').onclick = () => $<HTMLDialogElement>('kallor').showModal()
  for (const k of $('menylista').querySelectorAll<HTMLElement>('[data-panel]')) k.onclick = () => visaPanel(k.getAttribute('aria-expanded') === 'true' ? null : k.dataset.panel!)

  /** En rad knappar där en är vald */
  const segment = (id: string, val: [string, () => boolean, () => void][]) => {
    const rita = () => [...$(id).children].forEach((k, i) => k.setAttribute('aria-pressed', String(val[i][1]())))
    for (const [namn, , gor] of val) {
      const k = document.createElement('button')
      k.type = 'button'
      k.textContent = namn
      k.onclick = () => {
        gor()
        rita()
      }
      $(id).append(k)
    }
    rita()
    return rita
  }
  const vaxlaLjud = () => {
    $('k-ljud').setAttribute('aria-pressed', String(ljud.vaxla()))
    ritaLjud()
  }
  const ritaKamera = segment('kameror', ([['Långt', 'langt'], ['Nära', 'nara'], ['Huv', 'huv']] as const).map(([n, l]) => [n, () => kamera.lage === l, () => (kamera.lage = l)]))
  segment('orter', (Object.keys(ORTER) as Ort[]).map((o) => [ORTER[o].namn, () => ort === o, () => void bytOrt(o)]))
  const ritaLjud = segment('ljudval', [['På', () => ljud.pa, () => ljud.pa || vaxlaLjud()], ['Av', () => !ljud.pa, () => ljud.pa && vaxlaLjud()]])

  const handla = (h: Handling) => {
    if (h === 'ljud') vaxlaLjud()
    if (lage !== 'kor') {
      if (h === 'meny') {
        if (lage === 'meny') visaLage('start')
        else if (harKort && !$<HTMLDialogElement>('kallor').open) kor()
      }
      return
    }
    if (h === 'meny') visaLage('start')
    if (h === 'kamera') {
      kamera.byt()
      ritaKamera()
    }
    if (h === 'aterstall' && bil.iVatten === 0) stallTillbaka()
  }
  const styrning = new Styrning($('touch'), handla, visaPekskarm)
  for (const [id, h] of [['k-meny', 'meny'], ['k-kamera', 'kamera'], ['k-aterstall', 'aterstall'], ['k-ljud', 'ljud']] as const)
    $(id).onclick = (e) => {
      ;(e.currentTarget as HTMLElement).blur()
      handla(h)
    }
  addEventListener('keydown', (e) => {
    if (lage === 'start' && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
      const k = [...$('menylista').querySelectorAll('button')].filter((b) => !b.hidden)
      const i = k.indexOf(document.activeElement as HTMLButtonElement)
      k[(i + (e.code === 'ArrowDown' ? 1 : -1) + k.length) % k.length].focus()
    }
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
  kamera.vyplats = ORTER[ort].vy
  valjBil(startplats())

  // --- Spelslinga ----------------------------------------------------------------------
  const STILLA = { gas: 0, broms: 0, ratt: 0, handbroms: true }
  let forra = performance.now()
  let rest = 0
  let tid = 0
  let valtTid = 0
  let bildtid = 16
  let matning = 0

  const stega = (dt: number) => {
    // Vänta om marken under bilen inte hunnit byggas
    if (lage === 'start' || flyttar || !varld.klar(pos.x, pos.z)) return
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
      const vikt = korPa(pos, rot, hast, bil.modell.bredd, bil.modell.langd)
      if (vikt) {
        const F = (-vikt * bil.modell.vikt) / (bil.modell.vikt + vikt)
        bil.kropp.applyImpulse({ x: hast.x * F, y: 0, z: hast.z * F }, true)
        const styrka = Math.min(0.35, (hast.length() * Math.sqrt(vikt)) / 300)
        ljud.krock(styrka)
        kamera.stot(styrka)
      }
      uppdateraFall(STEG)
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

  const synfalt = new THREE.Frustum()
  const synmatris = new THREE.Matrix4()
  // Nya rutor får sina program klara i bakgrunden, med samma inställningar som när de ritas
  varld.kompilera = (g) => {
    renderare.setRenderTarget(mobil ? null : komp.renderTarget1)
    const klart = renderare.compileAsync(g, kamera.kamera, scen)
    renderare.setRenderTarget(null)
    return klart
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
    visning.grupp.visible = lage !== 'start' || harKort
    if (lage === 'start' && !harKort) kamera.vy(tid)
    else if (lage === 'start') kamera.folj(0, p, q, 0, hast, bil.modell, fysik, RAPIER, bil.kropp)
    else if (lage === 'meny') kamera.visaUpp(p, riktning(), tid, bil.modell)
    else {
      kamera.folj(dt, p, q, bil.fart, hast, bil.modell, fysik, RAPIER, bil.kropp, bil.nitroPa)
      hud.uppdatera(bil, p.x, p.z, riktning(), dt)
      const nu = Math.floor((minuter += dt / 2)) % 1440
      $('klocka').textContent = `${String(Math.floor(nu / 60)).padStart(2, '0')}:${String(nu % 60).padStart(2, '0')}`
      ljud.uppdatera(bil, true, Math.max(0, 1 - Math.hypot(p.x + 560, p.z - 190) / 260))
    }
    rok.uppdatera(dt, bil, p, q, innerHeight * tathet, ljus.nu.lampor > 0)
    klocka.tid.value = tid
    ljus.folj(kamera.kamera, mark.hojd(kamera.kamera.position.x, kamera.kamera.position.z))
    if (!flyttar) {
      kamera.kamera.updateMatrixWorld()
      varld.uppdatera(dt, kamera.kamera.position, p, synfalt.setFromProjectionMatrix(synmatris.multiplyMatrices(kamera.kamera.projectionMatrix, kamera.kamera.matrixWorldInverse)))
    }
    spegling?.uppdatera(renderare, scen, p)
    if (!mobil) komp.render(dt)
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
      if (bildtid > 24 && tathet > 1) {
        tathet = Math.max(1, tathet * 0.82)
        storlek()
      } else if (bildtid > 30) narskugga.enabled = false
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ljud.tysta()
      styrning.slapp()
    }
  })

  visaLage('start')
  await framsteg(100, 'Klart')
  $('laddar').classList.add('klar')
  setTimeout(() => ($('laddar').hidden = true), 600)

  // För automatiska tester i webbläsaren
  if (import.meta.env.DEV) Object.assign(window, { spel: { varld, bytOrt, oppnaGarage, kamera, karta, renderare, scen, stega, rita, sattTid, mark, get bil() { return bil }, pos } })
}

starta().catch((fel) => {
  console.error(fel)
  $('laddtext').textContent = 'Spelet kunde inte startas. Ladda om sidan, eller prova en annan webbläsare om det händer igen.'
})
