// World constants
export const TILE_SIZE = 40;
export const WORLD_WIDTH = 200;
export const WORLD_HEIGHT = 200;
export const WORLD_PIXEL_WIDTH = WORLD_WIDTH * TILE_SIZE;
export const WORLD_PIXEL_HEIGHT = WORLD_HEIGHT * TILE_SIZE;

// Game loop
export const SERVER_TICK_RATE = 60; // ticks per second
export const SERVER_TICK_MS = 1000 / SERVER_TICK_RATE;
export const CLIENT_INTERPOLATION_DELAY = 100; // ms

// Player constants
export const PLAYER_SPEED = 140; // pixels per second
export const PLAYER_SIZE = 32;
export const PLAYER_MAX_HEALTH = 100;

// Terrain movement multipliers
export const TERRAIN_SPEED_MULTIPLIER = {
  GRASS: 1.0,
  WATER: 0.5,
  ROCK: 0.0, // blocks movement
};

// Terrain types
export enum TerrainType {
  GRASS = 0,
  WATER = 1,
  ROCK = 2,
}

// Network
export const WS_PORT = 3001;
export const WS_UPDATE_RATE = 30; // state broadcasts per second

// Room and match defaults
export const MAX_PLAYERS_PER_ROOM = 8;
export const ROOM_CODE_LENGTH = 6;
export const MIN_MATCH_TIME_MINUTES = 5;
export const MAX_MATCH_TIME_MINUTES = 10;
export const DEFAULT_MATCH_TIME_MINUTES = 7;
export const MIN_KILL_LIMIT = 5;
export const MAX_KILL_LIMIT = 100;
export const DEFAULT_KILL_LIMIT = 30;
export const BOT_DEFAULT_COUNT = 5;
export const MAX_BOTS_PER_ROOM = 16;

export enum MatchPhase {
  LOBBY = 'lobby',
  IN_GAME = 'in_game',
  MATCH_END = 'match_end',
}

export enum GameMode {
  NORMAL = 'normal',
  UNLIMITED = 'unlimited',
}

export enum MatchEndReason {
  TIME_LIMIT = 'time_limit',
  KILL_LIMIT = 'kill_limit',
}

// Server-side networking compensation
export const LAG_COMPENSATION_MAX_MS = 200;
export const LAG_COMPENSATION_FACTOR = 0.5;

// Weapon Types
export enum WeaponType {
  SPEAR = 'spear',
  PISTOL = 'pistol',
  M14 = 'm14',
}

// Weapon Stats
export const WEAPON_STATS = {
  [WeaponType.SPEAR]: {
    damage: 25,
    range: TILE_SIZE,
    attackSpeed: 1.5, // seconds between attacks
    dashDistance: 30, // forward dash pixels
    dashDuration: 0.1, // seconds
    knockback: 80,
  },
  [WeaponType.PISTOL]: {
    damage: 10,
    fireRate: 0.2, // seconds between shots
    magazineSize: 12,
    reloadTime: 1.2, // seconds
    bulletSpeed: 800, // pixels per second
    bulletRange: TILE_SIZE * 4, // four tiles
    knockback: 40,
  },
  [WeaponType.M14]: {
    damage: 35,
    fireRate: 0.8, // seconds between shots
    magazineSize: 8,
    reloadTime: 2.0, // seconds
    bulletSpeed: 1000, // pixels per second
    bulletRange: TILE_SIZE * 6, // six tiles
    knockback: 100,
  },
} as const;

// Combat constants
export const KNOCKBACK_DURATION = 0.15; // seconds
export const INVINCIBILITY_AFTER_HIT = 0.1; // seconds
export const BULLET_SIZE = 6;
export const RESPAWN_IMMUNITY_TIME = 1.2; // seconds

// Progression
export const XP_PER_KILL = 120;
export const XP_PER_LOOT_PICKUP = 18;
export const XP_PER_RESOURCE_UNIT = 1;
export const BASE_XP_TO_NEXT_LEVEL = 100;
export const XP_LEVEL_SCALING = 1.35;

// Kill streak timing
export const MULTI_KILL_WINDOW_MS = 4000;

export enum EvolutionType {
  DAMAGE = 'damage',
  RELOAD = 'reload',
  VITALITY = 'vitality',
}

