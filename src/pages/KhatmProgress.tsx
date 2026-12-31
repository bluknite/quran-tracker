import { useEffect, useState, useMemo, lazy, Suspense, type FormEvent } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, X, Pencil, ChevronDown } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
    updateKhatmLabel,
    updateKhatmTargetDate,
    logManualPageRangeRead,
    updateKhatmProgress,
    deleteReadingHistoryEntries,
} from '../lib/db'
import {
    queryKeys,
    khatmQueryOptions,
    readingHistoryQueryOptions,
    invalidateKhatmCaches,
} from '../lib/queries'
import {
    TOTAL_PAGES,
    TOTAL_JUZS,
    getAllJuzs,
    getKhatmName,
    getJuzNumber,
    getPageNumber,
    getPageMapping,
    getJuzPageBounds,
    getSurahByNumber,
} from '../lib/quran'
import {
    calculateTargetPacing,
    calculateCompletedTargetSummary,
    getLocalDateString,
} from '../lib/pacing'
import type { BookmarkPosition, Khatm, ReadingHistoryRow } from '../types/quran'

const Histogram = lazy(() =>
    import('../components/Histogram').then((module) => ({ default: module.Histogram }))
)

interface ActivitySession {
    id: string
    readAt: string
    pages: number[]
    label: string
}

interface ManualLogInput {
    minPage: number
    maxPage: number
    isoDate: string
}

const formatPageRanges = (pages: number[]): string => {
    const sorted = [...new Set(pages)].sort((a, b) => a - b)
    if (sorted.length === 0) return ''
    const ranges: string[] = []
    let rangeStart = sorted[0]
    let prev = sorted[0]

    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] === prev + 1) {
            prev = sorted[i]
        } else {
            ranges.push(rangeStart === prev ? `${rangeStart}` : `${rangeStart}–${prev}`)
            rangeStart = sorted[i]
            prev = sorted[i]
        }
    }
    ranges.push(rangeStart === prev ? `${rangeStart}` : `${rangeStart}–${prev}`)
    const prefix = sorted.length === 1 ? 'Page' : 'Pages'
    return `${prefix} ${ranges.join(', ')}`
}

const groupHistoryIntoSessions = (entries: ReadingHistoryRow[]): ActivitySession[] => {
    const sessionMap = new Map<string, { readAt: string; pages: number[] }>()
    entries.forEach((entry) => {
        const key = entry.read_at
        const existing = sessionMap.get(key)
        if (existing) {
            existing.pages.push(entry.page_number)
        } else {
            sessionMap.set(key, { readAt: entry.read_at, pages: [entry.page_number] })
        }
    })

    return Array.from(sessionMap.values())
        .map((session) => {
            const uniquePages = [...new Set(session.pages)].sort((a, b) => a - b)
            return {
                id: session.readAt,
                readAt: session.readAt,
                pages: uniquePages,
                label: formatPageRanges(uniquePages),
            }
        })
        .sort((a, b) => new Date(b.readAt).getTime() - new Date(a.readAt).getTime())
}

