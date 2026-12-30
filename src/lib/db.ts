import { supabase } from './supabase'
import { getPageMapping } from './quran'
import { normalizeDateOnly } from './pacing'
import type {
    BookmarkPosition,
    Khatm,
    ReadingHistoryRow,
    TargetDateUpdateResult,
} from '../types/quran'

const LOCAL_TARGET_DATES_KEY = 'quran_tracker_khatm_targets'

interface RawKhatmRow extends Omit<Khatm, 'started_at' | 'last_read_at' | 'target_completion_date'> {
    reading_history?: Array<{ read_at: string }>
    target_completion_date?: string | null
}

interface SupabaseLikeError {
    code?: string | null
    message?: string | null
}

const readLocalTargetDates = (): Record<string, string> => {
    try {
        const raw = localStorage.getItem(LOCAL_TARGET_DATES_KEY)
        if (!raw) return {}
        const parsed: unknown = JSON.parse(raw)
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
    } catch {
        return {}
    }
}

const getLocalTargetDate = (khatmId: string | null | undefined): string | null => {
    if (!khatmId) return null
    const map = readLocalTargetDates()
    return normalizeDateOnly(map[khatmId]) || null
}

const setLocalTargetDate = (khatmId: string | null | undefined, targetDate: string | null): void => {
    if (!khatmId) return
    try {
        const map = readLocalTargetDates()
        if (targetDate) {
            map[khatmId] = targetDate
        } else {
            delete map[khatmId]
        }
        localStorage.setItem(LOCAL_TARGET_DATES_KEY, JSON.stringify(map))
    } catch {
        // Ignore storage write errors in restricted browser environments
    }
}

const resolveTargetCompletionDate = (row: RawKhatmRow | null | undefined): string | null => {
    if (!row) return null
    if (Object.prototype.hasOwnProperty.call(row, 'target_completion_date')) {
        return normalizeDateOnly(row.target_completion_date)
    }
    return getLocalTargetDate(row.id)
}

const isMissingTargetColumnError = (error: SupabaseLikeError | null | undefined): boolean => {
    if (!error) return false
    const code = String(error.code || '')
    const message = String(error.message || '')
    return (
        code === 'PGRST204' ||
        code === '42703' ||
        /target_completion_date/i.test(message)
    )
}

/**
 * Fetches all Khatms for a given user.
 */
export const fetchKhatms = async (userId: string | null | undefined): Promise<Khatm[]> => {
    if (!userId) return []

    const { data, error } = await supabase
        .from('khatms')
        .select(`
            *,
            reading_history (read_at)
        `)
        .eq('user_id', userId)

    if (error) {
        console.error('Error fetching khatms:', error.message)
        return []
    }

    if (!data) return []

    // Map through the results to assign unified last_read_at and started_at dates
    const sortedKhatms: Khatm[] = (data as RawKhatmRow[]).map((khatm) => {
        let lastReadDate = khatm.created_at // Fallback
        let startReadDate = khatm.created_at // Fallback

        if (khatm.reading_history && khatm.reading_history.length > 0) {
            const timestamps = khatm.reading_history.map((entry) => new Date(entry.read_at).getTime())
            lastReadDate = new Date(Math.max(...timestamps)).toISOString()
            startReadDate = new Date(Math.min(...timestamps)).toISOString()
        }

        // Omit the joined array so we don't bloat the frontend state
        const { reading_history: _readingHistory, ...khatmFields } = khatm
        void _readingHistory

        return {
            ...khatmFields,
            last_read_at: lastReadDate,
            started_at: startReadDate,
            target_completion_date: resolveTargetCompletionDate(khatm),
        }
    })

    // Sort the final array by last_read_at descending
    sortedKhatms.sort(
        (a, b) =>
            new Date(b.last_read_at || b.created_at).getTime() -
            new Date(a.last_read_at || a.created_at).getTime()
    )

    return sortedKhatms
}

/**
 * Creates a new Khatm for the user.
 */
