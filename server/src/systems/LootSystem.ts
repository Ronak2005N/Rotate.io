import {
  LootItemState,
  ResourceNodeState,
  WeaponType,
  MedType,
  Rarity,
  ResourceType,
  TerrainType,
  LOOT_SPAWN_COUNT,
  RESOURCE_NODE_COUNT,
  PICKUP_RADIUS,
  RARITY_SPAWN_WEIGHTS,
  TILE_SIZE,
  LOOT_RESPAWN_MIN,
  LOOT_RESPAWN_MAX,
  MIN_ACTIVE_LOOT,
  XP_PER_LOOT_PICKUP,
  XP_PER_RESOURCE_UNIT,
  PLAYER_SIZE,
} from '../../../shared';
import { LootItem } from '../entities/LootItem';
import { ResourceNode } from '../entities/ResourceNode';
import { Player } from '../entities/Player';
import { WorldMap } from '../world/WorldMap';

export interface LootEvent {
  type: 'loot_spawned' | 'loot_picked_up' | 'resource_collected' | 'resource_depleted' | 'resource_respawned';
  data: any;
}

interface ScheduledLootRespawn {
  remainingSeconds: number;
}

export class LootSystem {
  private lootItems: Map<string, LootItem> = new Map();
  private resourceNodes: Map<string, ResourceNode> = new Map();
  private worldMap: WorldMap;
  private pendingEvents: LootEvent[] = [];
  private scheduledLootRespawns: ScheduledLootRespawn[] = [];

  constructor(worldMap: WorldMap) {
    this.worldMap = worldMap;
    this.initializeLoot();
    this.initializeResources();
  }

  private initializeLoot(): void {
    for (let i = 0; i < LOOT_SPAWN_COUNT; i++) {
      const pos = this.findBalancedSpawnPosition();
      if (pos) {
        const loot = this.createRandomLoot(pos.x, pos.y);
        this.lootItems.set(loot.id, loot);
        console.log(
          `[Loot] Spawned ${this.describeLoot(loot)} id=${loot.id} at (${Math.round(pos.x)}, ${Math.round(pos.y)})`
        );
      }
    }
  }

  private initializeResources(): void {
    const resourceTypes = [ResourceType.WOOD, ResourceType.STONE, ResourceType.METAL];
    const weights = [50, 35, 15]; // Wood is more common

    for (let i = 0; i < RESOURCE_NODE_COUNT; i++) {
      const pos = this.findValidSpawnPosition();
      if (pos) {
        const resourceType = this.weightedRandom(resourceTypes, weights);
        const node = new ResourceNode(pos.x, pos.y, resourceType);
        this.resourceNodes.set(node.id, node);
      }
    }
  }

  private findValidSpawnPosition(quadrant?: number): { x: number; y: number } | null {
    const maxAttempts = 80;

    let minTileX = 0;
    let maxTileX = this.worldMap.width - 1;
    let minTileY = 0;
    let maxTileY = this.worldMap.height - 1;

    if (quadrant !== undefined) {
      const halfX = Math.floor(this.worldMap.width / 2);
      const halfY = Math.floor(this.worldMap.height / 2);

      switch (quadrant) {
        case 0: // top-left
          maxTileX = halfX - 1;
          maxTileY = halfY - 1;
          break;
        case 1: // top-right
          minTileX = halfX;
          maxTileY = halfY - 1;
          break;
        case 2: // bottom-left
          maxTileX = halfX - 1;
          minTileY = halfY;
          break;
        case 3: // bottom-right
          minTileX = halfX;
          minTileY = halfY;
          break;
      }
    }

    if (minTileX > maxTileX || minTileY > maxTileY) {
      return null;
    }

    for (let i = 0; i < maxAttempts; i++) {
      const tileX = this.randomInt(minTileX, maxTileX);
      const tileY = this.randomInt(minTileY, maxTileY);

      const terrain = this.worldMap.tiles[tileY][tileX];
      if (terrain !== TerrainType.GRASS) {
        continue;
      }

      const x = tileX * TILE_SIZE + TILE_SIZE / 2;
      const y = tileY * TILE_SIZE + TILE_SIZE / 2;

      if (!this.isSpawnPositionClear(x, y, 80)) {
        continue;
      }

      return { x, y };
    }

    return null;
  }

