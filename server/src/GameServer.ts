import {
  BOT_DEFAULT_COUNT,
  MapDataMessage,
  MatchEndMessage,
  MatchEndReason,
  MAX_BOTS_PER_ROOM,
  MessageType,
  PlayerInput,
  PlayerJoinedMessage,
  PlayerLeftMessage,
  ROOM_CODE_LENGTH,
  RoomSettings,
  RoomUpdateMessage,
  ServerMessage,
  StateUpdateMessage,
  WelcomeMessage,
} from '../../shared';
import { CombatEvent } from './combat/CombatSystem';
import { BuildingEvent } from './systems/BuildingSystem';
import { LootEvent } from './systems/LootSystem';
import { NetworkServer } from './network/WebSocketServer';
import { GameRoom, MatchEndSummary, RoomCallbacks } from './rooms/GameRoom';

export class GameServer {
  private readonly rooms: Map<string, GameRoom> = new Map();
  private readonly playerRoom: Map<string, string> = new Map();
  private networkServer!: NetworkServer;

  public start(): void {
    this.networkServer = new NetworkServer(this);
    console.log('Game server started');
  }

  public handleLegacyJoin(clientId: string, name: string, roomId?: string, singlePlayer?: boolean): void {
    if (singlePlayer) {
      this.handleCreateRoom(clientId, name, undefined, true, BOT_DEFAULT_COUNT);
      return;
    }

    if (roomId) {
      this.handleJoinRoom(clientId, name, roomId);
      return;
    }

    this.handleQuickJoin(clientId, name);
  }

  public handleQuickJoin(clientId: string, name: string): void {
    const sanitizedName = this.sanitizeName(name);
    this.leaveCurrentRoom(clientId);

    const openRooms = Array.from(this.rooms.values())
      .filter((room) => room.canJoin() && !room.isSinglePlayerRoom())
      .sort((a, b) => b.getPlayerCount() - a.getPlayerCount());

    const room = openRooms[0] ?? this.createRoom(clientId, sanitizedName, undefined, false, 0);
    if (openRooms[0]) {
      this.joinExistingRoom(clientId, sanitizedName, room);
    }
  }

  public handleCreateRoom(
    clientId: string,
    name: string,
    settings?: Partial<RoomSettings>,
    singlePlayer: boolean = false,
    botCount: number = BOT_DEFAULT_COUNT
  ): void {
    const sanitizedName = this.sanitizeName(name);
    this.leaveCurrentRoom(clientId);

    const clampedBotCount = Math.max(0, Math.min(MAX_BOTS_PER_ROOM, Math.floor(botCount || 0)));
    const room = this.createRoom(clientId, sanitizedName, settings, singlePlayer, clampedBotCount);

    if (singlePlayer) {
      room.startMatch(clientId);
    }
  }

  public handleJoinRoom(clientId: string, name: string, roomId: string): void {
    const sanitizedName = this.sanitizeName(name);
    this.leaveCurrentRoom(clientId);

    const normalizedRoomId = roomId.trim().toUpperCase();
    const room = this.rooms.get(normalizedRoomId);

    if (!room) {
      throw new Error('Room not found.');
    }

    if (!room.canJoin()) {
      throw new Error('Room is not available for joining.');
    }

    this.joinExistingRoom(clientId, sanitizedName, room);
  }

  public handlePlayerReady(clientId: string, ready: boolean): void {
    const room = this.getRoomByPlayerId(clientId);
    if (!room) {
      throw new Error('You are not currently in a room.');
    }

    room.setPlayerReady(clientId, ready);
  }

  public handleUpdateRoomSettings(clientId: string, settings: Partial<RoomSettings>): void {
    const room = this.getRoomByPlayerId(clientId);
    if (!room) {
      throw new Error('You are not currently in a room.');
    }

    room.updateSettings(clientId, settings);
  }

  public handleStartMatch(clientId: string): void {
    const room = this.getRoomByPlayerId(clientId);
    if (!room) {
      throw new Error('You are not currently in a room.');
    }

    room.startMatch(clientId);
  }

  public handleReturnToLobby(clientId: string): void {
    const room = this.getRoomByPlayerId(clientId);
    if (!room) {
      throw new Error('You are not currently in a room.');
    }

    room.returnToLobby(clientId);
  }

  public handlePlayAgain(clientId: string): void {
    const room = this.getRoomByPlayerId(clientId);
    if (!room) {
      throw new Error('You are not currently in a room.');
    }

    room.markPlayAgain(clientId);
  }

  public queuePlayerInput(clientId: string, input: PlayerInput): void {
    const room = this.getRoomByPlayerId(clientId);
    if (!room) {
      return;
    }

    room.queuePlayerInput(clientId, input);
  }

