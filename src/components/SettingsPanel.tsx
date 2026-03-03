import { type PromptMode } from "./FrameCanvas";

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
  onExport: () => void;
  onReset: () => void;
  onDownloadModel: () => void;
  isSegmenting: boolean;
  isDownloading: boolean;
  hasVideo: boolean;
  hasMasks: boolean;
  promptCount: number;
  modelDownloaded: boolean | null;
}

const MODEL_OPTIONS = [
  { value: "tiny", label: "Tiny", desc: "Fastest" },
  { value: "small", label: "Small", desc: "Balanced" },
  { value: "base_plus", label: "Base+", desc: "Quality" },
  { value: "large", label: "Large", desc: "Best" },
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
  onExport,
  onReset,
  onDownloadModel,
  isSegmenting,
  isDownloading,
  hasVideo,
  hasMasks,
  promptCount,
  modelDownloaded,
}: SettingsPanelProps) {
  return (
    <div className="w-72 glass-strong flex flex-col overflow-y-auto rounded-none border-t-0 border-r-0 border-b-0">
      {/* Model Selection */}
      <Section title="Model">
        <div className="grid grid-cols-2 gap-1.5">
          {MODEL_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => onModelSizeChange(opt.value)}
              disabled={hasVideo}
              className={`px-3 py-2 text-xs rounded-xl transition-all duration-200 ${
                modelSize === opt.value
                  ? "text-white shadow-lg"
                  : "glass-button text-neutral-400"
              }`}
              style={
                modelSize === opt.value
                  ? {
                      background: "linear-gradient(135deg, rgba(124,58,237,0.4), rgba(124,58,237,0.2))",
                      border: "1px solid rgba(139,92,246,0.4)",
                      boxShadow: "0 0 16px rgba(124,58,237,0.15)",
                    }
                  : undefined
              }
            >
              <div className="font-medium">{opt.label}</div>
              <div className="text-[10px] opacity-60 mt-0.5">{opt.desc}</div>
            </button>
          ))}
        </div>
        {modelDownloaded === false && (
          <button
            onClick={onDownloadModel}
            disabled={isDownloading}
            className="accent-button w-full mt-3 px-4 py-2 text-xs font-medium rounded-xl text-white"
          >
            {isDownloading ? "Downloading model..." : "Download Model"}
          </button>
        )}
        {modelDownloaded === true && (
          <p className="text-[10px] text-emerald-400/70 mt-2 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
            Model ready
          </p>
        )}
      </Section>

      {/* Prompt Tools */}
      <Section title="Prompt Tool">
        <div className="flex flex-col gap-1.5">
          <ToolButton
            active={mode === "point_positive"}
            onClick={() => onModeChange("point_positive")}
            icon={<PlusIcon />}
            color="#34d399"
            label="Include Point"
            shortcut="click to include"
          />
          <ToolButton
            active={mode === "point_negative"}
            onClick={() => onModeChange("point_negative")}
            icon={<MinusIcon />}
            color="#f87171"
            label="Exclude Point"
            shortcut="click to exclude"
          />
          <ToolButton
            active={mode === "box"}
            onClick={() => onModeChange("box")}
            icon={<BoxIcon />}
            color="#a78bfa"
            label="Bounding Box"
            shortcut="drag to draw"
          />
        </div>
        {promptCount > 0 && (
          <p className="text-[11px] text-neutral-500 mt-3">
            <span className="text-violet-400 font-medium">{promptCount}</span> prompt{promptCount !== 1 ? "s" : ""} added
          </p>
        )}
      </Section>

      {/* Frame Navigation */}
      {hasVideo && (
        <Section title="Frame">
          <input
            type="range"
            min={0}
            max={Math.max(0, frameCount - 1)}
            value={frameIdx}
            onChange={(e) => onFrameChange(parseInt(e.target.value))}
          />
          <div className="flex justify-between text-[10px] text-neutral-500 mt-1.5">
            <span>0</span>
            <span className="text-neutral-400 font-mono">{frameIdx}</span>
            <span>{frameCount - 1}</span>
          </div>
        </Section>
      )}

      {/* Mask Overlay */}
      <Section title="Mask Overlay">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={maskOpacity}
          onChange={(e) => onMaskOpacityChange(parseFloat(e.target.value))}
        />
        <p className="text-[10px] text-neutral-500 text-center mt-1.5 font-mono">
          {Math.round(maskOpacity * 100)}%
        </p>
      </Section>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Actions */}
      <div className="p-4 space-y-2">
        <div className="glow-line mb-4" />
        <button
          onClick={onSegment}
          disabled={!hasVideo || isSegmenting || promptCount === 0}
          className="accent-button w-full px-4 py-2.5 text-sm font-medium rounded-xl text-white"
        >
          {isSegmenting ? "Segmenting..." : "Run Segmentation"}
        </button>
        <button
          onClick={onExport}
          disabled={!hasMasks || isSegmenting}
          className="success-button w-full px-4 py-2.5 text-sm font-medium rounded-xl text-white"
        >
          Export Masks
        </button>
        <button
          onClick={onReset}
          disabled={!hasVideo || isSegmenting}
          className="glass-button w-full px-4 py-2 text-xs font-medium rounded-xl text-neutral-400"
        >
          Reset Prompts
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="p-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
      <h3 className="text-[10px] font-semibold text-neutral-500 uppercase tracking-[0.15em] mb-3">
        {title}
      </h3>
      {children}
    </div>
  );
}

function ToolButton({
  active,
  onClick,
  icon,
  color,
  label,
  shortcut,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  color: string;
  label: string;
  shortcut: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 text-left rounded-xl transition-all duration-200 ${
        active ? "text-white" : "glass-button text-neutral-400"
      }`}
      style={
        active
          ? {
              background: `linear-gradient(135deg, ${color}18, ${color}08)`,
              border: `1px solid ${color}40`,
              boxShadow: `0 0 16px ${color}15`,
            }
          : undefined
      }
    >
      <span style={{ color: active ? color : "currentColor" }}>{icon}</span>
      <div>
        <div className="text-xs font-medium">{label}</div>
        <div className="text-[10px] opacity-50">{shortcut}</div>
      </div>
    </button>
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <circle cx="8" cy="8" r="6" />
      <line x1="8" y1="5.5" x2="8" y2="10.5" />
      <line x1="5.5" y1="8" x2="10.5" y2="8" />
    </svg>
  );
}

function MinusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <circle cx="8" cy="8" r="6" />
      <line x1="5.5" y1="8" x2="10.5" y2="8" />
    </svg>
  );
}

function BoxIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="2" width="12" height="12" rx="2" strokeDasharray="3 2" />
    </svg>
  );
}
