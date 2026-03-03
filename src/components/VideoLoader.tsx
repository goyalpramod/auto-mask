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
      if (selected) {
        onVideoSelected(selected as string);
      }
    } catch {
      // user cancelled
    }
  }, [onVideoSelected]);

  return (
    <div className="glass flex items-center gap-3 px-5 py-3 rounded-none border-t-0 border-x-0">
      <button
        onClick={handleOpen}
        disabled={isLoading}
        className="accent-button px-5 py-2 text-sm font-medium rounded-xl text-white"
      >
        {isLoading ? (
          <span className="flex items-center gap-2">
            <Spinner />
            Loading...
          </span>
        ) : (
          "Open Video"
        )}
      </button>
      {currentVideo && (
        <span className="text-sm text-neutral-400 truncate max-w-lg font-mono">
          {currentVideo.split("/").pop()}
        </span>
      )}
      <div className="flex-1" />
      <span className="text-[11px] font-medium tracking-widest text-neutral-500 uppercase">
        Auto-Mask
      </span>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}
