import { createContext, useContext, useState, useEffect } from 'react'

const VALID_APP_THEMES = ['light', 'dark', 'system']
const VALID_READER_THEMES = ['paper', 'sepia', 'night']
const APP_THEME_STORAGE_KEY = 'quran_tracker_theme'
const noop = () => {}

const SettingsContext = createContext({
    theme: 'system',
    setTheme: noop,
    showDebug: false,
    setShowDebug: noop,
    readerTheme: 'paper',
    setReaderTheme: noop,
    isFocusMode: false,
    setIsFocusMode: noop,
})

const applyDocumentTheme = (theme) => {
    const prefersDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
    const isDark = theme === 'dark' || (theme === 'system' && prefersDark)

    if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', isDark)
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'
    }
}

export const SettingsProvider = ({ children }) => {
    const [theme, setThemeState] = useState(() => {
        const stored = localStorage.getItem(APP_THEME_STORAGE_KEY)
        return VALID_APP_THEMES.includes(stored) ? stored : 'system'
    })

    const [showDebug, setShowDebug] = useState(() => {
        const stored = localStorage.getItem('quran_tracker_show_debug')
        return stored ? JSON.parse(stored) : false
    })

    const [readerTheme, setReaderThemeState] = useState(() => {
        const stored = localStorage.getItem('quran_tracker_reader_theme')
        return VALID_READER_THEMES.includes(stored) ? stored : 'paper'
    })

    const [isFocusMode, setIsFocusMode] = useState(false)

    const setTheme = (nextTheme) => {
        if (VALID_APP_THEMES.includes(nextTheme)) {
            setThemeState(nextTheme)
        }
    }

    const setReaderTheme = (nextTheme) => {
        if (VALID_READER_THEMES.includes(nextTheme)) {
            setReaderThemeState(nextTheme)
        }
    }

    useEffect(() => {
        localStorage.setItem(APP_THEME_STORAGE_KEY, theme)
        applyDocumentTheme(theme)

        if (
            theme !== 'system' ||
            typeof window === 'undefined' ||
            typeof window.matchMedia !== 'function'
        ) {
            return undefined
        }

        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
        const handleChange = () => applyDocumentTheme('system')

        if (typeof mediaQuery.addEventListener === 'function') {
            mediaQuery.addEventListener('change', handleChange)
            return () => mediaQuery.removeEventListener('change', handleChange)
        }
        if (typeof mediaQuery.addListener === 'function') {
            mediaQuery.addListener(handleChange)
            return () => mediaQuery.removeListener(handleChange)
        }
        return undefined
    }, [theme])

    useEffect(() => {
        localStorage.setItem('quran_tracker_show_debug', JSON.stringify(showDebug))
    }, [showDebug])

    useEffect(() => {
        localStorage.setItem('quran_tracker_reader_theme', readerTheme)
    }, [readerTheme])

    return (
        <SettingsContext.Provider
            value={{
                theme,
                setTheme,
                showDebug,
                setShowDebug,
                readerTheme,
                setReaderTheme,
                isFocusMode,
                setIsFocusMode,
            }}
        >
            {children}
        </SettingsContext.Provider>
    )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSettings = () => useContext(SettingsContext)
