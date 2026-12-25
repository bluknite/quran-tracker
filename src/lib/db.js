import { supabase } from './supabase'
import { getPageMapping } from './quran'
import { normalizeDateOnly } from './pacing'

const LOCAL_TARGET_DATES_KEY = 'quran_tracker_khatm_targets'

const readLocalTargetDates = () => {
    try {
        const raw = localStorage.getItem(LOCAL_TARGET_DATES_KEY)
        if (!raw) return {}
        const parsed = JSON.parse(raw)
        return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
        return {}
    }
}

const getLocalTargetDate = (khatmId) => {
    if (!khatmId) return null
    const map = readLocalTargetDates()
    return normalizeDateOnly(map[khatmId]) || null
}

const setLocalTargetDate = (khatmId, targetDate) => {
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

const resolveTargetCompletionDate = (row) => {
    if (!row) return null
    if (Object.prototype.hasOwnProperty.call(row, 'target_completion_date')) {
        return normalizeDateOnly(row.target_completion_date)
    }
    return getLocalTargetDate(row.id)
}

const isMissingTargetColumnError = (error) => {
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
 * @param {string} userId - The unique identifier of the user
 * @returns {Promise<Array<{ id: string, khatm_number: number, user_label: string, status: string, surah_number: number, ayah_number: number, created_at: string, completed_at: string, target_completion_date: string | null }>>}
 */
export const fetchKhatms = async (userId) => {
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
    const sortedKhatms = data.map(khatm => {
        let lastReadDate = khatm.created_at // Fallback
        let startReadDate = khatm.created_at // Fallback

        if (khatm.reading_history && khatm.reading_history.length > 0) {
            const timestamps = khatm.reading_history.map(entry => new Date(entry.read_at).getTime())
            lastReadDate = new Date(Math.max(...timestamps)).toISOString()
            startReadDate = new Date(Math.min(...timestamps)).toISOString()
        }

        // Remove the joined array so we don't bloat the frontend state
        delete khatm.reading_history

        return {
            ...khatm,
            last_read_at: lastReadDate,
            started_at: startReadDate,
            target_completion_date: resolveTargetCompletionDate(khatm),
        }
    })

    // Sort the final array by last_read_at descending
    sortedKhatms.sort((a, b) => new Date(b.last_read_at) - new Date(a.last_read_at))

    return sortedKhatms
}

/**
 * Creates a new Khatm for the user.
 * @param {string} userId - The unique identifier of the user
 * @param {string} [userLabel] - Optional user-specified descriptive name
 * @returns {Promise<{ id: string }>} Resulting Khatm object
 */
export const createKhatm = async (userId, userLabel = null) => {
    if (!userId) throw new Error("Missing userId")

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
            ayah_number: 1
        }])
        .select('id')
        .single()

    if (error) throw error
    return data
}

/**
 * Fetches a specific Khatm by ID.
 * @param {string} khatmId - The unique identifier of the Khatm
 */
export const getKhatm = async (khatmId) => {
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

    let startReadDate = data.created_at
    if (data.reading_history && data.reading_history.length > 0) {
        const timestamps = data.reading_history.map(entry => new Date(entry.read_at).getTime())
        startReadDate = new Date(Math.min(...timestamps)).toISOString()
    }
    delete data.reading_history
    data.started_at = startReadDate
    data.target_completion_date = resolveTargetCompletionDate(data)

    return data
}

/**
 * Updates the progress (bookmark) for a specific Khatm.
 * @param {string} khatmId - The unique identifier of the Khatm
 * @param {number} surahNumber - The current Surah number
 * @param {number} ayahNumber - The current Ayah number
 */
export const updateKhatmProgress = async (khatmId, surahNumber, ayahNumber) => {
    if (!khatmId) return

    const { error } = await supabase
        .from('khatms')
        .update({
            surah_number: surahNumber,
            ayah_number: ayahNumber
        })
        .eq('id', khatmId)

    if (error) {
        console.error('Error updating khatm progress:', error.message)
    }
}

