import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flag, Play, Users, Wrench, MapPin, Smartphone, Monitor } from 'lucide-react';
import { getCarSpec, getTrackSpec, TRACK_CATALOG } from './game/catalog';
import { cycleCameraMode } from './game/physics';
import { TrackSceneController } from './game/TrackScene';
import { raceAudio } from './game/audio';
import type {
  GameScreen,
  HudSnapshot,
  InputState,
  RaceMode,
  RaceResults,
  RoomState,
} from './game/types';
import { GarageModal } from './components/GarageModal';
import { PreRaceInstructions } from './components/PreRaceInstructions';
import { RaceHud } from './components/RaceHud';
import { MobileControls } from './components/MobileControls';
import { PauseModal } from './components/PauseModal';
import { ResultsModal } from './components/ResultsModal';
import { MultiplayerLobby } from './components/MultiplayerLobby';

const STORAGE_KEY = 'turbo_rush_garage_v1';

interface SavedGarage {
  carId: string;
  color: string;
  trackId: string;
  name: string;
}

function loadSavedGarage(): SavedGarage {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        carId: parsed.carId || 'apex_gtr',
        color: parsed.color || '#ef4444',
        trackId: parsed.trackId || 'neon_harbor',
        name: parsed.name || 'RACER 01',
      };
    }
  } catch {
    // ignore
  }
  return {
    carId: 'apex_gtr',
    color: '#ef4444',
    trackId: 'neon_harbor',
    name: 'RACER 01',
  };
}

function detectTouchCapability(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || (hasTouch && window.innerWidth < 1024);
}

const DEFAULT_HUD: HudSnapshot = {
  speedKmh: 0,
  position: 4,
  totalRacers: 4,
  lap: 1,
  totalLaps: 3,
  raceTimeMs: 0,
  nitro: 100,
  isNitroActive: false,
  checkpointIndex: 0,
  totalCheckpoints: 6,
  progressPct: 0,
  cameraMode: 'chase',
  countdownValue: null,
  surfaceWarning: null,
  racers: [],
  traffic: [],
};

