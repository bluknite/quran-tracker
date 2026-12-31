import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, Link, Outlet, useLocation } from 'react-router-dom'
import { Reader } from '../Reader'
import { SettingsProvider } from '../../context/SettingsContext'
import { TestQueryProvider } from '../../test/queryTestUtils'
import pageMapping from '../../data/page-verse-mapping.json'

const mockAuthState = {
    user: { id: 'user-1' },
}

const {
    updateKhatmProgressMock,
    logPageRangeReadMock,
    finishKhatmMock,
    fetchReadingHistoryMock,
    undoHighestReadPageMock,
} = vi.hoisted(() => ({
    updateKhatmProgressMock: vi.fn(),
    logPageRangeReadMock: vi.fn(),
    finishKhatmMock: vi.fn(),
    fetchReadingHistoryMock: vi.fn(),
    undoHighestReadPageMock: vi.fn(),
}))

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => mockAuthState,
}))

vi.mock('../../lib/db', () => ({
    updateKhatmProgress: updateKhatmProgressMock,
    logPageRangeRead: logPageRangeReadMock,
    finishKhatm: finishKhatmMock,
    fetchReadingHistory: fetchReadingHistoryMock,
    undoHighestReadPage: undoHighestReadPageMock,
}))

function TestShell() {
    const location = useLocation()
    return (
        <>
            <div data-testid="location-probe">{`${location.pathname}${location.search}`}</div>
            <Link to="/khatm/khatm-1">Back to Khatm</Link>
            <Outlet />
        </>
    )
}

function renderReader(initialUrl = '/read?khatmId=khatm-1&surah=2&ayah=142', queryClient) {
    const router = createMemoryRouter(
        [
            {
                path: '/',
                element: <TestShell />,
                children: [
                    { path: 'read', element: <Reader /> },
                    { path: 'khatm/:id', element: <div>Khatm Summary Destination</div> },
                ],
            },
        ],
        { initialEntries: [initialUrl] }
    )
    return render(
        <TestQueryProvider client={queryClient}>
            <SettingsProvider>
                <RouterProvider router={router} />
            </SettingsProvider>
        </TestQueryProvider>
    )
}

