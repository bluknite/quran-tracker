import {
    createContext,
    useContext,
    useState,
    useEffect,
    type Dispatch,
    type ReactNode,
    type SetStateAction,
} from 'react'
import type { AppTheme, ReaderTheme } from '../types/quran'

const VALID_APP_THEMES: readonly AppTheme[] = ['light', 'dark', 'system']
const VALID_READER_THEMES: readonly ReaderTheme[] = ['paper', 'sepia', 'night']
const APP_THEME_STORAGE_KEY = 'quran_tracker_theme'
const SWIPE_STORAGE_KEY = 'quran_swipe_enabled'
const noop = () => {}

const isAppTheme = (value: string | null): value is AppTheme =>
    value !== null && (VALID_APP_THEMES as readonly string[]).includes(value)

const isReaderTheme = (value: string | null): value is ReaderTheme =>
    value !== null && (VALID_READER_THEMES as readonly string[]).includes(value)

export interface SettingsContextValue {
    theme: AppTheme
    setTheme: (nextTheme: AppTheme) => void
    showDebug: boolean
    setShowDebug: Dispatch<SetStateAction<boolean>>
    readerTheme: ReaderTheme
    setReaderTheme: (nextTheme: ReaderTheme) => void
    isFocusMode: boolean
    setIsFocusMode: Dispatch<SetStateAction<boolean>>
    isSwipeEnabled: boolean
    setIsSwipeEnabled: Dispatch<SetStateAction<boolean>>
}

const SettingsContext = createContext<SettingsContextValue>({
    theme: 'system',
    setTheme: noop,
    showDebug: false,
    setShowDebug: noop,
    readerTheme: 'paper',
    setReaderTheme: noop,
    isFocusMode: false,
    setIsFocusMode: noop,
    isSwipeEnabled: false,
    setIsSwipeEnabled: noop,
})

const applyDocumentTheme = (theme: AppTheme): void => {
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

interface SettingsProviderProps {
    children: ReactNode
}

export const SettingsProvider = ({ children }: SettingsProviderProps) => {
    const [theme, setThemeState] = useState<AppTheme>(() => {
        const stored = localStorage.getItem(APP_THEME_STORAGE_KEY)
        return isAppTheme(stored) ? stored : 'system'
    })

    const [showDebug, setShowDebug] = useState<boolean>(() => {
        const stored = localStorage.getItem('quran_tracker_show_debug')
        return stored ? Boolean(JSON.parse(stored)) : false
    })

    const [readerTheme, setReaderThemeState] = useState<ReaderTheme>(() => {
        const stored = localStorage.getItem('quran_tracker_reader_theme')
        return isReaderTheme(stored) ? stored : 'paper'
    })

    const [isFocusMode, setIsFocusMode] = useState(false)

    const [isSwipeEnabled, setIsSwipeEnabled] = useState<boolean>(() => {
        return localStorage.getItem(SWIPE_STORAGE_KEY) === 'true'
    })

    const setTheme = (nextTheme: AppTheme) => {
        if (isAppTheme(nextTheme)) {
            setThemeState(nextTheme)
        }
    }

    const setReaderTheme = (nextTheme: ReaderTheme) => {
        if (isReaderTheme(nextTheme)) {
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

    useEffect(() => {
        localStorage.setItem(SWIPE_STORAGE_KEY, String(isSwipeEnabled))
    }, [isSwipeEnabled])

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
                isSwipeEnabled,
                setIsSwipeEnabled,
            }}
        >
            {children}
        </SettingsContext.Provider>
    )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSettings = (): SettingsContextValue => useContext(SettingsContext)
