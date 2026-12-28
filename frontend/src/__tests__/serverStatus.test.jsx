// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import api from '../api/client'
import { ServerStatusProvider } from '../context/ServerStatusContext'
import { AuthProvider } from '../context/AuthContext'
import App from '../App'

beforeEach(() => { vi.useFakeTimers(); localStorage.clear() })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

it('shows the landing page while the server sleeps, then enables sign-in', async () => {
  let awake = false
  vi.spyOn(api, 'get').mockImplementation(async () => { if (!awake) throw new Error('Network Error'); return { data: { success: true, data: {} } } })
  render(<ServerStatusProvider><AuthProvider><MemoryRouter initialEntries={['/login']}><App /></MemoryRouter></AuthProvider></ServerStatusProvider>)
  await act(() => vi.advanceTimersByTimeAsync(5000))
  expect(screen.getByRole('status').textContent).toMatch(/Waking up/)
  expect(screen.getByRole('button', { name: /Waiting for the server/ }).disabled).toBe(true)
  awake = true
  await act(() => vi.advanceTimersByTimeAsync(4000))
  expect(screen.getByRole('button', { name: 'Sign in' }).disabled).toBe(false)
  expect(screen.queryByRole('status')).toBeNull()
})

it('keeps the saved login while the server is asleep', async () => {
  localStorage.setItem('token', 't')
  vi.spyOn(api, 'get').mockRejectedValue(new Error('Network Error'))
  render(<ServerStatusProvider><AuthProvider><MemoryRouter><App /></MemoryRouter></AuthProvider></ServerStatusProvider>)
  await act(() => vi.advanceTimersByTimeAsync(10000))
  expect(localStorage.getItem('token')).toBe('t')
  expect(screen.getByText(/Waking up/)).toBeTruthy()
})
