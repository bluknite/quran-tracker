import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { KhatmProgress } from '../KhatmProgress'
import { ToastProvider } from '../../context/ToastContext'
import { TestQueryProvider, createTestQueryClient } from '../../test/queryTestUtils'
import { queryKeys } from '../../lib/queries'
import pageMapping from '../../data/page-verse-mapping.json'

const mockAuthState = {
    user: { id: 'user-1' },
}

const {
    getKhatmMock,
    updateKhatmLabelMock,
    updateKhatmTargetDateMock,
    logManualPageRangeReadMock,
    updateKhatmProgressMock,
    fetchReadingHistoryMock,
    deleteReadingHistoryEntriesMock,
} = vi.hoisted(() => ({
    getKhatmMock: vi.fn(),
    updateKhatmLabelMock: vi.fn(),
    updateKhatmTargetDateMock: vi.fn(),
    logManualPageRangeReadMock: vi.fn(),
    updateKhatmProgressMock: vi.fn(),
    fetchReadingHistoryMock: vi.fn(),
    deleteReadingHistoryEntriesMock: vi.fn(),
}))

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => mockAuthState,
}))

vi.mock('../../lib/db', () => ({
    getKhatm: getKhatmMock,
    updateKhatmLabel: updateKhatmLabelMock,
    updateKhatmTargetDate: updateKhatmTargetDateMock,
    logManualPageRangeRead: logManualPageRangeReadMock,
    updateKhatmProgress: updateKhatmProgressMock,
    fetchReadingHistory: fetchReadingHistoryMock,
    deleteReadingHistoryEntries: deleteReadingHistoryEntriesMock,
}))

vi.mock('../../components/Histogram', () => ({
    Histogram: ({ khatm }) => (
        <div
            data-testid="histogram-stub"
            data-khatm-id={khatm?.id}
            data-target-date={khatm?.target_completion_date || ''}
        />
    ),
}))

function renderKhatmProgress(khatmId = 'khatm-1', queryClient = createTestQueryClient()) {
    return {
        queryClient,
        ...render(
            <TestQueryProvider client={queryClient}>
                <ToastProvider>
                    <MemoryRouter initialEntries={[`/khatm/${khatmId}`]}>
                        <Routes>
                            <Route path="/" element={<div>Dashboard Home</div>} />
                            <Route path="/khatm/:id" element={<KhatmProgress />} />
                            <Route path="/read" element={<div>Reader Page</div>} />
                        </Routes>
                    </MemoryRouter>
                </ToastProvider>
            </TestQueryProvider>
        ),
    }
}

