import {
  PlayerState,
  PlayerInput,
  WeaponState,
  MedItem,
  ResourceInventory,
  HealingState,
  EvolutionBonusState,
  WeaponType,
  MedType,
  ResourceType,
  Rarity,
  LootType,
  EvolutionType,
  PLAYER_SPEED,
  PLAYER_SIZE,
  PLAYER_MAX_HEALTH,
  WORLD_PIXEL_WIDTH,
  WORLD_PIXEL_HEIGHT,
  WEAPON_STATS,
  KNOCKBACK_DURATION,
  INVINCIBILITY_AFTER_HIT,
  MED_STATS,
  MAX_MEDS,
  RARITY_MULTIPLIERS,
  RESPAWN_IMMUNITY_TIME,
  XP_PER_KILL,
  BASE_XP_TO_NEXT_LEVEL,
  XP_LEVEL_SCALING,
  MULTI_KILL_WINDOW_MS,
} from '../../../shared';
import { WorldMap } from '../world/WorldMap';
import { Bullet } from './Bullet';
import { LootItem } from './LootItem';

export interface CombatAction {
  type: 'shoot' | 'melee';
  bullet?: Bullet;
  clientTimestamp?: number;
}

export interface HealingAction {
  type: 'heal_started' | 'heal_completed' | 'heal_interrupted';
  medType?: MedType;
  healAmount?: number;
}

export interface KillProgressionEvent {
  killStreak: number;
  multiKillLabel?: string;
  streakLabel?: string;
}

export class Player {
  public id: string;
  public name: string;
  public x: number;
  public y: number;
  public vx: number = 0;
  public vy: number = 0;
  public health: number = PLAYER_MAX_HEALTH;
  public maxHealth: number = PLAYER_MAX_HEALTH;
  public rotation: number = 0;
  public lastProcessedInput: number = 0;

  // Competitive stats
  public kills: number = 0;
  public deaths: number = 0;
  public killStreak: number = 0;
  public bestKillStreak: number = 0;
  public xp: number = 0;
  public level: number = 1;
  public xpToNextLevel: number = BASE_XP_TO_NEXT_LEVEL;
  public evolutionPoints: number = 0;
  public evolutionBonuses: EvolutionBonusState = {
    [EvolutionType.DAMAGE]: 0,
    [EvolutionType.RELOAD]: 0,
    [EvolutionType.VITALITY]: 0,
  };

  // Combat state
  public currentWeapon: WeaponType = WeaponType.SPEAR;
  public weaponState: WeaponState;
  public isAttacking: boolean = false;
  public isDashing: boolean = false;
  public meleeAttackId: number = 0;

  // Inventory
  public ownedWeapons: WeaponType[] = [WeaponType.SPEAR];
  public weaponRarities: Map<WeaponType, Rarity> = new Map();
  public meds: MedItem[] = [];
  public resources: ResourceInventory = {
    [ResourceType.WOOD]: 0,
    [ResourceType.STONE]: 0,
    [ResourceType.METAL]: 0,
  };

  // Healing state
  public healingState: HealingState = {
    isHealing: false,
    healProgress: 0,
    medType: null,
  };
  private healingTimer: number = 0;

  // Timers
  private lastAttackTime: number = 0;
  private attackCooldown: number = 0;
  private reloadTimer: number = 0;
  private dashTimer: number = 0;
  private dashDirection: { x: number; y: number } = { x: 0, y: 0 };

  // Knockback
  private knockbackTimer: number = 0;
  private knockbackVx: number = 0;
  private knockbackVy: number = 0;

  // Invincibility
  private invincibilityTimer: number = 0;
  private respawnImmunityTimer: number = 0;
  private lastKillTimestampMs: number = 0;
  private rapidKillCount: number = 0;

  // Death state
  private isDead: boolean = false;
  private respawnTimer: number = 0;
  private static RESPAWN_TIME = 3.0;

  private pendingInputs: PlayerInput[] = [];