export const createKhatm = async (
    userId: string,
    userLabel: string | null = null
): Promise<{ id: string }> => {
    if (!userId) throw new Error('Missing userId')

    // Determine the next khatm_number for this user
    const { count, error: countError } = await supabase
        .from('khatms')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)

    if (countError) throw countError

    const nextKhatmNumber = (count || 0) + 1

    const { data, error } = await supabase
        .from('khatms')
        .insert([{
            user_id: userId,
            khatm_number: nextKhatmNumber,
            user_label: userLabel,
            status: 'active',
            surah_number: 1,
            ayah_number: 1,
        }])
        .select('id')
        .single()

    if (error) throw error
    return data as { id: string }
}

/**
 * Fetches a specific Khatm by ID.
 */
export const getKhatm = async (khatmId: string | null | undefined): Promise<Khatm | null> => {
    if (!khatmId) return null

    const { data, error } = await supabase
        .from('khatms')
        .select('*, reading_history (read_at)')
        .eq('id', khatmId)
        .single()

    if (error && error.code !== 'PGRST116') {
        console.error('Error fetching specific khatm:', error.message)
    }

    if (!data) return null

    const rawRow = data as RawKhatmRow
    let startReadDate = rawRow.created_at
    if (rawRow.reading_history && rawRow.reading_history.length > 0) {
        const timestamps = rawRow.reading_history.map((entry) => new Date(entry.read_at).getTime())
        startReadDate = new Date(Math.min(...timestamps)).toISOString()
    }

    const { reading_history: _readingHistory, ...khatmFields } = rawRow
    void _readingHistory

    return {
        ...khatmFields,
        started_at: startReadDate,
        target_completion_date: resolveTargetCompletionDate(rawRow),
    }
}

/**
 * Updates the progress (bookmark) for a specific Khatm.
 */
export const updateKhatmProgress = async (
    khatmId: string,
    surahNumber: number,
    ayahNumber: number
): Promise<void> => {
    if (!khatmId) return

    const { error } = await supabase
        .from('khatms')
        .update({
            surah_number: surahNumber,
            ayah_number: ayahNumber,
        })
        .eq('id', khatmId)

    if (error) {
        console.error('Error updating khatm progress:', error.message)
    }
}

/**
 * Updates the user_label for a specific Khatm.
 */
export const updateKhatmLabel = async (
    khatmId: string,
    newLabel: string | null
): Promise<void> => {
    if (!khatmId) return

    const { error } = await supabase
        .from('khatms')
        .update({ user_label: newLabel })
        .eq('id', khatmId)

    if (error) {
        console.error('Error updating khatm label:', error.message)
        throw error
    }
}

/**
 * Updates the optional target_completion_date (YYYY-MM-DD or null) for a specific Khatm.
 * Persists to Supabase when the column exists, and gracefully falls back to localStorage
 * if the database migration has not been applied yet.
 */
export const updateKhatmTargetDate = async (
    khatmId: string,
    targetDate: string | null
): Promise<TargetDateUpdateResult> => {
    if (!khatmId) return { target_completion_date: null, persisted: 'local' }

    const normalizedDate = targetDate ? normalizeDateOnly(targetDate) : null
    if (targetDate && !normalizedDate) {
        throw new Error('Invalid target completion date')
    }

    const { error } = await supabase
        .from('khatms')
        .update({ target_completion_date: normalizedDate })
        .eq('id', khatmId)

    if (error) {
        if (isMissingTargetColumnError(error)) {
            setLocalTargetDate(khatmId, normalizedDate)
            return { target_completion_date: normalizedDate, persisted: 'local' }
        }
        console.error('Error updating khatm target date:', error.message)
        throw error
    }

    setLocalTargetDate(khatmId, normalizedDate)
    return { target_completion_date: normalizedDate, persisted: 'remote' }
}

/**
 * Logs a specific page read event to the reading_history table.
 * Used for generating the contribution histogram.
 */
