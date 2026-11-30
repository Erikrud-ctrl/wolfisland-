import { describe, expect, it } from 'vitest'
import { byWhen, dayLabel, daysUntil, isDate, isoDate, sameSource, whenLabel } from './plan'
import { buildSession, keptDrills, planBlock, swapSlot } from './planner'
import type { SessionCtx } from './types'

describe('planering på datum', () => {
  it('räknar dagar och skriver datum i klartext', () => {
    const today = '2026-11-30'
    expect(daysUntil('2026-12-02', today)).toBe(2)
    expect(daysUntil('2026-11-28', today)).toBe(-2)
    expect(dayLabel('2026-11-30', today)).toBe('I dag')
    expect(dayLabel('2026-12-01', today)).toBe('I morgon')
    expect(dayLabel('2026-11-29', today)).toBe('I går')
    expect(dayLabel('2026-12-02', today)).toMatch(/^ons 2 dec$/)
    expect(dayLabel('2027-01-05', today)).toMatch(/2027/)
    expect(whenLabel({ date: '2026-12-01', time: '17:30' }, today)).toBe('I morgon kl. 17:30')
    expect(whenLabel({ date: '2026-12-01', time: '' }, today)).toBe('I morgon')
  })

  it('räknar rätt över sommartidsbytet', () => {
    expect(daysUntil('2026-03-30', '2026-03-28')).toBe(2)
    expect(daysUntil('2026-10-26', '2026-10-24')).toBe(2)
  })

  it('godkänner bara riktiga datum', () => {
    expect(isDate('2026-12-02')).toBe(true)
    expect(isDate('2026-02-30')).toBe(false)
    expect(isDate('2026-13-01')).toBe(false)
    expect(isDate('')).toBe(false)
    expect(isDate('2 dec')).toBe(false)
    expect(isoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })

  it('sorterar i tidsordning med pass utan klockslag först på dagen', () => {
    const list = [
      { date: '2026-12-04', time: '' },
      { date: '2026-12-02', time: '18:00' },
      { date: '2026-12-02', time: '' },
      { date: '2026-12-02', time: '09:30' },
    ]
    expect([...list].sort(byWhen).map((p) => `${p.date} ${p.time}`.trim())).toEqual(['2026-12-02', '2026-12-02 09:30', '2026-12-02 18:00', '2026-12-04'])
  })

  it('känner igen samma pass', () => {
    expect(sameSource({ kind: 'own', ownId: 'a' }, { kind: 'own', ownId: 'a' })).toBe(true)
    expect(sameSource({ kind: 'own', ownId: 'a' }, { kind: 'own', ownId: 'b' })).toBe(false)
    expect(sameSource({ kind: 'block', blockId: 'x', index: 1 }, { kind: 'block', blockId: 'x', index: 1 })).toBe(true)
    expect(sameSource({ kind: 'block', blockId: 'x', index: 1 }, { kind: 'block', blockId: 'x', index: 2 })).toBe(false)
    expect(sameSource({ kind: 'own', ownId: 'x' }, { kind: 'block', blockId: 'x', index: 0 })).toBe(false)
  })
})

describe('justera antalet på plats', () => {
  const NONE = { prehab: false, gkMoment: false, fys: false }
  const ctx = (players: number, minutes = 75): SessionCtx => ({ age: 11, format: '7v7', players, goalkeepers: 1, coaches: 2, space: 'kvart11', minutes })

  it('behåller tränarens byten när antalet spelare ändras', () => {
    const plan = planBlock('passning', 11, 4, 'keep')[0]
    let s = buildSession(plan, 'passning', ctx(14), NONE, 'keep')
    const skill = s.slots.findIndex((x) => x.slot === 'skill')
    const game = s.slots.findIndex((x) => x.slot === 'game')
    s = swapSlot(s, skill, 'passning', plan.level, 'keep')
    s = swapSlot(s, game, 'passning', plan.level, 'keep')
    const chosen = s.slots.map((x) => x.drillId)
    expect(chosen[skill]).not.toBe(plan.drills.skill)

    const adjusted = buildSession(plan, 'passning', ctx(17), NONE, 'keep', keptDrills(s))
    expect(adjusted.slots.map((x) => x.drillId)).toEqual(chosen)
    expect(adjusted.ctx.players).toBe(17)
    // Utan de sparade valen går passet tillbaka till blockets ursprungliga övningar.
    expect(buildSession(plan, 'passning', ctx(17), NONE, 'keep').slots[skill].drillId).toBe(plan.drills.skill)
  })

  it('byter bara det som inte längre går att genomföra', () => {
    const plan = planBlock('passning', 11, 4, 'keep2')[0]
    const s = buildSession(plan, 'passning', ctx(14), NONE, 'keep2')
    const few = buildSession(plan, 'passning', { ...ctx(4), goalkeepers: 0 }, NONE, 'keep2', keptDrills(s))
    expect(few.slots.length).toBe(s.slots.length)
    for (const slot of few.slots) {
      if (slot.swappedFrom) expect(slot.drillId).not.toBe(slot.swappedFrom)
    }
  })

  it('behåller valen även när passet blir längre och får ett moment till', () => {
    const plan = planBlock('passning', 11, 4, 'keep3')[0]
    const s = buildSession(plan, 'passning', ctx(14, 75), NONE, 'keep3')
    const longer = buildSession(plan, 'passning', ctx(14, 90), NONE, 'keep3', keptDrills(s))
    expect(longer.slots.some((x) => x.slot === 'game2')).toBe(true)
    for (const prev of s.slots) expect(longer.slots.find((x) => x.slot === prev.slot)?.drillId).toBe(prev.drillId)
  })
})
