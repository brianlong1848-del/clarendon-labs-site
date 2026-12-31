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

// Thinking is always on for this model and counts toward max_tokens, so the cap
// has to hold the thinking and the answer. At 8,000 a long prompt was likely
// cut off before the answer was complete.
const MAX_TOKENS = 16_000

export async function askWithTool(system: string, tool: object, text: string, what: string, opts: { effort?: 'low' | 'medium' | 'high'; timeoutMs?: number } = {}): Promise<ToolAnswer> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('The advisor isn’t set up yet (ANTHROPIC_API_KEY is not set).')
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: ADVISOR_MODEL(), max_tokens: MAX_TOKENS, system,
      output_config: { effort: opts.effort ?? 'high' },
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
  // Shape only, never the text: it holds the household's figures.
  console.log(`[household] ${what}: stop ${body.stop_reason}, blocks ${blocks.map((b) => b.type).join('+') || 'none'}, tokens in ${body.usage?.input_tokens} out ${body.usage?.output_tokens}`)
  // A cut-off answer can look complete, so it is never used.
  if (body.stop_reason === 'max_tokens') throw new Error(`Claude ran out of room before finishing ${what}. Try again.`)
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
