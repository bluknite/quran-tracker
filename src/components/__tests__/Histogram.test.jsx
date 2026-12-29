import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsProvider } from '../../context/SettingsContext'
import { Histogram, CustomTooltip } from '../Histogram'
import { TestQueryProvider } from '../../test/queryTestUtils'

const mockAuthState = {
    user: { id: 'user-1' },
}

const { fetchReadingHistoryMock } = vi.hoisted(() => ({
    fetchReadingHistoryMock: vi.fn(),
}))

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => mockAuthState,
}))

vi.mock('../../lib/db', () => ({
    fetchReadingHistory: fetchReadingHistoryMock,
}))

// Lightweight Recharts mock so jsdom tests can assert exact computed chart data without SVG layout noise
let lastChartData = []
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }) => <div data-testid="recharts-container">{children}</div>,
    BarChart: ({ data, children }) => {
        lastChartData = data
        return <div data-testid="bar-chart" data-bar-count={data.length}>{children}</div>
    },
    Bar: ({ dataKey }) => <div data-testid={`bar-${dataKey}`} />,
    ReferenceLine: ({ y, label }) => (
        <div
            data-testid="goal-reference-line"
            data-y={y}
            data-label={typeof label === 'object' ? label.value : label}
        />
    ),
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: () => null,
}))

function renderHistogram(khatm, queryClient) {
    return render(
        <TestQueryProvider client={queryClient}>
            <SettingsProvider>
                <Histogram khatm={khatm} />
            </SettingsProvider>
        </TestQueryProvider>
    )
}