  constructor(id: string, name: string, x: number, y: number) {
    this.id = id;
    this.name = name;
    this.x = x;
    this.y = y;
    this.xpToNextLevel = this.calculateXpToNextLevel(this.level);

    this.weaponState = {
      type: WeaponType.SPEAR,
      ammo: 0,
      isReloading: false,
      reloadProgress: 0,
      rarity: Rarity.COMMON,
    };
  }

  public queueInput(input: PlayerInput): void {
    this.pendingInputs.push(input);
  }

  public processInputs(worldMap: WorldMap, canMoveChecker?: (x: number, y: number) => boolean): { combatActions: CombatAction[]; healingActions: HealingAction[] } {
    const combatActions: CombatAction[] = [];
    const healingActions: HealingAction[] = [];

    for (const input of this.pendingInputs) {
      const result = this.applyInput(input, worldMap, canMoveChecker);
      if (result.combatAction) {
        combatActions.push(result.combatAction);
      }
      if (result.healingAction) {
        healingActions.push(result.healingAction);
      }
      this.lastProcessedInput = input.sequenceNumber;
    }
    this.pendingInputs = [];

    return { combatActions, healingActions };
  }

  public update(
    deltaTime: number,
    worldMap: WorldMap,
    canMoveChecker?: (x: number, y: number) => boolean
  ): HealingAction | null {
    this.updateTimers(deltaTime);

    this.processDashMovement(deltaTime, worldMap, canMoveChecker);

    const healingAction = this.updateHealing(deltaTime);

    if (this.isDead) {
      this.respawnTimer -= deltaTime;
    }

    return healingAction;
  }

  private updateHealing(deltaTime: number): HealingAction | null {
    if (!this.healingState.isHealing || !this.healingState.medType) {
      return null;
    }

    const medStats = MED_STATS[this.healingState.medType];
    this.healingTimer -= deltaTime;
    this.healingState.healProgress = 1 - (this.healingTimer / medStats.useTime);

    if (this.healingTimer <= 0) {
      const healAmount = medStats.healAmount;
      this.health = Math.min(this.maxHealth, this.health + healAmount);

      const completedMedType = this.healingState.medType;
      this.healingState = { isHealing: false, healProgress: 0, medType: null };
      this.healingTimer = 0;

      return { type: 'heal_completed', healAmount, medType: completedMedType };
    }

    return null;
  }

  private updateTimers(deltaTime: number): void {
    if (this.attackCooldown > 0) this.attackCooldown -= deltaTime;

    if (this.weaponState.isReloading) {
      this.reloadTimer -= deltaTime;
      const reloadTime = this.getReloadTime();
      this.weaponState.reloadProgress = 1 - (this.reloadTimer / reloadTime);
      if (this.reloadTimer <= 0) this.finishReload();
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= deltaTime;
      if (this.dashTimer <= 0) this.isDashing = false;
    }

    if (this.knockbackTimer > 0) this.knockbackTimer -= deltaTime;
    if (this.invincibilityTimer > 0) this.invincibilityTimer -= deltaTime;
    if (this.respawnImmunityTimer > 0) this.respawnImmunityTimer -= deltaTime;
    if (this.isAttacking && this.attackCooldown <= 0) this.isAttacking = false;
  }

