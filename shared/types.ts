import {
  TerrainType,
  WeaponType,
  Rarity,
  MedType,
  ResourceType,
  WallType,
  LootType,
  EvolutionType,
  GameMode,
  MatchPhase,
  MatchEndReason,
} from './constants';

// Weapon state for ranged weapons
export interface WeaponState {
  type: WeaponType;
  ammo: number;
  isReloading: boolean;
  reloadProgress: number; // 0-1
  rarity: Rarity;
}

// Inventory for meds
export interface MedItem {
  type: MedType;
  count: number;
}

// Resource inventory
export interface ResourceInventory {
  [ResourceType.WOOD]: number;
  [ResourceType.STONE]: number;
  [ResourceType.METAL]: number;
}

// Healing state
export interface HealingState {
  isHealing: boolean;
  healProgress: number; // 0-1
  medType: MedType | null;
}

export interface EvolutionBonusState {
  [EvolutionType.DAMAGE]: number;
  [EvolutionType.RELOAD]: number;
  [EvolutionType.VITALITY]: number;
}

// Player state
export interface PlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  health: number;
  maxHealth: number;
  rotation: number; // facing direction in radians
  currentWeapon: WeaponType;
  weaponState: WeaponState;
  isAttacking: boolean;
  isDashing: boolean;
  lastProcessedInput: number;
  kills: number;
  deaths: number;
  killStreak: number;
  bestKillStreak: number;
  xp: number;
  level: number;
  xpToNextLevel: number;
  evolutionPoints: number;
  evolutionBonuses: EvolutionBonusState;
  isRespawnImmune: boolean;
  // Inventory
  ownedWeapons: WeaponType[];
  meds: MedItem[];
  resources: ResourceInventory;
  healingState: HealingState;
}

export type RoomPlayerStatus = 'waiting' | 'ready' | 'in_game';

export interface RoomSettings {
  matchTimeMinutes: number;
  killLimit: number;
  gameMode: GameMode;
  maxPlayers: number;
  fillWithBots: boolean;
}

export interface RoomPlayerSummary {
  id: string;
  name: string;
  isHost: boolean;
  isReady: boolean;
  isBot: boolean;
  status: RoomPlayerStatus;
  kills: number;
  deaths: number;
}

export interface LeaderboardEntry {
  playerId: string;
  name: string;
  kills: number;
  deaths: number;
  isBot: boolean;
}

export interface RoomState {
  roomId: string;
  hostId: string;
  phase: MatchPhase;
  players: RoomPlayerSummary[];
  settings: RoomSettings;
  startedAt: number | null;
  endsAt: number | null;
  winnerId: string | null;
}

export interface MatchPlayerStats extends LeaderboardEntry {
  killStreak: number;
  bestKillStreak: number;
}

// Loot item on ground
export interface LootItemState {
  id: string;
  x: number;
  y: number;
  lootType: LootType;
  // For weapons
  weaponType?: WeaponType;
  rarity?: Rarity;
  // For meds
  medType?: MedType;
}

// Resource node on map
export interface ResourceNodeState {
  id: string;
  x: number;
  y: number;
  resourceType: ResourceType;
  amount: number;
  depleted: boolean;
}

// Wall/building on map
export interface WallState {
  id: string;
  tileX: number;
  tileY: number;
  wallType: WallType;
  health: number;
  maxHealth: number;
  ownerId: string;
}

// Bullet state
export interface BulletState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  weaponType: WeaponType;
}

// Input from client
export interface PlayerInput {
  sequenceNumber: number;
  clientTimestamp: number;
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  deltaTime: number;
  // Combat inputs
  rotation: number; // mouse angle in radians
  attack: boolean; // left click / attack
  reload: boolean; // R key
  switchWeapon: WeaponType | null; // weapon to switch to
  // New inputs
  heal: MedType | null; // which med to use
  cancelHeal: boolean; // cancel healing
  build: WallType | null; // wall type to build
  buildTileX?: number; // target tile X
  buildTileY?: number; // target tile Y
  evolutionChoice?: EvolutionType | null;
}

