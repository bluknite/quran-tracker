import { useState, useMemo, type ReactElement } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { readingHistoryQueryOptions } from '../lib/queries'
import { TOTAL_PAGES, getPageNumber } from '../lib/quran'
import { calculateTargetPacing } from '../lib/pacing'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import type { Khatm } from '../types/quran'

import juzEndPagesJson from '../data/juz-end-pages.json'

const juzEndPages: number[] = juzEndPagesJson

interface ChartDatum {
    date: string
    pages: number
    juzsCompleted: number
}

interface CustomJuzBubbleProps {
    x?: number
    y?: number
    width?: number
    index?: number
    payload?: ChartDatum
}

// Custom shape renderer for the Juz Completion bubbles
// This is drawn as a transparent overlay bar over normal bars
const CustomJuzBubble = (props: CustomJuzBubbleProps) => {
    const { x = 0, y = 0, width = 0, index = 0, payload } = props
    const juzsCompleted = payload?.juzsCompleted ?? 0

    if (!juzsCompleted || juzsCompleted === 0) return null

    // We want the bubbles to float right above the bar.
    // Recharts passes `y` as the top of the green bar.
    const bubbleWidth = 16
    const bubbleHeight = 8
    const spacing = 4

    // Center the bubble horizontally over the bar
    const cx = x + (width / 2)

    // Generate an array of bubbles for multiple completions in a single day
    const bubbles: ReactElement[] = []
    for (let i = 0; i < juzsCompleted; i++) {
        // Stack them upwards
        const rectY = y - spacing - bubbleHeight - (i * (bubbleHeight + spacing))
        const rectX = cx - (bubbleWidth / 2)

        bubbles.push(
            <g key={`bubble-${index}-${i}`}>
                <rect x={rectX} y={rectY} width={bubbleWidth} height={bubbleHeight} rx={4} fill="#fbbf24" />
            </g>
        )
    }

    return <g>{bubbles}</g>
}

// Helper to get local date string YYYY-MM-DD
const getLocalDateString = (dateInput: Date | string | number): string => {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
    const offsetMs = d.getTimezoneOffset() * 60 * 1000
    const localDate = new Date(d.getTime() - offsetMs)
    return localDate.toISOString().substring(0, 10)
}

// Convert YYYY-MM-DD into a DST-safe integer day index
const dateStringToDayIndex = (dateStr: string): number => {
    const [year, month, day] = dateStr.split('-').map(Number)
    return Math.floor(Date.UTC(year, month - 1, day) / 86400000)
}

export interface TooltipPayloadItem {
    dataKey?: string | number
    value?: number
}

export interface CustomTooltipProps {
    active?: boolean
    payload?: TooltipPayloadItem[]
    label?: string
}

// Dark-mode-aware custom Recharts tooltip
export const CustomTooltip = ({ active, payload, label }: CustomTooltipProps) => {
    if (!active || !payload || payload.length === 0) return null

    const pagesEntry = payload.find((p) => p.dataKey === 'pages')
    const juzEntry = payload.find((p) => p.dataKey === 'juzsCompleted')
    const pages = pagesEntry?.value ?? 0
    const juzs = juzEntry?.value ?? 0

    return (
        <div className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100">
            <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1">{label}</p>
            <p className="text-emerald-600 dark:text-emerald-400 font-medium">
                Read: {pages} {pages === 1 ? 'Page' : 'Pages'}
            </p>
            {juzs > 0 && (
                <p className="text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                    Completed: {juzs} Juz
                </p>
            )}
        </div>
    )
}

type RangeId = '14d' | '30d' | 'all'

const RANGE_OPTIONS: ReadonlyArray<{ id: RangeId; label: string }> = [
    { id: '14d', label: '14D' },
    { id: '30d', label: '30D' },
    { id: 'all', label: 'All' },
]

interface CompletedForecast {
    status: 'completed'
}

