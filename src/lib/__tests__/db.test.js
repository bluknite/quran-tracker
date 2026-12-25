import { describe, it, expect, vi, beforeEach } from 'vitest'

const { fromMock } = vi.hoisted(() => ({
    fromMock: vi.fn(),
}))

vi.mock('../supabase', () => ({
    supabase: {
        from: fromMock,
    },
}))

import {
    fetchKhatms,
    createKhatm,
    getKhatm,
    updateKhatmProgress,
    updateKhatmLabel,
    updateKhatmTargetDate,
    logPageRead,
    undoHighestReadPage,
    fetchReadingHistory,
    logPageRangeRead,
    logManualPageRangeRead,
    finishKhatm,
    deleteReadingHistoryEntries,
} from '../db'
import pageMapping from '../../data/page-verse-mapping.json'

/**
 * Helper to create a chainable Supabase query builder mock that resolves to `result`.
 */
function createQueryBuilder(result) {
    const builder = {
        select: vi.fn(() => builder),
        insert: vi.fn(() => builder),
        update: vi.fn(() => builder),
        delete: vi.fn(() => builder),
        upsert: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        in: vi.fn(() => builder),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        single: vi.fn(() => Promise.resolve(result)),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    }
    return builder
}

describe('db service', () => {
    beforeEach(() => {
        fromMock.mockReset()
        vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    describe('fetchKhatms', () => {
        it('returns empty array when userId is missing', async () => {
            expect(await fetchKhatms(null)).toEqual([])
            expect(fromMock).not.toHaveBeenCalled()
        })

        it('derives started_at and last_read_at from reading_history, strips joined rows, and sorts newest first', async () => {
            const builder = createQueryBuilder({
                data: [
                    {
                        id: 'khatm-old',
                        khatm_number: 1,
                        created_at: '2026-01-10T00:00:00.000Z',
                        reading_history: [
                            { read_at: '2026-01-05T10:00:00.000Z' },
                            { read_at: '2026-01-12T10:00:00.000Z' },
                        ],
                    },
                    {
                        id: 'khatm-fresh',
                        khatm_number: 2,
                        created_at: '2026-02-01T00:00:00.000Z',
                        reading_history: [],
                    },
                    {
                        id: 'khatm-most-recent',
                        khatm_number: 3,
                        created_at: '2026-01-01T00:00:00.000Z',
                        reading_history: [
                            { read_at: '2026-02-20T08:00:00.000Z' },
                        ],
                    },
                ],
                error: null,
            })
            fromMock.mockReturnValue(builder)

            const result = await fetchKhatms('user-1')

            expect(fromMock).toHaveBeenCalledWith('khatms')
            expect(builder.eq).toHaveBeenCalledWith('user_id', 'user-1')
            expect(result.map((k) => k.id)).toEqual(['khatm-most-recent', 'khatm-fresh', 'khatm-old'])
            expect(result[2].started_at).toBe('2026-01-05T10:00:00.000Z')
            expect(result[2].last_read_at).toBe('2026-01-12T10:00:00.000Z')
            expect(result[1].started_at).toBe('2026-02-01T00:00:00.000Z')
            expect(result[1].last_read_at).toBe('2026-02-01T00:00:00.000Z')
            result.forEach((k) => expect(k.reading_history).toBeUndefined())
        })
    })

    describe('createKhatm', () => {
        it('throws when userId is missing', async () => {
            await expect(createKhatm('')).rejects.toThrow('Missing userId')
        })

        it('computes the next khatm_number and inserts an active Khatm starting at 1:1', async () => {
            const countBuilder = createQueryBuilder({ count: 2, error: null })
            const insertBuilder = createQueryBuilder({ data: { id: 'new-khatm-id' }, error: null })
            fromMock
                .mockReturnValueOnce(countBuilder)
                .mockReturnValueOnce(insertBuilder)

            const created = await createKhatm('user-1', 'Ramadan 2026')

            expect(created).toEqual({ id: 'new-khatm-id' })
            expect(insertBuilder.insert).toHaveBeenCalledWith([
                {
                    user_id: 'user-1',
                    khatm_number: 3,
                    user_label: 'Ramadan 2026',
                    status: 'active',
                    surah_number: 1,
                    ayah_number: 1,
                },
            ])
        })
    })

    describe('getKhatm', () => {
        it('extracts earliest reading_history timestamp as started_at', async () => {
            const builder = createQueryBuilder({
                data: {
                    id: 'khatm-1',
                    created_at: '2026-02-10T00:00:00.000Z',
                    reading_history: [
                        { read_at: '2026-02-12T00:00:00.000Z' },
                        { read_at: '2026-02-01T00:00:00.000Z' },
                    ],
                },
                error: null,
            })
            fromMock.mockReturnValue(builder)

            const khatm = await getKhatm('khatm-1')

            expect(khatm.started_at).toBe('2026-02-01T00:00:00.000Z')
            expect(khatm.reading_history).toBeUndefined()
        })

        it('returns null when khatm is not found (PGRST116)', async () => {
            const builder = createQueryBuilder({
                data: null,
                error: { code: 'PGRST116', message: 'No rows' },
            })
            fromMock.mockReturnValue(builder)

            expect(await getKhatm('missing-id')).toBeNull()
        })
    })

    describe('updateKhatmProgress and updateKhatmLabel', () => {
        it('updates surah_number and ayah_number on khatms', async () => {
            const builder = createQueryBuilder({ error: null })
            fromMock.mockReturnValue(builder)

            await updateKhatmProgress('khatm-1', 2, 142)

            expect(fromMock).toHaveBeenCalledWith('khatms')
            expect(builder.update).toHaveBeenCalledWith({ surah_number: 2, ayah_number: 142 })
            expect(builder.eq).toHaveBeenCalledWith('id', 'khatm-1')
        })

        it('updates user_label and throws on error', async () => {
            const errorBuilder = createQueryBuilder({ error: { message: 'Permission denied' } })
            fromMock.mockReturnValue(errorBuilder)

            await expect(updateKhatmLabel('khatm-1', 'New Label')).rejects.toEqual({
                message: 'Permission denied',
            })
        })
    })

    describe('logPageRead and fetchReadingHistory', () => {
        it('inserts a single reading_history entry', async () => {
            const builder = createQueryBuilder({ error: null })
            fromMock.mockReturnValue(builder)

            await logPageRead('user-1', 'khatm-1', 42)

            expect(fromMock).toHaveBeenCalledWith('reading_history')
            expect(builder.insert).toHaveBeenCalledWith([
                { user_id: 'user-1', khatm_id: 'khatm-1', page_number: 42 },
            ])
        })

        it('fetches reading history ordered by read_at desc then page_number desc', async () => {
            const rows = [
                { page_number: 5, read_at: '2026-02-20T12:00:00.000Z' },
                { page_number: 4, read_at: '2026-02-20T12:00:00.000Z' },
            ]
            const builder = createQueryBuilder({ data: rows, error: null })
            fromMock.mockReturnValue(builder)

            const history = await fetchReadingHistory('khatm-1')

            expect(history).toEqual(rows)
            expect(builder.order).toHaveBeenNthCalledWith(1, 'read_at', { ascending: false })
            expect(builder.order).toHaveBeenNthCalledWith(2, 'page_number', { ascending: false })
        })
    })

    describe('logPageRangeRead', () => {
        it('normalizes reversed bounds, caps at 150 pages, and upserts ignoring duplicates', async () => {
            const builder = createQueryBuilder({ error: null })
            fromMock.mockReturnValue(builder)

            await logPageRangeRead('user-1', 'khatm-1', 210, 10)

            expect(builder.upsert).toHaveBeenCalledTimes(1)
            const [payload, options] = builder.upsert.mock.calls[0]
            expect(payload).toHaveLength(150)
            expect(payload[0]).toEqual({ user_id: 'user-1', khatm_id: 'khatm-1', page_number: 10 })
            expect(payload[149]).toEqual({ user_id: 'user-1', khatm_id: 'khatm-1', page_number: 159 })
            expect(options).toEqual({ onConflict: 'khatm_id, page_number', ignoreDuplicates: true })
        })
    })

    describe('logManualPageRangeRead', () => {
        it('upserts manual range with custom read_at and overwrites duplicates', async () => {
            const builder = createQueryBuilder({ error: null })
            fromMock.mockReturnValue(builder)
            const readAt = '2026-02-15T12:00:00.000Z'

            await logManualPageRangeRead('user-1', 'khatm-1', 12, 10, readAt)

            const [payload, options] = builder.upsert.mock.calls[0]
            expect(payload).toEqual([
                { user_id: 'user-1', khatm_id: 'khatm-1', page_number: 10, read_at: readAt },
                { user_id: 'user-1', khatm_id: 'khatm-1', page_number: 11, read_at: readAt },
                { user_id: 'user-1', khatm_id: 'khatm-1', page_number: 12, read_at: readAt },
            ])
            expect(options).toEqual({ onConflict: 'khatm_id, page_number', ignoreDuplicates: false })
        })

        it('throws when Supabase returns an error', async () => {
            const builder = createQueryBuilder({ error: { message: 'DB error' } })
            fromMock.mockReturnValue(builder)

            await expect(
                logManualPageRangeRead('user-1', 'khatm-1', 1, 3, '2026-02-15T12:00:00.000Z')
            ).rejects.toEqual({ message: 'DB error' })
        })
    })

    describe('undoHighestReadPage', () => {
        it('returns false when no reading history exists', async () => {
            const highestBuilder = createQueryBuilder({ data: [], error: null })
            fromMock.mockReturnValueOnce(highestBuilder)

            expect(await undoHighestReadPage('khatm-1')).toBe(false)
            expect(fromMock).toHaveBeenCalledTimes(1)
        })

        it('deletes the highest page row, restores bookmark to next unread page, and reactivates khatm', async () => {
            const highestBuilder = createQueryBuilder({ data: [{ id: 'row-604', page_number: 604 }], error: null })
            const deleteBuilder = createQueryBuilder({ error: null })
            const newHighestBuilder = createQueryBuilder({ data: [{ page_number: 603 }], error: null })
            const updateBuilder = createQueryBuilder({ error: null })

            fromMock
                .mockReturnValueOnce(highestBuilder)
                .mockReturnValueOnce(deleteBuilder)
                .mockReturnValueOnce(newHighestBuilder)
                .mockReturnValueOnce(updateBuilder)

            const result = await undoHighestReadPage('khatm-1')

            expect(result).toBe(true)
            expect(deleteBuilder.delete).toHaveBeenCalled()
            expect(deleteBuilder.eq).toHaveBeenCalledWith('id', 'row-604')
            expect(updateBuilder.update).toHaveBeenCalledWith({
                surah_number: pageMapping['604'].start.surah,
                ayah_number: pageMapping['604'].start.ayah,
                status: 'active',
                completed_at: null,
            })
        })

        it('resets bookmark to Surah 1 Ayah 1 when undoing the final remaining logged page', async () => {
            const highestBuilder = createQueryBuilder({ data: [{ id: 'row-1', page_number: 1 }], error: null })
            const deleteBuilder = createQueryBuilder({ error: null })
            const newHighestBuilder = createQueryBuilder({ data: [], error: null })
            const updateBuilder = createQueryBuilder({ error: null })

            fromMock
                .mockReturnValueOnce(highestBuilder)
                .mockReturnValueOnce(deleteBuilder)
                .mockReturnValueOnce(newHighestBuilder)
                .mockReturnValueOnce(updateBuilder)

            const result = await undoHighestReadPage('khatm-1')

            expect(result).toBe(true)
            expect(updateBuilder.update).toHaveBeenCalledWith({
                surah_number: 1,
                ayah_number: 1,
                status: 'active',
                completed_at: null,
            })
        })
    })

    describe('finishKhatm', () => {
        it('marks khatm as completed with an ISO timestamp', async () => {
            const builder = createQueryBuilder({ error: null })
            fromMock.mockReturnValue(builder)

            await finishKhatm('khatm-1')

            expect(fromMock).toHaveBeenCalledWith('khatms')
            const updateArg = builder.update.mock.calls[0][0]
            expect(updateArg.status).toBe('completed')
            expect(Number.isNaN(Date.parse(updateArg.completed_at))).toBe(false)
            expect(builder.eq).toHaveBeenCalledWith('id', 'khatm-1')
        })
    })

    describe('deleteReadingHistoryEntries', () => {
        it('deletes specified pages and re-syncs bookmark to next unread page', async () => {
            const deleteBuilder = createQueryBuilder({ error: null })
            const highestBuilder = createQueryBuilder({ data: [{ page_number: 21 }], error: null })
            const updateBuilder = createQueryBuilder({ error: null })

            fromMock
                .mockReturnValueOnce(deleteBuilder)
                .mockReturnValueOnce(highestBuilder)
                .mockReturnValueOnce(updateBuilder)

            const bookmark = await deleteReadingHistoryEntries('khatm-1', [22, 23, 24])

            expect(deleteBuilder.delete).toHaveBeenCalled()
            expect(deleteBuilder.eq).toHaveBeenCalledWith('khatm_id', 'khatm-1')
            expect(deleteBuilder.in).toHaveBeenCalledWith('page_number', [22, 23, 24])
            expect(bookmark).toEqual({
                surah_number: pageMapping['22'].start.surah,
                ayah_number: pageMapping['22'].start.ayah,
            })
            expect(updateBuilder.update).toHaveBeenCalledWith(bookmark)
        })

        it('resets bookmark to 1:1 when all logged pages are deleted', async () => {
            const deleteBuilder = createQueryBuilder({ error: null })
            const highestBuilder = createQueryBuilder({ data: [], error: null })
            const updateBuilder = createQueryBuilder({ error: null })

            fromMock
                .mockReturnValueOnce(deleteBuilder)
                .mockReturnValueOnce(highestBuilder)
                .mockReturnValueOnce(updateBuilder)

            const bookmark = await deleteReadingHistoryEntries('khatm-1', [1, 2])
            expect(bookmark).toEqual({ surah_number: 1, ayah_number: 1 })
        })
    })

    describe('updateKhatmTargetDate and local fallback', () => {
        it('persists target_completion_date remotely when column exists', async () => {
            const builder = createQueryBuilder({ error: null })
            fromMock.mockReturnValue(builder)

            const res = await updateKhatmTargetDate('khatm-1', '2026-04-15')

            expect(res).toEqual({
                target_completion_date: '2026-04-15',
                persisted: 'remote',
            })
            expect(builder.update).toHaveBeenCalledWith({ target_completion_date: '2026-04-15' })
            expect(builder.eq).toHaveBeenCalledWith('id', 'khatm-1')
        })

        it('falls back to localStorage when Supabase lacks target_completion_date column and hydrates in getKhatm', async () => {
            const missingColBuilder = createQueryBuilder({
                error: { code: 'PGRST204', message: "Could not find the 'target_completion_date' column" },
            })
            fromMock.mockReturnValueOnce(missingColBuilder)

            const res = await updateKhatmTargetDate('khatm-local', '2026-04-20')
            expect(res).toEqual({
                target_completion_date: '2026-04-20',
                persisted: 'local',
            })

            // getKhatm row without DB column hydrates from localStorage
            const getBuilder = createQueryBuilder({
                data: {
                    id: 'khatm-local',
                    created_at: '2026-03-01T00:00:00.000Z',
                    reading_history: [],
                },
                error: null,
            })
            fromMock.mockReturnValueOnce(getBuilder)

            const hydrated = await getKhatm('khatm-local')
            expect(hydrated.target_completion_date).toBe('2026-04-20')

            // Clearing removes it from localStorage
            fromMock.mockReturnValueOnce(missingColBuilder)
            const cleared = await updateKhatmTargetDate('khatm-local', null)
            expect(cleared).toEqual({ target_completion_date: null, persisted: 'local' })
        })

        it('throws on non-schema database errors', async () => {
            const errorBuilder = createQueryBuilder({
                error: { code: '42501', message: 'Permission denied' },
            })
            fromMock.mockReturnValue(errorBuilder)

            await expect(updateKhatmTargetDate('khatm-1', '2026-04-15')).rejects.toEqual({
                code: '42501',
                message: 'Permission denied',
            })
        })
    })
})
