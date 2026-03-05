import { useRef, useState, useCallback, useEffect } from "react";

export type PromptMode = "point_positive" | "point_negative" | "box";

export interface PointPrompt {
  x: number;
  y: number;
  label: 1 | 0;
}

export interface BoxPrompt {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface FrameCanvasProps {
  frameUrl: string | null;
  maskUrl: string | null;
  mode: PromptMode;
  maskOpacity: number;
  onPointClick: (x: number, y: number, label: 1 | 0) => void;
  onBoxDraw: (box: BoxPrompt) => void;
  points: PointPrompt[];
  boxes: BoxPrompt[];
}

export default function FrameCanvas({
  frameUrl,
  maskUrl,
  mode,
  maskOpacity,
  onPointClick,
  onBoxDraw,
  points,
  boxes,
}: FrameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });
  const [drawBox, setDrawBox] = useState<{
    startX: number; startY: number; curX: number; curY: number;
  } | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const toImageCoords = useCallback(
    (clientX: number, clientY: number) => {
      const container = containerRef.current;
      if (!container || imgSize.w === 0) return null;
      const img = container.querySelector("img");
      if (!img) return null;
      const rect = img.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * imgSize.w;
      const y = ((clientY - rect.top) / rect.height) * imgSize.h;
      if (x < 0 || y < 0 || x > imgSize.w || y > imgSize.h) return null;
      return { x: Math.round(x), y: Math.round(y) };
    },
    [imgSize]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (mode !== "box") return;
      const c = toImageCoords(e.clientX, e.clientY);
      if (!c) return;
      setIsDrawing(true);
      setDrawBox({ startX: c.x, startY: c.y, curX: c.x, curY: c.y });
    },
    [mode, toImageCoords]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDrawing || !drawBox) return;
      const c = toImageCoords(e.clientX, e.clientY);
      if (!c) return;
      setDrawBox((p) => (p ? { ...p, curX: c.x, curY: c.y } : null));
    },
    [isDrawing, drawBox, toImageCoords]
  );

  const handleMouseUp = useCallback(() => {
    if (!isDrawing || !drawBox) return;
    setIsDrawing(false);
    const x1 = Math.min(drawBox.startX, drawBox.curX);
    const y1 = Math.min(drawBox.startY, drawBox.curY);
    const x2 = Math.max(drawBox.startX, drawBox.curX);
    const y2 = Math.max(drawBox.startY, drawBox.curY);
    if (x2 - x1 > 5 && y2 - y1 > 5) onBoxDraw({ x1, y1, x2, y2 });
    setDrawBox(null);
  }, [isDrawing, drawBox, onBoxDraw]);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      if (mode === "box") return;
      const c = toImageCoords(e.clientX, e.clientY);
      if (!c) return;
      onPointClick(c.x, c.y, mode === "point_positive" ? 1 : 0);
    },
    [mode, toImageCoords, onPointClick]
  );

  const handleImgLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    setImgSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
  }, []);

  const getOverlayStyle = useCallback((): React.CSSProperties => {
    const container = containerRef.current;
    if (!container) return {};
    const img = container.querySelector("img");
    if (!img) return {};
    const r = img.getBoundingClientRect();
    const cr = container.getBoundingClientRect();
    return { left: r.left - cr.left, top: r.top - cr.top, width: r.width, height: r.height };
  }, []);

  const [ov, setOv] = useState<React.CSSProperties>({});
  useEffect(() => {
    const u = () => setOv(getOverlayStyle());
    u();
    window.addEventListener("resize", u);
    return () => window.removeEventListener("resize", u);
  }, [getOverlayStyle, frameUrl, imgSize]);

  const s = (ov.width as number) / imgSize.w || 1;

  return (
    <div
      ref={containerRef}
      className={`relative flex-1 flex items-center justify-center overflow-hidden ${mode === "box" ? "cursor-crosshair" : "cursor-pointer"}`}
      style={{ background: "var(--bg-deep)" }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onClick={handleClick}
    >
      {frameUrl ? (
        <>
          <img
            src={frameUrl}
            alt="Frame"
            className="max-w-full max-h-full object-contain"
            style={{ borderRadius: 6, boxShadow: "0 4px 30px rgba(0,0,0,0.45)" }}
            onLoad={handleImgLoad}
            draggable={false}
          />

          {maskUrl && (
            <img
              src={maskUrl}
              alt="Mask"
              className="absolute pointer-events-none object-contain"
              style={{
                ...ov,
                borderRadius: 6,
                opacity: maskOpacity,
                mixBlendMode: "screen",
                filter: "hue-rotate(190deg) saturate(3) brightness(2)",
              }}
              draggable={false}
            />
          )}

          <svg className="absolute pointer-events-none" style={ov} viewBox={`0 0 ${imgSize.w} ${imgSize.h}`}>
            {boxes.map((b, i) => (
              <rect
                key={`b${i}`}
                x={b.x1} y={b.y1}
                width={b.x2 - b.x1} height={b.y2 - b.y1}
                fill="rgba(100,210,255,0.06)"
                stroke="var(--accent)" strokeWidth={1.5 / s}
                strokeDasharray={`${6 / s} ${3 / s}`}
                rx={3 / s}
              />
            ))}
            {drawBox && (
              <rect
                x={Math.min(drawBox.startX, drawBox.curX)}
                y={Math.min(drawBox.startY, drawBox.curY)}
                width={Math.abs(drawBox.curX - drawBox.startX)}
                height={Math.abs(drawBox.curY - drawBox.startY)}
                fill="rgba(100,210,255,0.08)" stroke="#8ee4ff"
                strokeWidth={1.5 / s} rx={3 / s}
              />
            )}
            {points.map((pt, i) => (
              <g key={`p${i}`}>
                <circle cx={pt.x} cy={pt.y} r={8 / s}
                  fill="none" stroke={pt.label ? "var(--positive)" : "var(--negative)"}
                  strokeWidth={1 / s} opacity={0.35} />
                <circle cx={pt.x} cy={pt.y} r={4 / s}
                  fill={pt.label ? "var(--positive)" : "var(--negative)"}
                  stroke="rgba(255,255,255,0.7)" strokeWidth={1.2 / s} />
              </g>
            ))}
          </svg>
        </>
      ) : (
        <div className="text-center px-6">
          <div
            className="glass mx-auto px-10 py-9"
            style={{ borderRadius: 16, maxWidth: 340 }}
          >
            <div
              className="w-12 h-12 mx-auto mb-4 rounded-xl flex items-center justify-center"
              style={{ background: "var(--accent-dim)" }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="23 7 16 12 23 17 23 7" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
            </div>
            <p className="text-[15px] font-medium text-[var(--text-primary)] mb-1.5">No video loaded</p>
            <p className="text-[13px] text-[var(--text-tertiary)] leading-relaxed">
              Open a video to start masking objects with SAM2
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
