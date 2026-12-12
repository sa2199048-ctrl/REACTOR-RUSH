import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, Flame, Pause } from 'lucide-react';
import type { CameraMode, InputState } from '../game/types';

interface MobileControlsProps {
  cameraMode: CameraMode;
  onInputChange: (input: InputState) => void;
  onSwitchCamera: () => void;
  onPause: () => void;
}

type ControlKey = keyof InputState;

export function MobileControls({
  cameraMode,
  onInputChange,
  onSwitchCamera,
  onPause,
}: MobileControlsProps) {
  const activePointersRef = useRef<Map<number, ControlKey>>(new Map());
  const [activeState, setActiveState] = useState<InputState>({
    accelerate: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  });

  const syncInput = useCallback(() => {
    const next: InputState = {
      accelerate: false,
      brake: false,
      left: false,
      right: false,
      handbrake: false,
      nitro: false,
    };
    activePointersRef.current.forEach((ctrl) => {
      next[ctrl] = true;
    });
    setActiveState(next);
    onInputChange(next);
  }, [onInputChange]);

  useEffect(() => {
    const clearAll = () => {
      activePointersRef.current.clear();
      syncInput();
    };
    window.addEventListener('blur', clearAll);
    return () => {
      window.removeEventListener('blur', clearAll);
      activePointersRef.current.clear();
    };
  }, [syncInput]);

  const bindHold = (ctrl: ControlKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic test events
      }
      activePointersRef.current.set(e.pointerId, ctrl);
      syncInput();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      activePointersRef.current.delete(e.pointerId);
      syncInput();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      activePointersRef.current.delete(e.pointerId);
      syncInput();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return (
    <div
      data-testid="mobile-controls"
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4"
    >
      {/* Top Corners: Pause (Top-Left) & Camera (Top-Right) */}
      <div className="flex items-start justify-between">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          data-testid="mobile-pause-btn"
          aria-label="Pause Race"
          className="pointer-events-auto touch-control-btn flex h-12 w-12 items-center justify-center rounded-xl border border-slate-600/80 bg-[#0a0e17]/88 text-white shadow-lg active:scale-95 cursor-pointer"
        >
          <Pause className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSwitchCamera();
          }}
          data-testid="mobile-camera-btn"
          aria-label="Switch Camera"
          className="pointer-events-auto touch-control-btn flex h-12 px-3 items-center gap-1.5 rounded-xl border border-slate-600/80 bg-[#0a0e17]/88 text-xs font-bold uppercase text-cyan-300 shadow-lg active:scale-95 cursor-pointer"
        >
          <Camera className="w-5 h-5" />
          <span>{cameraMode}</span>
        </button>
      </div>

      {/* Bottom Corners: Steering (Left) & Gas/Brake/Nitro (Right) */}
      <div className="flex items-end justify-between gap-2 pb-1">
        {/* Bottom-Left: Left & Right Steering */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            data-testid="mobile-left-btn"
            aria-label="Steer Left"
            {...bindHold('left')}
            className={`touch-control-btn flex h-18 w-18 sm:h-20 sm:w-20 items-center justify-center rounded-2xl border-2 shadow-xl transition-transform cursor-pointer ${
              activeState.left
                ? 'border-cyan-400 bg-cyan-600/85 text-white scale-95'
                : 'border-slate-600/80 bg-[#0a0e17]/88 text-slate-100'
            }`}
          >
            <ArrowLeft className="w-8 h-8" />
          </button>

          <button
            type="button"
            data-testid="mobile-right-btn"
            aria-label="Steer Right"
            {...bindHold('right')}
            className={`touch-control-btn flex h-18 w-18 sm:h-20 sm:w-20 items-center justify-center rounded-2xl border-2 shadow-xl transition-transform cursor-pointer ${
              activeState.right
                ? 'border-cyan-400 bg-cyan-600/85 text-white scale-95'
                : 'border-slate-600/80 bg-[#0a0e17]/88 text-slate-100'
            }`}
          >
            <ArrowRight className="w-8 h-8" />
          </button>
        </div>

        {/* Bottom-Right: Nitro, Brake beside Large Accelerator */}
        <div className="pointer-events-auto flex items-end gap-2.5">
          <button
            type="button"
            data-testid="mobile-nitro-btn"
            aria-label="Nitro Boost"
            {...bindHold('nitro')}
            className={`touch-control-btn flex h-16 w-16 flex-col items-center justify-center rounded-2xl border-2 text-[10px] font-bold shadow-xl transition-transform cursor-pointer ${
              activeState.nitro
                ? 'border-cyan-300 bg-cyan-500 text-slate-950 scale-95'
                : 'border-cyan-500/60 bg-[#0a1929]/90 text-cyan-300'
            }`}
          >
            <Flame className="w-6 h-6" />
            <span>NITRO</span>
          </button>

          <button
            type="button"
            data-testid="mobile-brake-btn"
            aria-label="Brake"
            {...bindHold('brake')}
            className={`touch-control-btn flex h-18 w-16 sm:w-18 flex-col items-center justify-center rounded-2xl border-2 text-xs font-bold shadow-xl transition-transform cursor-pointer ${
              activeState.brake
                ? 'border-rose-400 bg-rose-600 text-white scale-95'
                : 'border-rose-500/60 bg-[#1c0b13]/90 text-rose-300'
            }`}
          >
            <span>BRAKE</span>
          </button>

          <button
            type="button"
            data-testid="mobile-gas-btn"
            aria-label="Accelerate"
            {...bindHold('accelerate')}
            className={`touch-control-btn flex h-24 w-20 sm:h-28 sm:w-24 flex-col items-center justify-center rounded-2xl border-2 text-xs font-bold shadow-xl transition-transform cursor-pointer ${
              activeState.accelerate
                ? 'border-emerald-300 bg-emerald-500 text-slate-950 scale-95'
                : 'border-emerald-500/75 bg-[#092118]/92 text-emerald-300'
            }`}
          >
            <span className="text-sm font-display">GAS</span>
            <span className="text-[10px] opacity-80">HOLD</span>
          </button>
        </div>
      </div>
    </div>
  );
}
