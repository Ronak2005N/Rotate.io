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
  private weaponGraphics: Phaser.GameObjects.Graphics;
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

    // Create player body
    this.playerBody = scene.add.rectangle(0, 0, PLAYER_SIZE, PLAYER_SIZE, isLocal ? 0x00ff00 : 0xff0000);
    this.playerBody.setStrokeStyle(2, 0x000000);
    this.add(this.playerBody);

    // Create weapon graphics
    this.weaponGraphics = scene.add.graphics();
    this.add(this.weaponGraphics);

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
    this.drawWeapon();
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

  private drawWeapon(): void {
    this.weaponGraphics.clear();
    this.weaponGraphics.setScale(1, 1);

    const weaponLength = this.currentWeapon === WeaponType.SPEAR ? 40 : 25;

    // Weapon position offset from center
    const offsetDistance = PLAYER_SIZE / 2;
    const baseX = Math.cos(this.currentRotation) * offsetDistance;
    const baseY = Math.sin(this.currentRotation) * offsetDistance;

    // Weapon end position
    const endX = Math.cos(this.currentRotation) * (offsetDistance + weaponLength);
    const endY = Math.sin(this.currentRotation) * (offsetDistance + weaponLength);

    // Draw weapon based on type
    switch (this.currentWeapon) {
      case WeaponType.SPEAR:
        this.drawSpear(baseX, baseY, endX, endY);
        break;
      case WeaponType.PISTOL:
        this.drawPistol(baseX, baseY, endX, endY);
        break;
      case WeaponType.M14:
        this.drawM14(baseX, baseY, endX, endY);
        break;
    }
  }

  private drawSpear(baseX: number, baseY: number, endX: number, endY: number): void {
    // Spear shaft
    this.weaponGraphics.lineStyle(4, 0x8b4513); // Brown
    this.weaponGraphics.lineBetween(baseX, baseY, endX, endY);

    // Spear tip
    const tipLength = 10;
    const tipAngle = this.currentRotation;
    const tipX = endX + Math.cos(tipAngle) * tipLength;
    const tipY = endY + Math.sin(tipAngle) * tipLength;

    this.weaponGraphics.fillStyle(0xc0c0c0); // Silver
    this.weaponGraphics.beginPath();
    this.weaponGraphics.moveTo(tipX, tipY);
    this.weaponGraphics.lineTo(
      endX + Math.cos(tipAngle + Math.PI / 2) * 5,
      endY + Math.sin(tipAngle + Math.PI / 2) * 5
    );
    this.weaponGraphics.lineTo(
      endX + Math.cos(tipAngle - Math.PI / 2) * 5,
      endY + Math.sin(tipAngle - Math.PI / 2) * 5
    );
    this.weaponGraphics.closePath();
    this.weaponGraphics.fillPath();
  }

  private drawPistol(baseX: number, baseY: number, endX: number, endY: number): void {
    // Gun body
    this.weaponGraphics.lineStyle(6, 0x333333);
    this.weaponGraphics.lineBetween(baseX, baseY, endX, endY);

    // Gun handle
    const handleAngle = this.currentRotation + Math.PI / 2;
    const handleX = baseX + Math.cos(handleAngle) * 8;
    const handleY = baseY + Math.sin(handleAngle) * 8;
    this.weaponGraphics.lineStyle(4, 0x222222);
    this.weaponGraphics.lineBetween(baseX, baseY, handleX, handleY);
  }

  private drawM14(baseX: number, baseY: number, endX: number, endY: number): void {
    // Rifle barrel
    this.weaponGraphics.lineStyle(5, 0x1a1a1a);
    this.weaponGraphics.lineBetween(baseX, baseY, endX, endY);

    // Stock
    const stockAngle = this.currentRotation + Math.PI;
    const stockX = baseX + Math.cos(stockAngle) * 15;
    const stockY = baseY + Math.sin(stockAngle) * 15;
    this.weaponGraphics.lineStyle(8, 0x8b4513);
    this.weaponGraphics.lineBetween(baseX, baseY, stockX, stockY);

    // Scope
    const scopeX = (baseX + endX) / 2;
    const scopeY = (baseY + endY) / 2;
    this.weaponGraphics.fillStyle(0x000000);
    this.weaponGraphics.fillCircle(scopeX, scopeY, 3);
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
      this.drawWeapon();
    }
  }

  public setAimRotation(angle: number): void {
    this.currentRotation = angle;
    this.drawWeapon();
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
    const originalRotation = this.currentRotation;
    this.scene.tweens.add({
      targets: { value: 0 },
      value: 1,
      duration: 100,
      yoyo: true,
      onUpdate: (tween) => {
        const progress = tween.getValue() ?? 0;
        const swingOffset = Math.sin(progress * Math.PI) * 0.3;
        this.currentRotation = originalRotation + swingOffset;
        this.drawWeapon();
      },
    });
  }

  public playShootFlash(): void {
    this.weaponGraphics.setAlpha(0.35);
    this.scene.time.delayedCall(60, () => {
      this.weaponGraphics.setAlpha(1);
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
