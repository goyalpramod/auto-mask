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
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const toImageCoords = useCallback(
    (clientX: number, clientY: number) => {
      const container = containerRef.current;
      if (!container || imgSize.w === 0) return null;

      const img = container.querySelector("img");
      if (!img) return null;

      const rect = img.getBoundingClientRect();
      const scaleX = imgSize.w / rect.width;
      const scaleY = imgSize.h / rect.height;
      const x = (clientX - rect.left) * scaleX;
      const y = (clientY - rect.top) * scaleY;

      if (x < 0 || y < 0 || x > imgSize.w || y > imgSize.h) return null;
      return { x: Math.round(x), y: Math.round(y) };
    },
    [imgSize]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (mode !== "box") return;
      const coords = toImageCoords(e.clientX, e.clientY);
      if (!coords) return;
      setIsDrawing(true);
      setDrawBox({ startX: coords.x, startY: coords.y, curX: coords.x, curY: coords.y });
    },
    [mode, toImageCoords]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDrawing || !drawBox) return;
      const coords = toImageCoords(e.clientX, e.clientY);
      if (!coords) return;
      setDrawBox((prev) => (prev ? { ...prev, curX: coords.x, curY: coords.y } : null));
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
    if (Math.abs(x2 - x1) > 5 && Math.abs(y2 - y1) > 5) {
      onBoxDraw({ x1, y1, x2, y2 });
    }
    setDrawBox(null);
  }, [isDrawing, drawBox, onBoxDraw]);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      if (mode === "box") return;
      const coords = toImageCoords(e.clientX, e.clientY);
      if (!coords) return;
      onPointClick(coords.x, coords.y, mode === "point_positive" ? 1 : 0);
    },
    [mode, toImageCoords, onPointClick]
  );

  const handleImgLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setImgSize({ w: img.naturalWidth, h: img.naturalHeight });
  }, []);

  const getOverlayStyle = useCallback(() => {
    const container = containerRef.current;
    if (!container) return {};
    const img = container.querySelector("img");
    if (!img) return {};
    const rect = img.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    return {
      left: rect.left - containerRect.left,
      top: rect.top - containerRect.top,
      width: rect.width,
      height: rect.height,
    };
  }, []);

  const [overlayStyle, setOverlayStyle] = useState<React.CSSProperties>({});

  useEffect(() => {
    const update = () => setOverlayStyle(getOverlayStyle());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [getOverlayStyle, frameUrl, imgSize]);

  const scaleX = (overlayStyle.width as number) / imgSize.w || 1;

  const cursorClass = mode === "box" ? "cursor-crosshair" : "cursor-pointer";

  return (
    <div
      ref={containerRef}
      className={`relative flex-1 flex items-center justify-center overflow-hidden ${cursorClass}`}
      style={{ background: "radial-gradient(ellipse at center, #111118 0%, #0a0a0e 100%)" }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onClick={handleClick}
    >
      {frameUrl ? (
        <>
          <img
            src={frameUrl}
            alt="Video frame"
            className="max-w-full max-h-full object-contain rounded-lg"
            style={{ boxShadow: "0 8px 40px rgba(0,0,0,0.5)" }}
            onLoad={handleImgLoad}
            draggable={false}
          />

          {maskUrl && (
            <img
              src={maskUrl}
              alt="Mask"
              className="absolute pointer-events-none object-contain rounded-lg"
              style={{
                ...overlayStyle,
                opacity: maskOpacity,
                mixBlendMode: "screen",
                filter: "hue-rotate(260deg) saturate(4) brightness(1.8)",
              }}
              draggable={false}
            />
          )}

          <svg
            className="absolute pointer-events-none"
            style={overlayStyle}
            viewBox={`0 0 ${imgSize.w} ${imgSize.h}`}
          >
            {boxes.map((box, i) => (
              <rect
                key={`box-${i}`}
                x={box.x1}
                y={box.y1}
                width={box.x2 - box.x1}
                height={box.y2 - box.y1}
                fill="rgba(124, 58, 237, 0.08)"
                stroke="#a78bfa"
                strokeWidth={2 / scaleX}
                strokeDasharray={`${8 / scaleX} ${4 / scaleX}`}
                rx={4 / scaleX}
              />
            ))}

            {drawBox && (
              <rect
                x={Math.min(drawBox.startX, drawBox.curX)}
                y={Math.min(drawBox.startY, drawBox.curY)}
                width={Math.abs(drawBox.curX - drawBox.startX)}
                height={Math.abs(drawBox.curY - drawBox.startY)}
                fill="rgba(124, 58, 237, 0.12)"
                stroke="#c4b5fd"
                strokeWidth={2 / scaleX}
                rx={4 / scaleX}
              />
            )}

            {points.map((pt, i) => (
              <g key={`pt-${i}`}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={10 / scaleX}
                  fill="none"
                  stroke={pt.label === 1 ? "#34d399" : "#f87171"}
                  strokeWidth={1.5 / scaleX}
                  opacity={0.3}
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={5 / scaleX}
                  fill={pt.label === 1 ? "#34d399" : "#f87171"}
                  stroke="rgba(255,255,255,0.6)"
                  strokeWidth={1.5 / scaleX}
                />
              </g>
            ))}
          </svg>
        </>
      ) : (
        <div className="text-center">
          <div
            className="glass-strong rounded-2xl px-12 py-10 mx-auto"
            style={{ maxWidth: 380 }}
          >
            <div className="w-16 h-16 mx-auto mb-5 rounded-2xl flex items-center justify-center"
              style={{ background: "linear-gradient(135deg, rgba(124,58,237,0.15), rgba(124,58,237,0.05))", border: "1px solid rgba(124,58,237,0.2)" }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a78bfa" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="23 7 16 12 23 17 23 7" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
            </div>
            <p className="text-lg font-medium text-neutral-300 mb-2">No video loaded</p>
            <p className="text-sm text-neutral-500 leading-relaxed">
              Open a video file to begin masking objects with SAM2
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
