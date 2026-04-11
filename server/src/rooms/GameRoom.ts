import {
  DEFAULT_KILL_LIMIT,
  DEFAULT_MATCH_TIME_MINUTES,
  GameMode,
  GameState,
  LeaderboardEntry,
  MapData,
  MatchEndReason,
  MatchPhase,
  MatchPlayerStats,
  MAX_BOTS_PER_ROOM,
  MAX_KILL_LIMIT,
  MAX_MATCH_TIME_MINUTES,
  MAX_PLAYERS_PER_ROOM,
  MIN_KILL_LIMIT,
  MIN_MATCH_TIME_MINUTES,
  PLAYER_INTEREST_RADIUS,
  PLAYER_SIZE,
  PlayerInput,
  PlayerState,
  RoomPlayerStatus,
  RoomSettings,
  RoomState,
  TILE_SIZE,
  WORLD_INTEREST_RADIUS,
  WS_UPDATE_RATE,
} from '../../../shared';
import { BotController } from '../bots/BotController';
import { CombatEvent, CombatSystem } from '../combat/CombatSystem';
import { Player } from '../entities/Player';
import { BuildingEvent, BuildingSystem } from '../systems/BuildingSystem';
import { LootEvent, LootSystem } from '../systems/LootSystem';
import { WorldMap } from '../world/WorldMap';

interface RoomMember {
  player: Player;
  isBot: boolean;
  isReady: boolean;
}

export interface MatchEndSummary {
  reason: MatchEndReason;
  winnerId: string | null;
  winnerName: string | null;
  leaderboard: MatchPlayerStats[];
}

export interface RoomCallbacks {
  onRoomUpdate: (room: RoomState) => void;
  onStateUpdate: (room: GameRoom) => void;
  onCombatEvent: (roomId: string, event: CombatEvent) => void;
  onLootEvent: (roomId: string, event: LootEvent) => void;
  onBuildingEvent: (roomId: string, event: BuildingEvent) => void;
  onMatchEnd: (roomId: string, summary: MatchEndSummary) => void;
  onRoomEmpty: (roomId: string) => void;
}

interface RoomOptions {
  singlePlayerRoom?: boolean;
  initialBotCount?: number;
}

export class GameRoom {
  public readonly id: string;

  private readonly callbacks: RoomCallbacks;
  private readonly members: Map<string, RoomMember> = new Map();
  private readonly botControllers: Map<string, BotController> = new Map();
  private readonly playersForSystems: Map<string, Player> = new Map();

  private worldMap!: WorldMap;
  private combatSystem!: CombatSystem;
  private lootSystem!: LootSystem;
  private buildingSystem!: BuildingSystem;

  private hostId: string;
  private phase: MatchPhase = MatchPhase.LOBBY;
  private settings: RoomSettings;
  private startedAt: number | null = null;
  private endsAt: number | null = null;
  private winnerId: string | null = null;

  private singlePlayerRoom: boolean;
  private desiredSinglePlayerBotCount: number;
  private botCounter: number = 0;

  private loopHandle: NodeJS.Timeout | null = null;
  private lastTickTime: number = Date.now();
  private updateAccumulatorMs: number = 0;
  private readonly updateIntervalMs: number = Math.floor(1000 / WS_UPDATE_RATE);

  constructor(
    roomId: string,
    hostId: string,
    hostName: string,
    settingsPatch: Partial<RoomSettings> | undefined,
    callbacks: RoomCallbacks,
    options?: RoomOptions
  ) {
    this.id = roomId;
    this.hostId = hostId;
    this.callbacks = callbacks;
    this.singlePlayerRoom = options?.singlePlayerRoom ?? false;
    this.desiredSinglePlayerBotCount = Math.max(
      0,
      Math.min(MAX_BOTS_PER_ROOM, options?.initialBotCount ?? 0)
    );

    this.settings = this.buildSettings(settingsPatch);
    if (this.singlePlayerRoom) {
      this.settings.fillWithBots = true;
    }

    this.createWorldSystems();
    this.addHumanPlayer(hostId, hostName, true);

    if (this.desiredSinglePlayerBotCount > 0) {
      this.ensureBotPopulation(this.desiredSinglePlayerBotCount);
    }

    this.startLoop();
  }

  public destroy(): void {
    if (this.loopHandle) {
      clearInterval(this.loopHandle);
      this.loopHandle = null;
    }
  }

