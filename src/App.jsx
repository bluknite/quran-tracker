import { lazy } from 'react'
import { createHashRouter, RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import { AuthProvider } from './context/AuthContext'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './context/ToastContext'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'

const KhatmProgress = lazy(() =>
  import('./pages/KhatmProgress').then((module) => ({ default: module.KhatmProgress }))
)
const Reader = lazy(() =>
  import('./pages/Reader').then((module) => ({ default: module.Reader }))
)

const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'khatm/:id', element: <KhatmProgress /> },
      { path: 'read', element: <Reader /> },
    ],
  },
])

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SettingsProvider>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </SettingsProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
