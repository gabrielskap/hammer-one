# Modais e seletores do Hammer One

## Inventário da migração

A auditoria encontrou **51 fluxos de diálogo**, **79 seletores nativos**, **um campo com `datalist`** e **três seletores customizados equivalentes a campos**. A contagem de diálogos inclui os dois painéis com implementação própria e as cinco confirmações nativas do editor de modelos. Um ponto de renderização dinâmico conta uma vez, mesmo quando atende a mais de um cadastro.

| Área | Diálogos migrados | Campos e filtros migrados |
| --- | --- | --- |
| Aplicativo e autenticação | 6 — Minha conta, Segurança/Suporte/Ética, busca global, notificações, menu móvel e Sobre | — |
| Financeiro | 7 — criação/edição de título, baixa de parcela, detalhes do título, reprovação, cancelamento, cadastro de categoria e de conta bancária | 12 — visão e período do fluxo, período/centro de custo/categoria dos títulos, conta da conciliação, tipo/categoria/unidade do título, parcela/conta da baixa e natureza da categoria |
| RH e DP | 5 — admissão/edição, perfil funcional, férias, desligamento e nota de prestador PJ | 7 — vínculo, unidade, conta de acesso, colaborador de férias, colaborador do desligamento, prestador PJ e filtro por unidade |
| Comercial e CRM | 4 — formulário dinâmico de cadastro/perda, detalhes da oportunidade, do cliente e do registro comercial | 5 — campo dinâmico do formulário, movimentação de etapa, filtros de etapa e responsável e situação da atividade |
| Projetos e Operações | 5 — criação/edição de projeto e tarefa, arquivamento de tarefa, condições de cobrança e custo-hora | 14 — unidade superior, responsável do projeto, responsável/status da tarefa, forma de cobrança, pessoa do custo-hora, projeto no workspace de projetos, situação no quadro, filtros do portfólio e da lista de tarefas e situação por linha |
| Compras e Fornecedores | 4 — solicitação, fornecedor, detalhes de compra e recebimento | 6 — centro de custo/categoria da solicitação, fornecedor da cotação e filtros de status, unidade e prazo |
| Contratos | 8 — redação, leitura, assinatura, remoção de cláusula, fusão de campos, reinício do modelo, substituição por importação e descarte ao sair | 6 — modelo, unidade, aditivo, tipo de contrato, inserção de variável e sugestões ao renomear |
| Configurações e administração | 6 — prévia LGPD, simulação no editor, prévia de acesso, ativação de perfil, cadastro/edição de usuário e ativação de usuário | 14 — provedor/ambiente, critério LGPD, atributo/correspondência/valor do escopo, cinco seletores da simulação, status das listas, forma de entrada e unidade do usuário |
| Auditoria | 1 — detalhes do evento | 3 — módulos (múltipla escolha), tipo de evento e usuário responsável |
| Workspace | 2 — criação e análise de solicitação | 3 — escopo, projeto e situação das tarefas |
| Registros e apontamentos | 3 — criação/edição, detalhes e arquivamento | 6 — tipo, situação, responsável e tarefa no formulário, além dos filtros de situação e tarefa |
| Dashboard e relatórios | — | 2 — período do gráfico e status do relatório |
| Importações | — | 5 — separador, destino, tipo de unidade, unidade superior e coluna de origem |

## Componentes

- [`Modal` e `ModalClose`](../src/ui/Modal.tsx) centralizam o Radix Dialog, a restauração de foco, o bloqueio de rolagem da página e as regiões fixas de título e ações. Use `size="sm"` (420 px), `"md"` (560 px), `"lg"` (760 px) ou `"xl"` (960 px). Reserve `placement="right"` para detalhes e fluxos laterais. Abaixo de 640 px, os rodapés empilham as ações e os formulários maiores se ancoram na base da tela. [Padrão de diálogo modal da WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).
- [`Select`, `Combobox`, `FormSelect` e `MultiSelect`](../src/ui/Select.tsx) compartilham foco e teclado, posicionamento, busca sem distinção de acentos, opções enriquecidas e indicadores de seleção. O portal fica dentro do diálogo quando necessário e fora do corpo rolável. O menu mede o espaço acima e abaixo do campo e se reposiciona ao rolar ou redimensionar a tela. [Padrão de combobox da WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/).
- [Estilos compartilhados](../src/ui/design-system.css) definem contraste, estados, dimensões, movimento reduzido e os temas claro e escuro. [`FormFooter` e `ConfirmDialog`](../src/ui/components.tsx) aplicam o padrão de ações e carregamento.

