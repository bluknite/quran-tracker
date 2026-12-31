import { useState, useEffect, useCallback, useMemo, useRef, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams, useNavigate, useBlocker } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2, SlidersHorizontal } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { useToast } from '../context/ToastContext'
import { updateKhatmProgress, logPageRangeRead, finishKhatm, undoHighestReadPage } from '../lib/db'
import { queryKeys, readingHistoryQueryOptions, invalidateKhatmCaches } from '../lib/queries'
import { getPageNumber, getPageMapping, getSurahByNumber, getJuzNumber } from '../lib/quran'
import { QuickJumpModal } from '../components/QuickJumpModal'
import type { ReaderTheme, ReadingHistoryRow } from '../types/quran'

interface ReaderThemeConfig {
    label: string
    containerClass: string
    imageClass: string
    shimmerSurfaceClass: string
    shimmerBarClass: string
    shimmerTextClass: string
}

const READER_THEMES: Record<ReaderTheme, ReaderThemeConfig> = {
    paper: {
        label: 'Paper',
        containerClass: 'bg-[#fffcdd]',
        imageClass: '',
        shimmerSurfaceClass: 'bg-[#f6f1c9]/80 border-[#e7dfaa]/80',
        shimmerBarClass: 'bg-[#e7dfaa]/85',
        shimmerTextClass: 'text-amber-900/60',
    },
    sepia: {
        label: 'Sepia',
        containerClass: 'bg-[#efe4c8]',
        imageClass: 'mix-blend-multiply sepia-[.25] brightness-95 contrast-95',
        shimmerSurfaceClass: 'bg-[#e4d5b0]/80 border-[#d5c295]/85',
        shimmerBarClass: 'bg-[#d2be90]/85',
        shimmerTextClass: 'text-amber-950/65',
    },
    night: {
        label: 'Night',
        containerClass: 'bg-[#14171d]',
        imageClass: 'invert-[.91] hue-rotate-180 brightness-95 contrast-95',
        shimmerSurfaceClass: 'bg-slate-900/80 border-slate-800',
        shimmerBarClass: 'bg-slate-800',
        shimmerTextClass: 'text-slate-400',
    },
}

const SHIMMER_LINE_WIDTHS = [
    'w-10/12',
    'w-full',
    'w-full',
    'w-11/12',
    'w-full',
    'w-full',
    'w-11/12',
    'w-full',
    'w-full',
    'w-10/12',
    'w-full',
    'w-full',
    'w-11/12',
    'w-full',
    'w-3/4',
] as const

const READER_THEME_OPTIONS: ReadonlyArray<{ id: ReaderTheme; label: string }> = [
    { id: 'paper', label: 'Paper' },
    { id: 'sepia', label: 'Sepia' },
    { id: 'night', label: 'Night' },
]