  private findBalancedSpawnPosition(): { x: number; y: number } | null {
    const quadrantCounts = [0, 0, 0, 0];

    for (const loot of this.lootItems.values()) {
      quadrantCounts[this.getQuadrant(loot.x, loot.y)] += 1;
    }

    const quadrants = [0, 1, 2, 3].sort((a, b) => {
      if (quadrantCounts[a] !== quadrantCounts[b]) {
        return quadrantCounts[a] - quadrantCounts[b];
      }
      return Math.random() < 0.5 ? -1 : 1;
    });

    for (const quadrant of quadrants) {
      const pos = this.findValidSpawnPosition(quadrant);
      if (pos) {
        return pos;
      }
    }

    return this.findValidSpawnPosition();
  }

  private randomInt(min: number, max: number): number {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  private isSpawnPositionClear(x: number, y: number, minDistance: number): boolean {
    const minDistanceSq = minDistance * minDistance;

    for (const loot of this.lootItems.values()) {
      const dx = loot.x - x;
      const dy = loot.y - y;
      if (dx * dx + dy * dy < minDistanceSq) {
        return false;
      }
    }

    for (const node of this.resourceNodes.values()) {
      const dx = node.x - x;
      const dy = node.y - y;
      if (dx * dx + dy * dy < minDistanceSq) {
        return false;
      }
    }

    return true;
  }

  private getQuadrant(x: number, y: number): number {
    const halfWidth = (this.worldMap.width * TILE_SIZE) / 2;
    const halfHeight = (this.worldMap.height * TILE_SIZE) / 2;
    const right = x >= halfWidth;
    const bottom = y >= halfHeight;

    if (!right && !bottom) return 0;
    if (right && !bottom) return 1;
    if (!right && bottom) return 2;
    return 3;
  }

  private createRandomLoot(x: number, y: number): LootItem {
    // 60% chance for weapon, 40% for med
    if (Math.random() < 0.6) {
      const weaponTypes = [WeaponType.PISTOL, WeaponType.M14];
      const weaponType = weaponTypes[Math.floor(Math.random() * weaponTypes.length)];
      const rarity = this.rollRarity();
      return LootItem.createWeapon(x, y, weaponType, rarity);
    } else {
      const medTypes = [MedType.SMALL, MedType.BIG];
      const weights = [70, 30]; // Small meds are more common
      const medType = this.weightedRandom(medTypes, weights);
      return LootItem.createMed(x, y, medType);
    }
  }

  private describeLoot(loot: LootItem): string {
    if (loot.lootType === 'weapon' && loot.weaponType && loot.rarity) {
      return `${loot.lootType}:${loot.weaponType}:${loot.rarity}`;
    }

    if (loot.lootType === 'med' && loot.medType) {
      return `${loot.lootType}:${loot.medType}`;
    }

    return loot.lootType;
  }

  private rollRarity(): Rarity {
    const rarities = Object.values(Rarity) as Rarity[];
    const weights = rarities.map((r) => RARITY_SPAWN_WEIGHTS[r]);
    return this.weightedRandom(rarities, weights);
  }

  private weightedRandom<T>(items: T[], weights: number[]): T {
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let random = Math.random() * totalWeight;

    for (let i = 0; i < items.length; i++) {
      random -= weights[i];
      if (random <= 0) {
        return items[i];
      }
    }

    return items[items.length - 1];
  }

  public update(deltaTime: number, players: Map<string, Player>): void {
    // Check for loot pickups
    this.checkLootPickups(players);

    // Check for resource collection
    this.checkResourceCollection(players);

    // Update resource respawn timers
    this.updateResourceNodes(deltaTime);

    // Process scheduled loot respawns
    this.updateLootRespawns(deltaTime);

    // Keep the map supplied with enough loot
    this.ensureMinimumLoot();
  }

  private isPlayerColliding(player: Player): boolean {
    const halfSize = PLAYER_SIZE / 2;
    const corners = [
      { x: player.x - halfSize, y: player.y - halfSize },
      { x: player.x + halfSize, y: player.y - halfSize },
      { x: player.x - halfSize, y: player.y + halfSize },
      { x: player.x + halfSize, y: player.y + halfSize },
    ];

    for (const corner of corners) {
      if (!this.worldMap.isWalkableAt(corner.x, corner.y)) return true;
    }
    return false;
  }

  private checkLootPickups(players: Map<string, Player>): void {
    for (const player of players.values()) {
      if (player.isPlayerDead()) continue;
      if (this.isPlayerColliding(player)) continue;

      for (const [lootId, loot] of this.lootItems) {
        const dx = player.x - loot.x;
        const dy = player.y - loot.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < PICKUP_RADIUS) {
          if (player.pickupLoot(loot)) {
            player.addXp(XP_PER_LOOT_PICKUP);
            console.log(`[Loot] Pickup player=${player.id} loot=${this.describeLoot(loot)} id=${loot.id}`);
            this.pendingEvents.push({
              type: 'loot_picked_up',
              data: {
                lootId: loot.id,
                playerId: player.id,
              },
            });
            this.lootItems.delete(lootId);
            this.scheduleLootRespawn();
          }
        }
      }
    }
  }

