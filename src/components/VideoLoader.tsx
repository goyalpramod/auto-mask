import { useCallback } from "react";
import { open } from "@tauri-apps/plugin-dialog";

interface VideoLoaderProps {
  onVideoSelected: (path: string) => void;
  isLoading: boolean;
  currentVideo: string | null;
}

export default function VideoLoader({
  onVideoSelected,
  isLoading,
  currentVideo,
}: VideoLoaderProps) {
  const handleOpen = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: "Video",
            extensions: ["mp4", "mov", "avi", "mkv", "webm", "mxf"],
          },
        ],
      });
      if (selected) onVideoSelected(selected as string);
    } catch {
      /* user cancelled */
    }
  }, [onVideoSelected]);

  return (
    <div
      className="glass flex items-center gap-4 px-5 py-2.5"
      style={{ borderTop: "none", borderLeft: "none", borderRight: "none", borderRadius: 0 }}
    >
      <button
        onClick={handleOpen}
        disabled={isLoading}
        className="btn-accent px-5 py-[7px] text-[13px] flex items-center gap-2"
      >
        {isLoading && <span className="spinner inline-block w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full" />}
        {isLoading ? "Loading..." : "Open Video"}
      </button>

      {currentVideo ? (
        <span className="text-[13px] text-[var(--text-secondary)] truncate max-w-lg">
          {currentVideo.split("/").pop()}
        </span>
      ) : (
        <span className="text-[13px] text-[var(--text-tertiary)]">No file selected</span>
      )}

      <div className="flex-1" />
      <span className="text-[11px] font-medium tracking-[0.08em] text-[var(--text-tertiary)] uppercase">
        Auto-Mask
      </span>
    </div>
  );
}
