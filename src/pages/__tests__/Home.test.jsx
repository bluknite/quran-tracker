import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { Home } from '../Home'
import { TestQueryProvider } from '../../test/queryTestUtils'

const mockAuthState = {
    user: null,
    signInWithGoogle: vi.fn(),
}

const { fetchKhatmsMock, createKhatmMock } = vi.hoisted(() => ({
    fetchKhatmsMock: vi.fn(),
    createKhatmMock: vi.fn(),
}))

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => mockAuthState,
}))

vi.mock('../../lib/db', () => ({
    fetchKhatms: fetchKhatmsMock,
    createKhatm: createKhatmMock,
}))

function renderHome(queryClient) {
    return render(
        <TestQueryProvider client={queryClient}>
            <MemoryRouter initialEntries={['/']}>
                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/khatm/:id" element={<div>Khatm Detail Destination</div>} />
                    <Route path="/read" element={<div>Reader Destination</div>} />
                </Routes>
            </MemoryRouter>
        </TestQueryProvider>
    )
}

describe('Home dashboard', () => {
    beforeEach(() => {
        mockAuthState.user = null
        mockAuthState.signInWithGoogle = vi.fn()
        fetchKhatmsMock.mockReset()
        createKhatmMock.mockReset()
    })

    it('renders unauthenticated landing hero with Sign In with Google CTA and anonymous read option', async () => {
        const user = userEvent.setup()
        renderHome()

        await waitFor(() => {
            expect(screen.getByText(/Welcome to/i)).toBeInTheDocument()
        })

        const signInButton = screen.getByRole('button', { name: /sign in with google/i })
        await user.click(signInButton)
        expect(mockAuthState.signInWithGoogle).toHaveBeenCalledTimes(1)

        const readLink = screen.getByRole('link', { name: /just read anonymously/i })
        expect(readLink).toHaveAttribute('href', '/read')
        expect(fetchKhatmsMock).not.toHaveBeenCalled()
    })

    it('renders layout-matching skeleton loader while fetching Khatms', () => {
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        fetchKhatmsMock.mockReturnValue(new Promise(() => {}))

        renderHome()

        expect(screen.getByRole('status', { name: /loading your khatms/i })).toBeInTheDocument()
    })

    it('shows contextual empty-state cards when signed-in user has no active Khatms', async () => {
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        fetchKhatmsMock.mockResolvedValue([
            {
                id: 'khatm-done-1',
                khatm_number: 1,
                user_label: null,
                status: 'completed',
                surah_number: 1,
                ayah_number: 1,
                created_at: '2026-01-01T12:00:00.000Z',
                started_at: '2026-01-01T12:00:00.000Z',
                last_read_at: '2026-01-20T12:00:00.000Z',
                completed_at: '2026-01-20T12:00:00.000Z',
            },
        ])

        renderHome()

        expect(await screen.findByText('Ready for your next Khatm?')).toBeInTheDocument()
        expect(screen.getByTestId('empty-active-khatms')).toHaveTextContent(/completed 1 Khatm so far/i)
        expect(screen.getByRole('button', { name: /start new khatm/i })).toBeInTheDocument()
    })

    it('displays greeting, active Khatms with progress metrics, and completed Khatms', async () => {
        mockAuthState.user = {
            id: 'user-1',
            email: 'aisha@example.com',
            user_metadata: { full_name: 'Aisha Khan' },
        }

        fetchKhatmsMock.mockResolvedValue([
            {
                id: 'khatm-active',
                khatm_number: 2, // Al-Baqara
                user_label: 'Ramadan 2026',
                status: 'active',
                surah_number: 2,
                ayah_number: 142, // Page 22 -> 21 pages read (3%), Juz 2, 7 + 141 = 148 ayahs read (2%)
                created_at: '2026-03-01T00:00:00.000Z',
                started_at: '2026-03-01T00:00:00.000Z',
                last_read_at: '2026-03-10T00:00:00.000Z',
                completed_at: null,
            },
            {
                id: 'khatm-done',
                khatm_number: 1, // Al-Faatiha
                user_label: null,
                status: 'completed',
                surah_number: 1,
                ayah_number: 1,
                created_at: '2026-01-01T00:00:00.000Z',
                started_at: '2026-01-02T00:00:00.000Z',
                last_read_at: '2026-01-30T00:00:00.000Z',
                completed_at: '2026-01-30T00:00:00.000Z',
            },
        ])

        renderHome()

        await waitFor(() => {
            expect(screen.getByText('Aisha Khan')).toBeInTheDocument()
        })

        expect(screen.getByText('Active Khatms')).toBeInTheDocument()
        expect(screen.getByText('Al-Baqara')).toBeInTheDocument()
        expect(screen.getByText('(Ramadan 2026)')).toBeInTheDocument()
        expect(screen.getByText('Page 21 / 604')).toBeInTheDocument()
        expect(screen.getByText('Ayah 148 / 6236')).toBeInTheDocument()
        expect(screen.getByText('Surah 2:142')).toBeInTheDocument()
        expect(screen.getByText('Juz 2')).toBeInTheDocument()

        const doneStartDate = new Date('2026-01-02T00:00:00.000Z').toLocaleDateString()
        const doneEndDate = new Date('2026-01-30T00:00:00.000Z').toLocaleDateString()

        expect(screen.getByText('Completed 1 Khatm')).toBeInTheDocument()
        expect(screen.getByText('Al-Faatiha')).toBeInTheDocument()
        expect(screen.getByText(`${doneStartDate} - ${doneEndDate}`)).toBeInTheDocument()
        expect(screen.getByText('29d')).toBeInTheDocument()
        expect(screen.queryByText('Completed')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /show all/i })).not.toBeInTheDocument()

        // Active Khatm has a 1-click Resume Reading link; completed Khatm does not
        const resumeLinks = screen.getAllByRole('link', { name: /resume reading/i })
        expect(resumeLinks).toHaveLength(1)
        expect(resumeLinks[0]).toHaveAttribute('href', '/read?khatmId=khatm-active&surah=2&ayah=142')

        // Card body still links to Khatm progress details
        expect(screen.getByRole('link', { name: /Al-Baqara/i })).toHaveAttribute('href', '/khatm/khatm-active')
        expect(screen.getByRole('link', { name: /Al-Faatiha/i })).toHaveAttribute('href', '/khatm/khatm-done')
    })

    it('pluralizes the completed Khatms title and renders slim cards with optional labels, date ranges, and durations', async () => {
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        fetchKhatmsMock.mockResolvedValue([
            {
                id: 'khatm-done-1',
                khatm_number: 1, // Al-Faatiha
                user_label: 'Ramadan 2025',
                status: 'completed',
                surah_number: 1,
                ayah_number: 1,
                created_at: '2025-03-01T12:00:00.000Z',
                started_at: '2025-03-01T12:00:00.000Z',
                last_read_at: '2025-03-30T12:00:00.000Z',
                completed_at: '2025-03-30T12:00:00.000Z',
            },
            {
                id: 'khatm-done-2',
                khatm_number: 2, // Al-Baqara
                user_label: null,
                status: 'completed',
                surah_number: 1,
                ayah_number: 1,
                created_at: '2025-04-01T12:00:00.000Z',
                started_at: '2025-04-02T12:00:00.000Z',
                last_read_at: '2025-05-15T12:00:00.000Z',
                completed_at: '2025-05-15T12:00:00.000Z',
            },
        ])

        renderHome()

        expect(await screen.findByText('Completed 2 Khatms')).toBeInTheDocument()
        expect(screen.getByText('(Ramadan 2025)')).toBeInTheDocument()
        expect(
            screen.getByText(
                `${new Date('2025-03-01T12:00:00.000Z').toLocaleDateString()} - ${new Date('2025-03-30T12:00:00.000Z').toLocaleDateString()}`
            )
        ).toBeInTheDocument()
        expect(screen.getByText('30d')).toBeInTheDocument()
        expect(
            screen.getByText(
                `${new Date('2025-04-02T12:00:00.000Z').toLocaleDateString()} - ${new Date('2025-05-15T12:00:00.000Z').toLocaleDateString()}`
            )
        ).toBeInTheDocument()
        expect(screen.getByText('44d')).toBeInTheDocument()
        expect(screen.queryByText('Completed')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /show all/i })).not.toBeInTheDocument()
    })

    it('collapses completed Khatms beyond the most recent 6 behind an expandable toggle', async () => {
        const user = userEvent.setup()
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }

        const eightCompleted = Array.from({ length: 8 }, (_, idx) => ({
            id: `khatm-done-${idx + 1}`,
            khatm_number: idx + 1,
            user_label: `Cycle ${idx + 1}`,
            status: 'completed',
            surah_number: 1,
            ayah_number: 1,
            created_at: `2025-0${idx + 1}-01T12:00:00.000Z`,
            started_at: `2025-0${idx + 1}-01T12:00:00.000Z`,
            last_read_at: `2025-0${idx + 1}-15T12:00:00.000Z`,
            completed_at: `2025-0${idx + 1}-15T12:00:00.000Z`,
        }))

        fetchKhatmsMock.mockResolvedValue(eightCompleted)

        renderHome()

        expect(await screen.findByText('Completed 8 Khatms')).toBeInTheDocument()

        // Only first 6 are visible initially
        expect(screen.getByText('(Cycle 1)')).toBeInTheDocument()
        expect(screen.getByText('(Cycle 6)')).toBeInTheDocument()
        expect(screen.queryByText('(Cycle 7)')).not.toBeInTheDocument()
        expect(screen.queryByText('(Cycle 8)')).not.toBeInTheDocument()

        const toggleButton = screen.getByRole('button', { name: /show all 8 completed/i })
        expect(toggleButton).toHaveAttribute('aria-expanded', 'false')

        // Expand -> all 8 visible
        await user.click(toggleButton)
        expect(screen.getByText('(Cycle 7)')).toBeInTheDocument()
        expect(screen.getByText('(Cycle 8)')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /show fewer/i })).toHaveAttribute('aria-expanded', 'true')

        // Collapse again -> back to 6 visible
        await user.click(screen.getByRole('button', { name: /show fewer/i }))
        expect(screen.queryByText('(Cycle 7)')).not.toBeInTheDocument()
        expect(screen.queryByText('(Cycle 8)')).not.toBeInTheDocument()
    })

    it('navigates straight to the reader when clicking Resume Reading on an active Khatm card', async () => {
        const user = userEvent.setup()
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        fetchKhatmsMock.mockResolvedValue([
            {
                id: 'khatm-active',
                khatm_number: 1,
                user_label: null,
                status: 'active',
                surah_number: 3,
                ayah_number: 10,
                created_at: '2026-03-01T00:00:00.000Z',
                started_at: '2026-03-01T00:00:00.000Z',
                last_read_at: '2026-03-10T00:00:00.000Z',
                completed_at: null,
            },
        ])

        renderHome()

        const resumeLink = await screen.findByRole('link', { name: /resume reading/i })
        expect(resumeLink).toHaveAttribute('href', '/read?khatmId=khatm-active&surah=3&ayah=10')

        await user.click(resumeLink)
        await waitFor(() => {
            expect(screen.getByText('Reader Destination')).toBeInTheDocument()
        })
    })

    it('creates a new Khatm with a trimmed label and navigates to its progress page', async () => {
        const user = userEvent.setup()
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        fetchKhatmsMock.mockResolvedValue([])
        createKhatmMock.mockResolvedValue({ id: 'new-khatm-99' })

        renderHome()

        await waitFor(() => {
            expect(screen.getByText('Start your first Khatm')).toBeInTheDocument()
            expect(screen.getByRole('button', { name: /start new khatm/i })).toBeInTheDocument()
        })

        await user.click(screen.getByRole('button', { name: /start new khatm/i }))
        await user.type(screen.getByPlaceholderText(/optional label/i), '  Daily Recitation  ')
        await user.click(screen.getByRole('button', { name: /start reading/i }))

        expect(createKhatmMock).toHaveBeenCalledWith('user-1', 'Daily Recitation')
        await waitFor(() => {
            expect(screen.getByText('Khatm Detail Destination')).toBeInTheDocument()
        })
    })

    it('displays target finish date and daily pace on active Khatm cards when set', async () => {
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        const target = new Date()
        target.setDate(target.getDate() + 9) // 10 inclusive days
        const targetStr = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`

        fetchKhatmsMock.mockResolvedValue([
            {
                id: 'khatm-goal',
                khatm_number: 1,
                user_label: 'Ramadan Goal',
                status: 'active',
                surah_number: 1,
                ayah_number: 1, // 604 remaining / 10 days = 60.4 p/day
                created_at: '2026-03-01T00:00:00.000Z',
                started_at: '2026-03-01T00:00:00.000Z',
                last_read_at: '2026-03-10T00:00:00.000Z',
                completed_at: null,
                target_completion_date: targetStr,
            },
        ])

        renderHome()

        expect(await screen.findByText(/Goal:/i)).toBeInTheDocument()
        expect(screen.getByText('60.4 p/day')).toBeInTheDocument()
    })
})
