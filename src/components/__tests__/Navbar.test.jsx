import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { SettingsProvider } from '../../context/SettingsContext'
import { Navbar } from '../Navbar'

const mockAuthState = {
    user: null,
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
}

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => mockAuthState,
}))

function renderNavbar(initialEntry = '/') {
    return render(
        <MemoryRouter initialEntries={[initialEntry]}>
            <SettingsProvider>
                <Navbar />
            </SettingsProvider>
        </MemoryRouter>
    )
}

describe('Navbar', () => {
    beforeEach(() => {
        mockAuthState.user = null
        mockAuthState.signInWithGoogle = vi.fn()
        mockAuthState.signOut = vi.fn()
    })

    it('shows Sign In button for unauthenticated users and triggers Google OAuth', async () => {
        const user = userEvent.setup()
        renderNavbar('/')

        expect(screen.getByText('Quran Tracker')).toBeInTheDocument()
        const signInButton = screen.getByRole('button', { name: /sign in with google/i })
        await user.click(signInButton)

        expect(mockAuthState.signInWithGoogle).toHaveBeenCalledTimes(1)
    })

    it('lets authenticated users toggle Debug Forecasts (persisted) and sign out', async () => {
        const user = userEvent.setup()
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        renderNavbar('/')

        await user.click(screen.getByRole('button', { name: /settings/i }))
        expect(screen.getByText('Show Debug Forecasts')).toBeInTheDocument()

        // Toggle debug forecasts switch
        const settingsMenu = screen.getByText('Show Debug Forecasts').closest('div').parentElement
        const toggleButton = settingsMenu.querySelector('button')
        await user.click(toggleButton)
        expect(JSON.parse(localStorage.getItem('quran_tracker_show_debug'))).toBe(true)

        // Switch reader appearance to Night and verify persistence
        await user.click(screen.getByRole('button', { name: 'Night' }))
        expect(localStorage.getItem('quran_tracker_reader_theme')).toBe('night')

        await user.click(screen.getByRole('button', { name: /sign out/i }))
        expect(mockAuthState.signOut).toHaveBeenCalledTimes(1)
    })

    it('links back to the active Khatm dashboard when on the /read route', () => {
        mockAuthState.user = { id: 'user-1' }
        renderNavbar('/read?khatmId=khatm-42&surah=2&ayah=1')

        expect(screen.queryByText('Quran Tracker')).not.toBeInTheDocument()
        const backLink = screen.getByRole('link')
        expect(backLink).toHaveAttribute('href', '/khatm/khatm-42')
    })
})
