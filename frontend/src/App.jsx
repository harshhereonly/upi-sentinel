import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './routes/ProtectedRoute'
import AppLayout from './components/layout/AppLayout'
import { Login, Register } from './pages/AuthPages'
import Dashboard from './pages/Dashboard'
import Transactions from './pages/Transactions'
import TransactionDetail from './pages/TransactionDetail'
import Alerts from './pages/Alerts'
import { Investigations, CaseDetail } from './pages/Investigations'
import FraudAnalysis from './pages/FraudAnalysis'
import Network from './pages/Network'
import ModelAnalytics from './pages/ModelAnalytics'
import Simulator from './pages/Simulator'
import Users from './pages/Users'
import Settings from './pages/Settings'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="transactions/:id" element={<TransactionDetail />} />
          <Route path="alerts" element={<Alerts />} />
          <Route path="cases" element={<Investigations />} />
          <Route path="cases/:id" element={<CaseDetail />} />
          <Route path="fraud-analysis" element={<FraudAnalysis />} />
          <Route path="network" element={<Network />} />
          <Route path="models" element={<ModelAnalytics />} />
          <Route path="simulator" element={<Simulator />} />
          <Route path="settings" element={<Settings />} />
          <Route element={<ProtectedRoute roles={['ADMIN']} />}>
            <Route path="users" element={<Users />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
