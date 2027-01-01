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

    it('folds Debug Forecasts under Advanced settings, persists toggles, and supports sign out', async () => {
        const user = userEvent.setup()
        mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
        renderNavbar('/')

        await user.click(screen.getByRole('button', { name: /^settings$/i }))

        // Advanced settings starts folded by default
        const advancedToggle = screen.getByRole('button', { name: /advanced settings/i })
        expect(advancedToggle).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByText('Show Debug Forecasts')).not.toBeInTheDocument()

        // Expand Advanced settings and toggle debug forecasts switch
        await user.click(advancedToggle)
        expect(advancedToggle).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByText('Show Debug Forecasts')).toBeInTheDocument()

        const debugSwitch = screen.getByRole('switch', { name: /show debug forecasts/i })
        expect(debugSwitch).toHaveAttribute('aria-checked', 'false')
        await user.click(debugSwitch)
        expect(debugSwitch).toHaveAttribute('aria-checked', 'true')
        expect(JSON.parse(localStorage.getItem('quran_tracker_show_debug'))).toBe(true)

        // Closing and reopening Settings starts Advanced settings folded again
        await user.click(screen.getByRole('button', { name: /close settings/i }))
        await user.click(screen.getByRole('button', { name: /^settings$/i }))
        expect(screen.getByRole('button', { name: /advanced settings/i })).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByText('Show Debug Forecasts')).not.toBeInTheDocument()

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

    it('switches App Theme between Light, Dark, and System and updates the root dark class', async () => {
        const user = userEvent.setup()
        let systemDark = false
        const listeners = new Set()

        const originalMatchMedia = window.matchMedia
        window.matchMedia = vi.fn().mockImplementation((query) => ({
            matches: query === '(prefers-color-scheme: dark)' ? systemDark : false,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn((_, cb) => listeners.add(cb)),
            removeEventListener: vi.fn((_, cb) => listeners.delete(cb)),
            dispatchEvent: vi.fn(),
        }))

        try {
            mockAuthState.user = { id: 'user-1', email: 'reader@example.com' }
            renderNavbar('/')

            await user.click(screen.getByRole('button', { name: /settings/i }))

            // Defaults to System (currently light)
            expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true')
            expect(document.documentElement.classList.contains('dark')).toBe(false)

            // Switch explicitly to Dark
            await user.click(screen.getByRole('button', { name: 'Dark' }))
            expect(localStorage.getItem('quran_tracker_theme')).toBe('dark')
            expect(document.documentElement.classList.contains('dark')).toBe(true)
            expect(document.documentElement.style.colorScheme).toBe('dark')

            // Switch explicitly to Light
            await user.click(screen.getByRole('button', { name: 'Light' }))
            expect(localStorage.getItem('quran_tracker_theme')).toBe('light')
            expect(document.documentElement.classList.contains('dark')).toBe(false)
            expect(document.documentElement.style.colorScheme).toBe('light')

            // Switch back to System and simulate OS toggling to dark mode
            await user.click(screen.getByRole('button', { name: 'System' }))
            expect(localStorage.getItem('quran_tracker_theme')).toBe('system')
            systemDark = true
            listeners.forEach((cb) => cb({ matches: true }))
            expect(document.documentElement.classList.contains('dark')).toBe(true)
        } finally {
            window.matchMedia = originalMatchMedia
        }
    })

    it('allows unauthenticated guests to open Settings and switch App Theme without showing Sign Out', async () => {
        const user = userEvent.setup()
        mockAuthState.user = null
        renderNavbar('/')

        await user.click(screen.getByRole('button', { name: /settings/i }))
        expect(screen.getByText('App Theme')).toBeInTheDocument()
        expect(screen.queryByText('Show Debug Forecasts')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: 'Dark' }))
        expect(document.documentElement.classList.contains('dark')).toBe(true)
        expect(localStorage.getItem('quran_tracker_theme')).toBe('dark')

        const versionFooter = screen.getByTestId('app-version')
        expect(versionFooter).toHaveTextContent(/Build.*·\s*[0-9a-f]{7}|dev/i)
        expect(versionFooter).toHaveTextContent(/\d{4}-\d{2}-\d{2}/)
    })

    it('shows the Swipe to Turn Pages toggle in Settings only on touch devices and persists selection', async () => {
        const user = userEvent.setup()

        // Non-touch desktop: toggle is hidden
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 })
        const { unmount } = renderNavbar('/')
        await user.click(screen.getByRole('button', { name: /settings/i }))
        expect(screen.queryByRole('switch', { name: /swipe to turn pages/i })).not.toBeInTheDocument()
        unmount()

        // Touch device: toggle is visible and persists quran_swipe_enabled
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 1 })
        try {
            renderNavbar('/')
            await user.click(screen.getByRole('button', { name: /settings/i }))

            const swipeSwitch = screen.getByRole('switch', { name: /swipe to turn pages/i })
            expect(swipeSwitch).toHaveAttribute('aria-checked', 'false')

            await user.click(swipeSwitch)
            expect(swipeSwitch).toHaveAttribute('aria-checked', 'true')
            expect(localStorage.getItem('quran_swipe_enabled')).toBe('true')

            await user.click(swipeSwitch)
            expect(swipeSwitch).toHaveAttribute('aria-checked', 'false')
            expect(localStorage.getItem('quran_swipe_enabled')).toBe('false')
        } finally {
            Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 })
        }
    })
})
