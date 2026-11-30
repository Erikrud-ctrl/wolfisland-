import { useEffect } from 'react'
import { useStore } from './store'
import { About, Bank, DrillPreview } from './ui/bank'
import { go, useRoute } from './ui/common'
import { Editor } from './ui/editor'
import { OwnDetail, OwnEditor, OwnFromBlock, OwnPrep, OwnReview, OwnSessionView } from './ui/own'
import { PlanNew, PlannedReview, PlannedRun, PlannedView, Upcoming } from './ui/plan'
import { ReviewView, RunView, SessionView } from './ui/session'
import { BlockView, Home, NewBlock, Prep, TeamSetup } from './ui/views'

function Redirect({ to }: { to: string }) {
  useEffect(() => {
    go(to, true)
  }, [to])
  return null
}

export default function App() {
  const store = useStore()
  const route = useRoute()

  if (!store.state.team) return <TeamSetup store={store} first />

  const [a, b, c, d] = route
  if (a === 'lag') return <TeamSetup store={store} />
  if (a === 'om') return <About store={store} />
  if (a === 'ovningar') {
    if (b === 'ny') return <Editor key="ny" store={store} />
    if (b && c === 'redigera') return <Editor key={b} store={store} id={b} />
    return b ? <DrillPreview key={b} store={store} id={b} /> : <Bank store={store} />
  }
  if (a === 'plan') {
    // plan/ny kan följas av ett förvalt pass, t.ex. plan/ny/eget/<id> eller plan/ny/block/<id>/<nr>.
    const preset = route.slice(2).join('/')
    if (b === 'ny') return <PlanNew key={preset} store={store} preset={preset || undefined} />
    const plan = store.state.planned.find((x) => x.id === b)
    if (!plan) return <Redirect to="" />
    const src = plan.source
    if (src.kind === 'block') return <Redirect to={`block/${src.blockId}/${src.index}`} />
    if (!store.state.own.some((o) => o.id === src.ownId)) return <Redirect to="" />
    if (c === 'kor') return <PlannedRun key={plan.id} store={store} plan={plan} />
    if (c === 'klart') return <PlannedReview store={store} plan={plan} />
    return <PlannedView key={plan.id} store={store} plan={plan} />
  }
  if (a === 'eget') {
    // eget/ny/fran/<block>/<nr> kopierar ett blockpass som utgångspunkt.
    if (b === 'ny' && c === 'fran' && d && Number.isInteger(Number(route[4]))) return <OwnFromBlock key={`${d}-${route[4]}`} store={store} blockId={d} index={Number(route[4])} />
    if (b === 'ny') return <OwnEditor key="ny" store={store} />
    const pass = store.state.own.find((x) => x.id === b)
    if (!pass) return <Redirect to="" />
    if (c === 'redigera') return <OwnEditor key={pass.id} store={store} id={pass.id} />
    if (c === 'infor') return <OwnPrep key={pass.id} store={store} pass={pass} />
    if (c === 'pass') {
      if (!pass.session) return <Redirect to={`eget/${pass.id}/infor`} />
      if (d === 'kor') return <RunView key={pass.id} session={pass.session} base={`eget/${pass.id}/pass`} />
      if (d === 'klart') return <OwnReview store={store} pass={pass} />
      return <OwnSessionView store={store} pass={pass} />
    }
    return <OwnDetail store={store} pass={pass} />
  }
  if (a === 'block') {
    if (b === 'nytt') return <NewBlock store={store} />
    const block = store.state.blocks.find((x) => x.id === b)
    if (!block) return <Redirect to="" />
    if (c === undefined) return <BlockView store={store} block={block} />
    const index = Number(c)
    const stored = Number.isInteger(index) ? block.sessions[index] : undefined
    if (!stored) return <Redirect to={`block/${block.id}`} />
    if (d === 'infor') return <Prep key={`${block.id}-${index}`} store={store} block={block} index={index} />
    if (!stored.session) return <Redirect to={`block/${block.id}/${index}/infor`} />
    if (d === 'kor') return <RunView key={`${block.id}-${index}`} session={stored.session} base={`block/${block.id}/${index}`} />
    if (d === 'klart') return <ReviewView store={store} block={block} index={index} />
    return <SessionView store={store} block={block} index={index} />
  }
  return <Home store={store} top={<Upcoming store={store} />} />
}
