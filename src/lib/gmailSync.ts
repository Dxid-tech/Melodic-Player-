const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface GmailSyncedMessage {
  id: string;
  threadId?: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  musicUrls: string[];
}

export interface GmailSyncSummary {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
  messages: GmailSyncedMessage[];
  syncedAt: number;
}

export class GmailAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'GmailAuthError';
    this.status = status;
  }
}

function extractMusicUrls(text: string): string[] {
  const matches =
    text.match(
      /https?:\/\/(?:(?:music\.)?youtube\.com\/(?:watch\?[^\s<>"']+|playlist\?[^\s<>"']+)|youtu\.be\/[\w-]+|soundcloud\.com\/[^\s<>"']+)/gi
    ) || [];
  return Array.from(new Set(matches.map((u) => u.replace(/[).,;!?]+$/, ''))));
}

async function handleGmailError(res: Response): Promise<never> {
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body?.error?.message || '';
  } catch {
    // Ignore parse failure
  }
  if (res.status === 401) {
    throw new GmailAuthError(
      detail || 'La sesión de Gmail caducó. Vuelve a iniciar sesión con Google.',
      401
    );
  }
  if (res.status === 403) {
    throw new GmailAuthError(
      detail || 'Faltan permisos de lectura de Gmail. Vuelve a autorizar tu cuenta.',
      403
    );
  }
  throw new Error(detail || `Gmail API error (HTTP ${res.status})`);
}

export async function fetchGmailSyncSummary(
  accessToken: string,
  signal?: AbortSignal
): Promise<GmailSyncSummary> {
  const headers = { Authorization: `Bearer ${accessToken}` };

  const profileRes = await fetch(`${GMAIL_API_BASE}/profile`, { headers, signal });
  if (!profileRes.ok) {
    await handleGmailError(profileRes);
  }
  const profile = (await profileRes.json()) as {
    emailAddress?: string;
    messagesTotal?: number;
    threadsTotal?: number;
  };

  const query = '(youtube.com OR youtu.be OR soundcloud.com OR playlist OR music OR album) -in:chats';
  const listParams = new URLSearchParams({
    maxResults: '8',
    q: query,
  });
  let listRes = await fetch(`${GMAIL_API_BASE}/messages?${listParams.toString()}`, { headers, signal });
  if (!listRes.ok) {
    await handleGmailError(listRes);
  }
  let listData = (await listRes.json()) as { messages?: Array<{ id: string; threadId?: string }> };

  // Fallback to latest inbox messages if no music-specific emails matched
  if (!listData.messages?.length) {
    const fallbackParams = new URLSearchParams({ maxResults: '6' });
    listRes = await fetch(`${GMAIL_API_BASE}/messages?${fallbackParams.toString()}`, { headers, signal });
    if (listRes.ok) {
      listData = (await listRes.json()) as { messages?: Array<{ id: string; threadId?: string }> };
    }
  }

  const refs = (listData.messages || []).slice(0, 6);
  const messages = await Promise.all(
    refs.map(async (ref): Promise<GmailSyncedMessage | null> => {
      try {
        const msgParams = new URLSearchParams({
          format: 'metadata',
          metadataHeaders: 'Subject',
        });
        msgParams.append('metadataHeaders', 'From');
        msgParams.append('metadataHeaders', 'Date');

        const msgRes = await fetch(
          `${GMAIL_API_BASE}/messages/${encodeURIComponent(ref.id)}?${msgParams.toString()}`,
          { headers, signal }
        );
        if (!msgRes.ok) return null;
        const msgData = (await msgRes.json()) as {
          id?: string;
          threadId?: string;
          snippet?: string;
          payload?: { headers?: Array<{ name?: string; value?: string }> };
        };
        const hdrs = msgData.payload?.headers || [];
        const getHdr = (name: string) =>
          hdrs.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

        const subject = getHdr('Subject') || '(Sin asunto)';
        const from = getHdr('From') || '';
        const date = getHdr('Date') || '';
        const snippet = String(msgData.snippet || '').trim();
        const musicUrls = extractMusicUrls(`${subject} ${snippet}`);

        return {
          id: msgData.id || ref.id,
          threadId: msgData.threadId || ref.threadId,
          subject,
          from,
          date,
          snippet,
          musicUrls,
        };
      } catch {
        return null;
      }
    })
  );

  return {
    emailAddress: String(profile.emailAddress || '').trim(),
    messagesTotal: Number(profile.messagesTotal || 0),
    threadsTotal: Number(profile.threadsTotal || 0),
    messages: messages.filter((m): m is GmailSyncedMessage => Boolean(m)),
    syncedAt: Date.now(),
  };
}
