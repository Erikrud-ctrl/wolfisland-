// Planering i förväg: lägg ett pass på ett datum, se det i listan över kommande pass och kör det på träningsdagen.

import { useMemo, useState } from 'react'
import { buildOwnSession } from '../domain/own'
import { byWhen, daysUntil, isDate, isoDate, sameSource, whenLabel, type PlanSource } from '../domain/plan'
import { LEVEL_LABEL, buildSession, keptDrills, type BuiltSlot } from '../domain/planner'
import { THEME_BY_ID } from '../domain/themes'
import type { SessionCtx } from '../domain/types'
import { defaultInput, isFinished, newId, type LastInput, type Planned, type Store, type TeamCfg } from '../store'
import { Pill, Section, TopBar, go } from './common'
import { ISSUE_TEXT, previewCtx } from './own'
import { PlanDateCard } from './PlanDateCard'
import { ReviewForm, RunView, SessionBody, ctxLine } from './session'
import { Attendance } from './views'

interface Resolved {
  plan: Planned
  title: string
  sub: string
  /** Adressen som öppnar passet. */
  to: string
}

/** Slå upp vad varje planerat pass pekar på. Planeringar vars pass har tagits bort eller genomförts faller bort. */
export function resolvePlanned(store: Store): Resolved[] {
  const out: Resolved[] = []
  for (const plan of [...store.state.planned].sort(byWhen)) {
    const src = plan.source
    if (src.kind === 'own') {
      const pass = store.state.own.find((o) => o.id === src.ownId)
      if (!pass) continue
      out.push({ plan, title: pass.name, sub: `Eget pass · ${pass.moments.length} moment · ${plan.input.players} spelare`, to: `plan/${plan.id}` })
    } else {
      const block = store.state.blocks.find((b) => b.id === src.blockId)
      const stored = block?.sessions[src.index]
      if (!block || !stored || stored.done) continue
      out.push({
        plan,
        title: THEME_BY_ID[block.theme].name,
        // Antalet kan ha justerats i passet efter att det planerades.
        sub: `Pass ${src.index + 1} av ${block.sessions.length} · ${stored.session?.ctx.players ?? plan.input.players} spelare`,
        to: stored.session ? `block/${block.id}/${src.index}` : `block/${block.id}/${src.index}/infor`,
      })
    }
  }
  return out
}

// ---------- Listan på startsidan ----------

