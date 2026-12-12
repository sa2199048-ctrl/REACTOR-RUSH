import { useEffect, useRef } from 'react';
import { Camera, Pause, Volume2, VolumeX } from 'lucide-react';
import type { CompiledTrack } from '../game/trackMath';
import type { HudSnapshot } from '../game/types';

interface RaceHudProps {
  hud: HudSnapshot;
  compiledTrack: CompiledTrack | null;
  trackName: string;
  carName: string;
  isTouchControls: boolean;
  muted: boolean;
  onPause: () => void;
  onSwitchCamera: () => void;
  onToggleMute: () => void;
}

export function formatRaceTime(ms: number): string {
  const totalSec = Math.max(0, ms) / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function positionSuffix(pos: number): string {
  if (pos === 1) return 'ST';
  if (pos === 2) return 'ND';
  if (pos === 3) return 'RD';
  return 'TH';
}

export function RaceHud({
  hud,
  compiledTrack,
  trackName,
  carName,
  isTouchControls,
  muted,
  onPause,
  onSwitchCamera,
  onToggleMute,
}: RaceHudProps) {
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);

  // Real-time Mini-Map Renderer
  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas || !compiledTrack) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const { minX, maxX, minZ, maxZ } = compiledTrack.bounds;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const pad = 16;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5 - minX * scale;
    const offsetY = (h - spanZ * scale) * 0.5 - minZ * scale;

    const toMap = (x: number, z: number): [number, number] => [
      x * scale + offsetX,
      z * scale + offsetY,
    ];

    // 1. Track outline
    const pts = compiledTrack.miniMapPoints;
    if (pts.length > 2) {
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const [mx, my] = toMap(p.x, p.z);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    // 2. Direction indicators along track
    const samples = compiledTrack.samples;
    for (let i = 0; i < samples.length; i += 60) {
      const s = samples[i];
      const [ax, ay] = toMap(s.x, s.z);
      const angle = Math.atan2(s.tz, s.tx);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(-3, -3);
      ctx.lineTo(-3, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. Checkpoint markers
    compiledTrack.checkpointTs.forEach((cpT, idx) => {
      const sIdx = Math.floor(cpT * samples.length) % samples.length;
      const s = samples[sIdx];
      const [cx, cy] = toMap(s.x, s.z);
      const isNext = idx === hud.checkpointIndex;
      ctx.beginPath();
      ctx.arc(cx, cy, isNext ? 4.2 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = isNext ? '#f59e0b' : '#06b6d4';
      ctx.fill();
    });

    // 4. Finish Line indicator (t = 0)
    const s0 = samples[0];
    const [fx, fy] = toMap(s0.x, s0.z);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(fx - 4, fy - 4, 8, 8);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(fx - 2, fy - 2, 4, 4);

    // 5. Traffic markers (small gray dots)
    ctx.fillStyle = 'rgba(203, 213, 225, 0.7)';
    for (const tv of hud.traffic) {
      const [tx, ty] = toMap(tv.x, tv.z);
      ctx.beginPath();
      ctx.arc(tx, ty, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Other racers
    for (const r of hud.racers) {
      if (r.isPlayer) continue;
      const [rx, ry] = toMap(r.x, r.z);
      ctx.beginPath();
      ctx.arc(rx, ry, 4, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 7. Player marker (bright ring + dot)
    const player = hud.racers.find((r) => r.isPlayer);
    if (player) {
      const [px, py] = toMap(player.x, player.z);
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }, [hud, compiledTrack]);

  return (
    <div
      data-testid="race-hud"
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4"
    >
      {/* Top Row */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Cluster: Position, Lap, Checkpoint, Progress (shifted right on mobile to clear Pause button) */}
        <div
          className={`flex items-center gap-3 sm:gap-4 rounded-lg border border-slate-700/70 bg-[#0a0e17]/88 px-3.5 py-2 shadow-lg ${
            isTouchControls ? 'ml-14 sm:ml-16' : ''
          }`}
        >
          {!isTouchControls && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              data-testid="hud-pause-btn"
              aria-label="Pause Race"
              className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-md border border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          )}

          <div>
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">POS</div>
            <div className="font-display text-xl sm:text-2xl font-bold leading-none text-amber-400 font-mono-tabular">
              {hud.position}
              <span className="text-xs text-slate-300">{positionSuffix(hud.position)}</span>
              <span className="text-xs text-slate-500">/{hud.totalRacers}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-slate-700/70" />

          <div>
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">LAP</div>
            <div
              data-testid="hud-lap"
              className="font-display text-xl sm:text-2xl font-bold leading-none text-white font-mono-tabular"
            >
              {hud.lap}
              <span className="text-xs text-slate-500">/{hud.totalLaps}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-slate-700/70 hidden sm:block" />

          <div className="hidden sm:block">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">
              CHECKPOINT
            </div>
            <div
              data-testid="hud-checkpoint"
              className="font-mono-tabular text-sm font-bold text-cyan-400"
            >
              {hud.checkpointIndex}/{hud.totalCheckpoints}
            </div>
          </div>

          <div className="hidden md:block w-24">
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 mb-1">
              <span>PROGRESS</span>
              <span className="font-mono-tabular text-slate-200">{hud.progressPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${hud.progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Top-Center: Race Timer */}
        <div className="rounded-lg border border-slate-700/70 bg-[#0a0e17]/88 px-3.5 py-1.5 text-center shadow-lg">
          <div className="text-[10px] font-semibold tracking-wider text-slate-400">RACE TIME</div>
          <div
            data-testid="hud-timer"
            className="font-mono-tabular text-base sm:text-xl font-bold text-white"
          >
            {formatRaceTime(hud.raceTimeMs)}
          </div>
        </div>

        {/* Top-Right: Mini-Map + Desktop Utility Buttons */}
        <div
          className={`flex items-start gap-2 ${
            isTouchControls ? 'mr-28 sm:mr-30' : ''
          }`}
        >
          <div className="rounded-lg border border-slate-700/70 bg-[#0a0e17]/88 p-1.5 shadow-lg">
            <canvas
              ref={mapCanvasRef}
              width={136}
              height={104}
              data-testid="hud-minimap"
              className="block w-24 h-18 sm:w-34 sm:h-26"
            />
          </div>

          {!isTouchControls && (
            <div className="pointer-events-auto flex flex-col gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSwitchCamera();
                }}
                data-testid="hud-camera-btn"
                title="Switch Camera (C)"
                aria-label="Switch Camera"
                className="flex h-9 px-2.5 items-center gap-1.5 rounded-md border border-slate-700 bg-[#0a0e17]/90 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
                <span className="uppercase">{hud.cameraMode}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
                className="flex h-9 w-full items-center justify-center rounded-md border border-slate-700 bg-[#0a0e17]/90 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Center Alerts: Countdown 3-2-1-GO! or Surface Warning */}
      <div className="flex flex-col items-center justify-center">
        {hud.countdownValue !== null && (
          <div
            data-testid="countdown-overlay"
            className="flex flex-col items-center text-center"
          >
            <div className="mb-2 rounded-md border border-slate-700/80 bg-[#0a0e17]/90 px-4 py-1 text-xs font-semibold tracking-wider text-slate-300">
              {trackName} · {carName}
            </div>
            <div
              className={`font-display font-bold tracking-tight drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)] ${
                hud.countdownValue === 'GO'
                  ? 'text-7xl sm:text-8xl text-emerald-400'
                  : 'text-7xl sm:text-8xl text-amber-400'
              }`}
            >
              {hud.countdownValue === 'GO' ? 'GO!' : hud.countdownValue}
            </div>
          </div>
        )}

        {hud.countdownValue === null && hud.surfaceWarning && (
          <div className="rounded-md border border-amber-500/70 bg-[#0a0e17]/90 px-4 py-1 text-sm font-bold tracking-wider text-amber-400 shadow-lg">
            {hud.surfaceWarning}
          </div>
        )}
      </div>

      {/* Bottom Row: Speedometer & Nitro Meter (positioned center-bottom on mobile so it clears touch buttons) */}
      <div
        className={`flex items-end ${
          isTouchControls ? 'justify-center pb-1' : 'justify-between'
        }`}
      >
        {!isTouchControls && (
          <div className="rounded-lg border border-slate-700/70 bg-[#0a0e17]/84 px-3 py-1.5 text-xs text-slate-400">
            WASD / Arrows Drive · Space Handbrake · Shift Nitro · C Camera · Esc Pause
          </div>
        )}

        <div className="flex items-center gap-4 rounded-lg border border-slate-700/70 bg-[#0a0e17]/88 px-4 py-2.5 shadow-lg">
          <div>
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">SPEED</div>
            <div className="flex items-baseline gap-1">
              <span
                data-testid="hud-speed"
                className="font-display text-3xl sm:text-4xl font-bold leading-none text-white font-mono-tabular"
              >
                {hud.speedKmh}
              </span>
              <span className="text-xs font-semibold text-slate-400">km/h</span>
            </div>
          </div>

          <div className="h-9 w-px bg-slate-700/70" />

          <div className="w-28 sm:w-36">
            <div className="flex items-center justify-between text-[10px] font-semibold mb-1">
              <span className={hud.isNitroActive ? 'text-cyan-300' : 'text-slate-400'}>
                NITRO {hud.isNitroActive ? 'ACTIVE' : ''}
              </span>
              <span className="font-mono-tabular text-cyan-400">{hud.nitro}%</span>
            </div>
            <div className="h-2.5 w-full rounded bg-slate-800 overflow-hidden border border-slate-700/60">
              <div
                data-testid="hud-nitro-bar"
                className={`h-full transition-all duration-75 ${
                  hud.isNitroActive ? 'bg-cyan-300' : 'bg-cyan-500'
                }`}
                style={{ width: `${hud.nitro}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
