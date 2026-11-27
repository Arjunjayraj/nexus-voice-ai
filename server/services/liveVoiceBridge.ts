import { Modality, type LiveServerMessage } from '@google/genai';
import type { WebSocket } from 'ws';
import type { LanguageMode } from '../../shared/types.ts';
import { getGeminiClient } from './geminiClient.ts';
import { buildSystemInstruction, executeGeminiTool, nexusFunctionDeclarations } from './geminiTools.ts';
import { getDashboardSnapshot } from './operationsService.ts';

interface LiveSessionHandle {
  sendRealtimeInput: (input: { audio?: { data: string; mimeType: string }; text?: string }) => void;
  sendToolResponse: (params: {
    functionResponses: Array<{
      id?: string;
      name?: string;
      response: Record<string, unknown>;
    }>;
  }) => void;
  close: () => void;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

export async function handleLiveVoiceConnection(
  clientWs: WebSocket,
  languageMode: LanguageMode = 'auto',
): Promise<void> {
  let liveSession: LiveSessionHandle | null = null;
  let isClosing = false;

  try {
    const ai = getGeminiClient();

    sendJson(clientWs, {
      type: 'status',
      status: 'connecting',
      message: 'Connecting to Gemini Live Audio...',
    });

    const session = (await ai.live.connect({
      model: 'gemini-3.8-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: 'Zephyr',
            },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: nexusFunctionDeclarations }],
        systemInstruction: buildSystemInstruction(languageMode),
      },
      callbacks: {
        onopen: () => {
          sendJson(clientWs, {
            type: 'status',
            status: 'connected',
            message: 'Live voice session active',
          });
        },
        onmessage: async (message: LiveServerMessage) => {
          if (isClosing) return;

          const serverContent = message.serverContent;
          if (serverContent?.interrupted) {
            sendJson(clientWs, { type: 'interrupted' });
          }

          if (serverContent?.inputTranscription?.text) {
            sendJson(clientWs, {
              type: 'input_transcript',
              text: serverContent.inputTranscription.text,
            });
          }

          if (serverContent?.outputTranscription?.text) {
            sendJson(clientWs, {
              type: 'output_transcript',
              text: serverContent.outputTranscription.text,
            });
          }

          for (const part of serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              sendJson(clientWs, {
                type: 'audio',
                data: part.inlineData.data,
              });
            }
          }

          if (serverContent?.turnComplete) {
            sendJson(clientWs, { type: 'turn_complete' });
          }

          const calls = message.toolCall?.functionCalls;
          if (calls && calls.length > 0 && liveSession) {
            const functionResponses: Array<{
              id?: string;
              name?: string;
              response: Record<string, unknown>;
            }> = [];

            for (const call of calls) {
              const toolName = call.name || '';
              const args = (call.args as Record<string, unknown>) || {};
              sendJson(clientWs, {
                type: 'tool_pending',
                toolName,
                args,
              });

              const { responsePayload, event } = await executeGeminiTool(toolName, args, 'voice');
              sendJson(clientWs, {
                type: 'tool_event',
                event,
              });

              functionResponses.push({
                id: call.id,
                name: call.name,
                response: responsePayload,
              });
            }

            // Send refreshed snapshot directly after backend execution
            sendJson(clientWs, {
              type: 'state_snapshot',
              snapshot: getDashboardSnapshot(),
            });

            liveSession.sendToolResponse({ functionResponses });
          }
        },
        onerror: (err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Gemini Live connection error';
          sendJson(clientWs, {
            type: 'error',
            error: msg,
          });
        },
        onclose: () => {
          if (!isClosing) {
            sendJson(clientWs, {
              type: 'status',
              status: 'disconnected',
              message: 'Live voice session closed',
            });
          }
        },
      },
    })) as unknown as LiveSessionHandle;

    liveSession = session;

    // If client disconnected while connecting, close immediately
    if (isClosing) {
      liveSession.close();
      return;
    }

    sendJson(clientWs, {
      type: 'status',
      status: 'connected',
      message: 'Live voice session active',
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Failed to initialize Gemini Live session.';
    sendJson(clientWs, {
      type: 'error',
      error: errorMessage,
    });
    clientWs.close();
    return;
  }

  clientWs.on('message', (raw) => {
    if (!liveSession || isClosing) return;
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; data?: string; text?: string };
      if (msg.type === 'audio' && msg.data) {
        liveSession.sendRealtimeInput({
          audio: {
            data: msg.data,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } else if (msg.type === 'text' && msg.text) {
        liveSession.sendRealtimeInput({
          text: msg.text,
        });
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  clientWs.on('close', () => {
    isClosing = true;
    try {
      liveSession?.close();
    } catch {
      // Ignore close error
    }
    liveSession = null;
  });
}
