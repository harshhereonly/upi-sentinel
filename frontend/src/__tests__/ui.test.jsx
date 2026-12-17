// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Badge, DataState } from '../components/ui'

describe('UI states', () => {
  it('shows an error (not empty content) when a request fails', () => {
    render(<DataState loading={false} error="ML service unavailable" onRetry={() => {}}><p>content</p></DataState>)
    expect(screen.getByText(/ML service unavailable/)).toBeTruthy()
    expect(screen.queryByText('content')).toBeNull()
  })
  it('renders risk badges with readable text, not colour alone', () => {
    render(<MemoryRouter><Badge kind="risk" value="CRITICAL" /></MemoryRouter>)
    expect(screen.getByText(/CRITICAL/)).toBeTruthy()
  })
})
