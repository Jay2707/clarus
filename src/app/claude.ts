import { Answer, buildPrompt, type Task } from '../rag/answer';
import type { Hit } from '../rag/types';

/** The page's own Claude access when Proviso is opened as a claude.ai artifact. */
type Sample = { json(prompt: string, options: { signal: AbortSignal }): Promise<unknown> };
declare global {
  interface Window {
    claude?: { use?(name: 'sample'): Promise<Sample | null> };
  }
}

export type Writer = { via: 'claude.ai'; sample: Sample } | { via: 'key'; key: string };

const KEY = 'proviso-key';

export async function hostedWriter(): Promise<Writer | undefined> {
  const sample = await window.claude?.use?.('sample').catch(() => null);
  return sample ? { via: 'claude.ai', sample } : undefined;
}

/** The key lives in sessionStorage: gone when the tab closes, and sent only to api.anthropic.com. */
export function savedKey(): Writer | undefined {
  try {
    const key = sessionStorage.getItem(KEY);
    return key ? { via: 'key', key } : undefined;
  } catch {
    return undefined;
  }
}

export function saveKey(key: string): Writer | undefined {
  try {
    if (key) sessionStorage.setItem(KEY, key);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage is blocked. The key still works until the page reloads.
  }
  return key ? { via: 'key', key } : undefined;
}

export async function write(writer: Writer, task: Task, input: string, hits: Hit[], signal: AbortSignal): Promise<Answer> {
  const { system, user } = buildPrompt(task, input, hits);

  if (writer.via === 'claude.ai') {
    try {
      return Answer.parse(await writer.sample.json(`${system}\n\n${user}`, { signal }));
    } catch (e) {
      throw new Error(HOSTED[(e as { code?: string }).code ?? ''] ?? 'Claude did not return a usable answer. Try again.');
    }
  }

  const [{ default: Anthropic }, { betaZodOutputFormat }] = await Promise.all([
    import('@anthropic-ai/sdk'),
    import('@anthropic-ai/sdk/helpers/beta/zod'),
  ]);
  const client = new Anthropic({ apiKey: writer.key, dangerouslyAllowBrowser: true });
  try {
    const reply = await client.beta.messages.parse(
      {
        model: 'claude-opus-5-6',
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium', format: betaZodOutputFormat(Answer) },
        system,
        messages: [{ role: 'user', content: user }],
      },
      { signal },
    );
    if (reply.stop_reason === 'refusal') throw new Error('Claude declined to answer this one. The clauses below still stand.');
    if (reply.stop_reason !== 'end_turn' || !reply.parsed_output) throw new Error('Claude did not return a usable answer. Try again.');
    return reply.parsed_output;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('That API key was not accepted. Check it and connect again.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Your API account is over its rate limit. Wait a minute and try again.');
    if (e instanceof Anthropic.APIUserAbortError) throw e;
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach the Claude API. Check your connection.');
    if (e instanceof Anthropic.APIError) throw new Error(`The Claude API returned an error (${e.status ?? 'unknown'}).`);
    throw e;
  }
}

const HOSTED: Record<string, string> = {
  not_granted: 'You chose not to let this page use Claude. The clauses below still stand.',
  sampling_disabled: 'Claude is not available for this account. The clauses below still stand.',
  rate_limited: 'You have reached a Claude usage limit. Try again later.',
  refused: 'Claude declined to answer this one. The clauses below still stand.',
};
