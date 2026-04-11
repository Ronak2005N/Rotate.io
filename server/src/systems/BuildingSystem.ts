import {
  PLAYER_SIZE,
  WallState,
  WallType,
  TerrainType,
  WALL_STATS,
  TILE_SIZE,
  ResourceType,
} from '../../../shared';
import { Wall } from '../entities/Wall';
import { Player } from '../entities/Player';
import { WorldMap } from '../world/WorldMap';

export interface BuildingEvent {
  type: 'wall_placed' | 'wall_damaged' | 'wall_destroyed';
  data: any;
}

export class BuildingSystem {
  private walls: Map<string, Wall> = new Map();
  private wallGrid: Map<string, Wall> = new Map(); // Key: "tileX,tileY"
  private worldMap: WorldMap;
  private pendingEvents: BuildingEvent[] = [];

  constructor(worldMap: WorldMap) {
    this.worldMap = worldMap;
  }

  private getTileKey(tileX: number, tileY: number): string {
    return `${tileX},${tileY}`;
  }

  public canPlaceWall(tileX: number, tileY: number, player: Player, wallType: WallType): boolean {
    // Check if tile is grass
    if (tileX < 0 || tileX >= this.worldMap.width || tileY < 0 || tileY >= this.worldMap.height) {
      return false;
    }

    const terrain = this.worldMap.tiles[tileY][tileX];
    if (terrain !== TerrainType.GRASS && terrain !== TerrainType.BUSH) {
      return false;
    }

    // Check if wall already exists
    const tileKey = this.getTileKey(tileX, tileY);
    if (this.wallGrid.has(tileKey)) {
      return false;
    }

    // Prevent placing a wall that intersects the builder's current hitbox.
    const halfSize = PLAYER_SIZE / 2;
    const playerMinX = player.x - halfSize;
    const playerMaxX = player.x + halfSize;
    const playerMinY = player.y - halfSize;
    const playerMaxY = player.y + halfSize;

    const wallMinX = tileX * TILE_SIZE;
    const wallMaxX = wallMinX + TILE_SIZE;
    const wallMinY = tileY * TILE_SIZE;
    const wallMaxY = wallMinY + TILE_SIZE;

    const overlapsPlayer =
      playerMinX < wallMaxX &&
      playerMaxX > wallMinX &&
      playerMinY < wallMaxY &&
      playerMaxY > wallMinY;

    if (overlapsPlayer) {
      return false;
    }

    // Check if player has enough resources
    const cost = WALL_STATS[wallType].cost;
    for (const [resource, amount] of Object.entries(cost)) {
      if (player.getResource(resource as ResourceType) < amount) {
        return false;
      }
    }

    return true;
  }

  public placeWall(tileX: number, tileY: number, player: Player, wallType: WallType): Wall | null {
    if (!this.canPlaceWall(tileX, tileY, player, wallType)) {
      console.log(`[Build] Rejected player=${player.id} type=${wallType} tile=(${tileX}, ${tileY})`);
      return null;
    }

    // Deduct resources
    const cost = WALL_STATS[wallType].cost;
    for (const [resource, amount] of Object.entries(cost)) {
      player.removeResource(resource as ResourceType, amount);
    }

    // Create wall
    const wall = new Wall(tileX, tileY, wallType, player.id);
    this.walls.set(wall.id, wall);
    this.wallGrid.set(this.getTileKey(tileX, tileY), wall);

    this.pendingEvents.push({
      type: 'wall_placed',
      data: wall.toState(),
    });

    console.log(`[Build] Placed id=${wall.id} player=${player.id} type=${wallType} tile=(${tileX}, ${tileY})`);

    return wall;
  }

  public damageWall(wallId: string, damage: number): boolean {
    const wall = this.walls.get(wallId);
    if (!wall) return false;

    const destroyed = wall.takeDamage(damage);

    if (destroyed) {
      this.removeWall(wallId);
      this.pendingEvents.push({
        type: 'wall_destroyed',
        data: { wallId },
      });
    } else {
      this.pendingEvents.push({
        type: 'wall_damaged',
        data: {
          wallId,
          health: wall.health,
          damage,
        },
      });
    }

    return destroyed;
  }

  public removeWall(wallId: string): void {
    const wall = this.walls.get(wallId);
    if (wall) {
      this.wallGrid.delete(this.getTileKey(wall.tileX, wall.tileY));
      this.walls.delete(wallId);
    }
  }

  public getWallAt(tileX: number, tileY: number): Wall | undefined {
    return this.wallGrid.get(this.getTileKey(tileX, tileY));
  }

  public getWallAtPixel(pixelX: number, pixelY: number): Wall | undefined {
    const tileX = Math.floor(pixelX / TILE_SIZE);
    const tileY = Math.floor(pixelY / TILE_SIZE);
    return this.getWallAt(tileX, tileY);
  }

  public isBlockedByWall(pixelX: number, pixelY: number): boolean {
    return this.getWallAtPixel(pixelX, pixelY) !== undefined;
  }

  public checkBulletWallCollision(
    x: number,
    y: number,
    damage: number
  ): { hit: boolean; wallId?: string } {
    const wall = this.getWallAtPixel(x, y);
    if (wall) {
      this.damageWall(wall.id, damage);
      return { hit: true, wallId: wall.id };
    }
    return { hit: false };
  }

  public flushEvents(): BuildingEvent[] {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return events;
  }

  public getWallStates(): WallState[] {
    return Array.from(this.walls.values()).map((w) => w.toState());
  }

  public getAllWalls(): Wall[] {
    return Array.from(this.walls.values());
  }
}
