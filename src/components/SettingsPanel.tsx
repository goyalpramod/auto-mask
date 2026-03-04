import { type PromptMode } from "./FrameCanvas";
import type { TimelineInfo, ClipInfo } from "../hooks/useResolveApi";

interface SettingsPanelProps {
  mode: PromptMode;
  onModeChange: (mode: PromptMode) => void;
  modelSize: string;
  onModelSizeChange: (size: string) => void;
  maskOpacity: number;
  onMaskOpacityChange: (v: number) => void;
  frameIdx: number;
  frameCount: number;
  onFrameChange: (idx: number) => void;
  onSegment: () => void;
  onCancelSegment: () => void;
  onExport: () => void;
  onExportVideo: () => void;
  onReset: () => void;
  onCleanupTempCache: () => void;
  onDeleteModelCache: () => void;
  onDownloadModel: () => void;
  isSegmenting: boolean;
  isDownloading: boolean;
  isCleaningCache: boolean;
  hasVideo: boolean;
  hasMasks: boolean;
  promptCount: number;
  activeObjectId: number | null;
  onStartNewObject: () => void;
  modelDownloaded: boolean | null;
  modelCachePath: string | null;
  resolveConnected: boolean;
  resolveTimeline: TimelineInfo | null;
  resolveClips: ClipInfo[];
  onRefreshResolve: () => void;
  onLoadClipFromResolve: (clip: ClipInfo) => void;
  onImportToResolve: () => void;
  lastExportDir: string | null;
}

const MODELS = [
  { value: "tiny", label: "Tiny", sub: "Fast" },
  { value: "small", label: "Small", sub: "Balanced" },
  { value: "base_plus", label: "Base+", sub: "Quality" },
  { value: "large", label: "Large", sub: "Best" },
];