export const logPageRead = async (
    userId: string,
    khatmId: string,
    pageNumber: number
): Promise<void> => {
    if (!userId || !khatmId || !pageNumber) return

    const { error } = await supabase
        .from('reading_history')
        .insert([{ user_id: userId, khatm_id: khatmId, page_number: pageNumber }]) // read_at defaults to now()

    if (error) {
        console.error('Error logging page read:', error.message)
    }
}

/**
 * Removes the numerically highest page logged for a specific Khatm
 * and safely decrements the active bookmark to the start of the next page.
 * Reverts completion status if the user undoes page 604.
 */
export const undoHighestReadPage = async (khatmId: string): Promise<boolean> => {
    if (!khatmId) return false

    // 1. Find the highest page number logged
    const { data: highestRead, error: fetchErr } = await supabase
        .from('reading_history')
        .select('id, page_number')
        .eq('khatm_id', khatmId)
        .order('page_number', { ascending: false })
        .limit(1)

    if (fetchErr) {
        console.error('Error fetching highest page to undo:', fetchErr.message)
        return false
    }

    if (!highestRead || highestRead.length === 0) {
        return false // Nothing to undo
    }

    const rowIdToDelete = (highestRead[0] as { id: string; page_number: number }).id

    // 2. Delete it exactly by its unique row ID
    const { error: deleteErr } = await supabase
        .from('reading_history')
        .delete()
        .eq('id', rowIdToDelete)

    if (deleteErr) {
        console.error('Error deleting highest page:', deleteErr.message)
        return false
    }

    // 3. Find the NEW highest page number (if any) remaining
    const { data: newHighestRead, error: fetchNewErr } = await supabase
        .from('reading_history')
        .select('page_number')
        .eq('khatm_id', khatmId)
        .order('page_number', { ascending: false })
        .limit(1)

    if (fetchNewErr) {
        console.error('Error fetching new highest page after undo:', fetchNewErr.message)
        return false
    }

    let nextBookmarkPage = 1 // Default to start of Quran if history is entirely empty now
    if (newHighestRead && newHighestRead.length > 0) {
        nextBookmarkPage = Math.min(604, (newHighestRead[0] as { page_number: number }).page_number + 1)
    }

    // 4. Determine Surah/Ayah for the new bookmark
    const nextStart = getPageMapping(nextBookmarkPage)?.start ?? { surah: 1, ayah: 1 }

    // 5. Update the Khatm row backward and ensure it safely returns to active status
    const { error: updateErr } = await supabase
        .from('khatms')
        .update({
            surah_number: nextStart.surah,
            ayah_number: nextStart.ayah,
            status: 'active',
            completed_at: null,
        })
        .eq('id', khatmId)

    if (updateErr) {
        console.error('Error restoring khatm bookmark after undo:', updateErr.message)
        return false
    }

    return true
}

/**
 * Fetches the user's reading history ledger.
 * Returns an array of objects containing read_at timestamps and page_numbers.
 */
export const fetchReadingHistory = async (
    khatmId: string | null | undefined
): Promise<ReadingHistoryRow[]> => {
    if (!khatmId) return []

    const { data, error } = await supabase
        .from('reading_history')
        .select('page_number, read_at')
        .eq('khatm_id', khatmId)
        .order('read_at', { ascending: false })
        .order('page_number', { ascending: false })

    if (error) {
        console.error('Error fetching reading history:', error.message)
        return []
    }

    return (data as ReadingHistoryRow[] | null) || []
}

/**
 * Logs a range of page read events to the reading_history table in a single bulk insert.
 */
