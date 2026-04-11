import Phaser from 'phaser';
import {
  PlayerState,
  WeaponType,
  PLAYER_SIZE,
  PLAYER_SPEED,
  WEAPON_STATS,
} from '../../../shared';

export class PlayerSprite extends Phaser.GameObjects.Container {
  public playerId: string;
  private playerBody: Phaser.GameObjects.Rectangle;
  private healthBar: Phaser.GameObjects.Rectangle;
  private healthBarBg: Phaser.GameObjects.Rectangle;
  private nameText: Phaser.GameObjects.Text;
  private weaponSprite: Phaser.GameObjects.Sprite;
  private ammoText: Phaser.GameObjects.Text;
  private reloadBar: Phaser.GameObjects.Rectangle;
  private reloadBarBg: Phaser.GameObjects.Rectangle;

  // For interpolation
  private targetX: number;
  private targetY: number;
  private targetVx: number = 0;
  private targetVy: number = 0;
  private targetRotation: number = 0;

  // Current visual state
  private shieldRing: Phaser.GameObjects.Ellipse;
  private currentRotation: number = 0;
  private currentWeapon: WeaponType = WeaponType.SPEAR;
  private currentAmmo: number = 0;
  private isReloading: boolean = false;
  private reloadProgress: number = 0;
  private movementSpeed: number = 0;
  private weaponTextureKey: string = 'spear';
  private recoilDistance: number = 0;
  private recoilTween: Phaser.Tweens.Tween | null = null;
  private swingOffset: number = 0;
  private swaySeed: number = 0;

  // For client-side prediction
  public isLocalPlayer: boolean = false;
  private pendingInputs: { sequenceNumber: number; input: any; deltaTime: number }[] = [];

  constructor(scene: Phaser.Scene, state: PlayerState, isLocal: boolean = false) {
    super(scene, state.x, state.y);

    this.playerId = state.id;
    this.targetX = state.x;
    this.targetY = state.y;
    this.targetRotation = state.rotation;
    this.isLocalPlayer = isLocal;
    this.swaySeed = state.id.length * 0.27;

    // Create player body
    this.playerBody = scene.add.rectangle(0, 0, PLAYER_SIZE, PLAYER_SIZE, isLocal ? 0x00ff00 : 0xff0000);
    this.playerBody.setStrokeStyle(2, 0x000000);
    this.playerBody.setDepth(10);
    this.add(this.playerBody);

    // Reused weapon sprite attached to the player container.
    this.weaponSprite = scene.add.sprite(0, 0, this.getWeaponTextureKey(state.currentWeapon));
    this.weaponSprite.setOrigin(0.5, 0.5);
    this.weaponSprite.setScale(this.getWeaponScale(state.currentWeapon, this.weaponSprite.width));
    this.weaponSprite.setDepth(11);
    this.add(this.weaponSprite);

    // Create health bar background
    this.healthBarBg = scene.add.rectangle(0, -PLAYER_SIZE / 2 - 10, PLAYER_SIZE + 4, 8, 0x000000);
    this.add(this.healthBarBg);

    // Create health bar
    this.healthBar = scene.add.rectangle(0, -PLAYER_SIZE / 2 - 10, PLAYER_SIZE, 6, 0x00ff00);
    this.add(this.healthBar);

    // Create reload bar background (hidden by default)
    this.reloadBarBg = scene.add.rectangle(0, -PLAYER_SIZE / 2 - 20, PLAYER_SIZE + 4, 4, 0x000000);
    this.reloadBarBg.setVisible(false);
    this.add(this.reloadBarBg);

    // Create reload bar
    this.reloadBar = scene.add.rectangle(0, -PLAYER_SIZE / 2 - 20, PLAYER_SIZE, 2, 0x00ccff);
    this.reloadBar.setVisible(false);
    this.add(this.reloadBar);

    this.shieldRing = scene.add.ellipse(0, 0, PLAYER_SIZE + 10, PLAYER_SIZE + 10);
    this.shieldRing.setStrokeStyle(2, 0x33d6ff, 0.95);
    this.shieldRing.setVisible(false);
    this.add(this.shieldRing);

    // Create name text
    this.nameText = scene.add.text(0, PLAYER_SIZE / 2 + 5, isLocal ? 'You' : 'Player', {
      fontSize: '12px',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 2,
    });
    this.nameText.setOrigin(0.5, 0);
    this.add(this.nameText);

    // Create ammo text (for local player only)
    this.ammoText = scene.add.text(0, PLAYER_SIZE / 2 + 20, '', {
      fontSize: '10px',
      color: '#ffff00',
      stroke: '#000000',
      strokeThickness: 1,
    });
    this.ammoText.setOrigin(0.5, 0);
    this.ammoText.setVisible(isLocal);
    this.add(this.ammoText);

    scene.add.existing(this);
    this.setDepth(10);

    this.updateFromState(state);
  }

