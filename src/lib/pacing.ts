import type {
    CompletedTargetOutcome,
    CompletedTargetSummary,
    TargetPacing,
    TargetPacingStatus,
} from '../types/quran'

const MS_PER_DAY = 86400000

export type DateInput = Date | string | number | null | undefined

export interface CalculateTargetPacingInput {
    targetDate: DateInput
    pagesRemaining: number
    minActivePace?: number | null
    maxActivePace?: number | null
    now?: Date | string | number
}

/**
 * Returns local calendar date formatted as YYYY-MM-DD.
 */
export const getLocalDateString = (dateInput: Date | string | number = new Date()): string | null => {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
    if (Number.isNaN(d.getTime())) return null
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

/**
 * Normalizes a date-only string (YYYY-MM-DD) or ISO timestamp into YYYY-MM-DD.
 */
export const normalizeDateOnly = (dateInput: DateInput): string | null => {
    if (!dateInput) return null
    if (typeof dateInput === 'string') {
        const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateInput.trim())
        if (match) {
            const year = Number(match[1])
            const month = Number(match[2])
            const day = Number(match[3])
            const probe = new Date(Date.UTC(year, month - 1, day))
            if (
                probe.getUTCFullYear() === year &&
                probe.getUTCMonth() === month - 1 &&
                probe.getUTCDate() === day
            ) {
                return `${match[1]}-${match[2]}-${match[3]}`
            }
            return null
        }
    }
    return getLocalDateString(dateInput)
}

/**
 * Converts a YYYY-MM-DD string into a DST-safe integer UTC day index.
 */
export const dateStringToDayIndex = (dateStr: DateInput): number | null => {
    const normalized = normalizeDateOnly(dateStr)
    if (!normalized) return null
    const [year, month, day] = normalized.split('-').map(Number)
    return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY)
}

/**
 * Formats a YYYY-MM-DD string as a readable local date (e.g. "Apr 15, 2026")
 * without UTC-midnight off-by-one timezone shifts.
 */
export const formatTargetDate = (dateStr: DateInput): string | null => {
    const normalized = normalizeDateOnly(dateStr)
    if (!normalized) return null
    const [year, month, day] = normalized.split('-').map(Number)
    const localDate = new Date(year, month - 1, day)
    return localDate.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    })
}

/**
 * Formats a daily page pace cleanly ("20" for whole numbers, "20.1" otherwise).
 */
export const formatPagesPerDay = (pagesPerDay: number | null | undefined): string => {
    if (pagesPerDay == null || !Number.isFinite(pagesPerDay) || pagesPerDay <= 0) {
        return '0'
    }
    const rounded = Math.round(pagesPerDay * 10) / 10
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/**
 * Computes required daily pace and on-track/behind pacing status for a target finish date.
 * Days remaining is inclusive of today (e.g. finishing today = 1 day left).
 */
export const calculateTargetPacing = ({
    targetDate,
    pagesRemaining,
    minActivePace = null,
    maxActivePace = null,
    now = new Date(),
}: CalculateTargetPacingInput): TargetPacing | null => {
    const normalizedTarget = normalizeDateOnly(targetDate)
    if (!normalizedTarget) return null

    const todayStr = getLocalDateString(now)
    const todayIdx = dateStringToDayIndex(todayStr)
    const targetIdx = dateStringToDayIndex(normalizedTarget)
    if (todayIdx === null || targetIdx === null) return null

    const remaining = Math.max(0, Number(pagesRemaining) || 0)
    const isPastDue = targetIdx < todayIdx
    const isToday = targetIdx === todayIdx
    const daysOverdue = isPastDue ? todayIdx - targetIdx : 0
    const daysLeft = isPastDue ? 0 : targetIdx - todayIdx + 1

    const requiredPagesPerDay = daysLeft > 0 ? remaining / daysLeft : null
    const requiredPagesLabel = requiredPagesPerDay !== null ? formatPagesPerDay(requiredPagesPerDay) : null
    const formattedTargetDate = formatTargetDate(normalizedTarget)

    const parsedMinPace = minActivePace !== null && minActivePace !== undefined ? Number(minActivePace) : null
    const parsedMaxPace = maxActivePace !== null && maxActivePace !== undefined ? Number(maxActivePace) : null
    const hasPace =
        parsedMinPace !== null &&
        parsedMaxPace !== null &&
        Number.isFinite(parsedMinPace) &&
        Number.isFinite(parsedMaxPace) &&
        parsedMaxPace > 0

    let status: TargetPacingStatus = 'planned'
    let paceGap: number | null = null

    if (remaining === 0) {
        status = 'completed'
    } else if (isPastDue) {
        status = 'overdue'
    } else if (hasPace && requiredPagesPerDay !== null) {
        if (parsedMinPace >= requiredPagesPerDay) {
            status = 'on-track'
        } else if (parsedMaxPace >= requiredPagesPerDay) {
            status = 'close'
        } else {
            status = 'behind'
            paceGap = requiredPagesPerDay - parsedMaxPace
        }
    }

    return {
        targetDate: normalizedTarget,
        formattedTargetDate,
        pagesRemaining: remaining,
        daysLeft,
        daysOverdue,
        isPastDue,
        isToday,
        requiredPagesPerDay,
        requiredPagesLabel,
        status,
        paceGap,
        paceGapLabel: paceGap !== null ? formatPagesPerDay(paceGap) : null,
    }
}

/**
 * Summarizes how a completed Khatm finished relative to its target completion date.
 */
export const calculateCompletedTargetSummary = (
    targetDate: DateInput,
    completedAt: DateInput
): CompletedTargetSummary | null => {
    const normalizedTarget = normalizeDateOnly(targetDate)
    if (!normalizedTarget || !completedAt) return null

    const completedStr = getLocalDateString(completedAt)
    const targetIdx = dateStringToDayIndex(normalizedTarget)
    const completedIdx = dateStringToDayIndex(completedStr)
    if (targetIdx === null || completedIdx === null) return null

    const diffDays = targetIdx - completedIdx
    let outcome: CompletedTargetOutcome = 'on-time'
    if (diffDays > 0) outcome = 'early'
    else if (diffDays < 0) outcome = 'late'

    return {
        targetDate: normalizedTarget,
        formattedTargetDate: formatTargetDate(normalizedTarget),
        diffDays: Math.abs(diffDays),
        outcome,
    }
}
