import { BadRequestException, NotFoundException } from '@nestjs/common'
import type { PoolClient } from 'pg'
import { projectTarget } from '../../src/domain/projects'
import { requireAccess, requireArea, type DirectoryAccess } from './directory'

export async function activeProject(db: PoolClient, access: DirectoryAccess, projectId: string) {
  requireAccess(access.settings.enabledAreas.includes('projetos'))
  const { rows: [project] } = await db.query<{ name: string; active: boolean; ownerId: string | null }>(`
    SELECT u.name, u.active, p.owner_id AS "ownerId"
    FROM hammer_pilot.units u JOIN hammer_pilot.projects p ON p.project_id = u.id
    WHERE u.id = $1 AND u.type = 'project' FOR UPDATE OF u, p
  `, [projectId])
  if (!project) {
    requireAccess(access.admin)
    throw new NotFoundException('Projeto não encontrado.')
  }
  const target = projectTarget({ org: access.org, projectPlans: [] }, projectId, project.ownerId ?? '')
  requireArea(access, 'projetos', target)
  if (!project.active) throw new BadRequestException('Projetos arquivados ficam disponíveis para consulta.')
  return { ...project, target }
}
