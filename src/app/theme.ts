import { useEffect, useState } from 'react'

const themeKey = 'hammer-one:theme'
const preferredTheme = () => localStorage.getItem(themeKey) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
document.documentElement.dataset.theme = preferredTheme()

export function useTheme() {
  const [theme, setTheme] = useState(preferredTheme)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(themeKey, theme)
  }, [theme])
  return { theme, toggle: () => setTheme(current => current === 'dark' ? 'light' : 'dark') }
}
