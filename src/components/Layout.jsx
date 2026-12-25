import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { Navbar } from './Navbar'
import { ScrollToTop } from './ScrollToTop'

export const Layout = () => {
    return (
        <div className="min-h-screen flex flex-col bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-sans transition-colors duration-300">
            <ScrollToTop />
            <Navbar />
            <main className="flex-1 w-full relative">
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