  public updateFromState(state: PlayerState): void {
    if (this.isLocalPlayer) {
      // Server reconciliation for local player
      this.reconcile(state);
    } else {
      // Interpolation for remote players
      this.targetX = state.x;
      this.targetY = state.y;
      this.targetRotation = state.rotation;
      this.targetVx = state.vx;
      this.targetVy = state.vy;
    }

    // Update weapon state
    this.currentWeapon = state.currentWeapon;
    this.currentAmmo = state.weaponState.ammo;
    this.isReloading = state.weaponState.isReloading;
    this.reloadProgress = state.weaponState.reloadProgress;
    this.currentRotation = state.rotation;
    this.movementSpeed = Math.sqrt(state.vx * state.vx + state.vy * state.vy);

    // Update health bar
    const healthPercent = state.health / Math.max(1, state.maxHealth);
    this.healthBar.setScale(healthPercent, 1);
    this.healthBar.setX(-(1 - healthPercent) * PLAYER_SIZE / 2);

    // Update health bar color based on health
    if (healthPercent > 0.6) {
      this.healthBar.setFillStyle(0x00ff00);
    } else if (healthPercent > 0.3) {
      this.healthBar.setFillStyle(0xffff00);
    } else {
      this.healthBar.setFillStyle(0xff0000);
    }

    // Update reload bar
    this.reloadBarBg.setVisible(this.isReloading);
    this.reloadBar.setVisible(this.isReloading);
    if (this.isReloading) {
      this.reloadBar.setScale(this.reloadProgress, 1);
      this.reloadBar.setX(-(1 - this.reloadProgress) * PLAYER_SIZE / 2);
    }

    // Update ammo text
    if (this.isLocalPlayer) {
      this.updateAmmoDisplay();
    }

    // Update weapon display
    this.syncWeaponVisual();
    this.updateWeaponTransform();
    this.setRespawnImmune(state.isRespawnImmune);
  }

  private updateAmmoDisplay(): void {
    if (this.currentWeapon === WeaponType.SPEAR) {
      this.ammoText.setText('Spear');
    } else if (this.isReloading) {
      this.ammoText.setText('Reloading...');
    } else {
      const stats = WEAPON_STATS[this.currentWeapon];
      const maxAmmo = 'magazineSize' in stats ? stats.magazineSize : 0;
      this.ammoText.setText(`${this.currentAmmo}/${maxAmmo}`);
    }
  }

  private syncWeaponVisual(): void {
    const nextTexture = this.getWeaponTextureKey(this.currentWeapon);
    if (this.weaponTextureKey !== nextTexture) {
      this.weaponTextureKey = nextTexture;
      this.weaponSprite.setTexture(nextTexture);
    }

    this.weaponSprite.setScale(this.getWeaponScale(this.currentWeapon, this.weaponSprite.width));
    this.weaponSprite.setOrigin(0.5, 0.5);
  }

