export function toCsv(rows: readonly (readonly string[])[]) {
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n')
}

function csvCell(value: string) {
  const formula = /^(?:[\t\r\n]|[\s\p{C}]*[=+\-@＝＋－＠])/u
  const escaped = formula.test(value) ? "'" + value : value
  return '"' + escaped.replaceAll('"', '""') + '"'
}
