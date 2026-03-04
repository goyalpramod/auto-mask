import { useState, useCallback, useEffect, useRef } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import VideoLoader from "./components/VideoLoader";
import FrameCanvas, {
  type PromptMode,
  type PointPrompt,
  type BoxPrompt,
} from "./components/FrameCanvas";
import SettingsPanel from "./components/SettingsPanel";
import ProgressBar from "./components/ProgressBar";
import {
  loadVideo,
  addPoints,
  addBox,
  runSegmentation,
  exportMasks,
  getFrameUrl,
  getMaskUrl,
  getModels,
  downloadModel,
  type VideoInfo,
  type SegmentEvent,
} from "./hooks/useBackendApi";
import {
  pingResolve,
  getTimelineInfo,
  getVideoClips,
  importMasksToResolve,
  type TimelineInfo,
  type ClipInfo,
} from "./hooks/useResolveApi";

type AppStatus = "idle" | "loading" | "ready" | "segmenting" | "done" | "error";

export default function App() {
  const [status, setStatus] = useState<AppStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [videoPath, setVideoPath] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);

  const [modelSize, setModelSize] = useState("small");
  const [mode, setMode] = useState<PromptMode>("point_positive");
  const [maskOpacity, setMaskOpacity] = useState(0.5);
  const [frameIdx, setFrameIdx] = useState(0);

  const [points, setPoints] = useState<PointPrompt[]>([]);
  const [boxes, setBoxes] = useState<BoxPrompt[]>([]);
  const [promptCount, setPromptCount] = useState(0);

  const [progress, setProgress] = useState(0);
  const [hasMasks, setHasMasks] = useState(false);
  const [maskVersion, setMaskVersion] = useState(0);

  const [modelDownloaded, setModelDownloaded] = useState<boolean | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const [resolveConnected, setResolveConnected] = useState(false);
  const [resolveTimeline, setResolveTimeline] = useState<TimelineInfo | null>(null);
  const [resolveClips, setResolveClips] = useState<ClipInfo[]>([]);
  const [lastExportDir, setLastExportDir] = useState<string | null>(null);

  const cancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    getModels()
      .then((res) => {
        const info = res.models[modelSize];
        setModelDownloaded(info?.downloaded ?? null);
      })
      .catch(() => setModelDownloaded(null));
  }, [modelSize]);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const connected = await pingResolve();
      if (!cancelled) setResolveConnected(connected);
    };
    poll();
    const id = setInterval(poll, 5000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const handleRefreshResolve = useCallback(async () => {
    try {
      const connected = await pingResolve();
      setResolveConnected(connected);
      if (!connected) return;
      const info = await getTimelineInfo();
      setResolveTimeline(info);
      if (info.videoTracks.length > 0) {
        const clipList = await getVideoClips(1);
        setResolveClips(clipList.clips);
      }
    } catch {
      setResolveConnected(false);
    }
  }, []);

  const handleImportToResolve = useCallback(async () => {
    if (!lastExportDir) {
      setError("Export masks first before importing to Resolve");
      return;
    }
    try {
      const result = await importMasksToResolve(lastExportDir);
      setError(null);
      alert(`Imported ${result.imported} masks into Resolve Media Pool > ${result.folder}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [lastExportDir]);

  const handleDownloadModel = useCallback(async () => {
    setIsDownloading(true);
    setError(null);
    try {
      await downloadModel(modelSize);
      setModelDownloaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsDownloading(false);
    }
  }, [modelSize]);

  const handleVideoSelected = useCallback(
    async (path: string) => {
      setError(null);
      setStatus("loading");
      setVideoPath(path);
      setPoints([]);
      setBoxes([]);
      setPromptCount(0);
      setHasMasks(false);
      setFrameIdx(0);
      setMaskVersion(0);

      try {
        const info = await loadVideo(path, modelSize);
        setVideoInfo(info);
        setModelDownloaded(true);
        setStatus("ready");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("No such file") || msg.includes("download")) {
          setModelDownloaded(false);
          setError("Model not downloaded yet. Click \"Download Model\" in the sidebar.");
        } else {
          setError(msg);
        }
        setStatus("error");
      }
    },
    [modelSize]
  );

  const handleLoadClipFromResolve = useCallback(
    async (clip: ClipInfo) => {
      if (!clip.filePath) {
        setError("Selected clip has no source file path");
        return;
      }
      await handleVideoSelected(clip.filePath);
    },
    [handleVideoSelected]
  );

  const handlePointClick = useCallback(
    async (x: number, y: number, label: 1 | 0) => {
      if (status !== "ready" && status !== "done") return;
      setPoints((prev) => [...prev, { x, y, label }]);
      try {
        await addPoints(frameIdx, [[x, y]], [label]);
        setPromptCount((c) => c + 1);
        setMaskVersion((v) => v + 1);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [status, frameIdx]
  );

  const handleBoxDraw = useCallback(
    async (box: BoxPrompt) => {
      if (status !== "ready" && status !== "done") return;
      setBoxes((prev) => [...prev, box]);
      try {
        await addBox(frameIdx, [box.x1, box.y1, box.x2, box.y2]);
        setPromptCount((c) => c + 1);
        setMaskVersion((v) => v + 1);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [status, frameIdx]
  );

  const handleSegment = useCallback(() => {
    setStatus("segmenting");
    setProgress(0);
    setError(null);
    const cancel = runSegmentation(
      (event: SegmentEvent) => {
        if (event.progress !== undefined) setProgress(event.progress);
        if (event.done) {
          setStatus("done");
          setHasMasks(true);
          setMaskVersion((v) => v + 1);
          cancelRef.current = null;
        }
        if (event.error) {
          setError(event.error);
          setStatus("error");
          cancelRef.current = null;
        }
      },
      (errMsg) => {
        setError(errMsg);
        setStatus("error");
        cancelRef.current = null;
      }
    );
    cancelRef.current = cancel;
  }, []);

  const handleCancelSegment = useCallback(() => {
    if (cancelRef.current) {
      cancelRef.current();
      cancelRef.current = null;
    }
    setStatus("ready");
    setProgress(0);
  }, []);

  const handleExport = useCallback(async () => {
    try {
      const dir = await save({ title: "Choose export directory", defaultPath: "masks" });
      if (!dir) return;
      const result = await exportMasks(dir);
      setError(null);
      setLastExportDir(result.output_dir);
      alert(`Exported ${result.frames_exported} mask frames to:\n${result.output_dir}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const handleReset = useCallback(() => {
    setPoints([]);
    setBoxes([]);
    setPromptCount(0);
    setHasMasks(false);
    setMaskVersion(0);
    setProgress(0);
    setStatus("ready");
    setError(null);
  }, []);

  const frameUrl =
    videoInfo && (status === "ready" || status === "done" || status === "segmenting")
      ? getFrameUrl(frameIdx)
      : null;

  const maskUrl =
    hasMasks || promptCount > 0
      ? `${getMaskUrl(frameIdx)}?v=${maskVersion}`
      : null;

  return (
    <div className="h-screen flex flex-col" style={{ color: "var(--text-primary)" }}>
      <VideoLoader
        onVideoSelected={handleVideoSelected}
        isLoading={status === "loading"}
        currentVideo={videoPath}
      />

      {error && (
        <div
          className="mx-4 mt-2 px-4 py-2 rounded-[10px] text-[13px] flex items-center justify-between"
          style={{
            background: "rgba(255, 69, 58, 0.07)",
            border: "1px solid rgba(255, 69, 58, 0.12)",
          }}
        >
          <span style={{ color: "#ff6961" }}>{error}</span>
          <button
            onClick={() => setError(null)}
            className="ml-4 text-[11px]"
            style={{ color: "rgba(255,69,58,0.5)" }}
          >
            dismiss
          </button>
        </div>
      )}

      {status === "segmenting" && (
        <div className="px-5 py-3">
          <ProgressBar progress={progress} label="Segmenting video..." />
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <FrameCanvas
          frameUrl={frameUrl}
          maskUrl={maskUrl}
          mode={mode}
          maskOpacity={maskOpacity}
          onPointClick={handlePointClick}
          onBoxDraw={handleBoxDraw}
          points={points}
          boxes={boxes}
        />
        <SettingsPanel
          mode={mode}
          onModeChange={setMode}
          modelSize={modelSize}
          onModelSizeChange={setModelSize}
          maskOpacity={maskOpacity}
          onMaskOpacityChange={setMaskOpacity}
          frameIdx={frameIdx}
          frameCount={videoInfo?.frame_count ?? 0}
          onFrameChange={setFrameIdx}
          onSegment={handleSegment}
          onCancelSegment={handleCancelSegment}
          onExport={handleExport}
          onReset={handleReset}
          onDownloadModel={handleDownloadModel}
          isSegmenting={status === "segmenting"}
          isDownloading={isDownloading}
          hasVideo={videoInfo !== null}
          hasMasks={hasMasks}
          promptCount={promptCount}
          modelDownloaded={modelDownloaded}
          resolveConnected={resolveConnected}
          resolveTimeline={resolveTimeline}
          resolveClips={resolveClips}
          onRefreshResolve={handleRefreshResolve}
          onLoadClipFromResolve={handleLoadClipFromResolve}
          onImportToResolve={handleImportToResolve}
          lastExportDir={lastExportDir}
        />
      </div>

      <div
        className="px-5 py-[5px] flex justify-between"
        style={{
          fontSize: 10,
          color: "var(--text-tertiary)",
          background: "rgba(28,28,30,0.5)",
          borderTop: "1px solid var(--separator)",
        }}
      >
        <span>
          {videoInfo
            ? `${videoInfo.width} × ${videoInfo.height}  ·  ${videoInfo.fps} fps  ·  ${videoInfo.frame_count} frames`
            : "No video loaded"}
        </span>
        <span className="uppercase tracking-wide">{status}</span>
      </div>
    </div>
  );
}
