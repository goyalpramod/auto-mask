interface ProgressBarProps {
  progress: number;
  label?: string;
}

export default function ProgressBar({ progress, label }: ProgressBarProps) {
  const pct = Math.round(progress * 100);

  return (
    <div className="w-full">
      {label && (
        <div className="flex justify-between text-xs text-neutral-400 mb-2">
          <span>{label}</span>
          <span className="font-mono text-violet-400">{pct}%</span>
        </div>
      )}
      <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300 ease-out"
          style={{
            width: `${pct}%`,
            background: "linear-gradient(90deg, #7c3aed, #a78bfa)",
            boxShadow: "0 0 12px rgba(124, 58, 237, 0.4)",
          }}
        />
      </div>
    </div>
  );
}
