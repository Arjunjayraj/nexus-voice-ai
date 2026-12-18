import { useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardSnapshot, LanguageMode, ToolExecutionEvent } from '../../shared/types.ts';
import {
  base64Int16ToAudioBuffer,
  downsampleTo16k,
  float32ToInt16Base64,
} from '../utils/audioUtils.ts';

export type VoiceStatus = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  isPartial?: boolean;
  toolEvents?: ToolExecutionEvent[];
}

export interface LiveCaption {
  role: 'user' | 'assistant';
  text: string;
}

interface UseLiveVoiceOptions {
  authToken: string | null;
  languageMode: LanguageMode;
  onSnapshotUpdate: (snapshot: DashboardSnapshot) => void;
  onUnauthorized: () => void;
}

function playVoiceChime(ctx: AudioContext | null, kind: 'start' | 'end' | 'interrupt'): void {
  if (!ctx || ctx.state === 'closed') return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    if (kind === 'start') {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.11);
    } else if (kind === 'interrupt') {
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.exponentialRampToValueAtTime(523.25, now + 0.08);
    } else {
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(392.0, now + 0.12);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } catch {
    // Ignore audio context scheduling errors
  }
}

export function useLiveVoice({
  authToken,
  languageMode,
  onSnapshotUpdate,
  onUnauthorized,
}: UseLiveVoiceOptions) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [liveCaption, setLiveCaption] = useState<LiveCaption | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: 'Namaskara! Tap the orb and speak naturally in Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia, Hinglish, or English to manage inventory, record sales, update khata credit, or check daily reports.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [toolEvents, setToolEvents] = useState<ToolExecutionEvent[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const isMutedRef = useRef<boolean>(false);
  const statusRef = useRef<VoiceStatus>('idle');
  const activePartialTurnRef = useRef<{ role: 'user' | 'assistant'; text: string } | null>(null);
  const msgSeqRef = useRef<number>(0);
  const onSnapshotUpdateRef = useRef(onSnapshotUpdate);

  const nextEntryId = useCallback((prefix: string) => {
    msgSeqRef.current += 1;
    return `${prefix}-${Date.now()}-${msgSeqRef.current}`;
  }, []);

  useEffect(() => {
    onSnapshotUpdateRef.current = onSnapshotUpdate;
  }, [onSnapshotUpdate]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const updateStatus = useCallback((next: VoiceStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const stopOutputPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped source
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const appendTranscriptChunk = useCallback(
    (role: 'user' | 'assistant', chunk: string) => {
      if (!chunk) return;
      const nextCaptionText =
        activePartialTurnRef.current?.role === role
          ? activePartialTurnRef.current.text + chunk
          : chunk;
      activePartialTurnRef.current = { role, text: nextCaptionText };
      setLiveCaption({ role, text: nextCaptionText });

      const newId = nextEntryId(role);
      const nowIso = new Date().toISOString();

      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === role && last.isPartial) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: last.text + chunk,
            timestamp: nowIso,
          };
          return updated;
        }
        return [
          ...prev,
          {
            id: newId,
            role,
            text: chunk,
            timestamp: nowIso,
            isPartial: true,
          },
        ];
      });
    },
    [nextEntryId],
  );

  const finalizePartialTurns = useCallback(() => {
    activePartialTurnRef.current = null;
    setTranscript((prev) =>
      prev.map((entry) => {
        if (!entry.isPartial) return entry;
        const fallbackText =
          !entry.text.trim() && entry.toolEvents && entry.toolEvents.length > 0
            ? entry.toolEvents.map((t) => t.summary).join(' · ')
            : entry.text;
        return {
          ...entry,
          text: fallbackText,
          isPartial: false,
        };
      }),
    );
  }, []);

  const cleanupResources = useCallback(
    (playEndTone = false) => {
      stopOutputPlayback();

      if (playEndTone && outputCtxRef.current) {
        playVoiceChime(outputCtxRef.current, 'end');
      }

      if (processorRef.current) {
        try {
          processorRef.current.disconnect();
        } catch {
          // Ignore
        }
        processorRef.current = null;
      }

      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getTracks()) {
          track.stop();
        }
        mediaStreamRef.current = null;
      }

      if (inputCtxRef.current) {
        void inputCtxRef.current.close().catch(() => {});
        inputCtxRef.current = null;
      }

      if (outputCtxRef.current) {
        const ctxToClose = outputCtxRef.current;
        outputCtxRef.current = null;
        setTimeout(() => {
          void ctxToClose.close().catch(() => {});
        }, playEndTone ? 200 : 0);
      }

      inputAnalyserRef.current = null;
      outputAnalyserRef.current = null;

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }

      finalizePartialTurns();
    },
    [finalizePartialTurns, stopOutputPlayback],
  );

  const disconnect = useCallback(() => {
    const wasActive =
      statusRef.current === 'listening' ||
      statusRef.current === 'speaking' ||
      statusRef.current === 'thinking';
    cleanupResources(wasActive);
    setLiveCaption(null);
    updateStatus('idle');
  }, [cleanupResources, updateStatus]);

  const interruptSpeech = useCallback(() => {
    if (statusRef.current !== 'speaking') return;
    stopOutputPlayback();
    playVoiceChime(outputCtxRef.current, 'interrupt');
    finalizePartialTurns();
    updateStatus('listening');
  }, [finalizePartialTurns, stopOutputPlayback, updateStatus]);

  const connect = useCallback(async () => {
    if (
      statusRef.current === 'connecting' ||
      statusRef.current === 'listening' ||
      statusRef.current === 'speaking' ||
      statusRef.current === 'thinking'
    ) {
      return;
    }

    setErrorMessage(null);
    setLiveCaption(null);
    activePartialTurnRef.current = null;
    updateStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      if (inputCtx.state === 'suspended') await inputCtx.resume();
      if (outputCtx.state === 'suspended') await outputCtx.resume();

      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      const inputAnalyser = inputCtx.createAnalyser();
      inputAnalyser.fftSize = 64;
      inputAnalyser.smoothingTimeConstant = 0.78;
      inputAnalyserRef.current = inputAnalyser;

      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 64;
      outputAnalyser.smoothingTimeConstant = 0.78;
      outputAnalyser.connect(outputCtx.destination);
      outputAnalyserRef.current = outputAnalyser;

      if (!authToken) {
        throw new Error('Authentication required before starting live voice.');
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws/live?lang=${languageMode}&token=${encodeURIComponent(authToken)}`,
      );
      wsRef.current = ws;

      let micStarted = false;
      const startMicStreaming = () => {
        if (micStarted) return;
        micStarted = true;
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        source.connect(inputAnalyser);
        inputAnalyser.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const raw = event.inputBuffer.getChannelData(0);
          const resampled = downsampleTo16k(raw, inputCtx.sampleRate);
          const base64 = float32ToInt16Base64(resampled);
          ws.send(JSON.stringify({ type: 'audio', data: base64 }));
        };
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          status?: string;
          data?: string;
          text?: string;
          toolName?: string;
          event?: ToolExecutionEvent;
          snapshot?: DashboardSnapshot;
          error?: string;
        };

        if (msg.type === 'status' && msg.status === 'connected') {
          startMicStreaming();
          playVoiceChime(outputCtxRef.current, 'start');
          updateStatus('listening');
        } else if (msg.type === 'input_transcript' && msg.text) {
          setTranscript((prev) =>
            prev.map((e) => (e.role === 'assistant' && e.isPartial ? { ...e, isPartial: false } : e)),
          );
          appendTranscriptChunk('user', msg.text);
        } else if (msg.type === 'output_transcript' && msg.text) {
          setTranscript((prev) =>
            prev.map((e) => (e.role === 'user' && e.isPartial ? { ...e, isPartial: false } : e)),
          );
          appendTranscriptChunk('assistant', msg.text);
        } else if (msg.type === 'audio' && msg.data && outputCtxRef.current && outputAnalyserRef.current) {
          updateStatus('speaking');
          const ctx = outputCtxRef.current;
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          const audioBuffer = base64Int16ToAudioBuffer(ctx, msg.data, 24000);
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(outputAnalyserRef.current);

          const startAt = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
          source.start(startAt);
          nextStartTimeRef.current = startAt + audioBuffer.duration;
          activeSourcesRef.current.add(source);

          source.onended = () => {
            activeSourcesRef.current.delete(source);
            if (activeSourcesRef.current.size === 0 && statusRef.current === 'speaking') {
              updateStatus('listening');
            }
          };
        } else if (msg.type === 'interrupted') {
          stopOutputPlayback();
          finalizePartialTurns();
          updateStatus('listening');
        } else if (msg.type === 'tool_pending') {
          updateStatus('thinking');
        } else if (msg.type === 'tool_event' && msg.event) {
          const ev = msg.event;
          setToolEvents((prev) => [ev, ...prev.filter((t) => t.id !== ev.id)].slice(0, 30));

          const fallbackId = nextEntryId('assistant-tool');
          setTranscript((prev) => {
            const finalizedUsers = prev.map((e) =>
              e.role === 'user' && e.isPartial ? { ...e, isPartial: false } : e,
            );
            const last = finalizedUsers[finalizedUsers.length - 1];
            if (last && last.role === 'assistant') {
              const existingTools = last.toolEvents ?? [];
              if (existingTools.some((t) => t.id === ev.id)) {
                return finalizedUsers;
              }
              const copy = [...finalizedUsers];
              copy[copy.length - 1] = {
                ...last,
                toolEvents: [...existingTools, ev],
              };
              return copy;
            }
            return [
              ...finalizedUsers,
              {
                id: fallbackId,
                role: 'assistant',
                text: '',
                timestamp: ev.timestamp,
                isPartial: true,
                toolEvents: [ev],
              },
            ];
          });
        } else if (msg.type === 'state_snapshot' && msg.snapshot) {
          onSnapshotUpdateRef.current(msg.snapshot);
        } else if (msg.type === 'turn_complete') {
          finalizePartialTurns();
          if (activeSourcesRef.current.size === 0) {
            updateStatus('listening');
          }
        } else if (msg.type === 'error') {
          setErrorMessage(msg.error || 'Voice stream encountered an error.');
          cleanupResources(false);
          updateStatus('error');
        }
      };

      ws.onerror = () => {
        setErrorMessage('WebSocket connection to live voice service failed.');
        cleanupResources(false);
        updateStatus('error');
      };

      ws.onclose = () => {
        if (statusRef.current !== 'idle' && statusRef.current !== 'error') {
          cleanupResources(false);
          updateStatus('idle');
        }
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone access denied or unavailable. You can still type voice commands below.';
      setErrorMessage(msg);
      cleanupResources(false);
      updateStatus('error');
    }
  }, [
    appendTranscriptChunk,
    authToken,
    cleanupResources,
    finalizePartialTurns,
    languageMode,
    nextEntryId,
    stopOutputPlayback,
    updateStatus,
  ]);

  const sendLiveText = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;

      activePartialTurnRef.current = null;
      const userMsgId = nextEntryId('user');
      setTranscript((prev) => [
        ...prev.map((e) => (e.isPartial ? { ...e, isPartial: false } : e)),
        {
          id: userMsgId,
          role: 'user',
          text: clean,
          timestamp: new Date().toISOString(),
        },
      ]);
      setLiveCaption({ role: 'user', text: clean });

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        updateStatus('thinking');
        wsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
        return;
      }

      updateStatus('thinking');
      setErrorMessage(null);
      try {
        const res = await fetch('/api/assistant/execute', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ command: clean, languageMode }),
        });
        if (res.status === 401) {
          onUnauthorized();
          throw new Error('Session expired. Please sign in again.');
        }
        const data = (await res.json()) as {
          ok: boolean;
          reply?: string;
          toolEvents?: ToolExecutionEvent[];
          snapshot?: DashboardSnapshot;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Failed to execute command.');
        }

        const uniqueTools = (data.toolEvents ?? []).filter(
          (ev, idx, arr) => arr.findIndex((t) => t.id === ev.id) === idx,
        );

        if (uniqueTools.length > 0) {
          const incomingIds = new Set(uniqueTools.map((t) => t.id));
          setToolEvents((prev) => [
            ...uniqueTools,
            ...prev.filter((t) => !incomingIds.has(t.id)),
          ].slice(0, 30));
        }

        if (data.snapshot) {
          onSnapshotUpdateRef.current(data.snapshot);
        }

        const replyText = data.reply || 'Done.';
        const assistantMsgId = nextEntryId('assistant');
        setLiveCaption({ role: 'assistant', text: replyText });
        setTranscript((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: 'assistant',
            text: replyText,
            timestamp: new Date().toISOString(),
            toolEvents: uniqueTools.length > 0 ? uniqueTools : undefined,
          },
        ]);
        updateStatus('idle');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach assistant.';
        const sysMsgId = nextEntryId('sys');
        setErrorMessage(msg);
        setTranscript((prev) => [
          ...prev,
          {
            id: sysMsgId,
            role: 'system',
            text: msg,
            timestamp: new Date().toISOString(),
          },
        ]);
        updateStatus('idle');
      }
    },
    [authToken, languageMode, nextEntryId, onUnauthorized, updateStatus],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const getFrequencyBands = useCallback((bandCount = 28): Uint8Array => {
    const out = new Uint8Array(bandCount);
    const activeAnalyser =
      statusRef.current === 'speaking' ? outputAnalyserRef.current : inputAnalyserRef.current;

    if (!activeAnalyser) return out;
    const raw = new Uint8Array(activeAnalyser.frequencyBinCount);
    activeAnalyser.getByteFrequencyData(raw);
    const step = Math.max(1, Math.floor(raw.length / bandCount));
    for (let i = 0; i < bandCount; i++) {
      out[i] = raw[Math.min(raw.length - 1, i * step)] ?? 0;
    }
    return out;
  }, []);

  useEffect(() => {
    return () => {
      cleanupResources(false);
    };
  }, [cleanupResources]);

  return {
    status,
    isMuted,
    errorMessage,
    liveCaption,
    transcript,
    toolEvents,
    connect,
    disconnect,
    interruptSpeech,
    toggleMute,
    sendLiveText,
    getFrequencyBands,
    clearError: () => setErrorMessage(null),
  };
}
