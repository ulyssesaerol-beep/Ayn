'use client'

import { useEffect, useRef, useState } from 'react'
import { compare, defaults, number } from '@/lib/ayn/impact'
import { rankedTrains, TRAINS } from '@/lib/ayn/model'
import { listenFocus, publishFocus, type Focus } from '@/lib/ayn/focus'

export function ImpactPanel({ hour, consoleMode = false, incidentId }: {hour: number; consoleMode?: boolean; incidentId?: string}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (incidentId) dialog.current?.close() }, [incidentId])
  const [snapshot, setSnapshot] = useState<Focus>()
  const [settings, setSettings] = useState(defaults)
  const [capacity, setCapacity] = useState<number>()
  const top = rankedTrains(hour)[0]
  const at = snapshot?.hour ?? hour
  const train = rankedTrains(at).find(t => t.id === snapshot?.target) ?? top
  const delay = snapshot?.delay ?? 6
  const { now, later, preserved, avoided } = compare(train, delay, settings, capacity)
  // Keep the plant comparison aligned with manual edits. Only send the two
  // estimated volumes, never credentials, audio or the operator's question.
  useEffect(() => {
    if (!consoleMode || !snapshot) return
    const timer = setTimeout(() => publishFocus({
      ...snapshot, preview: { now: now.lost, later: later.lost },
    }), 200)
    return () => clearTimeout(timer)
  }, [consoleMode, snapshot, now.lost, later.lost])
  function open(f: Focus) {
    setSettings(defaults)
    setCapacity(undefined)
    setSnapshot(f)
    dialog.current?.showModal()
  }
  useEffect(() => {
    if (consoleMode) return listenFocus(f => {
      if (f.preview) return
      if (f.delay !== undefined) open(f)
      else dialog.current?.close()
    })
  }, [consoleMode])
  const trigger = () => {
    const f = { plant: top.plant, target: top.id, hour, delay: 6 }
    open(f)
  }
  return <>
    <button onClick={trigger} className={consoleMode ? 'rounded-full border border-primary/50 bg-primary/10 px-5 py-2 text-lg font-semibold text-primary' : 'flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5 text-left hover:border-primary'}>
      {consoleMode ? 'What if? · Water impact' : <>
        <span><strong>Water at risk · {top.id}</strong><br/><span className="text-sm text-muted-foreground">Simulated output loss with a 6 h delay</span></span>
        <strong className="text-xl">{number(compare(top, 6).later.lost)} m³</strong>
        <span>AED {number(compare(top, 6).later.cost)}</span>
        <span className="font-semibold text-primary">Compare scenarios →</span>
      </>}
    </button>
    <dialog ref={dialog} onClose={() => setSnapshot(undefined)} aria-label="What-if simulator"
      className="fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,860px)] overflow-auto rounded-2xl border bg-card p-5 text-foreground shadow-2xl backdrop:bg-black/70 sm:p-8">
      <div className="flex items-center justify-between gap-4">
        <div><p className="text-sm font-semibold text-primary">SIMULATION · +{at.toFixed(1)} h snapshot</p>
          <h2 className="text-2xl font-semibold">Water security impact</h2></div>
        <button className="rounded-full border px-4 py-2" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <div className="my-5 flex flex-wrap items-center gap-5">
        <select aria-label="Train" className="rounded-lg border bg-card p-2" value={train.id} onChange={e => {
          const t = TRAINS.find(x => x.id === e.target.value)!
          const f = {plant: t.plant, target: t.id, hour: at}
          setSnapshot({...f, delay})
          setCapacity(undefined)
        }}>{TRAINS.map(t => <option key={t.id} value={t.id}>Train {t.id}</option>)}</select>
        <label className="flex flex-1 flex-wrap items-center gap-3 font-medium">Delay {delay} h
          <input type="range" min="0" max="72" className="min-w-0 flex-1 accent-primary" value={delay}
            onChange={e => snapshot && setSnapshot({...snapshot, delay: Number(e.target.value)})}/>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-primary/10 p-4">
        <div>Output preserved by acting now<p className="text-2xl font-semibold text-primary">{number(preserved)} m³</p></div>
        <div>Potential cost avoided<p className="text-2xl font-semibold text-primary">AED {number(avoided)}</p></div>
      </div>
      <table className="my-4 w-full text-right text-sm tabular-nums sm:text-base">
        <thead><tr><th className="text-left">Estimate</th><th>Act now</th><th>Wait {delay} h</th></tr></thead>
        <tbody>{[
          ['Pressure drop at cleaning', now.pressure.toFixed(1)+'%', later.pressure.toFixed(1)+'%'],
          ['Status', now.risk, later.risk],
          ['Downtime', now.downtime.toFixed(1)+' h', later.downtime.toFixed(1)+' h'],
          ['Output at risk (m³)', number(now.lost), number(later.lost)],
          ['Households for one day', number(now.households), number(later.households)],
          ['Exposure (AED)', number(now.cost), number(later.cost)],
        ].map(([label,a,b]) => <tr className="border-b" key={label}><th className="py-2 text-left font-normal text-muted-foreground">{label}</th><td>{a}</td><td className="font-semibold">{b}</td></tr>)}</tbody>
      </table>
      <figure aria-label="Projected pressure drop before cleaning" className="mb-4 rounded-lg bg-muted/50 p-3 text-sm">
        <figcaption>Pressure drop · next {Math.max(delay, 12)} h · dashed line at 15%</figcaption>
        {(() => {
          const end = train.pressureDrop + train.ratePerHour * Math.max(delay, 12)
          const y = (p: number) => 92 - 84 * p / Math.max(16, end)
          return <svg viewBox="0 0 600 100" className="w-full">
            <path d={`M8 ${y(15)} H592`} stroke="var(--critical)" strokeDasharray="6 5"/>
            <path d={`M8 ${y(now.pressure)} L592 ${y(end)}`} stroke="var(--primary)" strokeWidth="3"/>
            <circle cx="8" cy={y(now.pressure)} r="6" fill="var(--primary)"/>
            <circle cx={8+584*delay/Math.max(delay,12)} cy={y(later.pressure)} r="6" fill="var(--watch)"/>
          </svg>
        })()}
        <div className="flex justify-between"><span className="text-primary">● Act now</span><span className="text-watch">● Delayed clean</span></div>
      </figure>
      <details><summary className="cursor-pointer font-medium">Edit assumptions</summary>
        <div key={snapshot?.target + '-' + snapshot?.hour} className="my-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(['capacity','cost','demand','cleaning','recovery'] as const).map((key,i) => <label key={key} className="text-sm">
            {['Capacity (MIGD)','Value (AED/m³)','m³ per household/day','Cleaning (h)','Extra recovery cap (h)'][i]}
            <input className="mt-1 w-full rounded-lg border bg-background p-2" type="number" min="0.1" step="0.1"
              key={train.id} defaultValue={key === 'capacity' ? capacity ?? train.capacityMigd : settings[key]}
              onChange={e => {
                const value = e.target.valueAsNumber
                if (!e.target.validity.valid || !(value > 0)) return
                if (key === 'capacity') setCapacity(value)
                else setSettings({...settings, [key]: value})
              }} onBlur={e => { e.target.value = String(key === 'capacity' ? capacity ?? train.capacityMigd : settings[key]) }}/>
          </label>)}
        </div>
      </details>
      <p className="mt-2 text-sm text-muted-foreground">Illustrative only. The current pressure trend continues until cleaning. Each hour past the limit adds one hour of recovery up to the cap. Loss assumes full capacity during downtime. No plant settings change.</p>
    </dialog>
  </>
}
