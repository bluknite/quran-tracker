import { Suspense, useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Navbar } from './Navbar'
import { ScrollToTop } from './ScrollToTop'

export const Layout = () => {
    const [isOnline, setIsOnline] = useState<boolean>(() =>
        typeof navigator !== 'undefined' ? navigator.onLine : true
    )

    useEffect(() => {
        const handleOnline = () => setIsOnline(true)
        const handleOffline = () => setIsOnline(false)

        window.addEventListener('online', handleOnline)
        window.addEventListener('offline', handleOffline)
        return () => {
            window.removeEventListener('online', handleOnline)
            window.removeEventListener('offline', handleOffline)
        }
    }, [])

    return (
        <div className="min-h-dvh flex flex-col bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-sans transition-colors duration-300">
            <ScrollToTop />
            <Navbar />
            {!isOnline && (
                <div
                    role="status"
                    className="w-full bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200/80 dark:border-amber-500/30 px-4 py-1.5 text-center text-xs font-medium text-amber-800 dark:text-amber-200"
                >
                    You&apos;re offline — cached Mushaf pages remain readable; saving progress requires a connection.
                </div>
            )}
            <main className="flex-1 w-full relative flex flex-col">
                <Suspense
                    fallback={
                        <div className="flex items-center justify-center py-20 text-slate-500">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
                        </div>
                    }
                >
                    <Outlet />
                </Suspense>
            </main>
        </div>
    )
}