  private getWeaponTextureKey(weapon: WeaponType): string {
    switch (weapon) {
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

  private getWeaponScale(weapon: WeaponType, textureWidth: number): number {
    const targetLength = this.getWeaponTargetLength(weapon);
    return targetLength / Math.max(1, textureWidth);
  }

  private getWeaponTargetLength(weapon: WeaponType): number {
    switch (weapon) {
      case WeaponType.SPEAR:
        return 96;
      case WeaponType.PISTOL:
        return 54;
      case WeaponType.M14:
        return 76;
      default:
        return 64;
    }
  }

  private getWeaponAttachment(weapon: WeaponType): { holdDistance: number; lateralOffset: number; recoilKick: number } {
    switch (weapon) {
      case WeaponType.SPEAR:
        return {
          holdDistance: PLAYER_SIZE * 0.66,
          lateralOffset: 0,
          recoilKick: 2,
        };
      case WeaponType.PISTOL:
        return {
          holdDistance: PLAYER_SIZE * 0.58,
          lateralOffset: 1.4,
          recoilKick: 4,
        };
      case WeaponType.M14:
        return {
          holdDistance: PLAYER_SIZE * 0.62,
          lateralOffset: 1,
          recoilKick: 6,
        };
      default:
        return {
          holdDistance: PLAYER_SIZE * 0.6,
          lateralOffset: 0,
          recoilKick: 4,
        };
    }
  }

  private updateWeaponTransform(): void {
    const attachment = this.getWeaponAttachment(this.currentWeapon);
    const sway = this.movementSpeed < 10
      ? Math.sin(this.scene.time.now * 0.01 + this.swaySeed) * 0.035
      : 0;
    const angle = this.currentRotation + this.swingOffset + sway;

    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const sideX = -dirY;
    const sideY = dirX;
    const radialDistance = Math.max(PLAYER_SIZE * 0.32, attachment.holdDistance - this.recoilDistance);

    this.weaponSprite.setPosition(
      dirX * radialDistance + sideX * attachment.lateralOffset,
      dirY * radialDistance + sideY * attachment.lateralOffset
    );
    this.weaponSprite.setRotation(angle);
    this.weaponSprite.setFlipY(dirX < 0);
  }

  private reconcile(serverState: PlayerState): void {
    // Remove acknowledged inputs
    this.pendingInputs = this.pendingInputs.filter(
      (input) => input.sequenceNumber > serverState.lastProcessedInput
    );

    // Set position to server state
    this.x = serverState.x;
    this.y = serverState.y;

    // Re-apply unacknowledged inputs
    for (const pending of this.pendingInputs) {
      this.applyInput(pending.input, pending.deltaTime);
    }
  }

  public applyInput(input: { up: boolean; down: boolean; left: boolean; right: boolean }, deltaTime: number): void {
    let dx = 0;
    let dy = 0;

    if (input.up) dy -= 1;
    if (input.down) dy += 1;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;

    // Normalize diagonal movement
    if (dx !== 0 && dy !== 0) {
      const length = Math.sqrt(dx * dx + dy * dy);
      dx /= length;
      dy /= length;
    }

    // Apply movement (client-side prediction uses base speed)
    this.x += dx * PLAYER_SPEED * deltaTime;
    this.y += dy * PLAYER_SPEED * deltaTime;
  }

  public addPendingInput(sequenceNumber: number, input: any, deltaTime: number): void {
    this.pendingInputs.push({ sequenceNumber, input, deltaTime });
  }

  public interpolate(deltaTime: number): void {
    if (!this.isLocalPlayer) {
      const renderLeadSeconds = 0.04;
      const predictedX = this.targetX + this.targetVx * renderLeadSeconds;
      const predictedY = this.targetY + this.targetVy * renderLeadSeconds;
      const distance = Phaser.Math.Distance.Between(this.x, this.y, predictedX, predictedY);

      // Increase catch-up speed for large server deltas while keeping motion smooth.
      const lerpSpeed = distance > 180 ? 18 : 12;
      const lerpFactor = Math.min(1, deltaTime * lerpSpeed);

      this.x = Phaser.Math.Linear(this.x, predictedX, lerpFactor);
      this.y = Phaser.Math.Linear(this.y, predictedY, lerpFactor);

      // Interpolate rotation
      const rotDiff = this.targetRotation - this.currentRotation;
      // Normalize angle difference
      let normalizedDiff = rotDiff;
      while (normalizedDiff > Math.PI) normalizedDiff -= 2 * Math.PI;
      while (normalizedDiff < -Math.PI) normalizedDiff += 2 * Math.PI;

      this.currentRotation += normalizedDiff * lerpFactor;
      this.updateWeaponTransform();
    }
  }

  public setAimRotation(angle: number): void {
    this.currentRotation = angle;
    this.updateWeaponTransform();
  }

  public setPlayerLabel(name: string): void {
    this.nameText.setText(name);
  }

  public getPosition(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }

  public playHitEffect(): void {
    // Flash red
    this.playerBody.setFillStyle(0xff0000);
    this.scene.time.delayedCall(100, () => {
      this.playerBody.setFillStyle(this.isLocalPlayer ? 0x00ff00 : 0xff0000);
    });

    // Screen shake for local player
    if (this.isLocalPlayer) {
      this.scene.cameras.main.shake(50, 0.005);
    }
  }

  public playDeathEffect(): void {
    // Spin and fade out
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      angle: 720,
      duration: 500,
      onComplete: () => {
        this.setVisible(false);
      },
    });
  }

