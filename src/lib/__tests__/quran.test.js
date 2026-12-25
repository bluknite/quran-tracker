import { describe, it, expect } from 'vitest'
import {
    TOTAL_PAGES,
    TOTAL_AYAHS,
    getSurahByNumber,
    getKhatmName,
    getCompletedAyahsCount,
    getJuzNumber,
    getPageNumber,
    getPageMapping,
    getJuzPageBounds,
    getAllSurahs,
    getAllJuzs,
} from '../quran'

describe('quran domain helpers', () => {
    it('looks up Surah metadata by 1-based number and returns null for out-of-range values', () => {
        expect(getSurahByNumber(1)).toMatchObject({ number: 1, englishName: 'Al-Faatiha', numberOfAyahs: 7 })
        expect(getSurahByNumber(114)).toMatchObject({ number: 114, englishName: 'An-Naas', numberOfAyahs: 6 })
        expect(getSurahByNumber(0)).toBeNull()
        expect(getSurahByNumber(115)).toBeNull()
    })

    it('maps Khatm numbers to Surah names and wraps every 114 cycles', () => {
        expect(getKhatmName(1)).toBe('Al-Faatiha')
        expect(getKhatmName(2)).toBe('Al-Baqara')
        expect(getKhatmName(114)).toBe('An-Naas')
        expect(getKhatmName(115)).toBe('Al-Faatiha')
    })

    it('calculates cumulative completed Ayahs strictly before current Surah/Ayah', () => {
        expect(getCompletedAyahsCount(1, 1)).toBe(0)
        expect(getCompletedAyahsCount(2, 1)).toBe(7)
        expect(getCompletedAyahsCount(2, 142)).toBe(148)
        expect(getCompletedAyahsCount(114, 7)).toBe(TOTAL_AYAHS)
    })

    it('determines the 1-based Juz number across boundaries', () => {
        expect(getJuzNumber(1, 1)).toBe(1)
        expect(getJuzNumber(2, 141)).toBe(1)
        expect(getJuzNumber(2, 142)).toBe(2)
        expect(getJuzNumber(78, 1)).toBe(30)
        expect(getJuzNumber(114, 6)).toBe(30)
    })

    it('maps Surah/Ayah to page numbers and retrieves page boundaries', () => {
        expect(getPageNumber(1, 1)).toBe(1)
        expect(getPageNumber(2, 142)).toBe(22)
        expect(getPageNumber(114, 6)).toBe(TOTAL_PAGES)
        expect(getPageNumber(999, 1)).toBe(1)

        expect(getPageMapping(1).start).toEqual({ surah: 1, ayah: 1 })
        expect(getPageMapping(604).end).toEqual({ surah: 114, ayah: 6 })
        expect(getPageMapping(999)).toBeNull()
    })

    it('computes start, end, and total pages for Juz boundaries', () => {
        expect(getJuzPageBounds(1)).toEqual({ startPage: 1, endPage: 21, totalPages: 21 })
        expect(getJuzPageBounds(2)).toEqual({ startPage: 22, endPage: 41, totalPages: 20 })
        expect(getJuzPageBounds(30)).toEqual({ startPage: 582, endPage: 604, totalPages: 23 })
    })

    it('returns all 114 Surahs and 30 Juzs with accurate startPage metadata', () => {
        const surahs = getAllSurahs()
        expect(surahs).toHaveLength(114)
        expect(surahs[0]).toMatchObject({ number: 1, englishName: 'Al-Faatiha', startPage: 1 })
        expect(surahs[17]).toMatchObject({ number: 18, englishName: 'Al-Kahf', startPage: 293 })
        expect(surahs[113]).toMatchObject({ number: 114, englishName: 'An-Naas', startPage: 604 })

        const juzs = getAllJuzs()
        expect(juzs).toHaveLength(30)
        expect(juzs[0]).toMatchObject({ number: 1, startSurah: 1, startAyah: 1, startPage: 1, endPage: 21 })
        expect(juzs[1]).toMatchObject({ number: 2, startSurah: 2, startAyah: 142, surahEnglishName: 'Al-Baqara', startPage: 22, endPage: 41 })
        expect(juzs[29]).toMatchObject({ number: 30, startSurah: 78, startAyah: 1, startPage: 582, endPage: 604 })
    })
})