export const KhatmProgress = () => {
    const { id } = useParams<{ id: string }>()
    const { user } = useAuth()
    const { showToast } = useToast()
    const navigate = useNavigate()
    const queryClient = useQueryClient()

    const [isEditingLabel, setIsEditingLabel] = useState(false)
    const [editLabelValue, setEditLabelValue] = useState('')

    // Target Finish Date State
    const [isEditingTargetDate, setIsEditingTargetDate] = useState(false)
    const [targetDateInput, setTargetDateInput] = useState('')

    // Manual Log State
    const [showManualEntry, setShowManualEntry] = useState(false)
    const [manualStart, setManualStart] = useState('')
    const [manualEnd, setManualEnd] = useState('')
    const [manualDate, setManualDate] = useState(() => new Date().toISOString().split('T')[0])

    // Recent Activity Log State
    const [showRecentActivity, setShowRecentActivity] = useState(false)
    const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null)

    const { data: khatmData, isLoading: loading, isFetched } = useQuery({
        ...khatmQueryOptions(id),
        enabled: Boolean(user && id),
    })

    const isAuthorized = Boolean(khatmData && user && khatmData.user_id === user.id)
    const khatm: Khatm | null = isAuthorized && khatmData ? khatmData : null

    useEffect(() => {
        if (user && id && isFetched && !isAuthorized) {
            navigate('/')
        }
    }, [user, id, isFetched, isAuthorized, navigate])

    const { data: activityHistory = [], isLoading: activityLoading } = useQuery({
        ...readingHistoryQueryOptions(khatm?.id),
        enabled: Boolean(showRecentActivity && khatm?.id),
    })

    const activitySessions = useMemo(
        () => groupHistoryIntoSessions(activityHistory),
        [activityHistory]
    )

    const targetPacing = useMemo(() => {
        if (!khatm || khatm.status === 'completed' || !khatm.target_completion_date) return null
        const currentPage = getPageNumber(khatm.surah_number, khatm.ayah_number)
        const pagesRead = Math.max(0, currentPage - 1)
        const pagesRemaining = Math.max(0, TOTAL_PAGES - pagesRead)
        return calculateTargetPacing({
            targetDate: khatm.target_completion_date,
            pagesRemaining,
        })
    }, [khatm])

    const saveLabelMutation = useMutation({
        mutationFn: async (trimmedLabel: string | null) => {
            if (!khatm?.id) throw new Error('Missing khatm')
            await updateKhatmLabel(khatm.id, trimmedLabel)
            return trimmedLabel
        },
        onSuccess: (trimmedLabel) => {
            if (khatm?.id) {
                queryClient.setQueryData<Khatm | null>(queryKeys.khatm(khatm.id), (prev) =>
                    prev ? { ...prev, user_label: trimmedLabel } : prev
                )
            }
            if (user?.id) {
                queryClient.invalidateQueries({ queryKey: queryKeys.khatms(user.id) })
            }
            setIsEditingLabel(false)
            showToast(trimmedLabel ? 'Label updated' : 'Label cleared')
        },
        onError: (error) => {
            console.error(error)
            showToast('Failed to update label', 'error')
        },
    })

    const savingLabel = saveLabelMutation.isPending

    const handleSaveLabel = () => {
        if (!khatm?.id) return
        saveLabelMutation.mutate(editLabelValue.trim() || null)
    }

    const updateTargetDateMutation = useMutation({
        mutationFn: (nextDate: string | null) => {
            if (!khatm?.id) throw new Error('Missing khatm')
            return updateKhatmTargetDate(khatm.id, nextDate)
        },
        onSuccess: (result) => {
            const nextDate = result?.target_completion_date ?? null
            if (khatm?.id) {
                queryClient.setQueryData<Khatm | null>(queryKeys.khatm(khatm.id), (prev) =>
                    prev ? { ...prev, target_completion_date: nextDate } : prev
                )
            }
            if (user?.id) {
                queryClient.invalidateQueries({ queryKey: queryKeys.khatms(user.id) })
            }
            setTargetDateInput(nextDate || '')
            setIsEditingTargetDate(false)
            showToast(nextDate ? 'Target finish date saved' : 'Target finish date cleared')
        },
        onError: (error, nextDate) => {
            console.error('Failed to update target finish date', error)
            showToast(
                nextDate ? 'Failed to save target finish date' : 'Failed to clear target finish date',
                'error'
            )
        },
    })

    const savingTargetDate = updateTargetDateMutation.isPending

    const handleSaveTargetDate = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        if (!khatm?.id) return
        updateTargetDateMutation.mutate(targetDateInput.trim() || null)
    }

    const handleClearTargetDate = () => {
        if (!khatm?.id) return
        updateTargetDateMutation.mutate(null)
    }

    const manualLogMutation = useMutation({
        mutationFn: async ({ minPage, maxPage, isoDate }: ManualLogInput) => {
            if (!user?.id || !khatm?.id) throw new Error('Missing user or khatm')
            await logManualPageRangeRead(user.id, khatm.id, minPage, maxPage, isoDate)

            // Fetch updated history into the shared cache to compute the furthest page read
            const historyData = await queryClient.fetchQuery({
                ...readingHistoryQueryOptions(khatm.id),
                staleTime: 0,
            })

            let nextBookmark: BookmarkPosition | null = null
            if (historyData && historyData.length > 0) {
                const latestPage = Math.max(...historyData.map((entry) => entry.page_number))
                const nextPage = Math.min(latestPage + 1, 604)
                const nextMapping = getPageMapping(nextPage)

                if (nextMapping) {
                    await updateKhatmProgress(khatm.id, nextMapping.start.surah, nextMapping.start.ayah)
                    nextBookmark = {
                        surah_number: nextMapping.start.surah,
                        ayah_number: nextMapping.start.ayah,
                    }
                }
            }

            return { minPage, maxPage, nextBookmark }
        },
        onSuccess: ({ minPage, maxPage, nextBookmark }) => {
            if (nextBookmark && khatm?.id) {
                queryClient.setQueryData<Khatm | null>(queryKeys.khatm(khatm.id), (prev) =>
                    prev ? { ...prev, ...nextBookmark } : prev
                )
            }
            if (user?.id) {
                queryClient.invalidateQueries({ queryKey: queryKeys.khatms(user.id) })
            }
            setManualStart('')
            setManualEnd('')
            showToast(
                minPage === maxPage
                    ? `Logged page ${minPage}`
                    : `Logged pages ${minPage}–${maxPage}`
            )
        },
        onError: (err) => {
            console.error('Failed to log manually', err)
            showToast('Failed to save reading entry', 'error')
        },
    })

    const manualLogLoading = manualLogMutation.isPending

    const handleManualSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const start = parseInt(manualStart, 10)
        const end = parseInt(manualEnd, 10)
        if (start > 0 && end > 0 && start <= 604 && end <= 604) {
            const minPage = Math.min(start, end)
            const maxPage = Math.max(start, end)
            const [year, month, day] = manualDate.split('-').map(Number)
            const isoDate = new Date(year, month - 1, day, 12, 0, 0).toISOString()
            manualLogMutation.mutate({ minPage, maxPage, isoDate })
        } else {
            showToast('Enter valid page numbers between 1 and 604', 'error')
        }
    }

    const deleteSessionMutation = useMutation({
        mutationFn: async (session: ActivitySession) => {
            if (!khatm?.id) throw new Error('Missing khatm')
            const updatedBookmark = await deleteReadingHistoryEntries(khatm.id, session.pages)
            return { session, updatedBookmark }
        },
        onMutate: (session) => {
            setDeletingSessionId(session.id)
        },
        onSuccess: ({ session, updatedBookmark }) => {
            if (khatm?.id) {
                queryClient.setQueryData<Khatm | null>(queryKeys.khatm(khatm.id), (prev) =>
                    prev
                        ? {
                            ...prev,
                            surah_number: updatedBookmark.surah_number,
                            ayah_number: updatedBookmark.ayah_number,
                        }
                        : prev
                )
                invalidateKhatmCaches(queryClient, {
                    userId: user?.id,
                    khatmId: khatm.id,
                    includeHistory: true,
                })
            }
            showToast(
                `Removed ${session.pages.length} logged ${session.pages.length === 1 ? 'page' : 'pages'}`
            )
        },
        onError: (err) => {
            console.error('Failed to delete reading session', err)
            showToast('Failed to remove reading entry', 'error')
        },
        onSettled: () => {
            setDeletingSessionId(null)
        },
    })

    const handleDeleteSession = (session: ActivitySession) => {
        if (!khatm?.id || deletingSessionId) return
        deleteSessionMutation.mutate(session)
    }

    const currentJuz = useMemo(() => {
        if (!khatm) return null
        return getJuzNumber(khatm.surah_number, khatm.ayah_number)
    }, [khatm])

    const allJuzs = useMemo(() => getAllJuzs(), [])

    if (user && loading) {
        return (
            <div
                role="status"
                aria-label="Loading Khatm progress"
                className="w-full flex flex-col items-center justify-start max-w-2xl mx-auto space-y-8 pb-16 px-4 sm:px-0 animate-pulse"
            >
                <span className="sr-only">Loading Progress...</span>

                {/* Back link skeleton */}
                <div className="w-full pt-6 flex justify-start">
                    <div className="h-4 w-32 rounded-md bg-slate-200 dark:bg-slate-800" />
                </div>

                {/* Title & label skeleton */}
                <div className="flex flex-col items-center gap-3 w-full">
                    <div className="h-9 w-52 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    <div className="h-5 w-36 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                </div>

                {/* Main Progress Card skeleton */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-8 w-full space-y-6">
                    <div className="h-6 w-40 mx-auto rounded-lg bg-slate-200 dark:bg-slate-800" />
                    <div className="flex flex-col gap-4">
                        {[0, 1, 2].map((idx) => (
                            <div
                                key={idx}
                                className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl space-y-3"
                            >
                                <div className="flex justify-between items-center">
                                    <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-700" />
                                    <div className="h-5 w-10 rounded bg-slate-200 dark:bg-slate-700" />
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700/70" />
                            </div>
                        ))}
                    </div>
                    <div className="h-14 w-full rounded-xl bg-emerald-500/20 dark:bg-emerald-500/15" />
                </div>

                {/* 30-Juz Map skeleton */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 sm:p-6 w-full space-y-4">
                    <div className="flex justify-between items-center">
                        <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3.5 w-24 rounded bg-slate-100 dark:bg-slate-800" />
                    </div>
                    <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5 sm:gap-2">
                        {Array.from({ length: TOTAL_JUZS }, (_, idx) => (
                            <div
                                key={idx}
                                className="h-8 rounded-lg bg-slate-100 dark:bg-slate-800"
                            />
                        ))}
                    </div>
                </div>

                {/* Histogram skeleton */}
                <div className="w-full space-y-3">
                    <div className="flex justify-between items-center px-2">
                        <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-6 w-24 rounded-md bg-slate-100 dark:bg-slate-800" />
                    </div>
                    <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 h-64 w-full flex items-end justify-between gap-2 pt-10">
                        {[35, 60, 25, 80, 50, 45, 70, 30, 65, 90, 40, 55].map((heightPct, idx) => (
                            <div
                                key={idx}
                                className="flex-1 rounded-t bg-slate-100 dark:bg-slate-800"
                                style={{ height: `${heightPct}%` }}
                            />
                        ))}
                    </div>
                </div>
            </div>
        )
    }

    if (!khatm) return null // Caught by the redirect hook, just rendering fallback

    const isCompleted = khatm.status === 'completed'
    const surahName = getKhatmName(khatm.khatm_number)
    const completedJuzCount = isCompleted ? TOTAL_JUZS : Math.max(0, (currentJuz ?? 1) - 1)

    return (
        <div className="w-full flex flex-col items-center justify-start h-full max-w-2xl mx-auto space-y-8 pb-16 px-4 sm:px-0">
            {/* Header Back Button */}
            <div className="w-full pt-6 flex justify-start">
                <Link to="/" className="text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-500 dark:hover:text-emerald-400 transition-colors flex items-center">
                    ← Back to Dashboard
                </Link>
            </div>

            {/* Title Section */}
            <div className="text-center w-full">
                <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center justify-center gap-2 mb-2">
                    <span className="text-xl sm:text-2xl font-normal text-slate-400 dark:text-slate-500">{khatm.khatm_number}</span>
                    <span>{surahName}</span>
                </h1>
                {isEditingLabel ? (
                    <div className="flex items-center justify-center gap-2 mt-2">
                        <input
                            type="text"
                            value={editLabelValue}
                            onChange={(e) => setEditLabelValue(e.target.value)}
                            placeholder="Add a label..."
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-xs text-sm"
                            autoFocus
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveLabel()
                                if (e.key === 'Escape') {
                                    setIsEditingLabel(false)
                                    setEditLabelValue(khatm.user_label || '')
                                }
                            }}
                        />
                        <button
                            onClick={handleSaveLabel}
                            disabled={savingLabel}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10 rounded-lg transition-colors disabled:opacity-50"
                            title="Save label"
                        >
                            <Check className="w-5 h-5" aria-hidden="true" />
                        </button>
                        <button
                            onClick={() => {
                                setIsEditingLabel(false)
                                setEditLabelValue(khatm.user_label || '')
                            }}
                            disabled={savingLabel}
                            className="p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50"
                            title="Cancel"
                        >
                            <X className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                ) : (
                    <div className="flex items-center justify-center gap-2 mt-2 group relative">
                        <p className={`text-lg transition-colors ${khatm.user_label ? 'text-slate-600 dark:text-slate-400' : 'text-slate-400 dark:text-slate-500 italic'}`}>
                            {khatm.user_label || 'Add a label...'}
                        </p>
                        <button
                            onClick={() => {
                                setEditLabelValue(khatm.user_label || '')
                                setIsEditingLabel(true)
                            }}
                            className="p-1.5 text-slate-400 hover:text-emerald-500 dark:hover:text-emerald-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity focus:opacity-100 rounded-lg translate-y-[2px]"
                            title="Edit label"
                            aria-label="Edit label"
                        >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
            </div>

            {isCompleted && (() => {
                const start = new Date(khatm.started_at)
                const end = new Date(khatm.completed_at || khatm.started_at)

                // Calculate local days elapsed
                const startLocal = new Date(start.getFullYear(), start.getMonth(), start.getDate())
                const endLocal = new Date(end.getFullYear(), end.getMonth(), end.getDate())
                const daysElapsed = Math.max(
                    1,
                    Math.floor((endLocal.getTime() - startLocal.getTime()) / (1000 * 60 * 60 * 24)) + 1
                )
                const completedTarget = calculateCompletedTargetSummary(
                    khatm.target_completion_date,
                    khatm.completed_at
                )

                return (
                    <div className="w-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-6 text-center shadow-lg shadow-amber-500/5 dark:shadow-none animate-fade-in flex flex-col items-center gap-2">
                        <span className="text-4xl mb-2 flex items-center justify-center">🎉</span>
                        <h2 className="text-xl font-bold text-amber-800 dark:text-amber-400">Khatm Completed!</h2>
                        <p className="text-sm text-amber-700/80 dark:text-amber-300/80 font-medium">
                            Finished on {end.toLocaleDateString()}
                        </p>
                        <p className="text-xs text-amber-600/70 dark:text-amber-400/70 font-medium mt-0.5">
                            Completed in {daysElapsed} day{daysElapsed !== 1 ? 's' : ''}
                        </p>
                        {completedTarget && (
                            <p className="text-xs text-amber-700 dark:text-amber-300 font-medium mt-1">
                                {completedTarget.outcome === 'early'
                                    ? `Finished ${completedTarget.diffDays} day${completedTarget.diffDays !== 1 ? 's' : ''} ahead of your ${completedTarget.formattedTargetDate} goal`
                                    : completedTarget.outcome === 'on-time'
                                        ? `Finished right on your ${completedTarget.formattedTargetDate} goal`
                                        : `Goal was ${completedTarget.formattedTargetDate} (${completedTarget.diffDays} day${completedTarget.diffDays !== 1 ? 's' : ''} after target)`}
                            </p>
                        )}
                    </div>
                )
            })()}

            {!isCompleted && (
                <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-100 dark:border-slate-800 p-8 w-full transition-all text-center">
                    <h2 className="text-xl font-semibold mb-6 text-slate-800 dark:text-slate-200">
                        Current Progress
                    </h2>

                    <div className="flex flex-col gap-4 mb-8">
                        <div className="flex flex-col bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl gap-3">
                            <div className="flex justify-between items-center bg-transparent p-0 rounded-none">
                                <span className="text-slate-500 dark:text-slate-400">Juz</span>
                                <div className="font-medium text-lg text-slate-900 dark:text-white flex items-baseline gap-0.5">
                                    <span className="text-sm text-slate-400 dark:text-slate-500 font-normal">#</span>
                                    <span>{currentJuz}</span>
                                </div>
                            </div>

                            {/* Inner Juz Progress Bar */}
                            {currentJuz && (() => {
                                const currentPage = getPageNumber(khatm.surah_number, khatm.ayah_number)
                                const { startPage: juzStartPage, totalPages: totalPagesInJuz } = getJuzPageBounds(currentJuz)
                                const pagesReadInJuz = Math.max(0, currentPage - juzStartPage)
                                const percentComplete = Math.min(100, Math.round((pagesReadInJuz / totalPagesInJuz) * 100))

                                return (
                                    <div className="w-full mt-1">
                                        <div className="flex justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold">
                                            <span>Page {pagesReadInJuz} / {totalPagesInJuz}</span>
                                            <span className="text-amber-500">{percentComplete}%</span>
                                        </div>
                                        <div className="w-full bg-slate-200 dark:bg-slate-700/50 rounded-full h-1.5 overflow-hidden">
                                            <div
                                                className="bg-amber-500 h-1.5 rounded-full transition-all duration-500"
                                                style={{ width: `${percentComplete}%` }}
                                            ></div>
                                        </div>
                                    </div>
                                )
                            })()}
                        </div>
                        <div className="flex flex-col bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl gap-3">
                            {(() => {
                                const surahRef = getSurahByNumber(khatm.surah_number)
                                const totalAyahs = surahRef?.numberOfAyahs || 0
                                const completedAyahs = Math.max(0, khatm.ayah_number - 1)
                                const percentComplete = totalAyahs > 0
                                    ? Math.min(100, Math.round((completedAyahs / totalAyahs) * 100))
                                    : 0

                                return (
                                    <>
                                        <div className="flex justify-between items-center bg-transparent p-0 rounded-none">
                                            <div className="flex flex-col">
                                                <span className="text-slate-500 dark:text-slate-400">
                                                    {surahRef?.englishName || 'Surah'}
                                                </span>
                                                <span className="text-sm font-arabic text-emerald-600 dark:text-emerald-400 mt-0.5" dir="rtl">
                                                    {surahRef?.name || ''}
                                                </span>
                                            </div>
                                            <div className="font-medium text-lg text-slate-900 dark:text-white flex items-baseline gap-0.5">
                                                <span className="text-sm text-slate-400 dark:text-slate-500 font-normal">#</span>
                                                <span>{khatm.surah_number}</span>
                                            </div>
                                        </div>

                                        {/* Inner Surah Progress Bar */}
                                        {surahRef && (
                                            <div className="w-full mt-1">
                                                <div className="flex justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold">
                                                    <span>Ayah {completedAyahs} / {totalAyahs}</span>
                                                    <span className="text-emerald-500">{percentComplete}%</span>
                                                </div>
                                                <div className="w-full bg-slate-200 dark:bg-slate-700/50 rounded-full h-1.5 overflow-hidden">
                                                    <div
                                                        className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500"
                                                        style={{ width: `${percentComplete}%` }}
                                                    ></div>
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )
                            })()}
                        </div>

                        {/* Target Finish Date & Daily Pacing Goal */}
                        <div className="flex flex-col bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl gap-2 text-left">
                            {isEditingTargetDate ? (
                                <form onSubmit={handleSaveTargetDate} className="flex flex-col gap-3">
                                    <div className="flex items-center justify-between">
                                        <label
                                            htmlFor="target-finish-date"
                                            className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                                        >
                                            Target Finish Date
                                        </label>
                                    </div>
                                    <div className="flex flex-col sm:flex-row gap-2">
                                        <input
                                            id="target-finish-date"
                                            type="date"
                                            min={getLocalDateString() || undefined}
                                            value={targetDateInput}
                                            onChange={(e) => setTargetDateInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Escape') {
                                                    setIsEditingTargetDate(false)
                                                    setTargetDateInput(khatm.target_completion_date || '')
                                                }
                                            }}
                                            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                                            autoFocus
                                        />
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="submit"
                                                disabled={savingTargetDate}
                                                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-600 text-white transition-colors disabled:opacity-50"
                                            >
                                                {savingTargetDate ? 'Saving...' : 'Save Goal'}
                                            </button>
                                            {khatm.target_completion_date && (
                                                <button
                                                    type="button"
                                                    onClick={handleClearTargetDate}
                                                    disabled={savingTargetDate}
                                                    className="px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors disabled:opacity-50"
                                                >
                                                    Clear
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsEditingTargetDate(false)
                                                    setTargetDateInput(khatm.target_completion_date || '')
                                                }}
                                                disabled={savingTargetDate}
                                                className="px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-50"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                </form>
                            ) : targetPacing ? (
                                <>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Finish Goal
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setTargetDateInput(khatm.target_completion_date || '')
                                                    setIsEditingTargetDate(true)
                                                }}
                                                className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline px-1.5 py-0.5 rounded"
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleClearTargetDate}
                                                disabled={savingTargetDate}
                                                className="text-xs font-medium text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 px-1.5 py-0.5 rounded transition-colors disabled:opacity-50"
                                            >
                                                Clear
                                            </button>
                                        </div>
                                    </div>
                                    <p
                                        className={`text-sm font-semibold ${
                                            targetPacing.isPastDue
                                                ? 'text-rose-600 dark:text-rose-400'
                                                : 'text-slate-800 dark:text-slate-100'
                                        }`}
                                    >
                                        {targetPacing.isPastDue
                                            ? `Target date (${targetPacing.formattedTargetDate}) passed ${targetPacing.daysOverdue} day${targetPacing.daysOverdue !== 1 ? 's' : ''} ago`
                                            : targetPacing.isToday
                                                ? `Read ${targetPacing.requiredPagesLabel} ${targetPacing.requiredPagesLabel === '1' ? 'page' : 'pages'} today to finish by ${targetPacing.formattedTargetDate}`
                                                : `Read ${targetPacing.requiredPagesLabel} pages/day to finish by ${targetPacing.formattedTargetDate}`}
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        {targetPacing.isPastDue
                                            ? `${targetPacing.pagesRemaining} pages remaining · update your goal date to recalculate pace`
                                            : `${targetPacing.daysLeft} day${targetPacing.daysLeft !== 1 ? 's' : ''} left · ${targetPacing.pagesRemaining} pages remaining`}
                                    </p>
                                </>
                            ) : (
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500 dark:text-slate-400 text-sm">Finish Goal</span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTargetDateInput('')
                                            setIsEditingTargetDate(true)
                                        }}
                                        className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
                                    >
                                        + Set target date
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    <Link
                        to={`/read?khatmId=${khatm.id}&surah=${khatm.surah_number}&ayah=${khatm.ayah_number}`}
                        className="inline-flex w-full justify-center items-center px-6 py-4 border border-transparent text-base font-medium rounded-xl text-white bg-emerald-500 hover:bg-emerald-600 shadow-sm shadow-emerald-500/30 transition-all hover:shadow-emerald-500/50 hover:-translate-y-0.5"
                    >
                        Continue Reading
                    </Link>

                    <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800/50">
                        <button
                            onClick={() => setShowManualEntry(!showManualEntry)}
                            className="text-sm font-medium text-slate-500 hover:text-emerald-500 dark:text-slate-400 dark:hover:text-emerald-400 transition-colors flex items-center justify-center gap-1 w-full"
                        >
                            <ChevronDown className={`w-4 h-4 transition-transform ${showManualEntry ? 'rotate-180' : ''}`} aria-hidden="true" />
                            Log Previous Reading
                        </button>

                        {showManualEntry && (
                            <form onSubmit={handleManualSubmit} className="mt-4 flex flex-col gap-3 text-left animate-fade-in">
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Start Page</label>
                                        <input type="number" min="1" max="604" required value={manualStart} onChange={(e) => setManualStart(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="1" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">End Page</label>
                                        <input type="number" min="1" max="604" required value={manualEnd} onChange={(e) => setManualEnd(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="10" />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Date Read</label>
                                    <input type="date" required value={manualDate} onChange={(e) => setManualDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 outline-none" />
                                </div>
                                <button type="submit" disabled={manualLogLoading} className="w-full py-2 bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-400 dark:hover:bg-emerald-500/30 rounded-lg text-sm font-medium transition-colors mt-1 disabled:opacity-50">
                                    {manualLogLoading ? 'Saving...' : 'Save Manual Entry'}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {/* 30-Juz Visual Progress Map (Display-Only) */}
            <section
                aria-label="30-Juz progress overview"
                data-testid="juz-progress-map"
                className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5 sm:p-6"
            >
                <div className="flex items-center justify-between gap-2 mb-4">
                    <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        Juz Progress
                    </h2>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        {completedJuzCount} / {TOTAL_JUZS} completed
                    </span>
                </div>

                <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5 sm:gap-2">
                    {allJuzs.map((juz) => {
                        const status: 'completed' | 'active' | 'upcoming' = isCompleted
                            ? 'completed'
                            : currentJuz !== null && juz.number < currentJuz
                                ? 'completed'
                                : currentJuz !== null && juz.number === currentJuz
                                    ? 'active'
                                    : 'upcoming'

                        const statusLabel =
                            status === 'completed'
                                ? 'Completed'
                                : status === 'active'
                                    ? 'In progress'
                                    : 'Upcoming'

                        const tileClasses =
                            status === 'completed'
                                ? 'bg-emerald-500 dark:bg-emerald-600 text-white border-emerald-500 dark:border-emerald-500/80 shadow-xs'
                                : status === 'active'
                                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-400 dark:border-amber-400/80 ring-2 ring-amber-400/30 dark:ring-amber-400/25 font-bold'
                                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-700/60'

                        return (
                            <div
                                key={juz.number}
                                data-testid={`juz-tile-${juz.number}`}
                                data-juz-status={status}
                                aria-label={`Juz ${juz.number}: ${statusLabel}`}
                                title={`Juz ${juz.number} · ${juz.surahEnglishName} (pp. ${juz.startPage}–${juz.endPage}) · ${statusLabel}`}
                                className={`h-8 sm:h-9 rounded-lg border flex items-center justify-center text-xs font-semibold tabular-nums select-none transition-colors ${tileClasses}`}
                            >
                                {juz.number}
                            </div>
                        )
                    })}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 mt-3.5 text-[11px] text-slate-400 dark:text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 dark:bg-emerald-600" aria-hidden="true" />
                        Completed
                    </span>
                    {!isCompleted && (
                        <>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-xs bg-amber-100 dark:bg-amber-500/25 border border-amber-400" aria-hidden="true" />
                                Current
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" aria-hidden="true" />
                                Upcoming
                            </span>
                        </>
                    )}
                </div>
            </section>

            <div className="w-full">
                {/* Dynamically scope the histogram payload directly to this Khatm ID! */}
                {/* Notice we pass the khatm param so History fetches scoped data */}
                <Suspense
                    fallback={
                        <div className="w-full flex justify-center py-8">
                            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-emerald-500"></div>
                        </div>
                    }
                >
                    <Histogram khatm={khatm} />
                </Suspense>
            </div>

            {/* Collapsible Recent Activity Log */}
            <div className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
                <button
                    type="button"
                    onClick={() => setShowRecentActivity((prev) => !prev)}
                    aria-expanded={showRecentActivity}
                    className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        Recent Activity
                    </span>
                    <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${showRecentActivity ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                    />
                </button>

                {showRecentActivity && (
                    <div className="border-t border-slate-100 dark:border-slate-800 px-5 py-3">
                        {activityLoading ? (
                            <div className="flex justify-center py-6">
                                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-emerald-500"></div>
                            </div>
                        ) : activitySessions.length === 0 ? (
                            <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">
                                No reading sessions logged yet.
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-72 overflow-y-auto custom-scrollbar">
                                {activitySessions.map((session) => {
                                    const isDeleting = deletingSessionId === session.id
                                    return (
                                        <li
                                            key={session.id}
                                            className="py-3 flex items-center justify-between gap-3 text-left"
                                        >
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                                                    {session.label}
                                                </p>
                                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                                    {new Date(session.readAt).toLocaleDateString('en-US', {
                                                        month: 'short',
                                                        day: 'numeric',
                                                        year: 'numeric',
                                                    })}{' '}
                                                    · {session.pages.length}{' '}
                                                    {session.pages.length === 1 ? 'page' : 'pages'}
                                                </p>
                                            </div>
                                            {!isCompleted && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteSession(session)}
                                                    disabled={Boolean(deletingSessionId)}
                                                    aria-label={`Remove ${session.label}`}
                                                    className="px-2.5 py-1 text-xs font-medium rounded-lg text-red-600 dark:text-red-400 bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 transition-colors shrink-0 disabled:opacity-40"
                                                >
                                                    {isDeleting ? 'Removing...' : 'Remove'}
                                                </button>
                                            )}
                                        </li>
                                    )
                                })}
                            </ul>
                        )}
                    </div>
                )}
            </div>

        </div>
    )
}
