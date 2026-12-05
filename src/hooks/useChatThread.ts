import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  ChatMessageDto,
  ChatThreadKey,
  fetchChatThread,
  sendChatAttachment,
  sendChatText,
} from '../api/chatApi';
import { ApiError, isMissingEndpointError } from '../api/client';
import type { UploadFile } from '../api/client';

export type ChatSendStatus = 'sending' | 'failed' | 'local';

/** A message typed in this device that the server has not acknowledged yet. */
export interface ChatOutgoing {
  id: string;
  kind: 'text' | 'image';
  text: string;
  attachmentUrl: string | null;
  fileName: string | null;
  createdAt: string;
  status: ChatSendStatus;
}

export interface ChatThreadItem {
  key: string;
  message: ChatMessageDto;
  /** Set only for messages typed here, so screens can show sending / retry state. */
  outgoing: ChatOutgoing | null;
}

interface PendingAttachment {
  file: UploadFile;
  caption?: string;
}

/** How often the thread re-reads the server while the screen is focused. */
const POLL_INTERVAL_MS = 5000;

function isoNow(): string {
  return new Date().toISOString();
}

/** Polling must not replace an unchanged thread, otherwise the list re-renders every tick. */
function sameThread(previous: ChatMessageDto[], next: ChatMessageDto[]): boolean {
  if (previous.length !== next.length) return false;
  return previous.every((message, index) => {
    const other = next[index];
    return (
      message.id === other.id &&
      message.text === other.text &&
      message.attachmentUrl === other.attachmentUrl &&
      message.createdAt === other.createdAt
    );
  });
}

/**
 * Chat thread state: server messages, optimistic outgoing messages with retry,
 * and background polling. Missing endpoints keep the design snapshot (`isDemo`).
 */
export function useChatThread(thread: ChatThreadKey) {
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [outgoing, setOutgoing] = useState<ChatOutgoing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [online, setOnline] = useState(true);

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const counterRef = useRef(0);
  const outgoingRef = useRef<ChatOutgoing[]>([]);
  const attachmentsRef = useRef<Map<string, PendingAttachment>>(new Map());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    outgoingRef.current = outgoing;
  }, [outgoing]);

  const load = useCallback(
    async (mode: 'initial' | 'poll' | 'manual') => {
      const requestId = ++requestIdRef.current;
      if (mode === 'manual') setRefreshing(true);

      try {
        const snapshot = await fetchChatThread(thread);
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setMessages((prev) => (sameThread(prev, snapshot.messages) ? prev : snapshot.messages));
        setUnreadCount(snapshot.unreadCount);
        setOnline(snapshot.supportOnline);
        setIsDemo(false);
        setError(null);
      } catch (err) {
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        if (isMissingEndpointError(err)) {
          setIsDemo(true);
        } else {
          setError(err instanceof ApiError ? err.message : 'Unable to load messages.');
        }
      } finally {
        if (mountedRef.current && requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [thread]
  );

  useFocusEffect(
    useCallback(() => {
      load('initial');
      const timer = setInterval(() => load('poll'), POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [load])
  );

  const deliver = useCallback(
    async (entry: ChatOutgoing) => {
      const attachment = attachmentsRef.current.get(entry.id);
      setOutgoing((prev) =>
        prev.map((item) => (item.id === entry.id ? { ...item, status: 'sending' } : item))
      );

      try {
        const dto =
          entry.kind === 'image' && attachment
            ? await sendChatAttachment(thread, attachment.file, attachment.caption)
            : await sendChatText(thread, entry.text);
        if (!mountedRef.current) return;

        if (dto) {
          setMessages((prev) => (prev.some((m) => m.id === dto.id) ? prev : [...prev, dto]));
          setOutgoing((prev) => prev.filter((item) => item.id !== entry.id));
          attachmentsRef.current.delete(entry.id);
          setIsDemo(false);
          setError(null);
        } else {
          // The endpoint does not exist yet: keep the local echo, never mark it failed.
          setOutgoing((prev) =>
            prev.map((item) => (item.id === entry.id ? { ...item, status: 'local' } : item))
          );
        }
      } catch {
        if (!mountedRef.current) return;
        setOutgoing((prev) =>
          prev.map((item) => (item.id === entry.id ? { ...item, status: 'failed' } : item))
        );
      }
    },
    [thread]
  );

  const sendText = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      counterRef.current += 1;
      const entry: ChatOutgoing = {
        id: 'local-' + String(Date.now()) + '-' + String(counterRef.current),
        kind: 'text',
        text: trimmed,
        attachmentUrl: null,
        fileName: null,
        createdAt: isoNow(),
        status: 'sending',
      };
      setOutgoing((prev) => [...prev, entry]);
      deliver(entry);
    },
    [deliver]
  );

  const sendAttachment = useCallback(
    (file: UploadFile, caption?: string) => {
      counterRef.current += 1;
      const id = 'local-' + String(Date.now()) + '-' + String(counterRef.current);
      attachmentsRef.current.set(id, { file, caption });
      const entry: ChatOutgoing = {
        id,
        kind: 'image',
        text: caption ?? '',
        attachmentUrl: file.uri,
        fileName: file.name,
        createdAt: isoNow(),
        status: 'sending',
      };
      setOutgoing((prev) => [...prev, entry]);
      deliver(entry);
    },
    [deliver]
  );

  const retry = useCallback(
    (id: string) => {
      const entry = outgoingRef.current.find((item) => item.id === id);
      if (!entry || entry.status === 'sending') return;
      deliver(entry);
    },
    [deliver]
  );

  const items = useMemo<ChatThreadItem[]>(() => {
    const list: ChatThreadItem[] = messages.map((message, index) => ({
      key: 'srv-' + message.id + '-' + String(index),
      message,
      outgoing: null,
    }));

    outgoing.forEach((entry) => {
      list.push({
        key: entry.id,
        message: {
          id: entry.id,
          kind: entry.kind,
          from: 'user',
          text: entry.text,
          attachmentUrl: entry.attachmentUrl,
          fileName: entry.fileName,
          createdAt: entry.createdAt,
        },
        outgoing: entry,
      });
    });

    return list;
  }, [messages, outgoing]);

  const refresh = useCallback(() => load('manual'), [load]);

  return {
    items,
    loading,
    refreshing,
    error,
    isDemo,
    unreadCount,
    online,
    sendText,
    sendAttachment,
    retry,
    refresh,
  };
}
