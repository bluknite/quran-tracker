import { createHashRouter, RouterProvider } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { SettingsProvider } from './context/SettingsContext'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { Reader } from './pages/Reader'
import { KhatmProgress } from './pages/KhatmProgress'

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
    <AuthProvider>
      <SettingsProvider>
        <RouterProvider router={router} />
      </SettingsProvider>
    </AuthProvider>
  )
}

export default App