  public playRespawnEffect(): void {
    this.setVisible(true);
    this.alpha = 0;
    this.angle = 0;

    // Fade in
    this.scene.tweens.add({
      targets: this,
      alpha: 1,
      duration: 300,
    });
  }

  public playMeleeSwing(): void {
    // Quick weapon wobble for attack feedback
    const swing = { value: 0 };
    this.scene.tweens.add({
      targets: swing,
      value: 1,
      duration: 100,
      yoyo: true,
      onUpdate: () => {
        this.swingOffset = Math.sin(swing.value * Math.PI) * 0.3;
        this.updateWeaponTransform();
      },
      onComplete: () => {
        this.swingOffset = 0;
        this.updateWeaponTransform();
      },
    });
  }

  public playShootFlash(): void {
    this.weaponSprite.setAlpha(0.35);
    this.scene.time.delayedCall(60, () => {
      this.weaponSprite.setAlpha(1);
    });

    const attachment = this.getWeaponAttachment(this.currentWeapon);
    if (this.recoilTween) {
      this.recoilTween.stop();
      this.recoilTween = null;
    }

    this.recoilDistance = attachment.recoilKick;
    this.recoilTween = this.scene.tweens.add({
      targets: this,
      recoilDistance: 0,
      duration: 90,
      ease: 'Quad.Out',
      onUpdate: () => this.updateWeaponTransform(),
      onComplete: () => {
        this.recoilTween = null;
      },
    });
  }

  public playKnockbackFeedback(knockbackX: number, knockbackY: number): void {
    const offsetX = Phaser.Math.Clamp(knockbackX * 0.03, -10, 10);
    const offsetY = Phaser.Math.Clamp(knockbackY * 0.03, -10, 10);
    const originalX = this.x;
    const originalY = this.y;

    this.scene.tweens.add({
      targets: this,
      x: originalX + offsetX,
      y: originalY + offsetY,
      duration: 45,
      yoyo: true,
      onComplete: () => {
        if (this.isLocalPlayer) {
          return;
        }
        this.x = originalX;
        this.y = originalY;
      },
    });
  }

  public setRespawnImmune(active: boolean): void {
    this.shieldRing.setVisible(active);
  }

}
