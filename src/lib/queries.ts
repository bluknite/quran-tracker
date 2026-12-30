import { queryOptions, type QueryClient } from '@tanstack/react-query'
import { fetchKhatms, getKhatm, fetchReadingHistory } from './db'

export const queryKeys = {
    khatms: (userId: string | null | undefined) => ['khatms', userId] as const,
    khatm: (khatmId: string | null | undefined) => ['khatm', khatmId] as const,
    readingHistory: (khatmId: string | null | undefined) => ['readingHistory', khatmId] as const,
}

export const khatmsQueryOptions = (userId: string | null | undefined) =>
    queryOptions({
        queryKey: queryKeys.khatms(userId),
        queryFn: () => fetchKhatms(userId),
    })

export const khatmQueryOptions = (khatmId: string | null | undefined) =>
    queryOptions({
        queryKey: queryKeys.khatm(khatmId),
        queryFn: () => getKhatm(khatmId),
    })

export const readingHistoryQueryOptions = (khatmId: string | null | undefined) =>
    queryOptions({
        queryKey: queryKeys.readingHistory(khatmId),
        queryFn: () => fetchReadingHistory(khatmId),
    })

export interface InvalidateKhatmCachesOptions {
    userId?: string | null
    khatmId?: string | null
    includeHistory?: boolean
}

export const invalidateKhatmCaches = (
    queryClient: QueryClient,
    { userId, khatmId, includeHistory = false }: InvalidateKhatmCachesOptions = {}
): Promise<void[]> => {
    const tasks: Promise<void>[] = []
    if (userId) {
        tasks.push(queryClient.invalidateQueries({ queryKey: queryKeys.khatms(userId) }))
    }
    if (khatmId) {
        tasks.push(queryClient.invalidateQueries({ queryKey: queryKeys.khatm(khatmId) }))
    }
    if (includeHistory && khatmId) {
        tasks.push(queryClient.invalidateQueries({ queryKey: queryKeys.readingHistory(khatmId) }))
    }
    return Promise.all(tasks)
}
