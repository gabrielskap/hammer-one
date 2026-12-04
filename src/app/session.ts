import { useSyncExternalStore } from 'react'

const sessionKey = 'hammer-one:session'
const sessionEvent = 'hammer-one:session-changed'
const lifetime = 8 * 60 * 60 * 1000
export const expiredSession = '!expired'

function readStoredSession() {
  const raw = sessionStorage.getItem(sessionKey)
  if (!raw) return undefined
  try {
    const data = JSON.parse(raw)
    if (typeof data?.id === 'string' && Number.isFinite(data?.expiresAt)) return data as { id: string; expiresAt: number }
  } catch { /* a previous version stored only the account identifier */ }
  return { id: expiredSession, expiresAt: 0 }
}

function snapshot() {
  const session = readStoredSession()
  if (!session) return ''
  return Date.now() < session.expiresAt ? session.id : expiredSession
}

export function expireSession() {
  if (!snapshot()) return
  sessionStorage.setItem(sessionKey, JSON.stringify({ id: expiredSession, expiresAt: 0 }))
  window.dispatchEvent(new Event(sessionEvent))
}

export function setSession(id: string) {
  if (id) sessionStorage.setItem(sessionKey, JSON.stringify({ id, expiresAt: Date.now() + lifetime }))
  else sessionStorage.removeItem(sessionKey)
  window.dispatchEvent(new Event(sessionEvent))
}

function subscribe(callback: () => void) {
  let timer: number | undefined
  function refresh() {
    window.clearTimeout(timer)
    const session = readStoredSession()
    if (session && session.expiresAt > Date.now()) timer = window.setTimeout(callback, session.expiresAt - Date.now())
    callback()
  }
  window.addEventListener(sessionEvent, refresh)
  document.addEventListener('visibilitychange', refresh)
  refresh()
  return () => {
    window.clearTimeout(timer)
    window.removeEventListener(sessionEvent, refresh)
    document.removeEventListener('visibilitychange', refresh)
  }
}

export function useSession() { return useSyncExternalStore(subscribe, snapshot) }