## Uso em novos módulos

Monte o `Modal` enquanto o fluxo estiver aberto. Passe `form` para que os campos e o botão de envio compartilhem o mesmo formulário, mesmo com rolagem independente. Use `footer` para as ações principais, `pending` durante a requisição e `ConfirmDialog` quando houver uma decisão explícita. A classe `form-grid` recebe campos curtos em duas colunas no desktop e uma no mobile. Use `form-span` para um campo que ocupe toda a linha.

```tsx
import { Field, FormFooter, Modal } from '../../ui/components'
import { FormSelect } from '../../ui/Select'

<Modal
  title="Novo lançamento"
  size="lg"
  pending={save.isPending}
  onClose={close}
  form={{ noValidate: true, onSubmit: handleSubmit(onSubmit) }}
  footer={<FormFooter pending={save.isPending} submit="Cadastrar lançamento" />}
>
  <div className="form-body">
    <Field label="Título"><input autoFocus {...register('title')} /></Field>
    <div className="form-grid">
      <FormSelect
        control={control}
        name="unitId"
        label="Centro de custo"
        placeholder="Selecione um centro"
        helperText="Pesquise pelo nome ou código."
        searchable
        clearable
        options={units.map(unit => ({
          value: unit.id,
          label: unit.name,
          description: unit.code,
        }))}
      />
      <Field label="Valor"><input inputMode="decimal" {...register('amount')} /></Field>
    </div>
  </div>
</Modal>
```

Em filtros controlados, use `value` com `onValueChange`. Para enviar com `FormData`, use `name`, `defaultValue` e, se o campo for obrigatório, `required`. Forneça `label` ou um nome acessível na toolbar. Ative `allowCustomValue` no `Combobox` para permitir texto livre com sugestões. Use `MultiSelect` quando o filtro aceitar vários valores simultaneamente.

O ESLint orienta novos módulos a usar os componentes compartilhados quando detecta seletores e diálogos nativos ou a importação direta do Radix Dialog.

## Campos de data e competência

Use [`DatePicker`](../src/ui/DatePicker.tsx) para filtros e formulários com estado controlado. Use `FormDatePicker` com `control` e `name` para React Hook Form. Em formulários que usam `FormData`, forneça `name`, `defaultValue` e, quando necessário, `required`. Os valores de data seguem `AAAA-MM-DD`. Para competências, use `granularity="month"` com valores `AAAA-MM`. Os limites `min` e `max` usam o mesmo formato que o valor do campo.

O calendário abre ao lado do campo, ajusta a posição conforme o espaço e oferece seleção por dia, mês ou ano. Também aceita entrada manual, com confirmação antes de alterar o formulário. Dentro de modais, `Escape` fecha primeiro o calendário e devolve o foco ao campo.

## Telas de referência

- [Financeiro — Novo título](../src/features/finance/FinanceDialogs.tsx) usa React Hook Form, grade responsiva e um rodapé fixo. O filtro de categorias acompanha o tipo do título.
- [CRM — Nova oportunidade](../src/features/crm/CrmForms.tsx) usa busca por nome ou documento, validação de campos obrigatórios e envio por `FormData`.
- [Compras — Adicionar cotação](../src/features/finance/PurchasesPage.tsx) apresenta CNPJ e categoria junto ao nome do fornecedor e concentra a busca no próprio seletor.
- [Contratos — Editor de modelos](../src/features/contracts/TemplateDesigner.tsx) usa confirmação de descarte e um combobox que permite escolher ou digitar o nome de uma variável.
- [Auditoria — Filtro de módulos](../src/features/audit/AuditFilters.tsx) mantém a lista aberta durante a seleção de vários módulos e mostra um resumo no campo.
