import {
  HitEvent,
  TerrainType,
  WeaponType,
  WEAPON_STATS,
  PLAYER_SIZE,
  TILE_SIZE,
  KILL_DROP_CHANCES,
  RARITY_MULTIPLIERS,
  LAG_COMPENSATION_MAX_MS,
  LAG_COMPENSATION_FACTOR,
} from '../../../shared';
import { Player, HealingAction } from '../entities/Player';
import { Bullet } from '../entities/Bullet';
import { LootItem } from '../entities/LootItem';
import { WorldMap } from '../world/WorldMap';
import { BuildingSystem } from '../systems/BuildingSystem';

export interface CombatEvent {
  type: 'bullet_spawned' | 'bullet_destroyed' | 'player_hit' | 'player_died' | 'player_respawned' | 'heal_started' | 'heal_completed' | 'heal_interrupted';
  data: any;
}

export interface KillDrop {
  x: number;
  y: number;
  loot: LootItem;
}

interface PositionSnapshot {
  timestamp: number;
  x: number;
  y: number;
}

interface PlayerSegmentHit {
  player: Player;
  t: number;
  hitX: number;
  hitY: number;
}

interface SegmentBlocker {
  t: number;
  hitX: number;
  hitY: number;
  type: 'terrain' | 'wall';
  wallId?: string;
}

export class CombatSystem {
  private bullets: Map<string, Bullet> = new Map();
  private positionHistory: Map<string, PositionSnapshot[]> = new Map();
  private worldMap: WorldMap;
  private buildingSystem: BuildingSystem | null = null;
  private pendingEvents: CombatEvent[] = [];
  private pendingDrops: KillDrop[] = [];
  private processedMeleeHits: Map<string, number> = new Map(); // Track last spear attack id that hit attacker-target pair

  constructor(worldMap: WorldMap) {
    this.worldMap = worldMap;
  }

  public setBuildingSystem(buildingSystem: BuildingSystem): void {
    this.buildingSystem = buildingSystem;
  }

  private isBushAt(x: number, y: number): boolean {
    return this.worldMap.getTileAt(x, y) === TerrainType.BUSH;
  }

  private isProtectedByBush(targetX: number, targetY: number, attacker: Player | null): boolean {
    if (!this.isBushAt(targetX, targetY)) {
      return false;
    }

    // Players hidden in a bush are only vulnerable to enemies inside bushes too.
    return !attacker || !this.isBushAt(attacker.x, attacker.y);
  }

  private queueHealingEvent(playerId: string, action: HealingAction): void {
    const details = action.type === 'heal_completed'
      ? ` amount=${action.healAmount ?? 0}`
      : action.medType
        ? ` med=${action.medType}`
        : '';

    console.log(`[Heal] ${action.type} player=${playerId}${details}`);

    this.pendingEvents.push({
      type: action.type,
      data: { playerId, ...action },
    });
  }

  public addBullet(bullet: Bullet, clientTimestamp?: number): void {
    const now = Date.now();
    if (clientTimestamp) {
      bullet.lagCompensationMs = Math.max(0, Math.min(LAG_COMPENSATION_MAX_MS, now - clientTimestamp));
    } else {
      bullet.lagCompensationMs = 0;
    }

    bullet.spawnTimestamp = now;
    bullet.lagCompensated = false;

    this.bullets.set(bullet.id, bullet);
    this.pendingEvents.push({
      type: 'bullet_spawned',
      data: bullet.toState(),
    });
  }

  public update(deltaTime: number, players: Map<string, Player>): void {
    this.recordPositionHistory(players);

    // Update all bullets
    for (const bullet of this.bullets.values()) {
      this.updateBullet(bullet, deltaTime, players);
    }

    // Check melee attacks
    this.checkMeleeAttacks(players);

    // Check for respawns
    this.checkRespawns(players);
  }

