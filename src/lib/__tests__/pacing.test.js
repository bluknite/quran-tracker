import { describe, it, expect } from 'vitest'
import {
    normalizeDateOnly,
    formatTargetDate,
    formatPagesPerDay,
    calculateTargetPacing,
    calculateCompletedTargetSummary,
} from '../pacing'

describe('pacing helpers', () => {
    describe('normalizeDateOnly & formatTargetDate', () => {
        it('validates and preserves YYYY-MM-DD strings without timezone shift', () => {
            expect(normalizeDateOnly('2026-04-15')).toBe('2026-04-15')
            expect(normalizeDateOnly('2026-04-15T18:30:00.000Z')).toBe('2026-04-15')
            expect(normalizeDateOnly('2026-02-31')).toBeNull()
            expect(normalizeDateOnly('')).toBeNull()
            expect(formatTargetDate('2026-04-15')).toBe('Apr 15, 2026')
        })
    })

    describe('formatPagesPerDay', () => {
        it('formats whole numbers cleanly and rounds fractional paces to 1 decimal', () => {
            expect(formatPagesPerDay(20)).toBe('20')
            expect(formatPagesPerDay(20.04)).toBe('20')
            expect(formatPagesPerDay(20.14)).toBe('20.1')
            expect(formatPagesPerDay(0)).toBe('0')
        })
    })

    describe('calculateTargetPacing', () => {
        const now = new Date(2026, 2, 10, 12, 0, 0) // Local Mar 10, 2026

        it('computes inclusive days left and required daily pace', () => {
            // Mar 10..Mar 19 inclusive = 10 days; 200 / 10 = 20 pages/day
            const result = calculateTargetPacing({
                targetDate: '2026-03-19',
                pagesRemaining: 200,
                now,
            })

            expect(result).toMatchObject({
                targetDate: '2026-03-19',
                formattedTargetDate: 'Mar 19, 2026',
                daysLeft: 10,
                isPastDue: false,
                isToday: false,
                requiredPagesPerDay: 20,
                requiredPagesLabel: '20',
                status: 'planned',
            })
        })

        it('handles same-day target as 1 day remaining', () => {
            const result = calculateTargetPacing({
                targetDate: '2026-03-10',
                pagesRemaining: 12,
                now,
            })

            expect(result.isToday).toBe(true)
            expect(result.daysLeft).toBe(1)
            expect(result.requiredPagesLabel).toBe('12')
        })

        it('classifies on-track, close, behind, and overdue states accurately', () => {
            const onTrack = calculateTargetPacing({
                targetDate: '2026-03-19',
                pagesRemaining: 200, // 20/day needed
                minActivePace: 22,
                maxActivePace: 25,
                now,
            })
            expect(onTrack.status).toBe('on-track')

            const close = calculateTargetPacing({
                targetDate: '2026-03-19',
                pagesRemaining: 200, // 20/day needed
                minActivePace: 18,
                maxActivePace: 22,
                now,
            })
            expect(close.status).toBe('close')

            const behind = calculateTargetPacing({
                targetDate: '2026-03-19',
                pagesRemaining: 200, // 20/day needed
                minActivePace: 10,
                maxActivePace: 14,
                now,
            })
            expect(behind.status).toBe('behind')
            expect(behind.paceGapLabel).toBe('6')

            const overdue = calculateTargetPacing({
                targetDate: '2026-03-07',
                pagesRemaining: 50,
                minActivePace: 25,
                maxActivePace: 30,
                now,
            })
            expect(overdue.status).toBe('overdue')
            expect(overdue.isPastDue).toBe(true)
            expect(overdue.daysOverdue).toBe(3)
        })
    })

    describe('calculateCompletedTargetSummary', () => {
        it('distinguishes early, on-time, and late completions', () => {
            expect(
                calculateCompletedTargetSummary('2026-03-15', new Date(2026, 2, 10, 12, 0, 0).toISOString())
            ).toMatchObject({
                outcome: 'early',
                diffDays: 5,
                formattedTargetDate: 'Mar 15, 2026',
            })

            expect(
                calculateCompletedTargetSummary('2026-03-10', new Date(2026, 2, 10, 18, 0, 0).toISOString())
            ).toMatchObject({
                outcome: 'on-time',
                diffDays: 0,
            })

            expect(
                calculateCompletedTargetSummary('2026-03-08', new Date(2026, 2, 10, 12, 0, 0).toISOString())
            ).toMatchObject({
                outcome: 'late',
                diffDays: 2,
            })
        })
    })
})