describe('Histogram', () => {
    beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        vi.setSystemTime(new Date('2026-03-10T12:00:00.000Z'))
        mockAuthState.user = { id: 'user-1' }
        fetchReadingHistoryMock.mockReset()
        lastChartData = []
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('renders 14-day activity, Juz completion badges, and active pace forecast', async () => {
        // Day 1 (Mar 8): pages 1..21 (crosses Juz 1 end page 21) -> 21 pages
        // Day 2 (Mar 10): pages 22..26 -> 5 pages
        // Elapsed: Mar 8..Mar 10 = 3 calendar days, 2 active logged days
        const history = [
            ...[26, 25, 24, 23, 22].map((p) => ({ page_number: p, read_at: '2026-03-10T10:00:00.000Z' })),
            ...Array.from({ length: 21 }, (_, i) => ({
                page_number: 21 - i,
                read_at: '2026-03-08T10:00:00.000Z',
            })),
        ]
        fetchReadingHistoryMock.mockResolvedValue(history)

        renderHistogram({
            id: 'khatm-1',
            status: 'active',
            created_at: '2026-03-08T08:00:00.000Z',
            completed_at: null,
        })

        await waitFor(() => {
            expect(screen.getByText(/Est\. Completion:/i)).toBeInTheDocument()
        })

        expect(screen.getByText(/Active for 3 Days \(2 logged\)/i)).toBeInTheDocument()
        expect(screen.getByText('1 Juz Completed')).toBeInTheDocument()
        expect(screen.getByText('26 Pages Logged')).toBeInTheDocument()
        expect(screen.getByTestId('bar-chart')).toHaveAttribute('data-bar-count', '14')

        // Average active pace = 26 / 2 = 13.0, Median active pace = (5 + 21) / 2 = 13.0
        expect(screen.getByText(/13\.0 pages\/day/i)).toBeInTheDocument()

        const totalChartPages = lastChartData.reduce((sum, d) => sum + d.pages, 0)
        const totalChartJuzs = lastChartData.reduce((sum, d) => sum + d.juzsCompleted, 0)
        expect(totalChartPages).toBe(26)
        expect(totalChartJuzs).toBe(1)
    })

    it('filters out bulk-imported timestamps (>40 pages) from active pace estimates', async () => {
        // 50 pages logged at a single exact timestamp -> filtered out as bulk import
        const bulkHistory = Array.from({ length: 50 }, (_, i) => ({
            page_number: 50 - i,
            read_at: '2026-03-05T12:00:00.000Z',
        }))
        fetchReadingHistoryMock.mockResolvedValue(bulkHistory)

        renderHistogram({
            id: 'khatm-bulk',
            status: 'active',
            created_at: '2026-03-05T12:00:00.000Z',
            completed_at: null,
        })

        await waitFor(() => {
            expect(screen.getByText('50 Pages Logged')).toBeInTheDocument()
        })

        // Forecaster gracefully falls back when all logs were bulk-imported
        expect(screen.getByText(/Reading Consistency \(Last 14 Days\)/i)).toBeInTheDocument()
        expect(screen.queryByText(/Est\. Completion:/i)).not.toBeInTheDocument()
    })

    it('shows all 4 debug forecast models when Show Debug Forecasts is enabled', async () => {
        localStorage.setItem('quran_tracker_show_debug', 'true')
        fetchReadingHistoryMock.mockResolvedValue([
            { page_number: 4, read_at: '2026-03-10T10:00:00.000Z' },
            { page_number: 3, read_at: '2026-03-10T10:00:00.000Z' },
            { page_number: 2, read_at: '2026-03-08T10:00:00.000Z' },
            { page_number: 1, read_at: '2026-03-08T10:00:00.000Z' },
        ])

        renderHistogram({
            id: 'khatm-debug',
            status: 'active',
            created_at: '2026-03-08T08:00:00.000Z',
            completed_at: null,
        })

        await waitFor(() => {
            expect(screen.getByText(/Avg\. Active Pace:/i)).toBeInTheDocument()
        })
        expect(screen.getByText(/Avg\. Pace \(All Days\):/i)).toBeInTheDocument()
        expect(screen.getByText(/Median Active Pace:/i)).toBeInTheDocument()
        expect(screen.getByText(/Median Pace \(All Days\):/i)).toBeInTheDocument()
    })

    it('renders completed Khatm summary anchored to completion date without active forecaster', async () => {
        fetchReadingHistoryMock.mockResolvedValue([
            { page_number: 604, read_at: '2026-01-20T12:00:00.000Z' },
            { page_number: 603, read_at: '2026-01-20T12:00:00.000Z' },
        ])

        renderHistogram({
            id: 'khatm-done',
            status: 'completed',
            created_at: '2026-01-01T12:00:00.000Z',
            completed_at: '2026-01-20T12:00:00.000Z',
        })

        await waitFor(() => {
            expect(screen.getByText('Final 14 Days Reading Activity')).toBeInTheDocument()
        })
        expect(screen.getByText(/Completed 1 Juz during this cycle\./i)).toBeInTheDocument()
        expect(screen.queryByText(/Est\. Completion:/i)).not.toBeInTheDocument()

        // Final bin in chart should correspond to completion day (Jan 20) with 2 pages & 1 Juz
        const lastBin = lastChartData[lastChartData.length - 1]
        expect(lastBin.pages).toBe(2)
        expect(lastBin.juzsCompleted).toBe(1)
        expect(screen.getByText('Best Streak: 1 Day')).toBeInTheDocument()
    })

    it('switches chart range between 14D, 30D, and All and computes current & best streaks', async () => {
        const user = userEvent.setup()
        // System time is 2026-03-10T12:00:00Z
        // Earlier 3-day streak: Feb 1, Feb 2, Feb 3 (longest = 3)
        // Current 2-day streak (grace window ending yesterday): Mar 8, Mar 9 (current = 2)
        fetchReadingHistoryMock.mockResolvedValue([
            { page_number: 5, read_at: '2026-03-09T12:00:00.000Z' },
            { page_number: 4, read_at: '2026-03-08T12:00:00.000Z' },
            { page_number: 3, read_at: '2026-02-03T12:00:00.000Z' },
            { page_number: 2, read_at: '2026-02-02T12:00:00.000Z' },
            { page_number: 1, read_at: '2026-02-01T12:00:00.000Z' },
        ])

        renderHistogram({
            id: 'khatm-streaks',
            status: 'active',
            created_at: '2026-02-01T08:00:00.000Z',
            started_at: '2026-02-01T12:00:00.000Z',
            completed_at: null,
        })

        await waitFor(() => {
            expect(screen.getByTestId('bar-chart')).toHaveAttribute('data-bar-count', '14')
        })

        expect(screen.getByText('2 Days Streak')).toBeInTheDocument()
        expect(screen.getByText('Best Streak: 3 Days')).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: '30D' }))
        expect(screen.getByTestId('bar-chart')).toHaveAttribute('data-bar-count', '30')

        // Feb 1 to Mar 10 inclusive (28 days in Feb 2026 + 10 days in Mar = 38 days)
        await user.click(screen.getByRole('button', { name: 'All' }))
        expect(screen.getByTestId('bar-chart')).toHaveAttribute('data-bar-count', '38')
    })

    it('renders dark-mode-aware CustomTooltip with pages and Juz completion details', () => {
        const { container } = render(
            <CustomTooltip
                active={true}
                label="Mar 10"
                payload={[
                    { dataKey: 'pages', value: 12 },
                    { dataKey: 'juzsCompleted', value: 1 },
                ]}
            />
        )

        expect(screen.getByText('Mar 10')).toBeInTheDocument()
        expect(screen.getByText('Read: 12 Pages')).toBeInTheDocument()
        expect(screen.getByText('Completed: 1 Juz')).toBeInTheDocument()
        expect(container.firstChild.className).toContain('dark:bg-slate-800')
    })

    it('shows On Track badge and goal ReferenceLine when active pace meets target finish date', async () => {
        // Today is Mar 10, 2026. 26 pages read across 2 active days => 13.0 pages/day, 578 remaining.
        // Target 60 days out (May 8, 2026 => 60 inclusive days) => 578 / 60 = 9.6 pages/day (< 13.0 => On Track)
        const history = [
            ...[26, 25, 24, 23, 22].map((p) => ({ page_number: p, read_at: '2026-03-10T10:00:00.000Z' })),
            ...Array.from({ length: 21 }, (_, i) => ({
                page_number: 21 - i,
                read_at: '2026-03-08T10:00:00.000Z',
            })),
        ]
        fetchReadingHistoryMock.mockResolvedValue(history)

        renderHistogram({
            id: 'khatm-on-track',
            status: 'active',
            created_at: '2026-03-08T08:00:00.000Z',
            completed_at: null,
            target_completion_date: '2026-05-08',
        })

        await waitFor(() => {
            expect(screen.getByText('On Track')).toBeInTheDocument()
        })
        expect(screen.getByText(/Goal: 9\.6 pages\/day by May 8, 2026/i)).toBeInTheDocument()

        const refLine = screen.getByTestId('goal-reference-line')
        expect(refLine).toHaveAttribute('data-y', '9.6')
        expect(refLine).toHaveAttribute('data-label', 'Goal: 9.6/day')
    })

    it('shows Behind Pace badge with gap when current pace trails target finish date', async () => {
        // Today is Mar 10, 2026. 4 pages read across 2 active days => 2.0 pages/day, 600 remaining.
        // Target Mar 29, 2026 => 20 inclusive days => 600 / 20 = 30 pages/day (+28/day needed)
        fetchReadingHistoryMock.mockResolvedValue([
            { page_number: 4, read_at: '2026-03-10T10:00:00.000Z' },
            { page_number: 3, read_at: '2026-03-10T10:00:00.000Z' },
            { page_number: 2, read_at: '2026-03-09T10:00:00.000Z' },
            { page_number: 1, read_at: '2026-03-09T10:00:00.000Z' },
        ])

        renderHistogram({
            id: 'khatm-behind',
            status: 'active',
            created_at: '2026-03-09T08:00:00.000Z',
            completed_at: null,
            target_completion_date: '2026-03-29',
        })

        await waitFor(() => {
            expect(screen.getByText('Behind Pace')).toBeInTheDocument()
        })
        expect(screen.getByText(/Goal: 30 pages\/day by Mar 29, 2026 \(\+28\/day needed\)/i)).toBeInTheDocument()
        expect(screen.getByTestId('goal-reference-line')).toHaveAttribute('data-y', '30')
    })

    it('shows Past Target badge without ReferenceLine when target date has passed', async () => {
        fetchReadingHistoryMock.mockResolvedValue([
            { page_number: 2, read_at: '2026-03-10T10:00:00.000Z' },
            { page_number: 1, read_at: '2026-03-09T10:00:00.000Z' },
        ])

        renderHistogram({
            id: 'khatm-overdue',
            status: 'active',
            created_at: '2026-03-01T08:00:00.000Z',
            completed_at: null,
            target_completion_date: '2026-03-05',
        })

        await waitFor(() => {
            expect(screen.getByText('Past Target')).toBeInTheDocument()
        })
        expect(screen.getByText(/Target Mar 5, 2026 passed 5d ago/i)).toBeInTheDocument()
        expect(screen.queryByTestId('goal-reference-line')).not.toBeInTheDocument()
    })
})
