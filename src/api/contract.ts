import type { AccountInput, WorkspaceState, OrgInput, ProfileInput, ProjectInput, RequestDecision, RequestInput, Settings, TaskInput, TaskStatus, WorkRecord, WorkRecordInput } from '../domain/model'

/** Operações do workspace. O servidor identifica o autor pela sessão e valida cada permissão. */
export interface HammerApi {
  getState(): Promise<WorkspaceState>
  saveUser(input: AccountInput, id?: string): Promise<void>
  setUserActive(id: string, active: boolean): Promise<void>
  saveProfile(input: ProfileInput, id?: string): Promise<void>
  setProfileActive(id: string, active: boolean): Promise<void>
  saveUnit(input: OrgInput, id?: string): Promise<void>
  setUnitActive(id: string, active: boolean): Promise<void>
  saveSettings(input: Settings): Promise<void>
  createRequest(input: RequestInput): Promise<void>
  reviewApproval(id: string, status: RequestDecision): Promise<void>
  saveProject(input: ProjectInput, id?: string): Promise<void>
  saveProjectTask(projectId: string, input: TaskInput, taskId?: string): Promise<void>
  moveProjectTask(projectId: string, taskId: string, status: TaskStatus): Promise<void>
  /** `expectedUpdatedAt` é o `updatedAt` lido pelo formulário; se outra pessoa alterou o registro depois disso, a gravação é recusada. */
  saveWorkRecord(input: WorkRecordInput, id?: string, expectedUpdatedAt?: string): Promise<void>
  archiveWorkRecord(record: WorkRecord): Promise<void>
  archiveProjectTask(projectId: string, taskId: string): Promise<void>
}
