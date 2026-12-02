'use client'

import { useLayoutEffect, useRef, useState } from 'react'

/**
 * The console and voice screens are laid out at a fixed size (1920 x 1080)
 * and scaled to fit whatever monitor they end up on, letterboxed.
 */
export function useStageScale(width = 1920, height = 1080) {
  const [scale, setScale] = useState(1)
  const raf = useRef(0)
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / width, window.innerHeight / height))
    fit()
    const onResize = () => {
      cancelAnimationFrame(raf.current)
      raf.current = requestAnimationFrame(fit)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [width, height])
  return scale
}
