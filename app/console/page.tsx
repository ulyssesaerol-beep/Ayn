import type { Metadata } from 'next'
import { Console } from '@/components/ayn/console'

export const metadata: Metadata = {
  title: 'Ayn | Console',
}

export default function ConsolePage() {
  return <Console />
}