  private applyInput(
    input: PlayerInput,
    worldMap: WorldMap,
    canMoveChecker?: (x: number, y: number) => boolean
  ): { combatAction: CombatAction | null; healingAction: HealingAction | null } {
    let combatAction: CombatAction | null = null;
    let healingAction: HealingAction | null = null;

    if (this.isDead) return { combatAction, healingAction };

    this.rotation = input.rotation;

    // Handle evolution choice
    if (input.evolutionChoice) {
      this.tryApplyEvolution(input.evolutionChoice);
    }

    // Handle weapon switching
    if (input.switchWeapon !== null && input.switchWeapon !== this.currentWeapon) {
      if (this.ownedWeapons.includes(input.switchWeapon)) {
        this.switchWeapon(input.switchWeapon);
        if (this.healingState.isHealing) healingAction = this.interruptHealing();
      }
    }

    // Handle healing
    if (input.heal !== null && !this.healingState.isHealing) {
      healingAction = this.startHealing(input.heal);
    }

    // Handle cancel healing
    if (input.cancelHeal && this.healingState.isHealing) {
      healingAction = this.interruptHealing();
    }

    // Handle reload
    if (input.reload && !this.weaponState.isReloading) {
      this.startReload();
      if (this.healingState.isHealing) healingAction = this.interruptHealing();
    }

    // Handle attack
    if (input.attack) {
      if (this.canAttack()) {
        if (this.healingState.isHealing) healingAction = this.interruptHealing();
        combatAction = this.performAttack(input.clientTimestamp);
      } else if (
        this.currentWeapon !== WeaponType.SPEAR &&
        this.weaponState.ammo <= 0 &&
        !this.weaponState.isReloading
      ) {
        this.startReload();
      }
    }

    // Movement
    if (!this.healingState.isHealing) {
      if (this.knockbackTimer <= 0) {
        this.processMovement(input, worldMap, canMoveChecker);
      } else {
        this.processKnockback(input.deltaTime, worldMap, canMoveChecker);
      }
    } else {
      if (input.up || input.down || input.left || input.right) {
        healingAction = this.interruptHealing();
        this.processMovement(input, worldMap, canMoveChecker);
      }
    }

    return { combatAction, healingAction };
  }

  private processKnockback(deltaTime: number, worldMap: WorldMap, canMoveChecker?: (x: number, y: number) => boolean): void {
    const newX = this.x + this.knockbackVx * deltaTime;
    const newY = this.y + this.knockbackVy * deltaTime;

    const canMove = canMoveChecker
      ? (x: number, y: number) => this.canMoveTo(x, y, worldMap) && canMoveChecker(x, y)
      : (x: number, y: number) => this.canMoveTo(x, y, worldMap);

    if (canMove(newX, this.y)) this.x = this.clampX(newX, PLAYER_SIZE / 2);
    if (canMove(this.x, newY)) this.y = this.clampY(newY, PLAYER_SIZE / 2);

    this.knockbackVx *= 0.9;
    this.knockbackVy *= 0.9;
  }

  private processDashMovement(deltaTime: number, worldMap: WorldMap, canMoveChecker?: (x: number, y: number) => boolean): void {
    if (!this.isDashing || this.dashTimer <= 0) {
      return;
    }

    const dashSpeed = WEAPON_STATS[WeaponType.SPEAR].dashDistance / WEAPON_STATS[WeaponType.SPEAR].dashDuration;
    const moveX = this.dashDirection.x * dashSpeed * deltaTime;
    const moveY = this.dashDirection.y * dashSpeed * deltaTime;
    const nextX = this.x + moveX;
    const nextY = this.y + moveY;
    const halfSize = PLAYER_SIZE / 2;

    const canMove = canMoveChecker
      ? (x: number, y: number) => this.canMoveTo(x, y, worldMap) && canMoveChecker(x, y)
      : (x: number, y: number) => this.canMoveTo(x, y, worldMap);

    let blocked = false;

    if (canMove(nextX, this.y)) {
      this.x = this.clampX(nextX, halfSize);
    } else {
      blocked = true;
    }

    if (canMove(this.x, nextY)) {
      this.y = this.clampY(nextY, halfSize);
    } else {
      blocked = true;
    }

    if (blocked) {
      this.isDashing = false;
      this.dashTimer = 0;
    }
  }