  public getHostId(): string {
    return this.hostId;
  }

  public getPhase(): MatchPhase {
    return this.phase;
  }

  public getPlayerCount(): number {
    return this.members.size;
  }

  public getMaxPlayers(): number {
    return this.settings.maxPlayers;
  }

  public canJoin(): boolean {
    return this.phase === MatchPhase.LOBBY && this.members.size < this.settings.maxPlayers;
  }

  public isSinglePlayerRoom(): boolean {
    return this.singlePlayerRoom;
  }

  public hasHumanPlayer(playerId: string): boolean {
    const member = this.members.get(playerId);
    return !!member && !member.isBot;
  }

  public getHumanPlayerIds(): string[] {
    const ids: string[] = [];
    for (const [id, member] of this.members) {
      if (!member.isBot) {
        ids.push(id);
      }
    }
    return ids;
  }

  public getMapData(): MapData {
    return this.worldMap.toMapData();
  }

  public getPlayerState(playerId: string): PlayerState | undefined {
    return this.members.get(playerId)?.player.toState();
  }

  public addHumanPlayer(playerId: string, name: string, asHost: boolean = false): Player {
    if (this.phase !== MatchPhase.LOBBY) {
      throw new Error('Cannot join room while a match is in progress.');
    }

    if (this.members.size >= this.settings.maxPlayers) {
      throw new Error('Room is full.');
    }

    if (this.members.has(playerId)) {
      throw new Error('Player is already in this room.');
    }

    const spawn = this.worldMap.findSpawnPosition();
    const player = new Player(playerId, name, spawn.x, spawn.y);

    this.members.set(playerId, {
      player,
      isBot: false,
      isReady: false,
    });
    this.playersForSystems.set(playerId, player);

    if (asHost || !this.hostId) {
      this.hostId = playerId;
    }

    this.emitRoomUpdate();
    return player;
  }

  public removeHumanPlayer(playerId: string): void {
    const member = this.members.get(playerId);
    if (!member || member.isBot) {
      return;
    }

    this.combatSystem.removeBulletsFromPlayer(playerId);
    this.members.delete(playerId);
    this.playersForSystems.delete(playerId);

    if (this.hostId === playerId) {
      const humans = this.getHumanPlayerIds();
      this.hostId = humans[0] ?? '';
    }

    if (this.getHumanPlayerIds().length === 0) {
      this.callbacks.onRoomEmpty(this.id);
      return;
    }

    if (!this.hostId) {
      const humans = this.getHumanPlayerIds();
      this.hostId = humans[0] ?? '';
    }

    this.emitRoomUpdate();
  }

  public queuePlayerInput(playerId: string, input: PlayerInput): void {
    if (this.phase !== MatchPhase.IN_GAME) {
      return;
    }

    const member = this.members.get(playerId);
    if (!member || member.isBot) {
      return;
    }

    member.player.queueInput(input);

    if (
      !member.player.isPlayerDead() &&
      input.build &&
      input.buildTileX !== undefined &&
      input.buildTileY !== undefined
    ) {
      this.buildingSystem.placeWall(input.buildTileX, input.buildTileY, member.player, input.build);
    }
  }

  public setPlayerReady(playerId: string, ready: boolean): void {
    const member = this.members.get(playerId);
    if (!member || member.isBot) {
      return;
    }

    if (this.phase === MatchPhase.IN_GAME) {
      throw new Error('Cannot change ready state during an active match.');
    }

    member.isReady = ready;
    this.emitRoomUpdate();
  }

  public updateSettings(playerId: string, patch: Partial<RoomSettings>): void {
    if (playerId !== this.hostId) {
      throw new Error('Only the host can change room settings.');
    }

    if (this.phase !== MatchPhase.LOBBY) {
      throw new Error('Settings can only be changed in the lobby.');
    }

    if (patch.matchTimeMinutes !== undefined) {
      this.settings.matchTimeMinutes = this.clampInt(
        patch.matchTimeMinutes,
        MIN_MATCH_TIME_MINUTES,
        MAX_MATCH_TIME_MINUTES
      );
    }

    if (patch.killLimit !== undefined) {
      this.settings.killLimit = this.clampInt(patch.killLimit, MIN_KILL_LIMIT, MAX_KILL_LIMIT);
    }

    if (patch.gameMode !== undefined) {
      this.settings.gameMode = patch.gameMode;
    }

    if (patch.fillWithBots !== undefined) {
      this.settings.fillWithBots = !!patch.fillWithBots;
    }

    if (patch.maxPlayers !== undefined) {
      this.settings.maxPlayers = this.clampInt(patch.maxPlayers, 2, MAX_PLAYERS_PER_ROOM);
    }

    this.emitRoomUpdate();
  }

