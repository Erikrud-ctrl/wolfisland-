// Egna pass: bygg ett pass från noll, spara det som mall och kör det med dagens förutsättningar.

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { activeDrills, findDrill } from '../domain/bank'
import { buildSetup } from '../domain/build'
import { FORMATS } from '../domain/formats'
import { DEFAULT_MINUTES, buildOwnSession, momentIssue, ownFromBlock, ownTotal, slotFor, type OwnDraft, type OwnMoment, type OwnPass } from '../domain/own'
import { SLOT_LABEL, ageFits, type BuiltSlot } from '../domain/planner'
import { THEME_BY_ID, themesFor } from '../domain/themes'
import type { DrillDef, Phase, SessionCtx, ThemeId } from '../domain/types'
import { defaultInput, newId, type LastInput, type Store, type StoredOwn, type TeamCfg } from '../store'
import { Pill, Section, Stepper, TopBar, fmtDate, go } from './common'
import { DrillView } from './DrillView'
import { PitchThumb } from './Pitch'
import { ReviewForm, SessionBody, ctxLine } from './session'
import { Attendance } from './views'

const PHASE_LABEL: Record<Phase, string> = {
  warmup: 'Uppvärmning',
  skill: 'Färdighetsövning',
  game: 'Spelövning',
  match: 'Matchspel',
  gk: 'Målvaktsträning',
  prehab: 'Skadeförebyggande',
  fys: 'Fys',
}
const PHASES: Phase[] = ['warmup', 'skill', 'game', 'match', 'gk', 'prehab', 'fys']

/** Vilken typ av moment som brukar komma härnäst – förvalt filter när ett moment läggs till. */
function nextPhase(moments: OwnMoment[]): Phase | 'alla' {
  const last = moments.length ? findDrill(moments[moments.length - 1].drillId)?.phase : undefined
  if (!moments.length) return 'warmup'
  if (last === 'prehab' || last === 'warmup') return 'skill'
  if (last === 'skill') return 'game'
  if (last === 'game' || last === 'fys') return 'match'
  return 'alla'
}

export function previewCtx(team: TeamCfg, inp: LastInput, minutes: number): SessionCtx {
  return {
    age: team.age,
    format: team.format,
    players: inp.players,
    goalkeepers: Math.min(inp.goalkeepers, Math.max(0, inp.players - 2)),
    coaches: inp.coaches,
    space: inp.space,
    minutes,
  }
}

export const ISSUE_TEXT = {
  saknas: 'Övningen finns inte längre i banken',
  'for-fa': 'Går inte att genomföra med så här många spelare',
} as const

// ---------- Visa en övning innan den väljs ----------

