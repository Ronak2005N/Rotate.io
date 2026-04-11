import { WebSocketServer, WebSocket } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import {
  ClientMessage,
  CreateRoomMessage,
  ErrorMessage,
  JoinMessage,
  JoinRoomMessage,
  MessageType,
  PlayerReadyMessage,
  QuickJoinMessage,
  ServerMessage,
  StartMatchMessage,
  UpdateRoomSettingsMessage,
  WS_PORT,
} from '../../../shared';
import { GameServer } from '../GameServer';

interface Client {
  id: string;
  socket: WebSocket;
  name: string;
}

export class NetworkServer {
  private readonly wss: WebSocketServer;
  private readonly port: number;
  private readonly clients: Map<string, Client> = new Map();
  private readonly gameServer: GameServer;

  constructor(gameServer: GameServer) {
    this.gameServer = gameServer;
    const configuredPort = Number(process.env.PORT ?? WS_PORT);
    this.port = Number.isFinite(configuredPort) && configuredPort > 0 ? configuredPort : WS_PORT;
    this.wss = new WebSocketServer({ port: this.port });

    this.wss.on('connection', this.handleConnection.bind(this));
    console.log(`WebSocket server running on port ${this.port}`);
  }

  public sendToClient(clientId: string, message: ServerMessage): void {
    const client = this.clients.get(clientId);
    if (!client) {
      return;
    }

    this.send(client.socket, message);
  }

  public broadcastToClients(clientIds: string[], message: ServerMessage, excludeId?: string): void {
    const data = JSON.stringify(message);

    for (const clientId of clientIds) {
      if (excludeId && clientId === excludeId) {
        continue;
      }

      const client = this.clients.get(clientId);
      if (!client) {
        continue;
      }

      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(data);
      }
    }
  }

  private handleConnection(socket: WebSocket): void {
    const clientId = uuidv4();
    const client: Client = {
      id: clientId,
      socket,
      name: `Player_${Math.floor(Math.random() * 9999)}`,
    };

    this.clients.set(clientId, client);
    (socket as any)._socket?.setNoDelay(true);

    socket.on('message', (data: Buffer) => {
      try {
        const message: ClientMessage = JSON.parse(data.toString());
        this.handleMessage(clientId, message);
      } catch (error) {
        this.sendError(socket, 'Failed to parse message payload.');
        console.error('Failed to parse message:', error);
      }
    });

    socket.on('close', () => {
      this.handleDisconnect(clientId);
    });

    socket.on('error', (error) => {
      console.error(`Client ${clientId} error:`, error);
      this.handleDisconnect(clientId);
    });
  }

  private handleMessage(clientId: string, message: ClientMessage): void {
    const socket = this.clients.get(clientId)?.socket;
    if (!socket) {
      return;
    }

    try {
      switch (message.type) {
        case MessageType.JOIN: {
          const payload = message as JoinMessage;
          this.setClientName(clientId, payload.name);
          this.gameServer.handleLegacyJoin(clientId, payload.name, payload.roomId, payload.singlePlayer);
          break;
        }

        case MessageType.QUICK_JOIN: {
          const payload = message as QuickJoinMessage;
          this.setClientName(clientId, payload.name);
          this.gameServer.handleQuickJoin(clientId, payload.name);
          break;
        }

        case MessageType.CREATE_ROOM: {
          const payload = message as CreateRoomMessage;
          this.setClientName(clientId, payload.name);
          this.gameServer.handleCreateRoom(
            clientId,
            payload.name,
            payload.settings,
            !!payload.singlePlayer,
            payload.botCount
          );
          break;
        }

        case MessageType.JOIN_ROOM: {
          const payload = message as JoinRoomMessage;
          this.setClientName(clientId, payload.name);
          this.gameServer.handleJoinRoom(clientId, payload.name, payload.roomId);
          break;
        }

        case MessageType.PLAYER_READY: {
          const payload = message as PlayerReadyMessage;
          this.gameServer.handlePlayerReady(clientId, payload.ready);
          break;
        }

        case MessageType.UPDATE_ROOM_SETTINGS: {
          const payload = message as UpdateRoomSettingsMessage;
          this.gameServer.handleUpdateRoomSettings(clientId, payload.settings);
          break;
        }

        case MessageType.START_MATCH:
          this.gameServer.handleStartMatch(clientId);
          break;

        case MessageType.RETURN_TO_LOBBY:
          this.gameServer.handleReturnToLobby(clientId);
          break;

        case MessageType.PLAY_AGAIN:
          this.gameServer.handlePlayAgain(clientId);
          break;

        case MessageType.INPUT:
          this.gameServer.queuePlayerInput(clientId, message.input);
          break;

      }
    } catch (error) {
      const messageText = error instanceof Error ? error.message : 'Server request failed.';
      this.sendError(socket, messageText);
    }
  }

  private setClientName(clientId: string, name: string): void {
    const client = this.clients.get(clientId);
    if (!client) {
      return;
    }

    const trimmed = (name || '').trim();
    if (trimmed) {
      client.name = trimmed.slice(0, 20);
    }
  }

  private handleDisconnect(clientId: string): void {
    const client = this.clients.get(clientId);
    if (!client) {
      return;
    }

    this.gameServer.handleDisconnect(clientId);
    this.clients.delete(clientId);

    console.log(`Player ${client.name} (${clientId}) disconnected`);
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  private sendError(socket: WebSocket, message: string): void {
    const errorMessage: ErrorMessage = {
      type: MessageType.ERROR,
      message,
    };
    this.send(socket, errorMessage);
  }
}