  public startMatch(playerId: string): void {
    if (playerId !== this.hostId) {
      throw new Error('Only the host can start the match.');
    }

    if (this.phase === MatchPhase.IN_GAME) {
      throw new Error('Match already in progress.');
    }

    const humans = this.getHumanPlayerIds();
    if (humans.length === 0) {
      throw new Error('No players in room.');
    }

    for (const id of humans) {
      if (id === this.hostId) {
        continue;
      }

      const member = this.members.get(id);
      if (member && !member.isReady) {
        throw new Error('All non-host players must be ready before starting.');
      }
    }

    this.rebuildWorldForNewMatch();

    if (this.singlePlayerRoom) {
      this.ensureBotPopulation(this.desiredSinglePlayerBotCount);
    } else if (this.settings.fillWithBots) {
      const targetTotal = Math.max(2, Math.min(this.settings.maxPlayers, 4));
      const desiredBots = Math.max(0, targetTotal - this.getHumanPlayerIds().length);
      this.ensureBotPopulation(desiredBots);
    } else {
      this.ensureBotPopulation(0);
    }

    this.phase = MatchPhase.IN_GAME;
    this.winnerId = null;
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + this.settings.matchTimeMinutes * 60 * 1000;

    for (const [id, member] of this.members) {
      if (!member.isBot) {
        member.isReady = false;
      }
      if (id === this.hostId) {
        member.isReady = false;
      }
    }

    this.emitRoomUpdate();
    this.callbacks.onStateUpdate(this);
  }

  public returnToLobby(playerId: string): void {
    if (playerId !== this.hostId) {
      throw new Error('Only the host can return the room to lobby.');
    }

    this.phase = MatchPhase.LOBBY;
    this.startedAt = null;
    this.endsAt = null;
    this.winnerId = null;

    this.rebuildWorldForNewMatch();

    if (this.singlePlayerRoom) {
      this.ensureBotPopulation(this.desiredSinglePlayerBotCount);
    } else {
      this.ensureBotPopulation(0);
    }

    for (const member of this.members.values()) {
      member.isReady = member.isBot;
    }

    this.emitRoomUpdate();
    this.callbacks.onStateUpdate(this);
  }

  public markPlayAgain(playerId: string): void {
    if (playerId === this.hostId) {
      this.startMatch(playerId);
      return;
    }

    this.setPlayerReady(playerId, true);
  }

  public toRoomState(): RoomState {
    const players = Array.from(this.members.entries()).map(([id, member]) => {
      const status: RoomPlayerStatus =
        this.phase === MatchPhase.IN_GAME ? 'in_game' : member.isReady ? 'ready' : 'waiting';

      return {
        id,
        name: member.player.name,
        isHost: id === this.hostId,
        isReady: member.isReady,
        isBot: member.isBot,
        status,
        kills: member.player.kills,
        deaths: member.player.deaths,
      };
    });

    players.sort((a, b) => {
      if (a.isHost !== b.isHost) {
        return a.isHost ? -1 : 1;
      }
      if (a.isBot !== b.isBot) {
        return a.isBot ? 1 : -1;
      }
      return a.name.localeCompare(b.name);
    });

    return {
      roomId: this.id,
      hostId: this.hostId,
      phase: this.phase,
      players,
      settings: { ...this.settings },
      startedAt: this.startedAt,
      endsAt: this.endsAt,
      winnerId: this.winnerId,
    };
  }

