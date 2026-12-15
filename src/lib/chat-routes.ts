export interface ActiveChatTarget {
  kind: "listing" | "wanted";
  id: string;
  peerId: string;
}

const MAX_SEGMENT_LENGTH = 128;

export function getChatThreadKey(target: ActiveChatTarget): string {
  return `${target.kind}:${target.id}:${target.peerId}`;
}

export function encodeChatThreadId(target: ActiveChatTarget): string {
  return `${target.kind}~${encodeURIComponent(target.id)}~${encodeURIComponent(target.peerId)}`;
}

export function getChatThreadUrl(target: ActiveChatTarget): string {
  return `/chat/${encodeChatThreadId(target)}`;
}

export function parseChatThreadId(rawParam: string | null | undefined): ActiveChatTarget | null {
  if (!rawParam || typeof rawParam !== "string") return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawParam);
  } catch {
    return null;
  }

  let parts: string[];
  if (decoded.includes("~")) {
    parts = decoded.split("~");
  } else {
    const colonParts = decoded.split(":");
    if (colonParts.length !== 3) return null;
    parts = colonParts;
  }

  if (parts.length !== 3) return null;

  const [kindRaw, idRaw, peerRaw] = parts;
  if (kindRaw !== "listing" && kindRaw !== "wanted") return null;

  let id: string;
  let peerId: string;
  try {
    id = decodeURIComponent(idRaw).trim();
    peerId = decodeURIComponent(peerRaw).trim();
  } catch {
    return null;
  }

  if (!id || !peerId) return null;
  if (id.length > MAX_SEGMENT_LENGTH || peerId.length > MAX_SEGMENT_LENGTH) return null;

  return {
    kind: kindRaw,
    id,
    peerId,
  };
}
