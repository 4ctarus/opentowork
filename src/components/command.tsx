/** A shell command the user copies into a terminal. */
export function Command({ children }: { children: string }) {
  return (
    <code className="block rounded-md bg-raised px-3 py-2 font-mono text-sm break-all text-fg select-all">
      {children}
    </code>
  )
}
