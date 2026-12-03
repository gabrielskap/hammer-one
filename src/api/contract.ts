import type { Approval, DemoState, OrgInput, ProfileInput, Settings, UserInput } from '../domain/model'

export interface HammerApi {
  getState(): Promise<DemoState>
  getDashboard(): Promise<{
    finance: { month: string; income: number; costs: number }[]
    projects: { active: number; focus: string }
  }>
  saveUser(actor: string, input: UserInput, id?: string): Promise<void>
  setUserActive(actor: string, id: string, active: boolean): Promise<void>
  saveProfile(actor: string, input: ProfileInput, id?: string): Promise<void>
  setProfileActive(actor: string, id: string, active: boolean): Promise<void>
  saveUnit(actor: string, input: OrgInput, id?: string): Promise<void>
  setUnitActive(actor: string, id: string, active: boolean): Promise<void>
  saveSettings(actor: string, input: Settings): Promise<void>
  reviewApproval(actor: string, id: string, status: Exclude<Approval['status'], 'pending'>): Promise<void>
  resetDemo(): Promise<void>
}
