import { QueryClient, type DefaultOptions } from '@tanstack/react-query'

export const createQueryClient = (overrides: DefaultOptions = {}): QueryClient =>
    new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 1000 * 60 * 2, // 2 minutes for instant back-navigation
                gcTime: 1000 * 60 * 30,
                retry: 1,
                refetchOnWindowFocus: true,
                ...overrides.queries,
            },
            mutations: {
                retry: false,
                ...overrides.mutations,
            },
        },
    })

export const queryClient = createQueryClient()
