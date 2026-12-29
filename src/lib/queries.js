import { queryOptions } from '@tanstack/react-query'
import { fetchKhatms, getKhatm, fetchReadingHistory } from './db'

export const queryKeys = {
    khatms: (userId) => ['khatms', userId],
    khatm: (khatmId) => ['khatm', khatmId],
    readingHistory: (khatmId) => ['readingHistory', khatmId],
}

export const khatmsQueryOptions = (userId) =>
    queryOptions({
        queryKey: queryKeys.khatms(userId),
        queryFn: () => fetchKhatms(userId),
    })

export const khatmQueryOptions = (khatmId) =>
    queryOptions({
        queryKey: queryKeys.khatm(khatmId),
        queryFn: () => getKhatm(khatmId),
    })

export const readingHistoryQueryOptions = (khatmId) =>
    queryOptions({
        queryKey: queryKeys.readingHistory(khatmId),
        queryFn: () => fetchReadingHistory(khatmId),
    })

export const invalidateKhatmCaches = (queryClient, { userId, khatmId, includeHistory = false } = {}) => {
    const tasks = []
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
