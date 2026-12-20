export function createExpectMatcher ({ prompt, regex, caseSensitive = true }) {
  if (regex === true) {
    const pattern = new RegExp(prompt, caseSensitive ? '' : 'i')
    return line => pattern.test(line)
  }
  if (caseSensitive) return line => line.includes(prompt)
  const target = prompt.toLowerCase()
  return line => line.toLowerCase().includes(target)
}
