/**
 * Lê uma variável HAMMER_<nome>. Durante a transição também aceita o nome antigo HAMMER_PILOT_<nome>,
 * usado nos servidores configurados na fase piloto.
 */
export function setting(name: string): string | undefined {
  return process.env[`HAMMER_${name}`] ?? process.env[`HAMMER_PILOT_${name}`]
}