export default function App() {
  const saved = useMemo(() => loadSavedGarage(), []);

  const [screen, setScreen] = useState<GameScreen>('title');
  const [selectedCarId, setSelectedCarId] = useState(saved.carId);
  const [selectedColor, setSelectedColor] = useState(saved.color);
  const [selectedTrackId, setSelectedTrackId] = useState(saved.trackId);
  const [playerName, setPlayerName] = useState(saved.name);
  const [raceMode, setRaceMode] = useState<RaceMode>('solo');

  const [autoTouchDetected, setAutoTouchDetected] = useState(() => detectTouchCapability());
  const [touchOverride, setTouchOverride] = useState<boolean | null>(null);
  const isTouchControls = touchOverride !== null ? touchOverride : autoTouchDetected;

  const [hud, setHud] = useState<HudSnapshot>(DEFAULT_HUD);
  const [results, setResults] = useState<RaceResults | null>(null);
  const [muted, setMuted] = useState(false);

  // Multiplayer WebSocket state
  const [wsConnected, setWsConnected] = useState(false);
  const [mpPlayerId, setMpPlayerId] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<RoomState | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  const canvasMountRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<TrackSceneController | null>(null);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;

  // Persist garage & track preferences
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          carId: selectedCarId,
          color: selectedColor,
          trackId: selectedTrackId,
          name: playerName,
        })
      );
    } catch {
      // ignore
    }
  }, [selectedCarId, selectedColor, selectedTrackId, playerName]);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    const mapped =
      screen === 'countdown' || screen === 'playing'
        ? 'playing'
        : screen === 'paused'
          ? 'paused'
          : screen === 'gameover'
            ? 'gameover'
            : 'title';
    document.body.dataset.state = mapped;
    document.body.dataset.screen = screen;
  }, [screen]);

  // Responsive touch detection listener
  useEffect(() => {
    const onResize = () => setAutoTouchDetected(detectTouchCapability());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Launch countdown & race sequence
  const beginCountdownRace = useCallback(
    (
      trackIdOverride?: string,
      remotePlayers: Array<{ id: string; name: string; carId: string; color: string }> = [],
      mode: RaceMode = 'solo',
      skipToPlay = false
    ) => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      keysPressedRef.current.clear();
      raceAudio.unlock();
      const tId = trackIdOverride || selectedTrackId;
      ctrl.loadRace(
        tId,
        selectedCarId,
        selectedColor,
        playerName || 'YOU',
        remotePlayers,
        mode,
        skipToPlay ? 'playing' : 'countdown'
      );
      setResults(null);
      setScreen(skipToPlay ? 'playing' : 'countdown');
    },
    [selectedTrackId, selectedCarId, selectedColor, playerName]
  );

  // Initialize Three.js TrackSceneController once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const ctrl = new TrackSceneController(mount, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        if (screenRef.current === 'countdown' && snapshot.countdownValue === null) {
          setScreen('playing');
        }
      },
      onRaceFinish: (res) => {
        setResults(res);
        setScreen('gameover');
      },
      onMultiplayerSend: (state) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'player:update', state }));
        }
      },
    });
    ctrl.setKeys(keysPressedRef.current);
    controllerRef.current = ctrl;

    // Support ?autostart=1 for automated quick entry
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      ctrl.loadRace(saved.trackId, saved.carId, saved.color, saved.name, [], 'solo', 'playing');
      setScreen('playing');
    }

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Keyboard Controls (WASD + Arrow Keys + Space + Shift + C + Esc/P)
  useEffect(() => {
    const isTypingInInput = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingInInput(e.target)) return;

      const cur = screenRef.current;

      // Title screen quick start with Enter/Space
      if (cur === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        setRaceMode('solo');
        setScreen('instructions');
        return;
      }

      // Pause / Resume toggle
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (cur === 'playing' || cur === 'countdown') {
          e.preventDefault();
          controllerRef.current?.setMode('paused');
          setScreen('paused');
          return;
        } else if (cur === 'paused') {
          e.preventDefault();
          controllerRef.current?.setMode('playing');
          setScreen('playing');
          return;
        }
      }

      // Camera switch
      if (e.code === 'KeyC' && (cur === 'playing' || cur === 'countdown')) {
        e.preventDefault();
        if (controllerRef.current) {
          const next = cycleCameraMode(controllerRef.current.getCameraMode());
          controllerRef.current.setCameraMode(next);
        }
        return;
      }

      // Prevent browser scroll during gameplay
      if (
        (cur === 'playing' || cur === 'countdown') &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
      ) {
        e.preventDefault();
      }

      keysPressedRef.current.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };

    const clearKeys = () => {
      keysPressedRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', clearKeys);
    };
  }, []);

  // Connect WebSocket when entering Multiplayer Lobby
  const ensureWsConnected = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
    if (wsRef.current) wsRef.current.close();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      setMpError(null);
    };
    ws.onclose = () => {
      setWsConnected(false);
    };
    ws.onerror = () => {
      setMpError('Unable to reach multiplayer server.');
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'welcome') {
          setMpPlayerId(msg.playerId);
        } else if (msg.type === 'room:state') {
          setMpRoom(msg.room);
          setMpError(null);
        } else if (msg.type === 'room:left') {
          setMpRoom(null);
        } else if (msg.type === 'room:error') {
          setMpError(msg.message);
        } else if (msg.type === 'race:start') {
          const remotes = (msg.players as Array<{ id: string; name: string; carId: string; color: string }>).filter(
            (p) => p.id !== mpPlayerId
          );
          setSelectedTrackId(msg.trackId);
          setRaceMode('multiplayer');
          setScreen('instructions');
          // Store pending remote list in ref/state via room
          setMpRoom((prev) =>
            prev ? { ...prev, status: 'racing', trackId: msg.trackId, players: msg.players } : prev
          );
          if (remotes.length > 0) {
            // Instructions Continue/Skip will pick up mpRoom players
          }
        } else if (msg.type === 'player:update') {
          controllerRef.current?.applyRemoteRacerUpdate({
            id: msg.id,
            ...msg.state,
          });
        }
      } catch {
        // ignore
      }
    };
  }, [mpPlayerId]);

  const handleTouchInputChange = useCallback((input: InputState) => {
    controllerRef.current?.setTouchInput(input);
  }, []);

  const handleSwitchCamera = useCallback(() => {
    if (!controllerRef.current) return;
    const next = cycleCameraMode(controllerRef.current.getCameraMode());
    controllerRef.current.setCameraMode(next);
  }, []);

  const handlePause = useCallback(() => {
    controllerRef.current?.setMode('paused');
    setScreen('paused');
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    raceAudio.setMuted(next);
  }, [muted]);

  const activeTrack = getTrackSpec(selectedTrackId);
  const activeCar = getCarSpec(selectedCarId);

  const remotePlayersForRace = useMemo(() => {
    if (raceMode !== 'multiplayer' || !mpRoom) return [];
    return mpRoom.players.filter((p) => p.id !== mpPlayerId);
  }, [raceMode, mpRoom, mpPlayerId]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#080b12]">
      {/* Isolated WebGL Canvas Container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* TITLE SCREEN */}
      {screen === 'title' && (
        <div
          data-testid="title-screen"
          className="fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 bg-gradient-to-r from-[#070a11]/92 via-[#070a11]/62 to-transparent"
        >
          {/* Top Brand + Touch Toggle */}
          <div className="flex items-start justify-between gap-4">
            <div className="max-w-xl">
              {/* Custom Inline SVG Title Lockup */}
              <svg
                viewBox="0 0 420 82"
                className="w-72 sm:w-96 h-auto drop-shadow-[0_4px_18px_rgba(0,0,0,0.7)]"
                aria-label="Turbo Rush Extreme"
              >
                <polygon points="8,14 38,14 22,68 0,68" fill="#f59e0b" />
                <polygon points="36,14 52,14 36,68 20,68" fill="#06b6d4" />
                <text
                  x="62"
                  y="44"
                  fill="#ffffff"
                  fontFamily="Chakra Petch, sans-serif"
                  fontWeight="700"
                  fontSize="36"
                  letterSpacing="2"
                >
                  TURBO RUSH
                </text>
                <text
                  x="64"
                  y="70"
                  fill="#f59e0b"
                  fontFamily="Chakra Petch, sans-serif"
                  fontWeight="700"
                  fontSize="20"
                  letterSpacing="6"
                >
                  EXTREME
                </text>
              </svg>
              <p className="mt-2 text-sm text-slate-300 max-w-md">
                4-lane 3D circuits with bridges, tunnels, dynamic road hazards, and competitive
                solo &amp; multiplayer racing.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setTouchOverride((prev) => !(prev ?? autoTouchDetected))}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0a0e17]/90 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isTouchControls ? (
                <>
                  <Smartphone className="w-4 h-4 text-cyan-400" />
                  Mobile Controls
                </>
              ) : (
                <>
                  <Monitor className="w-4 h-4 text-amber-400" />
                  Desktop Controls
                </>
              )}
            </button>
          </div>

          {/* Center-Left Track Selector & Primary Actions */}
          <div className="my-auto max-w-lg space-y-5">
            {/* Compact Track Picker */}
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-400 mb-2">
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                <span>SELECT CIRCUIT</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {TRACK_CATALOG.map((track) => {
                  const active = track.id === selectedTrackId;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => {
                        setSelectedTrackId(track.id);
                        controllerRef.current?.loadRace(
                          track.id,
                          selectedCarId,
                          selectedColor,
                          playerName,
                          [],
                          'solo',
                          'attract'
                        );
                      }}
                      data-testid={`track-card-${track.id}`}
                      className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-slate-700/80 bg-[#0a0e17]/85 hover:border-slate-500'
                      }`}
                    >
                      <div className="font-display text-sm font-bold text-white leading-tight">
                        {track.name}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        {track.difficulty} · {track.laps} Laps
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Car Readout & Action CTAs (<= 3 actions) */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                data-testid="start-solo-btn"
                onClick={() => {
                  setRaceMode('solo');
                  setScreen('instructions');
                }}
                className="inline-flex items-center gap-2.5 rounded-lg bg-amber-500 px-6 py-3 text-base font-bold text-slate-950 hover:bg-amber-400 transition-colors shadow-lg cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                Start Solo Race
              </button>

              <button
                type="button"
                data-testid="open-multiplayer-btn"
                onClick={() => {
                  ensureWsConnected();
                  setScreen('select');
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/60 bg-[#0a1929]/90 px-4 py-3 text-sm font-bold text-cyan-300 hover:bg-cyan-950/80 transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4" />
                Multiplayer
              </button>

              <button
                type="button"
                data-testid="open-garage-btn"
                onClick={() => setScreen('garage')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0a0e17]/90 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Wrench className="w-4 h-4 text-amber-400" />
                Garage ({activeCar.name})
              </button>
            </div>
          </div>

          {/* Flat Bottom Control Hint */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#070a11]/85 px-3.5 py-2 text-xs text-slate-300 border border-slate-800/70">
            <span>
              WASD / Arrow Keys Drive · Space Handbrake · Shift Nitro · C Camera · Enter Start
            </span>
            <span className="inline-flex items-center gap-1.5 text-white font-medium">
              <Flag className="w-3.5 h-3.5 text-amber-400" />
              {activeTrack.name} · {activeCar.name}
            </span>
          </div>
        </div>
      )}

      {/* GARAGE MODAL */}
      {screen === 'garage' && (
        <GarageModal
          selectedCarId={selectedCarId}
          selectedColor={selectedColor}
          onSelectCar={(id, defColor) => {
            setSelectedCarId(id);
            setSelectedColor(defColor);
          }}
          onSelectColor={(hex) => setSelectedColor(hex)}
          onClose={() => {
            controllerRef.current?.loadRace(
              selectedTrackId,
              selectedCarId,
              selectedColor,
              playerName,
              [],
              'solo',
              'attract'
            );
            setScreen('title');
          }}
        />
      )}

      {/* MULTIPLAYER LOBBY */}
      {screen === 'select' && (
        <MultiplayerLobby
          playerName={playerName}
          onChangePlayerName={setPlayerName}
          selectedTrackId={selectedTrackId}
          onSelectTrack={setSelectedTrackId}
          room={mpRoom}
          playerId={mpPlayerId}
          connected={wsConnected}
          error={mpError}
          onCreateRoom={() => {
            ensureWsConnected();
            wsRef.current?.send(
              JSON.stringify({
                type: 'room:create',
                name: playerName || 'Host',
                carId: selectedCarId,
                color: selectedColor,
                trackId: selectedTrackId,
              })
            );
          }}
          onJoinRoom={(code) => {
            ensureWsConnected();
            wsRef.current?.send(
              JSON.stringify({
                type: 'room:join',
                code,
                name: playerName || 'Racer',
                carId: selectedCarId,
                color: selectedColor,
              })
            );
          }}
          onStartMultiplayerRace={() => {
            wsRef.current?.send(JSON.stringify({ type: 'race:start' }));
          }}
          onLeaveRoom={() => {
            wsRef.current?.send(JSON.stringify({ type: 'room:leave' }));
            setMpRoom(null);
          }}
          onBack={() => setScreen('title')}
        />
      )}

      {/* PRE-RACE INSTRUCTIONS SCREEN */}
      {screen === 'instructions' && (
        <PreRaceInstructions
          carId={selectedCarId}
          carColor={selectedColor}
          trackId={selectedTrackId}
          isTouchDevice={isTouchControls}
          onContinue={() =>
            beginCountdownRace(selectedTrackId, remotePlayersForRace, raceMode, false)
          }
          onSkip={() =>
            beginCountdownRace(selectedTrackId, remotePlayersForRace, raceMode, false)
          }
        />
      )}

      {/* IN-GAME HUD & MOBILE CONTROLS */}
      {(screen === 'countdown' || screen === 'playing' || screen === 'paused') && (
        <>
          <RaceHud
            hud={hud}
            compiledTrack={controllerRef.current?.getCompiledTrack() ?? null}
            trackName={activeTrack.name}
            carName={activeCar.name}
            isTouchControls={isTouchControls}
            muted={muted}
            onPause={handlePause}
            onSwitchCamera={handleSwitchCamera}
            onToggleMute={handleToggleMute}
          />
          {isTouchControls && screen !== 'paused' && (
            <MobileControls
              cameraMode={hud.cameraMode}
              onInputChange={handleTouchInputChange}
              onSwitchCamera={handleSwitchCamera}
              onPause={handlePause}
            />
          )}
        </>
      )}

      {/* PAUSE MODAL */}
      {screen === 'paused' && (
        <PauseModal
          isTouchControls={isTouchControls}
          onToggleTouchControls={() => setTouchOverride((prev) => !(prev ?? autoTouchDetected))}
          onResume={() => {
            controllerRef.current?.setMode('playing');
            setScreen('playing');
          }}
          onRestart={() =>
            beginCountdownRace(selectedTrackId, remotePlayersForRace, raceMode, false)
          }
          onQuitToTitle={() => {
            controllerRef.current?.loadRace(
              selectedTrackId,
              selectedCarId,
              selectedColor,
              playerName,
              [],
              'solo',
              'attract'
            );
            setScreen('title');
          }}
        />
      )}

      {/* RESULTS MODAL */}
      {screen === 'gameover' && results && (
        <ResultsModal
          results={results}
          onRaceAgain={() =>
            beginCountdownRace(selectedTrackId, remotePlayersForRace, raceMode, false)
          }
          onBackToTitle={() => {
            controllerRef.current?.loadRace(
              selectedTrackId,
              selectedCarId,
              selectedColor,
              playerName,
              [],
              'solo',
              'attract'
            );
            setScreen('title');
          }}
        />
      )}
    </div>
  );
}
