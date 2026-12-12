import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Camera, Flame, Play, SkipForward } from 'lucide-react';
import { getCarSpec, getTrackSpec } from '../game/catalog';
import { CarPreview3D } from './CarPreview3D';

interface PreRaceInstructionsProps {
  carId: string;
  carColor: string;
  trackId: string;
  isTouchDevice: boolean;
  onContinue: () => void;
  onSkip: () => void;
}

export function PreRaceInstructions({
  carId,
  carColor,
  trackId,
  isTouchDevice,
  onContinue,
  onSkip,
}: PreRaceInstructionsProps) {
  const car = getCarSpec(carId);
  const track = getTrackSpec(trackId);

  return (
    <div
      data-testid="instructions-screen"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070a11]/95 p-3 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-6xl rounded-xl border border-slate-700/70 bg-[#0d121d] shadow-2xl overflow-hidden my-auto">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-5 py-3.5 bg-[#0a0e17]">
          <div>
            <p className="text-xs font-semibold tracking-wider text-amber-400">
              HOW TO PLAY · RACE BRIEFING
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              {track.name} — {car.name}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onSkip}
              data-testid="instructions-skip"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
              Skip
            </button>
            <button
              type="button"
              onClick={onContinue}
              data-testid="instructions-continue"
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Continue to Grid
            </button>
          </div>
        </div>

        {/* Main Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 sm:p-6">
          {/* Left Column: 3D Car Preview + Track Summary */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <div className="flex flex-col rounded-lg border border-slate-800 bg-[#090d16] overflow-hidden">
              <div className="h-48 sm:h-56 w-full">
                <CarPreview3D carId={carId} color={carColor} className="w-full h-full" />
              </div>
              <div className="flex items-center justify-between border-t border-slate-800/80 bg-[#070a11] px-3.5 py-2 text-xs text-slate-400">
                <span className="font-semibold text-white">{car.name}</span>
                <span>Drag to rotate 3D preview</span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0a0f19] p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2 text-slate-300">
                <span>Circuit</span>
                <span className="font-semibold text-white">{track.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-300">
                <span>Laps / Checkpoints</span>
                <span className="font-mono-tabular font-semibold text-cyan-400">
                  {track.laps} Laps · {track.checkpoints} CP
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-300">
                <span>Detected Layout</span>
                <span className="font-semibold text-amber-400">
                  {isTouchDevice ? 'Mobile Touchscreen' : 'Desktop Keyboard'}
                </span>
              </div>
              <p className="pt-1 text-xs text-slate-400 leading-relaxed">
                Watch for orange cones, road barriers, construction zones, moving traffic, oil
                slicks (low grip), and water puddles. Pass every checkpoint arch in order.
              </p>
            </div>
          </div>

          {/* Right Column: PC Controls & Mobile Controls with Animated Demos */}
          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* PC CONTROLS */}
            <div className="rounded-lg border border-slate-800 bg-[#0a0f19] p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="font-display text-lg font-bold text-white">PC Controls</h3>
                  <span className="text-xs font-medium text-cyan-400 whitespace-nowrap">
                    WASD &amp; Arrows Both Work
                  </span>
                </div>
                <p className="text-xs text-slate-400 mb-3">
                  Drive with <strong className="text-slate-200">WASD</strong>,{' '}
                  <strong className="text-slate-200">Arrow Keys</strong>, or mix both schemes
                  simultaneously.
                </p>

                {/* Animated Keyboard Demo */}
                <div className="flex items-center justify-around gap-3 rounded-lg border border-slate-800/90 bg-[#070a11] p-3 mb-3">
                  {/* WASD Cluster */}
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-9 h-9 rounded border flex items-center justify-center font-mono-tabular text-sm font-bold animate-key-demo">
                      W
                    </div>
                    <div className="flex gap-1">
                      <div className="w-9 h-9 rounded border flex items-center justify-center font-mono-tabular text-sm font-bold animate-key-demo-delayed">
                        A
                      </div>
                      <div className="w-9 h-9 rounded border border-slate-700 bg-slate-800/90 text-slate-200 flex items-center justify-center font-mono-tabular text-sm font-bold">
                        S
                      </div>
                      <div className="w-9 h-9 rounded border border-slate-700 bg-slate-800/90 text-slate-200 flex items-center justify-center font-mono-tabular text-sm font-bold">
                        D
                      </div>
                    </div>
                  </div>

                  <span className="text-xs font-bold text-slate-500">OR</span>

                  {/* Arrow Cluster */}
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-9 h-9 rounded border flex items-center justify-center animate-key-demo">
                      <ArrowUp className="w-4 h-4" />
                    </div>
                    <div className="flex gap-1">
                      <div className="w-9 h-9 rounded border border-slate-700 bg-slate-800/90 text-slate-200 flex items-center justify-center">
                        <ArrowLeft className="w-4 h-4" />
                      </div>
                      <div className="w-9 h-9 rounded border border-slate-700 bg-slate-800/90 text-slate-200 flex items-center justify-center">
                        <ArrowDown className="w-4 h-4" />
                      </div>
                      <div className="w-9 h-9 rounded border flex items-center justify-center animate-key-demo-delayed">
                        <ArrowRight className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Complete Key Reference */}
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">W / Arrow Up</span>
                    <span className="font-semibold text-white">Accelerate</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">S / Arrow Down</span>
                    <span className="font-semibold text-white">Brake / Reverse</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">A / Arrow Left</span>
                    <span className="font-semibold text-white">Turn Left</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">D / Arrow Right</span>
                    <span className="font-semibold text-white">Turn Right</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">Space</span>
                    <span className="font-semibold text-white">Handbrake</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">Shift</span>
                    <span className="font-semibold text-cyan-400">Nitro Boost</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1">
                    <span className="text-slate-400">C Key</span>
                    <span className="font-semibold text-amber-400">
                      Switch Camera (Chase / Hood / Far)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* MOBILE CONTROLS */}
            <div className="rounded-lg border border-slate-800 bg-[#0a0f19] p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="font-display text-lg font-bold text-white">Mobile Controls</h3>
                  <span className="text-xs font-medium text-amber-400 whitespace-nowrap">
                    Multi-Touch Hold Ready
                  </span>
                </div>
                <p className="text-xs text-slate-400 mb-3">
                  On touchscreen devices, hold steering with your left thumb while holding
                  accelerate, brake, or nitro with your right thumb.
                </p>

                {/* Animated Mobile Layout Diagram */}
                <div className="rounded-lg border border-slate-800/90 bg-[#070a11] p-3 mb-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-3">
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold">
                      PAUSE (Top-Left)
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold">
                      <Camera className="w-3 h-3" /> CAMERA (Top-Right)
                    </span>
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-2">
                    {/* Left steering demo */}
                    <div className="flex items-center gap-1.5">
                      <div className="w-11 h-11 rounded-lg border border-cyan-500/60 bg-slate-800 flex items-center justify-center text-cyan-300 animate-thumb-demo">
                        <ArrowLeft className="w-5 h-5" />
                      </div>
                      <div className="w-11 h-11 rounded-lg border border-slate-700 bg-slate-800/80 flex items-center justify-center text-slate-200">
                        <ArrowRight className="w-5 h-5" />
                      </div>
                    </div>

                    {/* Right pedal + nitro demo */}
                    <div className="flex items-end gap-1.5">
                      <div className="w-10 h-10 rounded-lg border border-cyan-500/60 bg-cyan-950/60 flex items-center justify-center text-cyan-300">
                        <Flame className="w-4 h-4" />
                      </div>
                      <div className="w-10 h-11 rounded-lg border border-rose-500/50 bg-rose-950/50 flex items-center justify-center text-rose-300 text-[10px] font-bold">
                        BRK
                      </div>
                      <div className="w-12 h-14 rounded-lg border border-emerald-400 bg-emerald-600/80 flex items-center justify-center text-white text-[10px] font-bold animate-thumb-demo">
                        GAS
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mobile Button Descriptions */}
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">LEFT / RIGHT</span>
                    <span className="font-semibold text-white">Bottom-Left Steering</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">ACCELERATE</span>
                    <span className="font-semibold text-emerald-400">Large Bottom-Right</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">BRAKE</span>
                    <span className="font-semibold text-rose-400">Beside Accelerator</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1 border-b border-slate-800/80">
                    <span className="text-slate-400">NITRO</span>
                    <span className="font-semibold text-cyan-400">Near Accelerator</span>
                  </div>
                  <div className="flex justify-between gap-3 py-1">
                    <span className="text-slate-400">CAMERA / PAUSE</span>
                    <span className="font-semibold text-slate-200">
                      Top-Right Camera · Top-Left Pause
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
