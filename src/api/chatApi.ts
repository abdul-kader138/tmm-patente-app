import { api, isMissingEndpointError } from './client';
import type { UploadFile } from './client';

export type ChatThreadKey = 'support' | 'teacher';
export type ChatMessageKind = 'text' | 'image' | 'audio' | 'system';
export type ChatSender = 'user' | 'support';

export interface ChatMessageDto {
  id: string;
  kind: ChatMessageKind;
  from: ChatSender;
  text: string;
  attachmentUrl: string | null;
  fileName: string | null;
  createdAt: string;
}

export interface ChatThreadSnapshot {
  messages: ChatMessageDto[];
  unreadCount: number;
  supportOnline: boolean;
}

const THREAD_PARAM: Record<ChatThreadKey, string> = {
  support: 'support',
  teacher: 'teacher',
};

const SUPPORT_ROLES = ['teacher', 'admin', 'support', 'staff', 'instructor'];

function unwrapArray(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.messages)) return res.messages;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

function normalizeSender(raw: any): ChatSender {
  const value = String(raw?.sender_type ?? raw?.sender ?? raw?.from ?? raw?.role ?? 'user').toLowerCase();
  return SUPPORT_ROLES.includes(value) ? 'support' : 'user';
}

function normalizeKind(raw: any): ChatMessageKind {
  const explicit = String(raw?.kind ?? raw?.type ?? raw?.message_type ?? '').toLowerCase();
  if (explicit === 'image' || explicit === 'photo' || explicit === 'picture') return 'image';
  if (explicit === 'audio' || explicit === 'voice') return 'audio';
  if (explicit === 'system' || explicit === 'event') return 'system';

  const url = raw?.attachment_url ?? raw?.image_url ?? raw?.file_url ?? raw?.media_url;
  if (typeof url === 'string' && /\.(png|jpe?g|webp|gif)$/i.test(url)) return 'image';
  if (typeof url === 'string' && /\.(m4a|mp3|aac|ogg|wav)$/i.test(url)) return 'audio';
  return 'text';
}

/** Human "HH:mm" label used by the bubbles. */
export function chatTimeLabel(raw: string): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) {
    const now = new Date();
    return pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  }
  const clock = /T(\d{2}:\d{2})/.exec(text);
  if (clock) return clock[1];
  const plain = /^(\d{1,2}:\d{2})/.exec(text);
  if (plain) return plain[1];
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return pad2(parsed.getHours()) + ':' + pad2(parsed.getMinutes());
  }
  return text;
}

function pad2(value: number): string {
  return value < 10 ? '0' + String(value) : String(value);
}

export function normalizeChatMessage(raw: any, index = 0): ChatMessageDto {
  return {
    id: String(raw?.id ?? raw?.uuid ?? `m-${index + 1}`),
    kind: normalizeKind(raw),
    from: normalizeSender(raw),
    text: String(raw?.text ?? raw?.body ?? raw?.message ?? raw?.content ?? ''),
    attachmentUrl:
      raw?.attachment_url ?? raw?.image_url ?? raw?.file_url ?? raw?.media_url ?? null,
    fileName: raw?.attachment_name ?? raw?.file_name ?? raw?.filename ?? null,
    createdAt: String(raw?.created_at ?? raw?.sent_at ?? raw?.time ?? ''),
  };
}

export async function fetchChatThread(thread: ChatThreadKey = 'support'): Promise<ChatThreadSnapshot> {
  const res = await api.get<any>(`/api/v1/chat/messages?thread=${THREAD_PARAM[thread]}`, {
    timeoutMs: 10000,
  });

  const rawMessages = unwrapArray(res);

  return {
    messages: rawMessages.map((item, index) => normalizeChatMessage(item, index)),
    unreadCount: Number(res?.unread_count ?? res?.meta?.unread_count ?? 0) || 0,
    supportOnline: Boolean(res?.support_online ?? res?.online ?? true),
  };
}

/**
 * Reads the message out of a send response. Acknowledgement-only bodies (no id,
 * no content) return `null` so the caller keeps its optimistic bubble.
 */
function acceptedMessage(res: any): ChatMessageDto | null {
  let raw: any = null;
  if (res && typeof res === 'object') {
    if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) raw = res.data;
    else if (res.message && typeof res.message === 'object') raw = res.message;
    else raw = res;
  }
  if (!raw || typeof raw !== 'object') return null;

  const serverId = raw.id ?? raw.uuid;
  const hasContent = Boolean(
    raw.text ??
      raw.body ??
      raw.content ??
      raw.attachment_url ??
      raw.image_url ??
      raw.file_url ??
      raw.media_url,
  );
  if (serverId == null && !hasContent) return null;

  const dto = normalizeChatMessage(raw);
  return {
    ...dto,
    id:
      serverId != null
        ? dto.id
        : 'echo-' + String(Date.now()) + '-' + Math.random().toString(36).slice(2, 6),
  };
}

/**
 * Sends a text message. Returns `null` when the endpoint does not exist yet so
 * callers can keep the local echo (silent-fallback policy).
 */
export async function sendChatText(
  thread: ChatThreadKey,
  text: string,
): Promise<ChatMessageDto | null> {
  try {
    const res = await api.post<any>(
      '/api/v1/chat/messages',
      { thread: THREAD_PARAM[thread], message: text, type: 'text' },
      { timeoutMs: 12000 },
    );
    return acceptedMessage(res);
  } catch (error) {
    if (isMissingEndpointError(error)) return null;
    throw error;
  }
}

/**
 * Uploads a photo/voice note as multipart/form-data. Returns `null` when the
 * endpoint does not exist yet. Uses the same native XHR uploder as the avatar
 * (never RN fetch/FormData), so Android cannot reject the file part.
 */
export async function sendChatAttachment(
  thread: ChatThreadKey,
  file: UploadFile,
  caption?: string,
): Promise<ChatMessageDto | null> {
  try {
    const { data } = await api.uploadMultipart<any>(
      '/api/v1/chat/attachments',
      { thread: THREAD_PARAM[thread], caption: caption ?? '', attachment: file },
      { timeoutMs: 30000 },
    );
    return acceptedMessage(data);
  } catch (error) {
    if (isMissingEndpointError(error)) return null;
    throw error;
  }
}
