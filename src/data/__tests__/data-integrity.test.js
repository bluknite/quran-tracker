import { describe, it, expect } from 'vitest'
import quranMeta from '../quran-meta.json'
import pageMapping from '../page-verse-mapping.json'
import juzEndPages from '../juz-end-pages.json'

describe('Quran static data integrity', () => {
    const surahs = quranMeta.data.surahs.references
    const juzs = quranMeta.data.juzs.references

    it('contains metadata for all 114 Surahs and 30 Juzs totaling 6236 Ayahs', () => {
        expect(surahs).toHaveLength(114)
        expect(juzs).toHaveLength(30)

        const totalAyahs = surahs.reduce((sum, s) => sum + s.numberOfAyahs, 0)
        expect(totalAyahs).toBe(6236)
        expect(surahs[0]).toMatchObject({ number: 1, numberOfAyahs: 7 })
        expect(surahs[113]).toMatchObject({ number: 114, numberOfAyahs: 6 })
    })

    it('maps every page from 1 to 604 continuously with valid Surah/Ayah boundaries', () => {
        const pageNumbers = Object.keys(pageMapping).map(Number).sort((a, b) => a - b)
        expect(pageNumbers).toHaveLength(604)
        expect(pageNumbers[0]).toBe(1)
        expect(pageNumbers[603]).toBe(604)

        expect(pageMapping['1'].start).toEqual({ surah: 1, ayah: 1 })
        expect(pageMapping['604'].end).toEqual({ surah: 114, ayah: 6 })

        const toLinearVerse = ({ surah, ayah }) => {
            let index = 0
            for (let i = 0; i < surah - 1; i++) {
                index += surahs[i].numberOfAyahs
            }
            return index + ayah
        }

        let prevEnd = 0
        for (let p = 1; p <= 604; p++) {
            const entry = pageMapping[String(p)]
            expect(entry).toBeDefined()

            const startSurah = surahs[entry.start.surah - 1]
            const endSurah = surahs[entry.end.surah - 1]
            expect(startSurah).toBeDefined()
            expect(endSurah).toBeDefined()
            expect(entry.start.ayah).toBeGreaterThanOrEqual(1)
            expect(entry.start.ayah).toBeLessThanOrEqual(startSurah.numberOfAyahs)
            expect(entry.end.ayah).toBeGreaterThanOrEqual(1)
            expect(entry.end.ayah).toBeLessThanOrEqual(endSurah.numberOfAyahs)

            const startIdx = toLinearVerse(entry.start)
            const endIdx = toLinearVerse(entry.end)
            expect(startIdx).toBe(prevEnd + 1)
            expect(endIdx).toBeGreaterThanOrEqual(startIdx)
            prevEnd = endIdx
        }

        expect(prevEnd).toBe(6236)
    })

    it('defines 30 strictly increasing Juz terminal pages ending on page 604', () => {
        expect(juzEndPages).toHaveLength(30)
        expect(juzEndPages[29]).toBe(604)

        for (let i = 0; i < juzEndPages.length; i++) {
            expect(juzEndPages[i]).toBeGreaterThanOrEqual(1)
            expect(juzEndPages[i]).toBeLessThanOrEqual(604)
            if (i > 0) {
                expect(juzEndPages[i]).toBeGreaterThan(juzEndPages[i - 1])
            }
        }
    })
})