export const EVOLUTION_CARD_DESCRIPTIONS = {
  [EvolutionType.DAMAGE]: {
    title: 'High Caliber',
    description: '+15% weapon and melee damage',
  },
  [EvolutionType.RELOAD]: {
    title: 'Speed Loader',
    description: '+15% reload speed',
  },
  [EvolutionType.VITALITY]: {
    title: 'Fortified Core',
    description: '+20 max health',
  },
} as const;

// Rarity system
export enum Rarity {
  COMMON = 'common',
  RARE = 'rare',
  EPIC = 'epic',
  LEGENDARY = 'legendary',
}

export const RARITY_MULTIPLIERS = {
  [Rarity.COMMON]: 1.0,
  [Rarity.RARE]: 1.25,
  [Rarity.EPIC]: 1.5,
  [Rarity.LEGENDARY]: 2.0,
} as const;

export const RARITY_COLORS = {
  [Rarity.COMMON]: 0x9d9d9d, // Gray
  [Rarity.RARE]: 0x0070dd, // Blue
  [Rarity.EPIC]: 0xa335ee, // Purple
  [Rarity.LEGENDARY]: 0xff8000, // Orange
} as const;

export const RARITY_SPAWN_WEIGHTS = {
  [Rarity.COMMON]: 60,
  [Rarity.RARE]: 25,
  [Rarity.EPIC]: 12,
  [Rarity.LEGENDARY]: 3,
} as const;

// Loot types
export enum LootType {
  WEAPON = 'weapon',
  MED = 'med',
}

// Med types
export enum MedType {
  SMALL = 'small',
  BIG = 'big',
}

export const MED_STATS = {
  [MedType.SMALL]: {
    healAmount: 30,
    useTime: 2.0, // seconds
    name: 'Bandage',
  },
  [MedType.BIG]: {
    healAmount: 100, // full heal
    useTime: 5.0, // seconds
    name: 'Med Kit',
  },
} as const;

export const MAX_MEDS = 3;

// Resource types
export enum ResourceType {
  WOOD = 'wood',
  STONE = 'stone',
  METAL = 'metal',
}

export const RESOURCE_NODE_STATS = {
  [ResourceType.WOOD]: {
    amount: 30,
    respawnTime: 60, // seconds
    color: 0x8b4513,
    name: 'Tree',
  },
  [ResourceType.STONE]: {
    amount: 20,
    respawnTime: 90,
    color: 0x808080,
    name: 'Rock',
  },
  [ResourceType.METAL]: {
    amount: 10,
    respawnTime: 120,
    color: 0xc0c0c0,
    name: 'Metal Ore',
  },
} as const;

export const PICKUP_RADIUS = 40; // auto pickup range

// Building/Wall types
export enum WallType {
  WEAK = 'weak',
  STRONG = 'strong',
}

export const WALL_STATS = {
  [WallType.WEAK]: {
    maxHealth: 100,
    cost: { [ResourceType.WOOD]: 10 },
    name: 'Wooden Wall',
    color: 0x8b4513,
  },
  [WallType.STRONG]: {
    maxHealth: 300,
    cost: { [ResourceType.STONE]: 15, [ResourceType.METAL]: 5 },
    name: 'Stone Wall',
    color: 0x696969,
  },
} as const;

export const WALL_SIZE = TILE_SIZE; // walls are tile-sized

// Loot spawn settings
export const LOOT_SPAWN_COUNT = 50; // initial loot items on map
export const RESOURCE_NODE_COUNT = 100; // resource nodes on map
export const LOOT_RESPAWN_TIME = 30; // seconds
export const LOOT_RESPAWN_MIN = 30; // seconds
export const LOOT_RESPAWN_MAX = 60; // seconds
export const MIN_ACTIVE_LOOT = 35;

// Interest management radii (pixels)
export const PLAYER_INTEREST_RADIUS = 1400;
export const WORLD_INTEREST_RADIUS = 1800;

// Kill drop chances
export const KILL_DROP_CHANCES = {
  weapon: 0.3,
  med: 0.5,
  resources: 0.8,
} as const;

export const KILL_DROP_RESOURCE_RANGE = { min: 5, max: 15 };
