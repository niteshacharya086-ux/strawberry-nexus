import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { navigation, currentPage, BerryMark } from '../src/components/navigation'
import { Button, EmptyState, Field } from '../src/components/ui'
import { FolderOpen } from 'lucide-react'

describe('navigation and shared UI', () => {
  it('contains every requested destination with unique routes', () => {
    expect(navigation).toHaveLength(10)
    expect(new Set(navigation.map(n => n.id)).size).toBe(10)
    window.location.hash = '#/teams'
    expect(currentPage()).toBe('teams')
    window.location.hash = '#/unknown'
    expect(currentPage()).toBe('dashboard')
  })
  it('renders labeled controls and empty states', () => {
    render(<><BerryMark /><Field label="Project name"><input /></Field><EmptyState icon={FolderOpen} title="Empty library" description="Create a project." action={<Button>New project</Button>} /></>)
    expect(screen.getByLabelText('Project name')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Empty library' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New project' })).toBeEnabled()
  })
})