  private processMovement(input: PlayerInput, worldMap: WorldMap, canMoveChecker?: (x: number, y: number) => boolean): void {
    let dx = 0, dy = 0;

    if (input.up) dy -= 1;
    if (input.down) dy += 1;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;

    if (dx !== 0 && dy !== 0) {
      const length = Math.sqrt(dx * dx + dy * dy);
      dx /= length;
      dy /= length;
    }

    const terrainMultiplier = worldMap.getSpeedMultiplierAt(this.x, this.y);
    this.vx = dx * PLAYER_SPEED * terrainMultiplier;
    this.vy = dy * PLAYER_SPEED * terrainMultiplier;

    const newX = this.x + this.vx * input.deltaTime;
    const newY = this.y + this.vy * input.deltaTime;
    const halfSize = PLAYER_SIZE / 2;

    const canMove = canMoveChecker
      ? (x: number, y: number) => this.canMoveTo(x, y, worldMap) && canMoveChecker(x, y)
      : (x: number, y: number) => this.canMoveTo(x, y, worldMap);

    if (canMove(newX, this.y)) this.x = this.clampX(newX, halfSize);
    if (canMove(this.x, newY)) this.y = this.clampY(newY, halfSize);
  }

  private canMoveTo(x: number, y: number, worldMap: WorldMap): boolean {
    const halfSize = PLAYER_SIZE / 2;
    const corners = [
      { x: x - halfSize, y: y - halfSize },
      { x: x + halfSize, y: y - halfSize },
      { x: x - halfSize, y: y + halfSize },
      { x: x + halfSize, y: y + halfSize },
    ];

    for (const corner of corners) {
      if (!worldMap.isWalkableAt(corner.x, corner.y)) return false;
    }
    return true;
  }

  private clampX(x: number, halfSize: number): number {
    return Math.max(halfSize, Math.min(WORLD_PIXEL_WIDTH - halfSize, x));
  }

  private clampY(y: number, halfSize: number): number {
    return Math.max(halfSize, Math.min(WORLD_PIXEL_HEIGHT - halfSize, y));
  }

  // Weapon methods
  private switchWeapon(newWeapon: WeaponType): void {
    this.currentWeapon = newWeapon;
    this.weaponState.type = newWeapon;
    this.weaponState.isReloading = false;
    this.reloadTimer = 0;
    this.weaponState.reloadProgress = 0;
    this.weaponState.rarity = this.weaponRarities.get(newWeapon) || Rarity.COMMON;

    if (newWeapon === WeaponType.PISTOL) {
      this.weaponState.ammo = WEAPON_STATS[WeaponType.PISTOL].magazineSize;
    } else if (newWeapon === WeaponType.M14) {
      this.weaponState.ammo = WEAPON_STATS[WeaponType.M14].magazineSize;
    } else {
      this.weaponState.ammo = 0;
    }
  }

  private canAttack(): boolean {
    if (this.isDead) return false;
    if (this.attackCooldown > 0) return false;
    if (this.weaponState.isReloading) return false;
    if (this.currentWeapon !== WeaponType.SPEAR && this.weaponState.ammo <= 0) return false;

    const now = Date.now();
    if (now - this.lastAttackTime < this.getAttackIntervalMs()) {
      return false;
    }

    return true;
  }

  private performAttack(clientTimestamp: number): CombatAction {
    this.lastAttackTime = Date.now();
    this.isAttacking = true;
    const rarityMultiplier = RARITY_MULTIPLIERS[this.weaponState.rarity];
    const totalDamageMultiplier = rarityMultiplier * this.getDamageMultiplier();

    if (this.currentWeapon === WeaponType.SPEAR) {
      const spearStats = WEAPON_STATS[WeaponType.SPEAR];
      this.attackCooldown = spearStats.attackSpeed;
      this.isDashing = true;
      this.dashTimer = spearStats.dashDuration;
      this.dashDirection = { x: Math.cos(this.rotation), y: Math.sin(this.rotation) };
      this.meleeAttackId += 1;
      return { type: 'melee', clientTimestamp };
    } else {
      const stats = WEAPON_STATS[this.currentWeapon];
      if ('fireRate' in stats) this.attackCooldown = stats.fireRate;
      this.weaponState.ammo--;

      const bulletOffsetX = Math.cos(this.rotation) * (PLAYER_SIZE / 2 + 5);
      const bulletOffsetY = Math.sin(this.rotation) * (PLAYER_SIZE / 2 + 5);
      const bullet = Bullet.create(
        this.id,
        this.x + bulletOffsetX,
        this.y + bulletOffsetY,
        this.rotation,
        this.currentWeapon,
        totalDamageMultiplier
      );

      return { type: 'shoot', bullet, clientTimestamp };
    }
  }