function DrillScreen({ title, sub, def, ctx, onBack, footer }: { title: string; sub: string; def: DrillDef; ctx: SessionCtx; onBack: () => void; footer: ReactNode }) {
  const setup = buildSetup(def, ctx)
  return (
    <>
      <header className="topbar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Tillbaka">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="topbar-text">
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
      </header>
      <main className="has-footer">
        <div className="pills">
          {def.themes.map((t) => (
            <Pill key={t} tone="green">
              {THEME_BY_ID[t].name}
            </Pill>
          ))}
          {def.phase !== 'warmup' && def.phase !== 'match' && <Pill tone="muted">Steg {def.level}</Pill>}
        </div>
        {setup ? (
          <div className="card slot-body">
            <DrillView def={def} setup={setup} age={ctx.age} showGk={ctx.goalkeepers > 0} />
          </div>
        ) : (
          <>
            <p className="warn">Övningen går inte att genomföra med {ctx.players} spelare{def.phase === 'gk' ? ' utan målvakt' : ''}. Väljer du den ändå hoppas momentet över de dagar ni är så få.</p>
            <div className="card">
              <p className="drill-purpose">{def.purpose}</p>
              <ol className="steps">
                {def.steps.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ol>
            </div>
          </>
        )}
      </main>
      <footer className="footer-bar">{footer}</footer>
    </>
  )
}

// ---------- Välj övning ----------

function Picker({ store, ctx, initialPhase, onPick, onClose }: { store: Store; ctx: SessionCtx; initialPhase: Phase | 'alla'; onPick: (d: DrillDef) => void; onClose: () => void }) {
  const team = store.state.team as TeamCfg
  const [phase, setPhase] = useState<Phase | 'alla'>(initialPhase)
  const [theme, setTheme] = useState<ThemeId | 'alla'>('alla')
  const [show, setShow] = useState<'alla' | 'favoriter' | 'egna'>('alla')
  // Övningen som visas i sin helhet innan den väljs, och var i listan tränaren var.
  const [preview, setPreview] = useState<DrillDef | null>(null)
  const scroll = useRef(0)
  const { favorites, custom } = store.state
  const list = useMemo(() => {
    const fav = new Set(favorites)
    const own = new Set(custom.map((c) => c.id))
    const age = Math.max(6, team.age)
    return activeDrills()
      .filter((d) => ageFits(d, age) || own.has(d.id))
      .filter((d) => phase === 'alla' || d.phase === phase)
      .filter((d) => theme === 'alla' || d.themes.includes(theme) || (d.themes.length === 0 && (d.phase === 'warmup' || d.phase === 'match')))
      .filter((d) => (show === 'favoriter' ? fav.has(d.id) : show === 'egna' ? own.has(d.id) : true))
      .map((d) => ({ d, fav: fav.has(d.id), own: own.has(d.id), setup: buildSetup(d, ctx) }))
      // Favoriter och egna övningar överst, i övrigt bankens ordning.
      .sort((a, b) => Number(b.fav || b.own) - Number(a.fav || a.own))
  }, [favorites, custom, team.age, phase, theme, show, ctx])

  const open = (d: DrillDef) => {
    scroll.current = window.scrollY
    setPreview(d)
    window.scrollTo(0, 0)
  }
  const backToList = () => {
    setPreview(null)
    // Tillbaka till samma ställe i listan.
    requestAnimationFrame(() => window.scrollTo(0, scroll.current))
  }

  if (preview) {
    return (
      <DrillScreen
        title={preview.name}
        sub={`${PHASE_LABEL[preview.phase]} · visas för ${ctx.players} spelare`}
        def={preview}
        ctx={ctx}
        onBack={backToList}
        footer={
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => onPick(preview)}>
              Välj den här
            </button>
            <button type="button" className="btn btn-ghost" onClick={backToList}>
              Tillbaka till listan
            </button>
          </div>
        }
      />
    )
  }

  return (
    <>
      <header className="topbar">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Tillbaka till passet">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="topbar-text">
          <h1>Välj övning</h1>
          <p>
            {list.length} övningar · visas för {ctx.players} spelare
          </p>
        </div>
      </header>
      <main>
        <div className="seg seg-small seg-3" role="radiogroup" aria-label="Visa">
          {(['alla', 'favoriter', 'egna'] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={show === v} className={show === v ? 'is-on' : ''} onClick={() => setShow(v)}>
              {v === 'alla' ? 'Alla' : v === 'favoriter' ? 'Favoriter' : 'Egna'}
            </button>
          ))}
        </div>
        <div className="filters">
          <label>
            <span>Typ</span>
            <select value={phase} onChange={(e) => setPhase(e.target.value as Phase | 'alla')}>
              <option value="alla">Alla typer</option>
              {PHASES.map((p) => (
                <option key={p} value={p}>
                  {PHASE_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Tema</span>
            <select value={theme} onChange={(e) => setTheme(e.target.value as ThemeId | 'alla')}>
              <option value="alla">Alla teman</option>
              {themesFor(team.format).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ul className="bank-list">
          {list.map(({ d, fav, own, setup }) => (
            <li key={d.id}>
              <button type="button" className={`card pick${setup ? '' : ' is-off'}`} onClick={() => open(d)}>
                <small>
                  {fav ? '★ ' : ''}
                  {own ? 'Egen · ' : ''}
                  {PHASE_LABEL[d.phase]}
                  {d.themes[0] ? ` · ${THEME_BY_ID[d.themes[0]].name}` : ''}
                </small>
                <b>{d.name}</b>
                <span>{setup ? setup.summary : `Går inte att genomföra med ${ctx.players} spelare${d.phase === 'gk' ? ' utan målvakt' : ''}`}</span>
              </button>
            </li>
          ))}
        </ul>
        {list.length === 0 && <p className="muted center">Inga övningar matchar filtret.</p>}
      </main>
    </>
  )
}

// ---------- Bygg och redigera ----------

/** `draft` är ett förifyllt utkast (t.ex. kopierat från ett blockpass) och `backTo` vart tillbaka-knappen leder då. */
export function OwnEditor({ store, id, draft, backTo }: { store: Store; id?: string; draft?: OwnDraft; backTo?: string }) {
  const team = store.state.team as TeamCfg
  const existing = id ? store.state.own.find((o) => o.id === id) : undefined
  const base = store.state.last ?? defaultInput(team)
  const [name, setName] = useState(existing?.name ?? draft?.name ?? '')
  const [minutes, setMinutes] = useState(existing?.minutes ?? draft?.minutes ?? FORMATS[team.format].defaultMinutes)
  const [moments, setMoments] = useState<OwnMoment[]>(existing?.moments ?? draft?.moments ?? [])
  const [players, setPlayers] = useState(base.players)
  const [picker, setPicker] = useState<null | { replace?: string }>(null)
  // Momentet vars övning visas i sin helhet.
  const [viewing, setViewing] = useState<string | null>(null)
  const scroll = useRef(0)
  const [tried, setTried] = useState(false)

  const ctx = useMemo(() => previewCtx(team, { ...base, players }, minutes), [team, base, players, minutes])
  const total = ownTotal({ moments })
  const left = minutes - total

  if (id && !existing) {
    return (
      <>
        <TopBar title="Passet finns inte" backTo="" />
        <main>
          <p className="muted">Passet kunde inte hittas.</p>
        </main>
      </>
    )
  }

  const update = (mid: string, patch: Partial<OwnMoment>) => setMoments((cur) => cur.map((m) => (m.id === mid ? { ...m, ...patch } : m)))
  const move = (i: number, dir: -1 | 1) =>
    setMoments((cur) => {
      const j = i + dir
      if (j < 0 || j >= cur.length) return cur
      const next = [...cur]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })

  const restore = () => requestAnimationFrame(() => window.scrollTo(0, scroll.current))
  const openView = (mid: string) => {
    scroll.current = window.scrollY
    setViewing(mid)
    window.scrollTo(0, 0)
  }
  const openPicker = (replace?: string) => {
    if (!viewing) scroll.current = window.scrollY
    setViewing(null)
    setPicker({ replace })
    window.scrollTo(0, 0)
  }

  const viewed = viewing ? moments.find((m) => m.id === viewing) : undefined
  const viewedDef = viewed ? findDrill(viewed.drillId) : undefined
  if (viewed && viewedDef) {
    const nr = moments.indexOf(viewed) + 1
    const close = () => {
      setViewing(null)
      restore()
    }
    return (
      <DrillScreen
        title={viewedDef.name}
        sub={`Moment ${nr} av ${moments.length} · ${viewed.minutes} min`}
        def={viewedDef}
        ctx={ctx}
        onBack={close}
        footer={
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={close}>
              Tillbaka till passet
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => openPicker(viewed.id)}>
              Byt övning
            </button>
          </div>
        }
      />
    )
  }

  if (picker) {
    const replacing = picker.replace ? moments.find((m) => m.id === picker.replace) : undefined
    const replacingPhase = replacing ? findDrill(replacing.drillId)?.phase : undefined
    return (
      <Picker
        store={store}
        ctx={ctx}
        initialPhase={replacingPhase ?? nextPhase(moments)}
        onClose={() => {
          setPicker(null)
          restore()
        }}
        onPick={(d) => {
          if (replacing) update(replacing.id, { drillId: d.id })
          else setMoments((cur) => [...cur, { id: newId(), drillId: d.id, minutes: DEFAULT_MINUTES[d.phase] }])
          setPicker(null)
          // Ett nytt moment hamnar sist: visa slutet av listan. Vid byte: tillbaka till samma ställe.
          if (replacing) restore()
          else requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight))
        }}
      />
    )
  }

  const errors: string[] = []
  if (!name.trim()) errors.push('Ge passet ett namn.')
  if (moments.length === 0) errors.push('Lägg till minst ett moment.')

  const save = () => {
    setTried(true)
    if (errors.length) {
      window.scrollTo(0, 0)
      return
    }
    const pass: OwnPass = {
      id: existing?.id ?? `pass-${newId()}`,
      name: name.trim(),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      minutes: Math.max(minutes, total),
      moments,
    }
    store.saveOwn(pass)
    go(`eget/${pass.id}`, true)
  }

  return (
    <>
      <TopBar title={existing ? 'Redigera pass' : 'Bygg eget pass'} sub={draft && !existing ? 'Kopierat från ett blockpass – ändra fritt' : 'Välj moment, övningar och tid'} backTo={existing ? `eget/${existing.id}` : (backTo ?? '')} />
      <main className="has-footer">
        {tried && errors.length > 0 && (
          <div className="warn" role="alert">
            {errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </div>
        )}

        <label className="field">
          <span>Passets namn</span>
          <input className="text-input" type="text" value={name} maxLength={50} placeholder="t.ex. Tisdagspass inför derbyt" onChange={(e) => setName(e.target.value)} />
        </label>

        <div className="card form-card">
          <Stepper label="Passets längd" value={minutes} min={30} max={150} step={5} unit="min" onChange={setMinutes} />
          <Stepper label="Visa för antal spelare" hint="Bara förhandsvisning – fylls i på riktigt inför passet" value={players} min={2} max={40} onChange={setPlayers} />
        </div>

        <Section title="Moment" aside={<span className="muted">{total} av {minutes} min</span>}>
          {moments.length === 0 && <p className="muted">Passet är tomt. Börja med en uppvärmning och bygg vidare därifrån.</p>}
          <ol className="moments">
            {moments.map((m, i) => {
              const def = findDrill(m.drillId)
              const setup = def ? buildSetup(def, ctx) : null
              const issue = momentIssue(m, ctx)
              return (
                <li key={m.id} className={`card moment${issue ? ' has-issue' : ''}`}>
                  <div className="moment-top">
                    <button type="button" className="moment-main" onClick={() => (def ? openView(m.id) : openPicker(m.id))} aria-label={def ? `Visa övningen ${def.name}` : 'Välj en ny övning'}>
                      {setup && <PitchThumb scene={setup.scene} />}
                      <span className="moment-text">
                        <small>
                          {i + 1}. {def ? SLOT_LABEL[slotFor(def)] : 'Moment'}
                        </small>
                        <b>{def?.name ?? 'Borttagen övning'}</b>
                        <span>{issue ? ISSUE_TEXT[issue] : setup?.summary}</span>
                      </span>
                    </button>
                    <button type="button" className="moment-swap" onClick={() => openPicker(m.id)} aria-label={`Byt övning: ${def?.name ?? 'saknas'}`}>
                      Byt
                    </button>
                  </div>
                  <div className="moment-ctl">
                    <div className="mini-stepper" role="group" aria-label={`Minuter för ${def?.name ?? 'momentet'}`}>
                      <button type="button" onClick={() => update(m.id, { minutes: Math.max(1, m.minutes - 1) })} aria-label="Minska med en minut">
                        −
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={90}
                        value={m.minutes}
                        aria-label="Minuter"
                        onChange={(e) => {
                          const v = Math.round(Number(e.target.value))
                          if (Number.isFinite(v)) update(m.id, { minutes: Math.max(1, Math.min(90, v)) })
                        }}
                      />
                      <span>min</span>
                      <button type="button" onClick={() => update(m.id, { minutes: Math.min(90, m.minutes + 1) })} aria-label="Öka med en minut">
                        +
                      </button>
                    </div>
                    <div className="moment-tools">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Flytta upp">
                        ↑
                      </button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === moments.length - 1} aria-label="Flytta ner">
                        ↓
                      </button>
                      <button type="button" className="is-danger" onClick={() => setMoments((cur) => cur.filter((x) => x.id !== m.id))} aria-label="Ta bort momentet">
                        ✕
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
          <button type="button" className="btn btn-ghost btn-wide" onClick={() => openPicker()}>
            + Lägg till moment
          </button>
          {moments.length > 0 &&
            (left >= 0 ? (
              <p className="hint">
                Momenten tar {total} min. {left > 0 ? `${left} min blir över för samlingar och vätska.` : 'Ingen tid är avsatt för samlingar och vätska.'}
              </p>
            ) : (
              <p className="warn">Momenten är {-left} min längre än passet. Korta ett moment, eller spara – då förlängs passet till {total} min.</p>
            ))}
        </Section>
      </main>
      <footer className="footer-bar">
        <button type="button" className="btn btn-primary" onClick={save}>
          {existing ? 'Spara ändringarna' : 'Spara passet'}
        </button>
      </footer>
    </>
  )
}

/** Bygg ett eget pass med ett blockpass som utgångspunkt. */
export function OwnFromBlock({ store, blockId, index }: { store: Store; blockId: string; index: number }) {
  const team = store.state.team as TeamCfg
  const block = store.state.blocks.find((b) => b.id === blockId)
  const stored = block?.sessions[index]
  const draft = useMemo(
    () => (block && stored ? ownFromBlock(`${THEME_BY_ID[block.theme].name} – pass ${index + 1}`, stored.plan, stored.session, FORMATS[team.format].defaultMinutes) : undefined),
    [block, stored, index, team.format],
  )
  if (!block || !draft) return null
  return <OwnEditor store={store} draft={draft} backTo={stored?.session ? `block/${blockId}/${index}` : `block/${blockId}`} />
}

// ---------- Översikt över ett eget pass ----------

export function OwnDetail({ store, pass }: { store: Store; pass: StoredOwn }) {
  const team = store.state.team as TeamCfg
  const [confirm, setConfirm] = useState(false)
  const total = ownTotal(pass)
  // Skisserna visas för det antal spelare som senast angavs.
  const ctx = previewCtx(team, store.state.last ?? defaultInput(team), pass.minutes)
  return (
    <>
      <TopBar title={pass.name} sub={`Eget pass · ${pass.moments.length} moment · ${pass.minutes} min`} backTo="" />
      <main>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => go(pass.session ? `eget/${pass.id}/pass` : `eget/${pass.id}/infor`)}>
            {pass.session ? 'Öppna passet' : 'Inför passet'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => go(`plan/ny/eget/${pass.id}`)}>
            Planera på datum
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => go(`eget/${pass.id}/redigera`)}>
            Redigera
          </button>
        </div>

        <Section title="Moment" aside={<span className="muted">{total} min</span>}>
          <ol className="plain-list">
            {pass.moments.map((m, i) => {
              const def = findDrill(m.drillId)
              const setup = def ? buildSetup(def, ctx) : null
              return (
                <li key={m.id} className="card moment-row">
                  {setup && <PitchThumb scene={setup.scene} />}
                  <span className="slot-time">
                    <b>{m.minutes}</b>
                    <small>min</small>
                  </span>
                  <span className="slot-main">
                    <small>
                      {i + 1}. {def ? SLOT_LABEL[slotFor(def)] : 'Moment'}
                    </small>
                    <b>{def?.name ?? 'Borttagen övning'}</b>
                  </span>
                </li>
              )
            })}
          </ol>
        </Section>

        {pass.runs.length > 0 && (
          <Section title="Genomfört">
            <ul className="plain-list">
              {pass.runs.map((r, i) => (
                <li key={i} className="card">
                  <div className="card-head">
                    <b>{fmtDate(r.at)}</b>
                    {r.players > 0 && <Pill tone="muted">{r.players} spelare</Pill>}
                  </div>
                  <p className="review">
                    <span aria-label={`Betyg ${r.rating} av 5`}>{'★'.repeat(r.rating) + '☆'.repeat(5 - r.rating)}</span>
                    {r.note && <span> {r.note}</span>}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <div className="actions">
          {confirm ? (
            <div className="confirm">
              <p>Ta bort passet och dess anteckningar?</p>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    store.deleteOwn(pass.id)
                    go('', true)
                  }}
                >
                  Ta bort
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirm(false)}>
                  Avbryt
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="link link-danger" onClick={() => setConfirm(true)}>
              Ta bort passet
            </button>
          )}
        </div>
      </main>
    </>
  )
}

// ---------- Inför passet ----------

export function OwnPrep({ store, pass }: { store: Store; pass: StoredOwn }) {
  const team = store.state.team as TeamCfg
  const init: LastInput = pass.session
    ? { ...(store.state.last ?? defaultInput(team)), players: pass.session.ctx.players, goalkeepers: pass.session.ctx.goalkeepers, coaches: pass.session.ctx.coaches, space: pass.session.ctx.space }
    : (store.state.last ?? defaultInput(team))
  const [inp, setInp] = useState<LastInput>(init)
  const set = (patch: Partial<LastInput>) => setInp((p) => ({ ...p, ...patch }))
  const ctx = previewCtx(team, inp, pass.minutes)
  const built = buildOwnSession(pass, ctx)
  const none = built.session.slots.length === 0

  return (
    <>
      <TopBar title="Inför passet" sub={pass.name} backTo={`eget/${pass.id}`} />
      <main className="has-footer">
        <Attendance inp={inp} set={set} format={team.format} />
        {built.skipped.length > 0 && (
          <div className="warn" role="status">
            <p>
              <b>{built.skipped.length === 1 ? 'Ett moment hoppas över' : `${built.skipped.length} moment hoppas över`}</b> med de här förutsättningarna:
            </p>
            <ul className="plain">
              {built.skipped.map((s) => (
                <li key={s.moment.id}>
                  {s.name} – {ISSUE_TEXT[s.issue].toLowerCase()}
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
      <footer className="footer-bar">
        <button
          type="button"
          className="btn btn-primary"
          disabled={none}
          onClick={() => {
            store.setOwnSession(pass.id, built.session, { ...inp, goalkeepers: ctx.goalkeepers })
            go(`eget/${pass.id}/pass`, true)
          }}
        >
          {none ? 'Inget moment går att genomföra' : `Bygg passet för ${inp.players} spelare`}
        </button>
      </footer>
    </>
  )
}

// ---------- Passet ----------

export function OwnSessionView({ store, pass }: { store: Store; pass: StoredOwn }) {
  const session = pass.session
  if (!session) return null
  const base = `eget/${pass.id}/pass`
  const skipped = buildOwnSession(pass, session.ctx).skipped
  const actions = (b: BuiltSlot) => {
    const fav = store.state.favorites.includes(b.def.id)
    return (
      <button type="button" className={`btn btn-ghost${fav ? ' is-fav' : ''}`} aria-pressed={fav} onClick={() => store.toggleFavorite(b.def.id)}>
        {fav ? '★ Favorit' : '☆ Favorit'}
      </button>
    )
  }
  return (
    <>
      <TopBar title={pass.name} sub="Eget pass" backTo={`eget/${pass.id}`} />
      <main className="has-footer">
        <div className="card summary-card">
          <p className="ctx">{ctxLine(session)}</p>
          <div className="row row-links">
            <button type="button" className="link" onClick={() => go(`eget/${pass.id}/infor`)}>
              Ändra förutsättningar
            </button>
            <button type="button" className="link" onClick={() => go(`eget/${pass.id}/redigera`)}>
              Ändra passet
            </button>
          </div>
        </div>
        {skipped.length > 0 && (
          <div className="warn" role="status">
            <p>Hoppas över i dag: {skipped.map((s) => s.name).join(', ')}.</p>
          </div>
        )}
        <SessionBody session={session} actions={actions} />
      </main>
      <footer className="footer-bar">
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => go(`${base}/kor`)}>
            Starta passet
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => go(`${base}/klart`)}>
            Klart
          </button>
        </div>
      </footer>
    </>
  )
}

export function OwnReview({ store, pass }: { store: Store; pass: StoredOwn }) {
  return (
    <ReviewForm
      sub={pass.name}
      backTo={`eget/${pass.id}/pass`}
      saveLabel="Spara passet"
      onSave={(rating, note) => {
        store.finishOwn(pass.id, { at: new Date().toISOString(), rating, note })
        go(`eget/${pass.id}`, true)
      }}
    />
  )
}