export function Upcoming({ store }: { store: Store }) {
  const list = resolvePlanned(store)
  const today = isoDate()
  const canPlan = store.state.own.length > 0 || store.state.blocks.some((b) => !isFinished(b))
  if (list.length === 0 && !canPlan) return null
  return (
    <Section
      title="Kommande pass"
      aside={
        list.length > 0 ? (
          <button type="button" className="link" onClick={() => go('plan/ny')}>
            Planera pass
          </button>
        ) : undefined
      }
    >
      {list.length === 0 ? (
        <button type="button" className="card nav-card" onClick={() => go('plan/ny')}>
          <span>
            <b>Planera ett pass</b>
            <small>Lägg ett pass på ett datum och se material och lagindelning i förväg</small>
          </span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : (
        list.map((r) => {
          const n = daysUntil(r.plan.date, today)
          return (
            <button type="button" key={r.plan.id} className={`card nav-card upcoming${n === 0 ? ' is-today' : ''}${n < 0 ? ' is-past' : ''}`} onClick={() => go(r.to)}>
              <span>
                <small className="when">
                  {whenLabel(r.plan, today)}
                  {n < 0 ? ' · inte genomfört' : ''}
                </small>
                <b>{r.title}</b>
                <small>{r.sub}</small>
                {r.plan.note && <small className="note">{r.plan.note}</small>}
              </span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )
        })
      )}
    </Section>
  )
}

// ---------- Planera ett pass ----------

interface Choice {
  key: string
  source: PlanSource
  label: string
  sub: string
  /** Redan planerat på ett annat datum. */
  taken?: string
}

function keyOf(s: PlanSource): string {
  return s.kind === 'own' ? `eget/${s.ownId}` : `block/${s.blockId}/${s.index}`
}

export function PlanNew({ store, preset }: { store: Store; preset?: string }) {
  const team = store.state.team as TeamCfg
  const today = isoDate()
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('')
  const [note, setNote] = useState('')
  const [inp, setInp] = useState<LastInput>(store.state.last ?? defaultInput(team))
  const set = (patch: Partial<LastInput>) => setInp((p) => ({ ...p, ...patch }))
  const [tried, setTried] = useState(false)

  const choices = useMemo(() => {
    const out: { group: string; items: Choice[] }[] = []
    const blocks: Choice[] = []
    for (const b of store.state.blocks) {
      // Högst de tre närmaste passen per block, så att listan går att överblicka.
      let shown = 0
      b.sessions.forEach((s, i) => {
        if (s.done || shown >= 3) return
        shown++
        const source: PlanSource = { kind: 'block', blockId: b.id, index: i }
        const already = store.state.planned.find((p) => sameSource(p.source, source))
        blocks.push({ key: keyOf(source), source, label: THEME_BY_ID[b.theme].name, sub: `Pass ${i + 1} av ${b.sessions.length} · ${LEVEL_LABEL[s.plan.level]}`, taken: already ? whenLabel(already, today) : undefined })
      })
    }
    if (blocks.length) out.push({ group: 'Pass i block', items: blocks })
    const own: Choice[] = store.state.own.map((o) => {
      const source: PlanSource = { kind: 'own', ownId: o.id }
      return { key: keyOf(source), source, label: o.name, sub: `Eget pass · ${o.moments.length} moment · ${o.minutes} min` }
    })
    if (own.length) out.push({ group: 'Egna pass', items: own })
    return out
  }, [store.state.blocks, store.state.own, store.state.planned, today])

  const all = choices.flatMap((g) => g.items)
  const [picked, setPicked] = useState<string>(() => (preset && all.some((c) => c.key === preset && !c.taken) ? preset : ''))
  const choice = all.find((c) => c.key === picked)

  const errors: string[] = []
  if (!isDate(date)) errors.push('Välj ett datum.')
  if (!choice) errors.push('Välj vilket pass som ska planeras.')
  if (inp.players < 4) errors.push('Ange minst fyra spelare.')

  const save = () => {
    setTried(true)
    if (errors.length || !choice) {
      window.scrollTo(0, 0)
      return
    }
    const goalkeepers = Math.min(inp.goalkeepers, Math.max(0, inp.players - 2))
    const input: LastInput = { ...inp, goalkeepers }
    const plan: Planned = { id: `plan-${newId()}`, date, time, source: choice.source, input, note: note.trim() }
    const src = choice.source
    if (src.kind === 'block') {
      const block = store.state.blocks.find((b) => b.id === src.blockId)
      const stored = block?.sessions[src.index]
      if (!block || !stored) return
      // Passet byggs direkt med förväntat antal, så att material och lagindelning syns i förväg.
      const ctx: SessionCtx = { age: block.age, format: block.format, players: input.players, goalkeepers, coaches: input.coaches, space: input.space, minutes: input.minutes }
      const options = { ...input.options, gkMoment: input.options.gkMoment && goalkeepers > 0 }
      const session = buildSession(stored.plan, block.theme, ctx, options, `${block.id}-${src.index}`, keptDrills(stored.session))
      store.setSession(block.id, src.index, session, input)
      store.addPlanned(plan)
      go(`block/${block.id}/${src.index}`, true)
    } else {
      store.addPlanned(plan)
      go(`plan/${plan.id}`, true)
    }
  }

  if (all.length === 0) {
    return (
      <>
        <TopBar title="Planera pass" backTo="" />
        <main>
          <div className="empty">
            <h2>Inget att planera än</h2>
            <p>Starta ett block eller bygg ett eget pass först. Sedan kan du lägga passen på datum.</p>
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => go('block/nytt')}>
                Starta ett block
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => go('eget/ny')}>
                Bygg eget pass
              </button>
            </div>
          </div>
        </main>
      </>
    )
  }

  return (
    <>
      <TopBar title="Planera pass" sub="Lägg ett pass på ett datum" backTo="" />
      <main className="has-footer">
        {tried && errors.length > 0 && (
          <div className="warn" role="alert">
            {errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </div>
        )}

        <Section title="När?">
          <div className="age-range">
            <label className="field">
              <span>Datum</span>
              <input className="text-input" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="field">
              <span>Tid (valfritt)</span>
              <input className="text-input" type="time" value={time} onChange={(e) => setTime(/^\d{2}:\d{2}$/.test(e.target.value) ? e.target.value : '')} />
            </label>
          </div>
        </Section>

        {choices.map((g) => (
          <Section key={g.group} title={g.group}>
            <div className="option-list" role="radiogroup" aria-label={g.group}>
              {g.items.map((c) => (
                <button key={c.key} type="button" role="radio" aria-checked={picked === c.key} disabled={!!c.taken} className={`theme${picked === c.key ? ' is-on' : ''}`} onClick={() => setPicked(c.key)}>
                  <span className="theme-name">
                    {c.label}
                    {c.taken && <Pill tone="muted">Planerat {c.taken.toLowerCase()}</Pill>}
                  </span>
                  <span className="theme-short">{c.sub}</span>
                </button>
              ))}
            </div>
          </Section>
        ))}

        <label className="field">
          <span>Anteckning (valfritt)</span>
          <textarea className="text-input" rows={2} maxLength={200} value={note} placeholder="t.ex. fokus på vänsterfot, ta med extra västar" onChange={(e) => setNote(e.target.value)} />
        </label>

        <p className="lead">Hur många räknar du med? Du ändrar till rätt antal på plats, och dina val av övningar ligger kvar.</p>
        <Attendance inp={inp} set={set} format={team.format} />
      </main>
      <footer className="footer-bar">
        <button type="button" className="btn btn-primary" onClick={save}>
          Planera passet
        </button>
      </footer>
    </>
  )
}

