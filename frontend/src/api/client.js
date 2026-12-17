import axios from 'axios'

// Single axios instance: base URL + JWT header + 401 handling live in one place.
const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_BASE_URL || ''}/api`,
  timeout: 30000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && localStorage.getItem('token')) {
      localStorage.removeItem('token')
      window.dispatchEvent(new Event('auth:expired'))
    }
    return Promise.reject(err)
  },
)

/** Human-readable message from the backend error envelope. */
export function errorMessage(err) {
  const e = err?.response?.data?.error
  if (e?.details?.length) return `${e.message}: ${e.details.map((d) => `${d.field.replace(/^body\./, '')} ${d.message}`).join('; ')}`
  return e?.message || err?.message || 'Something went wrong'
}

export default api