// Game state broadcast to clients
export interface GameState {
  timestamp: number;
  roomId: string;
  phase: MatchPhase;
  matchTimeRemainingMs: number;
  killLimit: number;
  gameMode: GameMode;
  leaderboard: LeaderboardEntry[];
  players: PlayerState[];
  bullets: BulletState[];
  lootItems: LootItemState[];
  resourceNodes: ResourceNodeState[];
  walls: WallState[];
}

// Combat event for hit feedback
export interface HitEvent {
  targetId: string;
  attackerId: string;
  damage: number;
  knockbackX: number;
  knockbackY: number;
  weaponType: WeaponType;
}

// Map data
export interface MapData {
  width: number;
  height: number;
  tileSize: number;
  tiles: TerrainType[][];
}

// WebSocket message types
export enum MessageType {
  // Client -> Server
  JOIN = 'join',
  QUICK_JOIN = 'quick_join',
  CREATE_ROOM = 'create_room',
  JOIN_ROOM = 'join_room',
  PLAYER_READY = 'player_ready',
  UPDATE_ROOM_SETTINGS = 'update_room_settings',
  START_MATCH = 'start_match',
  RETURN_TO_LOBBY = 'return_to_lobby',
  PLAY_AGAIN = 'play_again',
  INPUT = 'input',
  LEAVE = 'leave',

  // Server -> Client
  WELCOME = 'welcome',
  ROOM_UPDATE = 'room_update',
  MATCH_END = 'match_end',
  ERROR = 'error',
  PLAYER_JOINED = 'player_joined',
  PLAYER_LEFT = 'player_left',
  STATE_UPDATE = 'state_update',
  MAP_DATA = 'map_data',

  // Combat events (Server -> Client)
  BULLET_SPAWNED = 'bullet_spawned',
  BULLET_DESTROYED = 'bullet_destroyed',
  PLAYER_HIT = 'player_hit',
  PLAYER_DIED = 'player_died',
  PLAYER_RESPAWNED = 'player_respawned',

  // Loot events
  LOOT_SPAWNED = 'loot_spawned',
  LOOT_PICKED_UP = 'loot_picked_up',
  RESOURCE_COLLECTED = 'resource_collected',
  RESOURCE_DEPLETED = 'resource_depleted',
  RESOURCE_RESPAWNED = 'resource_respawned',

  // Building events
  WALL_PLACED = 'wall_placed',
  WALL_DAMAGED = 'wall_damaged',
  WALL_DESTROYED = 'wall_destroyed',

  // Healing events
  HEAL_STARTED = 'heal_started',
  HEAL_COMPLETED = 'heal_completed',
  HEAL_INTERRUPTED = 'heal_interrupted',
}

// Client -> Server messages
export interface JoinMessage {
  type: MessageType.JOIN;
  name: string;
  roomId?: string;
  singlePlayer?: boolean;
}

export interface QuickJoinMessage {
  type: MessageType.QUICK_JOIN;
  name: string;
}

export interface CreateRoomMessage {
  type: MessageType.CREATE_ROOM;
  name: string;
  settings?: Partial<RoomSettings>;
  singlePlayer?: boolean;
  botCount?: number;
}

export interface JoinRoomMessage {
  type: MessageType.JOIN_ROOM;
  name: string;
  roomId: string;
}

export interface PlayerReadyMessage {
  type: MessageType.PLAYER_READY;
  ready: boolean;
}

export interface UpdateRoomSettingsMessage {
  type: MessageType.UPDATE_ROOM_SETTINGS;
  settings: Partial<Pick<RoomSettings, 'matchTimeMinutes' | 'killLimit' | 'gameMode' | 'fillWithBots'>>;
}

export interface StartMatchMessage {
  type: MessageType.START_MATCH;
}

export interface ReturnToLobbyMessage {
  type: MessageType.RETURN_TO_LOBBY;
}

export interface PlayAgainMessage {
  type: MessageType.PLAY_AGAIN;
}

export interface InputMessage {
  type: MessageType.INPUT;
  input: PlayerInput;
}

// Server -> Client messages
export interface WelcomeMessage {
  type: MessageType.WELCOME;
  playerId: string;
  room: RoomState;
  state: GameState;
}

export interface RoomUpdateMessage {
  type: MessageType.ROOM_UPDATE;
  room: RoomState;
}