  private startReload(): void {
    if (this.currentWeapon === WeaponType.SPEAR) return;
    const stats = WEAPON_STATS[this.currentWeapon];
    if ('magazineSize' in stats && this.weaponState.ammo < stats.magazineSize) {
      this.weaponState.isReloading = true;
      this.reloadTimer = stats.reloadTime / this.getReloadSpeedMultiplier();
      this.weaponState.reloadProgress = 0;
    }
  }

  private finishReload(): void {
    const stats = WEAPON_STATS[this.currentWeapon];
    if ('magazineSize' in stats) this.weaponState.ammo = stats.magazineSize;
    this.weaponState.isReloading = false;
    this.weaponState.reloadProgress = 0;
    this.reloadTimer = 0;
  }

  private getReloadTime(): number {
    const stats = WEAPON_STATS[this.currentWeapon];
    return 'reloadTime' in stats ? stats.reloadTime / this.getReloadSpeedMultiplier() : 0;
  }

  private getAttackIntervalMs(): number {
    if (this.currentWeapon === WeaponType.SPEAR) {
      return WEAPON_STATS[WeaponType.SPEAR].attackSpeed * 1000;
    }

    const stats = WEAPON_STATS[this.currentWeapon];
    return 'fireRate' in stats ? stats.fireRate * 1000 : 0;
  }

  // Healing methods
  private startHealing(medType: MedType): HealingAction | null {
    const medItem = this.meds.find((m) => m.type === medType && m.count > 0);
    if (!medItem) return null;
    if (this.health >= this.maxHealth) return null;

    medItem.count--;
    if (medItem.count <= 0) this.meds = this.meds.filter((m) => m.count > 0);

    const medStats = MED_STATS[medType];
    this.healingState = { isHealing: true, healProgress: 0, medType };
    this.healingTimer = medStats.useTime;

    return { type: 'heal_started', medType };
  }

  private interruptHealing(): HealingAction {
    const medType = this.healingState.medType;
    if (medType) this.addMed(medType);

    this.healingState = { isHealing: false, healProgress: 0, medType: null };
    this.healingTimer = 0;

    return { type: 'heal_interrupted', medType: medType || undefined };
  }

  // Inventory methods
  public pickupLoot(loot: LootItem): boolean {
    if (loot.lootType === LootType.WEAPON && loot.weaponType && loot.rarity) {
      return this.pickupWeapon(loot.weaponType, loot.rarity);
    } else if (loot.lootType === LootType.MED && loot.medType) {
      return this.addMed(loot.medType);
    }
    return false;
  }

  private pickupWeapon(weaponType: WeaponType, rarity: Rarity): boolean {
    if (!this.ownedWeapons.includes(weaponType)) {
      this.ownedWeapons.push(weaponType);
    }

    const currentRarity = this.weaponRarities.get(weaponType);
    const rarityOrder = [Rarity.COMMON, Rarity.RARE, Rarity.EPIC, Rarity.LEGENDARY];
    if (!currentRarity || rarityOrder.indexOf(rarity) > rarityOrder.indexOf(currentRarity)) {
      this.weaponRarities.set(weaponType, rarity);
      if (this.currentWeapon === weaponType) this.weaponState.rarity = rarity;
    }

    return true;
  }

  public addMed(medType: MedType): boolean {
    const totalMeds = this.meds.reduce((sum, m) => sum + m.count, 0);
    if (totalMeds >= MAX_MEDS) return false;

    const existing = this.meds.find((m) => m.type === medType);
    if (existing) {
      existing.count++;
    } else {
      this.meds.push({ type: medType, count: 1 });
    }
    return true;
  }

