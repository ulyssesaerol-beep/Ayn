'use client'

import { useState } from 'react'
import { useAynSession } from '@/lib/ayn/use-ayn-session'
import { ImpactPanel } from './impact-panel'
import { AlertFeed } from './alert-feed'
import { AskPanel } from './ask-panel'
import { CrewMoments } from './crew-moments'
import { IntakeLight } from './intake-light'
import { DataSources } from './data-sources'
import { KpiStrip } from './kpi-strip'
import { MapSection } from './map-section'
import { PageHeader } from './page-header'
import { PlantView } from './plant-view'
import { RecommendationCard } from './recommendation-card'
import { TrainDrawer } from './train-drawer'
import { TrainList } from './train-list'

export function Dashboard() {
  const { hour, hasRun, live, trains, summary, level, top, crew, controls, notifyTop, playing } = useAynSession()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = trains.find((t) => t.id === selectedId) ?? null

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
      <PageHeader
        live={{ enabled: live.enabled, connected: live.connected }}
        light={
          <IntakeLight
            level={level}
            summary={summary}
            className="order-last w-full justify-center sm:w-auto lg:order-none"
          />
        }
      />
      <main className="ayn-rise flex flex-col gap-6">
        <MapSection
          hour={hour}
          playing={playing}
          loading={false}
          onToggle={controls.toggle}
          onReset={controls.reset}
          onHourChange={controls.scrub}
          live={live.enabled ? { connected: live.connected } : undefined}
        />
        <KpiStrip summary={summary} loading={false} />
        <ImpactPanel hour={hour} />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            <TrainList trains={trains} loading={false} onSelect={setSelectedId} />
            <div className="hidden lg:block">
              <PlantView trains={trains} hour={hour} onSelect={setSelectedId} />
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <RecommendationCard
              level={level}
              topTrain={trains[0]}
              riskPlant={summary.topRisk.plant.name}
              timeToCritical={summary.timeToCritical}
              loading={false}
              onOpenTrain={setSelectedId}
              crew={
                crew.config?.telegram
                  ? {
                      trainId: top.id,
                      row: crew.latestFor(top.id),
                      pending: crew.pending[top.id] ?? null,
                      tracking: crew.config.tracking,
                      urgent: level !== 'healthy' || top.status !== 'healthy',
                      onNotify: () => notifyTop('dashboard'),
                    }
                  : undefined
              }
            />
            <AskPanel hour={hour} />
            <AlertFeed hour={hour} hasRun={hasRun} loading={false} />
            <DataSources />
            <div className="lg:hidden">
              <PlantView trains={trains} hour={hour} onSelect={setSelectedId} />
            </div>
          </div>
        </div>
      </main>
      <TrainDrawer train={selected} hour={hour} onClose={() => setSelectedId(null)} />
      <CrewMoments events={crew.events} onDismiss={crew.dismiss} />
    </div>
  )
}