export default function SettingsPanel({
  mode,
  onModeChange,
  modelSize,
  onModelSizeChange,
  maskOpacity,
  onMaskOpacityChange,
  frameIdx,
  frameCount,
  onFrameChange,
  onSegment,
  onCancelSegment,
  onExport,
  onExportVideo,
  onReset,
  onCleanupTempCache,
  onDeleteModelCache,
  onDownloadModel,
  isSegmenting,
  isDownloading,
  isCleaningCache,
  hasVideo,
  hasMasks,
  promptCount,
  activeObjectId,
  onStartNewObject,
  modelDownloaded,
  modelCachePath,
  resolveConnected,
  resolveTimeline,
  resolveClips,
  onRefreshResolve,
  onLoadClipFromResolve,
  onImportToResolve,
  lastExportDir,
}: SettingsPanelProps) {
  return (
    <div
      className="w-[268px] glass-panel flex flex-col overflow-y-auto"
      style={{ borderTop: "none", borderRight: "none", borderBottom: "none", borderRadius: 0 }}
    >
      {/* -- Resolve -- */}
      <Section title="DaVinci Resolve">
        <div className="flex items-center gap-2 mb-2">
          <span
            className="w-[6px] h-[6px] rounded-full"
            style={{ background: resolveConnected ? "var(--positive)" : "var(--negative)" }}
          />
          <span style={{ fontSize: 11, color: resolveConnected ? "var(--positive)" : "var(--text-tertiary)" }}>
            {resolveConnected
              ? resolveTimeline ? `Connected · ${resolveTimeline.name}` : "Connected"
              : "Not connected"}
          </span>
        </div>
        <button
          onClick={onRefreshResolve}
          className="btn-glass w-full px-3 py-[6px] text-[11px] mb-1.5"
        >
          {resolveConnected ? "Refresh Clips" : "Connect to Resolve"}
        </button>
        {resolveConnected && resolveClips.length > 0 && (
          <div className="flex flex-col gap-1 mt-1 max-h-[120px] overflow-y-auto">
            {resolveClips.map((clip) => (
              <button
                key={`${clip.index}-${clip.startFrame}`}
                onClick={() => onLoadClipFromResolve(clip)}
                disabled={!clip.filePath}
                className="w-full text-left px-2.5 py-[6px] rounded-[8px] transition-all duration-150"
                style={{
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid rgba(255,255,255,0.05)",
                  fontSize: 10.5,
                }}
                title={clip.filePath ?? "No file path"}
              >
                <div style={{ color: "var(--text-secondary)", fontWeight: 500 }} className="truncate">
                  {clip.name}
                </div>
                <div style={{ color: "var(--text-tertiary)", fontSize: 9.5, marginTop: 1 }}>
                  {clip.startSeconds.toFixed(1)}s – {clip.endSeconds.toFixed(1)}s
                  {clip.resolution ? ` · ${clip.resolution}` : ""}
                </div>
              </button>
            ))}
          </div>
        )}
        {resolveConnected && hasMasks && lastExportDir && (
          <button
            onClick={onImportToResolve}
            className="btn-teal w-full px-3 py-[6px] text-[11px] mt-2"
          >
            Import Masks to Resolve
          </button>
        )}
      </Section>

      {/* -- Model -- */}
      <Section title="Model">
        <div className="grid grid-cols-2 gap-[6px]">
          {MODELS.map((m) => {
            const active = modelSize === m.value;
            return (
              <button
                key={m.value}
                onClick={() => onModelSizeChange(m.value)}
                disabled={isSegmenting}
                className="px-3 py-[7px] text-[11px] rounded-[10px] transition-all duration-150"
                style={active ? {
                  background: "var(--accent-dim)",
                  border: "1px solid rgba(100,210,255,0.25)",
                  color: "var(--accent)",
                } : {
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.06)",
                  color: "var(--text-secondary)",
                }}
              >
                <div className="font-medium">{m.label}</div>
                <div style={{ fontSize: 9, opacity: 0.55, marginTop: 1 }}>{m.sub}</div>
              </button>
            );
          })}
        </div>
        {modelDownloaded === false && (
          <button
            onClick={onDownloadModel}
            disabled={isDownloading}
            className="btn-accent w-full mt-3 px-4 py-[7px] text-[12px]"
          >
            {isDownloading ? "Downloading..." : "Download Model"}
          </button>
        )}
        {modelDownloaded === true && (
          <div className="flex items-center gap-1.5 mt-2">
            <span className="w-[5px] h-[5px] rounded-full bg-[var(--positive)]" />
            <span style={{ fontSize: 10, color: "var(--positive)", opacity: 0.7 }}>Model cached</span>
          </div>
        )}
      </Section>

      <Section title="Maintenance">
        <button
          onClick={onCleanupTempCache}
          disabled={isCleaningCache}
          className="btn-glass w-full px-3 py-[6px] text-[11px] mb-1.5"
        >
          {isCleaningCache ? "Cleaning..." : "Cleanup Temp Cache"}
        </button>
        <button
          onClick={onDeleteModelCache}
          disabled={isCleaningCache}
          className="btn-glass w-full px-3 py-[6px] text-[11px]"
        >
          Delete Downloaded Models
        </button>
        <div style={{ fontSize: 10, color: "var(--text-tertiary)", marginTop: 8, wordBreak: "break-all" }}>
          Model cache: {modelCachePath ?? "unknown"}
        </div>
      </Section>

      {/* -- Tools -- */}
      <Section title="Tool">
        <div className="flex flex-col gap-[5px]">
          <Tool active={mode === "point_positive"} onClick={() => onModeChange("point_positive")}
            icon="+" color="var(--positive)" label="Include" sub="Click to add" />
          <Tool active={mode === "point_negative"} onClick={() => onModeChange("point_negative")}
            icon="−" color="var(--negative)" label="Exclude" sub="Click to remove" />
          <Tool active={mode === "box"} onClick={() => onModeChange("box")}
            icon="⬚" color="var(--accent)" label="Box" sub="Drag to draw" />
        </div>
        {promptCount > 0 && (
          <div className="mt-2.5" style={{ fontSize: 11, color: "var(--text-tertiary)" }}>
            <span style={{ color: "var(--accent)" }}>{promptCount}</span>
            {" "}prompt{promptCount !== 1 && "s"}
            {activeObjectId !== null ? (
              <span>
                {" "}· active object <span style={{ color: "var(--accent)" }}>#{activeObjectId}</span>
              </span>
            ) : null}
          </div>
        )}
        <button
          onClick={onStartNewObject}
          disabled={!hasVideo || isSegmenting}
          className="btn-glass w-full mt-2 px-3 py-[6px] text-[11px]"
        >
          Start New Object
        </button>
      </Section>

      {/* -- Frame -- */}
      {hasVideo && (
        <Section title="Frame">
          <input
            type="range"
            min={0}
            max={Math.max(0, frameCount - 1)}
            value={frameIdx}
            onChange={(e) => onFrameChange(parseInt(e.target.value))}
          />
          <div className="flex justify-between" style={{ fontSize: 10, color: "var(--text-tertiary)", marginTop: 2 }}>
            <span>0</span>
            <span style={{ color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>{frameIdx}</span>
            <span>{frameCount - 1}</span>
          </div>
        </Section>
      )}

      {/* -- Overlay -- */}
      <Section title="Mask Opacity">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={maskOpacity}
          onChange={(e) => onMaskOpacityChange(parseFloat(e.target.value))}
        />
        <div className="text-center" style={{ fontSize: 10, color: "var(--text-tertiary)", marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
          {Math.round(maskOpacity * 100)}%
        </div>
      </Section>

      <div className="flex-1" />

      {/* -- Actions -- */}
      <div className="p-4 flex flex-col gap-[7px]">
        <div className="divider mb-2" />

        {isSegmenting ? (
          <button onClick={onCancelSegment} className="btn-danger w-full px-4 py-[9px] text-[13px]">
            Cancel Segmentation
          </button>
        ) : (
          <button
            onClick={onSegment}
            disabled={!hasVideo || promptCount === 0}
            className="btn-accent w-full px-4 py-[9px] text-[13px]"
          >
            Run Segmentation
          </button>
        )}

        <button
          onClick={onExport}
          disabled={!hasMasks || isSegmenting}
          className="btn-teal w-full px-4 py-[9px] text-[13px]"
        >
          Export Masks
        </button>

        <button
          onClick={onExportVideo}
          disabled={!hasMasks || isSegmenting}
          className="btn-glass w-full px-4 py-[7px] text-[12px]"
        >
          Export Mask Video
        </button>

        <button
          onClick={onReset}
          disabled={!hasVideo || isSegmenting}
          className="btn-glass w-full px-4 py-[7px] text-[12px]"
        >
          Reset
        </button>
      </div>
    </div>
  );
}

/* ---- Sub-components ---- */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3.5" style={{ borderBottom: "1px solid var(--separator)" }}>
      <div style={{ fontSize: 10, fontWeight: 600, color: "var(--text-tertiary)", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function Tool({ active, onClick, icon, color, label, sub }: {
  active: boolean; onClick: () => void; icon: string; color: string; label: string; sub: string;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-3 py-[8px] rounded-[10px] text-left transition-all duration-150"
      style={active ? {
        background: `color-mix(in srgb, ${color} 10%, transparent)`,
        border: `1px solid color-mix(in srgb, ${color} 22%, transparent)`,
      } : {
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.05)",
      }}
    >
      <span
        className="w-6 h-6 flex items-center justify-center rounded-md text-sm font-medium"
        style={{
          background: active ? `color-mix(in srgb, ${color} 18%, transparent)` : "rgba(255,255,255,0.04)",
          color: active ? color : "var(--text-tertiary)",
        }}
      >
        {icon}
      </span>
      <div>
        <div style={{ fontSize: 12, fontWeight: 500, color: active ? color : "var(--text-secondary)" }}>{label}</div>
        <div style={{ fontSize: 9.5, color: "var(--text-tertiary)" }}>{sub}</div>
      </div>
    </button>
  );
}
