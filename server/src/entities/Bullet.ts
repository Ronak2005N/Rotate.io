import {
  BulletState,
  WeaponType,
  WEAPON_STATS,
  BULLET_SIZE,
  WORLD_PIXEL_WIDTH,
  WORLD_PIXEL_HEIGHT,
} from '../../../shared';
import { WorldMap } from '../world/WorldMap';

export class Bullet {
  public id: string;
  public ownerId: string;
  public x: number;
  public y: number;
  public vx: number;
  public vy: number;
  public weaponType: WeaponType;
  public distanceTraveled: number = 0;
  public maxRange: number;
  public damage: number;
  public knockback: number;
  public isDestroyed: boolean = false;
  public lagCompensationMs: number = 0;
  public lagCompensated: boolean = false;
  public spawnTimestamp: number = 0;

  private static bulletIdCounter: number = 0;
  private static readonly MAX_POOL_SIZE = 2000;
  private static readonly pool: Bullet[] = [];

  public static create(
    ownerId: string,
    x: number,
    y: number,
    angle: number,
    weaponType: WeaponType,
    damageMultiplier: number = 1.0
  ): Bullet {
    const recycled = Bullet.pool.pop();
    if (recycled) {
      recycled.initialize(ownerId, x, y, angle, weaponType, damageMultiplier);
      return recycled;
    }

    return new Bullet(ownerId, x, y, angle, weaponType, damageMultiplier);
  }

  constructor(
    ownerId: string,
    x: number,
    y: number,
    angle: number,
    weaponType: WeaponType,
    damageMultiplier: number = 1.0
  ) {
    this.id = '';
    this.ownerId = ownerId;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.weaponType = weaponType;
    this.maxRange = 0;
    this.damage = 0;
    this.knockback = 0;

    this.initialize(ownerId, x, y, angle, weaponType, damageMultiplier);
  }

  private initialize(
    ownerId: string,
    x: number,
    y: number,
    angle: number,
    weaponType: WeaponType,
    damageMultiplier: number = 1.0
  ): void {
    this.id = `bullet_${++Bullet.bulletIdCounter}`;
    this.ownerId = ownerId;
    this.x = x;
    this.y = y;
    this.weaponType = weaponType;
    this.distanceTraveled = 0;
    this.isDestroyed = false;
    this.lagCompensationMs = 0;
    this.lagCompensated = false;
    this.spawnTimestamp = 0;

    const stats = WEAPON_STATS[weaponType];
    if ('bulletSpeed' in stats) {
      const speed = stats.bulletSpeed;
      this.vx = Math.cos(angle) * speed;
      this.vy = Math.sin(angle) * speed;
      this.maxRange = stats.bulletRange;
      this.damage = Math.floor(stats.damage * damageMultiplier);
      this.knockback = stats.knockback;
    } else {
      // Melee weapons don't have bullet stats
      this.vx = 0;
      this.vy = 0;
      this.maxRange = 0;
      this.damage = 0;
      this.knockback = 0;
      this.isDestroyed = true;
    }
  }

  public recycle(): void {
    this.isDestroyed = true;
    this.distanceTraveled = 0;
    this.vx = 0;
    this.vy = 0;

    if (Bullet.pool.length < Bullet.MAX_POOL_SIZE) {
      Bullet.pool.push(this);
    }
  }

  public update(deltaTime: number, worldMap: WorldMap): void {
    if (this.isDestroyed) return;

    const prevX = this.x;
    const prevY = this.y;

    // Update position
    this.x += this.vx * deltaTime;
    this.y += this.vy * deltaTime;

    // Track distance traveled
    const dx = this.x - prevX;
    const dy = this.y - prevY;
    this.distanceTraveled += Math.sqrt(dx * dx + dy * dy);

    // Check if out of range
    if (this.distanceTraveled >= this.maxRange) {
      this.isDestroyed = true;
      return;
    }

    // Check world bounds
    if (
      this.x < 0 ||
      this.x > WORLD_PIXEL_WIDTH ||
      this.y < 0 ||
      this.y > WORLD_PIXEL_HEIGHT
    ) {
      this.isDestroyed = true;
      return;
    }

    // Check wall collision
    if (!worldMap.isWalkableAt(this.x, this.y)) {
      this.isDestroyed = true;
      return;
    }
  }

  public toState(): BulletState {
    return {
      id: this.id,
      ownerId: this.ownerId,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      weaponType: this.weaponType,
    };
  }

  public getHitbox(): { x: number; y: number; radius: number } {
    return {
      x: this.x,
      y: this.y,
      radius: BULLET_SIZE / 2,
    };
  }

  public advanceBy(seconds: number): void {
    if (this.isDestroyed || seconds <= 0) {
      return;
    }

    const moveX = this.vx * seconds;
    const moveY = this.vy * seconds;
    this.x += moveX;
    this.y += moveY;
    this.distanceTraveled += Math.sqrt(moveX * moveX + moveY * moveY);
  }
}