  private scheduleLootRespawn(): void {
    const delaySeconds = LOOT_RESPAWN_MIN + Math.random() * (LOOT_RESPAWN_MAX - LOOT_RESPAWN_MIN);
    this.scheduledLootRespawns.push({
      remainingSeconds: delaySeconds,
    });
  }

  private updateLootRespawns(deltaTime: number): void {
    let readyRespawns = 0;

    for (const respawn of this.scheduledLootRespawns) {
      respawn.remainingSeconds -= deltaTime;
      if (respawn.remainingSeconds <= 0) {
        readyRespawns += 1;
      }
    }

    this.scheduledLootRespawns = this.scheduledLootRespawns.filter((respawn) => respawn.remainingSeconds > 0);

    for (let i = 0; i < readyRespawns; i++) {
      const pos = this.findBalancedSpawnPosition();
      if (!pos) {
        continue;
      }

      this.spawnRandomLootAt(pos.x, pos.y);
    }
  }

  private ensureMinimumLoot(): void {
    const futureLootCount = this.lootItems.size + this.scheduledLootRespawns.length;
    if (futureLootCount >= MIN_ACTIVE_LOOT) {
      return;
    }

    const deficit = MIN_ACTIVE_LOOT - futureLootCount;
    for (let i = 0; i < deficit; i++) {
      const pos = this.findBalancedSpawnPosition();
      if (!pos) {
        break;
      }

      this.spawnRandomLootAt(pos.x, pos.y);
    }
  }

  private checkResourceCollection(players: Map<string, Player>): void {
    for (const player of players.values()) {
      if (player.isPlayerDead()) continue;
      if (this.isPlayerColliding(player)) continue;

      for (const node of this.resourceNodes.values()) {
        if (node.depleted) continue;

        const dx = player.x - node.x;
        const dy = player.y - node.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < PICKUP_RADIUS) {
          const collected = node.collect(node.amount); // Collect all at once
          player.addResource(node.resourceType, collected);
          player.addXp(Math.max(1, collected * XP_PER_RESOURCE_UNIT));

          this.pendingEvents.push({
            type: 'resource_collected',
            data: {
              nodeId: node.id,
              playerId: player.id,
              resourceType: node.resourceType,
              amount: collected,
            },
          });

          if (node.depleted) {
            this.pendingEvents.push({
              type: 'resource_depleted',
              data: { nodeId: node.id },
            });
          }
        }
      }
    }
  }

  private updateResourceNodes(deltaTime: number): void {
    for (const node of this.resourceNodes.values()) {
      if (node.update(deltaTime)) {
        const respawnPos = this.findValidSpawnPosition();
        if (respawnPos) {
          node.x = respawnPos.x;
          node.y = respawnPos.y;
        }

        this.pendingEvents.push({
          type: 'resource_respawned',
          data: node.toState(),
        });
      }
    }
  }

  public spawnLoot(x: number, y: number, loot: LootItem): void {
    loot.x = x;
    loot.y = y;
    this.lootItems.set(loot.id, loot);

    console.log(`[Loot] Spawned ${this.describeLoot(loot)} id=${loot.id} at (${Math.round(x)}, ${Math.round(y)})`);

    this.pendingEvents.push({
      type: 'loot_spawned',
      data: loot.toState(),
    });
  }

  public spawnRandomLootAt(x: number, y: number): void {
    const loot = this.createRandomLoot(x, y);
    this.lootItems.set(loot.id, loot);

    console.log(`[Loot] Spawned ${this.describeLoot(loot)} id=${loot.id} at (${Math.round(x)}, ${Math.round(y)})`);

    this.pendingEvents.push({
      type: 'loot_spawned',
      data: loot.toState(),
    });
  }

  public flushEvents(): LootEvent[] {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return events;
  }

  public getLootStates(): LootItemState[] {
    return Array.from(this.lootItems.values()).map((l) => l.toState());
  }

  public getResourceNodeStates(): ResourceNodeState[] {
    return Array.from(this.resourceNodes.values()).map((n) => n.toState());
  }
}
