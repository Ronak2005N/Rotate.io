import {
  ClientMessage,
  CreateRoomMessage,
  ErrorMessage,
  GameState,
  InputMessage,
  JoinMessage,
  JoinRoomMessage,
  MapData,
  MapDataMessage,
  MatchEndMessage,
  MessageType,
  PlayerInput,
  PlayerReadyMessage,
  QuickJoinMessage,
  RoomSettings,
  RoomState,
  RoomUpdateMessage,
  ServerMessage,
  StartMatchMessage,
  StateUpdateMessage,
  UpdateRoomSettingsMessage,
  WelcomeMessage,
  WS_PORT,
} from '../../../shared';

type MessageHandler = (message: ServerMessage) => void;

const LOCALHOST_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1']);

const normalizeWebSocketUrl = (value: string): string => {
  const trimmed = value.trim();

  if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
    return trimmed;
  }

  if (trimmed.startsWith('http://')) {
    return `ws://${trimmed.slice('http://'.length)}`;
  }

  if (trimmed.startsWith('https://')) {
    return `wss://${trimmed.slice('https://'.length)}`;
  }

  return `wss://${trimmed}`;
};

const resolveServerUrl = (): string => {
  const configuredServerUrl = import.meta.env.VITE_SERVER_URL?.trim();
  if (configuredServerUrl) {
    return normalizeWebSocketUrl(configuredServerUrl);
  }

  const { protocol, hostname, host } = window.location;
  if (!LOCALHOST_HOSTNAMES.has(hostname)) {
    const wsProtocol = protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${host}`;
  }

  return `ws://localhost:${WS_PORT}`;
};

export class NetworkManager {
  private socket: WebSocket | null = null;
  private messageHandlers: Map<MessageType, MessageHandler[]> = new Map();
  private connected: boolean = false;
  private playerId: string | null = null;

  private latestRoomState: RoomState | null = null;
  private latestGameState: GameState | null = null;
  private latestMapData: MapData | null = null;
  private latestMatchEnd: MatchEndMessage | null = null;
  private lastError: ErrorMessage | null = null;

  constructor() {
    Object.values(MessageType).forEach((type) => {
      this.messageHandlers.set(type as MessageType, []);
    });
  }

  public async connect(serverUrl: string = resolveServerUrl()): Promise<void> {
    if (this.socket && this.connected && this.socket.readyState === WebSocket.OPEN) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      try {
        this.socket = new WebSocket(serverUrl);

        this.socket.onopen = () => {
          this.connected = true;
          resolve();
        };

        this.socket.onmessage = (event) => {
          try {
            const message: ServerMessage = JSON.parse(event.data as string);
            this.handleMessage(message);
          } catch (error) {
            console.error('Failed to parse server message:', error);
          }
        };

        this.socket.onclose = () => {
          this.connected = false;
        };

        this.socket.onerror = (error) => {
          reject(error);
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.connected = false;
  }

  public on(type: MessageType, handler: MessageHandler): void {
    const handlers = this.messageHandlers.get(type);
    if (handlers) {
      handlers.push(handler);
    }
  }

  public off(type: MessageType, handler: MessageHandler): void {
    const handlers = this.messageHandlers.get(type);
    if (!handlers) {
      return;
    }

    const index = handlers.indexOf(handler);
    if (index !== -1) {
      handlers.splice(index, 1);
    }
  }

  public clearHandlers(type?: MessageType): void {
    if (type) {
      this.messageHandlers.set(type, []);
      return;
    }

    Object.values(MessageType).forEach((messageType) => {
      this.messageHandlers.set(messageType as MessageType, []);
    });
  }

  public quickJoin(name: string): void {
    const message: QuickJoinMessage = {
      type: MessageType.QUICK_JOIN,
      name,
    };
    this.send(message);
  }

  public createRoom(
    name: string,
    settings?: Partial<RoomSettings>,
    singlePlayer: boolean = false,
    botCount?: number
  ): void {
    const message: CreateRoomMessage = {
      type: MessageType.CREATE_ROOM,
      name,
      settings,
      singlePlayer,
      botCount,
    };
    this.send(message);
  }

  public joinRoom(name: string, roomId: string): void {
    const message: JoinRoomMessage = {
      type: MessageType.JOIN_ROOM,
      name,
      roomId,
    };
    this.send(message);
  }

  public setReady(ready: boolean): void {
    const message: PlayerReadyMessage = {
      type: MessageType.PLAYER_READY,
      ready,
    };
    this.send(message);
  }

  public updateRoomSettings(settings: Partial<RoomSettings>): void {
    const message: UpdateRoomSettingsMessage = {
      type: MessageType.UPDATE_ROOM_SETTINGS,
      settings,
    };
    this.send(message);
  }

  public startMatch(): void {
    const message: StartMatchMessage = {
      type: MessageType.START_MATCH,
    };
    this.send(message);
  }

  public returnToLobby(): void {
    const message: ClientMessage = {
      type: MessageType.RETURN_TO_LOBBY,
    };
    this.send(message);
  }

  public playAgain(): void {
    const message: ClientMessage = {
      type: MessageType.PLAY_AGAIN,
    };
    this.send(message);
  }

  public sendInput(input: PlayerInput): void {
    const message: InputMessage = {
      type: MessageType.INPUT,
      input,
    };
    this.send(message);
  }

  public legacyJoin(name: string, roomId?: string, singlePlayer?: boolean): void {
    const message: JoinMessage = {
      type: MessageType.JOIN,
      name,
      roomId,
      singlePlayer,
    };
    this.send(message);
  }

  public getPlayerId(): string | null {
    return this.playerId;
  }

  public getLatestRoomState(): RoomState | null {
    return this.latestRoomState;
  }

  public getLatestGameState(): GameState | null {
    return this.latestGameState;
  }

  public getLatestMapData(): MapData | null {
    return this.latestMapData;
  }

  public getLatestMatchEnd(): MatchEndMessage | null {
    return this.latestMatchEnd;
  }

  public clearLatestMatchEnd(): void {
    this.latestMatchEnd = null;
  }

  public getLastError(): ErrorMessage | null {
    return this.lastError;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  private send(message: ClientMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    this.socket.send(JSON.stringify(message));
  }

  private handleMessage(message: ServerMessage): void {
    if (message.type === MessageType.WELCOME) {
      const payload = message as WelcomeMessage;
      this.playerId = payload.playerId;
      this.latestRoomState = payload.room;
      this.latestGameState = payload.state;
    } else if (message.type === MessageType.ROOM_UPDATE) {
      this.latestRoomState = (message as RoomUpdateMessage).room;
    } else if (message.type === MessageType.STATE_UPDATE) {
      this.latestGameState = (message as StateUpdateMessage).state;
    } else if (message.type === MessageType.MAP_DATA) {
      this.latestMapData = (message as MapDataMessage).map;
    } else if (message.type === MessageType.MATCH_END) {
      this.latestMatchEnd = message as MatchEndMessage;
    } else if (message.type === MessageType.ERROR) {
      this.lastError = message as ErrorMessage;
    }

    const handlers = this.messageHandlers.get(message.type);
    if (handlers) {
      for (const handler of handlers) {
        handler(message);
      }
    }
  }
}
