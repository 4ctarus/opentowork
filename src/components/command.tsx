/** A shell command the user copies into a terminal. */
export function Command({ children }: { children: string }) {
  return (
    <code className="block rounded-md bg-muted px-2 py-1.5 font-mono text-xs text-foreground select-all">
      {children}
    </code>
  )
}
