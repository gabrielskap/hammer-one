import { useRef, useState } from 'react'
import { Building2, Download, Save, Upload } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { useApp } from '../../app/context'
import { companyProfileSchema, emptyCompanyProfile, type CompanyProfile } from '../../domain/settings-modules'
import { Button, ErrorText, Field, Notice, PageHeading } from '../../ui/components'

export function CompanySettings() {
  const { state, can } = useApp()
  const editable = can('settings', 'update')
  const [saved, setSaved] = useState(false)
  const [importError, setImportError] = useState<unknown>()
  const fileInput = useRef<HTMLInputElement>(null)
  const current = state.companyProfile ?? emptyCompanyProfile
  const primaryCompany = state.org.find(unit => unit.active && unit.type === 'company')

  const { register, handleSubmit, reset, getValues, setValue, formState: { errors } } = useForm<CompanyProfile>({
    resolver: zodResolver(companyProfileSchema),
    values: current,
  })
  const mutation = useWorkspaceMutation((input: CompanyProfile) => apiClient.saveCompanyProfile(input))

  async function submit(input: CompanyProfile) {
    setSaved(false)
    setImportError(undefined)
    try {
      await mutation.mutateAsync(input)
      setSaved(true)
    } catch { /* mutation state holds the error */ }
  }

  function fillFromOrganization() {
    if (!primaryCompany) return
    if (!getValues('tradeName')) setValue('tradeName', primaryCompany.name, { shouldDirty: true })
    if (!getValues('legalName')) setValue('legalName', primaryCompany.name, { shouldDirty: true })
    setSaved(false)
  }

  function exportJson() {
    const payload = JSON.stringify(getValues(), null, 2)
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'empresa-hammer-one.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function importJson(file: File) {
    setImportError(undefined)
    setSaved(false)
    try {
      const parsed = companyProfileSchema.safeParse(JSON.parse(await file.text()))
      if (!parsed.success) throw new Error('Arquivo JSON incompatível com os campos da empresa.')
      reset(parsed.data)
    } catch (error) {
      setImportError(error instanceof Error ? error : new Error('Não foi possível ler o arquivo JSON.'))
    }
  }

  return <form className="page-stack" onSubmit={handleSubmit(submit)} onChange={() => setSaved(false)} noValidate>
    <PageHeading
      title="Empresa"
      description="Dados cadastrais, endereço, contato e informações institucionais reutilizáveis no sistema."
      action={<div className="settings-actions">
        {editable && primaryCompany && <Button variant="outline" onClick={fillFromOrganization}>
          <Building2 size={16} />Puxar da estrutura
        </Button>}
        {editable && <>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void importJson(file)
          }} />
          <Button variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload size={16} />Importar JSON
          </Button>
        </>}
        <Button variant="outline" onClick={exportJson}>
          <Download size={16} />Exportar JSON
        </Button>
      </div>}
    />

    <section className="panel">
      <div className="form-body">
        <fieldset className="form-grid" disabled={!editable} aria-label="Dados da empresa">
          <Field label="Nome fantasia" error={errors.tradeName?.message}>
            <input {...register('tradeName')} placeholder="Ex.: Hammer Consult" />
          </Field>
          <Field label="Razão social" error={errors.legalName?.message}>
            <input {...register('legalName')} placeholder="Razão social completa" />
          </Field>
          <Field label="CNPJ" error={errors.cnpj?.message}>
            <input {...register('cnpj')} placeholder="00.000.000/0000-00" />
          </Field>
          <Field label="E-mail principal" error={errors.email?.message}>
            <input type="email" {...register('email')} placeholder="contato@empresa.com.br" />
          </Field>
          <Field label="Telefone / WhatsApp" error={errors.phone?.message}>
            <input {...register('phone')} placeholder="(11) 99999-9999" />
          </Field>
          <Field label="Site institucional" error={errors.website?.message}>
            <input {...register('website')} placeholder="https://www.empresa.com.br" />
          </Field>
          <Field label="CEP" error={errors.zipCode?.message}>
            <input {...register('zipCode')} placeholder="00000-000" />
          </Field>
          <Field label="Cidade / UF" error={errors.cityState?.message}>
            <input {...register('cityState')} placeholder="São Paulo - SP" />
          </Field>
          <div className="field-span">
            <Field label="Endereço completo" error={errors.address?.message}>
              <input {...register('address')} placeholder="Logradouro, número, complemento e bairro" />
            </Field>
          </div>
          <Field label="Representante legal" error={errors.legalRepresentative?.message}>
            <input {...register('legalRepresentative')} placeholder="Nome completo" />
          </Field>
          <Field label="CPF do representante" error={errors.representativeCpf?.message}>
            <input {...register('representativeCpf')} placeholder="000.000.000-00" />
          </Field>
          <Field label="Horário de atendimento" error={errors.businessHours?.message}>
            <input {...register('businessHours')} placeholder="08:00h às 18:00h" />
          </Field>
          <div className="field-span">
            <Field label="Observações cadastrais" error={errors.notes?.message}>
              <textarea rows={3} {...register('notes')} placeholder="Inscrição estadual, informações fiscais ou notas internas para importação." />
            </Field>
          </div>
        </fieldset>
        {saved && <Notice>Dados da empresa salvos e disponíveis para importação.</Notice>}
        <ErrorText error={importError ?? mutation.error} />
        {editable && <div className="form-footer">
          <Button type="submit" disabled={mutation.isPending}><Save size={16} />{mutation.isPending ? 'Salvando…' : 'Salvar'}</Button>
        </div>}
      </div>
    </section>
  </form>
}
