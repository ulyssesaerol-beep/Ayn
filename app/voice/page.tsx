import type { Metadata } from 'next'
import { VoiceScreen } from '@/components/ayn/voice-screen'

export const metadata: Metadata = {
  title: 'Ayn | Voice',
}

export default function VoicePage() {
  return <VoiceScreen />
}
