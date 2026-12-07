import { browseTool } from './actions'

/**
 * Chrome stopped browse from acting in a tab because another extension, often a password manager, put a frame of its
 * own in the page, shown or not. browse calls it "another extension's popup".
 */
export function blockedByExtensionPopup(tool: string, error: string | undefined): boolean {
  return browseTool(tool) !== undefined && (error?.includes("Another extension's popup") ?? false)
}
