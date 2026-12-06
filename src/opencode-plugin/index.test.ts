import { describe, expect, it } from 'vitest'

import plugin, { type PluginTool } from '.'

const analysis = {
  job: { title: 'Quality engineer', company: 'Acme' },
  criteria: [
    {
      category: 'required_skills',
      requirement: 'Playwright',
      status: 'met',
      evidence: 'Built the Playwright suite at Initech',
      quote: 'Experience with Playwright',
      dealBreaker: false,
    },
    {
      category: 'languages',
      requirement: 'German',
      status: 'partial',
      evidence: 'B1 German',
      quote: 'Fluent German',
      dealBreaker: false,
    },
  ],
  strengths: ['Test automation'],
  gaps: ['German'],
  questions: ['Is the team remote?'],
  recommendation: 'apply',
  summary: 'A good match, except for German.',
}

async function registeredTools(): Promise<PluginTool[]> {
  const tools: PluginTool[] = []
  await plugin.setup({
    tool: {
      transform: async (transform) => {
        transform({ add: (tool) => tools.push(tool) })
      },
    },
  })
  return tools
}

describe('the opencode plugin', () => {
  it('adds the display tools under its namespace, outside Code Mode', async () => {
    const tools = await registeredTools()
    expect(plugin.id).toBe('opentowork')
    expect(tools.map((tool) => tool.name)).toEqual([
      'show_analysis',
      'request_file',
      'show_base_cv',
      'show_cv_review',
      'show_tailored_cv',
      'suggest_follow_ups',
    ])
    for (const tool of tools)
      expect(tool.options).toEqual({ codemode: false, namespace: 'opentowork' })
  })

  it('validates the input with a Standard Schema that converts to JSON Schema', async () => {
    const [tool] = await registeredTools()
    const standard = tool?.input['~standard']
    expect(await standard?.validate(analysis)).not.toHaveProperty('issues')
    expect(await standard?.validate({ ...analysis, criteria: [] })).toHaveProperty('issues')
    expect(standard).toHaveProperty('jsonSchema')
  })

  it('tells the model the score the panel shows', async () => {
    const [tool] = await registeredTools()
    // required_skills: 1 × 45, languages: 0.5 × 10, over 55 points.
    expect(await tool?.execute(analysis)).toEqual({
      content:
        'The panel shows the analysis with a match score of 91%. Do not repeat the criteria: the user sees them.',
    })
  })
})
