import { LayoutDashboard, Building2, UserRoundSearch, UsersRound, Map, Flag, Clapperboard, BarChart3, FolderOpen, Settings2, type LucideIcon } from 'lucide-react'
export const navigation = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
  { id: 'guild', label: 'Guild Management', icon: Building2, group: 'Workspace' },
  { id: 'players', label: 'Player Intelligence', icon: UserRoundSearch, group: 'Workspace' },
  { id: 'teams', label: 'Team Builder', icon: UsersRound, group: 'Workspace' },
  { id: 'map', label: 'Tactical Map', icon: Map, group: 'Planning' },
  { id: 'battle', label: 'Battle Manager', icon: Flag, group: 'Planning' },
  { id: 'replay', label: 'Replay Room', icon: Clapperboard, group: 'Planning' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, group: 'Management' },
  { id: 'files', label: 'File Manager', icon: FolderOpen, group: 'Management' },
  { id: 'settings', label: 'Settings', icon: Settings2, group: 'Management' },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon; group: string }[]
export type Page = typeof navigation[number]['id']
export function currentPage(): Page {
  const id = window.location.hash.replace(/^#\/?/, '')
  return navigation.find(item => item.id === id)?.id ?? 'dashboard'
}
export function navigate(page: Page) { window.location.hash = '/' + page }
export function BerryMark({ size = 38 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <path d="M7 15.5C7 10.6 12.6 8.9 20 11.7c7.4-2.8 13-1.1 13 3.8 0 8-7.9 18.4-13 21-5.1-2.6-13-13-13-21Z" fill="currentColor"/>
    <path d="m20 13-8-6 6 1 2-6 3 6 6-1-7 6" fill="currentColor"/>
    <path d="m13 17 1.5 2m11-2-1.5 2m-5-3 1 2m-5 5 1 2m7-2-1 2m-4 3 1 2" stroke="#511923" strokeWidth="2.1" strokeLinecap="round"/>
  </svg>
}
