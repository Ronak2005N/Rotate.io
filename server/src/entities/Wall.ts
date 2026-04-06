import {
  WallState,
  WallType,
  WALL_STATS,
  TILE_SIZE,
} from '../../../shared';

export class Wall {
  public id: string;
  public tileX: number;
  public tileY: number;
  public wallType: WallType;
  public health: number;
  public maxHealth: number;
  public ownerId: string;

  private static wallIdCounter: number = 0;

  constructor(tileX: number, tileY: number, wallType: WallType, ownerId: string) {
    this.id = `wall_${++Wall.wallIdCounter}`;
    this.tileX = tileX;
    this.tileY = tileY;
    this.wallType = wallType;
    this.ownerId = ownerId;

    const stats = WALL_STATS[wallType];
    this.health = stats.maxHealth;
    this.maxHealth = stats.maxHealth;
  }

  public takeDamage(amount: number): boolean {
    this.health -= amount;
    return this.health <= 0;
  }

  public getPixelPosition(): { x: number; y: number } {
    return {
      x: this.tileX * TILE_SIZE + TILE_SIZE / 2,
      y: this.tileY * TILE_SIZE + TILE_SIZE / 2,
    };
  }

  public getBounds(): { x: number; y: number; width: number; height: number } {
    return {
      x: this.tileX * TILE_SIZE,
      y: this.tileY * TILE_SIZE,
      width: TILE_SIZE,
      height: TILE_SIZE,
    };
  }

  public containsPoint(pixelX: number, pixelY: number): boolean {
    const bounds = this.getBounds();
    return (
      pixelX >= bounds.x &&
      pixelX < bounds.x + bounds.width &&
      pixelY >= bounds.y &&
      pixelY < bounds.y + bounds.height
    );
  }

  public toState(): WallState {
    return {
      id: this.id,
      tileX: this.tileX,
      tileY: this.tileY,
      wallType: this.wallType,
      health: this.health,
      maxHealth: this.maxHealth,
      ownerId: this.ownerId,
    };
  }
}
