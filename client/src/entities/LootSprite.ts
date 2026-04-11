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
  private weaponSprite: Phaser.GameObjects.Sprite;
  private medSprite: Phaser.GameObjects.Sprite;

  constructor(scene: Phaser.Scene, state: LootItemState) {
    super(scene, state.x, state.y);

    this.lootId = state.id;

    // Create glow effect for weapons
    this.glowEffect = scene.add.graphics();
    this.add(this.glowEffect);

    // Create body
    this.lootGraphics = scene.add.graphics();
    this.add(this.lootGraphics);

    this.weaponSprite = scene.add.sprite(0, 0, 'spear');
    this.weaponSprite.setOrigin(0.5, 0.5);
    this.weaponSprite.setVisible(false);
    this.add(this.weaponSprite);

    this.medSprite = scene.add.sprite(0, 0, 'bandage');
    this.medSprite.setOrigin(0.5, 0.5);
    this.medSprite.setVisible(false);
    this.add(this.medSprite);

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
    this.weaponSprite.setVisible(false);
    this.medSprite.setVisible(false);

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

    this.weaponSprite.setTexture(this.getWeaponTextureKey(weaponType));
    this.weaponSprite.setScale(this.getWeaponScale(weaponType, this.weaponSprite.width));
    this.weaponSprite.setVisible(true);
    this.weaponSprite.setRotation(weaponType === WeaponType.SPEAR ? 0.35 : 0);
  }

  private getWeaponTextureKey(weaponType: WeaponType): string {
    switch (weaponType) {
      case WeaponType.SPEAR:
        return 'spear';
      case WeaponType.PISTOL:
        return 'pistol';
      case WeaponType.M14:
        return 'm4';
      default:
        return 'spear';
    }
  }

  private getWeaponScale(weaponType: WeaponType, textureWidth: number): number {
    const targetWidth = this.getWeaponTargetWidth(weaponType);
    return targetWidth / Math.max(1, textureWidth);
  }

  private getWeaponTargetWidth(weaponType: WeaponType): number {
    switch (weaponType) {
      case WeaponType.SPEAR:
        return 28;
      case WeaponType.PISTOL:
        return 20;
      case WeaponType.M14:
        return 26;
      default:
        return 24;
    }
  }

  private drawMed(medType: MedType): void {
    const isBandage = medType === MedType.SMALL;
    this.glowEffect.fillStyle(isBandage ? 0xfff0d5 : 0xd9fff0, 0.25);
    this.glowEffect.fillCircle(0, 0, isBandage ? 15 : 17);

    this.medSprite.setTexture(isBandage ? 'bandage' : 'medkit');
    this.medSprite.setScale(this.getMedScale(medType, this.medSprite.width));
    this.medSprite.setRotation(0);
    this.medSprite.setVisible(true);
  }

  private getMedScale(medType: MedType, textureWidth: number): number {
    const targetWidth = medType === MedType.SMALL ? 21 : 25;
    return targetWidth / Math.max(1, textureWidth);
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
