import { call, type OpencodeClient } from '../opencode/client'
import type { components } from '../opencode/schema'
import { BROWSE_SERVER } from './actions'

type McpServer = components['schemas']['Mcp.Server']

/** browse's MCP server as opencode reports it, or `missing` when opencode has none by that name. */
export type BrowseStatus = McpServer['status'] | { status: 'missing' }

export function browseStatus(servers: readonly McpServer[]): BrowseStatus {
  return servers.find((server) => server.name === BROWSE_SERVER)?.status ?? { status: 'missing' }
}

/** Whether opencode runs browse for the workspace. Whether browse's extension is paired, only browse knows. */
export async function getBrowseStatus(
  client: OpencodeClient,
  directory: string | null | undefined,
): Promise<BrowseStatus> {
  const query = directory ? { location: { directory } } : {}
  const { data } = await call(() => client.GET('/api/mcp', { params: { query } }))
  return browseStatus(data)
}