export interface MatchEndMessage {
  type: MessageType.MATCH_END;
  roomId: string;
  reason: MatchEndReason;
  winnerId: string | null;
  winnerName: string | null;
  leaderboard: MatchPlayerStats[];
}

export interface ErrorMessage {
  type: MessageType.ERROR;
  message: string;
  code?: string;
}

export interface PlayerJoinedMessage {
  type: MessageType.PLAYER_JOINED;
  player: PlayerState;
}

export interface PlayerLeftMessage {
  type: MessageType.PLAYER_LEFT;
  playerId: string;
}

export interface StateUpdateMessage {
  type: MessageType.STATE_UPDATE;
  state: GameState;
}

export interface MapDataMessage {
  type: MessageType.MAP_DATA;
  map: MapData;
}

// Combat event messages
export interface BulletSpawnedMessage {
  type: MessageType.BULLET_SPAWNED;
  bullet: BulletState;
}

export interface BulletDestroyedMessage {
  type: MessageType.BULLET_DESTROYED;
  bulletId: string;
  hitPosition: { x: number; y: number };
}

export interface PlayerHitMessage {
  type: MessageType.PLAYER_HIT;
  hit: HitEvent;
}

export interface PlayerDiedMessage {
  type: MessageType.PLAYER_DIED;
  playerId: string;
  killerId: string;
  killerName?: string;
  victimName?: string;
  killerKillStreak?: number;
  multiKillLabel?: string;
  streakLabel?: string;
}

export interface PlayerRespawnedMessage {
  type: MessageType.PLAYER_RESPAWNED;
  player: PlayerState;
}

// Loot messages
export interface LootSpawnedMessage {
  type: MessageType.LOOT_SPAWNED;
  loot: LootItemState;
}

export interface LootPickedUpMessage {
  type: MessageType.LOOT_PICKED_UP;
  lootId: string;
  playerId: string;
}

export interface ResourceCollectedMessage {
  type: MessageType.RESOURCE_COLLECTED;
  nodeId: string;
  playerId: string;
  resourceType: ResourceType;
  amount: number;
}

export interface ResourceDepletedMessage {
  type: MessageType.RESOURCE_DEPLETED;
  nodeId: string;
}

export interface ResourceRespawnedMessage {
  type: MessageType.RESOURCE_RESPAWNED;
  node: ResourceNodeState;
}

// Building messages
export interface WallPlacedMessage {
  type: MessageType.WALL_PLACED;
  wall: WallState;
}

export interface WallDamagedMessage {
  type: MessageType.WALL_DAMAGED;
  wallId: string;
  health: number;
  damage: number;
}

export interface WallDestroyedMessage {
  type: MessageType.WALL_DESTROYED;
  wallId: string;
}

// Healing messages
export interface HealStartedMessage {
  type: MessageType.HEAL_STARTED;
  playerId: string;
  medType: MedType;
}

export interface HealCompletedMessage {
  type: MessageType.HEAL_COMPLETED;
  playerId: string;
  healAmount: number;
}

export interface HealInterruptedMessage {
  type: MessageType.HEAL_INTERRUPTED;
  playerId: string;
}

export type ClientMessage =
  | JoinMessage
  | QuickJoinMessage
  | CreateRoomMessage
  | JoinRoomMessage
  | PlayerReadyMessage
  | UpdateRoomSettingsMessage
  | StartMatchMessage
  | ReturnToLobbyMessage
  | PlayAgainMessage
  | InputMessage;

export type ServerMessage =
  | WelcomeMessage
  | RoomUpdateMessage
  | MatchEndMessage
  | ErrorMessage
  | PlayerJoinedMessage
  | PlayerLeftMessage
  | StateUpdateMessage
  | MapDataMessage
  | BulletSpawnedMessage
  | BulletDestroyedMessage
  | PlayerHitMessage
  | PlayerDiedMessage
  | PlayerRespawnedMessage
  | LootSpawnedMessage
  | LootPickedUpMessage
  | ResourceCollectedMessage
  | ResourceDepletedMessage
  | ResourceRespawnedMessage
  | WallPlacedMessage
  | WallDamagedMessage
  | WallDestroyedMessage
  | HealStartedMessage
  | HealCompletedMessage
  | HealInterruptedMessage;
