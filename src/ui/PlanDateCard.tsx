// Visar när ett pass är planerat och låter tränaren ändra datum eller ta bort planeringen.

import { useState } from 'react'
import { isDate, whenLabel } from '../domain/plan'
import type { Planned, Store } from '../store'
import { Pill } from './common'

export function PlanDateCard({ store, plan, onDeleted }: { store: Store; plan: Planned; onDeleted?: () => void }) {
  const [edit, setEdit] = useState(false)
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="card plan-card">
      <div className="card-head">
        <Pill tone="yellow">Planerat</Pill>
        <b>{whenLabel(plan)}</b>
      </div>
      {!edit && plan.note && <p className="plan-note">{plan.note}</p>}
      {edit ? (
        <>
          <div className="age-range">
            <label className="field">
              <span>Datum</span>
              <input
                className="text-input"
                type="date"
                value={plan.date}
                onChange={(e) => {
                  if (isDate(e.target.value)) store.updatePlanned(plan.id, { date: e.target.value })
                }}
              />
            </label>
            <label className="field">
              <span>Tid</span>
              <input className="text-input" type="time" value={plan.time} onChange={(e) => store.updatePlanned(plan.id, { time: /^\d{2}:\d{2}$/.test(e.target.value) ? e.target.value : '' })} />
            </label>
          </div>
          <label className="field">
            <span>Anteckning</span>
            <textarea className="text-input" rows={2} maxLength={200} value={plan.note ?? ''} placeholder="t.ex. fokus på vänsterfot, ta med extra västar" onChange={(e) => store.updatePlanned(plan.id, { note: e.target.value })} />
          </label>
          {confirm ? (
            <div className="confirm">
              <p>Ta bort passet från planeringen? Själva passet finns kvar.</p>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    store.deletePlanned(plan.id)
                    onDeleted?.()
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
            <div className="row row-links">
              <button type="button" className="link" onClick={() => setEdit(false)}>
                Klar
              </button>
              <button type="button" className="link link-danger" onClick={() => setConfirm(true)}>
                Ta bort från planeringen
              </button>
            </div>
          )}
        </>
      ) : (
        <button type="button" className="link" onClick={() => setEdit(true)}>
          {plan.note ? 'Ändra datum eller anteckning' : 'Ändra datum eller lägg till anteckning'}
        </button>
      )}
    </div>
  )
}
