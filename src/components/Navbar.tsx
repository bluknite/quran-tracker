import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useState, useEffect, useRef } from 'react'
import { useSettings } from '../context/SettingsContext'
import { BookOpen, ChevronDown, Settings, X, LogOut } from 'lucide-react'
import type { AppTheme, ReaderTheme } from '../types/quran'

const APP_THEME_OPTIONS: ReadonlyArray<{ id: AppTheme; label: string }> = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'system', label: 'System' },
]

const READER_THEME_OPTIONS: ReadonlyArray<{ id: ReaderTheme; label: string }> = [
    { id: 'paper', label: 'Paper' },
    { id: 'sepia', label: 'Sepia' },
    { id: 'night', label: 'Night' },
]

const detectTouchDevice = (): boolean => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
    const legacyNavigator = navigator as Navigator & { msMaxTouchPoints?: number }
    return (
        navigator.maxTouchPoints > 0 ||
        (legacyNavigator.msMaxTouchPoints ?? 0) > 0 ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
    )
}

export const Navbar = () => {
    const { user, signInWithGoogle, signOut } = useAuth()
    const {
        theme,
        setTheme,
        showDebug,
        setShowDebug,
        readerTheme,
        setReaderTheme,
        isFocusMode,
        isSwipeEnabled,
        setIsSwipeEnabled,
    } = useSettings()
    const [isSettingsOpen, setIsSettingsOpen] = useState(false)
    const [isAdvancedOpen, setIsAdvancedOpen] = useState(false)
    const [isTouchDevice] = useState<boolean>(detectTouchDevice)
    const settingsRef = useRef<HTMLDivElement | null>(null)
    const location = useLocation()
    const isReading = location.pathname.startsWith('/read')
    const khatmId = new URLSearchParams(location.search).get('khatmId')

    const closeSettings = () => {
        setIsSettingsOpen(false)
        setIsAdvancedOpen(false)
    }

    // Close settings if clicked outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (settingsRef.current && event.target instanceof Node && !settingsRef.current.contains(event.target)) {
                setIsSettingsOpen(false)
                setIsAdvancedOpen(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    return (
        <nav className={`bg-white/80 dark:bg-slate-800/80 backdrop-blur-md sticky top-0 z-50 border-b border-gray-200 dark:border-slate-700/50 transition-colors duration-300 ${isReading && isFocusMode ? 'hidden' : ''}`}>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex justify-between min-h-[4rem] py-1.5 sm:py-0 relative items-center">
                    <div className="flex items-center z-10 shrink-0">
                        <Link to={isReading && khatmId ? `/khatm/${khatmId}` : '/'} className="flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:text-emerald-500 dark:hover:text-emerald-400 transition-colors">
                            {isReading ? (
                                <BookOpen className="w-6 h-6" aria-hidden="true" />
                            ) : (
                                <span className="text-2xl font-bold bg-gradient-to-r from-emerald-500 to-teal-400 bg-clip-text text-transparent">
                                    Quran Tracker
                                </span>
                            )}
                        </Link>
                    </div>

                    {/* Center Portal Target */}
                    <div id="navbar-center-portal" className="flex-1 flex justify-center items-center min-w-0 pointer-events-none"></div>

                    <div className="flex items-center justify-end gap-3 z-10 shrink-0 w-auto">
                        {!user && (
                            <button
                                onClick={signInWithGoogle}
                                className="px-4 py-2 text-sm font-medium text-white bg-emerald-500 hover:bg-emerald-600 rounded-lg shadow-sm shadow-emerald-500/30 transition-all hover:shadow-emerald-500/50"
                            >
                                Sign In with Google
                            </button>
                        )}

                        <div className="relative" ref={settingsRef}>
                            <button
                                onClick={() => {
                                    if (isSettingsOpen) {
                                        closeSettings()
                                    } else {
                                        setIsSettingsOpen(true)
                                    }
                                }}
                                className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 outline-none"
                                aria-label="Settings"
                                aria-expanded={isSettingsOpen}
                            >
                                <Settings className="w-6 h-6" aria-hidden="true" />
                            </button>

                            {/* Slide-out Menu */}
                            {isSettingsOpen && (
                                <div className="absolute right-0 top-14 mt-1 w-72 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-left z-50 animate-popover-in origin-top-right">
                                    <div className="flex justify-between items-center p-4 border-b border-slate-100 dark:border-slate-700">
                                        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Settings</h3>
                                        <button onClick={closeSettings} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors p-1 bg-slate-50 dark:bg-slate-700 rounded-md" aria-label="Close settings">
                                            <X className="w-4 h-4" aria-hidden="true" />
                                        </button>
                                    </div>

                                    <div className="p-4 flex flex-col gap-5">
                                        <div>
                                            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">App Theme</p>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2.5">Switch between Light, Dark, or System appearance.</p>
                                            <div
                                                role="group"
                                                aria-label="App theme"
                                                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/70"
                                            >
                                                {APP_THEME_OPTIONS.map((option) => (
                                                    <button
                                                        key={option.id}
                                                        type="button"
                                                        aria-pressed={theme === option.id}
                                                        onClick={() => setTheme(option.id)}
                                                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                                                            theme === option.id
                                                                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                                                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                                        }`}
                                                    >
                                                        {option.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="pt-4 border-t border-slate-100 dark:border-slate-700/70">
                                            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Reader Appearance</p>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2.5">Choose a comfortable Mushaf backdrop.</p>
                                            <div
                                                role="group"
                                                aria-label="Reader appearance"
                                                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/70"
                                            >
                                                {READER_THEME_OPTIONS.map((option) => (
                                                    <button
                                                        key={option.id}
                                                        type="button"
                                                        aria-pressed={readerTheme === option.id}
                                                        onClick={() => setReaderTheme(option.id)}
                                                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                                                            readerTheme === option.id
                                                                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                                                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                                        }`}
                                                    >
                                                        {option.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {isTouchDevice && (
                                            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-700/70">
                                                <div className="pr-4">
                                                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Swipe to Turn Pages</p>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Swipe left or right in the reader to flip pages.</p>
                                                </div>
                                                <button
                                                    type="button"
                                                    role="switch"
                                                    aria-checked={isSwipeEnabled}
                                                    aria-label="Swipe to turn pages"
                                                    onClick={() => setIsSwipeEnabled((prev) => !prev)}
                                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isSwipeEnabled ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-600'}`}
                                                >
                                                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${isSwipeEnabled ? 'translate-x-5' : 'translate-x-0'}`}></span>
                                                </button>
                                            </div>
                                        )}

                                        {user && (
                                            <div className="pt-4 border-t border-slate-100 dark:border-slate-700/70">
                                                <button
                                                    type="button"
                                                    onClick={() => setIsAdvancedOpen((prev) => !prev)}
                                                    aria-expanded={isAdvancedOpen}
                                                    className="w-full flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors cursor-pointer"
                                                >
                                                    <span>Advanced settings</span>
                                                    <ChevronDown
                                                        className={`w-4 h-4 transition-transform ${isAdvancedOpen ? 'rotate-180' : ''}`}
                                                        aria-hidden="true"
                                                    />
                                                </button>

                                                {isAdvancedOpen && (
                                                    <div className="flex items-center justify-between pt-3 animate-fade-in">
                                                        <div className="pr-4">
                                                            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Show Debug Forecasts</p>
                                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Display alternative mathematical completion projections.</p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            role="switch"
                                                            aria-checked={showDebug}
                                                            aria-label="Show debug forecasts"
                                                            onClick={() => setShowDebug(!showDebug)}
                                                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${showDebug ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-600'}`}
                                                        >
                                                            <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${showDebug ? 'translate-x-5' : 'translate-x-0'}`}></span>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {user && (
                                        <div className="p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-100 dark:border-slate-700 border-dashed">
                                            <button
                                                onClick={() => {
                                                    closeSettings()
                                                    signOut()
                                                }}
                                                className="w-full px-4 py-2.5 text-sm font-medium text-red-600 dark:text-red-400 bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 rounded-lg transition-colors flex justify-center items-center gap-2"
                                            >
                                                <LogOut className="w-4 h-4" aria-hidden="true" />
                                                Sign Out
                                            </button>
                                        </div>
                                    )}

                                    <div
                                        data-testid="app-version"
                                        className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-700/70 flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500"
                                    >
                                        <span>
                                            {(() => {
                                                const version = import.meta.env.VITE_APP_VERSION
                                                const buildNum = import.meta.env.VITE_APP_BUILD_NUMBER
                                                const commit = import.meta.env.VITE_APP_COMMIT || 'dev'
                                                const prefix =
                                                    version && version !== '0.0.0'
                                                        ? `v${version}`
                                                        : buildNum
                                                            ? `Build #${buildNum}`
                                                            : 'Build'
                                                const numSuffix = version && version !== '0.0.0' && buildNum ? ` #${buildNum}` : ''
                                                return `${prefix}${numSuffix} · ${commit}`
                                            })()}
                                        </span>
                                        {import.meta.env.VITE_APP_BUILD_DATE && (
                                            <span>{import.meta.env.VITE_APP_BUILD_DATE}</span>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </nav>
    )
}
