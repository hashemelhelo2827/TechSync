import { Navigate, Route, Routes } from 'react-router'
import Login from './pages/auth/Login.jsx'
import Register from './pages/auth/Register.jsx'
import NotFound from './pages/shared/NotFound.jsx'

// Role areas (customer, technician, company, staff, support) are added with their route guards.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
