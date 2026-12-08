/** Falha de uma chamada à API, classificada para a interface decidir entre login, aviso de acesso ou nova tentativa. */
export class ApiIssue extends Error {
  constructor(readonly kind: 'connection' | 'session' | 'forbidden' | 'request' | 'response', message: string) {
    super(message)
    this.name = 'ApiIssue'
  }
}
