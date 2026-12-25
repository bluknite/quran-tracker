import { createContext, useContext, useState, useEffect } from 'react'

const VALID_READER_THEMES = ['paper', 'sepia', 'night']
const noop = () => {}

const SettingsContext = createContext({
    showDebug: false,
    setShowDebug: noop,
    readerTheme: 'paper',
    setReaderTheme: noop,
    isFocusMode: false,
    setIsFocusMode: noop,
})

export const SettingsProvider = ({ children }) => {
    const [showDebug, setShowDebug] = useState(() => {
        const stored = localStorage.getItem('quran_tracker_show_debug')
        return stored ? JSON.parse(stored) : false
    })

    const [readerTheme, setReaderThemeState] = useState(() => {
        const stored = localStorage.getItem('quran_tracker_reader_theme')
        return VALID_READER_THEMES.includes(stored) ? stored : 'paper'
    })

    const [isFocusMode, setIsFocusMode] = useState(false)

    const setReaderTheme = (nextTheme) => {
        if (VALID_READER_THEMES.includes(nextTheme)) {
            setReaderThemeState(nextTheme)
        }
    }

    useEffect(() => {
        localStorage.setItem('quran_tracker_show_debug', JSON.stringify(showDebug))
    }, [showDebug])

    useEffect(() => {
        localStorage.setItem('quran_tracker_reader_theme', readerTheme)
    }, [readerTheme])

    return (
        <SettingsContext.Provider
            value={{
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