  public handleDisconnect(clientId: string): void {
    this.leaveCurrentRoom(clientId, true);
  }

  private createRoom(
    hostClientId: string,
    hostName: string,
    settings?: Partial<RoomSettings>,
    singlePlayer: boolean = false,
    botCount: number = 0
  ): GameRoom {
    const roomId = this.generateRoomCode();
    const callbacks = this.createRoomCallbacks();

    const room = new GameRoom(
      roomId,
      hostClientId,
      hostName,
      settings,
      callbacks,
      {
        singlePlayerRoom: singlePlayer,
        initialBotCount: botCount,
      }
    );

    this.rooms.set(roomId, room);
    this.playerRoom.set(hostClientId, roomId);

    this.sendWelcome(hostClientId, room);
    this.sendRoomUpdateToClient(hostClientId, room);

    console.log(`Room ${roomId} created by ${hostName} (${hostClientId})`);
    return room;
  }

  private joinExistingRoom(clientId: string, name: string, room: GameRoom): void {
    room.addHumanPlayer(clientId, name, false);
    this.playerRoom.set(clientId, room.id);

    this.sendWelcome(clientId, room);
    this.sendRoomUpdateToClient(clientId, room);

    const joinedPlayer = room.getPlayerState(clientId);
    if (joinedPlayer) {
      const joinMessage: PlayerJoinedMessage = {
        type: MessageType.PLAYER_JOINED,
        player: joinedPlayer,
      };
      this.broadcastRoom(room.id, joinMessage, clientId);
    }

    console.log(`Player ${name} (${clientId}) joined room ${room.id}`);
  }

  private leaveCurrentRoom(clientId: string, isDisconnect: boolean = false): void {
    const roomId = this.playerRoom.get(clientId);
    if (!roomId) {
      return;
    }

    const room = this.rooms.get(roomId);
    this.playerRoom.delete(clientId);

    if (!room) {
      return;
    }

    room.removeHumanPlayer(clientId);

    const leaveMessage: PlayerLeftMessage = {
      type: MessageType.PLAYER_LEFT,
      playerId: clientId,
    };
    this.broadcastRoom(roomId, leaveMessage, clientId);

    if (!isDisconnect) {
      console.log(`Player ${clientId} left room ${roomId}`);
    }
  }

  private getRoomByPlayerId(playerId: string): GameRoom | undefined {
    const roomId = this.playerRoom.get(playerId);
    if (!roomId) {
      return undefined;
    }

    return this.rooms.get(roomId);
  }

