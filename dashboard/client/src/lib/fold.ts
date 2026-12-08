// Words and attribute for a fold (a details element) that opens and closes.

// "Show health" when closed, "Hide health" when open.
export function foldLabel(open: boolean, subject: string): string {
  return `${open ? 'Hide' : 'Show'} ${subject}`
}

// The aria-expanded value for the summary of a fold.
export function expandedAttr(open: boolean): 'true' | 'false' {
  return open ? 'true' : 'false'
}
