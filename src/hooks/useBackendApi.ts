const API_BASE = "http://127.0.0.1:42069/api";

export interface VideoInfo {
  frame_count: number;
  width: number;
  height: number;
  fps: number;
  duration: number;
  frames_dir: string;
}

export interface PromptResponse {
  obj_id: number;
  frame_idx: number;
}

export interface SegmentEvent {
  frame_idx?: number;
  progress?: number;
  objects?: number[];
  done?: boolean;
  total_frames?: number;
  error?: string;
}

export interface ExportResult {
  frames_exported: number;
  output_dir: string;
}

export interface EngineStatus {
  status: string;
  engine: {
    model_loaded: boolean;
    model_size: string;
    device: string;
    video_loaded: boolean;
    frame_count: number;
    prompts: number;
  };
}

async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(body.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

export function getFrameUrl(idx: number): string {
  return `${API_BASE}/frames/${idx}`;
}

export function getMaskUrl(idx: number): string {
  return `${API_BASE}/masks/${idx}`;
}

export async function loadVideo(
  videoPath: string,
  modelSize: string = "small",
  maxLongEdge: number = 1024
): Promise<VideoInfo> {
  return apiFetch<VideoInfo>("/load-video", {
    method: "POST",
    body: JSON.stringify({
      video_path: videoPath,
      model_size: modelSize,
      max_long_edge: maxLongEdge,
    }),
  });
}

export async function addPoints(
  frameIdx: number,
  points: number[][],
  labels: number[],
  objId?: number
): Promise<PromptResponse> {
  return apiFetch<PromptResponse>("/add-points", {
    method: "POST",
    body: JSON.stringify({
      frame_idx: frameIdx,
      points,
      labels,
      obj_id: objId ?? null,
    }),
  });
}

export async function addBox(
  frameIdx: number,
  box: number[],
  objId?: number
): Promise<PromptResponse> {
  return apiFetch<PromptResponse>("/add-box", {
    method: "POST",
    body: JSON.stringify({
      frame_idx: frameIdx,
      box,
      obj_id: objId ?? null,
    }),
  });
}

export function runSegmentation(
  onEvent: (event: SegmentEvent) => void,
  onError: (error: string) => void
): () => void {
  const controller = new AbortController();

  fetch(`${API_BASE}/segment`, {
    method: "POST",
    signal: controller.signal,
  })
    .then(async (res) => {
      if (!res.ok) {
        const body = await res.json().catch(() => ({ detail: res.statusText }));
        onError(body.detail || `HTTP ${res.status}`);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        onError("No response body");
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const match = line.match(/^data:\s*(.+)$/m);
          if (match) {
            try {
              onEvent(JSON.parse(match[1]));
            } catch {
              // skip malformed events
            }
          }
        }
      }
    })
    .catch((err) => {
      if (err.name !== "AbortError") {
        onError(err.message);
      }
    });

  return () => controller.abort();
}

export async function exportMasks(
  outputDir: string
): Promise<ExportResult> {
  return apiFetch<ExportResult>("/export", {
    method: "POST",
    body: JSON.stringify({ output_dir: outputDir }),
  });
}

export async function getStatus(): Promise<EngineStatus> {
  return apiFetch<EngineStatus>("/status");
}

export interface ModelInfo {
  model_id: string;
  downloaded: boolean;
}

export interface ModelsResponse {
  models: Record<string, ModelInfo>;
}

export async function getModels(): Promise<ModelsResponse> {
  return apiFetch<ModelsResponse>("/models");
}

export async function downloadModel(
  modelSize: string
): Promise<{ status: string; model_size: string }> {
  return apiFetch("/download-model", {
    method: "POST",
    body: JSON.stringify({ model_size: modelSize }),
  });
}
