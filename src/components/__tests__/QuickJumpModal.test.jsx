import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QuickJumpModal } from '../QuickJumpModal'

function renderModal(overrides = {}) {
    const props = {
        currentPage: 22,
        currentSurahNumber: 2,
        currentJuz: 2,
        savedPage: 22,
        onSelectPage: vi.fn(),
        onClose: vi.fn(),
        ...overrides,
    }
    render(<QuickJumpModal {...props} />)
    return props
}

describe('QuickJumpModal', () => {
    it('filters Surahs by English name, translation, Arabic (without diacritics), and number, and jumps on click', async () => {
        const user = userEvent.setup()
        const { onSelectPage, onClose } = renderModal()

        const searchInput = screen.getByLabelText('Search Surahs')

        // Filter by Arabic without tashkeel
        await user.type(searchInput, 'الكهف')
        expect(screen.getByText('Al-Kahf')).toBeInTheDocument()
        expect(screen.queryByText('Al-Baqara')).not.toBeInTheDocument()

        // Filter by English translation
        await user.clear(searchInput)
        await user.type(searchInput, 'the opening')
        expect(screen.getByText('Al-Faatiha')).toBeInTheDocument()

        // Filter by Surah number and click to jump
        await user.clear(searchInput)
        await user.type(searchInput, '18')
        await user.click(screen.getByRole('button', { name: /Al-Kahf/i }))

        expect(onSelectPage).toHaveBeenCalledWith(293)
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('jumps on Enter when search narrows to a single Surah and shows empty state when none match', async () => {
        const user = userEvent.setup()
        const { onSelectPage, onClose } = renderModal()

        const searchInput = screen.getByLabelText('Search Surahs')
        await user.type(searchInput, 'not-a-surah-xyz')
        expect(screen.getByText(/No Surahs matching/i)).toBeInTheDocument()

        await user.clear(searchInput)
        await user.type(searchInput, 'Al-Kahf{Enter}')

        expect(onSelectPage).toHaveBeenCalledWith(293)
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('renders all 30 Juzs and jumps to the selected Juz start page', async () => {
        const user = userEvent.setup()
        const { onSelectPage, onClose } = renderModal()

        await user.click(screen.getByRole('tab', { name: 'Juz' }))

        expect(screen.getByRole('button', { name: /Juz 1\b/i })).toBeInTheDocument()
        const juz30Button = screen.getByRole('button', { name: /Juz 30\b/i })
        expect(juz30Button).toHaveTextContent('Pages 582–604')

        await user.click(juz30Button)
        expect(onSelectPage).toHaveBeenCalledWith(582)
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('validates Page input, displays live Surah/Juz preview, and supports jumping via Page tab & bookmark shortcut', async () => {
        const user = userEvent.setup()
        const { onSelectPage, onClose } = renderModal({ currentPage: 50, savedPage: 22 })

        await user.click(screen.getByRole('tab', { name: 'Page' }))

        const pageInput = screen.getByLabelText(/page number/i)
        const goButton = screen.getByRole('button', { name: /go to page/i })

        // Out-of-range disables submit and shows error
        await user.clear(pageInput)
        await user.type(pageInput, '700')
        expect(goButton).toBeDisabled()
        expect(screen.getByText(/enter a page number between 1 and 604/i)).toBeInTheDocument()

        // Valid page shows live Surah & Juz preview (Page 293 starts at Al-Israa 17:105 in Juz 15)
        await user.clear(pageInput)
        await user.type(pageInput, '293')
        expect(goButton).toBeEnabled()
        expect(screen.getByText('Al-Israa')).toBeInTheDocument()
        expect(screen.getByText(/Juz 15/i)).toBeInTheDocument()

        // Bookmark shortcut is shown when savedPage !== currentPage
        await user.click(screen.getByRole('button', { name: /bookmark \(p\. 22\)/i }))
        expect(onSelectPage).toHaveBeenCalledWith(22)
        expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes on Escape key and close button', async () => {
        const user = userEvent.setup()
        const { onClose } = renderModal()

        await user.keyboard('{Escape}')
        expect(onClose).toHaveBeenCalledTimes(1)

        await user.click(screen.getByRole('button', { name: /close quick jump/i }))
        expect(onClose).toHaveBeenCalledTimes(2)
    })
})
