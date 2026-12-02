import type { Metadata } from 'next'
import { PlantScreen } from '@/components/ayn/plant-screen'

export const metadata: Metadata = {
  title: 'Ayn | Plant',
}

export default function PlantPage() {
  return <PlantScreen />
}
