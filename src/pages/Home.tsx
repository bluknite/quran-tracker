import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Plus, X, Check, ChevronDown, LogIn, Sparkles } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { createKhatm } from '../lib/db'
import { khatmsQueryOptions, queryKeys } from '../lib/queries'
import {
    TOTAL_PAGES,
    getKhatmName,
    getCompletedAyahsCount,
    getJuzNumber,
    getPageNumber,
} from '../lib/quran'
import { calculateTargetPacing } from '../lib/pacing'
import type { Khatm } from '../types/quran'

const INITIAL_COMPLETED_VISIBLE = 6

const getCompletedDurationDays = (startedAt: string, completedAt: string | null): number => {
    const start = new Date(startedAt)
    const end = new Date(completedAt || startedAt)
    const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
    const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
    return Math.max(1, Math.floor((endUtc - startUtc) / 86400000) + 1)
}

export const Home = () => {
    const { user, signInWithGoogle } = useAuth()
    const navigate = useNavigate()
    const queryClient = useQueryClient()
    const [newLabel, setNewLabel] = useState('')
    const [showCreateForm, setShowCreateForm] = useState(false)
    const [showAllCompleted, setShowAllCompleted] = useState(false)

    const { data: khatms = [], isLoading } = useQuery({
        ...khatmsQueryOptions(user?.id),
        enabled: Boolean(user?.id),
    })

    const activeKhatms = useMemo(
        () => khatms.filter((k) => k.status === 'active'),
        [khatms]
    )
    const completedKhatms = useMemo(
        () => khatms.filter((k) => k.status === 'completed'),
        [khatms]
    )
    const hasMoreCompleted = completedKhatms.length > INITIAL_COMPLETED_VISIBLE
    const visibleCompletedKhatms = showAllCompleted
        ? completedKhatms
        : completedKhatms.slice(0, INITIAL_COMPLETED_VISIBLE)

    const createKhatmMutation = useMutation({
        mutationFn: (label: string | null) => {
            if (!user) throw new Error('User not authenticated')
            return createKhatm(user.id, label)
        },
        onSuccess: (newKhatm) => {
            if (user) {
                queryClient.invalidateQueries({ queryKey: queryKeys.khatms(user.id) })
            }
            navigate(`/khatm/${newKhatm.id}`)
        },
        onError: (err) => {
            console.error(err)
        },
    })

    const isCreating = createKhatmMutation.isPending

    const handleCreateKhatm = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        if (!user) return
        createKhatmMutation.mutate(newLabel.trim() || null)
    }

    if (user && isLoading) {
        return (
            <div
                role="status"
                aria-label="Loading your Khatms"
                className="w-full flex flex-col items-center max-w-4xl mx-auto space-y-12 pb-16 px-4 sm:px-0 animate-pulse"
            >
                <span className="sr-only">Loading your Khatms...</span>

                {/* Header skeleton */}
                <div className="flex flex-col items-center space-y-4 pt-8 w-full max-w-2xl">
                    <div className="h-8 w-44 rounded-full bg-emerald-100/70 dark:bg-emerald-500/15" />
                    <div className="h-5 w-80 max-w-full rounded-lg bg-slate-200 dark:bg-slate-800" />
                </div>

                {/* Active Khatms skeleton grid */}
                <div className="w-full">
                    <div className="flex items-center gap-3 mb-6 px-2">
                        <div className="w-8 h-8 rounded-full bg-emerald-100/70 dark:bg-emerald-500/15" />
                        <div className="h-7 w-40 rounded-lg bg-slate-200 dark:bg-slate-800" />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {[0, 1].map((idx) => (
                            <div
                                key={idx}
                                className="flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 relative overflow-hidden space-y-4"
                            >
                                <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500/30" />
                                <div className="flex justify-between items-start">
                                    <div className="h-6 w-36 rounded-md bg-slate-200 dark:bg-slate-800" />
                                    <div className="h-6 w-14 rounded-md bg-emerald-100/70 dark:bg-emerald-500/15" />
                                </div>
                                <div className="h-4 w-28 rounded bg-slate-100 dark:bg-slate-800/70" />
                                <div className="space-y-3 pt-1">
                                    <div className="space-y-1.5">
                                        <div className="flex justify-between">
                                            <div className="h-3 w-20 rounded bg-slate-100 dark:bg-slate-800" />
                                            <div className="h-3 w-8 rounded bg-slate-100 dark:bg-slate-800" />
                                        </div>
                                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <div className="flex justify-between">
                                            <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
                                            <div className="h-3 w-8 rounded bg-slate-100 dark:bg-slate-800" />
                                        </div>
                                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
                                    </div>
                                </div>
                                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/50">
                                    <div className="h-10 w-full rounded-xl bg-emerald-500/20 dark:bg-emerald-500/15" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        )
    }

    if (!user) {
        return (
            <div className="w-full flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto text-center px-4 py-12 space-y-8">
                <div className="flex flex-col items-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-sm">
                        <BookOpen className="w-7 h-7" aria-hidden="true" />
                    </div>
                    <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                        Welcome to <span className="text-emerald-500">Quran Tracker</span>
                    </h1>
                    <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 max-w-lg leading-relaxed">
                        Track your Khatm progress, daily reading streaks, and resume right where you left off across devices.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto">
                    <button
                        type="button"
                        onClick={signInWithGoogle}
                        className="w-full sm:w-auto px-8 py-3.5 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-full shadow-md shadow-emerald-500/25 hover:shadow-emerald-500/40 transition-all hover:-translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer"
                    >
                        <LogIn className="w-5 h-5" aria-hidden="true" />
                        Sign In with Google
                    </button>
                    <Link
                        to="/read"
                        className="w-full sm:w-auto px-8 py-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-500 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-medium rounded-full shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-2 group"
                    >
                        <BookOpen className="w-5 h-5 opacity-70 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
                        Just Read Anonymously
                    </Link>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                        Page-by-Page Mushaf
                    </span>
                    <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                        Daily Streaks &amp; Goals
                    </span>
                    <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                        Offline-Ready PWA
                    </span>
                </div>
            </div>
        )
    }

    // Helper to render an active Khatm card
    const renderKhatmCard = (khatm: Khatm) => {
        const surahName = getKhatmName(khatm.khatm_number)
        const readUrl = `/read?khatmId=${khatm.id}&surah=${khatm.surah_number}&ayah=${khatm.ayah_number}`
        const currentPage = getPageNumber(khatm.surah_number, khatm.ayah_number)
        const pagesRead = Math.max(0, currentPage - 1)
        const pageProgressPercent = Math.min(100, Math.round((pagesRead / TOTAL_PAGES) * 100))

        const ayahsRead = getCompletedAyahsCount(khatm.surah_number, khatm.ayah_number)
        const ayahProgressPercent = Math.min(100, Math.round((ayahsRead / 6236) * 100))

        const targetPacing = khatm.target_completion_date
            ? calculateTargetPacing({
                targetDate: khatm.target_completion_date,
                pagesRemaining: Math.max(0, TOTAL_PAGES - pagesRead),
            })
            : null

        return (
            <div
                key={khatm.id}
                className="flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 transition-all hover:border-emerald-500/30 hover:shadow-lg hover:shadow-emerald-500/10 hover:-translate-y-1 relative overflow-hidden group"
            >
                {/* Visual Flair */}
                <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500"></div>

                <Link
                    to={`/khatm/${khatm.id}`}
                    className="block flex-1"
                >
                    <div className="flex justify-between items-start mb-2">
                        <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors flex items-center gap-1.5">
                            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">{khatm.khatm_number}</span>
                            <span>{surahName}</span>
                        </h3>
                        <span className="text-xs px-2.5 py-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 rounded-md font-medium border border-emerald-200 dark:border-emerald-500/20">Active</span>
                    </div>

                    {khatm.user_label && (
                        <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-4 truncate">
                            ({khatm.user_label})
                        </p>
                    )}
                    {!khatm.user_label && <div className="mb-4"></div>}

                    <div className="mb-2 mt-2 space-y-3">
                        <div>
                            <div className="flex justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold">
                                <span>Page {pagesRead} / 604</span>
                                <span className="text-emerald-500">{pageProgressPercent}%</span>
                            </div>
                            <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                                <div
                                    className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500"
                                    style={{ width: `${pageProgressPercent}%` }}
                                ></div>
                            </div>
                        </div>
                        <div>
                            <div className="flex justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold">
                                <span>Ayah {ayahsRead} / 6236</span>
                                <span className="text-amber-500">{ayahProgressPercent}%</span>
                            </div>
                            <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                                <div
                                    className="bg-amber-500 h-1.5 rounded-full transition-all duration-500"
                                    style={{ width: `${ayahProgressPercent}%` }}
                                ></div>
                            </div>
                        </div>
                        {targetPacing && (
                            <div
                                className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg border ${
                                    targetPacing.isPastDue
                                        ? 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200/70 dark:border-rose-500/20 text-rose-700 dark:text-rose-300'
                                        : 'bg-emerald-50/60 dark:bg-emerald-500/10 border-emerald-200/60 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                }`}
                            >
                                <span className="font-medium">
                                    {targetPacing.isPastDue
                                        ? `Goal passed (${targetPacing.formattedTargetDate})`
                                        : `Goal: ${targetPacing.formattedTargetDate}`}
                                </span>
                                {!targetPacing.isPastDue && targetPacing.requiredPagesLabel && (
                                    <span className="font-semibold">
                                        {targetPacing.requiredPagesLabel} p/day
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex justify-between items-end mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/50">
                        <div className="text-sm text-slate-600 dark:text-slate-300">
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">Current Progress</span>
                            <div className="flex items-center gap-2">
                                <span className="font-semibold">Surah {khatm.surah_number}:{khatm.ayah_number}</span>
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">Juz {getJuzNumber(khatm.surah_number, khatm.ayah_number)}</span>
                            </div>
                        </div>
                        <div className="text-right">
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">Last Read</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                                {new Date(khatm.last_read_at || khatm.created_at).toLocaleDateString()}
                            </span>
                        </div>
                    </div>
                </Link>

                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/50">
                    <Link
                        to={readUrl}
                        className="inline-flex w-full justify-center items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl text-white bg-emerald-500 hover:bg-emerald-600 shadow-sm shadow-emerald-500/20 transition-all hover:shadow-emerald-500/40"
                    >
                        <span>Resume Reading</span>
                        <span aria-hidden="true">→</span>
                    </Link>
                </div>
            </div>
        )
    }

    // Helper to render a slim completed Khatm card
    const renderCompletedKhatmCard = (khatm: Khatm) => {
        const surahName = getKhatmName(khatm.khatm_number)
        const startDate = new Date(khatm.started_at).toLocaleDateString()
        const endDate = new Date(khatm.completed_at || khatm.started_at).toLocaleDateString()
        const durationDays = getCompletedDurationDays(khatm.started_at, khatm.completed_at)

        return (
            <Link
                key={khatm.id}
                to={`/khatm/${khatm.id}`}
                className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 transition-all hover:border-emerald-500/30 hover:shadow-md hover:shadow-emerald-500/10 hover:-translate-y-0.5 relative overflow-hidden group"
            >
                {/* Visual Flair */}
                <div className="absolute top-0 left-0 w-1 h-full bg-slate-300 dark:bg-slate-700"></div>

                <div className="min-w-0 pl-1">
                    <h3 className="font-semibold text-base text-slate-800 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors flex items-center gap-1.5 truncate">
                        <span className="text-xs font-normal text-slate-400 dark:text-slate-500">{khatm.khatm_number}</span>
                        <span className="truncate">{surahName}</span>
                    </h3>
                    {khatm.user_label && (
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            ({khatm.user_label})
                        </p>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                        {startDate} - {endDate}
                    </span>
                    <span
                        title={`Completed in ${durationDays} ${durationDays === 1 ? 'day' : 'days'}`}
                        className="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    >
                        {durationDays}d
                    </span>
                </div>
            </Link>
        )
    }

    return (
        <div className="w-full flex flex-col items-center h-full max-w-4xl mx-auto space-y-12 pb-16 px-4 sm:px-0">
            {/* Header Area */}
            <div className="text-center space-y-4 pt-8 w-full max-w-2xl">
                {user && (() => {
                    const displayName =
                        (user.user_metadata?.full_name as string | undefined) ||
                        (user.user_metadata?.name as string | undefined) ||
                        user.email?.split('@')[0] ||
                        'there'
                    return (
                        <div className="inline-flex items-center justify-center px-4 py-1.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-500/20 mb-2 font-medium text-sm shadow-sm">
                            Welcome <strong className="ml-1 tracking-tight">{displayName}</strong>!
                        </div>
                    )
                })()}
                <p className="text-lg text-slate-600 dark:text-slate-400">
                    Select a khatm below to continue reading or create a new one to begin your journey.
                </p>
            </div>

            {/* Active Khatms Grid */}
            {activeKhatms.length > 0 && (
                <div className="w-full mb-8">
                    <div className="flex items-center gap-3 mb-6 px-2">
                        <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 flex items-center justify-center font-bold">
                            {activeKhatms.length}
                        </div>
                        <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-200 tracking-tight">Active Khatms</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {activeKhatms.map(renderKhatmCard)}
                    </div>
                </div>
            )}

            {/* Create New Khatm & Anonymous Read Section */}
            <div className="w-full flex flex-col items-center gap-4">
                {!showCreateForm ? (
                    activeKhatms.length === 0 ? (
                        <div
                            data-testid="empty-active-khatms"
                            className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center shadow-sm relative overflow-hidden"
                        >
                            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-500" />
                            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
                                <Sparkles className="w-6 h-6" aria-hidden="true" />
                            </div>
                            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                                {completedKhatms.length > 0
                                    ? 'Ready for your next Khatm?'
                                    : 'Start your first Khatm'}
                            </h2>
                            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                                {completedKhatms.length > 0
                                    ? `You've completed ${completedKhatms.length} ${completedKhatms.length === 1 ? 'Khatm' : 'Khatms'} so far. Begin a fresh cycle whenever you're ready.`
                                    : 'Track your Surah, Juz, and daily reading pace across sessions — or open the Mushaf to read freely anytime.'}
                            </p>
                            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowCreateForm(true)}
                                    className="w-full sm:w-auto px-6 py-3 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-xl shadow-sm shadow-emerald-500/25 transition-all hover:-translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <Plus className="w-5 h-5" aria-hidden="true" />
                                    Start New Khatm
                                </button>
                                <Link
                                    to="/read"
                                    className="w-full sm:w-auto px-6 py-3 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-medium rounded-xl transition-all flex items-center justify-center gap-2"
                                >
                                    <BookOpen className="w-5 h-5 opacity-70" aria-hidden="true" />
                                    Just Read
                                </Link>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto mt-2">
                            <button
                                onClick={() => setShowCreateForm(true)}
                                className="px-8 py-3.5 bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-500 font-medium rounded-2xl shadow-sm transition-all flex items-center justify-center gap-2 w-full sm:w-auto"
                            >
                                <Plus className="w-5 h-5" aria-hidden="true" />
                                Start New Khatm
                            </button>

                            <Link
                                to="/read"
                                className="px-8 py-3.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 font-medium rounded-2xl transition-all flex items-center justify-center gap-2 w-full sm:w-auto"
                            >
                                <BookOpen className="w-5 h-5 opacity-70" aria-hidden="true" />
                                Just Read
                            </Link>
                        </div>
                    )
                ) : (
                    <div className="w-full bg-white dark:bg-slate-900 rounded-2xl shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-100 dark:border-slate-800 p-6 md:p-8 relative overflow-hidden animate-fade-in mt-2">
                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-500"></div>
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200">Start a New Khatm</h2>
                            <button
                                onClick={() => {
                                    setShowCreateForm(false)
                                    setNewLabel('')
                                }}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                                <X className="w-6 h-6" aria-hidden="true" />
                            </button>
                        </div>
                        <form onSubmit={handleCreateKhatm} className="flex flex-col sm:flex-row gap-4">
                            <input
                                type="text"
                                value={newLabel}
                                onChange={(e) => setNewLabel(e.target.value)}
                                placeholder="Optional label (e.g. Ramadan 2025, Memorization)"
                                className="flex-1 px-5 py-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all placeholder:text-slate-400"
                            />
                            <button
                                type="submit"
                                disabled={isCreating}
                                className="px-8 py-3.5 bg-emerald-500 hover:bg-emerald-600 text-white font-medium rounded-xl shadow-sm shadow-emerald-500/20 transition-all hover:-translate-y-0.5 disabled:opacity-50 sm:w-auto flex justify-center items-center"
                            >
                                {isCreating ? 'Creating...' : 'Start Reading →'}
                            </button>
                        </form>
                    </div>
                )}
            </div>

            {/* Completed Khatms Grid */}
            {completedKhatms.length > 0 && (
                <div className="w-full pt-8 border-t border-slate-200 dark:border-slate-800">
                    <h2 className="text-xl font-bold mb-4 text-slate-400 dark:text-slate-500 tracking-tight px-2 flex items-center gap-2">
                        <Check className="w-5 h-5" aria-hidden="true" />
                        Completed {completedKhatms.length} {completedKhatms.length === 1 ? 'Khatm' : 'Khatms'}
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 opacity-85 hover:opacity-100 transition-opacity">
                        {visibleCompletedKhatms.map(renderCompletedKhatmCard)}
                    </div>
                    {hasMoreCompleted && (
                        <div className="mt-4 flex justify-center">
                            <button
                                type="button"
                                onClick={() => setShowAllCompleted((prev) => !prev)}
                                aria-expanded={showAllCompleted}
                                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 bg-slate-100/80 hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 rounded-xl transition-colors"
                            >
                                <span>
                                    {showAllCompleted
                                        ? 'Show fewer'
                                        : `Show all ${completedKhatms.length} completed`}
                                </span>
                                <ChevronDown
                                    className={`w-3.5 h-3.5 transition-transform ${showAllCompleted ? 'rotate-180' : ''}`}
                                    aria-hidden="true"
                                />
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