  public buildStateForViewer(viewerId: string): GameState {
    const viewer = this.members.get(viewerId)?.player;
    const now = Date.now();
    const playerRadiusSq = PLAYER_INTEREST_RADIUS * PLAYER_INTEREST_RADIUS;
    const worldRadiusSq = WORLD_INTEREST_RADIUS * WORLD_INTEREST_RADIUS;

    const players = Array.from(this.members.values())
      .map((member) => member.player)
      .filter((player) => {
        if (!viewer) {
          return true;
        }
        if (player.id === viewer.id) {
          return true;
        }
        return this.distanceSq(viewer.x, viewer.y, player.x, player.y) <= playerRadiusSq;
      })
      .map((player) => this.quantizePlayerState(player.toState()));

    const bullets = this.combatSystem
      .getBulletStates()
      .filter((bullet) => {
        if (!viewer) {
          return true;
        }
        return this.distanceSq(viewer.x, viewer.y, bullet.x, bullet.y) <= playerRadiusSq;
      })
      .map((bullet) => ({
        ...bullet,
        x: this.quantize(bullet.x),
        y: this.quantize(bullet.y),
        vx: this.quantize(bullet.vx),
        vy: this.quantize(bullet.vy),
      }));

    const lootItems = this.lootSystem
      .getLootStates()
      .filter((loot) => {
        if (!viewer) {
          return true;
        }
        return this.distanceSq(viewer.x, viewer.y, loot.x, loot.y) <= worldRadiusSq;
      })
      .map((loot) => ({
        ...loot,
        x: this.quantize(loot.x),
        y: this.quantize(loot.y),
      }));

    const resourceNodes = this.lootSystem
      .getResourceNodeStates()
      .filter((node) => {
        if (!viewer) {
          return true;
        }
        return this.distanceSq(viewer.x, viewer.y, node.x, node.y) <= worldRadiusSq;
      })
      .map((node) => ({
        ...node,
        x: this.quantize(node.x),
        y: this.quantize(node.y),
      }));

    const walls = this.buildingSystem
      .getWallStates()
      .filter((wall) => {
        if (!viewer) {
          return true;
        }
        const wallCenterX = wall.tileX * TILE_SIZE + TILE_SIZE / 2;
        const wallCenterY = wall.tileY * TILE_SIZE + TILE_SIZE / 2;
        return this.distanceSq(viewer.x, viewer.y, wallCenterX, wallCenterY) <= worldRadiusSq;
      });

    const matchTimeRemainingMs =
      this.phase === MatchPhase.IN_GAME && this.endsAt
        ? Math.max(0, this.endsAt - now)
        : 0;

    return {
      timestamp: now,
      roomId: this.id,
      phase: this.phase,
      matchTimeRemainingMs,
      killLimit: this.settings.killLimit,
      gameMode: this.settings.gameMode,
      leaderboard: this.buildLeaderboardEntries(),
      players,
      bullets,
      lootItems,
      resourceNodes,
      walls,
    };
  }

  public getMatchSummary(reason: MatchEndReason): MatchEndSummary {
    const leaderboard = this.buildMatchStats();
    const winnerId = this.winnerId ?? leaderboard[0]?.playerId ?? null;
    const winnerName = winnerId ? this.members.get(winnerId)?.player.name ?? null : null;

    return {
      reason,
      winnerId,
      winnerName,
      leaderboard,
    };
  }

  private startLoop(): void {
    this.lastTickTime = Date.now();

    this.loopHandle = setInterval(() => {
      const now = Date.now();
      const deltaTime = Math.min(0.05, (now - this.lastTickTime) / 1000);
      this.lastTickTime = now;

      if (this.phase === MatchPhase.IN_GAME) {
        this.updateBots(deltaTime);
        this.updatePlayers(deltaTime);

        this.combatSystem.update(deltaTime, this.playersForSystems);
        this.lootSystem.update(deltaTime, this.playersForSystems);

        const combatEvents = this.combatSystem.flushEvents();
        for (const event of combatEvents) {
          this.callbacks.onCombatEvent(this.id, event);
        }

        const drops = this.combatSystem.flushDrops();
        for (const drop of drops) {
          this.lootSystem.spawnLoot(drop.x, drop.y, drop.loot);
        }

        const lootEvents = this.lootSystem.flushEvents();
        for (const event of lootEvents) {
          this.callbacks.onLootEvent(this.id, event);
        }

        const buildingEvents = this.buildingSystem.flushEvents();
        for (const event of buildingEvents) {
          this.callbacks.onBuildingEvent(this.id, event);
        }

        this.checkMatchEnd(now);

        this.updateAccumulatorMs += deltaTime * 1000;
        if (this.updateAccumulatorMs >= this.updateIntervalMs) {
          this.updateAccumulatorMs = 0;
          this.callbacks.onStateUpdate(this);
        }
      }
    }, 1000 / 60);
  }

  private updateBots(deltaTime: number): void {
    for (const [id, controller] of this.botControllers) {
      const member = this.members.get(id);
      if (!member) {
        continue;
      }

      const input = controller.createInput(deltaTime, member.player, this.members, this.settings.gameMode);
      member.player.queueInput(input);
    }
  }

