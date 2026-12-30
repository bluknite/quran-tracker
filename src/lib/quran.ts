import quranMeta from '../data/quran-meta.json'
import pageMappingJson from '../data/page-verse-mapping.json'
import type {
    JuzInfo,
    JuzPageBounds,
    PageMapping,
    SurahMeta,
    SurahWithStartPage,
    VerseRef,
} from '../types/quran'

export const TOTAL_PAGES = 604
export const TOTAL_AYAHS = 6236
export const TOTAL_SURAHS = 114
export const TOTAL_JUZS = 30

const surahRefs: SurahMeta[] = quranMeta.data.surahs.references
const juzRefs: VerseRef[] = quranMeta.data.juzs.references
const pageMapping = pageMappingJson as Record<string, PageMapping>

/**
 * Looks up Surah metadata by 1-based Surah number (1–114).
 */
export const getSurahByNumber = (surahNumber: number | null | undefined): SurahMeta | null => {
    if (!surahNumber || surahNumber < 1 || surahNumber > surahRefs.length) return null
    return surahRefs[surahNumber - 1] || null
}

/**
 * Returns the Surah name assigned to a Khatm cycle, looping every 114 Khatms.
 */
export const getKhatmName = (khatmNumber: number): string => {
    const surahIndex = ((khatmNumber - 1) % TOTAL_SURAHS) + 1
    const surah = getSurahByNumber(surahIndex)
    return surah ? surah.englishName : `Khatm ${khatmNumber}`
}

/**
 * Returns total cumulative Ayahs completed strictly before (surahNumber, ayahNumber).
 */
export const getCompletedAyahsCount = (surahNumber: number, ayahNumber: number): number => {
    let total = 0
    for (let i = 0; i < surahNumber - 1 && i < surahRefs.length; i++) {
        total += surahRefs[i].numberOfAyahs
    }
    total += Math.max(0, ayahNumber - 1)
    return total
}

/**
 * Returns the 1-based Juz number (1–30) containing (surahNumber, ayahNumber).
 */
export const getJuzNumber = (surahNumber: number, ayahNumber: number): number => {
    let juz = 1
    for (let i = 0; i < juzRefs.length; i++) {
        const ref = juzRefs[i]
        if (
            surahNumber > ref.surah ||
            (surahNumber === ref.surah && ayahNumber >= ref.ayah)
        ) {
            juz = i + 1
        } else {
            break
        }
    }
    return juz
}

/**
 * Returns the 1-based Madani Mushaf page number (1–604) containing (surah, ayah).
 */
export const getPageNumber = (surah: number, ayah: number): number => {
    for (const [pageNumStr, data] of Object.entries(pageMapping)) {
        if (
            (surah > data.start.surah || (surah === data.start.surah && ayah >= data.start.ayah)) &&
            (surah < data.end.surah || (surah === data.end.surah && ayah <= data.end.ayah))
        ) {
            return parseInt(pageNumStr, 10)
        }
    }
    return 1
}

/**
 * Returns the start/end Surah & Ayah boundaries for a given page number (1–604).
 */
export const getPageMapping = (pageNumber: number | string): PageMapping | null => {
    return pageMapping[String(pageNumber)] || null
}

/**
 * Computes the starting page, ending page, and total pages for a 1-based Juz (1–30).
 */
export const getJuzPageBounds = (juzNumber: number): JuzPageBounds => {
    const activeRef = juzRefs[juzNumber - 1]
    if (!activeRef) {
        return { startPage: 1, endPage: TOTAL_PAGES, totalPages: TOTAL_PAGES }
    }

    const startPage = getPageNumber(activeRef.surah, activeRef.ayah)
    const nextRef = juzNumber < TOTAL_JUZS ? juzRefs[juzNumber] : null

    let endPage = TOTAL_PAGES
    if (nextRef) {
        const nextStartPage = getPageNumber(nextRef.surah, nextRef.ayah)
        const nextPageData = getPageMapping(nextStartPage)
        const isExactPageStart = Boolean(
            nextPageData &&
            nextRef.surah === nextPageData.start.surah &&
            nextRef.ayah === nextPageData.start.ayah
        )
        endPage = isExactPageStart ? nextStartPage - 1 : nextStartPage
    }

    return {
        startPage,
        endPage,
        totalPages: Math.max(1, endPage - startPage + 1),
    }
}

let cachedSurahs: SurahWithStartPage[] | null = null
/**
 * Returns all 114 Surahs enriched with their starting Madani Mushaf page number.
 */
export const getAllSurahs = (): SurahWithStartPage[] => {
    if (!cachedSurahs) {
        cachedSurahs = surahRefs.map((surah) => ({
            ...surah,
            startPage: getPageNumber(surah.number, 1),
        }))
    }
    return cachedSurahs
}

let cachedJuzs: JuzInfo[] | null = null
/**
 * Returns all 30 Juzs enriched with starting Surah metadata and page bounds.
 */
export const getAllJuzs = (): JuzInfo[] => {
    if (!cachedJuzs) {
        cachedJuzs = juzRefs.map((ref, idx) => {
            const number = idx + 1
            const bounds = getJuzPageBounds(number)
            const surah = getSurahByNumber(ref.surah)
            return {
                number,
                startSurah: ref.surah,
                startAyah: ref.ayah,
                surahEnglishName: surah?.englishName || `Surah ${ref.surah}`,
                surahArabicName: surah?.name || '',
                ...bounds,
            }
        })
    }
    return cachedJuzs
}