describe('Reader page', () => {
    let portalEl

    beforeEach(() => {
        portalEl = document.createElement('div')
        portalEl.id = 'navbar-center-portal'
        document.body.appendChild(portalEl)

        mockAuthState.user = { id: 'user-1' }
        updateKhatmProgressMock.mockReset().mockResolvedValue()
        logPageRangeReadMock.mockReset().mockResolvedValue()
        finishKhatmMock.mockReset().mockResolvedValue()
        fetchReadingHistoryMock.mockReset().mockResolvedValue([])
        undoHighestReadPageMock.mockReset().mockResolvedValue(true)
    })

    afterEach(() => {
        portalEl?.remove()
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 })
    })

    const jumpToPageViaModal = async (user, pageNum) => {
        await user.click(screen.getByRole('button', { name: /jump to surah, juz, or page/i }))
        await user.click(screen.getByRole('tab', { name: 'Page' }))
        const pageInput = screen.getByLabelText(/page number/i)
        await user.clear(pageInput)
        await user.type(pageInput, String(pageNum))
        await user.click(screen.getByRole('button', { name: /go to page/i }))
    }

    it('loads the correct page image and portaled Surah/Juz header and supports Quick-Jump navigation', async () => {
        const user = userEvent.setup()
        // Surah 2:142 starts on Page 22 (Juz 2)
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142')

        const pageImg = screen.getByRole('img', { name: 'Quran Page 22' })
        expect(pageImg).toHaveAttribute('src', expect.stringContaining('/quran-pages/page_022.jpg'))
        expect(screen.getByText('Al-Baqara')).toBeInTheDocument()

        const jumpTrigger = screen.getByRole('button', { name: /jump to surah, juz, or page/i })
        expect(jumpTrigger).toHaveTextContent(/Page 22.*Juz 2/)

        // Next increments page; Prev decrements page
        await user.click(screen.getByRole('button', { name: /next/i }))
        expect(screen.getByRole('img', { name: 'Quran Page 23' })).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: /prev →/i }))
        expect(screen.getByRole('img', { name: 'Quran Page 22' })).toBeInTheDocument()

        // Jump to Surah Al-Kahf via Quick-Jump Surah search -> Page 293
        await user.click(jumpTrigger)
        await user.type(screen.getByLabelText('Search Surahs'), 'Kahf')
        await user.click(screen.getByRole('button', { name: /Al-Kahf/i }))
        expect(screen.getByRole('img', { name: 'Quran Page 293' })).toBeInTheDocument()

        // Jump to Page 1 via Quick-Jump Page tab disables Prev
        await jumpToPageViaModal(user, 1)
        expect(screen.getByRole('img', { name: 'Quran Page 1' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /prev →/i })).toBeDisabled()
    })

    it('shows exact unsaved page count, saves bookmark, and logs only newly completed pages preceding the current page', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

        // Initially disabled on starting page
        const initialButton = screen.getByRole('button', { name: /flip page to save/i })
        expect(initialButton).toBeDisabled()

        // Going backwards shows Previously Read (disabled)
        await user.click(screen.getByRole('button', { name: /prev →/i })) // Page 21
        expect(screen.getByRole('button', { name: /previously read/i })).toBeDisabled()

        // Advance 1 page past start -> singular "Save 1 Page"
        await jumpToPageViaModal(user, 23)
        expect(screen.getByRole('button', { name: 'Save 1 Page' })).toBeEnabled()

        // Advance forward to Page 25 (having read 22, 23, 24) -> plural "Save 3 Pages"
        await jumpToPageViaModal(user, 25)
        const saveButton = screen.getByRole('button', { name: 'Save 3 Pages' })
        expect(saveButton).toBeEnabled()

        await user.click(saveButton)

        await waitFor(() => {
            expect(updateKhatmProgressMock).toHaveBeenCalledWith(
                'khatm-1',
                pageMapping['25'].start.surah,
                pageMapping['25'].start.ayah
            )
        })
        await waitFor(() => {
            expect(screen.getByTestId('location-probe')).toHaveTextContent(
                `/read?khatmId=khatm-1&surah=${pageMapping['25'].start.surah}&ayah=${pageMapping['25'].start.ayah}`
            )
        })
        expect(logPageRangeReadMock).toHaveBeenCalledWith('user-1', 'khatm-1', 22, 24)
    })

    it('blocks in-app navigation when unsaved pages exist and supports Stay, Leave Without Saving, and Save & Leave', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

        // Flip forward to Page 25 (3 unsaved pages: 22-24)
        await jumpToPageViaModal(user, 25)

        // Attempt to leave -> blocked with confirmation dialog
        await user.click(screen.getByRole('link', { name: 'Back to Khatm' }))
        const dialog = screen.getByRole('dialog')
        expect(dialog).toHaveTextContent(/Unsaved Reading Progress/i)
        expect(dialog).toHaveTextContent(/3 unsaved pages/i)
        expect(dialog).toHaveTextContent(/pages 22–24/i)

        // Stay & Keep Reading keeps user on /read
        await user.click(screen.getByRole('button', { name: /stay & keep reading/i }))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Quran Page 25' })).toBeInTheDocument()

        // Trigger again and save & leave
        await user.click(screen.getByRole('link', { name: 'Back to Khatm' }))
        await user.click(screen.getByRole('button', { name: /save 3 pages & leave/i }))

        await waitFor(() => {
            expect(screen.getByText('Khatm Summary Destination')).toBeInTheDocument()
        })
        expect(updateKhatmProgressMock).toHaveBeenCalledWith(
            'khatm-1',
            pageMapping['25'].start.surah,
            pageMapping['25'].start.ayah
        )
        expect(logPageRangeReadMock).toHaveBeenCalledWith('user-1', 'khatm-1', 22, 24)
    })

    it('allows leaving without saving when user confirms discard, and does not block when no unsaved pages exist', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

        await user.click(screen.getByRole('button', { name: /next/i })) // Page 23 (1 unsaved page)
        await user.click(screen.getByRole('link', { name: 'Back to Khatm' }))

        expect(screen.getByRole('dialog')).toHaveTextContent(/1 unsaved page \(page 22\)/i)
        await user.click(screen.getByRole('button', { name: /leave without saving/i }))

        await waitFor(() => {
            expect(screen.getByText('Khatm Summary Destination')).toBeInTheDocument()
        })
        expect(updateKhatmProgressMock).not.toHaveBeenCalled()
        expect(logPageRangeReadMock).not.toHaveBeenCalled()
    })

    it('attaches beforeunload warning only while there is unsaved progress', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

        // No unsaved pages yet -> beforeunload should not be prevented
        const initialEvent = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(initialEvent)
        expect(initialEvent.defaultPrevented).toBe(false)

        // Flip forward -> beforeunload should be prevented
        await user.click(screen.getByRole('button', { name: /next/i })) // Page 23
        const unsavedEvent = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(unsavedEvent)
        expect(unsavedEvent.defaultPrevented).toBe(true)

        // Save progress -> beforeunload should no longer be prevented
        await user.click(screen.getByRole('button', { name: 'Save 1 Page' }))
        await waitFor(() => {
            expect(logPageRangeReadMock).toHaveBeenCalledWith('user-1', 'khatm-1', 22, 22)
        })
        const afterSaveEvent = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(afterSaveEvent)
        expect(afterSaveEvent.defaultPrevented).toBe(false)
    })

    it('shows Undo Read Page when viewing the highest logged page and undoes it', async () => {
        const user = userEvent.setup()
        fetchReadingHistoryMock
            .mockResolvedValueOnce([{ page_number: 21, read_at: '2026-03-10T10:00:00.000Z' }])
            .mockResolvedValueOnce([{ page_number: 20, read_at: '2026-03-10T09:00:00.000Z' }])

        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Starts at Page 22

        // Navigate back to highest logged page (21)
        await user.click(screen.getByRole('button', { name: /prev →/i }))

        const undoButton = await screen.findByRole('button', { name: /undo read page/i })
        await user.click(undoButton)

        await waitFor(() => {
            expect(undoHighestReadPageMock).toHaveBeenCalledWith('khatm-1')
        })
        // After undo, highest page is now 20, so Page 21 is no longer the undoable edge
        await waitFor(() => {
            expect(screen.queryByRole('button', { name: /undo read page/i })).not.toBeInTheDocument()
        })
    })

    it('prompts for confirmation before completing Khatm on page 604, supports Cancel, and completes cleanly on Confirm', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=109&ayah=1') // Page 603

        await user.click(screen.getByRole('button', { name: /next/i })) // Page 604
        expect(screen.getByRole('button', { name: /next/i })).toBeDisabled()

        const finishButton = screen.getByRole('button', { name: /finish khatm/i })
        await user.click(finishButton)

        // Confirmation dialog appears showing final pages summary
        const dialog = screen.getByRole('dialog')
        expect(dialog).toHaveTextContent(/Complete This Khatm\?/i)
        expect(dialog).toHaveTextContent(/pages 603–604 \(2 pages\)/i)
        expect(finishKhatmMock).not.toHaveBeenCalled()

        // Cancel dismisses without completing
        await user.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(finishKhatmMock).not.toHaveBeenCalled()
        expect(logPageRangeReadMock).not.toHaveBeenCalled()

        // Re-open and confirm completion
        await user.click(finishButton)
        await user.click(screen.getByRole('button', { name: /yes, complete khatm/i }))

        await waitFor(() => {
            expect(finishKhatmMock).toHaveBeenCalledWith('khatm-1')
        })
        expect(logPageRangeReadMock).toHaveBeenCalledWith('user-1', 'khatm-1', 603, 604)
        expect(updateKhatmProgressMock).toHaveBeenCalledWith('khatm-1', 1, 1)
        await waitFor(() => {
            expect(screen.getByText('Khatm Summary Destination')).toBeInTheDocument()
        })
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('supports anonymous reading mode without saving progress or blocking navigation', async () => {
        const user = userEvent.setup()
        mockAuthState.user = null
        renderReader('/read')

        expect(screen.getByText(/just reciting/i)).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Quran Page 1' })).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: /next/i }))
        expect(screen.getByRole('img', { name: 'Quran Page 2' })).toBeInTheDocument()

        // Leaving in anonymous mode should not trigger the leave guard
        await user.click(screen.getByRole('link', { name: 'Back to Khatm' }))
        await waitFor(() => {
            expect(screen.getByText('Khatm Summary Destination')).toBeInTheDocument()
        })
        expect(updateKhatmProgressMock).not.toHaveBeenCalled()
        expect(logPageRangeReadMock).not.toHaveBeenCalled()
    })

    it('enables RTL touch swipe navigation on touch devices when toggled on', async () => {
        const user = userEvent.setup()
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 1 })

        renderReader('/read?khatmId=khatm-1&surah=2&ayah=1') // Page 2

        const scrollRegion = screen.getByRole('img', { name: 'Quran Page 2' }).parentElement

        // Swipe right while disabled does nothing
        fireEvent.touchStart(scrollRegion, { targetTouches: [{ clientX: 50 }] })
        fireEvent.touchMove(scrollRegion, { targetTouches: [{ clientX: 200 }] })
        fireEvent.touchEnd(scrollRegion)
        expect(screen.getByRole('img', { name: 'Quran Page 2' })).toBeInTheDocument()

        // Open compact display options popover and enable swipe toggle
        await user.click(screen.getByRole('button', { name: /reader display options/i }))
        const toggle = screen.getByRole('checkbox')
        await user.click(toggle)
        expect(localStorage.getItem('quran_swipe_enabled')).toBe('true')

        // Swipe right (deltaX < -50) -> Next page (Page 3)
        fireEvent.touchStart(scrollRegion, { targetTouches: [{ clientX: 50 }] })
        fireEvent.touchMove(scrollRegion, { targetTouches: [{ clientX: 200 }] })
        fireEvent.touchEnd(scrollRegion)
        expect(screen.getByRole('img', { name: 'Quran Page 3' })).toBeInTheDocument()

        // Swipe left (deltaX > 50) -> Prev page (Page 2)
        fireEvent.touchStart(scrollRegion, { targetTouches: [{ clientX: 200 }] })
        fireEvent.touchMove(scrollRegion, { targetTouches: [{ clientX: 50 }] })
        fireEvent.touchEnd(scrollRegion)
        expect(screen.getByRole('img', { name: 'Quran Page 2' })).toBeInTheDocument()
    })

    it('switches reader appearance via compact display options popover, persists selection, and closes on Escape/outside click', async () => {
        const user = userEvent.setup()
        const { container } = renderReader('/read?khatmId=khatm-1&surah=2&ayah=1')

        const root = container.querySelector('[data-reader-theme]')
        const pageImg = screen.getByRole('img', { name: 'Quran Page 2' })

        expect(root).toHaveAttribute('data-reader-theme', 'paper')
        expect(root.className).toContain('bg-[#fffcdd]')
        expect(screen.queryByTestId('reader-options-popover')).not.toBeInTheDocument()

        const optionsTrigger = screen.getByRole('button', { name: /reader display options/i })
        expect(optionsTrigger).toHaveAttribute('aria-expanded', 'false')

        await user.click(optionsTrigger)
        expect(optionsTrigger).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByTestId('reader-options-popover')).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: 'Sepia' }))
        expect(root).toHaveAttribute('data-reader-theme', 'sepia')
        expect(root.className).toContain('bg-[#efe4c8]')
        expect(pageImg.className).toContain('mix-blend-multiply')
        expect(localStorage.getItem('quran_tracker_reader_theme')).toBe('sepia')

        await user.click(screen.getByRole('button', { name: 'Night' }))
        expect(root).toHaveAttribute('data-reader-theme', 'night')
        expect(root.className).toContain('bg-[#14171d]')
        expect(pageImg.className).toContain('invert-[.91]')
        expect(localStorage.getItem('quran_tracker_reader_theme')).toBe('night')

        // Pressing Escape closes the popover without entering Focus Mode
        await user.keyboard('{Escape}')
        expect(screen.queryByTestId('reader-options-popover')).not.toBeInTheDocument()
        expect(optionsTrigger).toHaveAttribute('aria-expanded', 'false')

        // Re-open and close via clicking outside
        await user.click(optionsTrigger)
        expect(screen.getByTestId('reader-options-popover')).toBeInTheDocument()
        fireEvent.mouseDown(document.body)
        expect(screen.queryByTestId('reader-options-popover')).not.toBeInTheDocument()
    })

    it('supports RTL keyboard shortcuts (ArrowLeft = Next, ArrowRight = Prev) and preloads adjacent page images', async () => {
        const user = userEvent.setup()
        const preloadedSrcs = []
        const OriginalImage = globalThis.Image
        globalThis.Image = class MockImage {
            set src(value) {
                preloadedSrcs.push(value)
            }
        }

        try {
            renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

            // Preloaded adjacent pages 23 and 21
            expect(preloadedSrcs.some((s) => s.includes('page_023.jpg'))).toBe(true)
            expect(preloadedSrcs.some((s) => s.includes('page_021.jpg'))).toBe(true)

            // ArrowLeft -> Next page (23), ArrowRight -> Prev page (22)
            await user.keyboard('{ArrowLeft}')
            expect(screen.getByRole('img', { name: 'Quran Page 23' })).toBeInTheDocument()

            await user.keyboard('{ArrowRight}')
            expect(screen.getByRole('img', { name: 'Quran Page 22' })).toBeInTheDocument()

            // Modifier keys (e.g. Alt+ArrowLeft browser back) should not turn pages
            fireEvent.keyDown(window, { key: 'ArrowLeft', altKey: true })
            expect(screen.getByRole('img', { name: 'Quran Page 22' })).toBeInTheDocument()
        } finally {
            globalThis.Image = OriginalImage
        }
    })

    it('toggles Focus Mode via toolbar button, page tap, Exit Focus button, and Escape key', async () => {
        const user = userEvent.setup()
        const { container } = renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

        const root = container.querySelector('[data-focus-mode]')
        expect(root).toHaveAttribute('data-focus-mode', 'false')
        expect(screen.getByRole('button', { name: /next/i })).toBeInTheDocument()

        // Enter via Focus button -> hides bottom bar, fills viewport, vertically centers page with clearance, and shows Exit Focus pill
        await user.click(screen.getByRole('button', { name: /enter focus mode/i }))
        expect(root).toHaveAttribute('data-focus-mode', 'true')
        expect(root.className).toContain('fixed')
        expect(root.className).toContain('inset-0')
        expect(root.className).toContain('h-dvh')
        const focusViewport = screen.getByRole('img', { name: 'Quran Page 22' }).parentElement
        expect(focusViewport.className).toContain('items-center')
        expect(focusViewport.className).toContain('pt-[calc(3.25rem+env(safe-area-inset-top))]')
        expect(focusViewport.className).toContain('pb-[calc(3.25rem+env(safe-area-inset-bottom))]')
        expect(screen.queryByRole('button', { name: /← next/i })).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: /exit focus mode/i })).toBeInTheDocument()

        // Exit via Escape key -> restores standard scrollable layout
        await user.keyboard('{Escape}')
        expect(root).toHaveAttribute('data-focus-mode', 'false')
        expect(root.className).not.toContain('fixed')
        expect(focusViewport.className).not.toContain('items-center')
        expect(screen.getByRole('button', { name: /← next/i })).toBeInTheDocument()

        // Tap page image to enter Focus Mode, then click Exit Focus button
        await user.click(screen.getByRole('img', { name: 'Quran Page 22' }))
        expect(root).toHaveAttribute('data-focus-mode', 'true')
        await user.click(screen.getByRole('button', { name: /exit focus mode/i }))
        expect(root).toHaveAttribute('data-focus-mode', 'false')
    })

    it('supports Focus Mode edge-tap navigation, subtle Page/Juz pill, and quick-saving unsaved pages', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22, Juz 2

        // Enter Focus Mode
        await user.click(screen.getByRole('button', { name: /enter focus mode/i }))

        const focusPill = screen.getByTestId('focus-page-pill')
        expect(focusPill).toHaveTextContent('Page 22 · Juz 2')
        expect(screen.queryByRole('button', { name: /save \d+ unsaved/i })).not.toBeInTheDocument()

        // Left edge tap (RTL Next) -> Page 23 and shows 1 unsaved badge
        await user.click(screen.getByTestId('focus-edge-next'))
        expect(screen.getByRole('img', { name: 'Quran Page 23' })).toBeInTheDocument()
        expect(focusPill).toHaveTextContent('Page 23 · Juz 2')
        const unsavedButton = screen.getByRole('button', { name: /save 1 unsaved page/i })
        expect(unsavedButton).toHaveTextContent('1 unsaved')

        // Quick-save right from Focus Mode
        await user.click(unsavedButton)
        await waitFor(() => {
            expect(logPageRangeReadMock).toHaveBeenCalledWith('user-1', 'khatm-1', 22, 22)
        })
        await waitFor(() => {
            expect(screen.queryByRole('button', { name: /save \d+ unsaved/i })).not.toBeInTheDocument()
        })

        // Right edge tap (RTL Prev) -> Page 22
        await user.click(screen.getByTestId('focus-edge-prev'))
        expect(screen.getByRole('img', { name: 'Quran Page 22' })).toBeInTheDocument()

        // Clicking top-left Page/Juz pill opens Quick-Jump without exiting Focus Mode
        await user.click(screen.getByText('Page 22 · Juz 2'))
        expect(screen.getByRole('dialog')).toHaveTextContent(/Jump to Location/i)

        // Jump to Page 1 -> Previous edge zone disabled
        await user.click(screen.getByRole('tab', { name: 'Page' }))
        const pageInput = screen.getByLabelText(/page number/i)
        await user.clear(pageInput)
        await user.type(pageInput, '1')
        await user.click(screen.getByRole('button', { name: /go to page/i }))
        expect(screen.getByRole('img', { name: 'Quran Page 1' })).toBeInTheDocument()
        expect(screen.getByTestId('focus-edge-prev')).toBeDisabled()
        expect(screen.getByTestId('focus-edge-next')).toBeEnabled()
    })

    it('displays a theme-matched Mushaf shimmer while loading and fades the page scan in once loaded', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

        const page22Img = screen.getByRole('img', { name: 'Quran Page 22' })
        const shimmer = screen.getByTestId('page-load-shimmer')

        expect(shimmer).toHaveAttribute('role', 'status')
        expect(shimmer).toHaveAttribute('aria-label', 'Loading Quran Page 22')
        expect(shimmer).toHaveTextContent('Page 22')
        expect(shimmer.firstElementChild.className).toContain('bg-[#f6f1c9]/80')
        expect(page22Img.className).toContain('opacity-0')

        // Switching theme updates the shimmer surface to match Sepia and Night themes
        await user.click(screen.getByRole('button', { name: /reader display options/i }))
        await user.click(screen.getByRole('button', { name: 'Sepia' }))
        expect(screen.getByTestId('page-load-shimmer').firstElementChild.className).toContain('bg-[#e4d5b0]/80')

        await user.click(screen.getByRole('button', { name: 'Night' }))
        expect(screen.getByTestId('page-load-shimmer').firstElementChild.className).toContain('bg-slate-900/80')

        // Once the image finishes loading, shimmer disappears and image fades to opacity-100
        fireEvent.load(page22Img)
        expect(screen.queryByTestId('page-load-shimmer')).not.toBeInTheDocument()
        expect(page22Img.className).toContain('opacity-100')

        // Turning to an uncached next page re-shows the shimmer for Page 23 until it loads
        await user.click(screen.getByRole('button', { name: /← next/i }))
        const page23Img = screen.getByRole('img', { name: 'Quran Page 23' })
        const nextShimmer = screen.getByTestId('page-load-shimmer')
        expect(nextShimmer).toHaveAttribute('aria-label', 'Loading Quran Page 23')
        expect(page23Img.className).toContain('opacity-0')

        fireEvent.load(page23Img)
        expect(screen.queryByTestId('page-load-shimmer')).not.toBeInTheDocument()
        expect(page23Img.className).toContain('opacity-100')
    })

    it('shows a retryable error fallback if a Mushaf page scan fails to load', async () => {
        const user = userEvent.setup()
        renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Page 22

        const page22Img = screen.getByRole('img', { name: 'Quran Page 22' })
        expect(screen.getByTestId('page-load-shimmer')).toBeInTheDocument()

        // Simulate failed image load (e.g., offline + uncached page)
        fireEvent.error(page22Img)
        expect(screen.queryByTestId('page-load-shimmer')).not.toBeInTheDocument()
        const errorCard = screen.getByTestId('page-load-error')
        expect(errorCard).toHaveTextContent("Couldn't load Page 22")

        // Clicking Retry remounts the image, shows the shimmer again, and recovers on load
        await user.click(screen.getByRole('button', { name: /retry/i }))
        expect(screen.queryByTestId('page-load-error')).not.toBeInTheDocument()
        expect(screen.getByTestId('page-load-shimmer')).toBeInTheDocument()

        const retriedImg = screen.getByRole('img', { name: 'Quran Page 22' })
        fireEvent.load(retriedImg)
        expect(screen.queryByTestId('page-load-shimmer')).not.toBeInTheDocument()
        expect(retriedImg.className).toContain('opacity-100')
    })

    it('hides Ayah count on narrow mobile headers and uses a sticky in-flow footer with PWA safe-area bottom inset', () => {
        const { container } = renderReader('/read?khatmId=khatm-1&surah=2&ayah=142') // Al-Baqara, 286 Ayahs

        const ayahCount = screen.getByTestId('reader-ayah-count')
        expect(ayahCount).toHaveTextContent('286 Ayahs')
        expect(ayahCount.className).toContain('hidden')
        expect(ayahCount.className).toContain('sm:inline')

        const root = container.querySelector('[data-focus-mode]')
        expect(root.className).not.toContain('overflow-hidden')

        const pageImg = screen.getByRole('img', { name: 'Quran Page 22' })
        expect(pageImg.className).toContain('h-auto')
        expect(pageImg.className).not.toMatch(/\bpb-/)

        const bottomBar = screen.getByTestId('reader-bottom-bar')
        expect(bottomBar.className).toContain('sticky')
        expect(bottomBar.className).toContain('bottom-0')
        expect(bottomBar.className).not.toContain('fixed')
        expect(bottomBar.className).toContain('pb-[max(1rem,env(safe-area-inset-bottom))]')
    })
})
