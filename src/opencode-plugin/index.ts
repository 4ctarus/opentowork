/**
 * The opencode plugin the panel writes into the workspace (`.opencode/plugins/opentowork.js`). It gives the agent the
 * display tools; it reads nothing, writes nothing and opens no connection. Built into one file, with Zod, by
 * `opencodePluginBuild` in `wxt.config.ts`.
 *
 * opencode 2.3 has no published types for its plugin API, so the few types it needs are declared here, from what
 * opencode 2.3.2 does: `setup` receives the plugin context, `tool.transform` lets it add tools, a tool's `input` is a
 * Standard Schema that opencode both validates and converts to JSON Schema for the model, `options.codemode: false`
 * offers the tool directly rather than through Code Mode, and `execute` returns the text the model reads in `content`.
 */
import type { z } from 'zod'

import { DISPLAY_TOOL_NAMESPACE, type DisplayToolName, displayTools } from '../lib/display-tools'

export interface PluginTool {
  name: string
  description: string
  input: z.ZodType
  options: { codemode: false; namespace: string }
  execute: (input: unknown) => Promise<{ content: string }>
}

export interface PluginContext {
  tool: {
    transform: (transform: (tools: { add: (tool: PluginTool) => void }) => void) => Promise<unknown>
  }
}

export function pluginTools(): PluginTool[] {
  return (Object.keys(displayTools) as DisplayToolName[]).map((name) => {
    const tool = displayTools[name]
    return {
      name,
      description: tool.description,
      input: tool.input,
      options: { codemode: false, namespace: DISPLAY_TOOL_NAMESPACE },
      execute: async (input) => ({ content: tool.result(input) }),
    }
  })
}

export default {
  id: 'opentowork',
  // opencode removes the tools when it unloads the plugin.
  async setup(context: PluginContext) {
    await context.tool.transform((tools) => {
      for (const tool of pluginTools()) tools.add(tool)
    })
  },
}
