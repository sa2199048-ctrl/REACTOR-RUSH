import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

interface PlayerInfo {
  id: string;
  name: string;
  carId: string;
  color: string;
  ready: boolean;
  isHost: boolean;
  ws: WebSocket;
}

interface Room {
  code: string;
  trackId: string;
  status: 'lobby' | 'racing';
  players: Map<string, PlayerInfo>;
}

const PORT = Number(process.env.PORT) || 3000;
const rooms = new Map<string, Room>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function serializeRoom(room: Room) {
  return {
    code: room.code,
    trackId: room.trackId,
    status: room.status,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      carId: p.carId,
      color: p.color,
      ready: p.ready,
      isHost: p.isHost,
    })),
  };
}

function broadcastRoom(room: Room, payload: unknown, excludeId?: string) {
  const msg = JSON.stringify(payload);
  room.players.forEach((p) => {
    if (p.id !== excludeId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  });
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `p_${Math.random().toString(36).slice(2, 9)}`;
    let currentRoomCode: string | null = null;

    ws.send(JSON.stringify({ type: 'welcome', playerId: clientId }));

    const leaveCurrentRoom = () => {
      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (room) {
        room.players.delete(clientId);
        if (room.players.size === 0) {
          rooms.delete(currentRoomCode);
        } else {
          // Ensure a host remains
          const hasHost = Array.from(room.players.values()).some((p) => p.isHost);
          if (!hasHost) {
            const first = room.players.values().next().value;
            if (first) first.isHost = true;
          }
          broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        }
      }
      currentRoomCode = null;
    };

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'room:create') {
          leaveCurrentRoom();
          const code = generateRoomCode();
          const room: Room = {
            code,
            trackId: String(msg.trackId || 'neon_harbor'),
            status: 'lobby',
            players: new Map(),
          };
          room.players.set(clientId, {
            id: clientId,
            name: String(msg.name || 'Host').slice(0, 16),
            carId: String(msg.carId || 'apex_gtr'),
            color: String(msg.color || '#ef4444'),
            ready: true,
            isHost: true,
            ws,
          });
          rooms.set(code, room);
          currentRoomCode = code;
          ws.send(JSON.stringify({ type: 'room:state', room: serializeRoom(room) }));
        } else if (msg.type === 'room:join') {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'room:error', message: `Room ${code} not found.` }));
            return;
          }
          if (room.players.size >= 4) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'Room is full (max 4 racers).' }));
            return;
          }
          leaveCurrentRoom();
          room.players.set(clientId, {
            id: clientId,
            name: String(msg.name || 'Racer').slice(0, 16),
            carId: String(msg.carId || 'vortex_f1'),
            color: String(msg.color || '#06b6d4'),
            ready: true,
            isHost: false,
            ws,
          });
          currentRoomCode = code;
          broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        } else if (msg.type === 'room:leave') {
          leaveCurrentRoom();
          ws.send(JSON.stringify({ type: 'room:left' }));
        } else if (msg.type === 'race:start') {
          if (!currentRoomCode) return;
          const room = rooms.get(currentRoomCode);
          if (!room) return;
          const sender = room.players.get(clientId);
          if (!sender?.isHost) return;
          room.status = 'racing';
          broadcastRoom(room, {
            type: 'race:start',
            trackId: room.trackId,
            players: serializeRoom(room).players,
          });
        } else if (msg.type === 'player:update') {
          if (!currentRoomCode) return;
          const room = rooms.get(currentRoomCode);
          if (!room) return;
          broadcastRoom(
            room,
            {
              type: 'player:update',
              id: clientId,
              state: msg.state,
            },
            clientId
          );
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Turbo Rush Extreme server listening on http://localhost:${PORT}`);
  });
}

startServer();