interface ActiveForecast {
    status: 'active'
    pagesRemaining: number
    daysElapsed: number
    uniqueActiveDays: number
    daysRemaining: number
    completionDate: string
    pace: string
    minActiveDaysRemaining: number
    maxActiveDaysRemaining: number
    minActivePace: string
    maxActivePace: string
    minActivePaceNum: number
    maxActivePaceNum: number
    minActiveCompletionDate: string
    maxActiveCompletionDate: string
    experimentalPace: string
    experimentalDaysRemaining: number
    experimentalCompletionDate: string
    medianActivePace: string
    medianActiveDaysRemaining: number
    medianActiveCompletionDate: string
    medianAllPace: string
    medianAllDaysRemaining: number
    medianAllCompletionDate: string
}

type Forecast = CompletedForecast | ActiveForecast

export interface HistogramProps {
    khatm: Khatm | null | undefined
}

export const Histogram = ({ khatm }: HistogramProps) => {
    const { user } = useAuth()
    const [range, setRange] = useState<RangeId>('14d')

    const { data: history = [], isLoading: loading } = useQuery({
        ...readingHistoryQueryOptions(khatm?.id),
        enabled: Boolean(user && khatm?.id),
    })

    // Compute current and longest consecutive-day reading streaks
    const streaks = useMemo(() => {
        if (!history || history.length === 0) {
            return { currentStreak: 0, longestStreak: 0 }
        }

        const dayIndexSet = new Set(
            history.map((entry) => dateStringToDayIndex(getLocalDateString(entry.read_at)))
        )
        const sortedDays = Array.from(dayIndexSet).sort((a, b) => a - b)

        let longestStreak = 0
        let run = 0
        for (let i = 0; i < sortedDays.length; i++) {
            if (i === 0 || sortedDays[i] === sortedDays[i - 1] + 1) {
                run += 1
            } else {
                run = 1
            }
            if (run > longestStreak) longestStreak = run
        }

        // Current streak allows a grace window if user read yesterday and hasn't read yet today
        const todayIdx = dateStringToDayIndex(getLocalDateString(new Date()))
        let currentStreak = 0
        let cursor: number | null = dayIndexSet.has(todayIdx)
            ? todayIdx
            : dayIndexSet.has(todayIdx - 1)
                ? todayIdx - 1
                : null

        while (cursor !== null && dayIndexSet.has(cursor)) {
            currentStreak += 1
            cursor -= 1
        }

        return { currentStreak, longestStreak }
    }, [history])

    // Process history data into a daily aggregated bar chart
    const chartData = useMemo<ChartDatum[]>(() => {
        const dayLogs: Record<string, Set<number>> = {}

        // Group pages read by date using local time
        history.forEach((entry) => {
            const dateStr = getLocalDateString(entry.read_at)
            if (!dayLogs[dateStr]) {
                dayLogs[dateStr] = new Set<number>()
            }
            dayLogs[dateStr].add(entry.page_number)
        })

        let anchorDate = new Date()

        if (khatm?.completed_at) {
            anchorDate = new Date(khatm.completed_at)
        } else if (history && history.length > 0 && range !== 'all') {
            const mostRecentLogDate = new Date(history[0].read_at)
            const windowDays = range === '30d' ? 30 : 14
            const msWindow = windowDays * 24 * 60 * 60 * 1000
            if (Date.now() - mostRecentLogDate.getTime() > msWindow) {
                anchorDate = mostRecentLogDate
            }
        }

        let totalDays = range === '30d' ? 30 : 14
        if (range === 'all') {
            const anchorIdx = dateStringToDayIndex(getLocalDateString(anchorDate))
            const candidateDates: number[] = []
            if (history && history.length > 0) {
                history.forEach((entry) => {
                    candidateDates.push(dateStringToDayIndex(getLocalDateString(entry.read_at)))
                })
            }
            if (khatm?.started_at) {
                candidateDates.push(dateStringToDayIndex(getLocalDateString(khatm.started_at)))
            }
            if (candidateDates.length > 0) {
                const earliestIdx = Math.min(...candidateDates)
                totalDays = Math.max(1, anchorIdx - earliestIdx + 1)
            }
        }

        const anchorLocal = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate())
        const data: ChartDatum[] = []
        for (let i = totalDays - 1; i >= 0; i--) {
            const date = new Date(anchorLocal)
            date.setDate(anchorLocal.getDate() - i)
            const dateStr = getLocalDateString(date)

            const pagesReadToday = dayLogs[dateStr] ? dayLogs[dateStr].size : 0

            // Calculate how many Juz boundaries were crossed today
            let juzsCompleted = 0
            if (dayLogs[dateStr]) {
                dayLogs[dateStr].forEach((page) => {
                    if (juzEndPages.includes(page)) {
                        juzsCompleted += 1
                    }
                })
            }

            data.push({
                date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                pages: pagesReadToday,
                juzsCompleted,
            })
        }

        return data
    }, [history, khatm?.completed_at, khatm?.started_at, range])

    // Dynamic reading forecast
    const forecast = useMemo<Forecast | null>(() => {
        // Only run forecaster for active khatms
        if (!khatm || khatm.status === 'completed') return null
        if (!history || history.length === 0) return null

        // 1. Extrapolate metrics
        let startDateStr = khatm.created_at
        if (history && history.length > 0) {
            const oldestLogDate = history[history.length - 1].read_at
            if (new Date(oldestLogDate) < new Date(startDateStr)) {
                startDateStr = oldestLogDate
            }
        }
        const startDate = new Date(startDateStr)
        const today = new Date()

        // Calculate days elapsed using local midnight boundaries to prevent time-of-day pace skew
        const startLocal = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate())
        const todayLocal = new Date(today.getFullYear(), today.getMonth(), today.getDate())
        const msPerDay = 1000 * 60 * 60 * 24
        const daysElapsed = Math.max(1, Math.floor((todayLocal.getTime() - startLocal.getTime()) / msPerDay) + 1)

        // Find unique pages read in this cycle to handle re-reading the same page cleanly
        const uniquePages = new Set(history.map((entry) => entry.page_number))
        const pagesRead = uniquePages.size

        // Find furthest page reached
        const maxPage = Math.max(...Array.from(uniquePages))
        const pagesRemaining = 604 - maxPage

        if (pagesRemaining <= 0) return { status: 'completed' }

        // 3. Compute Standard Pace & Completion Date
        const pace = daysElapsed > 0 ? pagesRead / daysElapsed : 0 // pages per day
        const daysRemaining = pace > 0 ? Math.ceil(pagesRemaining / pace) : 0
        let completionDate: Date | null = null
        if (pace > 0) {
            completionDate = new Date()
            completionDate.setDate(today.getDate() + daysRemaining)
        }

        // 4. Compute Experimental Paces (Filtered for Bulk Logs)
        // Group history by exact timestamp to detect bulk imports (>40 pages at once)
        const timestampCounts: Record<string, number> = {}
        history.forEach((entry) => {
            const timeStr = entry.read_at
            timestampCounts[timeStr] = (timestampCounts[timeStr] || 0) + 1
        })

        // Create a filtered subset that ignores those bulk timestamps
        const filteredHistory = history.filter((entry) => timestampCounts[entry.read_at] <= 40)

        // Calculate the "true" pages read from this filtered subset
        const uniqueFilteredPages = new Set(filteredHistory.map((entry) => entry.page_number))
        const filteredPagesRead = uniqueFilteredPages.size

        // Map filtered history to local days and count active days
        const dayCounts: Record<string, number> = {}
        filteredHistory.forEach((entry) => {
            const date = new Date(entry.read_at)
            const dateStr = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
            dayCounts[dateStr] = (dayCounts[dateStr] || 0) + 1
        })

        const activeDaysArray = Object.values(dayCounts).sort((a, b) => a - b)
        const uniqueActiveDays = activeDaysArray.length

        // --- Average Active Pace ---
        const experimentalPace = uniqueActiveDays > 0 ? filteredPagesRead / uniqueActiveDays : 0
        const experimentalDaysRemaining = experimentalPace > 0 ? Math.ceil(pagesRemaining / experimentalPace) : 0
        let experimentalCompletionDate: Date | null = null
        if (experimentalPace > 0) {
            experimentalCompletionDate = new Date()
            experimentalCompletionDate.setDate(today.getDate() + experimentalDaysRemaining)
        }

        // --- Median Active Pace ---
        let medianActivePace = 0
        if (uniqueActiveDays > 0) {
            const mid = Math.floor(uniqueActiveDays / 2)
            medianActivePace = uniqueActiveDays % 2 !== 0 ? activeDaysArray[mid] : (activeDaysArray[mid - 1] + activeDaysArray[mid]) / 2
        }

        const medianActiveDaysRemaining = medianActivePace > 0 ? Math.ceil(pagesRemaining / medianActivePace) : 0
        let medianActiveCompletionDate: Date | null = null
        if (medianActivePace > 0) {
            medianActiveCompletionDate = new Date()
            medianActiveCompletionDate.setDate(today.getDate() + medianActiveDaysRemaining)
        }

        // --- Median All Pace ---
        const allDaysArray = [...activeDaysArray]
        const zeroDaysCount = Math.max(0, daysElapsed - uniqueActiveDays)
        for (let i = 0; i < zeroDaysCount; i++) {
            allDaysArray.push(0)
        }
        allDaysArray.sort((a, b) => a - b)

        let medianAllPace = 0
        if (allDaysArray.length > 0) {
            const mid = Math.floor(allDaysArray.length / 2)
            medianAllPace = allDaysArray.length % 2 !== 0 ? allDaysArray[mid] : (allDaysArray[mid - 1] + allDaysArray[mid]) / 2
        }

        const medianAllDaysRemaining = medianAllPace > 0 ? Math.ceil(pagesRemaining / medianAllPace) : 0
        let medianAllCompletionDate: Date | null = null
        if (medianAllPace > 0) {
            medianAllCompletionDate = new Date()
            medianAllCompletionDate.setDate(today.getDate() + medianAllDaysRemaining)
        }

        // --- Main Bound Calculation (Active Med/Avg) ---
        const activePaces = [experimentalPace, medianActivePace].filter((p) => p > 0)

        // If no active pace could be established yet (e.g. 0 pages read), return null so the UI gracefully falls back
        if (activePaces.length === 0) {
            return null
        }

        const minActivePace = Math.min(...activePaces)
        const maxActivePace = Math.max(...activePaces)

        // max pace = min days
        const minActiveDaysRemaining = Math.max(1, Math.ceil(pagesRemaining / maxActivePace))
        // min pace = max days
        const maxActiveDaysRemaining = Math.max(1, Math.ceil(pagesRemaining / minActivePace))

        let minActiveCompletionDate: Date | null = null
        let maxActiveCompletionDate: Date | null = null
        if (maxActivePace > 0) {
            minActiveCompletionDate = new Date()
            minActiveCompletionDate.setDate(today.getDate() + minActiveDaysRemaining)
        }
        if (minActivePace > 0) {
            maxActiveCompletionDate = new Date()
            maxActiveCompletionDate.setDate(today.getDate() + maxActiveDaysRemaining)
        }

        return {
            status: 'active',
            pagesRemaining,
            daysElapsed,
            uniqueActiveDays,
            daysRemaining,
            completionDate: completionDate ? completionDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A',
            pace: pace.toFixed(1),
            // Bound Forecast Updates
            minActiveDaysRemaining,
            maxActiveDaysRemaining,
            minActivePace: minActivePace.toFixed(1),
            maxActivePace: maxActivePace.toFixed(1),
            minActivePaceNum: minActivePace,
            maxActivePaceNum: maxActivePace,
            minActiveCompletionDate: minActiveCompletionDate ? minActiveCompletionDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A',
            maxActiveCompletionDate: maxActiveCompletionDate ? maxActiveCompletionDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A',
            // Average Active
            experimentalPace: experimentalPace.toFixed(1),
            experimentalDaysRemaining,
            experimentalCompletionDate: experimentalCompletionDate ? experimentalCompletionDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A',
            // Median Active
            medianActivePace: medianActivePace.toFixed(1),
            medianActiveDaysRemaining,
            medianActiveCompletionDate: medianActiveCompletionDate ? medianActiveCompletionDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A',
            // Median All
            medianAllPace: medianAllPace.toFixed(1),
            medianAllDaysRemaining,
            medianAllCompletionDate: medianAllCompletionDate ? medianAllCompletionDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A',
        }
    }, [history, khatm])

    const targetPacing = useMemo(() => {
        if (!khatm || khatm.status === 'completed' || !khatm.target_completion_date) return null

        let pagesRemaining = TOTAL_PAGES
        if (forecast && forecast.status === 'active') {
            pagesRemaining = forecast.pagesRemaining
        } else if (history && history.length > 0) {
            const maxPage = Math.max(...history.map((entry) => entry.page_number))
            pagesRemaining = Math.max(0, TOTAL_PAGES - maxPage)
        } else if (khatm.surah_number && khatm.ayah_number) {
            const currentPage = getPageNumber(khatm.surah_number, khatm.ayah_number)
            pagesRemaining = Math.max(0, TOTAL_PAGES - Math.max(0, currentPage - 1))
        }

        return calculateTargetPacing({
            targetDate: khatm.target_completion_date,
            pagesRemaining,
            minActivePace: forecast?.status === 'active' ? forecast.minActivePaceNum : null,
            maxActivePace: forecast?.status === 'active' ? forecast.maxActivePaceNum : null,
        })
    }, [khatm, history, forecast])

    const totalJuzCompleted = useMemo(() => {
        const dayLogs: Record<string, Set<number>> = {}
        history.forEach((entry) => {
            const dateStr = getLocalDateString(entry.read_at)
            if (!dayLogs[dateStr]) {
                dayLogs[dateStr] = new Set<number>()
            }
            dayLogs[dateStr].add(entry.page_number)
        })

        let count = 0
        Object.values(dayLogs).forEach((pages) => {
            pages.forEach((page) => {
                if (juzEndPages.includes(page)) count++
            })
        })
        return count
    }, [history])

    const { showDebug } = useSettings()

    if (!user || !khatm) return null
    if (loading) return (
        <div className="w-full flex justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-emerald-500"></div>
        </div>
    )

    const rangeHeadingLabel = range === '30d' ? '30 Days' : range === 'all' ? 'All Time' : '14 Days'

    const pacingBadgeMeta = (() => {
        if (!targetPacing) return null
        switch (targetPacing.status) {
            case 'on-track':
                return {
                    label: 'On Track',
                    className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
                }
            case 'close':
                return {
                    label: 'Near Goal Pace',
                    className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
                }
            case 'behind':
                return {
                    label: 'Behind Pace',
                    className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400',
                }
            case 'overdue':
                return {
                    label: 'Past Target',
                    className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400',
                }
            default:
                return {
                    label: 'Goal Set',
                    className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                }
        }
    })()

    const renderTargetPacingStatus = () => {
        if (!targetPacing || !pacingBadgeMeta) return null
        return (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-left">
                <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${pacingBadgeMeta.className}`}
                >
                    {pacingBadgeMeta.label}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                    {targetPacing.isPastDue
                        ? `Target ${targetPacing.formattedTargetDate} passed ${targetPacing.daysOverdue}d ago`
                        : targetPacing.status === 'behind' && targetPacing.paceGapLabel
                            ? `Goal: ${targetPacing.requiredPagesLabel} pages/day by ${targetPacing.formattedTargetDate} (+${targetPacing.paceGapLabel}/day needed)`
                            : `Goal: ${targetPacing.requiredPagesLabel} pages/day by ${targetPacing.formattedTargetDate}`}
                </span>
            </div>
        )
    }

    return (
        <div className="w-full mt-10">
            <div className="mb-4 px-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                <div>
                    {khatm.status === 'completed' ? (
                        <>
                            <h3 className="text-sm font-bold text-emerald-600 dark:text-emerald-400 text-left">
                                {range === 'all'
                                    ? 'Full Cycle Reading Activity'
                                    : `Final ${rangeHeadingLabel} Reading Activity`}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Completed {totalJuzCompleted} Juz during this cycle.
                            </p>
                        </>
                    ) : !forecast || forecast.status !== 'active' ? (
                        <div>
                            <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400 text-left">
                                Reading Consistency ({range === 'all' ? 'All Time' : `Last ${rangeHeadingLabel}`})
                            </h3>
                            {renderTargetPacingStatus()}
                        </div>
                    ) : (
                        <div className="flex flex-col gap-3">
                            <div>
                                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 text-left">
                                    Est. Completion: {forecast.minActiveCompletionDate === forecast.maxActiveCompletionDate
                                        ? forecast.minActiveCompletionDate
                                        : `${forecast.minActiveCompletionDate} - ${forecast.maxActiveCompletionDate}`}
                                </h3>
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 text-left mt-1 mb-1">
                                    Active for {forecast.daysElapsed} Day{forecast.daysElapsed !== 1 ? 's' : ''} ({forecast.uniqueActiveDays} logged)
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 text-left">
                                    {forecast.minActiveDaysRemaining === forecast.maxActiveDaysRemaining
                                        ? forecast.minActiveDaysRemaining
                                        : `${forecast.minActiveDaysRemaining}-${forecast.maxActiveDaysRemaining}`} days remaining at {
                                        forecast.minActivePace === forecast.maxActivePace
                                            ? forecast.minActivePace
                                            : `${forecast.minActivePace}-${forecast.maxActivePace}`
                                    } pages/day
                                </p>
                                {renderTargetPacingStatus()}
                            </div>

                            {showDebug && (
                                <>
                                    <div className="flex flex-col border-l-2 border-rose-500/30 pl-3">
                                        <div className="flex items-center gap-1.5 mb-0.5">
                                            <span className="text-[9px] font-bold tracking-wider text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/10 px-1.5 py-0.5 rounded uppercase flex-shrink-0">
                                                DEBUG
                                            </span>
                                            <h4 className="text-xs font-bold text-rose-600 dark:text-rose-400 text-left leading-none">
                                                Avg. Active Pace: {forecast.experimentalCompletionDate}
                                            </h4>
                                        </div>
                                        <p className="text-[10px] text-rose-500/80 dark:text-rose-400/80">
                                            {forecast.experimentalDaysRemaining} days remaining at {forecast.experimentalPace} pages/day
                                        </p>
                                    </div>

                                    <div className="flex flex-col border-l-2 border-rose-500/30 pl-3 mt-2">
                                        <div className="flex items-center gap-1.5 mb-0.5">
                                            <span className="text-[9px] font-bold tracking-wider text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/10 px-1.5 py-0.5 rounded uppercase flex-shrink-0">
                                                DEBUG
                                            </span>
                                            <h4 className="text-xs font-bold text-rose-600 dark:text-rose-400 text-left leading-none">
                                                Avg. Pace (All Days): {forecast.completionDate}
                                            </h4>
                                        </div>
                                        <p className="text-[10px] text-rose-500/80 dark:text-rose-400/80">
                                            {forecast.daysRemaining} days remaining at {forecast.pace} pages/day
                                        </p>
                                    </div>

                                    <div className="flex flex-col border-l-2 border-rose-500/30 pl-3 mt-2">
                                        <div className="flex items-center gap-1.5 mb-0.5">
                                            <span className="text-[9px] font-bold tracking-wider text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/10 px-1.5 py-0.5 rounded uppercase flex-shrink-0">
                                                DEBUG
                                            </span>
                                            <h4 className="text-xs font-bold text-rose-600 dark:text-rose-400 text-left leading-none">
                                                Median Active Pace: {forecast.medianActiveCompletionDate}
                                            </h4>
                                        </div>
                                        <p className="text-[10px] text-rose-500/80 dark:text-rose-400/80">
                                            {forecast.medianActiveDaysRemaining} days remaining at {forecast.medianActivePace} pages/day
                                        </p>
                                    </div>

                                    <div className="flex flex-col border-l-2 border-rose-500/30 pl-3 mt-2">
                                        <div className="flex items-center gap-1.5 mb-0.5">
                                            <span className="text-[9px] font-bold tracking-wider text-rose-600 bg-rose-100 dark:text-rose-400 dark:bg-rose-500/10 px-1.5 py-0.5 rounded uppercase flex-shrink-0">
                                                DEBUG
                                            </span>
                                            <h4 className="text-xs font-bold text-rose-600 dark:text-rose-400 text-left leading-none">
                                                Median Pace (All Days): {forecast.medianAllCompletionDate}
                                            </h4>
                                        </div>
                                        <p className="text-[10px] text-rose-500/80 dark:text-rose-400/80">
                                            {forecast.medianAllDaysRemaining} days remaining at {forecast.medianAllPace} pages/day
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex flex-col items-start sm:items-end gap-1.5">
                    {totalJuzCompleted > 0 && (
                        <div className="text-xs font-medium text-amber-600 bg-amber-100 dark:text-amber-400 dark:bg-amber-500/10 px-2 flex items-center gap-1.5 py-1 rounded-md">
                            <div className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400"></div>
                            {totalJuzCompleted} Juz Completed
                        </div>
                    )}
                    <div className="text-xs font-medium text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md">
                        {history.length} Pages Logged
                    </div>
                </div>
            </div>

            {/* Streaks & Timeframe Controls */}
            <div className="mb-3 px-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    {streaks.longestStreak > 0 && (
                        <>
                            {khatm.status !== 'completed' && (
                                <span
                                    className={`text-xs font-medium px-2.5 py-1 rounded-md flex items-center gap-1 ${
                                        streaks.currentStreak > 0
                                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                >
                                    <span aria-hidden="true">🔥</span>
                                    <span>
                                        {streaks.currentStreak} Day{streaks.currentStreak !== 1 ? 's' : ''} Streak
                                    </span>
                                </span>
                            )}
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md">
                                Best Streak: {streaks.longestStreak} Day{streaks.longestStreak !== 1 ? 's' : ''}
                            </span>
                        </>
                    )}
                </div>

                <div
                    role="group"
                    aria-label="Chart timeframe"
                    className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/70 dark:border-slate-700/60"
                >
                    {RANGE_OPTIONS.map((option) => {
                        const isActive = range === option.id
                        return (
                            <button
                                key={option.id}
                                type="button"
                                aria-pressed={isActive}
                                onClick={() => setRange(option.id)}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                                    isActive
                                        ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                }`}
                            >
                                {option.label}
                            </button>
                        )
                    })}
                </div>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <XAxis
                            dataKey="date"
                            tick={{ fontSize: 12, fill: '#94a3b8' }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <YAxis
                            tick={{ fontSize: 12, fill: '#94a3b8' }}
                            axisLine={false}
                            tickLine={false}
                            allowDecimals={false}
                        />
                        <Tooltip
                            cursor={{ fill: 'rgba(16, 185, 129, 0.1)' }}
                            content={<CustomTooltip />}
                        />
                        {/* Main Reading Bar */}
                        <Bar
                            dataKey="pages"
                            stackId="a"
                            fill="#10b981"
                            radius={[4, 4, 0, 0]}
                            maxBarSize={40}
                        />
                        {/* overlay invisible bar just to render customized SVG shape on top */}
                        <Bar
                            dataKey="juzsCompleted"
                            stackId="a"
                            fill="#fbbf24"
                            shape={<CustomJuzBubble />}
                            isAnimationActive={false}
                        />
                        {khatm.status !== 'completed' &&
                            targetPacing &&
                            !targetPacing.isPastDue &&
                            targetPacing.requiredPagesPerDay !== null &&
                            targetPacing.requiredPagesPerDay > 0 && (
                                <ReferenceLine
                                    y={Number(targetPacing.requiredPagesPerDay.toFixed(1))}
                                    stroke="#f59e0b"
                                    strokeDasharray="4 4"
                                    ifOverflow="extendDomain"
                                    label={{
                                        value: `Goal: ${targetPacing.requiredPagesLabel}/day`,
                                        position: 'insideTopRight',
                                        fill: '#f59e0b',
                                        fontSize: 10,
                                        fontWeight: 600,
                                    }}
                                />
                            )}
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    )
}