  private updatePlayers(deltaTime: number): void {
    const canMoveChecker = (x: number, y: number): boolean => {
      const halfSize = PLAYER_SIZE / 2;
      const corners = [
        { x: x - halfSize, y: y - halfSize },
        { x: x + halfSize, y: y - halfSize },
        { x: x - halfSize, y: y + halfSize },
        { x: x + halfSize, y: y + halfSize },
      ];

      for (const corner of corners) {
        if (this.buildingSystem.isBlockedByWall(corner.x, corner.y)) {
          return false;
        }
      }
      return true;
    };

    for (const member of this.members.values()) {
      if (this.settings.gameMode === GameMode.UNLIMITED) {
        member.player.applyUnlimitedMode();
      }

      const { combatActions, healingActions } = member.player.processInputs(this.worldMap, canMoveChecker);

      for (const action of combatActions) {
        if (action.type === 'shoot' && action.bullet) {
          this.combatSystem.addBullet(action.bullet, action.clientTimestamp);
        }
      }

      for (const action of healingActions) {
        this.combatSystem.addHealingEvent(member.player.id, action);
      }

      const healingAction = member.player.update(deltaTime, this.worldMap, canMoveChecker);
      if (healingAction) {
        this.combatSystem.addHealingEvent(member.player.id, healingAction);
      }

      if (this.settings.gameMode === GameMode.UNLIMITED) {
        member.player.applyUnlimitedMode();
      }
    }
  }

  private checkMatchEnd(now: number): void {
    if (this.phase !== MatchPhase.IN_GAME) {
      return;
    }

    if (this.endsAt && now >= this.endsAt) {
      this.endMatch(MatchEndReason.TIME_LIMIT);
      return;
    }

    let killWinnerId: string | null = null;
    for (const [id, member] of this.members) {
      if (member.player.kills >= this.settings.killLimit) {
        killWinnerId = id;
        break;
      }
    }

    if (killWinnerId) {
      this.endMatch(MatchEndReason.KILL_LIMIT, killWinnerId);
    }
  }

  private endMatch(reason: MatchEndReason, forcedWinnerId?: string): void {
    if (this.phase !== MatchPhase.IN_GAME) {
      return;
    }

    const leaderboard = this.buildMatchStats();
    this.phase = MatchPhase.MATCH_END;
    this.endsAt = Date.now();
    this.winnerId = forcedWinnerId ?? leaderboard[0]?.playerId ?? null;

    this.callbacks.onStateUpdate(this);
    this.callbacks.onMatchEnd(this.id, this.getMatchSummary(reason));
    this.emitRoomUpdate();
  }

  private buildLeaderboardEntries(): LeaderboardEntry[] {
    const entries = Array.from(this.members.entries()).map(([id, member]) => ({
      playerId: id,
      name: member.player.name,
      kills: member.player.kills,
      deaths: member.player.deaths,
      isBot: member.isBot,
    }));

    entries.sort((a, b) => {
      if (b.kills !== a.kills) {
        return b.kills - a.kills;
      }
      if (a.deaths !== b.deaths) {
        return a.deaths - b.deaths;
      }
      return a.name.localeCompare(b.name);
    });

    return entries;
  }

  private buildMatchStats(): MatchPlayerStats[] {
    const entries = Array.from(this.members.entries()).map(([id, member]) => ({
      playerId: id,
      name: member.player.name,
      kills: member.player.kills,
      deaths: member.player.deaths,
      isBot: member.isBot,
      killStreak: member.player.killStreak,
      bestKillStreak: member.player.bestKillStreak,
    }));

    entries.sort((a, b) => {
      if (b.kills !== a.kills) {
        return b.kills - a.kills;
      }
      if (a.deaths !== b.deaths) {
        return a.deaths - b.deaths;
      }
      if (b.bestKillStreak !== a.bestKillStreak) {
        return b.bestKillStreak - a.bestKillStreak;
      }
      return a.name.localeCompare(b.name);
    });

    return entries;
  }

  private emitRoomUpdate(): void {
    this.callbacks.onRoomUpdate(this.toRoomState());
  }

  private createWorldSystems(): void {
    this.worldMap = new WorldMap();
    this.combatSystem = new CombatSystem(this.worldMap);
    this.lootSystem = new LootSystem(this.worldMap);
    this.buildingSystem = new BuildingSystem(this.worldMap);
    this.combatSystem.setBuildingSystem(this.buildingSystem);
  }

