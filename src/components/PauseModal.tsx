import { Play, RotateCcw, Home, Smartphone, Monitor } from 'lucide-react';

interface PauseModalProps {
  isTouchControls: boolean;
  onToggleTouchControls: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuitToTitle: () => void;
}

export function PauseModal({
  isTouchControls,
  onToggleTouchControls,
  onResume,
  onRestart,
  onQuitToTitle,
}: PauseModalProps) {
  return (
    <div
      data-testid="pause-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#070a11]/88 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-[#0d121d] p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <p className="text-xs font-semibold tracking-wider text-amber-400">RACE PAUSED</p>
            <h2 className="font-display text-2xl font-bold text-white">Pit Stop &amp; Controls</h2>
          </div>
          <button
            type="button"
            onClick={onToggleTouchControls}
            data-testid="toggle-touch-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {isTouchControls ? (
              <>
                <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
                Touch Controls: ON
              </>
            ) : (
              <>
                <Monitor className="w-3.5 h-3.5 text-slate-300" />
                Touch Controls: OFF
              </>
            )}
          </button>
        </div>

        {/* Small PC Control Guide */}
        <div className="rounded-lg border border-slate-800 bg-[#090d16] p-3.5 mb-5">
          <div className="text-xs font-semibold text-cyan-400 mb-2">PC CONTROL GUIDE</div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">W / Arrow Up</span>
              <span className="text-white font-medium">Accelerate</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">S / Arrow Down</span>
              <span className="text-white font-medium">Brake</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">A / Arrow Left</span>
              <span className="text-white font-medium">Turn Left</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">D / Arrow Right</span>
              <span className="text-white font-medium">Turn Right</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Space</span>
              <span className="text-white font-medium">Handbrake</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Shift</span>
              <span className="text-cyan-300 font-medium">Nitro</span>
            </div>
            <div className="flex justify-between col-span-2 pt-1 border-t border-slate-800/80 mt-1">
              <span className="text-slate-400">C / Esc</span>
              <span className="text-amber-300 font-medium">Switch Camera / Pause</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onResume}
            data-testid="pause-resume-btn"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            data-testid="pause-restart-btn"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Restart
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            data-testid="pause-title-btn"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
