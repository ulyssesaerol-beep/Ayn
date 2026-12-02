import { AudioLines, Box, MonitorPlay } from 'lucide-react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { Logo } from './logo'
import { ThemeToggle } from './theme-toggle'

interface Props {
  /** Present when Supabase live mode is configured. */
  live?: {
    enabled: boolean
    connected: boolean
  }
  /** The intake light, as the console shows it. */
  light?: React.ReactNode
}

export function PageHeader({ live, light }: Props) {
  const status = !live?.enabled
    ? { label: 'Simulated plant data', dot: 'bg-watch', live: false }
    : !live.connected
      ? { label: 'Live · connecting', dot: 'bg-watch', live: false }
      : { label: 'Live · Supabase', dot: 'bg-healthy', live: true }

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 py-6">
      <div className="flex items-center gap-3">
        <Link href="/" aria-label="Ayn home" className="rounded-full">
          <Logo className="size-9" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold leading-none tracking-tight">Ayn</h1>
          <p className="mt-1.5 text-sm text-muted-foreground text-pretty">
            Early warning for algal blooms at UAE desalination intakes
          </p>
        </div>
      </div>
      {light}
      <div className="flex items-center gap-3">
        <Link
          href="/console"
          className="inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <MonitorPlay className="size-3.5" aria-hidden />
          Console mode
        </Link>
        <Link
          href="/voice"
          className="inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <AudioLines className="size-3.5" aria-hidden />
          Voice mode
        </Link>
        <Link
          href="/plant"
          className="inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <Box className="size-3.5" aria-hidden />
          Plant mode
        </Link>
        <Badge
          variant="outline"
          className={cn(
            'h-7 gap-1.5 rounded-full px-3 text-xs font-normal text-muted-foreground',
            status.live && 'border-healthy/40 text-foreground',
          )}
        >
          <span aria-hidden className={cn('relative flex size-1.5')}>
            {status.live && (
              <span className="absolute inline-flex size-full animate-pulse rounded-full bg-healthy opacity-60" />
            )}
            <span className={cn('relative inline-flex size-1.5 rounded-full', status.dot)} />
          </span>
          {status.label}
        </Badge>
        <ThemeToggle />
      </div>
    </header>
  )
}
