import { createContext, useContext, useState, useCallback, useRef, useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export type ToastType = 'success' | 'error'

interface ToastItem {
    id: number
    message: string
    type: ToastType
}

export interface ToastContextValue {
    showToast: (message: string, type?: ToastType, durationMs?: number) => number
    dismissToast: (id: number) => void
}

const ToastContext = createContext<ToastContextValue>({
    showToast: () => 0,
    dismissToast: () => {},
})

interface ToastProviderProps {
    children: ReactNode
}

export const ToastProvider = ({ children }: ToastProviderProps) => {
    const [toasts, setToasts] = useState<ToastItem[]>([])
    const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())
    const nextIdRef = useRef(1)

    const dismissToast = useCallback((id: number) => {
        const timer = timersRef.current.get(id)
        if (timer) {
            clearTimeout(timer)
            timersRef.current.delete(id)
        }
        setToasts((prev) => prev.filter((t) => t.id !== id))
    }, [])

    const showToast = useCallback((message: string, type: ToastType = 'success', durationMs = 3500) => {
        const id = nextIdRef.current++
        setToasts((prev) => [...prev, { id, message, type }])

        if (durationMs > 0) {
            const timer = setTimeout(() => {
                timersRef.current.delete(id)
                setToasts((prev) => prev.filter((t) => t.id !== id))
            }, durationMs)
            timersRef.current.set(id, timer)
        }

        return id
    }, [])

    useEffect(() => {
        const timers = timersRef.current
        return () => {
            timers.forEach((timer) => clearTimeout(timer))
            timers.clear()
        }
    }, [])

    return (
        <ToastContext.Provider value={{ showToast, dismissToast }}>
            {children}

            {toasts.length > 0 && (
                <div
                    aria-live="polite"
                    className="fixed bottom-20 sm:bottom-6 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2 items-center sm:items-end pointer-events-none"
                >
                    {toasts.map((toast) => {
                        const isError = toast.type === 'error'
                        return (
                            <div
                                key={toast.id}
                                role={isError ? 'alert' : 'status'}
                                className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium max-w-sm w-full sm:w-auto transition-all ${
                                    isError
                                        ? 'bg-red-50 dark:bg-red-950/90 text-red-700 dark:text-red-200 border-red-200 dark:border-red-800'
                                        : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-emerald-200 dark:border-emerald-500/30'
                                }`}
                            >
                                <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${
                                        isError ? 'bg-red-500' : 'bg-emerald-500'
                                    }`}
                                    aria-hidden="true"
                                />
                                <span className="flex-1">{toast.message}</span>
                                <button
                                    type="button"
                                    onClick={() => dismissToast(toast.id)}
                                    aria-label="Dismiss notification"
                                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors p-0.5"
                                >
                                    <X className="w-4 h-4" aria-hidden="true" />
                                </button>
                            </div>
                        )
                    })}
                </div>
            )}
        </ToastContext.Provider>
    )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = (): ToastContextValue => useContext(ToastContext)
