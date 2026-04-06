import Phaser from 'phaser';
import {
  WallState,
  WallType,
  WALL_STATS,
  TILE_SIZE,
} from '../../../shared';

export class WallSprite extends Phaser.GameObjects.Container {
  public wallId: string;
  private wallBody: Phaser.GameObjects.Rectangle;
  private healthBar: Phaser.GameObjects.Rectangle;
  private healthBarBg: Phaser.GameObjects.Rectangle;
  private wallType: WallType;
  private health: number;
  private maxHealth: number;

  constructor(scene: Phaser.Scene, state: WallState) {
    // Convert tile coordinates to pixel coordinates
    const x = state.tileX * TILE_SIZE + TILE_SIZE / 2;
    const y = state.tileY * TILE_SIZE + TILE_SIZE / 2;

    super(scene, x, y);

    this.wallId = state.id;
    this.wallType = state.wallType;
    this.health = state.health;
    this.maxHealth = state.maxHealth;

    const stats = WALL_STATS[state.wallType];

    // Create wall body
    this.wallBody = scene.add.rectangle(0, 0, TILE_SIZE - 2, TILE_SIZE - 2, stats.color);
    this.wallBody.setStrokeStyle(2, 0x000000);
    this.add(this.wallBody);

    // Add texture pattern
    const pattern = scene.add.graphics();
    if (state.wallType === WallType.WEAK) {
      // Wood grain pattern
      pattern.lineStyle(1, 0x5c3317, 0.3);
      for (let i = -15; i < 15; i += 5) {
        pattern.lineBetween(i, -18, i, 18);
      }
    } else {
      // Stone brick pattern
      pattern.lineStyle(1, 0x404040, 0.5);
      pattern.strokeRect(-15, -15, 15, 10);
      pattern.strokeRect(0, -15, 15, 10);
      pattern.strokeRect(-8, -5, 15, 10);
      pattern.strokeRect(-15, 5, 15, 10);
      pattern.strokeRect(0, 5, 15, 10);
    }
    this.add(pattern);

    // Health bar background
    this.healthBarBg = scene.add.rectangle(0, -TILE_SIZE / 2 - 5, TILE_SIZE - 4, 4, 0x000000);
    this.add(this.healthBarBg);

    // Health bar
    this.healthBar = scene.add.rectangle(0, -TILE_SIZE / 2 - 5, TILE_SIZE - 6, 2, 0x00ff00);
    this.add(this.healthBar);

    this.updateHealthBar();

    scene.add.existing(this);
  }

  private updateHealthBar(): void {
    const healthPercent = this.health / this.maxHealth;
    this.healthBar.setScale(healthPercent, 1);
    this.healthBar.setX(-(1 - healthPercent) * (TILE_SIZE - 6) / 2);

    // Color based on health
    if (healthPercent > 0.6) {
      this.healthBar.setFillStyle(0x00ff00);
    } else if (healthPercent > 0.3) {
      this.healthBar.setFillStyle(0xffff00);
    } else {
      this.healthBar.setFillStyle(0xff0000);
    }

    // Hide health bar if full
    const isFull = healthPercent >= 1;
    this.healthBar.setVisible(!isFull);
    this.healthBarBg.setVisible(!isFull);
  }

  public updateFromState(state: WallState): void {
    if (this.health !== state.health) {
      this.health = state.health;
      this.updateHealthBar();
    }
  }

  public playDamageEffect(damage: number): void {
    // Flash red
    this.wallBody.setFillStyle(0xff0000);
    this.scene.time.delayedCall(100, () => {
      const stats = WALL_STATS[this.wallType];
      this.wallBody.setFillStyle(stats.color);
    });

    // Shake
    this.scene.tweens.add({
      targets: this,
      x: this.x + 3,
      duration: 50,
      yoyo: true,
      repeat: 2,
    });

    // Damage number
    const damageText = this.scene.add.text(this.x, this.y - 20, `-${damage}`, {
      fontSize: '14px',
      color: '#ff6666',
      stroke: '#000000',
      strokeThickness: 2,
    });
    damageText.setOrigin(0.5);

    this.scene.tweens.add({
      targets: damageText,
      y: damageText.y - 20,
      alpha: 0,
      duration: 600,
      onComplete: () => damageText.destroy(),
    });
  }

  public playDestroyEffect(): void {
    // Create debris particles
    const stats = WALL_STATS[this.wallType];

    for (let i = 0; i < 8; i++) {
      const debris = this.scene.add.rectangle(
        this.x + (Math.random() - 0.5) * 20,
        this.y + (Math.random() - 0.5) * 20,
        8,
        8,
        stats.color
      );

      this.scene.tweens.add({
        targets: debris,
        x: debris.x + (Math.random() - 0.5) * 60,
        y: debris.y + (Math.random() - 0.5) * 60,
        alpha: 0,
        angle: Math.random() * 360,
        duration: 500,
        onComplete: () => debris.destroy(),
      });
    }
  }
}