  public addResource(resourceType: ResourceType, amount: number): void {
    this.resources[resourceType] += amount;
  }

  public applyUnlimitedMode(): void {
    this.resources[ResourceType.WOOD] = 9999;
    this.resources[ResourceType.STONE] = 9999;
    this.resources[ResourceType.METAL] = 9999;

    if (this.currentWeapon === WeaponType.SPEAR) {
      return;
    }

    const stats = WEAPON_STATS[this.currentWeapon];
    if ('magazineSize' in stats) {
      this.weaponState.ammo = stats.magazineSize;
      this.weaponState.isReloading = false;
      this.weaponState.reloadProgress = 0;
      this.reloadTimer = 0;
    }
  }

  public removeResource(resourceType: ResourceType, amount: number): boolean {
    if (this.resources[resourceType] < amount) return false;
    this.resources[resourceType] -= amount;
    return true;
  }

  public getResource(resourceType: ResourceType): number {
    return this.resources[resourceType];
  }

  public addXp(amount: number): void {
    if (amount <= 0) return;

    this.xp += amount;

    while (this.xp >= this.xpToNextLevel) {
      this.xp -= this.xpToNextLevel;
      this.level += 1;
      this.evolutionPoints += 1;
      this.xpToNextLevel = this.calculateXpToNextLevel(this.level);
    }
  }

  public registerKill(nowMs: number): KillProgressionEvent {
    this.kills += 1;
    this.killStreak += 1;
    this.bestKillStreak = Math.max(this.bestKillStreak, this.killStreak);

    if (nowMs - this.lastKillTimestampMs <= MULTI_KILL_WINDOW_MS) {
      this.rapidKillCount += 1;
    } else {
      this.rapidKillCount = 1;
    }
    this.lastKillTimestampMs = nowMs;

    const multiKillLabel = this.getMultiKillLabel(this.rapidKillCount);
    const streakLabel = this.getStreakLabel(this.killStreak);

    this.addXp(XP_PER_KILL + Math.min(this.killStreak * 8, 40));

    return {
      killStreak: this.killStreak,
      multiKillLabel,
      streakLabel,
    };
  }

  public registerDeath(): void {
    this.deaths += 1;
    this.killStreak = 0;
    this.rapidKillCount = 0;
  }

  public tryApplyEvolution(evolutionType: EvolutionType): boolean {
    if (this.evolutionPoints <= 0) {
      return false;
    }

    this.evolutionPoints -= 1;
    this.evolutionBonuses[evolutionType] += 1;

    if (evolutionType === EvolutionType.VITALITY) {
      this.maxHealth += 20;
      this.health = Math.min(this.maxHealth, this.health + 20);
    }

    return true;
  }

  public getDamageMultiplier(): number {
    return 1 + this.evolutionBonuses[EvolutionType.DAMAGE] * 0.15;
  }

  public getReloadSpeedMultiplier(): number {
    return 1 + this.evolutionBonuses[EvolutionType.RELOAD] * 0.15;
  }

  private calculateXpToNextLevel(level: number): number {
    return Math.floor(BASE_XP_TO_NEXT_LEVEL * Math.pow(XP_LEVEL_SCALING, Math.max(0, level - 1)));
  }

  private getMultiKillLabel(killCount: number): string | undefined {
    switch (killCount) {
      case 2:
        return 'DOUBLE KILL';
      case 3:
        return 'TRIPLE KILL';
      case 4:
        return 'QUADRA KILL';
      default:
        return killCount >= 5 ? 'MONSTER KILL' : undefined;
    }
  }

  private getStreakLabel(streak: number): string | undefined {
    if (streak >= 10) return 'UNSTOPPABLE';
    if (streak >= 7) return 'RAMPAGE';
    if (streak >= 5) return 'DOMINATING';
    if (streak >= 3) return 'KILLING SPREE';
    return undefined;
  }

