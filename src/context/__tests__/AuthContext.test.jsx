import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const {
    getSessionMock,
    onAuthStateChangeMock,
    signInWithOAuthMock,
    signOutMock,
    unsubscribeMock,
} = vi.hoisted(() => ({
    getSessionMock: vi.fn(),
    onAuthStateChangeMock: vi.fn(),
    signInWithOAuthMock: vi.fn(),
    signOutMock: vi.fn(),
    unsubscribeMock: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({
    supabase: {
        auth: {
            getSession: getSessionMock,
            onAuthStateChange: onAuthStateChangeMock,
            signInWithOAuth: signInWithOAuthMock,
            signOut: signOutMock,
        },
    },
}))

import { AuthProvider, useAuth } from '../AuthContext'

function AuthConsumer() {
    const { user, signInWithGoogle, signOut } = useAuth()
    return (
        <div>
            <div data-testid="user-email">{user ? user.email : 'anonymous'}</div>
            <button onClick={signInWithGoogle}>Login</button>
            <button onClick={signOut}>Logout</button>
        </div>
    )
}

describe('AuthContext', () => {
    let authCallback

    beforeEach(() => {
        authCallback = null
        getSessionMock.mockReset().mockResolvedValue({ data: { session: null } })
        unsubscribeMock.mockReset()
        onAuthStateChangeMock.mockReset().mockImplementation((cb) => {
            authCallback = cb
            return { data: { subscription: { unsubscribe: unsubscribeMock } } }
        })
        signInWithOAuthMock.mockReset().mockResolvedValue({ error: null })
        signOutMock.mockReset().mockResolvedValue({ error: null })
    })

    it('hydrates initial session, reacts to auth state changes, and unsubscribes on unmount', async () => {
        getSessionMock.mockResolvedValueOnce({
            data: { session: { user: { id: 'u1', email: 'initial@example.com' } } },
        })

        const { unmount } = render(
            <AuthProvider>
                <AuthConsumer />
            </AuthProvider>
        )

        await waitFor(() => {
            expect(screen.getByTestId('user-email')).toHaveTextContent('initial@example.com')
        })

        act(() => {
            authCallback('SIGNED_OUT', null)
        })
        expect(screen.getByTestId('user-email')).toHaveTextContent('anonymous')

        unmount()
        expect(unsubscribeMock).toHaveBeenCalledTimes(1)
    })

    it('invokes Google OAuth with the normalized BASE_URL redirect path and signs out', async () => {
        const user = userEvent.setup()
        vi.stubEnv('BASE_URL', '/quran-tracker/')

        try {
            render(
                <AuthProvider>
                    <AuthConsumer />
                </AuthProvider>
            )

            await waitFor(() => {
                expect(screen.getByTestId('user-email')).toHaveTextContent('anonymous')
            })

            await user.click(screen.getByRole('button', { name: 'Login' }))
            expect(signInWithOAuthMock).toHaveBeenCalledWith({
                provider: 'google',
                options: {
                    redirectTo: `${window.location.origin}/quran-tracker/`,
                },
            })

            await user.click(screen.getByRole('button', { name: 'Logout' }))
            expect(signOutMock).toHaveBeenCalledTimes(1)
        } finally {
            vi.unstubAllEnvs()
        }
    })
})
