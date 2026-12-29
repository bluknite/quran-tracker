import { QueryClientProvider } from '@tanstack/react-query'
import { createQueryClient } from '../lib/queryClient'

// eslint-disable-next-line react-refresh/only-export-components
export const createTestQueryClient = () =>
    createQueryClient({
        queries: {
            retry: false,
            gcTime: Infinity,
        },
        mutations: {
            retry: false,
        },
    })

export const TestQueryProvider = ({ client, children }) => {
    const queryClient = client || createTestQueryClient()
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
