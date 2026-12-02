'use client'

import { useEffect, useRef } from 'react'
import { useScenarioPlayback } from '@/hooks/use-scenario-playback'
import { HORIZON_HOURS, fleetSummary, rankedTrains, riskStatus } from './model'
import type { NotificationSource } from './notify'
import { useCrewNotify } from './use-crew-notify'
import { useLiveData } from './use-live-data'

const newRunId = () => Math.random().toString(36).slice(2, 10)

/** How long a follower takes to glide to a newly published hour. */
const FOLLOW_MS = 320

/**
 * Everything a screen of Ayn shares: the playback clock (local, or followed
 * from another device over Supabase), the forecast at that hour, and crew
 * notifications. Used by the dashboard and the console screen.
 */
export function useAynSession() {
  const { hour, setHour, playing, setPlaying, toggle, hasRun } = useScenarioPlayback()
  const live = useLiveData()
  // The shared clock: whatever Supabase says, unless this device is the one
  // moving it. Once someone touches the timeline, this device publishes.
  const driving = useRef(false)

  // Following another device: the driver publishes a whole hour about every
  // 250 ms, so glide to each one instead of jumping, which keeps a follower's
  // playback as smooth as the driver's.
  const shownHour = useRef(hour)
  const following = useRef(false)
  const followFrame = useRef(0)
  useEffect(() => {
    shownHour.current = hour
  }, [hour])

  useEffect(() => {
    if (live.hour === null) return
    const target = live.hour
    const from = shownHour.current
    following.current = true
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / FOLLOW_MS)
      setHour(from + (target - from) * p)
      if (p < 1) followFrame.current = requestAnimationFrame(step)
      else following.current = false
    }
    followFrame.current = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(followFrame.current)
      following.current = false
    }
  }, [live.hour, setHour])

  /** A local touch on the timeline: stop gliding and publish from here on. */
  const takeControl = () => {
    cancelAnimationFrame(followFrame.current)
    following.current = false
    driving.current = true
  }

  useEffect(() => {
    // Only publish moves made on this device, never the glide toward a remote hour.
    if (!driving.current || following.current) return
    live.writeHour(hour)
  }, [hour, live.writeHour])

  const trains = rankedTrains(hour)
  const summary = fleetSummary(hour)
  const level = riskStatus(summary.topRisk.risk)
  const top = trains[0]

  // Crew notifications. The heads-up goes out on its own, once per run, the
  // moment the intake light first leaves green, and only from the device
  // driving the clock. Paging the crew is always a person's decision.
  const crew = useCrewNotify()
  const runId = useRef(newRunId())
  const warned = useRef(false)
  const startRun = () => {
    runId.current = newRunId()
    warned.current = false
    crew.reset()
  }
  useEffect(() => {
    if (!playing || !driving.current || !crew.config?.telegram) return
    if (level === 'healthy' || warned.current) return
    warned.current = true
    void crew.warn(hour, runId.current)
    // Keyed on the light changing colour, not on every playback frame.
  }, [playing, level, crew.config, crew.warn])

  const controls = {
    toggle: () => {
      takeControl()
      if (!playing && (hour === 0 || hour >= HORIZON_HOURS)) startRun()
      toggle()
    },
    reset: () => {
      takeControl()
      startRun()
      setPlaying(false)
      setHour(0)
    },
    scrub: (h: number) => {
      takeControl()
      setPlaying(false)
      setHour(h)
    },
  }

  /** Page the crew for the train at the top of the cleaning list. */
  const notifyTop = (source: NotificationSource = 'dashboard') => void crew.send(top.id, hour, source)

  return { hour, playing, hasRun, live, trains, summary, level, top, crew, controls, notifyTop }
}