  private rebuildWorldForNewMatch(): void {
    const playersSnapshot = Array.from(this.members.entries()).map(([id, member]) => ({
      id,
      name: member.player.name,
      isBot: member.isBot,
      isReady: member.isBot,
    }));

    this.members.clear();
    this.playersForSystems.clear();
    this.botControllers.clear();

    this.createWorldSystems();

    for (const entry of playersSnapshot) {
      const spawn = this.worldMap.findSpawnPosition();
      const player = new Player(entry.id, entry.name, spawn.x, spawn.y);

      this.members.set(entry.id, {
        player,
        isBot: entry.isBot,
        isReady: entry.isReady,
      });
      this.playersForSystems.set(entry.id, player);

      if (entry.isBot) {
        this.botControllers.set(entry.id, new BotController());
      }
    }
  }

  private ensureBotPopulation(targetBotCount: number): void {
    const clampedTarget = Math.max(
      0,
      Math.min(MAX_BOTS_PER_ROOM, Math.min(targetBotCount, this.settings.maxPlayers - this.getHumanPlayerIds().length))
    );

    let currentBotCount = this.getCurrentBotCount();

    while (currentBotCount < clampedTarget) {
      const botId = `bot_${this.id}_${++this.botCounter}`;
      const botName = `Bot ${this.botCounter}`;
      const spawn = this.worldMap.findSpawnPosition();
      const botPlayer = new Player(botId, botName, spawn.x, spawn.y);

      this.members.set(botId, {
        player: botPlayer,
        isBot: true,
        isReady: true,
      });
      this.playersForSystems.set(botId, botPlayer);
      this.botControllers.set(botId, new BotController());

      currentBotCount += 1;
    }

    while (currentBotCount > clampedTarget) {
      const removableBotId = Array.from(this.members.entries()).find(([, member]) => member.isBot)?.[0];
      if (!removableBotId) {
        break;
      }

      this.combatSystem.removeBulletsFromPlayer(removableBotId);
      this.members.delete(removableBotId);
      this.playersForSystems.delete(removableBotId);
      this.botControllers.delete(removableBotId);
      currentBotCount -= 1;
    }
  }

  private getCurrentBotCount(): number {
    let count = 0;
    for (const member of this.members.values()) {
      if (member.isBot) {
        count += 1;
      }
    }
    return count;
  }

  private buildSettings(patch: Partial<RoomSettings> | undefined): RoomSettings {
    const defaults: RoomSettings = {
      matchTimeMinutes: DEFAULT_MATCH_TIME_MINUTES,
      killLimit: DEFAULT_KILL_LIMIT,
      gameMode: GameMode.NORMAL,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      fillWithBots: false,
    };

    if (!patch) {
      return defaults;
    }

    return {
      matchTimeMinutes: this.clampInt(
        patch.matchTimeMinutes ?? defaults.matchTimeMinutes,
        MIN_MATCH_TIME_MINUTES,
        MAX_MATCH_TIME_MINUTES
      ),
      killLimit: this.clampInt(patch.killLimit ?? defaults.killLimit, MIN_KILL_LIMIT, MAX_KILL_LIMIT),
      gameMode: patch.gameMode ?? defaults.gameMode,
      maxPlayers: this.clampInt(patch.maxPlayers ?? defaults.maxPlayers, 2, MAX_PLAYERS_PER_ROOM),
      fillWithBots: patch.fillWithBots ?? defaults.fillWithBots,
    };
  }

  private clampInt(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) {
      return min;
    }

    return Math.max(min, Math.min(max, Math.round(value)));
  }

  private quantize(value: number): number {
    return Math.round(value * 10) / 10;
  }

  private quantizePlayerState(state: PlayerState): PlayerState {
    return {
      ...state,
      x: this.quantize(state.x),
      y: this.quantize(state.y),
      vx: this.quantize(state.vx),
      vy: this.quantize(state.vy),
      rotation: this.quantize(state.rotation),
      weaponState: {
        ...state.weaponState,
        reloadProgress: Math.round(state.weaponState.reloadProgress * 100) / 100,
      },
      healingState: {
        ...state.healingState,
        healProgress: Math.round(state.healingState.healProgress * 100) / 100,
      },
    };
  }

  private distanceSq(ax: number, ay: number, bx: number, by: number): number {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }
}