export const logPageRangeRead = async (
    userId: string,
    khatmId: string,
    startPage: number,
    endPage: number
): Promise<void> => {
    if (!userId || !khatmId || !startPage || !endPage) return

    const minPage = Math.min(startPage, endPage)
    const maxPage = Math.max(startPage, endPage)

    // Ensure we don't accidentally try to insert 600 pages at once if the user jumps around wildly
    // We limit the array size to realistic reading session counts (e.g. max 100 pages mapped)
    const pageRangeCount = Math.min((maxPage - minPage) + 1, 150)

    // Create an array of row objects
    const insertPayload = Array.from({ length: pageRangeCount }, (_, i) => ({
        user_id: userId,
        khatm_id: khatmId,
        page_number: minPage + i,
    }))

    const { error } = await supabase
        .from('reading_history')
        .upsert(insertPayload, { onConflict: 'khatm_id, page_number', ignoreDuplicates: true })

    if (error) {
        console.error('Error logging page range:', error.message)
    }
}

/**
 * Manually logs a range of page read events with a specific past date.
 * If the page was already logged, this updates its timestamp to the new manual date.
 */
export const logManualPageRangeRead = async (
    userId: string,
    khatmId: string,
    startPage: number,
    endPage: number,
    readAtDate: string
): Promise<void> => {
    if (!userId || !khatmId || !startPage || !endPage || !readAtDate) return

    const minPage = Math.min(startPage, endPage)
    const maxPage = Math.max(startPage, endPage)

    // We allow larger ranges here since it's manual, but still cap it to prevent massive payloads (e.g. 604 for the whole Quran)
    const pageRangeCount = Math.min((maxPage - minPage) + 1, 604)

    const insertPayload = Array.from({ length: pageRangeCount }, (_, i) => ({
        user_id: userId,
        khatm_id: khatmId,
        page_number: minPage + i,
        read_at: readAtDate,
    }))

    const { error } = await supabase
        .from('reading_history')
        .upsert(insertPayload, { onConflict: 'khatm_id, page_number', ignoreDuplicates: false })

    if (error) {
        console.error('Error logging manual page range:', error.message)
        throw error
    }
}

/**
 * Marks a Khatm as completed and records the finish timestamp.
 */
export const finishKhatm = async (khatmId: string): Promise<void> => {
    if (!khatmId) return

    const { error } = await supabase
        .from('khatms')
        .update({
            status: 'completed',
            completed_at: new Date().toISOString(),
        })
        .eq('id', khatmId)

    if (error) {
        console.error('Error finishing khatm:', error.message)
    }
}

/**
 * Deletes specific page entries from a Khatm's reading history and re-syncs
 * the Khatm bookmark to the page immediately following the new highest read page.
 */
export const deleteReadingHistoryEntries = async (
    khatmId: string,
    pageNumbers: number[]
): Promise<BookmarkPosition> => {
    if (!khatmId || !pageNumbers || pageNumbers.length === 0) {
        throw new Error('Missing khatmId or pageNumbers')
    }

    const { error: deleteErr } = await supabase
        .from('reading_history')
        .delete()
        .eq('khatm_id', khatmId)
        .in('page_number', pageNumbers)

    if (deleteErr) {
        console.error('Error deleting reading history entries:', deleteErr.message)
        throw deleteErr
    }

    const { data: newHighestRead, error: fetchErr } = await supabase
        .from('reading_history')
        .select('page_number')
        .eq('khatm_id', khatmId)
        .order('page_number', { ascending: false })
        .limit(1)

    if (fetchErr) {
        console.error('Error fetching new highest page after delete:', fetchErr.message)
        throw fetchErr
    }

    let nextBookmarkPage = 1
    if (newHighestRead && newHighestRead.length > 0) {
        nextBookmarkPage = Math.min(604, (newHighestRead[0] as { page_number: number }).page_number + 1)
    }

    const nextStart = getPageMapping(nextBookmarkPage)?.start ?? { surah: 1, ayah: 1 }
    const { error: updateErr } = await supabase
        .from('khatms')
        .update({
            surah_number: nextStart.surah,
            ayah_number: nextStart.ayah,
        })
        .eq('id', khatmId)

    if (updateErr) {
        console.error('Error syncing khatm bookmark after delete:', updateErr.message)
        throw updateErr
    }

    return {
        surah_number: nextStart.surah,
        ayah_number: nextStart.ayah,
    }
}
