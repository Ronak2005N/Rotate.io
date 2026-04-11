import Phaser from 'phaser';
import {
  WallState,
  WallType,
  WALL_STATS,
  TILE_SIZE,
} from '../../../shared';

export class WallSprite extends Phaser.GameObjects.Container {
  private static readonly WOOD_WALL_TEXTURE_KEY = 'woodWallCell';
  private static readonly STONE_WALL_TEXTURE_KEY = 'stoneWallCell';
  public wallId: string;
  private wallBody: Phaser.GameObjects.Rectangle;
  private wallTexture: Phaser.GameObjects.Image | null = null;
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

    if (state.wallType === WallType.WEAK) {
      this.wallTexture = scene.add.image(0, 0, this.ensureWoodWallTexture(scene));
      this.wallTexture.setDisplaySize(TILE_SIZE, TILE_SIZE);
      this.wallTexture.setTint(0xffffff);
      this.add(this.wallTexture);
      this.wallBody.setAlpha(0.12);
    } else if (state.wallType === WallType.STRONG) {
      this.wallTexture = scene.add.image(0, 0, this.ensureStoneWallTexture(scene));
      this.wallTexture.setDisplaySize(TILE_SIZE, TILE_SIZE);
      this.wallTexture.setTint(0xffffff);
      this.add(this.wallTexture);
      this.wallBody.setAlpha(0.14);
    }

    if (state.wallType === WallType.WEAK) {
      // Add subtle board separators over wood texture.
      const pattern = scene.add.graphics();
      pattern.lineStyle(1, 0x3b2411, 0.25);
      for (let i = -14; i <= 14; i += 7) {
        pattern.lineBetween(-18, i, 18, i);
      }
      this.add(pattern);
    }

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

  private ensureWoodWallTexture(scene: Phaser.Scene): string {
    if (scene.textures.exists(WallSprite.WOOD_WALL_TEXTURE_KEY)) {
      return WallSprite.WOOD_WALL_TEXTURE_KEY;
    }

    const sourceTexture = scene.textures.get('woodTexture');
    const sourceImage = sourceTexture?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | null;
    const canvasTexture = scene.textures.createCanvas(WallSprite.WOOD_WALL_TEXTURE_KEY, TILE_SIZE, TILE_SIZE);
    if (!canvasTexture || !sourceImage) {
      return 'woodTexture';
    }

    const context = canvasTexture.getContext();
    const srcWidth = (sourceImage as any).width as number;
    const srcHeight = (sourceImage as any).height as number;

    // The source image has a soft glow around the panel; crop tighter so a full tile is wood grain.
    const cropSize = Math.max(1, Math.floor(Math.min(srcWidth, srcHeight) * 0.58));
    const cropX = Math.floor((srcWidth - cropSize) / 2);
    const cropY = Math.floor((srcHeight - cropSize) / 2);

    context.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
    context.drawImage(sourceImage, cropX, cropY, cropSize, cropSize, 0, 0, TILE_SIZE, TILE_SIZE);
    canvasTexture.refresh();

    return WallSprite.WOOD_WALL_TEXTURE_KEY;
  }

  private ensureStoneWallTexture(scene: Phaser.Scene): string {
    if (scene.textures.exists(WallSprite.STONE_WALL_TEXTURE_KEY)) {
      return WallSprite.STONE_WALL_TEXTURE_KEY;
    }

    const sourceTexture = scene.textures.get('stoneTexture');
    const sourceImage = sourceTexture?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | null;
    const canvasTexture = scene.textures.createCanvas(WallSprite.STONE_WALL_TEXTURE_KEY, TILE_SIZE, TILE_SIZE);
    if (!canvasTexture || !sourceImage) {
      return 'stoneTexture';
    }

    const context = canvasTexture.getContext();
    const srcWidth = (sourceImage as any).width as number;
    const srcHeight = (sourceImage as any).height as number;
    const sampleSize = Math.max(1, Math.floor(Math.min(srcWidth, srcHeight) * 0.7));
    const sampleX = Math.floor((srcWidth - sampleSize) / 2);
    const sampleY = Math.floor((srcHeight - sampleSize) / 2);

    context.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
    context.drawImage(sourceImage, sampleX, sampleY, sampleSize, sampleSize, 0, 0, TILE_SIZE, TILE_SIZE);
    canvasTexture.refresh();

    return WallSprite.STONE_WALL_TEXTURE_KEY;
  }

  public updateFromState(state: WallState): void {
    if (this.health !== state.health) {
      this.health = state.health;
      this.updateHealthBar();
    }
  }

  public playDamageEffect(damage: number): void {
    // Flash red
    if (this.wallTexture) {
      this.wallTexture.setTint(0xff6666);
    } else {
      this.wallBody.setFillStyle(0xff0000);
    }

    this.scene.time.delayedCall(100, () => {
      if (this.wallTexture) {
        this.wallTexture.setTint(0xffffff);
      } else {
        const stats = WALL_STATS[this.wallType];
        this.wallBody.setFillStyle(stats.color);
      }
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