/**
 * Updates the user_label for a specific Khatm.
 * @param {string} khatmId - The unique identifier of the Khatm
 * @param {string} newLabel - The new label to set
 */
export const updateKhatmLabel = async (khatmId, newLabel) => {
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
 * @param {string} khatmId - The unique identifier of the Khatm
 * @param {string | null} targetDate - Target finish date (YYYY-MM-DD) or null to clear
 * @returns {Promise<{ target_completion_date: string | null, persisted: 'remote' | 'local' }>}
 */
export const updateKhatmTargetDate = async (khatmId, targetDate) => {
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
 * @param {string} userId - The unique identifier of the user
 * @param {number} pageNumber - The page number read
 */
export const logPageRead = async (userId, khatmId, pageNumber) => {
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
 * @param {string} khatmId - The unique identifier of the Khatm
 * @returns {Promise<boolean>} Success status
 */
export const undoHighestReadPage = async (khatmId) => {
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

    const rowIdToDelete = highestRead[0].id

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
        nextBookmarkPage = Math.min(604, newHighestRead[0].page_number + 1)
    }

    // 4. Determine Surah/Ayah for the new bookmark
    const nextStart = getPageMapping(nextBookmarkPage).start

    // 5. Update the Khatm row backward and ensure it safely returns to active status
    const { error: updateErr } = await supabase
        .from('khatms')
        .update({
            surah_number: nextStart.surah,
            ayah_number: nextStart.ayah,
            status: 'active',
            completed_at: null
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
 * @param {string} userId - The unique identifier of the user
 * @returns {Promise<Array<{ page_number: number, read_at: string }>>}
 */
export const fetchReadingHistory = async (khatmId) => {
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

    return data || []
}

/**
 * Logs a range of page read events to the reading_history table in a single bulk insert.
 * @param {string} userId - The unique identifier of the user
 * @param {string} khatmId - The unique identifier of the Khatm
 * @param {number} startPage - The page to start logging from
 * @param {number} endPage - The page to end logging at
 */
export const logPageRangeRead = async (userId, khatmId, startPage, endPage) => {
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
        page_number: minPage + i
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
 * @param {string} userId - The unique identifier of the user
 * @param {string} khatmId - The unique identifier of the Khatm
 * @param {number} startPage - The page to start logging from
 * @param {number} endPage - The page to end logging at
 * @param {string} readAtDate - The ISO string representation of the date it was read
 */
export const logManualPageRangeRead = async (userId, khatmId, startPage, endPage, readAtDate) => {
    if (!userId || !khatmId || !startPage || !endPage || !readAtDate) return

    const minPage = Math.min(startPage, endPage)
    const maxPage = Math.max(startPage, endPage)

    // We allow larger ranges here since it's manual, but still cap it to prevent massive payloads (e.g. 604 for the whole Quran)
    const pageRangeCount = Math.min((maxPage - minPage) + 1, 604)

    const insertPayload = Array.from({ length: pageRangeCount }, (_, i) => ({
        user_id: userId,
        khatm_id: khatmId,
        page_number: minPage + i,
        read_at: readAtDate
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
 * @param {string} khatmId - The Khatm to complete
 */
export const finishKhatm = async (khatmId) => {
    if (!khatmId) return

    const { error } = await supabase
        .from('khatms')
        .update({
            status: 'completed',
            completed_at: new Date().toISOString()
        })
        .eq('id', khatmId)

    if (error) {
        console.error('Error finishing khatm:', error.message)
    }
}

/**
 * Deletes specific page entries from a Khatm's reading history and re-syncs
 * the Khatm bookmark to the page immediately following the new highest read page.
 * @param {string} khatmId - The unique identifier of the Khatm
 * @param {number[]} pageNumbers - Page numbers to remove from reading_history
 * @returns {Promise<{ surah_number: number, ayah_number: number }>} Updated bookmark position
 */
export const deleteReadingHistoryEntries = async (khatmId, pageNumbers) => {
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
        nextBookmarkPage = Math.min(604, newHighestRead[0].page_number + 1)
    }

    const nextStart = getPageMapping(nextBookmarkPage).start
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
