import { APPLICATIONS_FOLDER } from '../workspace/templates'
import { browseTool } from './actions'

/** The folders browse may read and write files in, besides the temporary folder, as its relay reads them. */
const FILE_ROOTS = 'OPENCODE_BROWSER_FILE_ROOTS'

/** browse refused to upload a file outside its file roots. */
export function uploadOutsideFileRoots(tool: string, error: string | undefined): boolean {
  return browseTool(tool) === 'upload' && (error?.includes('is outside the file roots') ?? false)
}

/**
 * The command that adds the workspace's applications folder to browse's file roots, then restarts browse's relay,
 * which reads them when it starts. On Windows, a PowerShell line that also keeps the variable for the user's account;
 * elsewhere, a shell line, whose variable the user adds to their shell's profile.
 */
export function fileRootsCommand(directory: string): {
  shell: 'powershell' | 'posix'
  command: string
} {
  if (/^[a-z]:[\\/]/i.test(directory)) {
    const folder = `${directory.replaceAll('/', '\\').replace(/\\+$/, '')}\\${APPLICATIONS_FOLDER}`
    return {
      shell: 'powershell',
      command: `$env:${FILE_ROOTS} = '${folder.replaceAll("'", "''")}'; [Environment]::SetEnvironmentVariable('${FILE_ROOTS}', $env:${FILE_ROOTS}, 'User'); browse restart`,
    }
  }
  const folder = `${directory.replace(/\/+$/, '')}/${APPLICATIONS_FOLDER}`
  return {
    shell: 'posix',
    command: `export ${FILE_ROOTS}='${folder.replaceAll("'", "'\\''")}' && browse restart`,
  }
}
