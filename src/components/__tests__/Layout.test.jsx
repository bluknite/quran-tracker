import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { SettingsProvider } from '../../context/SettingsContext'
import { Layout } from '../Layout'

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({
        user: null,
        signInWithGoogle: vi.fn(),
        signOut: vi.fn(),
    }),
}))

function renderLayout() {
    return render(
        <MemoryRouter initialEntries={['/']}>
            <SettingsProvider>
                <Routes>
                    <Route element={<Layout />}>
                        <Route path="/" element={<div>Child Route</div>} />
                    </Route>
                </Routes>
            </SettingsProvider>
        </MemoryRouter>
    )
}

describe('Layout offline indicator', () => {
    afterEach(() => {
        Object.defineProperty(navigator, 'onLine', {
            configurable: true,
            value: true,
        })
    })

    it('hides the offline banner when online and toggles it on offline/online browser events', () => {
        Object.defineProperty(navigator, 'onLine', {
            configurable: true,
            value: true,
        })

        renderLayout()

        expect(screen.getByText('Child Route')).toBeInTheDocument()
        expect(screen.queryByText(/cached mushaf pages remain readable/i)).not.toBeInTheDocument()

        act(() => {
            window.dispatchEvent(new Event('offline'))
        })
        expect(screen.getByRole('status')).toHaveTextContent(/cached mushaf pages remain readable/i)

        act(() => {
            window.dispatchEvent(new Event('online'))
        })
        expect(screen.queryByText(/cached mushaf pages remain readable/i)).not.toBeInTheDocument()
    })
})
