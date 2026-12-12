import { getActiveBearerToken } from './authSession';

export type AiAssistAction =
  | 'translate'
  | 'summarize'
  | 'suggestReplies'
  | 'improveGrammar'
  | 'rewriteTone'
  | 'explain';

export async function runAiAssist(params: {
  action: AiAssistAction;
  text?: string;
  targetLanguage?: string;
  tone?: string;
  messages?: { sender: string; text: string }[];
}): Promise<string> {
  const token = await getActiveBearerToken();
  const response = await fetch('/api/ai/assist', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const body = (await response.json().catch(() => ({}))) as {
    result?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(body.error || 'AI assistant request failed.');
  }
  return body.result || '';
}
