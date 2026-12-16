import type { Content, GenerateContentResponse, Part } from '@google/genai';
import type { DashboardSnapshot, LanguageMode, ToolExecutionEvent } from '../../shared/types.ts';
import { getGeminiClient } from './geminiClient.ts';
import { buildSystemInstruction, executeGeminiTool, nexusFunctionDeclarations } from './geminiTools.ts';
import { getDashboardSnapshot } from './operationsService.ts';

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('ECONNRESET')
  );
}

async function generateWithRetry(
  fn: () => Promise<GenerateContentResponse>,
  maxAttempts = 3,
): Promise<GenerateContentResponse> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || attempt === maxAttempts - 1) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function executeTextCommand(
  uid: string,
  command: string,
  languageMode: LanguageMode = 'auto',
): Promise<{
  reply: string;
  toolEvents: ToolExecutionEvent[];
  snapshot: DashboardSnapshot;
}> {
  const ai = getGeminiClient();
  const toolEvents: ToolExecutionEvent[] = [];
  const contents: Content[] = [{ role: 'user', parts: [{ text: command }] }];

  let finalReply = '';
  const maxTurns = 5;

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: buildSystemInstruction(uid, languageMode),
          tools: [{ functionDeclarations: nexusFunctionDeclarations }],
        },
      }),
    );

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (functionCalls && functionCalls.length > 0 && candidateContent) {
      contents.push(candidateContent);
      const responseParts: Part[] = [];

      for (const call of functionCalls) {
        const { responsePayload, event } = await executeGeminiTool(
          uid,
          call.name || '',
          (call.args as Record<string, unknown>) || {},
          'voice',
        );
        toolEvents.push(event);
        responseParts.push({
          functionResponse: {
            id: call.id,
            name: call.name || '',
            response: responsePayload,
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
      continue;
    }

    finalReply = (response.text ?? '').trim();
    break;
  }

  return {
    reply: finalReply || 'Operation processed. Please check the updated store dashboard.',
    toolEvents,
    snapshot: getDashboardSnapshot(uid),
  };
}