  private updateBullet(bullet: Bullet, deltaTime: number, players: Map<string, Player>): void {
    if (bullet.isDestroyed) return;

    if (!bullet.lagCompensated) {
      this.applyLagCompensation(bullet, players);
      bullet.lagCompensated = true;
      if (bullet.isDestroyed) {
        return;
      }
    }

    const prevX = bullet.x;
    const prevY = bullet.y;

    // Update position
    bullet.x += bullet.vx * deltaTime;
    bullet.y += bullet.vy * deltaTime;

    // Track distance
    const dx = bullet.x - prevX;
    const dy = bullet.y - prevY;
    bullet.distanceTraveled += Math.sqrt(dx * dx + dy * dy);

    // Check range
    if (bullet.distanceTraveled >= bullet.maxRange) {
      this.destroyBullet(bullet);
      return;
    }

    const attacker = players.get(bullet.ownerId) ?? null;
    const firstPlayerHit = this.findFirstPlayerHitOnSegment(
      prevX,
      prevY,
      bullet.x,
      bullet.y,
      bullet,
      players,
      attacker
    );
    const firstBlocker = this.findFirstSegmentBlocker(prevX, prevY, bullet.x, bullet.y);

    if (firstPlayerHit && (!firstBlocker || firstPlayerHit.t < firstBlocker.t)) {
      bullet.x = firstPlayerHit.hitX;
      bullet.y = firstPlayerHit.hitY;
      this.applyBulletHit(bullet, firstPlayerHit.player, players);
      this.destroyBullet(bullet);
      return;
    }

    if (firstBlocker) {
      bullet.x = firstBlocker.hitX;
      bullet.y = firstBlocker.hitY;
      this.applySegmentBlockerDamage(firstBlocker, bullet.damage);
      this.destroyBullet(bullet);
      return;
    }

    // Check world bounds
    if (bullet.x < 0 || bullet.x > this.worldMap.width * 40 || bullet.y < 0 || bullet.y > this.worldMap.height * 40) {
      this.destroyBullet(bullet);
      return;
    }

    // Check terrain collision
    if (!this.worldMap.isWalkableAt(bullet.x, bullet.y)) {
      this.destroyBullet(bullet);
      return;
    }

    // Check wall collision
    if (this.buildingSystem) {
      const wallHit = this.buildingSystem.checkBulletWallCollision(bullet.x, bullet.y, bullet.damage);
      if (wallHit.hit) {
        this.destroyBullet(bullet);
        return;
      }
    }

    // Check player collision
    this.checkBulletPlayerCollisions(bullet, players);
  }

  private recordPositionHistory(players: Map<string, Player>): void {
    const now = Date.now();
    const cutoff = now - 250;

    for (const player of players.values()) {
      let history = this.positionHistory.get(player.id);
      if (!history) {
        history = [];
        this.positionHistory.set(player.id, history);
      }

      history.push({ timestamp: now, x: player.x, y: player.y });

      while (history.length > 0 && history[0].timestamp < cutoff) {
        history.shift();
      }
    }

    for (const playerId of Array.from(this.positionHistory.keys())) {
      if (!players.has(playerId)) {
        this.positionHistory.delete(playerId);
      }
    }
  }

  private applyLagCompensation(bullet: Bullet, players: Map<string, Player>): void {
    if (bullet.lagCompensationMs <= 0) {
      return;
    }

    const rewindTimestamp = Date.now() - bullet.lagCompensationMs;
    const compensatedSeconds = (bullet.lagCompensationMs / 1000) * LAG_COMPENSATION_FACTOR;

    const startX = bullet.x;
    const startY = bullet.y;
    const endX = startX + bullet.vx * compensatedSeconds;
    const endY = startY + bullet.vy * compensatedSeconds;
    const attacker = players.get(bullet.ownerId) ?? null;

    const bestTarget = this.findFirstPlayerHitOnSegment(
      startX,
      startY,
      endX,
      endY,
      bullet,
      players,
      attacker,
      rewindTimestamp
    );
    const firstBlocker = this.findFirstSegmentBlocker(startX, startY, endX, endY);

    const segmentDx = endX - startX;
    const segmentDy = endY - startY;
    const segmentDistance = Math.sqrt(segmentDx * segmentDx + segmentDy * segmentDy);

    if (bestTarget && (!firstBlocker || bestTarget.t < firstBlocker.t)) {
      bullet.x = bestTarget.hitX;
      bullet.y = bestTarget.hitY;
      bullet.distanceTraveled += segmentDistance * bestTarget.t;
      this.applyBulletHit(bullet, bestTarget.player, players);
      this.destroyBullet(bullet);
      return;
    }

    if (firstBlocker) {
      bullet.x = firstBlocker.hitX;
      bullet.y = firstBlocker.hitY;
      bullet.distanceTraveled += segmentDistance * firstBlocker.t;
      this.applySegmentBlockerDamage(firstBlocker, bullet.damage);
      this.destroyBullet(bullet);
      return;
    }

    bullet.x = endX;
    bullet.y = endY;
    bullet.distanceTraveled += segmentDistance;
  }