  private destroyRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) {
      return;
    }

    room.destroy();
    this.rooms.delete(roomId);

    for (const [playerId, assignedRoomId] of this.playerRoom.entries()) {
      if (assignedRoomId === roomId) {
        this.playerRoom.delete(playerId);
      }
    }

    console.log(`Room ${roomId} destroyed`);
  }

  private sendWelcome(clientId: string, room: GameRoom): void {
    const welcome: WelcomeMessage = {
      type: MessageType.WELCOME,
      playerId: clientId,
      room: room.toRoomState(),
      state: room.buildStateForViewer(clientId),
    };

    const mapMessage: MapDataMessage = {
      type: MessageType.MAP_DATA,
      map: room.getMapData(),
    };

    this.networkServer.sendToClient(clientId, welcome);
    this.networkServer.sendToClient(clientId, mapMessage);
  }

  private sendRoomUpdateToClient(clientId: string, room: GameRoom): void {
    const message: RoomUpdateMessage = {
      type: MessageType.ROOM_UPDATE,
      room: room.toRoomState(),
    };
    this.networkServer.sendToClient(clientId, message);
  }

  private broadcastRoom(roomId: string, message: ServerMessage, excludeId?: string): void {
    const room = this.rooms.get(roomId);
    if (!room) {
      return;
    }

    this.networkServer.broadcastToClients(room.getHumanPlayerIds(), message, excludeId);
  }

  private createRoomCallbacks(): RoomCallbacks {
    return {
      onRoomUpdate: (roomState) => {
        const message: RoomUpdateMessage = {
          type: MessageType.ROOM_UPDATE,
          room: roomState,
        };
        this.broadcastRoom(roomState.roomId, message);
      },
      onStateUpdate: (room) => {
        for (const playerId of room.getHumanPlayerIds()) {
          const message: StateUpdateMessage = {
            type: MessageType.STATE_UPDATE,
            state: room.buildStateForViewer(playerId),
          };
          this.networkServer.sendToClient(playerId, message);
        }
      },
      onCombatEvent: (roomId, event) => {
        const message = this.toCombatMessage(event);
        if (message) {
          this.broadcastRoom(roomId, message);
        }
      },
      onLootEvent: (roomId, event) => {
        const message = this.toLootMessage(event);
        if (message) {
          this.broadcastRoom(roomId, message);
        }
      },
      onBuildingEvent: (roomId, event) => {
        const message = this.toBuildingMessage(event);
        if (message) {
          this.broadcastRoom(roomId, message);
        }
      },
      onMatchEnd: (roomId, summary) => {
        const message: MatchEndMessage = {
          type: MessageType.MATCH_END,
          roomId,
          reason: summary.reason,
          winnerId: summary.winnerId,
          winnerName: summary.winnerName,
          leaderboard: summary.leaderboard,
        };
        this.broadcastRoom(roomId, message);
      },
      onRoomEmpty: (roomId) => {
        this.destroyRoom(roomId);
      },
    };
  }

  private toCombatMessage(event: CombatEvent): ServerMessage | null {
    switch (event.type) {
      case 'bullet_spawned':
        return { type: MessageType.BULLET_SPAWNED, bullet: event.data } as ServerMessage;
      case 'bullet_destroyed':
        return {
          type: MessageType.BULLET_DESTROYED,
          bulletId: event.data.bulletId,
          hitPosition: event.data.hitPosition,
        } as ServerMessage;
      case 'player_hit':
        return { type: MessageType.PLAYER_HIT, hit: event.data } as ServerMessage;
      case 'player_died':
        return {
          type: MessageType.PLAYER_DIED,
          playerId: event.data.playerId,
          killerId: event.data.killerId,
          killerName: event.data.killerName,
          victimName: event.data.victimName,
          killerKillStreak: event.data.killerKillStreak,
          multiKillLabel: event.data.multiKillLabel,
          streakLabel: event.data.streakLabel,
        } as ServerMessage;
      case 'player_respawned':
        return { type: MessageType.PLAYER_RESPAWNED, player: event.data } as ServerMessage;
      case 'heal_started':
        return {
          type: MessageType.HEAL_STARTED,
          playerId: event.data.playerId,
          medType: event.data.medType,
        } as ServerMessage;
      case 'heal_completed':
        return {
          type: MessageType.HEAL_COMPLETED,
          playerId: event.data.playerId,
          healAmount: event.data.healAmount,
        } as ServerMessage;
      case 'heal_interrupted':
        return {
          type: MessageType.HEAL_INTERRUPTED,
          playerId: event.data.playerId,
        } as ServerMessage;
      default:
        return null;
    }
  }

  private toLootMessage(event: LootEvent): ServerMessage | null {
    switch (event.type) {
      case 'loot_spawned':
        return { type: MessageType.LOOT_SPAWNED, loot: event.data } as ServerMessage;
      case 'loot_picked_up':
        return {
          type: MessageType.LOOT_PICKED_UP,
          lootId: event.data.lootId,
          playerId: event.data.playerId,
        } as ServerMessage;
      case 'resource_collected':
        return {
          type: MessageType.RESOURCE_COLLECTED,
          nodeId: event.data.nodeId,
          playerId: event.data.playerId,
          resourceType: event.data.resourceType,
          amount: event.data.amount,
        } as ServerMessage;
      case 'resource_depleted':
        return {
          type: MessageType.RESOURCE_DEPLETED,
          nodeId: event.data.nodeId,
        } as ServerMessage;
      case 'resource_respawned':
        return { type: MessageType.RESOURCE_RESPAWNED, node: event.data } as ServerMessage;
      default:
        return null;
    }
  }

  private toBuildingMessage(event: BuildingEvent): ServerMessage | null {
    switch (event.type) {
      case 'wall_placed':
        return { type: MessageType.WALL_PLACED, wall: event.data } as ServerMessage;
      case 'wall_damaged':
        return {
          type: MessageType.WALL_DAMAGED,
          wallId: event.data.wallId,
          health: event.data.health,
          damage: event.data.damage,
        } as ServerMessage;
      case 'wall_destroyed':
        return { type: MessageType.WALL_DESTROYED, wallId: event.data.wallId } as ServerMessage;
      default:
        return null;
    }
  }

  private generateRoomCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    for (let attempts = 0; attempts < 2000; attempts++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += alphabet[Math.floor(Math.random() * alphabet.length)];
      }

      if (!this.rooms.has(code)) {
        return code;
      }
    }

    throw new Error('Failed to allocate a unique room code.');
  }

  private sanitizeName(name: string): string {
    const trimmed = (name || '').trim();
    if (!trimmed) {
      return `Player_${Math.floor(Math.random() * 9999)}`;
    }

    return trimmed.slice(0, 20);
  }
}
