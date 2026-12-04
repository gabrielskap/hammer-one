import type { DemoState, OrgInput, ProfileInput, RequestDecision, RequestInput, Settings, UserInput } from '../domain/model'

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
  createRequest(actor: string, input: RequestInput): Promise<void>
  reviewApproval(actor: string, id: string, status: RequestDecision): Promise<void>
  resetDemo(): Promise<void>
}
