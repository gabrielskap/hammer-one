import type { AccountInput, DemoState, OrgInput, ProfileInput, ProjectInput, RequestDecision, RequestInput, Settings, TaskInput, TaskStatus, WorkRecord, WorkRecordInput } from '../domain/model'

export interface HammerApi {
  getState(): Promise<DemoState>
  getDashboard(): Promise<{
    finance: { month: string; income: number; costs: number }[]
  }>
  saveUser(actor: string, input: AccountInput, id?: string): Promise<void>
  setUserActive(actor: string, id: string, active: boolean): Promise<void>
  saveProfile(actor: string, input: ProfileInput, id?: string): Promise<void>
  setProfileActive(actor: string, id: string, active: boolean): Promise<void>
  saveUnit(actor: string, input: OrgInput, id?: string): Promise<void>
  setUnitActive(actor: string, id: string, active: boolean): Promise<void>
  saveSettings(actor: string, input: Settings): Promise<void>
  createRequest(actor: string, input: RequestInput): Promise<void>
  reviewApproval(actor: string, id: string, status: RequestDecision): Promise<void>
  saveProject(actor: string, input: ProjectInput, id?: string): Promise<void>
  saveProjectTask(actor: string, projectId: string, input: TaskInput, taskId?: string): Promise<void>
  moveProjectTask(actor: string, projectId: string, taskId: string, status: TaskStatus): Promise<void>
  /** `expectedUpdatedAt` é o `updatedAt` lido pelo formulário; se outra pessoa alterou o registro depois disso, a gravação é recusada. */
  saveWorkRecord(actor: string, input: WorkRecordInput, id?: string, expectedUpdatedAt?: string): Promise<void>
  archiveWorkRecord(actor: string, record: WorkRecord): Promise<void>
  archiveProjectTask(actor: string, projectId: string, taskId: string): Promise<void>
  resetDemo(): Promise<void>
}
