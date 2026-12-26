// SERVER ONLY. One call to Claude that must answer through a tool, for the
// household advisor and the ideas finder.
//
// Same shape as the ad-insights narrative: raw Messages API (no SDK in this
// project). Forced tool_choice is rejected on the current Sonnet, so the
// prompt names the tool and strict: true keeps the arguments schema-valid;
// a safety decline is re-run on Anthropic's default fallback model.

export const ADVISOR_MODEL = () => process.env.HOUSEHOLD_ADVISOR_MODEL || 'claude-sonnet-5-5'
export const advisorConfigured = () => !!process.env.ANTHROPIC_API_KEY

export type ToolAnswer = { raw: unknown; model: string; fellBack: boolean; input_tokens: number | null; output_tokens: number | null }

export async function askWithTool(system: string, tool: object, text: string, what: string): Promise<ToolAnswer> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('The advisor isn’t set up yet (ANTHROPIC_API_KEY is not set).')
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(120_000),
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: ADVISOR_MODEL(), max_tokens: 8000, system,
      metadata: { user_id: 'household' },
      fallbacks: 'default',
      tools: [tool], tool_choice: { type: 'auto' },
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Claude couldn’t write ${what}: ${body?.error?.message ?? `HTTP ${res.status}`}`)
  if (body.stop_reason === 'refusal') throw new Error(`Claude declined to write ${what}.`)
  const blocks = (body.content ?? []) as { type: string; input?: Record<string, unknown>; text?: string }[]
  let raw: unknown = blocks.find((c) => c.type === 'tool_use')?.input
  if (!raw) {
    // Rarely the model answers in text; take the JSON object if there is one.
    const plain = blocks.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n')
    const json = plain.match(/\{[\s\S]*\}/)?.[0]
    try { raw = json ? JSON.parse(json) : undefined } catch { raw = undefined }
  }
  const fellBack = Array.isArray(body.usage?.iterations) && body.usage.iterations.some((e: { type?: string }) => e?.type === 'fallback_message')
  return { raw, model: String(body.model ?? ADVISOR_MODEL()), fellBack, input_tokens: body.usage?.input_tokens ?? null, output_tokens: body.usage?.output_tokens ?? null }
}
