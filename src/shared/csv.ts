export const MAX_CSV_CHARS = 16000
export const MAX_AGENT_PROMPT_CHARS = 15800

export interface CsvTruncationResult {
  content: string
  truncated: boolean
}

function hasBalancedQuotes(text: string): boolean {
  let count = 0
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 34) {
      count++
    }
  }
  return count % 2 === 0
}

/**
 * Truncates CSV content to at most `maxChars` characters on a newline (`\n`)
 * boundary so the final row is never cut mid-column (preventing csv-parse
 * failures). Also backs up past any unbalanced quoted multiline record.
 */
export function truncateCsvAtLineBoundary(
  raw: string,
  maxChars: number = MAX_CSV_CHARS
): CsvTruncationResult {
  if (maxChars <= 0) {
    return { content: '', truncated: raw.length > 0 }
  }

  if (raw.length <= maxChars) {
    return { content: raw, truncated: false }
  }

  const slice = raw.slice(0, maxChars)
  const nextChar = raw[maxChars]
  const endsAtLineBoundary =
    nextChar === '\n' || (nextChar === '\r' && raw[maxChars + 1] === '\n')

  if (endsAtLineBoundary) {
    const candidate = slice.replace(/\r$/, '')
    if (hasBalancedQuotes(candidate)) {
      return { content: candidate, truncated: true }
    }
  }

  let cut = slice.lastIndexOf('\n')
  while (cut > 0) {
    const candidate = slice.slice(0, cut).replace(/\r$/, '')
    if (hasBalancedQuotes(candidate)) {
      return { content: candidate, truncated: true }
    }
    cut = slice.lastIndexOf('\n', cut - 1)
  }

  const lastNewline = slice.lastIndexOf('\n')
  if (lastNewline > 0) {
    return {
      content: slice.slice(0, lastNewline).replace(/\r$/, ''),
      truncated: true
    }
  }

  return { content: slice, truncated: true }
}
