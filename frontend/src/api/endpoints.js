import api from './client'

const data = (p) => p.then((r) => r.data)

export const authApi = {
  login: (body) => data(api.post('/auth/login', body)),
  register: (body) => data(api.post('/auth/register', body)),
  me: () => data(api.get('/auth/me')),
  logout: () => data(api.post('/auth/logout')),
}

export const txnApi = {
  list: (params) => data(api.get('/transactions', { params })),
  get: (id) => data(api.get(`/transactions/${id}`)),
  analysis: (id) => data(api.get(`/transactions/${id}/analysis`)),
  create: (body) => data(api.post('/transactions', body)),
  simulate: (body) => data(api.post('/transactions/simulate', body)),
  predict: (body) => data(api.post('/fraud/predict', body)),
}

export const alertApi = {
  list: (params) => data(api.get('/alerts', { params })),
  get: (id) => data(api.get(`/alerts/${id}`)),
  update: (id, body) => data(api.patch(`/alerts/${id}`, body)),
}

export const caseApi = {
  list: (params) => data(api.get('/cases', { params })),
  get: (id) => data(api.get(`/cases/${id}`)),
  create: (body) => data(api.post('/cases', body)),
  update: (id, body) => data(api.patch(`/cases/${id}`, body)),
}

export const analyticsApi = {
  overview: () => data(api.get('/analytics/overview')),
  trends: (params) => data(api.get('/analytics/trends', { params })),
  riskDistribution: () => data(api.get('/analytics/risk-distribution')),
  modelPerformance: () => data(api.get('/analytics/model-performance')),
  fraud: () => data(api.get('/fraud/analytics')),
  drift: (params) => data(api.get('/analytics/drift', { params })),
  network: (params) => data(api.get('/analytics/network', { params })),
  ego: (vpa, params) => data(api.get(`/analytics/network/${encodeURIComponent(vpa)}`, { params })),
}

export const modelApi = { versions: () => data(api.get('/model/versions')) }

export const userApi = {
  list: (params) => data(api.get('/users', { params })),
  assignable: () => data(api.get('/users/assignable')),
  update: (id, body) => data(api.patch(`/users/${id}`, body)),
}

export const settingsApi = {
  getRisk: () => data(api.get('/settings/risk')),
  updateRisk: (body) => data(api.put('/settings/risk', body)),
  audit: (params) => data(api.get('/audit-logs', { params })),
}