export const Reader = () => {
    const [searchParams] = useSearchParams()
    const navigate = useNavigate()
    const queryClient = useQueryClient()
    const { user } = useAuth()
    const { readerTheme, setReaderTheme, isFocusMode, setIsFocusMode } = useSettings()
    const { showToast } = useToast()

    const khatmId = searchParams.get('khatmId')
    const initialSurah = parseInt(searchParams.get('surah') || '', 10) || 1
    const initialAyah = parseInt(searchParams.get('ayah') || '', 10) || 1

    const [currentPage, setCurrentPage] = useState<number>(() => getPageNumber(initialSurah, initialAyah))
    const [lastSavedPage, setLastSavedPage] = useState<number>(currentPage)
    const [isSaving, setIsSaving] = useState(false)
    const [isUndoing, setIsUndoing] = useState(false)
    const [isQuickJumpOpen, setIsQuickJumpOpen] = useState(false)
    const [isFinishConfirmOpen, setIsFinishConfirmOpen] = useState(false)
    const [isOptionsOpen, setIsOptionsOpen] = useState(false)
    const [loadedPage, setLoadedPage] = useState<number | null>(null)
    const [errorPage, setErrorPage] = useState<number | null>(null)
    const [retryCount, setRetryCount] = useState(0)
    const optionsRef = useRef<HTMLDivElement | null>(null)
    const lastSavedPageRef = useRef<number>(currentPage)
    const isFinishingRef = useRef<boolean>(false)

    const isPageLoaded = loadedPage === currentPage
    const hasLoadError = errorPage === currentPage

    const handleImageRef = useCallback(
        (node: HTMLImageElement | null) => {
            if (node && node.complete && node.naturalWidth > 0) {
                setLoadedPage(currentPage)
                setErrorPage((prev) => (prev === currentPage ? null : prev))
            }
        },
        [currentPage]
    )

    const handleRetryImage = useCallback(() => {
        setErrorPage(null)
        setLoadedPage(null)
        setRetryCount((c) => c + 1)
    }, [])

    const { data: readingHistory } = useQuery({
        ...readingHistoryQueryOptions(khatmId),
        enabled: Boolean(user && khatmId),
    })

    const highestPageRead = useMemo<number | null>(() => {
        if (!readingHistory || readingHistory.length === 0) return null
        return Math.max(...readingHistory.map((h) => h.page_number))
    }, [readingHistory])

    const unsavedPages = user && khatmId ? Math.max(0, currentPage - lastSavedPage) : 0
    const hasUnsavedProgress = unsavedPages > 0

    // Warn before closing/reloading the tab with unsaved reading progress
    useEffect(() => {
        if (!hasUnsavedProgress) return

        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault()
            e.returnValue = ''
        }

        window.addEventListener('beforeunload', handleBeforeUnload)
        return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }, [hasUnsavedProgress])

    // Guard in-app navigation away from /read when there is unsaved forward progress
    const blocker = useBlocker(({ currentLocation, nextLocation }) => (
        Boolean(user && khatmId) &&
        !isFinishingRef.current &&
        currentPage > lastSavedPageRef.current &&
        currentLocation.pathname !== nextLocation.pathname
    ))

    useEffect(() => {
        if (blocker.state !== 'blocked') return

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isSaving) {
                blocker.reset()
            }
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [blocker, isSaving])

    // Scroll to top whenever the page changes
    useEffect(() => {
        window.scrollTo(0, 0)
    }, [currentPage])

    const [isSwipeEnabled, setIsSwipeEnabled] = useState<boolean>(() => {
        return localStorage.getItem('quran_swipe_enabled') === 'true'
    })

    const [isTouchDevice, setIsTouchDevice] = useState(false)

    useEffect(() => {
        localStorage.setItem('quran_swipe_enabled', String(isSwipeEnabled))
    }, [isSwipeEnabled])

    useEffect(() => {
        // Detect if the user is on a touch-capable mobile/tablet device
        const checkTouch = () => {
            const legacyNavigator = navigator as Navigator & { msMaxTouchPoints?: number }
            return (
                'ontouchstart' in window ||
                navigator.maxTouchPoints > 0 ||
                (legacyNavigator.msMaxTouchPoints ?? 0) > 0 ||
                window.matchMedia('(pointer: coarse)').matches
            )
        }
        setIsTouchDevice(checkTouch())
    }, [])

    // Touch gesture tracking refs
    const touchStartX = useRef<number | null>(null)
    const touchEndX = useRef<number | null>(null)
    const didSwipeRef = useRef<boolean>(false)

    // Current page data
    const currentMapping = useMemo(() => getPageMapping(currentPage), [currentPage])

    // Format image URL (e.g. page_001.jpg, page_042.jpg, page_604.jpg)
    // Use import.meta.env.BASE_URL for GitHub Pages compatibility
    const basePath = import.meta.env.BASE_URL.replace(/\/+$/, '')
    const getPageImageUrl = useCallback(
        (page: number) => `${basePath}/quran-pages/page_${String(page).padStart(3, '0')}.jpg`,
        [basePath]
    )

    // Handlers for navigation
    const goToNextPage = useCallback(() => {
        setCurrentPage((p) => (p < 604 ? p + 1 : p))
    }, [])

    const goToPrevPage = useCallback(() => {
        setCurrentPage((p) => (p > 1 ? p - 1 : p))
    }, [])

    // Preload adjacent pages (next & previous) to eliminate page-turn flash
    useEffect(() => {
        if (typeof Image === 'undefined') return
        const pagesToPreload = [currentPage + 1, currentPage - 1].filter(
            (p) => p >= 1 && p <= 604
        )
        pagesToPreload.forEach((p) => {
            const img = new Image()
            img.src = getPageImageUrl(p)
        })
    }, [currentPage, getPageImageUrl])

    // Ensure Focus Mode resets if the user navigates away from the Reader
    useEffect(() => {
        return () => setIsFocusMode(false)
    }, [setIsFocusMode])

    // Close compact reader display options popover when clicking outside
    useEffect(() => {
        if (!isOptionsOpen) return

        const handleClickOutside = (event: MouseEvent) => {
            if (optionsRef.current && event.target instanceof Node && !optionsRef.current.contains(event.target)) {
                setIsOptionsOpen(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [isOptionsOpen])

    // Desktop RTL keyboard shortcuts (ArrowLeft = Next, ArrowRight = Prev, Escape = Close modal/popover / Exit Focus Mode)
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (isFinishConfirmOpen) {
                if (e.key === 'Escape' && !isSaving) {
                    setIsFinishConfirmOpen(false)
                }
                return
            }
            if (isQuickJumpOpen || blocker.state === 'blocked') return
            if (e.key === 'Escape' && isOptionsOpen) {
                setIsOptionsOpen(false)
                return
            }
            if (e.metaKey || e.ctrlKey || e.altKey) return

            const target = e.target
            if (
                target instanceof HTMLElement &&
                (target.tagName === 'INPUT' ||
                    target.tagName === 'TEXTAREA' ||
                    target.tagName === 'SELECT' ||
                    target.isContentEditable)
            ) {
                return
            }

            if (e.key === 'ArrowLeft') {
                e.preventDefault()
                goToNextPage()
            } else if (e.key === 'ArrowRight') {
                e.preventDefault()
                goToPrevPage()
            } else if (e.key === 'Escape' && isFocusMode) {
                setIsFocusMode(false)
            }
        }

        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [goToNextPage, goToPrevPage, isQuickJumpOpen, isFinishConfirmOpen, isOptionsOpen, isSaving, blocker.state, isFocusMode, setIsFocusMode])

    const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
        didSwipeRef.current = false
        touchEndX.current = null // Reset end position on new touch
        touchStartX.current = e.targetTouches[0].clientX
    }

    const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
        touchEndX.current = e.targetTouches[0].clientX
    }

    const handleTouchEnd = () => {
        if (!isSwipeEnabled) return
        if (touchStartX.current === null || touchEndX.current === null) return

        const deltaX = touchStartX.current - touchEndX.current
        const SWIPE_THRESHOLD = 50 // Minimum distance in pixels to trigger a swipe

        if (deltaX > SWIPE_THRESHOLD) {
            didSwipeRef.current = true
            // Swiped left -> Go to Prev Page (Follows right button)
            goToPrevPage()
        } else if (deltaX < -SWIPE_THRESHOLD) {
            didSwipeRef.current = true
            // Swiped right -> Go to Next Page (Follows left button)
            goToNextPage()
        }
    }

    const handlePageTap = () => {
        if (didSwipeRef.current) {
            didSwipeRef.current = false
            return
        }
        setIsFocusMode((prev) => !prev)
    }

    const handleEdgeTap = (action: () => void) => {
        if (didSwipeRef.current) {
            didSwipeRef.current = false
            return
        }
        action()
    }

    const persistCurrentProgress = async () => {
        if (!user || !khatmId || !currentMapping) return

        // We save the START of the current page as the progress bookmark.
        // So next time they load the app, they start exactly on this page.
        await updateKhatmProgress(khatmId, currentMapping.start.surah, currentMapping.start.ayah)

        // Log all pages historically read since the last save point.
        // We exclude the current page because they are technically still reading it.
        // We only log if they moved forward (backwards means already read).
        let savedCount = 0
        if (currentPage > lastSavedPageRef.current) {
            const startPage = lastSavedPageRef.current
            const endPage = currentPage - 1
            savedCount = endPage - startPage + 1
            await logPageRangeRead(user.id, khatmId, startPage, endPage)

            const nowIso = new Date().toISOString()
            queryClient.setQueryData<ReadingHistoryRow[]>(
                queryKeys.readingHistory(khatmId),
                (prev = []) => {
                    const existing = new Set(prev.map((entry) => entry.page_number))
                    const added: ReadingHistoryRow[] = []
                    for (let p = endPage; p >= startPage; p--) {
                        if (!existing.has(p)) {
                            added.push({ page_number: p, read_at: nowIso })
                        }
                    }
                    return [...added, ...prev]
                }
            )
            queryClient.invalidateQueries({
                queryKey: queryKeys.readingHistory(khatmId),
                refetchType: 'inactive',
            })
        }

        invalidateKhatmCaches(queryClient, { userId: user.id, khatmId })

        // Update the reference point for the next bulk save.
        // Now, this current unread page becomes the start of the next range!
        lastSavedPageRef.current = currentPage
        setLastSavedPage(currentPage)

        if (savedCount > 0) {
            showToast(`Saved ${savedCount} ${savedCount === 1 ? 'page' : 'pages'}`)
        }
    }

    const saveProgress = async () => {
        if (!user || !khatmId || !currentMapping) return
        setIsSaving(true)

        await persistCurrentProgress()

        // Update URL to match new saved state
        navigate(`/read?khatmId=${khatmId}&surah=${currentMapping.start.surah}&ayah=${currentMapping.start.ayah}`, { replace: true })

        setTimeout(() => setIsSaving(false), 1000)
    }

    const handleSaveAndLeave = async () => {
        if (!user || !khatmId || isSaving) return
        setIsSaving(true)
        try {
            await persistCurrentProgress()
            blocker.proceed?.()
        } finally {
            setIsSaving(false)
        }
    }

    const handleFinishKhatm = async () => {
        if (!user || !khatmId) return
        setIsSaving(true)
        isFinishingRef.current = true

        try {
            // Log the final remaining block, specifically INCLUDING page 604.
            if (currentPage >= lastSavedPageRef.current) {
                await logPageRangeRead(user.id, khatmId, lastSavedPageRef.current, 604)
            }

            // Reset user progress back to Surah 1, Ayah 1
            await updateKhatmProgress(khatmId, 1, 1)

            // Mark Khatm as completed
            await finishKhatm(khatmId)

            invalidateKhatmCaches(queryClient, {
                userId: user.id,
                khatmId,
                includeHistory: true,
            })

            lastSavedPageRef.current = 604
            setLastSavedPage(604)

            showToast('Khatm completed!')

            // Send the user to the Dashboard to see their updated histogram
            navigate(`/khatm/${khatmId}`)
        } catch (err) {
            isFinishingRef.current = false
            setIsSaving(false)
            showToast('Failed to complete Khatm', 'error')
            throw err
        }
    }

    const handleUndo = async () => {
        if (!user || !khatmId || isUndoing || isSaving) return

        setIsUndoing(true)
        const success = await undoHighestReadPage(khatmId)

        if (success) {
            // Re-fetch highest page into the shared cache to update state and hide button
            const history = await queryClient.fetchQuery({
                ...readingHistoryQueryOptions(khatmId),
                staleTime: 0,
            })
            invalidateKhatmCaches(queryClient, { userId: user.id, khatmId })

            let newHighest: number | null = null
            if (history && history.length > 0) {
                newHighest = Math.max(...history.map((h) => h.page_number))
            }

            // Adjust the save tracker so we don't accidentally re-log the deleted block
            const nextSavedPage = newHighest ? newHighest + 1 : 1
            lastSavedPageRef.current = nextSavedPage
            setLastSavedPage(nextSavedPage)
            showToast('Undid last read page')
        } else {
            showToast('Failed to undo read page', 'error')
        }

        setIsUndoing(false)
    }

    const imageUrl = getPageImageUrl(currentPage)

    // Extract active Surah & Juz metadata for the header
    const activeSurahMeta = useMemo(() => {
        if (!currentMapping) return null
        return getSurahByNumber(currentMapping.start.surah)
    }, [currentMapping])

    const currentJuz = useMemo(() => {
        if (!currentMapping) return 1
        return getJuzNumber(currentMapping.start.surah, currentMapping.start.ayah)
    }, [currentMapping])

    const activeTheme = READER_THEMES[readerTheme] || READER_THEMES.paper
    const navbarPortalTarget = document.getElementById('navbar-center-portal')

    return (
        <div
            data-reader-theme={readerTheme}
            data-focus-mode={isFocusMode ? 'true' : 'false'}
            className={`flex flex-col w-full overflow-hidden transition-colors duration-300 ${activeTheme.containerClass} ${
                isFocusMode ? 'fixed inset-0 z-40 h-dvh' : 'h-full'
            }`}
        >

            {/* Center Display Header Portaled to Navbar (Surah Title & Info) */}
            {navbarPortalTarget && createPortal(
                <div className="text-center pointer-events-auto flex flex-col items-center justify-center -mt-0.5 mx-2 py-1 w-full">
                    {activeSurahMeta && (
                        <div className="font-semibold text-slate-800 dark:text-slate-100 leading-tight flex items-center justify-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
                            <span className="text-sm sm:text-base tracking-tight truncate">{activeSurahMeta.englishName}</span>
                            <span className="hidden sm:inline text-slate-300 dark:text-slate-600 font-light ml-0.5 sm:ml-1" aria-hidden="true">•</span>
                            <span
                                data-testid="reader-ayah-count"
                                className="hidden sm:inline text-[10px] sm:text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide pt-0.5 mt-0.5 shrink-0"
                            >
                                {activeSurahMeta.numberOfAyahs} Ayahs
                            </span>
                            <span className="text-slate-300 dark:text-slate-600 font-light ml-0.5 sm:ml-1 shrink-0" aria-hidden="true">•</span>
                            <span className="text-sm sm:text-base font-arabic pt-1 shrink-0" dir="rtl">{activeSurahMeta.name}</span>
                        </div>
                    )}

                    {/* Quick Jump Trigger + Compact Reader Options Popover & Focus */}
                    <div className="flex items-center justify-center gap-1.5 mt-1 sm:mt-1.5">
                        <button
                            type="button"
                            onClick={() => {
                                setIsOptionsOpen(false)
                                setIsQuickJumpOpen(true)
                            }}
                            aria-label="Jump to Surah, Juz, or Page"
                            className="font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 bg-slate-100/80 dark:bg-slate-800/80 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700/50 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 hover:border-emerald-400/60 transition-colors cursor-pointer"
                        >
                            <span className="text-slate-500 dark:text-slate-400 font-medium text-[10px] sm:text-xs leading-none">
                                Page <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{currentPage}</strong>
                            </span>
                            <span className="text-slate-300 dark:text-slate-600 text-[10px] leading-none">•</span>
                            <span className="text-slate-500 dark:text-slate-400 font-medium text-[10px] sm:text-xs leading-none">
                                Juz <strong className="text-amber-600 dark:text-amber-400 font-bold">{currentJuz}</strong>
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                        </button>

                        {/* Compact Reader Display Options Popover */}
                        <div className="relative" ref={optionsRef}>
                            <button
                                type="button"
                                onClick={() => setIsOptionsOpen((prev) => !prev)}
                                aria-label="Reader display options"
                                aria-expanded={isOptionsOpen}
                                title="Reader appearance & touch options"
                                className={`inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-full border text-[10px] sm:text-xs font-semibold leading-none transition-colors cursor-pointer ${
                                    isOptionsOpen
                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400/70 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-slate-100/80 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700/50 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 hover:border-emerald-400/60'
                                }`}
                            >
                                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="hidden sm:inline">{activeTheme.label}</span>
                            </button>

                            {isOptionsOpen && (
                                <div
                                    data-testid="reader-options-popover"
                                    className="absolute left-1/2 -translate-x-1/2 sm:left-auto sm:right-0 sm:translate-x-0 top-full mt-2 w-60 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 p-3 text-left z-50 space-y-3 animate-popover-in origin-top sm:origin-top-right"
                                >
                                    <div>
                                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                                            Reader Appearance
                                        </p>
                                        <div
                                            role="group"
                                            aria-label="Reader appearance"
                                            className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-900/70 p-0.5"
                                        >
                                            {READER_THEME_OPTIONS.map((option) => {
                                                const isSelected = readerTheme === option.id
                                                return (
                                                    <button
                                                        key={option.id}
                                                        type="button"
                                                        aria-pressed={isSelected}
                                                        onClick={() => setReaderTheme(option.id)}
                                                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                                            isSelected
                                                                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                                        }`}
                                                    >
                                                        {option.label}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>

                                    {isTouchDevice && (
                                        <label className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-700/70 cursor-pointer">
                                            <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                                                Swipe to turn pages
                                            </span>
                                            <span className="relative inline-flex items-center shrink-0">
                                                <input
                                                    type="checkbox"
                                                    className="sr-only peer"
                                                    checked={isSwipeEnabled}
                                                    onChange={(e) => setIsSwipeEnabled(e.target.checked)}
                                                />
                                                <span className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-500 shadow-inner"></span>
                                            </span>
                                        </label>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* 1-Click Focus Mode Trigger */}
                        <button
                            type="button"
                            onClick={() => {
                                setIsOptionsOpen(false)
                                setIsFocusMode(true)
                            }}
                            aria-label="Enter focus mode"
                            title="Enter focus mode"
                            className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700/50 bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 hover:border-emerald-400/60 text-[10px] sm:text-xs font-semibold leading-none text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                        >
                            <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Focus</span>
                        </button>
                    </div>
                </div>,
                navbarPortalTarget
            )}

            {/* Floating Focus Mode Controls */}
            {isFocusMode && (
                <>
                    <div
                        data-testid="focus-page-pill"
                        className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] z-50 flex items-center gap-1.5"
                    >
                        <button
                            type="button"
                            onClick={() => setIsQuickJumpOpen(true)}
                            aria-label="Jump to Surah, Juz, or Page"
                            className="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-900/45 hover:bg-slate-900/70 text-white/90 backdrop-blur-md shadow-xs transition-colors tabular-nums cursor-pointer"
                        >
                            Page {currentPage} · Juz {currentJuz}
                        </button>
                        {hasUnsavedProgress && (
                            <button
                                type="button"
                                onClick={() => (currentPage === 604 ? setIsFinishConfirmOpen(true) : saveProgress())}
                                disabled={isSaving}
                                aria-label={
                                    currentPage === 604
                                        ? 'Finish Khatm'
                                        : `Save ${unsavedPages} unsaved ${unsavedPages === 1 ? 'page' : 'pages'}`
                                }
                                title={
                                    currentPage === 604
                                        ? 'Complete your Khatm'
                                        : `Tap to save ${unsavedPages} ${unsavedPages === 1 ? 'page' : 'pages'}`
                                }
                                className="px-2.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-600/80 hover:bg-emerald-600 text-white backdrop-blur-md shadow-xs transition-colors tabular-nums disabled:opacity-60 cursor-pointer"
                            >
                                {isSaving ? 'Saved!' : `${unsavedPages} unsaved`}
                            </button>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={() => setIsFocusMode(false)}
                        aria-label="Exit focus mode"
                        className="fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-50 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-900/75 text-white hover:bg-slate-900 backdrop-blur-md shadow-md transition-opacity"
                    >
                        Exit Focus
                    </button>
                </>
            )}

            {/* Reader Container (Scrollable Region) */}
            <div
                className={`flex-1 min-h-0 w-full flex justify-center custom-scrollbar relative ${
                    isFocusMode
                        ? 'items-center overflow-hidden pt-[calc(3.25rem+env(safe-area-inset-top))] pb-[calc(3.25rem+env(safe-area-inset-bottom))]'
                        : 'overflow-y-auto'
                }`}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
            >
                {isFocusMode && (
                    <>
                        {/* Left 20% edge tap zone -> Next page (RTL) */}
                        <button
                            type="button"
                            data-testid="focus-edge-next"
                            aria-label="Next page"
                            disabled={currentPage === 604}
                            onClick={() => handleEdgeTap(goToNextPage)}
                            className="absolute top-[calc(3.25rem+env(safe-area-inset-top))] bottom-0 left-0 w-[20%] z-10 flex items-center justify-start pl-3 sm:pl-5 bg-transparent border-0 focus:outline-none cursor-pointer disabled:pointer-events-none opacity-0 [@media(hover:hover)]:hover:opacity-100 transition-opacity"
                        >
                            <span className="p-2 rounded-full bg-slate-900/45 text-white/90 backdrop-blur-sm shadow-sm">
                                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                            </span>
                        </button>

                        {/* Right 20% edge tap zone -> Previous page (RTL) */}
                        <button
                            type="button"
                            data-testid="focus-edge-prev"
                            aria-label="Previous page"
                            disabled={currentPage === 1}
                            onClick={() => handleEdgeTap(goToPrevPage)}
                            className="absolute top-[calc(3.25rem+env(safe-area-inset-top))] bottom-0 right-0 w-[20%] z-10 flex items-center justify-end pr-3 sm:pr-5 bg-transparent border-0 focus:outline-none cursor-pointer disabled:pointer-events-none opacity-0 [@media(hover:hover)]:hover:opacity-100 transition-opacity"
                        >
                            <span className="p-2 rounded-full bg-slate-900/45 text-white/90 backdrop-blur-sm shadow-sm">
                                <ChevronRight className="w-5 h-5" aria-hidden="true" />
                            </span>
                        </button>
                    </>
                )}

                {!isPageLoaded && !hasLoadError && (
                    <div
                        data-testid="page-load-shimmer"
                        role="status"
                        aria-label={`Loading Quran Page ${currentPage}`}
                        className={`absolute inset-0 flex items-center justify-center pointer-events-none px-4 ${
                            isFocusMode
                                ? 'pt-[calc(3.25rem+env(safe-area-inset-top))] pb-[calc(3.25rem+env(safe-area-inset-bottom))]'
                                : 'pt-2 pb-[calc(7rem+env(safe-area-inset-bottom))]'
                        }`}
                    >
                        <div
                            className={`h-full max-h-[820px] max-w-full aspect-[5/8] rounded-xl border p-6 sm:p-8 flex flex-col justify-between animate-pulse ${activeTheme.shimmerSurfaceClass}`}
                        >
                            {/* Ornamental Surah header bar */}
                            <div className="flex items-center justify-center">
                                <div className={`h-5 w-2/5 rounded-full ${activeTheme.shimmerBarClass}`} />
                            </div>

                            {/* 15-line Madani Mushaf shimmer bars */}
                            <div className="flex-1 flex flex-col justify-evenly py-4 gap-2">
                                {SHIMMER_LINE_WIDTHS.map((widthClass, idx) => (
                                    <div
                                        key={idx}
                                        className={`h-2.5 sm:h-3 rounded-full mx-auto ${widthClass} ${activeTheme.shimmerBarClass}`}
                                    />
                                ))}
                            </div>

                            {/* Subtle page footer */}
                            <div className={`text-center text-xs font-medium tracking-wide tabular-nums ${activeTheme.shimmerTextClass}`}>
                                Page {currentPage}
                            </div>
                        </div>
                    </div>
                )}

                {hasLoadError && (
                    <div
                        data-testid="page-load-error"
                        role="alert"
                        className={`absolute inset-0 z-20 flex items-center justify-center px-4 ${
                            isFocusMode
                                ? 'pt-[calc(3.25rem+env(safe-area-inset-top))] pb-[calc(3.25rem+env(safe-area-inset-bottom))]'
                                : 'pt-2 pb-[calc(7rem+env(safe-area-inset-bottom))]'
                        }`}
                    >
                        <div className={`w-full max-w-sm rounded-2xl border p-6 text-center shadow-sm ${activeTheme.shimmerSurfaceClass}`}>
                            <p className={`text-sm font-semibold mb-1 ${activeTheme.shimmerTextClass}`}>
                                Couldn&apos;t load Page {currentPage}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                                Check your connection and try again.
                            </p>
                            <button
                                type="button"
                                onClick={handleRetryImage}
                                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                            >
                                Retry
                            </button>
                        </div>
                    </div>
                )}

                <img
                    key={`${currentPage}-${retryCount}`}
                    ref={handleImageRef}
                    src={imageUrl}
                    alt={`Quran Page ${currentPage}`}
                    onClick={handlePageTap}
                    onLoad={() => {
                        setLoadedPage(currentPage)
                        setErrorPage((prev) => (prev === currentPage ? null : prev))
                    }}
                    onError={() => {
                        setErrorPage(currentPage)
                    }}
                    className={`max-h-full w-full max-w-5xl object-contain cursor-pointer transition-[filter,opacity] duration-200 ease-out ${
                        isPageLoaded ? 'opacity-100' : 'opacity-0'
                    } ${isFocusMode ? '' : 'pt-2 pb-[calc(7rem+env(safe-area-inset-bottom))]'} ${activeTheme.imageClass}`}
                />
            </div>

            {/* Bottom Utility Bar (Sticky) */}
            {!isFocusMode && (
                <div
                    data-testid="reader-bottom-bar"
                    className="fixed bottom-0 left-0 right-0 w-full flex justify-between items-center gap-4 bg-white/80 dark:bg-slate-800/80 backdrop-blur-lg pt-4 px-4 sm:px-8 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-1px_3px_rgba(0,0,0,0.1)] z-50 border-t border-slate-200/50 dark:border-slate-700/50"
                >
                    <button
                        onClick={goToNextPage}
                        disabled={currentPage === 604}
                        className="px-4 py-3 bg-slate-100/90 dark:bg-slate-700/90 text-slate-700 dark:text-slate-200 rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-600 transition shrink-0 font-medium"
                    >
                        ← Next
                    </button>

                    {khatmId ? (
                        currentPage === highestPageRead ? (
                            <button
                                onClick={handleUndo}
                                disabled={isUndoing || !user}
                                className={`flex-1 px-4 py-3 rounded-lg font-bold transition flex items-center justify-center gap-2 ${!user
                                    ? 'bg-slate-200/90 text-slate-400 dark:bg-slate-800/90 dark:text-slate-600 cursor-not-allowed'
                                    : isUndoing
                                        ? 'bg-red-100/90 text-red-500 dark:bg-red-900/50'
                                        : 'bg-white/80 dark:bg-slate-800/80 text-red-500 hover:bg-slate-50 dark:hover:bg-slate-700 border border-red-200 dark:border-red-500/30'
                                    }`}
                                title="Undo this read page"
                            >
                                {isUndoing ? 'Undoing...' : '↺ Undo Read Page'}
                            </button>
                        ) : currentPage === 604 ? (
                            <button
                                onClick={() => setIsFinishConfirmOpen(true)}
                                disabled={isSaving || !user}
                                className={`flex-1 px-4 py-3 rounded-lg font-bold transition flex items-center justify-center gap-2 ${!user
                                    ? 'bg-slate-200/90 text-slate-400 dark:bg-slate-800/90 dark:text-slate-600 cursor-not-allowed'
                                    : isSaving
                                        ? 'bg-amber-100/90 text-amber-600 dark:bg-amber-900/50'
                                        : 'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:from-amber-600 hover:to-orange-600 shadow-sm shadow-amber-500/20'
                                    }`}
                                title={!user ? 'Sign in to save progress' : 'Complete your Khatm'}
                            >
                                {isSaving ? 'Logging...' : '✨ Finish Khatm ✨'}
                            </button>
                        ) : (
                            <button
                                onClick={saveProgress}
                                disabled={isSaving || !user || currentPage <= lastSavedPage}
                                className={`flex-1 px-4 py-3 rounded-lg font-medium transition ${!user
                                    ? 'bg-slate-200/90 text-slate-400 dark:bg-slate-800/90 dark:text-slate-600 cursor-not-allowed'
                                    : (currentPage <= lastSavedPage)
                                        ? 'bg-slate-100/90 text-slate-400 dark:bg-slate-800/90 dark:text-slate-500 cursor-default'
                                        : isSaving
                                            ? 'bg-emerald-100/90 text-emerald-600 dark:bg-emerald-900/50'
                                            : 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-sm shadow-emerald-500/20'
                                    }`}
                                title={
                                    !user
                                        ? 'Sign in to save progress'
                                        : currentPage <= lastSavedPage
                                            ? 'Progress is already saved for this page and prior pages. Read on!'
                                            : `Save ${unsavedPages === 1 ? `page ${lastSavedPage}` : `pages ${lastSavedPage}–${currentPage - 1}`} as read`
                                }
                            >
                                {
                                    isSaving
                                        ? 'Saved!'
                                        : currentPage < lastSavedPage
                                            ? 'Previously Read'
                                            : currentPage === lastSavedPage
                                                ? 'Flip page to save'
                                                : `Save ${unsavedPages} ${unsavedPages === 1 ? 'Page' : 'Pages'}`
                                }
                            </button>
                        )
                    ) : (
                        <div className="flex-1 flex justify-center text-sm font-medium text-slate-400 dark:text-slate-500 tracking-wide uppercase">
                            Just Reciting
                        </div>
                    )}

                    <button
                        onClick={goToPrevPage}
                        disabled={currentPage === 1}
                        className="px-4 py-3 bg-slate-100/90 dark:bg-slate-700/90 text-slate-700 dark:text-slate-200 rounded-lg disabled:opacity-50 hover:bg-slate-200 dark:hover:bg-slate-600 transition shrink-0 font-medium"
                    >
                        Prev →
                    </button>
                </div>
            )}

            {/* Quick Jump Modal (Surah / Juz / Page) */}
            {isQuickJumpOpen && (
                <QuickJumpModal
                    currentPage={currentPage}
                    currentSurahNumber={activeSurahMeta?.number}
                    currentJuz={currentJuz}
                    savedPage={khatmId ? lastSavedPage : null}
                    onSelectPage={setCurrentPage}
                    onClose={() => setIsQuickJumpOpen(false)}
                />
            )}

            {/* Finish Khatm Confirmation Modal */}
            {isFinishConfirmOpen && (() => {
                const startPage = Math.min(lastSavedPage, 604)
                const finalPagesCount = 604 - startPage + 1
                const pagesSummary = finalPagesCount === 1
                    ? 'page 604'
                    : `pages ${startPage}–604 (${finalPagesCount} pages)`

                return (
                    <div
                        className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="finish-khatm-title"
                        onClick={(e) => {
                            if (e.target === e.currentTarget && !isSaving) {
                                setIsFinishConfirmOpen(false)
                            }
                        }}
                    >
                        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6 text-left animate-modal-in">
                            <h2
                                id="finish-khatm-title"
                                className="text-lg font-bold text-slate-900 dark:text-slate-100"
                            >
                                Complete This Khatm?
                            </h2>
                            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                                This will log{' '}
                                <strong className="text-slate-800 dark:text-slate-200">{pagesSummary}</strong>, mark
                                this Khatm as completed, and reset the bookmark to Surah 1:1.
                            </p>

                            <div className="mt-6 flex flex-col gap-2.5">
                                <button
                                    type="button"
                                    onClick={handleFinishKhatm}
                                    disabled={isSaving}
                                    className="w-full px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-sm shadow-amber-500/20 transition disabled:opacity-50"
                                >
                                    {isSaving ? 'Completing...' : 'Yes, Complete Khatm'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsFinishConfirmOpen(false)}
                                    disabled={isSaving}
                                    className="w-full px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                )
            })()}

            {/* Unsaved Progress Leave Guard Modal */}
            {blocker.state === 'blocked' && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="unsaved-progress-title"
                >
                    <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6 text-left animate-modal-in">
                        <h2
                            id="unsaved-progress-title"
                            className="text-lg font-bold text-slate-900 dark:text-slate-100"
                        >
                            Unsaved Reading Progress
                        </h2>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                            You have{' '}
                            <strong className="text-slate-800 dark:text-slate-200">
                                {unsavedPages} unsaved {unsavedPages === 1 ? 'page' : 'pages'}
                            </strong>{' '}
                            ({unsavedPages === 1 ? `page ${lastSavedPage}` : `pages ${lastSavedPage}–${currentPage - 1}`}).
                            Would you like to save before leaving?
                        </p>

                        <div className="mt-6 flex flex-col gap-2.5">
                            <button
                                onClick={handleSaveAndLeave}
                                disabled={isSaving}
                                className="w-full px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-500 hover:bg-emerald-600 transition disabled:opacity-50"
                            >
                                {isSaving ? 'Saving...' : `Save ${unsavedPages} ${unsavedPages === 1 ? 'Page' : 'Pages'} & Leave`}
                            </button>
                            <button
                                onClick={() => blocker.proceed()}
                                disabled={isSaving}
                                className="w-full px-4 py-2.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 transition disabled:opacity-50"
                            >
                                Leave Without Saving
                            </button>
                            <button
                                onClick={() => blocker.reset()}
                                disabled={isSaving}
                                className="w-full px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition disabled:opacity-50"
                            >
                                Stay & Keep Reading
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    )
}
