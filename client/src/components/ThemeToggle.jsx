import { useEffect, useState } from 'react'
import Icon from './Icon'

export const THEME_KEY = 'guc.theme'

function storedTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

// Switches between the dark (default) and light themes and remembers the choice.
// index.html applies the saved theme before the first paint, so there is no flash.
export default function ThemeToggle() {
  const [theme, setTheme] = useState(storedTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Storage is unavailable; the theme still applies for this visit.
    }
  }, [theme])

  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button type="button" className="icon-button" aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} onClick={() => setTheme(next)}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  )
}
