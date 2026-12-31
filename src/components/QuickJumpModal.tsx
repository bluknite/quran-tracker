import { useState, useMemo, useEffect, type FormEvent, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import {
    TOTAL_PAGES,
    getAllSurahs,
    getAllJuzs,
    getPageMapping,
    getSurahByNumber,
    getJuzNumber,
} from '../lib/quran'

type QuickJumpTab = 'surah' | 'juz' | 'page'

const TABS: ReadonlyArray<{ id: QuickJumpTab; label: string }> = [
    { id: 'surah', label: 'Surah' },
    { id: 'juz', label: 'Juz' },
    { id: 'page', label: 'Page' },
]

const normalizeLatin = (str: string): string => str.toLowerCase().replace(/[-'\s]+/g, '')

const normalizeArabic = (str: string): string =>
    str
        .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
        .replace(/[إأآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .trim()

export interface QuickJumpModalProps {
    currentPage: number
    currentSurahNumber?: number | null
    currentJuz: number
    savedPage?: number | null
    onSelectPage: (pageNumber: number) => void
    onClose: () => void
}

export const QuickJumpModal = ({
    currentPage,
    currentSurahNumber,
    currentJuz,
    savedPage,
    onSelectPage,
    onClose,
}: QuickJumpModalProps) => {
    const [activeTab, setActiveTab] = useState<QuickJumpTab>('surah')
    const [surahQuery, setSurahQuery] = useState('')
    const [pageInput, setPageInput] = useState(String(currentPage))

    const allSurahs = useMemo(() => getAllSurahs(), [])
    const allJuzs = useMemo(() => getAllJuzs(), [])

    useEffect(() => {
        const handleKeyDown = (e: globalThis.KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose()
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [onClose])

    const filteredSurahs = useMemo(() => {
        const raw = surahQuery.trim()
        if (!raw) return allSurahs

        const normLatin = normalizeLatin(raw)
        const normArabic = normalizeArabic(raw)

        return allSurahs.filter((surah) => {
            if (String(surah.number) === raw || String(surah.number).startsWith(raw)) {
                return true
            }
            if (normalizeLatin(surah.englishName).includes(normLatin)) {
                return true
            }
            if (normalizeLatin(surah.englishNameTranslation || '').includes(normLatin)) {
                return true
            }
            if (normArabic && normalizeArabic(surah.name || '').includes(normArabic)) {
                return true
            }
            return false
        })
    }, [allSurahs, surahQuery])

    const parsedPage = useMemo(() => {
        const trimmed = pageInput.trim()
        if (!/^\d+$/.test(trimmed)) return null
        const num = parseInt(trimmed, 10)
        if (num < 1 || num > TOTAL_PAGES) return null
        return num
    }, [pageInput])

    const pagePreview = useMemo(() => {
        if (!parsedPage) return null
        const mapping = getPageMapping(parsedPage)
        if (!mapping) return null
        const surah = getSurahByNumber(mapping.start.surah)
        const juz = getJuzNumber(mapping.start.surah, mapping.start.ayah)
        return {
            page: parsedPage,
            surahName: surah?.englishName || `Surah ${mapping.start.surah}`,
            surahArabic: surah?.name || '',
            surahNumber: mapping.start.surah,
            ayahNumber: mapping.start.ayah,
            juz,
        }
    }, [parsedPage])

    const jumpTo = (pageNumber: number) => {
        onSelectPage(pageNumber)
        onClose()
    }

    const handlePageSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        if (parsedPage) {
            jumpTo(parsedPage)
        }
    }

    const handleSurahSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && filteredSurahs.length === 1) {
            e.preventDefault()
            jumpTo(filteredSurahs[0].startPage)
        }
    }

    return (
        <div
            className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm sm:p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-jump-title"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose()
            }}
        >
            <div className="w-full sm:max-w-lg max-h-[82vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-left pb-[env(safe-area-inset-bottom)] sm:pb-0 animate-modal-in">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
                    <div>
                        <h2
                            id="quick-jump-title"
                            className="text-base font-bold text-slate-900 dark:text-slate-100"
                        >
                            Jump to Location
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Currently on Page {currentPage} · Juz {currentJuz}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close quick jump"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                        <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                </div>

                {/* Tabs */}
                <div
                    role="tablist"
                    aria-label="Jump navigation mode"
                    className="grid grid-cols-3 gap-1 p-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 shrink-0"
                >
                    {TABS.map((tab) => {
                        const isSelected = activeTab === tab.id
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={isSelected}
                                onClick={() => setActiveTab(tab.id)}
                                className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                                    isSelected
                                        ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                }`}
                            >
                                {tab.label}
                            </button>
                        )
                    })}
                </div>

                {/* Tab Panels */}
                {activeTab === 'surah' && (
                    <div className="flex flex-col min-h-0 flex-1">
                        <div className="p-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                            <input
                                type="search"
                                value={surahQuery}
                                onChange={(e) => setSurahQuery(e.target.value)}
                                onKeyDown={handleSurahSearchKeyDown}
                                placeholder="Search Surah by name, Arabic, or number..."
                                aria-label="Search Surahs"
                                autoFocus
                                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                        </div>

                        <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-slate-100 dark:divide-slate-800/70">
                            {filteredSurahs.length === 0 ? (
                                <div className="py-10 text-center text-sm text-slate-400 dark:text-slate-500">
                                    No Surahs matching &ldquo;{surahQuery.trim()}&rdquo;
                                </div>
                            ) : (
                                filteredSurahs.map((surah) => {
                                    const isCurrent = surah.number === currentSurahNumber
                                    return (
                                        <button
                                            key={surah.number}
                                            type="button"
                                            onClick={() => jumpTo(surah.startPage)}
                                            className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                                                isCurrent
                                                    ? 'bg-emerald-50/70 dark:bg-emerald-500/10'
                                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                            }`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <span
                                                    className={`w-8 h-8 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                                                        isCurrent
                                                            ? 'bg-emerald-500 text-white'
                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                                    }`}
                                                >
                                                    {surah.number}
                                                </span>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                                                        {surah.englishName}
                                                    </div>
                                                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                        {surah.englishNameTranslation} · {surah.numberOfAyahs} Ayahs
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex flex-col items-end shrink-0">
                                                <span className="text-sm font-arabic text-emerald-700 dark:text-emerald-400" dir="rtl">
                                                    {surah.name}
                                                </span>
                                                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                                                    p. {surah.startPage}
                                                </span>
                                            </div>
                                        </button>
                                    )
                                })
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'juz' && (
                    <div className="flex-1 overflow-y-auto custom-scrollbar p-4">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            {allJuzs.map((juz) => {
                                const isCurrent = juz.number === currentJuz
                                return (
                                    <button
                                        key={juz.number}
                                        type="button"
                                        aria-label={`Juz ${juz.number}, ${juz.surahEnglishName} ${juz.startSurah}:${juz.startAyah}, page ${juz.startPage}`}
                                        onClick={() => jumpTo(juz.startPage)}
                                        className={`p-3 rounded-xl border text-left transition-all ${
                                            isCurrent
                                                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10'
                                                : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500/50 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-1">
                                            <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                                                Juz {juz.number}
                                            </span>
                                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                                p. {juz.startPage}
                                            </span>
                                        </div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">
                                            {juz.surahEnglishName} {juz.startSurah}:{juz.startAyah}
                                        </div>
                                        <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                                            Pages {juz.startPage}–{juz.endPage}
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                )}

                {activeTab === 'page' && (
                    <form onSubmit={handlePageSubmit} className="p-5 flex flex-col gap-4">
                        <div>
                            <label
                                htmlFor="quick-jump-page-input"
                                className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2"
                            >
                                Page Number (1–{TOTAL_PAGES})
                            </label>
                            <div className="flex gap-2">
                                <input
                                    id="quick-jump-page-input"
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={TOTAL_PAGES}
                                    value={pageInput}
                                    onChange={(e) => setPageInput(e.target.value)}
                                    autoFocus
                                    className="flex-1 px-4 py-2.5 text-base font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                                <button
                                    type="submit"
                                    disabled={!parsedPage}
                                    className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-500 hover:bg-emerald-600 transition disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    Go to Page
                                </button>
                            </div>
                        </div>

                        {pagePreview ? (
                            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 px-4 py-3 flex items-center justify-between gap-2">
                                <div className="text-xs text-slate-600 dark:text-slate-300">
                                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                                        {pagePreview.surahName}
                                    </span>{' '}
                                    ({pagePreview.surahNumber}:{pagePreview.ayahNumber}) · Juz {pagePreview.juz}
                                </div>
                                <span className="text-sm font-arabic text-emerald-600 dark:text-emerald-400 shrink-0" dir="rtl">
                                    {pagePreview.surahArabic}
                                </span>
                            </div>
                        ) : (
                            <p className="text-xs text-red-500 dark:text-red-400">
                                Enter a page number between 1 and {TOTAL_PAGES}.
                            </p>
                        )}

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                                Quick Shortcuts
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {savedPage && savedPage !== currentPage && (
                                    <button
                                        type="button"
                                        onClick={() => jumpTo(savedPage)}
                                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20 transition-colors"
                                    >
                                        Bookmark (p. {savedPage})
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => jumpTo(1)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
                                >
                                    Start (p. 1)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => jumpTo(293)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
                                >
                                    Al-Kahf (p. 293)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => jumpTo(TOTAL_PAGES)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
                                >
                                    End (p. {TOTAL_PAGES})
                                </button>
                            </div>
                        </div>
                    </form>
                )}
            </div>
        </div>
    )
}
