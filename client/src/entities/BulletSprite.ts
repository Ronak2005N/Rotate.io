import Phaser from 'phaser';
import { BulletState, WeaponType, BULLET_SIZE } from '../../../shared';

interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

interface TrailStyle {
  maxPoints: number;
  width: number;
  baseAlpha: number;
  fadeRate: number;
  multi: number;
}

export class BulletSprite extends Phaser.GameObjects.Container {
  public bulletId: string;
  private bulletShape: Phaser.GameObjects.Ellipse;
  private trail: Phaser.GameObjects.Graphics;

  // Interpolation
  public vx: number;
  public vy: number;
  private weaponType: WeaponType;
  private trailPoints: TrailPoint[] = [];
  private trailStyle: TrailStyle;

  constructor(scene: Phaser.Scene, state: BulletState) {
    super(scene, state.x, state.y);

    this.bulletId = state.id;
    this.vx = state.vx;
    this.vy = state.vy;
    this.weaponType = state.weaponType;
    this.trailStyle = this.getTrailStyle(state.weaponType);

    // Create trail
    this.trail = scene.add.graphics();
    this.add(this.trail);

    // Create bullet body
    const color = this.getBulletColor();
    this.bulletShape = scene.add.ellipse(0, 0, BULLET_SIZE, BULLET_SIZE, color);
    this.bulletShape.setStrokeStyle(1, 0x000000);
    this.add(this.bulletShape);

    this.trailPoints.push({ x: this.x, y: this.y, life: 1 });

    scene.add.existing(this);

    this.reuse(state);
  }

  private getTrailStyle(weaponType: WeaponType): TrailStyle {
    switch (weaponType) {
      case WeaponType.PISTOL:
        return {
          maxPoints: 6,
          width: 1.6,
          baseAlpha: 0.55,
          fadeRate: 8,
          multi: 1,
        };
      case WeaponType.M14:
        return {
          maxPoints: 12,
          width: 2.4,
          baseAlpha: 0.75,
          fadeRate: 5,
          multi: 1,
        };
      default:
        // Fallback style for spread/shotgun-like projectiles.
        return {
          maxPoints: 5,
          width: 1.4,
          baseAlpha: 0.5,
          fadeRate: 10,
          multi: 3,
        };
    }
  }

  private getBulletColor(): number {
    switch (this.weaponType) {
      case WeaponType.PISTOL:
        return 0xffcc00; // Yellow
      case WeaponType.M14:
        return 0xff6600; // Orange
      default:
        return 0xffffff;
    }
  }

  public update(deltaTime: number): void {
    if (!this.visible) {
      return;
    }

    // Client-side prediction for smooth movement
    this.x += this.vx * deltaTime;
    this.y += this.vy * deltaTime;

    this.trailPoints.push({ x: this.x, y: this.y, life: 1 });
    while (this.trailPoints.length > this.trailStyle.maxPoints) {
      this.trailPoints.shift();
    }

    for (const point of this.trailPoints) {
      point.life -= deltaTime * this.trailStyle.fadeRate;
    }
    this.trailPoints = this.trailPoints.filter((p) => p.life > 0);

    this.trail.clear();

    if (this.trailPoints.length < 2) {
      return;
    }

    const color = this.getBulletColor();
    for (let i = 1; i < this.trailPoints.length; i++) {
      const a = this.trailPoints[i - 1];
      const b = this.trailPoints[i];
      const life = Math.min(a.life, b.life);
      const alpha = Math.max(0, this.trailStyle.baseAlpha * life);
      const width = this.trailStyle.width * Math.max(0.4, life);

      if (this.trailStyle.multi <= 1) {
        this.trail.lineStyle(width, color, alpha);
        this.trail.lineBetween(a.x - this.x, a.y - this.y, b.x - this.x, b.y - this.y);
      } else {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const normalX = Math.cos(angle + Math.PI / 2);
        const normalY = Math.sin(angle + Math.PI / 2);

        for (let n = 0; n < this.trailStyle.multi; n++) {
          const offset = (n - (this.trailStyle.multi - 1) / 2) * 1.7;
          this.trail.lineStyle(width * 0.8, color, alpha * 0.85);
          this.trail.lineBetween(
            a.x - this.x + normalX * offset,
            a.y - this.y + normalY * offset,
            b.x - this.x + normalX * offset,
            b.y - this.y + normalY * offset
          );
        }
      }
    }
  }

  public updateFromState(state: BulletState): void {
    if (!this.visible) {
      return;
    }

    this.x = state.x;
    this.y = state.y;
    this.vx = state.vx;
    this.vy = state.vy;
    this.trailPoints.push({ x: this.x, y: this.y, life: 0.8 });
  }

  public reuse(state: BulletState): void {
    this.bulletId = state.id;
    this.weaponType = state.weaponType;
    this.vx = state.vx;
    this.vy = state.vy;
    this.trailStyle = this.getTrailStyle(state.weaponType);
    this.x = state.x;
    this.y = state.y;
    this.alpha = 1;
    this.setVisible(true);
    this.trailPoints = [{ x: state.x, y: state.y, life: 1 }];
    this.bulletShape.setFillStyle(this.getBulletColor());
  }

  public retireToPool(): void {
    this.setVisible(false);
    this.trail.clear();
    this.trailPoints = [];
    this.vx = 0;
    this.vy = 0;
  }

  public playDestroyEffect(): void {
    if (!this.visible) {
      return;
    }

    const impact = this.scene.add.graphics();
    impact.fillStyle(this.getBulletColor(), 0.8);
    impact.fillCircle(this.x, this.y, BULLET_SIZE * 2);

    for (let i = 0; i < 7; i++) {
      const shard = this.scene.add.rectangle(this.x, this.y, 3, 2, this.getBulletColor(), 0.95);
      const angle = Math.random() * Math.PI * 2;
      const speed = 20 + Math.random() * 120;

      this.scene.tweens.add({
        targets: shard,
        x: this.x + Math.cos(angle) * speed * 0.12,
        y: this.y + Math.sin(angle) * speed * 0.12,
        alpha: 0,
        angle: Math.random() * 220,
        duration: 180 + Math.random() * 120,
        onComplete: () => shard.destroy(),
      });
    }

    this.scene.tweens.add({
      targets: impact,
      alpha: 0,
      duration: 150,
      onComplete: () => {
        impact.destroy();
      },
    });
  }
}
