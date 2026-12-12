import { useState } from 'react';
import { ArrowLeft, Play, Users, Wifi } from 'lucide-react';
import { TRACK_CATALOG } from '../game/catalog';
import type { RoomState } from '../game/types';

interface MultiplayerLobbyProps {
  playerName: string;
  onChangePlayerName: (name: string) => void;
  selectedTrackId: string;
  onSelectTrack: (trackId: string) => void;
  room: RoomState | null;
  playerId: string | null;
  connected: boolean;
  error: string | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartMultiplayerRace: () => void;
  onLeaveRoom: () => void;
  onBack: () => void;
}

export function MultiplayerLobby({
  playerName,
  onChangePlayerName,
  selectedTrackId,
  onSelectTrack,
  room,
  playerId,
  connected,
  error,
  onCreateRoom,
  onJoinRoom,
  onStartMultiplayerRace,
  onLeaveRoom,
  onBack,
}: MultiplayerLobbyProps) {
  const [joinCode, setJoinCode] = useState('');
  const isHost = room?.players.find((p) => p.id === playerId)?.isHost ?? false;

  return (
    <div
      data-testid="multiplayer-lobby"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070a11]/95 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-3xl rounded-xl border border-slate-700/80 bg-[#0d121d] p-5 sm:p-6 shadow-2xl my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-5">
          <div>
            <p className="text-xs font-semibold tracking-wider text-cyan-400">
              REAL-TIME WEBSOCKET LOBBY
            </p>
            <h2 className="font-display text-2xl font-bold text-white">Multiplayer Racing</h2>
          </div>

          <button
            type="button"
            onClick={() => {
              if (room) onLeaveRoom();
              onBack();
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/50 bg-rose-950/60 px-4 py-2 text-xs font-medium text-rose-200">
            {error}
          </div>
        )}

        {!room ? (
          <div className="space-y-5">
            <div>
              <label htmlFor="mp-name" className="block text-xs font-semibold text-slate-400 mb-1.5">
                RACER CALLSIGN
              </label>
              <input
                id="mp-name"
                type="text"
                maxLength={16}
                value={playerName}
                onChange={(e) => onChangePlayerName(e.target.value)}
                placeholder="Enter your name"
                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-400 mb-2">SELECT CIRCUIT</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {TRACK_CATALOG.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTrack(t.id)}
                    className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      selectedTrackId === t.id
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-slate-800 bg-[#090d16] hover:border-slate-600'
                    }`}
                  >
                    <div className="font-display text-sm font-bold text-white">{t.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {t.laps} Laps · {t.difficulty}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <button
                type="button"
                onClick={onCreateRoom}
                disabled={!connected}
                data-testid="mp-create-room"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4" />
                Create Race Room
              </button>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim()) onJoinRoom(joinCode.trim().toUpperCase());
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                  aria-label="Room Code"
                  className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm font-mono-tabular uppercase text-white focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!connected || !joinCode.trim()}
                  className="shrink-0 rounded-lg border border-cyan-500/60 bg-cyan-500/15 px-4 py-2 text-sm font-bold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Join
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#090d16] p-4">
              <div>
                <div className="text-xs text-slate-400">ROOM CODE (SHARE WITH FRIENDS)</div>
                <div
                  data-testid="mp-room-code"
                  className="font-mono-tabular text-2xl font-bold tracking-widest text-amber-400"
                >
                  {room.code}
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                <Wifi className="w-4 h-4" />
                <span>{room.players.length} / 4 Racers Connected</span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#090d16] divide-y divide-slate-800">
              {room.players.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="font-semibold text-white">{p.name}</span>
                    {p.id === playerId && (
                      <span className="text-xs text-cyan-400">(You)</span>
                    )}
                  </div>
                  <span className="text-xs font-semibold text-slate-400">
                    {p.isHost ? 'Host' : 'Ready'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onLeaveRoom}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Leave Room
              </button>

              {isHost ? (
                <button
                  type="button"
                  onClick={onStartMultiplayerRace}
                  data-testid="mp-start-race"
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Race (AI Fills Open Slots)
                </button>
              ) : (
                <span className="text-xs font-medium text-slate-400">
                  Waiting for host to launch race...
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