  private findFirstPlayerHitOnSegment(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    bullet: Bullet,
    players: Map<string, Player>,
    attacker: Player | null,
    rewindTimestamp?: number
  ): PlayerSegmentHit | null {
    let bestTarget: PlayerSegmentHit | null = null;

    for (const player of players.values()) {
      if (player.id === bullet.ownerId || player.isPlayerDead() || player.isInvincible()) {
        continue;
      }

      const targetPos = rewindTimestamp !== undefined
        ? (this.getRewoundPosition(player.id, rewindTimestamp) ?? { x: player.x, y: player.y })
        : { x: player.x, y: player.y };

      if (this.isProtectedByBush(targetPos.x, targetPos.y, attacker)) {
        continue;
      }

      const hitResult = this.segmentCircleIntersection(
        startX,
        startY,
        endX,
        endY,
        targetPos.x,
        targetPos.y,
        bullet.getHitbox().radius + PLAYER_SIZE / 2
      );

      if (!hitResult.hit) {
        continue;
      }

      if (!bestTarget || hitResult.t < bestTarget.t) {
        bestTarget = {
          player,
          t: hitResult.t,
          hitX: startX + (endX - startX) * hitResult.t,
          hitY: startY + (endY - startY) * hitResult.t,
        };
      }
    }

    return bestTarget;
  }

  private findFirstSegmentBlocker(
    startX: number,
    startY: number,
    endX: number,
    endY: number
  ): SegmentBlocker | null {
    const dx = endX - startX;
    const dy = endY - startY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const sampleStep = Math.max(4, TILE_SIZE / 4);
    const steps = Math.max(1, Math.ceil(distance / sampleStep));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const sampleX = startX + dx * t;
      const sampleY = startY + dy * t;

      if (!this.worldMap.isWalkableAt(sampleX, sampleY)) {
        return {
          t,
          hitX: sampleX,
          hitY: sampleY,
          type: 'terrain',
        };
      }

      if (this.buildingSystem) {
        const wall = this.buildingSystem.getWallAtPixel(sampleX, sampleY);
        if (wall) {
          return {
            t,
            hitX: sampleX,
            hitY: sampleY,
            type: 'wall',
            wallId: wall.id,
          };
        }
      }
    }

