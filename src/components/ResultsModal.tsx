import { Home, RotateCcw, Trophy } from 'lucide-react';
import type { RaceResults } from '../game/types';
import { formatRaceTime } from './RaceHud';

interface ResultsModalProps {
  results: RaceResults;
  onRaceAgain: () => void;
  onBackToTitle: () => void;
}

export function ResultsModal({ results, onRaceAgain, onBackToTitle }: ResultsModalProps) {
  return (
    <div
      data-testid="results-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#070a11]/92 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-[#0d121d] p-6 shadow-2xl my-auto">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4 mb-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-amber-400">
              {results.trackName} · {results.mode.toUpperCase()}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Finished {results.position}
              {results.position === 1 ? 'st' : results.position === 2 ? 'nd' : results.position === 3 ? 'rd' : 'th'} of{' '}
              {results.totalRacers}
            </h2>
          </div>
        </div>

        {/* Player Metrics */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="rounded-lg border border-slate-800 bg-[#090d16] p-3 text-center">
            <div className="text-[11px] text-slate-400">TOTAL TIME</div>
            <div className="font-mono-tabular text-base sm:text-lg font-bold text-white">
              {formatRaceTime(results.totalTimeMs)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#090d16] p-3 text-center">
            <div className="text-[11px] text-slate-400">BEST LAP</div>
            <div className="font-mono-tabular text-base sm:text-lg font-bold text-cyan-400">
              {results.bestLapMs ? formatRaceTime(results.bestLapMs) : '--:--.--'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#090d16] p-3 text-center">
            <div className="text-[11px] text-slate-400">TOP SPEED</div>
            <div className="font-mono-tabular text-base sm:text-lg font-bold text-amber-400">
              {results.topSpeedKmh} km/h
            </div>
          </div>
        </div>

        {/* Standings Table */}
        <div className="rounded-lg border border-slate-800 bg-[#090d16] divide-y divide-slate-800 mb-5">
          {results.standings.map((row) => (
            <div
              key={row.id}
              className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                row.isPlayer ? 'bg-amber-500/10 text-amber-300 font-semibold' : 'text-slate-300'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono-tabular w-5 text-slate-400">#{row.position}</span>
                <span>{row.name}</span>
                <span className="text-xs text-slate-500">· {row.carName}</span>
              </div>
              <span className="font-mono-tabular text-xs sm:text-sm">
                {formatRaceTime(row.finishTimeMs)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onRaceAgain}
            data-start="true"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Race Again
          </button>
          <button
            type="button"
            onClick={onBackToTitle}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
