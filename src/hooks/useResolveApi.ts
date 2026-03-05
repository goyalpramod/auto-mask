const RESOLVE_PORT = 56070;
const RESOLVE_URL = `http://127.0.0.1:${RESOLVE_PORT}`;

async function resolveRpc<T>(func: string, params?: Record<string, unknown>): Promise<T> {
  const body = JSON.stringify({ func, ...params });
  const res = await fetch(RESOLVE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!res.ok) {
    throw new Error(`Resolve RPC failed: HTTP ${res.status}`);
  }
  const data = await res.json();
  if (data.error) {
    throw new Error(data.message || "Unknown Resolve error");
  }
  return data as T;
}

export interface TrackInfo {
  index: number;
  name: string;
}

export interface TimelineInfo {
  name: string;
  frameRate: number;
  startFrame: number;
  videoTracks: TrackInfo[];
  audioTracks: TrackInfo[];
}

export interface ClipInfo {
  index: number;
  name: string;
  startFrame: number;
  endFrame: number;
  duration: number;
  startSeconds: number;
  endSeconds: number;
  filePath?: string;
  resolution?: string;
  fps?: string;
}

export interface ClipListResponse {
  clips: ClipInfo[];
  trackIndex: number;
}

export interface RenderResult {
  filePath: string;
  markIn: number;
  markOut: number;
}

export interface ImportResult {
  imported: number;
  folder: string;
  maskDir: string;
}

export async function pingResolve(): Promise<boolean> {
  try {
    await resolveRpc<{ message: string }>("Ping");
    return true;
  } catch {
    return false;
  }
}

export async function getTimelineInfo(): Promise<TimelineInfo> {
  return resolveRpc<TimelineInfo>("GetTimelineInfo");
}

export async function getVideoClips(trackIndex: number = 1): Promise<ClipListResponse> {
  return resolveRpc<ClipListResponse>("GetVideoClips", { trackIndex });
}

export async function getSelectedClip(): Promise<ClipInfo> {
  return resolveRpc<ClipInfo>("GetSelectedClip");
}

export async function renderClip(markIn: number, markOut: number): Promise<RenderResult> {
  return resolveRpc<RenderResult>("RenderClip", { markIn, markOut });
}

export async function importMasksToResolve(maskDir: string): Promise<ImportResult> {
  return resolveRpc<ImportResult>("ImportMasks", { maskDir });
}

export async function exitResolveServer(): Promise<void> {
  try {
    await resolveRpc("Exit");
  } catch {
    // Server shuts down, connection may drop
  }
}
