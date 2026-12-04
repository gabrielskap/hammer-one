import type { WorkRecord } from '../domain/model'

const defaults = { projectId: '', ownerId: 'lucas', date: '2026-12-09', reference: '', number: '', status: 'tracking', updatedAt: '2026-12-04T12:00:00Z' } as const

export const demoRecords: WorkRecord[] = [
  { ...defaults, id: 'record-finance', book: 'financeiro', title: 'Licença demonstrativa de ferramentas', kind: 'Conta a pagar', ownerId: 'marina', number: '180.00', detail: 'Lançamento fictício para acompanhar uma despesa de exemplo.' },
  { ...defaults, id: 'record-receivable', book: 'financeiro', title: 'Parcela de serviço demonstrativo', kind: 'Conta a receber', ownerId: 'marina', date: '2026-12-18', number: '1200.00', detail: 'Recebimento previsto de um contrato fictício.' },
  { ...defaults, id: 'record-crm', book: 'comercial', title: 'Proposta para Empresa Exemplo', kind: 'Oportunidade', number: '4500.00', detail: 'Oportunidade fictícia para experimentar a carteira comercial.' },
  { ...defaults, id: 'record-agreement', book: 'contratos', title: 'Termo de prestação demonstrativo', kind: 'Prestação de serviço', reference: 'CTR-DEMO-01', number: '4500.00', detail: 'Cadastro de exemplo para acompanhamento de vigência.' },
  { ...defaults, id: 'record-purchase', book: 'compras', title: 'Cotação de material de escritório', kind: 'Cotação', number: '240.00', detail: 'Registro fictício para acompanhar uma cotação.' },
  { ...defaults, id: 'record-people', book: 'rh-dp', title: 'Planejamento de férias da conta demo', kind: 'Férias', ownerId: 'nina', detail: 'Exemplo de acompanhamento interno sem cálculo de folha.' },
  { ...defaults, id: 'record-doc', book: 'documentos', title: 'Guia da demonstração', kind: 'Guia', reference: '1.0', detail: 'Bem-vindo ao Hammer One.\n\nUse as contas de demonstração para explorar projetos, solicitações e cadastros fictícios.' },
  { ...defaults, id: 'record-news', book: 'conhecimento', title: 'Piloto de Projetos disponível', kind: 'Comunicado', detail: 'Consulte suas tarefas no Portal do colaborador ou em Tarefas e calendário.' },
  { ...defaults, id: 'record-hours', book: 'projetos.horas', projectId: 'project-01', title: 'Revisão dos materiais do piloto', kind: 'Revisão', ownerId: 'nina', number: '2.50', detail: 'Apontamento de horas de exemplo.' },
  { ...defaults, id: 'record-measure', book: 'projetos.medicoes', projectId: 'project-01', title: 'Revisão da lista de entregas', kind: 'Entrega', reference: 'itens', number: '3', detail: 'Medição demonstrativa da entrega.' },
  { ...defaults, id: 'record-cost', book: 'projetos.custos', projectId: 'project-01', title: 'Material de referência do piloto', kind: 'Material', number: '120.00', detail: 'Custo fictício associado ao projeto.' },
  { ...defaults, id: 'record-billing', book: 'projetos.faturamento', projectId: 'project-01', title: 'Previsão de faturamento do piloto', kind: 'Previsão', number: '1200.00', detail: 'Previsão fictícia para conferência do fluxo de tela.' },
  { ...defaults, id: 'record-goal', book: 'relatorios.metas', title: 'Concluir 75% das tarefas do piloto', kind: 'Conclusão de tarefas', number: '75', detail: 'Meta fictícia para testar o indicador de conclusão.' },
]
