import {
  GameMode,
  MedType,
  PLAYER_SIZE,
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
  private nextAttackAtMs: number = 0;
  private focusTargetId: string | null = null;
  private retargetAtMs: number = 0;
  private readonly aimSkill: number = 0.72 + Math.random() * 0.16;
  private readonly aggression: number = 0.78 + Math.random() * 0.22;
  private readonly reactionJitterMs: number = 35 + Math.random() * 90;
  private readonly threatWeight: number = 0.38 + Math.random() * 0.2;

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

    const primaryTarget = this.choosePriorityTarget(bot, members, now);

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
      const maxAttackRange = this.getMaxAttackRange(activeWeapon);

      const lowHealth = bot.health <= Math.max(28, bot.maxHealth * 0.35);
      const enemyTooClose = distance < Math.max(120, idealRange * 0.6);
      const safeHealDistance = Math.max(220, idealRange * 1.1);
      const isHealing = bot.healingState.isHealing;

      if (!isHealing && lowHealth && (hasBigMed || hasSmallMed) && distance > safeHealDistance && Math.random() < 0.7) {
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
      } else if (distance > idealRange * (0.9 + (1 - this.aggression) * 0.25)) {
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
      const baseNoise = activeWeapon === WeaponType.SPEAR ? 0.32 : 0.26;
      const aimNoise = Math.max(0.12, baseNoise + (1 - distanceFactor) * 0.34 - this.aimSkill * 0.12);
      rotation = Math.atan2(dy, dx) + (Math.random() - 0.5) * aimNoise;

      const weaponReady = now >= this.nextAttackAtMs && !bot.weaponState.isReloading;
      const hasUsableAmmo = activeWeapon === WeaponType.SPEAR || bot.weaponState.ammo > 0;
      const canShootAtRange = distance <= maxAttackRange;
      const distancePenalty = Math.max(0, Math.min(1, distance / Math.max(1, maxAttackRange)));
      const baseHitChance = activeWeapon === WeaponType.SPEAR ? 0.48 : 0.33;
      const hitChance = this.clamp(baseHitChance + this.aimSkill * 0.35 - distancePenalty * 0.28, 0.12, 0.74);
      const angleToTarget = Math.atan2(dy, dx);
      const facingOk = activeWeapon !== WeaponType.SPEAR || this.absAngleDiff(rotation, angleToTarget) <= Math.PI / 4;
      attack = !isHealing && weaponReady && hasUsableAmmo && canShootAtRange && facingOk && Math.random() < hitChance;

      if (attack) {
        this.nextAttackAtMs =
          now +
          this.getAttackIntervalMs(activeWeapon) +
          this.reactionJitterMs * (0.4 + Math.random() * 0.7);
      }

      if (
        activeWeapon !== WeaponType.SPEAR &&
        bot.weaponState.ammo <= 1 &&
        !bot.weaponState.isReloading &&
        !isHealing
      ) {
        reload = true;
      }

      if (isHealing) {
        attack = false;
        reload = false;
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

  private choosePriorityTarget(
    bot: Player,
    members: ReadonlyMap<string, RoomMemberView>,
    nowMs: number
  ): RoomMemberView | null {
    if (this.focusTargetId && nowMs < this.retargetAtMs) {
      const focused = members.get(this.focusTargetId);
      if (
        focused &&
        !focused.player.isPlayerDead() &&
        focused.player.id !== bot.id &&
        this.distanceSq(bot.x, bot.y, focused.player.x, focused.player.y) <= 900 * 900
      ) {
        return focused;
      }
    }

    let bestId: string | null = null;
    let bestTarget: RoomMemberView | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const [id, member] of members) {
      if (id === bot.id) {
        continue;
      }

      if (member.player.isPlayerDead()) {
        continue;
      }

      const distSq = this.distanceSq(bot.x, bot.y, member.player.x, member.player.y);
      const distance = Math.sqrt(distSq);
      const distanceScore = 1 - this.clamp(distance / 900, 0, 1);
      const threatScore = this.getThreatScore(member.player);
      const stickyBonus = id === this.focusTargetId ? 0.08 : 0;
      const score = distanceScore * (1 - this.threatWeight) + threatScore * this.threatWeight + stickyBonus;

      if (score > bestScore) {
        bestScore = score;
        bestId = id;
        bestTarget = member;
      }
    }

    if (bestId) {
      this.focusTargetId = bestId;
      this.retargetAtMs = nowMs + 420 + Math.random() * 460;
    } else {
      this.focusTargetId = null;
      this.retargetAtMs = 0;
    }

    return bestTarget;
  }

  private getThreatScore(target: Player): number {
    const streakScore = this.clamp(target.killStreak / 6, 0, 1);
    const killsScore = this.clamp(target.kills / 12, 0, 1);
    const levelScore = this.clamp((target.level - 1) / 8, 0, 1);
    const weaponScore = this.getWeaponThreat(target.currentWeapon);
    const healthScore = this.clamp(target.health / Math.max(1, target.maxHealth), 0, 1);
    const invinciblePenalty = target.isInvincible() ? 0.35 : 0;

    return this.clamp(
      streakScore * 0.4 +
      killsScore * 0.25 +
      levelScore * 0.12 +
      weaponScore * 0.15 +
      healthScore * 0.08 -
      invinciblePenalty,
      0,
      1
    );
  }

  private getWeaponThreat(weapon: WeaponType): number {
    if (weapon === WeaponType.M14) {
      return 0.9;
    }

    if (weapon === WeaponType.PISTOL) {
      return 0.6;
    }

    return 0.35;
  }

  private distanceSq(ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax;
    const dy = by - ay;
    return dx * dx + dy * dy;
  }

  private chooseWeapon(bot: Player, distance: number): WeaponType | null {
    const spearRange = this.getMaxAttackRange(WeaponType.SPEAR);
    const pistolRange = this.getMaxAttackRange(WeaponType.PISTOL);

    if (distance > pistolRange * 0.9 && bot.ownedWeapons.includes(WeaponType.M14)) {
      return bot.currentWeapon === WeaponType.M14 ? null : WeaponType.M14;
    }

    if (distance > spearRange * 1.2 && bot.ownedWeapons.includes(WeaponType.PISTOL)) {
      return bot.currentWeapon === WeaponType.PISTOL ? null : WeaponType.PISTOL;
    }

    return bot.currentWeapon === WeaponType.SPEAR ? null : WeaponType.SPEAR;
  }

  private getIdealRange(weapon: WeaponType): number {
    const maxRange = this.getMaxAttackRange(weapon);
    return weapon === WeaponType.SPEAR ? maxRange * 0.75 : maxRange * 0.85;
  }

  private getMaxAttackRange(weapon: WeaponType): number {
    if (weapon === WeaponType.SPEAR) {
      return WEAPON_STATS[WeaponType.SPEAR].range + PLAYER_SIZE;
    }

    const stats = WEAPON_STATS[weapon];
    return 'bulletRange' in stats ? stats.bulletRange : 0;
  }

  private getAttackIntervalMs(weapon: WeaponType): number {
    if (weapon === WeaponType.SPEAR) {
      return WEAPON_STATS[WeaponType.SPEAR].attackSpeed * 1000;
    }

    const stats = WEAPON_STATS[weapon];
    return 'fireRate' in stats ? stats.fireRate * 1000 : 0;
  }

  private absAngleDiff(a: number, b: number): number {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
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
