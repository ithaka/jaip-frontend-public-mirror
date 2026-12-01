import { ViewerDiagnosticActions, type LogDiagnostic, type ViewerPhase } from '@/interfaces/Viewer'
import { useViewerSessionMarker } from './useViewerSessionMarker'

const SLOW_LOAD_MS = 30_000

/**
 * The page viewer's diagnostics, kept to three logs: one when the first image opens, one if that
 * takes too long, and one on the next start if the page was killed. Hidden, frozen, and memory
 * state ride along in the crash marker instead of logging every change.
 */
export const usePageViewerDiagnostics = (options: {
  iid: string
  eventUuid: string
  log: LogDiagnostic
}) => {
  const mountedAt = performance.now()
  let phase: ViewerPhase = 'loading_metadata'
  let pagesOpened = 0
  let metadataMs: number | undefined
  let slowLoadTimer: ReturnType<typeof setTimeout> | null = null
  let removeListeners: (() => void) | null = null

  const marker = useViewerSessionMarker({
    iid: options.iid,
    eventUuid: options.eventUuid,
    viewerType: 'page',
    log: options.log,
    getState: () => ({ phase, pagesRendered: pagesOpened }),
  })

  const elapsedMs = () => Math.round(performance.now() - mountedAt)
  const stopSlowLoadWatch = () => {
    if (slowLoadTimer) clearTimeout(slowLoadTimer)
    slowLoadTimer = null
  }

  const getPhase = () => phase

  /** Changes phase and saves it to the crash marker. */
  const setPhase = (next: ViewerPhase) => {
    phase = next
    marker.write()
  }

  /** Reports a session that never exited cleanly, then watches this one. */
  const start = () => {
    marker.start()
    slowLoadTimer = setTimeout(
      () => options.log(ViewerDiagnosticActions.page_load_slow, { waited_ms: elapsedMs() }),
      SLOW_LOAD_MS,
    )
    const handlePageHide = (event: PageTransitionEvent) => {
      // A persisted page may be restored, so only a real unload is a clean exit.
      if (!event.persisted) stop()
    }
    document.addEventListener('visibilitychange', marker.write)
    window.addEventListener('pagehide', handlePageHide)
    removeListeners = () => {
      document.removeEventListener('visibilitychange', marker.write)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }

  /** The page count came back, so the first image is now loading. */
  const metadataLoaded = () => {
    metadataMs = elapsedMs()
    setPhase('loading_page')
  }

  /** An image opened. Only the first one is logged, with how long the reader waited. */
  const imageOpened = (numPages: number) => {
    stopSlowLoadWatch()
    const isFirst = pagesOpened++ === 0
    setPhase('ready')
    if (!isFirst) return
    options.log(ViewerDiagnosticActions.page_first_image_opened, {
      metadata_ms: metadataMs,
      load_ms: elapsedMs(),
      num_pages: numPages,
    })
  }

  /** The error screen is showing. The error itself is logged separately. */
  const failed = () => {
    stopSlowLoadWatch()
    setPhase('failed')
  }

  /** Stops watching and marks a clean exit. Safe to call more than once. */
  const stop = () => {
    stopSlowLoadWatch()
    removeListeners?.()
    removeListeners = null
    marker.stop()
  }

  return { getPhase, setPhase, start, metadataLoaded, imageOpened, failed, stop }
}