    return null;
  }

  private applySegmentBlockerDamage(blocker: SegmentBlocker, damage: number): void {
    if (blocker.type !== 'wall' || !this.buildingSystem || !blocker.wallId) {
      return;
    }

    this.buildingSystem.damageWall(blocker.wallId, damage);
  }

  private getRewoundPosition(playerId: string, timestamp: number): { x: number; y: number } | null {
    const history = this.positionHistory.get(playerId);
    if (!history || history.length === 0) {
      return null;
    }

    if (timestamp <= history[0].timestamp) {
      return { x: history[0].x, y: history[0].y };
    }

    const last = history[history.length - 1];
    if (timestamp >= last.timestamp) {
      return { x: last.x, y: last.y };
    }

    for (let i = 0; i < history.length - 1; i++) {
      const a = history[i];
      const b = history[i + 1];
      if (timestamp >= a.timestamp && timestamp <= b.timestamp) {
        const span = Math.max(1, b.timestamp - a.timestamp);
        const t = (timestamp - a.timestamp) / span;
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        };
      }
    }

    return { x: last.x, y: last.y };
  }

  private segmentCircleIntersection(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    cx: number,
    cy: number,
    radius: number
  ): { hit: boolean; t: number } {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segmentLenSq = dx * dx + dy * dy;

    if (segmentLenSq <= 0.0001) {
      const distSq = (x1 - cx) * (x1 - cx) + (y1 - cy) * (y1 - cy);
      return { hit: distSq <= radius * radius, t: 0 };
    }

    const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / segmentLenSq));
    const closestX = x1 + dx * t;
    const closestY = y1 + dy * t;
    const distSq = (closestX - cx) * (closestX - cx) + (closestY - cy) * (closestY - cy);

    return { hit: distSq <= radius * radius, t };
  }

  private destroyBullet(bullet: Bullet): void {
    if (bullet.isDestroyed) return;

    bullet.isDestroyed = true;
    this.pendingEvents.push({
      type: 'bullet_destroyed',
      data: {
        bulletId: bullet.id,
        hitPosition: { x: bullet.x, y: bullet.y },
      },
    });
    this.bullets.delete(bullet.id);
    bullet.recycle();
  }

  private checkBulletPlayerCollisions(bullet: Bullet, players: Map<string, Player>): void {
    if (bullet.isDestroyed) return;

    const bulletHitbox = bullet.getHitbox();
    const attacker = players.get(bullet.ownerId) ?? null;

    for (const player of players.values()) {
      if (player.id === bullet.ownerId || player.isPlayerDead() || player.isInvincible()) {
        continue;
      }

      if (this.isProtectedByBush(player.x, player.y, attacker)) {
        continue;
      }

      const dx = player.x - bulletHitbox.x;
      const dy = player.y - bulletHitbox.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const combinedRadius = bulletHitbox.radius + PLAYER_SIZE / 2;

      if (distance < combinedRadius) {
        this.applyBulletHit(bullet, player, players);
        this.destroyBullet(bullet);
        break;
      }
    }
  }

  private applyBulletHit(bullet: Bullet, target: Player, players: Map<string, Player>): void {
    const attacker = players.get(bullet.ownerId) ?? null;
    if (this.isProtectedByBush(target.x, target.y, attacker)) {
      return;
    }

    const dx = target.x - bullet.x;
    const dy = target.y - bullet.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || 1;
    const normalizedDx = dx / distance;
    const normalizedDy = dy / distance;

    const knockbackX = normalizedDx * bullet.knockback;
    const knockbackY = normalizedDy * bullet.knockback;

    const wasAlive = !target.isPlayerDead();
    const healingAction = target.takeDamage(bullet.damage, knockbackX, knockbackY);

    if (healingAction) {
      this.queueHealingEvent(target.id, healingAction);
    }

    const hitEvent: HitEvent = {
      targetId: target.id,
      attackerId: bullet.ownerId,
      damage: bullet.damage,
      knockbackX,
      knockbackY,
      weaponType: bullet.weaponType,
    };

    this.pendingEvents.push({ type: 'player_hit', data: hitEvent });

    if (wasAlive && target.isPlayerDead()) {
      this.handlePlayerDeath(target, attacker);
    }
  }

  private checkMeleeAttacks(players: Map<string, Player>): void {
    const playersArray = Array.from(players.values());

    for (const attacker of playersArray) {
      const meleeHitbox = attacker.getMeleeHitbox();
      if (!meleeHitbox) continue;

      for (const target of playersArray) {
        if (target.id === attacker.id || target.isPlayerDead() || target.isInvincible()) {
          continue;
        }

        if (this.isProtectedByBush(target.x, target.y, attacker)) {
          continue;
        }

        // Prevent repeated hits from the same spear swing.
        const hitKey = `${attacker.id}-${target.id}`;
        if (this.processedMeleeHits.get(hitKey) === meleeHitbox.attackId) continue;

        if (this.checkMeleeHit(meleeHitbox, target)) {
          this.processedMeleeHits.set(hitKey, meleeHitbox.attackId);
          this.applyMeleeHit(attacker, target);
        }
      }
    }
  }

  private checkMeleeHit(
    hitbox: { x: number; y: number; width: number; height: number; angle: number; attackId: number },
    target: Player
  ): boolean {
    const dx = target.x - hitbox.x;
    const dy = target.y - hitbox.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    const maxRange = hitbox.width / 2 + PLAYER_SIZE / 2;
    if (distance > maxRange) return false;

    const angleToTarget = Math.atan2(dy, dx);
    let angleDiff = angleToTarget - hitbox.angle;

    while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
    while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;

    return Math.abs(angleDiff) < Math.PI / 3;
  }

  private applyMeleeHit(attacker: Player, target: Player): void {
    if (this.isProtectedByBush(target.x, target.y, attacker)) {
      return;
    }

    const stats = WEAPON_STATS[WeaponType.SPEAR];
    const rarityMultiplier = RARITY_MULTIPLIERS[attacker.weaponState.rarity];
    const damage = Math.floor(stats.damage * rarityMultiplier * attacker.getDamageMultiplier());

    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || 1;
    const normalizedDx = dx / distance;
    const normalizedDy = dy / distance;

    const knockbackX = normalizedDx * stats.knockback;
    const knockbackY = normalizedDy * stats.knockback;

    const wasAlive = !target.isPlayerDead();
    const healingAction = target.takeDamage(damage, knockbackX, knockbackY);

    if (healingAction) {
      this.queueHealingEvent(target.id, healingAction);
    }

    const hitEvent: HitEvent = {
      targetId: target.id,
      attackerId: attacker.id,
      damage,
      knockbackX,
      knockbackY,
      weaponType: WeaponType.SPEAR,
    };

    this.pendingEvents.push({ type: 'player_hit', data: hitEvent });

    if (wasAlive && target.isPlayerDead()) {
      this.handlePlayerDeath(target, attacker);
    }
  }

  private handlePlayerDeath(victim: Player, killer: Player | null): void {
    const killProgress = killer && killer.id !== victim.id
      ? killer.registerKill(Date.now())
      : null;

    this.pendingEvents.push({
      type: 'player_died',
      data: {
        playerId: victim.id,
        killerId: killer?.id ?? victim.id,
        killerName: killer?.name,
        victimName: victim.name,
        killerKillStreak: killProgress?.killStreak,
        multiKillLabel: killProgress?.multiKillLabel,
        streakLabel: killProgress?.streakLabel,
      },
    });

    // Generate kill drops
    this.generateKillDrops(victim);
  }

  private generateKillDrops(victim: Player): void {
    const drops = victim.getDrops();
    const dropX = victim.x;
    const dropY = victim.y;
    const spread = 30;

    // Drop weapons
    if (Math.random() < KILL_DROP_CHANCES.weapon) {
      for (const weapon of drops.weapons) {
        const offsetX = (Math.random() - 0.5) * spread * 2;
        const offsetY = (Math.random() - 0.5) * spread * 2;
        const loot = LootItem.createWeapon(dropX + offsetX, dropY + offsetY, weapon.type, weapon.rarity);
        this.pendingDrops.push({ x: dropX + offsetX, y: dropY + offsetY, loot });
      }
    }

    // Drop meds
    if (Math.random() < KILL_DROP_CHANCES.med) {
      for (const med of drops.meds) {
        for (let i = 0; i < med.count; i++) {
          const offsetX = (Math.random() - 0.5) * spread * 2;
          const offsetY = (Math.random() - 0.5) * spread * 2;
          const loot = LootItem.createMed(dropX + offsetX, dropY + offsetY, med.type);
          this.pendingDrops.push({ x: dropX + offsetX, y: dropY + offsetY, loot });
        }
      }
    }

    // Note: Resources are lost on death (no drops) - could add resource dropping here if desired
  }

  private checkRespawns(players: Map<string, Player>): void {
    for (const player of players.values()) {
      if (player.canRespawn()) {
        const spawnPos = this.worldMap.findSpawnPosition();
        player.respawn(spawnPos.x, spawnPos.y);

        this.pendingEvents.push({
          type: 'player_respawned',
          data: player.toState(),
        });
      }
    }
  }

  public addHealingEvent(playerId: string, action: HealingAction): void {
    this.queueHealingEvent(playerId, action);
  }

  public flushEvents(): CombatEvent[] {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return events;
  }

  public flushDrops(): KillDrop[] {
    const drops = this.pendingDrops;
    this.pendingDrops = [];
    return drops;
  }

  public getBullets(): Bullet[] {
    return Array.from(this.bullets.values());
  }

  public getBulletStates() {
    return Array.from(this.bullets.values()).map((b) => b.toState());
  }

  public removeBulletsFromPlayer(playerId: string): void {
    for (const [id, bullet] of this.bullets) {
      if (bullet.ownerId === playerId) {
        this.bullets.delete(id);
        bullet.recycle();
      }
    }
  }
}