describe('KhatmProgress page', () => {
    beforeEach(() => {
        mockAuthState.user = { id: 'user-1' }
        getKhatmMock.mockReset()
        updateKhatmLabelMock.mockReset()
        updateKhatmTargetDateMock.mockReset()
        logManualPageRangeReadMock.mockReset()
        updateKhatmProgressMock.mockReset()
        fetchReadingHistoryMock.mockReset()
        deleteReadingHistoryEntriesMock.mockReset()
    })

    it('redirects to dashboard when khatm belongs to another user or does not exist', async () => {
        getKhatmMock.mockResolvedValue({
            id: 'khatm-other',
            user_id: 'someone-else',
            khatm_number: 1,
            status: 'active',
            surah_number: 1,
            ayah_number: 1,
        })

        renderKhatmProgress('khatm-other')

        await waitFor(() => {
            expect(screen.getByText('Dashboard Home')).toBeInTheDocument()
        })
    })

    it('renders active Khatm Juz/Surah progress, Continue Reading link, and supports inline label editing', async () => {
        const user = userEvent.setup()
        getKhatmMock.mockResolvedValue({
            id: 'khatm-1',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: 'Morning Session',
            status: 'active',
            surah_number: 2,
            ayah_number: 142, // Start of Juz 2 (Page 22)
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: null,
        })
        updateKhatmLabelMock.mockResolvedValue()

        renderKhatmProgress('khatm-1')

        await waitFor(() => {
            expect(screen.getByText('Al-Faatiha')).toBeInTheDocument()
        })

        expect(screen.getByText('Morning Session')).toBeInTheDocument()
        expect(screen.getByText('Al-Baqara')).toBeInTheDocument()
        expect(screen.getByText('Ayah 141 / 286')).toBeInTheDocument()

        const continueLink = screen.getByRole('link', { name: /continue reading/i })
        expect(continueLink).toHaveAttribute('href', '/read?khatmId=khatm-1&surah=2&ayah=142')

        // Inline edit label and save with Enter
        await user.click(screen.getByTitle('Edit label'))
        const labelInput = screen.getByPlaceholderText('Add a label...')
        await user.clear(labelInput)
        await user.type(labelInput, 'Fajr Recitation{Enter}')

        await waitFor(() => {
            expect(updateKhatmLabelMock).toHaveBeenCalledWith('khatm-1', 'Fajr Recitation')
        })
        expect(screen.getByText('Fajr Recitation')).toBeInTheDocument()
    })

    it('logs previous reading manually, advances bookmark to next unread page, and updates shared readingHistory cache', async () => {
        const user = userEvent.setup()
        getKhatmMock.mockResolvedValue({
            id: 'khatm-1',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: null,
            status: 'active',
            surah_number: 1,
            ayah_number: 1,
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: null,
        })
        logManualPageRangeReadMock.mockResolvedValue()
        // Highest read page after manual log is page 21 -> next bookmark should be page 22 (Surah 2:142)
        const updatedHistory = [
            { page_number: 21, read_at: '2026-03-05T12:00:00.000Z' },
            { page_number: 1, read_at: '2026-03-05T12:00:00.000Z' },
        ]
        fetchReadingHistoryMock.mockResolvedValue(updatedHistory)
        updateKhatmProgressMock.mockResolvedValue()

        const { queryClient } = renderKhatmProgress('khatm-1')

        await waitFor(() => {
            expect(screen.getByRole('button', { name: /log previous reading/i })).toBeInTheDocument()
        })

        await user.click(screen.getByRole('button', { name: /log previous reading/i }))
        await user.type(screen.getByPlaceholderText('1'), '1')
        await user.type(screen.getByPlaceholderText('10'), '21')
        await user.click(screen.getByRole('button', { name: /save manual entry/i }))

        await waitFor(() => {
            expect(logManualPageRangeReadMock).toHaveBeenCalledTimes(1)
        })
        expect(logManualPageRangeReadMock.mock.calls[0].slice(0, 4)).toEqual([
            'user-1',
            'khatm-1',
            1,
            21,
        ])
        expect(updateKhatmProgressMock).toHaveBeenCalledWith(
            'khatm-1',
            pageMapping['22'].start.surah,
            pageMapping['22'].start.ayah
        )
        // Shared TanStack Query readingHistory cache is populated with fresh history
        await waitFor(() => {
            expect(queryClient.getQueryData(queryKeys.readingHistory('khatm-1'))).toEqual(updatedHistory)
        })
        // Local progress UI updates immediately to Surah 2:142 (Al-Baqara)
        expect(screen.getByText('Al-Baqara')).toBeInTheDocument()
    })

    it('renders completion milestone card with inclusive elapsed days for completed Khatms', async () => {
        getKhatmMock.mockResolvedValue({
            id: 'khatm-done',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: 'Ramadan',
            status: 'completed',
            surah_number: 1,
            ayah_number: 1,
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: '2026-03-10T12:00:00.000Z',
        })

        renderKhatmProgress('khatm-done')

        await waitFor(() => {
            expect(screen.getByText('Khatm Completed!')).toBeInTheDocument()
        })

        expect(screen.getByText('Completed in 10 days')).toBeInTheDocument()
        expect(screen.queryByRole('link', { name: /continue reading/i })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /log previous reading/i })).not.toBeInTheDocument()
    })

    it('shows toast feedback on label update and supports viewing & deleting Recent Activity sessions', async () => {
        const user = userEvent.setup()
        getKhatmMock.mockResolvedValue({
            id: 'khatm-1',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: 'Evening',
            status: 'active',
            surah_number: 2,
            ayah_number: 142,
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: null,
        })
        updateKhatmLabelMock.mockResolvedValue()
        fetchReadingHistoryMock
            .mockResolvedValueOnce([
                { page_number: 21, read_at: '2026-03-05T12:00:00.000Z' },
                { page_number: 20, read_at: '2026-03-05T12:00:00.000Z' },
                { page_number: 1, read_at: '2026-03-01T12:00:00.000Z' },
            ])
            .mockResolvedValueOnce([
                { page_number: 1, read_at: '2026-03-01T12:00:00.000Z' },
            ])
        deleteReadingHistoryEntriesMock.mockResolvedValue({ surah_number: 2, ayah_number: 1 })

        renderKhatmProgress('khatm-1')

        const editButton = await screen.findByRole('button', { name: /edit label/i })
        expect(editButton.className).toContain('opacity-70')

        await user.click(editButton)
        await user.type(screen.getByPlaceholderText('Add a label...'), ' Read{Enter}')
        expect(await screen.findByRole('status')).toHaveTextContent('Label updated')

        // Open collapsible Recent Activity panel
        await user.click(screen.getByRole('button', { name: /recent activity/i }))

        expect(await screen.findByText('Pages 20–21')).toBeInTheDocument()
        expect(screen.getByText('Page 1')).toBeInTheDocument()

        // Delete the 2-page session
        await user.click(screen.getByRole('button', { name: /remove pages 20–21/i }))

        await waitFor(() => {
            expect(deleteReadingHistoryEntriesMock).toHaveBeenCalledWith('khatm-1', [20, 21])
        })
        expect(await screen.findByText('Removed 2 logged pages')).toBeInTheDocument()
        await waitFor(() => {
            expect(screen.queryByText('Pages 20–21')).not.toBeInTheDocument()
        })
    })

    it('lets the user set, display daily pacing for, and clear a target finish date', async () => {
        const user = userEvent.setup()
        // Pick a date 9 days from local today => 10 inclusive days
        const target = new Date()
        target.setDate(target.getDate() + 9)
        const targetStr = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`

        getKhatmMock.mockResolvedValue({
            id: 'khatm-1',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: 'Ramadan',
            status: 'active',
            surah_number: 1,
            ayah_number: 1, // Page 1 => 604 pages remaining; 604 / 10 = 60.4 pages/day
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: null,
            target_completion_date: null,
        })
        updateKhatmTargetDateMock
            .mockResolvedValueOnce({ target_completion_date: targetStr, persisted: 'remote' })
            .mockResolvedValueOnce({ target_completion_date: null, persisted: 'remote' })

        renderKhatmProgress('khatm-1')

        const setGoalBtn = await screen.findByRole('button', { name: /set target date/i })
        await user.click(setGoalBtn)

        const dateInput = screen.getByLabelText(/target finish date/i)
        await user.clear(dateInput)
        await user.type(dateInput, targetStr)
        await user.click(screen.getByRole('button', { name: /save goal/i }))

        await waitFor(() => {
            expect(updateKhatmTargetDateMock).toHaveBeenCalledWith('khatm-1', targetStr)
        })
        expect(await screen.findByText(/Read 60\.4 pages\/day to finish by/i)).toBeInTheDocument()
        expect(screen.getByText(/10 days left · 604 pages remaining/i)).toBeInTheDocument()
        expect(screen.getByTestId('histogram-stub')).toHaveAttribute('data-target-date', targetStr)

        // Clear target date
        await user.click(screen.getByRole('button', { name: /^clear$/i }))
        await waitFor(() => {
            expect(updateKhatmTargetDateMock).toHaveBeenCalledWith('khatm-1', null)
        })
        expect(await screen.findByRole('button', { name: /set target date/i })).toBeInTheDocument()
    })

    it('displays goal outcome on completed Khatms when a target date was set', async () => {
        getKhatmMock.mockResolvedValue({
            id: 'khatm-done-goal',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: 'Ramadan',
            status: 'completed',
            surah_number: 1,
            ayah_number: 1,
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: '2026-03-10T12:00:00.000Z',
            target_completion_date: '2026-03-15',
        })

        renderKhatmProgress('khatm-done-goal')

        expect(await screen.findByText('Khatm Completed!')).toBeInTheDocument()
        expect(
            screen.getByText(/Finished 5 days ahead of your Mar 15, 2026 goal/i)
        ).toBeInTheDocument()
    })

    it('reuses cached readingHistory in Recent Activity without refetching when fresh', async () => {
        const user = userEvent.setup()
        const queryClient = createTestQueryClient()
        queryClient.setQueryData(queryKeys.readingHistory('khatm-cached'), [
            { page_number: 5, read_at: '2026-03-08T12:00:00.000Z' },
            { page_number: 4, read_at: '2026-03-08T12:00:00.000Z' },
        ])

        getKhatmMock.mockResolvedValue({
            id: 'khatm-cached',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: null,
            status: 'active',
            surah_number: 1,
            ayah_number: 1,
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: null,
        })

        renderKhatmProgress('khatm-cached', queryClient)

        await user.click(await screen.findByRole('button', { name: /recent activity/i }))

        expect(await screen.findByText('Pages 4–5')).toBeInTheDocument()
        expect(fetchReadingHistoryMock).not.toHaveBeenCalled()
    })

    it('renders a layout-matching skeleton loader while fetching Khatm progress', () => {
        getKhatmMock.mockReturnValue(new Promise(() => {}))

        renderKhatmProgress('khatm-loading')

        expect(screen.getByRole('status', { name: /loading khatm progress/i })).toBeInTheDocument()
    })

    it('renders a display-only 30-Juz visual progress map with completed, active, and upcoming states', async () => {
        getKhatmMock.mockResolvedValue({
            id: 'khatm-juz-map',
            user_id: 'user-1',
            khatm_number: 1,
            user_label: 'Daily',
            status: 'active',
            surah_number: 18,
            ayah_number: 1, // Surah Al-Kahf, Juz 15 -> 14 completed, 15 active, 16-30 upcoming
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: null,
        })

        renderKhatmProgress('khatm-juz-map')

        const map = await screen.findByTestId('juz-progress-map')
        expect(map).toHaveTextContent('Juz Progress')
        expect(map).toHaveTextContent('14 / 30 completed')

        // Display-only: zero buttons or links inside the 30-Juz map
        expect(map.querySelectorAll('button, a')).toHaveLength(0)

        for (let juz = 1; juz <= 30; juz++) {
            const tile = screen.getByTestId(`juz-tile-${juz}`)
            if (juz < 15) {
                expect(tile).toHaveAttribute('data-juz-status', 'completed')
                expect(tile.className).toContain('bg-emerald-500')
            } else if (juz === 15) {
                expect(tile).toHaveAttribute('data-juz-status', 'active')
                expect(tile.className).toContain('bg-amber-100')
            } else {
                expect(tile).toHaveAttribute('data-juz-status', 'upcoming')
                expect(tile.className).toContain('bg-slate-100')
            }
        }
    })

    it('marks all 30 Juz tiles as completed on finished Khatms', async () => {
        getKhatmMock.mockResolvedValue({
            id: 'khatm-juz-done',
            user_id: 'user-1',
            khatm_number: 2,
            user_label: null,
            status: 'completed',
            surah_number: 1,
            ayah_number: 1,
            started_at: '2026-03-01T12:00:00.000Z',
            created_at: '2026-03-01T12:00:00.000Z',
            completed_at: '2026-03-20T12:00:00.000Z',
        })

        renderKhatmProgress('khatm-juz-done')

        const map = await screen.findByTestId('juz-progress-map')
        expect(map).toHaveTextContent('30 / 30 completed')

        for (let juz = 1; juz <= 30; juz++) {
            expect(screen.getByTestId(`juz-tile-${juz}`)).toHaveAttribute('data-juz-status', 'completed')
        }
    })
})