// ---------- Ett planerat eget pass ----------

function useOwnPlan(store: Store, plan: Planned) {
  const team = store.state.team as TeamCfg
  const ownId = plan.source.kind === 'own' ? plan.source.ownId : ''
  const pass = store.state.own.find((o) => o.id === ownId)
  const built = useMemo(() => (pass ? buildOwnSession(pass, previewCtx(team, plan.input, pass.minutes)) : null), [pass, team, plan.input])
  return { pass, built }
}

export function PlannedView({ store, plan }: { store: Store; plan: Planned }) {
  const team = store.state.team as TeamCfg
  const { pass, built } = useOwnPlan(store, plan)
  const [edit, setEdit] = useState(false)
  if (!pass || !built) return null
  const { session, skipped } = built
  const none = session.slots.length === 0
  const base = `plan/${plan.id}`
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
      <TopBar title={pass.name} sub={`Eget pass · ${whenLabel(plan)}`} backTo="" />
      <main className="has-footer">
        <PlanDateCard store={store} plan={plan} onDeleted={() => go('', true)} />

        <div className="card summary-card">
          <p className="ctx">{ctxLine(session)}</p>
          <div className="row row-links">
            <button type="button" className="link" onClick={() => setEdit((v) => !v)}>
              {edit ? 'Klar' : 'Ändra antal'}
            </button>
            <button type="button" className="link" onClick={() => go(`eget/${pass.id}/redigera`)}>
              Ändra passet
            </button>
          </div>
        </div>
        {edit && <Attendance inp={plan.input} set={(patch) => store.updatePlanned(plan.id, { input: { ...plan.input, ...patch } })} format={team.format} />}

        {skipped.length > 0 && (
          <div className="warn" role="status">
            <p>
              <b>{skipped.length === 1 ? 'Ett moment hoppas över' : `${skipped.length} moment hoppas över`}</b> med de här förutsättningarna:
            </p>
            <ul className="plain">
              {skipped.map((s) => (
                <li key={s.moment.id}>
                  {s.name} – {ISSUE_TEXT[s.issue].toLowerCase()}
                </li>
              ))}
            </ul>
          </div>
        )}

        {!none && <SessionBody session={session} actions={actions} />}
      </main>
      <footer className="footer-bar">
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={none} onClick={() => go(`${base}/kor`)}>
            Starta passet
          </button>
          <button type="button" className="btn btn-ghost" disabled={none} onClick={() => go(`${base}/klart`)}>
            Klart
          </button>
        </div>
      </footer>
    </>
  )
}

export function PlannedRun({ store, plan }: { store: Store; plan: Planned }) {
  const { built } = useOwnPlan(store, plan)
  if (!built || built.session.slots.length === 0) return null
  return <RunView session={built.session} base={`plan/${plan.id}`} />
}

export function PlannedReview({ store, plan }: { store: Store; plan: Planned }) {
  const { pass } = useOwnPlan(store, plan)
  return (
    <ReviewForm
      sub={pass ? `${pass.name} · ${whenLabel(plan)}` : whenLabel(plan)}
      backTo={`plan/${plan.id}`}
      saveLabel="Spara passet"
      onSave={(rating, note) => {
        store.finishPlanned(plan.id, { at: new Date().toISOString(), rating, note })
        go('', true)
      }}
    />
  )
}
