// KitsuneAvatar.tsx — lively animated avatar for Momiji IDE
// Place at: src/renderer/src/components/Kitsune/KitsuneAvatar.tsx
// Loops live at: src/renderer/src/assets/kitsune-loops/kitsune-<state>.mp4
//
// Video-loop version: each state is a 5s seamless AI-generated loop of
// the full anime Kitsune (tails sway, ears twitch, real articulation —
// the CSS-layer version could not match this). All seven videos are
// stacked and crossfaded on state change; only the active one plays.
// State is driven by the agent (deriveKitsuneState), not a timer.

import { useEffect, useRef, useState } from 'react'
import idleLoop from '../../assets/kitsune-loops/kitsune-idle.mp4'
import thinkingLoop from '../../assets/kitsune-loops/kitsune-thinking.mp4'
import workingLoop from '../../assets/kitsune-loops/kitsune-working.mp4'
import makingLoop from '../../assets/kitsune-loops/kitsune-making.mp4'
import celebrateLoop from '../../assets/kitsune-loops/kitsune-celebrate.mp4'
import confusedLoop from '../../assets/kitsune-loops/kitsune-confused.mp4'
import tiredLoop from '../../assets/kitsune-loops/kitsune-tired.mp4'

export type KitsuneState =
  | 'idle'       // waiting for the user
  | 'thinking'   // model is reasoning, nothing streamed yet
  | 'working'    // streaming an answer / reading files
  | 'making'     // running a tool that writes (edit/create/run)
  | 'celebrate'  // task just finished (expr 'happy' holds ~3s)
  | 'confused'   // error / waiting for write approval
  | 'tired'      // long idle / rate-limited (not wired yet)

const LOOPS: Record<KitsuneState, string> = {
  idle: idleLoop,
  thinking: thinkingLoop,
  working: workingLoop,
  making: makingLoop,
  celebrate: celebrateLoop,
  confused: confusedLoop,
  tired: tiredLoop,
}

const STATES = Object.keys(LOOPS) as KitsuneState[]

const LABEL: Record<KitsuneState, string> = {
  idle: 'Kitsune is idle',
  thinking: 'Kitsune is thinking',
  working: 'Kitsune is working',
  making: 'Kitsune is making something',
  celebrate: 'Kitsune finished',
  confused: 'Kitsune is confused',
  tired: 'Kitsune is resting',
}

// Matches the loops' baked-in dark purple background so the video
// edges blend into the frame. This is a media-matching constant,
// not a theme color — do not swap it for a CSS variable.
const LOOP_BG = '#171126'

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

export function KitsuneAvatar({
  state = 'idle',
  size = 160,
  className,
}: {
  state?: KitsuneState
  size?: number
  className?: string
}) {
  const reducedMotion = usePrefersReducedMotion()
  const videoRefs = useRef<Partial<Record<KitsuneState, HTMLVideoElement | null>>>({})

  useEffect(() => {
    // Pause timers belong to this state change only. Clearing them on the
    // next change matters: with a fast flip (thinking → making → thinking,
    // < 350 ms) a stale timer would otherwise pause the now-visible loop.
    const timers: number[] = []
    for (const s of STATES) {
      const v = videoRefs.current[s]
      if (!v) continue
      if (s === state && !reducedMotion) {
        // Restart short celebration/confused beats from the top so the
        // gesture reads; ambient states just keep looping.
        if (s === 'celebrate' || s === 'confused') v.currentTime = 0
        void v.play().catch(() => { /* autoplay can be blocked; frame still shows */ })
      } else if (s === state) {
        v.pause() // reduced motion: show a still frame
      } else if (!v.paused) {
        // Let the outgoing loop finish its crossfade before pausing.
        timers.push(window.setTimeout(() => v.pause(), 350))
      }
    }
    return () => timers.forEach(t => window.clearTimeout(t))
  }, [state, reducedMotion])

  return (
    <div
      className={className}
      data-state={state}
      role="img"
      aria-label={LABEL[state]}
      style={{
        position: 'relative',
        width: size,
        height: size * 1.25,
        flexShrink: 0,
        overflow: 'hidden',
        borderRadius: Math.max(8, size * 0.14),
        background: LOOP_BG,
      }}
    >
      {STATES.map(s => (
        <video
          key={s}
          ref={el => { videoRefs.current[s] = el }}
          src={LOOPS[s]}
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: s === state ? 1 : 0,
            transition: reducedMotion ? 'none' : 'opacity 300ms ease',
            pointerEvents: 'none',
          }}
        />
      ))}
    </div>
  )
}

// Map the signals useKitsuneChat already exposes onto an avatar state.
// Verified against the repo on 2026-12-16:
// - kitsuneExpr: 'thinking' while a turn runs, 'happy' for 3s after it
//   finishes, 'normal' otherwise (also on stop/abort).
// - tool messages carry toolStatus 'running' | 'done' | 'error'.
// - pendingWrites non-empty = agent is waiting for write approval.
// - a failed turn lands as an assistant message starting with '❌'
//   (same check KitsuneChatView already uses for its retry row).
export function deriveKitsuneState(s: {
  expr: 'normal' | 'thinking' | 'happy'
  isLoading: boolean
  toolRunning?: boolean
  awaitingApproval?: boolean
  streaming?: boolean
  lastError?: boolean
}): KitsuneState {
  if (s.lastError && !s.isLoading) return 'confused'
  if (s.awaitingApproval) return 'confused'
  if (s.expr === 'happy') return 'celebrate'
  if (s.toolRunning) return 'making'
  if (s.streaming) return 'working'
  if (s.isLoading || s.expr === 'thinking') return 'thinking'
  return 'idle'
}
