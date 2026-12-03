import { useSyncExternalStore } from 'react'

const sessionKey = 'hammer-one:session'
const sessionEvent = 'hammer-one:session-changed'

export function setSession(id: string) {
  if (id) sessionStorage.setItem(sessionKey, id)
  else sessionStorage.removeItem(sessionKey)
  window.dispatchEvent(new Event(sessionEvent))
}

export function useSession() {
  return useSyncExternalStore(
    callback => {
      window.addEventListener(sessionEvent, callback)
      return () => window.removeEventListener(sessionEvent, callback)
    },
    () => sessionStorage.getItem(sessionKey) ?? '',
  )
}
