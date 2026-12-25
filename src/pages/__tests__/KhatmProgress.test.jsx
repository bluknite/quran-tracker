import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { KhatmProgress } from '../KhatmProgress'
import pageMapping from '../../data/page-verse-mapping.json'

const mockAuthState = {
    user: { id: 'user-1' },
}

const {
    getKhatmMock,
    updateKhatmLabelMock,
    logManualPageRangeReadMock,
    updateKhatmProgressMock,
    fetchReadingHistoryMock,
} = vi.hoisted(() => ({
    getKhatmMock: vi.fn(),
    updateKhatmLabelMock: vi.fn(),
    logManualPageRangeReadMock: vi.fn(),
    updateKhatmProgressMock: vi.fn(),
    fetchReadingHistoryMock: vi.fn(),
}))

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => mockAuthState,
}))

vi.mock('../../lib/db', () => ({
    getKhatm: getKhatmMock,
    updateKhatmLabel: updateKhatmLabelMock,
    logManualPageRangeRead: logManualPageRangeReadMock,
    updateKhatmProgress: updateKhatmProgressMock,
    fetchReadingHistory: fetchReadingHistoryMock,
}))

vi.mock('../../components/Histogram', () => ({
    Histogram: ({ khatm, refreshTrigger }) => (
        <div
            data-testid="histogram-stub"
            data-khatm-id={khatm?.id}
            data-refresh={refreshTrigger}
        />
    ),
}))

function renderKhatmProgress(khatmId = 'khatm-1') {
    return render(
        <MemoryRouter initialEntries={[`/khatm/${khatmId}`]}>
            <Routes>
                <Route path="/" element={<div>Dashboard Home</div>} />
                <Route path="/khatm/:id" element={<KhatmProgress />} />
                <Route path="/read" element={<div>Reader Page</div>} />
            </Routes>
        </MemoryRouter>
    )
}

describe('KhatmProgress page', () => {
    beforeEach(() => {
        mockAuthState.user = { id: 'user-1' }
        getKhatmMock.mockReset()
        updateKhatmLabelMock.mockReset()
        logManualPageRangeReadMock.mockReset()
        updateKhatmProgressMock.mockReset()
        fetchReadingHistoryMock.mockReset()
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

    it('logs previous reading manually, advances bookmark to next unread page, and refreshes histogram', async () => {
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
        fetchReadingHistoryMock.mockResolvedValue([
            { page_number: 21, read_at: '2026-03-05T12:00:00.000Z' },
            { page_number: 1, read_at: '2026-03-05T12:00:00.000Z' },
        ])
        updateKhatmProgressMock.mockResolvedValue()

        renderKhatmProgress('khatm-1')

        await waitFor(() => {
            expect(screen.getByRole('button', { name: /log previous reading/i })).toBeInTheDocument()
        })

        expect(screen.getByTestId('histogram-stub')).toHaveAttribute('data-refresh', '0')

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
        await waitFor(() => {
            expect(screen.getByTestId('histogram-stub')).toHaveAttribute('data-refresh', '1')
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
})
