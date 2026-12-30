export interface SurahMeta {
    number: number
    name: string
    englishName: string
    englishNameTranslation: string
    numberOfAyahs: number
    revelationType: string
}

export interface SurahWithStartPage extends SurahMeta {
    startPage: number
}

export interface VerseRef {
    surah: number
    ayah: number
}

export interface PageMapping {
    start: VerseRef
    end: VerseRef
}

export interface JuzPageBounds {
    startPage: number
    endPage: number
    totalPages: number
}

export interface JuzInfo extends JuzPageBounds {
    number: number
    startSurah: number
    startAyah: number
    surahEnglishName: string
    surahArabicName: string
}

export type KhatmStatus = 'active' | 'completed'

export interface Khatm {
    id: string
    user_id?: string
    khatm_number: number
    user_label: string | null
    status: KhatmStatus | (string & {})
    surah_number: number
    ayah_number: number
    created_at: string
    started_at: string
    last_read_at?: string
    completed_at: string | null
    target_completion_date: string | null
}

export interface ReadingHistoryRow {
    page_number: number
    read_at: string
}

export interface TargetDateUpdateResult {
    target_completion_date: string | null
    persisted: 'remote' | 'local'
}

export interface BookmarkPosition {
    surah_number: number
    ayah_number: number
}

export type TargetPacingStatus = 'planned' | 'completed' | 'overdue' | 'on-track' | 'close' | 'behind'

export interface TargetPacing {
    targetDate: string
    formattedTargetDate: string | null
    pagesRemaining: number
    daysLeft: number
    daysOverdue: number
    isPastDue: boolean
    isToday: boolean
    requiredPagesPerDay: number | null
    requiredPagesLabel: string | null
    status: TargetPacingStatus
    paceGap: number | null
    paceGapLabel: string | null
}

export type CompletedTargetOutcome = 'on-time' | 'early' | 'late'

export interface CompletedTargetSummary {
    targetDate: string
    formattedTargetDate: string | null
    diffDays: number
    outcome: CompletedTargetOutcome
}

export type AppTheme = 'light' | 'dark' | 'system'
export type ReaderTheme = 'paper' | 'sepia' | 'night'
