import {
  ViewerDiagnosticActions,
  type LogDiagnostic,
  type ViewerPhase,
  type ViewerType,
} from '@/interfaces/Viewer'
import {
  clearViewerSessionMarker,
  getMemoryDiagnostics,
  readViewerSessionMarker,
  writeViewerSessionMarker,
} from '@/utils/viewers'
import { isLocalStorageAvailable } from '@/utils/storage'

const SESSION_HEARTBEAT_MS = 10_000

/**
 * Crash detection shared by both viewers. A killed page fires no unload event, so the viewer saves
 * its state to localStorage as it goes. A clean exit removes the marker; one left behind is
 * reported by the next viewer that starts.
 */
export const useViewerSessionMarker = (options: {
  iid: string
  eventUuid: string
  viewerType: ViewerType
  log: LogDiagnostic
  getState: () => { phase: ViewerPhase; pagesRendered: number }
}) => {
  const startedAt = Date.now()
  // Checked once; without storage, crash detection is off.
  const isAvailable = isLocalStorageAvailable()
  let heartbeat: ReturnType<typeof setInterval> | null = null

  /** Saves the last known state. Called on each phase or visibility change and on a timer. */
  const write = () => {
    if (!isAvailable) return
    const { phase, pagesRendered } = options.getState()
    writeViewerSessionMarker({
      event_uuid: options.eventUuid,
      iid: options.iid,
      viewer_type: options.viewerType,
      started_at: startedAt,
      last_beat_at: Date.now(),
      phase,
      visibility: document.visibilityState,
      pages_rendered: pagesRendered,
      js_heap_used_mb: getMemoryDiagnostics().js_heap_used_mb,
    })
  }

  /** Reports a marker left by a session that never exited cleanly, then starts a fresh one. */
  const start = () => {
    if (!isAvailable) return
    const previous = readViewerSessionMarker()
    if (previous && previous.event_uuid !== options.eventUuid) {
      options.log(
        ViewerDiagnosticActions.previous_session_unclean,
        {
          previous_event_uuid: previous.event_uuid,
          previous_viewer_type: previous.viewer_type,
          previous_phase: previous.phase,
          previous_pages_rendered: previous.pages_rendered,
          previous_js_heap_used_mb: previous.js_heap_used_mb,
          previous_session_age_s: Math.round((previous.last_beat_at - previous.started_at) / 1000),
          ms_since_previous_beat: Date.now() - previous.last_beat_at,
        },
        { previous_visibility: previous.visibility },
      )
    }
    write()
    heartbeat = setInterval(write, SESSION_HEARTBEAT_MS)
  }

  /** Removes this session's marker, which marks a clean exit. */
  const clear = () => clearViewerSessionMarker(options.eventUuid)

  /** Stops the heartbeat and clears the marker. Safe to call more than once. */
  const stop = () => {
    if (heartbeat) clearInterval(heartbeat)
    heartbeat = null
    clear()
  }

  return { isAvailable, write, start, clear, stop }
}