  // Damage
  public takeDamage(amount: number, knockbackX: number, knockbackY: number): HealingAction | null {
    if (this.invincibilityTimer > 0 || this.respawnImmunityTimer > 0 || this.isDead) return null;

    this.health = Math.max(0, this.health - amount);
    this.invincibilityTimer = INVINCIBILITY_AFTER_HIT;
    this.knockbackTimer = KNOCKBACK_DURATION;
    this.knockbackVx = knockbackX;
    this.knockbackVy = knockbackY;

    let healingAction: HealingAction | null = null;
    if (this.healingState.isHealing) healingAction = this.interruptHealing();
    if (this.health <= 0) this.die();

    return healingAction;
  }

  private die(): void {
    this.registerDeath();
    this.isDead = true;
    this.respawnTimer = Player.RESPAWN_TIME;
  }

  public respawn(x: number, y: number): void {
    this.isDead = false;
    this.health = this.maxHealth;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.knockbackTimer = 0;
    this.invincibilityTimer = 0;
    this.respawnImmunityTimer = RESPAWN_IMMUNITY_TIME;

    // Reset to spear only
    this.ownedWeapons = [WeaponType.SPEAR];
    this.weaponRarities.clear();
    this.switchWeapon(WeaponType.SPEAR);

    // Clear inventory
    this.meds = [];
    this.resources = { [ResourceType.WOOD]: 0, [ResourceType.STONE]: 0, [ResourceType.METAL]: 0 };
    this.healingState = { isHealing: false, healProgress: 0, medType: null };
  }

  public canRespawn(): boolean {
    return this.isDead && this.respawnTimer <= 0;
  }

  public isPlayerDead(): boolean {
    return this.isDead;
  }

  public heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  public isInvincible(): boolean {
    return this.invincibilityTimer > 0 || this.respawnImmunityTimer > 0;
  }

  public getMeleeHitbox(): { x: number; y: number; width: number; height: number; angle: number; attackId: number } | null {
    if (this.currentWeapon !== WeaponType.SPEAR || !this.isAttacking) return null;

    const stats = WEAPON_STATS[WeaponType.SPEAR];
    return {
      x: this.x + Math.cos(this.rotation) * (PLAYER_SIZE / 2 + stats.range / 2),
      y: this.y + Math.sin(this.rotation) * (PLAYER_SIZE / 2 + stats.range / 2),
      width: stats.range,
      height: 20,
      angle: this.rotation,
      attackId: this.meleeAttackId,
    };
  }

  public getDrops(): { weapons: { type: WeaponType; rarity: Rarity }[]; meds: MedItem[]; resources: ResourceInventory } {
    return {
      weapons: this.ownedWeapons
        .filter((w) => w !== WeaponType.SPEAR)
        .map((w) => ({ type: w, rarity: this.weaponRarities.get(w) || Rarity.COMMON })),
      meds: [...this.meds],
      resources: { ...this.resources },
    };
  }

  public toState(): PlayerState {
    return {
      id: this.id,
      name: this.name,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      health: this.health,
      maxHealth: this.maxHealth,
      rotation: this.rotation,
      currentWeapon: this.currentWeapon,
      weaponState: { ...this.weaponState },
      isAttacking: this.isAttacking,
      isDashing: this.isDashing,
      lastProcessedInput: this.lastProcessedInput,
      kills: this.kills,
      deaths: this.deaths,
      killStreak: this.killStreak,
      bestKillStreak: this.bestKillStreak,
      xp: this.xp,
      level: this.level,
      xpToNextLevel: this.xpToNextLevel,
      evolutionPoints: this.evolutionPoints,
      evolutionBonuses: { ...this.evolutionBonuses },
      isRespawnImmune: this.respawnImmunityTimer > 0,
      ownedWeapons: [...this.ownedWeapons],
      meds: this.meds.map((m) => ({ ...m })),
      resources: { ...this.resources },
      healingState: { ...this.healingState },
    };
  }
}
