import {
  GameMode,
  MedType,
  PlayerInput,
  WeaponType,
  WEAPON_STATS,
} from '../../../shared';
import { Player } from '../entities/Player';

interface RoomMemberView {
  player: Player;
  isBot: boolean;
}

export class BotController {
  private sequenceNumber: number = 0;
  private patrolAngle: number = Math.random() * Math.PI * 2;
  private patrolTimer: number = 0;
  private strafeDirection: number = Math.random() < 0.5 ? -1 : 1;
  private strafeSwitchTimer: number = 0;

  public createInput(
    deltaTime: number,
    bot: Player,
    members: ReadonlyMap<string, RoomMemberView>,
    gameMode: GameMode
  ): PlayerInput {
    const now = Date.now();

    if (bot.isPlayerDead()) {
      return this.buildInput(now, deltaTime, bot.rotation, 0, 0, false, false, null, null, false);
    }

    const primaryTarget = this.findNearestTarget(bot, members, false) ?? this.findNearestTarget(bot, members, true);

    let desiredX = 0;
    let desiredY = 0;
    let rotation = bot.rotation;
    let attack = false;
    let reload = false;
    let heal: MedType | null = null;
    let switchWeapon: WeaponType | null = null;

    const hasBigMed = bot.meds.some((med) => med.type === MedType.BIG && med.count > 0);
    const hasSmallMed = bot.meds.some((med) => med.type === MedType.SMALL && med.count > 0);

    if (primaryTarget) {
      const dx = primaryTarget.player.x - bot.x;
      const dy = primaryTarget.player.y - bot.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || 1;
      const dirX = dx / distance;
      const dirY = dy / distance;

      switchWeapon = this.chooseWeapon(bot, distance);
      const activeWeapon = switchWeapon ?? bot.currentWeapon;
      const idealRange = this.getIdealRange(activeWeapon);

      const lowHealth = bot.health <= Math.max(28, bot.maxHealth * 0.35);
      const enemyTooClose = distance < 130;

      if (!bot.healingState.isHealing && lowHealth && (hasBigMed || hasSmallMed) && distance > 170) {
        heal = hasBigMed ? MedType.BIG : MedType.SMALL;
      }

      this.strafeSwitchTimer -= deltaTime;
      if (this.strafeSwitchTimer <= 0) {
        this.strafeSwitchTimer = 0.7 + Math.random() * 0.8;
        this.strafeDirection = Math.random() < 0.5 ? -1 : 1;
      }

      if (lowHealth && enemyTooClose) {
        desiredX = -dirX;
        desiredY = -dirY;
      } else if (distance > idealRange * 0.9) {
        desiredX = dirX;
        desiredY = dirY;
      } else if (distance < idealRange * 0.5) {
        desiredX = -dirX * 0.7 + (-dirY * this.strafeDirection) * 0.6;
        desiredY = -dirY * 0.7 + (dirX * this.strafeDirection) * 0.6;
      } else {
        desiredX = (-dirY * this.strafeDirection) * 0.9 + dirX * 0.2;
        desiredY = (dirX * this.strafeDirection) * 0.9 + dirY * 0.2;
      }

      const distanceFactor = Math.max(0, Math.min(1, 1 - distance / (idealRange + 120)));
      const aimNoise = 0.18 + (1 - distanceFactor) * 0.3;
      rotation = Math.atan2(dy, dx) + (Math.random() - 0.5) * aimNoise;

      const canShootAtRange = distance <= idealRange;
      const hitChance = 0.35 + distanceFactor * 0.5;
      attack = canShootAtRange && Math.random() < hitChance;

      if (
        activeWeapon !== WeaponType.SPEAR &&
        bot.weaponState.ammo <= 1 &&
        !bot.weaponState.isReloading
      ) {
        reload = true;
      }
    } else {
      // Patrol behavior if no visible target.
      this.patrolTimer -= deltaTime;
      if (this.patrolTimer <= 0) {
        this.patrolTimer = 1.2 + Math.random() * 1.8;
        this.patrolAngle += (Math.random() - 0.5) * (Math.PI * 1.4);
      }

      desiredX = Math.cos(this.patrolAngle);
      desiredY = Math.sin(this.patrolAngle);
      rotation = this.patrolAngle;
      attack = false;
    }

    if (gameMode === GameMode.UNLIMITED && bot.currentWeapon !== WeaponType.SPEAR) {
      reload = false;
    }

    const movement = this.toDirectionKeys(desiredX, desiredY);

    return this.buildInput(
      now,
      deltaTime,
      rotation,
      movement.dx,
      movement.dy,
      attack,
      reload,
      switchWeapon,
      heal,
      false
    );
  }

  private findNearestTarget(
    bot: Player,
    members: ReadonlyMap<string, RoomMemberView>,
    allowBots: boolean
  ): RoomMemberView | null {
    let best: RoomMemberView | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (const [id, member] of members) {
      if (id === bot.id) {
        continue;
      }

      if (!allowBots && member.isBot) {
        continue;
      }

      if (member.player.isPlayerDead()) {
        continue;
      }

      const dx = member.player.x - bot.x;
      const dy = member.player.y - bot.y;
      const distSq = dx * dx + dy * dy;

      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = member;
      }
    }

    return best;
  }

  private chooseWeapon(bot: Player, distance: number): WeaponType | null {
    if (distance > 420 && bot.ownedWeapons.includes(WeaponType.M14)) {
      return bot.currentWeapon === WeaponType.M14 ? null : WeaponType.M14;
    }

    if (distance > 170 && bot.ownedWeapons.includes(WeaponType.PISTOL)) {
      return bot.currentWeapon === WeaponType.PISTOL ? null : WeaponType.PISTOL;
    }

    return bot.currentWeapon === WeaponType.SPEAR ? null : WeaponType.SPEAR;
  }

  private getIdealRange(weapon: WeaponType): number {
    if (weapon === WeaponType.SPEAR) {
      return WEAPON_STATS[WeaponType.SPEAR].range + 20;
    }

    if (weapon === WeaponType.PISTOL) {
      return 420;
    }

    return 620;
  }

  private toDirectionKeys(dx: number, dy: number): { dx: number; dy: number } {
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length > 0.0001) {
      dx /= length;
      dy /= length;
    }

    const threshold = 0.25;
    const keyX = dx > threshold ? 1 : dx < -threshold ? -1 : 0;
    const keyY = dy > threshold ? 1 : dy < -threshold ? -1 : 0;

    return { dx: keyX, dy: keyY };
  }

  private buildInput(
    now: number,
    deltaTime: number,
    rotation: number,
    dx: number,
    dy: number,
    attack: boolean,
    reload: boolean,
    switchWeapon: WeaponType | null,
    heal: MedType | null,
    cancelHeal: boolean
  ): PlayerInput {
    this.sequenceNumber += 1;

    return {
      sequenceNumber: this.sequenceNumber,
      clientTimestamp: now,
      up: dy < 0,
      down: dy > 0,
      left: dx < 0,
      right: dx > 0,
      deltaTime,
      rotation,
      attack,
      reload,
      switchWeapon,
      heal,
      cancelHeal,
      build: null,
      buildTileX: undefined,
      buildTileY: undefined,
      evolutionChoice: null,
    };
  }
}
