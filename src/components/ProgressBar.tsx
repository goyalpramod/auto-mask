interface ProgressBarProps {
  progress: number;
  label?: string;
}

export default function ProgressBar({ progress, label }: ProgressBarProps) {
  const pct = Math.round(progress * 100);

  return (
    <div className="w-full">
      {label && (
        <div className="flex justify-between text-[12px] mb-2">
          <span className="text-[var(--text-secondary)]">{label}</span>
          <span className="text-[var(--accent)] tabular-nums font-medium">{pct}%</span>
        </div>
      )}
      <div
        className="h-[3px] rounded-full overflow-hidden"
        style={{ background: "rgba(255,255,255,0.06)" }}
      >
        <div
          className="h-full rounded-full transition-all duration-300 ease-out"
          style={{
            width: `${pct}%`,
            background: "linear-gradient(90deg, var(--tint-blue), var(--accent))",
          }}
        />
      </div>
    </div>
  );
}
