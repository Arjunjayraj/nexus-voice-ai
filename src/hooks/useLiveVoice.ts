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
      text: 'Namaskara! Tap the orb and speak naturally in Kannada, Hindi, Hinglish, or English to manage inventory, record sales, update khata credit, or check daily reports.',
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
  const pendingToolsRef = useRef<ToolExecutionEvent[]>([]);
  const onSnapshotUpdateRef = useRef(onSnapshotUpdate);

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

  const appendTranscriptChunk = useCallback((role: 'user' | 'assistant', chunk: string) => {
    if (!chunk) return;
    setTranscript((prev) => {
      const last = prev[prev.length - 1];
      let nextText = chunk;
      if (last && last.role === role && last.isPartial) {
        nextText = last.text + chunk;
        setLiveCaption({ role, text: nextText });
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: nextText,
          timestamp: new Date().toISOString(),
        };
        return updated;
      }
      setLiveCaption({ role, text: nextText });
      return [
        ...prev,
        {
          id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: nextText,
          timestamp: new Date().toISOString(),
          isPartial: true,
        },
      ];
    });
  }, []);

  const finalizePartialTurns = useCallback((attachTools = false) => {
    setTranscript((prev) => {
      const next = prev.map((entry) =>
        entry.isPartial ? { ...entry, isPartial: false } : entry,
      );
      if (attachTools && pendingToolsRef.current.length > 0) {
        const toolsToAttach = [...pendingToolsRef.current];
        pendingToolsRef.current = [];
        for (let i = next.length - 1; i >= 0; i--) {
          if (next[i].role === 'assistant') {
            next[i] = {
              ...next[i],
              toolEvents: [...(next[i].toolEvents ?? []), ...toolsToAttach],
            };
            break;
          }
        }
      }
      return next;
    });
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

      finalizePartialTurns(true);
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
    finalizePartialTurns(true);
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
          finalizePartialTurns(true);
          updateStatus('listening');
        } else if (msg.type === 'tool_pending') {
          updateStatus('thinking');
        } else if (msg.type === 'tool_event' && msg.event) {
          const ev = msg.event;
          setToolEvents((prev) => [ev, ...prev].slice(0, 30));
          pendingToolsRef.current.push(ev);
          setTranscript((prev) => {
            const idx = [...prev].reverse().findIndex((item) => item.role === 'assistant');
            if (idx === -1) {
              return [
                ...prev,
                {
                  id: `sys-${ev.id}`,
                  role: 'assistant',
                  text: ev.summary,
                  timestamp: ev.timestamp,
                  isPartial: false,
                  toolEvents: [ev],
                },
              ];
            }
            const targetIdx = prev.length - 1 - idx;
            const copy = [...prev];
            copy[targetIdx] = {
              ...copy[targetIdx],
              toolEvents: [...(copy[targetIdx].toolEvents ?? []), ev],
            };
            pendingToolsRef.current = [];
            return copy;
          });
        } else if (msg.type === 'state_snapshot' && msg.snapshot) {
          onSnapshotUpdateRef.current(msg.snapshot);
        } else if (msg.type === 'turn_complete') {
          finalizePartialTurns(true);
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
  }, [appendTranscriptChunk, authToken, cleanupResources, finalizePartialTurns, languageMode, stopOutputPlayback, updateStatus]);

  const sendLiveText = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;

      setTranscript((prev) => [
        ...prev.map((e) => ({ ...e, isPartial: false })),
        {
          id: `user-${Date.now()}`,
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

        if (data.toolEvents && data.toolEvents.length > 0) {
          setToolEvents((prev) => [...data.toolEvents!, ...prev].slice(0, 30));
        }

        if (data.snapshot) {
          onSnapshotUpdateRef.current(data.snapshot);
        }

        const replyText = data.reply || 'Done.';
        setLiveCaption({ role: 'assistant', text: replyText });
        setTranscript((prev) => [
          ...prev,
          {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            text: replyText,
            timestamp: new Date().toISOString(),
            toolEvents: data.toolEvents,
          },
        ]);
        updateStatus('idle');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach assistant.';
        setErrorMessage(msg);
        setTranscript((prev) => [
          ...prev,
          {
            id: `sys-${Date.now()}`,
            role: 'system',
            text: msg,
            timestamp: new Date().toISOString(),
          },
        ]);
        updateStatus('idle');
      }
    },
    [authToken, languageMode, onUnauthorized, updateStatus],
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
