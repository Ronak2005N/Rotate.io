import Phaser from 'phaser';
import {
  LootItemState,
  LootType,
  WeaponType,
  MedType,
  Rarity,
  RARITY_COLORS,
} from '../../../shared';

export class LootSprite extends Phaser.GameObjects.Container {
  public lootId: string;
  private lootGraphics: Phaser.GameObjects.Graphics;
  private glowEffect: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, state: LootItemState) {
    super(scene, state.x, state.y);

    this.lootId = state.id;

    // Create glow effect for weapons
    this.glowEffect = scene.add.graphics();
    this.add(this.glowEffect);

    // Create body
    this.lootGraphics = scene.add.graphics();
    this.add(this.lootGraphics);

    this.drawLoot(state);

    // Add floating animation
    scene.tweens.add({
      targets: this,
      y: state.y - 5,
      duration: 1000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    scene.add.existing(this);
  }

  private drawLoot(state: LootItemState): void {
    this.lootGraphics.clear();
    this.glowEffect.clear();

    if (state.lootType === LootType.WEAPON && state.weaponType && state.rarity) {
      this.drawWeapon(state.weaponType, state.rarity);
    } else if (state.lootType === LootType.MED && state.medType) {
      this.drawMed(state.medType);
    }
  }

  private drawWeapon(weaponType: WeaponType, rarity: Rarity): void {
    const color = RARITY_COLORS[rarity];

    // Draw glow
    this.glowEffect.fillStyle(color, 0.3);
    this.glowEffect.fillCircle(0, 0, 20);

    // Draw weapon icon
    this.lootGraphics.fillStyle(color);
    this.lootGraphics.lineStyle(2, 0x000000);

    if (weaponType === WeaponType.PISTOL) {
      // Simple pistol shape
      this.lootGraphics.fillRect(-8, -4, 16, 8);
      this.lootGraphics.fillRect(-4, 4, 8, 6);
    } else if (weaponType === WeaponType.M14) {
      // Simple rifle shape
      this.lootGraphics.fillRect(-12, -3, 24, 6);
      this.lootGraphics.fillRect(-8, 3, 8, 6);
    }

    this.lootGraphics.strokeRect(-12, -6, 24, 12);
  }

  private drawMed(medType: MedType): void {
    if (medType === MedType.SMALL) {
      // Bandage - small red cross
      this.lootGraphics.fillStyle(0xffffff);
      this.lootGraphics.fillRect(-8, -8, 16, 16);
      this.lootGraphics.fillStyle(0xff0000);
      this.lootGraphics.fillRect(-2, -6, 4, 12);
      this.lootGraphics.fillRect(-6, -2, 12, 4);
      this.lootGraphics.lineStyle(1, 0x000000);
      this.lootGraphics.strokeRect(-8, -8, 16, 16);
    } else {
      // Med kit - larger green cross
      this.lootGraphics.fillStyle(0x22aa22);
      this.lootGraphics.fillRect(-10, -10, 20, 20);
      this.lootGraphics.fillStyle(0xffffff);
      this.lootGraphics.fillRect(-2, -7, 4, 14);
      this.lootGraphics.fillRect(-7, -2, 14, 4);
      this.lootGraphics.lineStyle(1, 0x000000);
      this.lootGraphics.strokeRect(-10, -10, 20, 20);
    }
  }

  public playPickupEffect(): void {
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 1.5,
      scaleY: 1.5,
      duration: 200,
      onComplete: () => this.destroy(),
    });
  }
}
