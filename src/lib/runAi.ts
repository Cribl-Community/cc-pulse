/* Spec 078 D10: Ask AI about one run. Text answers only: nothing is parsed into actions. */
import { aiThread, AI_SYSTEM_PROMPT, type AiMessage } from './runDoctor';

export type RunComplete<A> = (ai: A, system: string, user: string | AiMessage[]) => Promise<string>;

/** AI is off when an external provider has no key saved. Cribl AI uses the org's own settings. */
export const aiIsOff = (ai: { provider: string; apiKeySet?: boolean }) => ai.provider !== 'cribl' && !ai.apiKeySet;

/** One turn: the whole history (digest, earlier turns, the new question) goes to complete() as messages. */
export async function askAboutRun<A>(complete: RunComplete<A>, ai: A, digest: string, turns: AiMessage[], question?: string): Promise<AiMessage[]> {
  // No question: the digest itself is the first user message, so the first call is [digest].
  const next: AiMessage[] = question ? [...turns, { role: 'user', content: question }] : turns;
  const answer = await complete(ai, AI_SYSTEM_PROMPT, aiThread(digest, next));
  return [...next, { role: 'assistant', content: answer }];
}
