import Phaser from 'phaser';
import {
  MessageType,
  GameState,
  MapData,
  PlayerState,
  PlayerInput,
  BulletState,
  LootItemState,
  ResourceNodeState,
  WallState,
  HitEvent,
  TerrainType,
  WeaponType,
  MedType,
  WallType,
  ResourceType,
  LootType,
  TILE_SIZE,
  PLAYER_SIZE,
  WORLD_PIXEL_WIDTH,
  WORLD_PIXEL_HEIGHT,
  WEAPON_STATS,
  MED_STATS,
  WALL_STATS,
  WelcomeMessage,
  PlayerJoinedMessage,
  PlayerLeftMessage,
  StateUpdateMessage,
  MapDataMessage,
  BulletSpawnedMessage,
  BulletDestroyedMessage,
  PlayerHitMessage,
  PlayerDiedMessage,
  PlayerRespawnedMessage,
  LootSpawnedMessage,
  LootPickedUpMessage,
  ResourceCollectedMessage,
  ResourceDepletedMessage,
  ResourceRespawnedMessage,
  WallPlacedMessage,
  WallDamagedMessage,
  WallDestroyedMessage,
  HealCompletedMessage,
  MatchEndMessage,
  RoomUpdateMessage,
} from '../../../shared';
import { networkManager as sharedNetworkManager } from '../network/session';
import { PlayerSprite } from '../entities/PlayerSprite';
import { BulletSprite } from '../entities/BulletSprite';
import { LootSprite } from '../entities/LootSprite';
import { ResourceNodeSprite } from '../entities/ResourceNodeSprite';
import { WallSprite } from '../entities/WallSprite';

export class GameScene extends Phaser.Scene {
  private networkManager = sharedNetworkManager;
  private players: Map<string, PlayerSprite> = new Map();
  private bullets: Map<string, BulletSprite> = new Map();
  private bulletPool: BulletSprite[] = [];
  private lootItems: Map<string, LootSprite> = new Map();
  private lootTypeById: Map<string, LootType> = new Map();
  private resourceNodes: Map<string, ResourceNodeSprite> = new Map();
  private walls: Map<string, WallSprite> = new Map();
  private localPlayerId: string | null = null;
  private localPlayerState: PlayerState | null = null;
  private mapData: MapData | null = null;
  private latestState: GameState | null = null;
  private readonly worldZoom: number = 2;
  private readonly playerVisualScale: number = 0.5;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;

  // Input
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: { W: Phaser.Input.Keyboard.Key; A: Phaser.Input.Keyboard.Key; S: Phaser.Input.Keyboard.Key; D: Phaser.Input.Keyboard.Key };
  private reloadKey!: Phaser.Input.Keyboard.Key;
  private weapon1Key!: Phaser.Input.Keyboard.Key;
  private weapon2Key!: Phaser.Input.Keyboard.Key;
  private weapon3Key!: Phaser.Input.Keyboard.Key;
  private healKey1!: Phaser.Input.Keyboard.Key;
  private healKey2!: Phaser.Input.Keyboard.Key;
  private buildKey1!: Phaser.Input.Keyboard.Key;
  private buildKey2!: Phaser.Input.Keyboard.Key;

  private inputSequenceNumber: number = 0;
  private lastInputTime: number = 0;
  private lastSentRotation: number | null = null;
  private isAttacking: boolean = false;
  private buildMode: WallType | null = null;
  private buildPreview: Phaser.GameObjects.Rectangle | null = null;
  private isBuildDragActive: boolean = false;

  private terrainTileContainer!: Phaser.GameObjects.Container;
  private tileLayer!: Phaser.GameObjects.Graphics;
  private terrainTilePool: Phaser.GameObjects.Image[] = [];
  private terrainTiles: Map<string, Phaser.GameObjects.Image> = new Map();
  private lastMapRenderKey: string = '';
  private readonly stoneTerrainPatternScale: number = 0.62;
  private weaponText!: Phaser.GameObjects.Text;
  private ownedWeaponsText!: Phaser.GameObjects.Text;
  private healthText!: Phaser.GameObjects.Text;
  private controlsHintText!: Phaser.GameObjects.Text;
  private hudHealthBar!: Phaser.GameObjects.Rectangle;
  private hudHealthBarBg!: Phaser.GameObjects.Rectangle;
  private leaderboardText!: Phaser.GameObjects.Text;
  private streakAnnouncementText!: Phaser.GameObjects.Text;
  private resourceText!: Phaser.GameObjects.Text;
  private medText!: Phaser.GameObjects.Text;
  private matchTimerText!: Phaser.GameObjects.Text;
  private healingBar!: Phaser.GameObjects.Rectangle;
  private healingBarBg!: Phaser.GameObjects.Rectangle;
  private killFeedContainer!: Phaser.GameObjects.Container;
  private killFeedEntries: Phaser.GameObjects.Text[] = [];
  private minimapFrame!: Phaser.GameObjects.Graphics;
  private minimapGraphics!: Phaser.GameObjects.Graphics;
  private minimapCenter: { x: number; y: number } = { x: 92, y: 92 };
  private minimapRadius: number = 72;
  private minimapRefreshCooldown: number = 0;
  private aimLaserGraphics!: Phaser.GameObjects.Graphics;
  private crosshairGraphics!: Phaser.GameObjects.Graphics;
  private crosshairSpread: number = 8;
  private crosshairTargetSpread: number = 8;
  private hitMarkerTimer: number = 0;
  private damageFlashOverlay!: Phaser.GameObjects.Rectangle;
  private audioContext: AudioContext | null = null;
  private playerShootingUntil: Map<string, number> = new Map();
  private pendingBuildPlacement: { wallType: WallType; tileX: number; tileY: number } | null = null;

  constructor() {
    super({ key: 'GameScene' });
  }

  public preload(): void {
    this.load.image('spear', '/spear.png');
    this.load.image('pistol', '/pistol.png');
    this.load.image('m4', '/m4.png');
    this.load.image('bandage', '/bandage.png');
    this.load.image('medkit', '/medkit.png');
    this.load.image('tree', '/tree.png');
    this.load.image('stoneNode', '/stone.png');
    this.load.image('bushTexture', '/bush.png');
    this.load.image('woodTexture', '/wood-texture.png');
    this.load.image('stoneTexture', '/cobblestone-texture.png');
  }

  public create(): void {
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = {
      W: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };
    this.reloadKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.weapon1Key = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ONE);
    this.weapon2Key = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.TWO);
    this.weapon3Key = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.THREE);
    this.healKey1 = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR);
    this.healKey2 = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.FIVE);
    this.buildKey1 = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.buildKey2 = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.rightButtonDown()) {
        this.setBuildMode(null);
        return;
      }

      if (pointer.leftButtonDown()) {
        if (this.buildMode) {
          this.isBuildDragActive = true;
          this.updateBuildPreview();
        } else {
          this.isAttacking = true;
        }
      }
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.button === 0 && this.buildMode && this.isBuildDragActive) {
        this.tryPlaceBuild();
        this.isBuildDragActive = false;
        return;
      }

      if (pointer.button === 0) {
        this.isAttacking = false;
      }
    });
    this.input.setDefaultCursor('none');

    this.terrainTileContainer = this.add.container(0, 0).setDepth(-5);
    this.tileLayer = this.add.graphics().setDepth(-4);
    this.physics.world.setBounds(0, 0, WORLD_PIXEL_WIDTH, WORLD_PIXEL_HEIGHT);
    this.cameras.main.setBounds(0, 0, WORLD_PIXEL_WIDTH, WORLD_PIXEL_HEIGHT);
    this.cameras.main.setZoom(this.worldZoom);
    this.cameras.main.roundPixels = true;

    this.uiCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCamera.setScroll(0, 0);
    this.uiCamera.setZoom(1);
    this.uiCamera.ignore(this.terrainTileContainer);
    this.uiCamera.ignore(this.tileLayer);

    this.buildTerrainTileTextures();

    this.createUI();
    this.configureUiCamera();
    if (!this.networkManager.isConnected()) {
      this.scene.start('MainMenuScene');
      return;
    }

    this.networkManager.clearHandlers();
    this.setupNetworkHandlers();

    this.localPlayerId = this.networkManager.getPlayerId();

    const cachedMap = this.networkManager.getLatestMapData();
    if (cachedMap) {
      this.mapData = cachedMap;
      this.renderMap(true);
    }

    const cachedState = this.networkManager.getLatestGameState();
    if (cachedState) {
      this.handleStateUpdate(cachedState);
    }

    const roomState = this.networkManager.getLatestRoomState();
    if (roomState && roomState.phase !== 'in_game') {
      this.scene.start('LobbyScene');
      return;
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.networkManager.clearHandlers();

      this.clearBuildPreview();
      this.isBuildDragActive = false;

      for (const bullet of this.bullets.values()) {
        bullet.destroy();
      }
      this.bullets.clear();

      for (const pooled of this.bulletPool) {
        pooled.destroy();
      }
      this.bulletPool = [];

      for (const tile of this.terrainTiles.values()) {
        tile.destroy();
      }
      this.terrainTiles.clear();

      for (const pooledTile of this.terrainTilePool) {
        pooledTile.destroy();
      }
      this.terrainTilePool = [];
    });

    this.lastInputTime = 0;
  }

  private createUI(): void {
    this.weaponText = this.add.text(10, 10, 'Weapon: Spear', { fontSize: '14px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 }).setScrollFactor(0).setDepth(1000);
    this.ownedWeaponsText = this.add.text(10, 30, 'Owned: Spear', { fontSize: '12px', color: '#8fd3ff', stroke: '#000000', strokeThickness: 2 }).setScrollFactor(0).setDepth(1000);
    this.healthText = this.add.text(this.cameras.main.width / 2, this.cameras.main.height - 28, 'Health: 100', { fontSize: '14px', color: '#00ff00', stroke: '#000000', strokeThickness: 3 })
      .setScrollFactor(0)
      .setDepth(1002)
      .setOrigin(0.5, 1);
    this.hudHealthBarBg = this.add.rectangle(this.cameras.main.width / 2 - 180, this.cameras.main.height - 18, 360, 12, 0x0a0a0a)
      .setScrollFactor(0)
      .setDepth(1000)
      .setOrigin(0, 0.5);
    this.hudHealthBar = this.add.rectangle(this.cameras.main.width / 2 - 178, this.cameras.main.height - 18, 356, 8, 0x00ff00)
      .setScrollFactor(0)
      .setDepth(1001)
      .setOrigin(0, 0.5);
    this.resourceText = this.add.text(10, 82, 'Wood: 0 | Stone: 0 | Metal: 0', { fontSize: '12px', color: '#ffcc00', stroke: '#000000', strokeThickness: 2 }).setScrollFactor(0).setDepth(1000);
    this.medText = this.add.text(10, 100, 'Meds: None', { fontSize: '12px', color: '#ff6666', stroke: '#000000', strokeThickness: 2 }).setScrollFactor(0).setDepth(1000);
    this.matchTimerText = this.add.text(this.cameras.main.width - 16, 14, 'Time: --:--', {
      fontSize: '22px',
      color: '#ffe3b3',
      stroke: '#000000',
      strokeThickness: 4,
      fontStyle: 'bold',
    }).setScrollFactor(0).setDepth(1000).setOrigin(1, 0);
    this.controlsHintText = this.add.text(10, 120, '[1-3] Weapons | [4] Bandage | [5] MedKit | [Q] Wood Wall | [E] Stone Wall | [R] Reload', {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#000000',
      stroke: '#ffffff',
      strokeThickness: 3,
      backgroundColor: '#f2f2f2',
      padding: { x: 8, y: 4 },
    }).setScrollFactor(0).setDepth(1000);

    this.leaderboardText = this.add.text(12, this.cameras.main.height - 12, 'Leaderboard', {
      fontSize: '12px',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 2,
      align: 'left',
    }).setScrollFactor(0).setDepth(1000).setOrigin(0, 1);

    this.streakAnnouncementText = this.add.text(this.cameras.main.width / 2, 70, '', {
      fontSize: '24px',
      color: '#ffd166',
      stroke: '#000000',
      strokeThickness: 4,
      fontStyle: 'bold',
    }).setScrollFactor(0).setDepth(1005).setOrigin(0.5).setAlpha(0);

    this.healingBarBg = this.add.rectangle(this.cameras.main.width / 2, this.cameras.main.height - 50, 200, 15, 0x000000).setScrollFactor(0).setDepth(1000).setVisible(false);
    this.healingBar = this.add.rectangle(this.cameras.main.width / 2 - 98, this.cameras.main.height - 50, 196, 11, 0x00ff00).setScrollFactor(0).setDepth(1000).setOrigin(0, 0.5).setVisible(false);
    this.killFeedContainer = this.add.container(this.cameras.main.width - 200, 10).setScrollFactor(0).setDepth(1000);

    this.minimapCenter = {
      x: this.cameras.main.width - this.minimapRadius - 20,
      y: this.minimapRadius + 20,
    };

    this.minimapFrame = this.add.graphics().setScrollFactor(0).setDepth(1010);
    this.minimapGraphics = this.add.graphics().setScrollFactor(0).setDepth(1011);
    this.drawMinimapFrame();

    this.aimLaserGraphics = this.add.graphics().setDepth(640);
    this.crosshairGraphics = this.add.graphics().setScrollFactor(0).setDepth(2000);

    this.damageFlashOverlay = this.add.rectangle(0, 0, this.cameras.main.width, this.cameras.main.height, 0xff3b30, 0)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(1900);
  }

  private configureUiCamera(): void {
    const uiObjects: Phaser.GameObjects.GameObject[] = [
      this.weaponText,
      this.ownedWeaponsText,
      this.healthText,
      this.controlsHintText,
      this.hudHealthBar,
      this.hudHealthBarBg,
      this.resourceText,
      this.medText,
      this.matchTimerText,
      this.leaderboardText,
      this.streakAnnouncementText,
      this.healingBar,
      this.healingBarBg,
      this.killFeedContainer,
      this.minimapFrame,
      this.minimapGraphics,
      this.crosshairGraphics,
      this.damageFlashOverlay,
    ];

    this.cameras.main.ignore(uiObjects);
    this.ignoreFromUiCamera(this.aimLaserGraphics);
  }

  private ignoreFromUiCamera(gameObject: Phaser.GameObjects.GameObject): void {
    if (!this.uiCamera) {
      return;
    }

    this.uiCamera.ignore(gameObject);
  }

  private drawMinimapFrame(): void {
    this.minimapFrame.clear();
    this.minimapFrame.fillStyle(0x0b1119, 0.75);
    this.minimapFrame.fillCircle(this.minimapCenter.x, this.minimapCenter.y, this.minimapRadius);
    this.minimapFrame.lineStyle(2, 0x8fd3ff, 0.95);
    this.minimapFrame.strokeCircle(this.minimapCenter.x, this.minimapCenter.y, this.minimapRadius);
  }

  private setupNetworkHandlers(): void {
    this.networkManager.on(MessageType.WELCOME, (msg) => {
      const m = msg as WelcomeMessage;
      this.localPlayerId = m.playerId;
      if (m.room.phase !== 'in_game') {
        this.scene.start('LobbyScene');
        return;
      }
      for (const p of m.state.players) this.createPlayerSprite(p);
      for (const b of m.state.bullets) this.createBulletSprite(b);
      for (const l of m.state.lootItems) this.createLootSprite(l);
      for (const r of m.state.resourceNodes) this.createResourceNodeSprite(r);
      for (const w of m.state.walls) this.createWallSprite(w);
      this.handleStateUpdate(m.state);
    });

    this.networkManager.on(MessageType.ROOM_UPDATE, (msg) => {
      const room = (msg as RoomUpdateMessage).room;
      if (room.phase === 'lobby') {
        this.scene.start('LobbyScene');
        return;
      }
      if (room.phase === 'match_end') {
        this.scene.start('EndScreenScene');
      }
    });

    this.networkManager.on(MessageType.MAP_DATA, (msg) => { this.mapData = (msg as MapDataMessage).map; this.renderMap(true); });
    this.networkManager.on(MessageType.PLAYER_JOINED, (msg) => { const m = msg as PlayerJoinedMessage; if (m.player.id !== this.localPlayerId) this.createPlayerSprite(m.player); });
    this.networkManager.on(MessageType.PLAYER_LEFT, (msg) => this.removePlayerSprite((msg as PlayerLeftMessage).playerId));
    this.networkManager.on(MessageType.STATE_UPDATE, (msg) => this.handleStateUpdate((msg as StateUpdateMessage).state));

    this.networkManager.on(MessageType.BULLET_SPAWNED, (msg) => {
      const bullet = (msg as BulletSpawnedMessage).bullet;
      this.createBulletSprite(bullet);
      this.handleShotSpawn(bullet);
    });
    this.networkManager.on(MessageType.BULLET_DESTROYED, (msg) => { const m = msg as BulletDestroyedMessage; this.destroyBullet(m.bulletId); });
    this.networkManager.on(MessageType.PLAYER_HIT, (msg) => this.handlePlayerHit((msg as PlayerHitMessage).hit));
    this.networkManager.on(MessageType.PLAYER_DIED, (msg) => { const m = msg as PlayerDiedMessage; this.handlePlayerDeath(m); });
    this.networkManager.on(MessageType.PLAYER_RESPAWNED, (msg) => this.handlePlayerRespawn((msg as PlayerRespawnedMessage).player));

    this.networkManager.on(MessageType.LOOT_SPAWNED, (msg) => this.createLootSprite((msg as LootSpawnedMessage).loot));
    this.networkManager.on(MessageType.LOOT_PICKED_UP, (msg) => { const m = msg as LootPickedUpMessage; const loot = this.lootItems.get(m.lootId); if (loot) { loot.playPickupEffect(); this.lootItems.delete(m.lootId); } });
    this.networkManager.on(MessageType.RESOURCE_COLLECTED, (msg) => { const m = msg as ResourceCollectedMessage; const node = this.resourceNodes.get(m.nodeId); if (node && m.playerId === this.localPlayerId) node.playCollectEffect(); });
    this.networkManager.on(MessageType.RESOURCE_DEPLETED, (msg) => {
      const m = msg as ResourceDepletedMessage;
      const node = this.resourceNodes.get(m.nodeId);
      if (node) {
        node.setDepleted(true);
      }
    });
    this.networkManager.on(MessageType.RESOURCE_RESPAWNED, (msg) => {
      const m = msg as ResourceRespawnedMessage;
      const node = this.resourceNodes.get(m.node.id);
      if (node) {
        node.updateFromState(m.node);
      } else {
        this.createResourceNodeSprite(m.node);
      }
    });

    this.networkManager.on(MessageType.WALL_PLACED, (msg) => this.createWallSprite((msg as WallPlacedMessage).wall));
    this.networkManager.on(MessageType.WALL_DAMAGED, (msg) => { const m = msg as WallDamagedMessage; const wall = this.walls.get(m.wallId); if (wall) wall.playDamageEffect(m.damage); });
    this.networkManager.on(MessageType.WALL_DESTROYED, (msg) => { const m = msg as WallDestroyedMessage; const wall = this.walls.get(m.wallId); if (wall) { wall.playDestroyEffect(); wall.destroy(); this.walls.delete(m.wallId); } });

    this.networkManager.on(MessageType.HEAL_COMPLETED, (msg) => { const m = msg as HealCompletedMessage; if (m.playerId === this.localPlayerId) this.showFloatingText('+' + m.healAmount, 0x00ff00); });
    this.networkManager.on(MessageType.MATCH_END, (msg) => {
      const match = msg as MatchEndMessage;
      if (match.roomId) {
        this.scene.start('EndScreenScene');
      }
    });
  }

  private handleShotSpawn(bullet: BulletState): void {
    const now = Date.now();
    this.playerShootingUntil.set(bullet.ownerId, now + 300);

    const shooterSprite = this.players.get(bullet.ownerId);
    if (shooterSprite) {
      shooterSprite.playShootFlash();
      this.spawnGunshotFlash(shooterSprite.x, shooterSprite.y, bullet.weaponType === WeaponType.M14 ? 0xffb347 : 0xffe07a);
    }

    if (bullet.ownerId === this.localPlayerId) {
      this.kickCrosshair(6);
    }
  }

  private spawnGunshotFlash(x: number, y: number, color: number): void {
    const flash = this.add.circle(x, y, 16, color, 0.65).setDepth(650);
    this.ignoreFromUiCamera(flash);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scaleX: 2,
      scaleY: 2,
      duration: 140,
      onComplete: () => flash.destroy(),
    });
  }

  private showFloatingText(text: string, color: number): void {
    const player = this.players.get(this.localPlayerId!);
    if (!player) return;
    const txt = this.add.text(player.x, player.y - 40, text, { fontSize: '16px', color: '#' + color.toString(16).padStart(6, '0'), stroke: '#000000', strokeThickness: 2 }).setOrigin(0.5);
    this.ignoreFromUiCamera(txt);
    this.tweens.add({ targets: txt, y: txt.y - 30, alpha: 0, duration: 1000, onComplete: () => txt.destroy() });
  }

  private createPlayerSprite(state: PlayerState): void {
    if (this.players.has(state.id)) return;
    const sprite = new PlayerSprite(this, state, state.id === this.localPlayerId);
    sprite.setDepth(10);
    sprite.setScale(this.playerVisualScale);
    this.ignoreFromUiCamera(sprite);
    sprite.setPlayerLabel(state.id === this.localPlayerId ? 'You' : state.name);
    sprite.setRespawnImmune(state.isRespawnImmune);
    this.players.set(state.id, sprite);
    if (state.id === this.localPlayerId) this.cameras.main.startFollow(sprite, true, 0.1, 0.1);
  }

  private removePlayerSprite(id: string): void {
    const s = this.players.get(id);
    if (s) {
      s.destroy();
      this.players.delete(id);
    }
    this.playerShootingUntil.delete(id);
  }
  private createBulletSprite(state: BulletState): void {
    if (this.bullets.has(state.id)) {
      return;
    }

    let sprite = this.bulletPool.pop();
    if (sprite) {
      sprite.reuse(state);
    } else {
      sprite = new BulletSprite(this, state);
    }

    this.bullets.set(state.id, sprite);
    this.ignoreFromUiCamera(sprite);
  }

  private destroyBullet(id: string): void {
    const bullet = this.bullets.get(id);
    if (!bullet) {
      return;
    }

    bullet.playDestroyEffect();
    this.releaseBulletSprite(bullet);
    this.bullets.delete(id);
  }

  private releaseBulletSprite(sprite: BulletSprite): void {
    sprite.retireToPool();
    this.bulletPool.push(sprite);
  }

  private createLootSprite(state: LootItemState): void {
    if (!this.lootItems.has(state.id)) {
      const sprite = new LootSprite(this, state);
      this.lootItems.set(state.id, sprite);
      this.lootTypeById.set(state.id, state.lootType);
      this.ignoreFromUiCamera(sprite);
    }
  }
  private createResourceNodeSprite(state: ResourceNodeState): void {
    if (!this.resourceNodes.has(state.id)) {
      const sprite = new ResourceNodeSprite(this, state);
      sprite.setDepth(5);
      this.resourceNodes.set(state.id, sprite);
      this.ignoreFromUiCamera(sprite);
    }
  }

  private createWallSprite(state: WallState): void {
    if (!this.walls.has(state.id)) {
      const sprite = new WallSprite(this, state);
      this.walls.set(state.id, sprite);
      this.ignoreFromUiCamera(sprite);
    }
  }

  private handlePlayerHit(hit: HitEvent): void {
    const target = this.players.get(hit.targetId);
    if (target) {
      target.playHitEffect();
      target.playKnockbackFeedback(hit.knockbackX, hit.knockbackY);
    }

    if (hit.attackerId === this.localPlayerId) {
      this.hitMarkerTimer = 0.16;
      this.kickCrosshair(3);
      this.playHitSound('hit');
    }

    if (hit.targetId === this.localPlayerId) {
      this.playHitSound('hurt');
      this.damageFlashOverlay.setAlpha(0.3);
      this.tweens.killTweensOf(this.damageFlashOverlay);
      this.tweens.add({
        targets: this.damageFlashOverlay,
        alpha: 0,
        duration: 120,
      });
      this.cameras.main.shake(70, 0.0045);
    }

    const player = this.players.get(hit.targetId);
    if (player) {
      const txt = this.add.text(player.x, player.y - 30, `-${hit.damage}`, { fontSize: '18px', color: '#ff0000', stroke: '#000000', strokeThickness: 2 }).setOrigin(0.5);
      this.ignoreFromUiCamera(txt);
      this.tweens.add({ targets: txt, y: txt.y - 30, alpha: 0, duration: 800, onComplete: () => txt.destroy() });
    }
  }

  private handlePlayerDeath(message: PlayerDiedMessage): void {
    const victim = this.players.get(message.playerId);
    if (victim) victim.playDeathEffect();

    const killerName = message.killerId === this.localPlayerId
      ? 'You'
      : (message.killerName || 'Enemy');
    const victimName = message.playerId === this.localPlayerId
      ? 'You'
      : (message.victimName || 'Enemy');

    const feedText = `${killerName} eliminated ${victimName}`;
    this.pushKillFeedEntry(feedText, message.killerId === this.localPlayerId ? '#ffd166' : '#ffffff');

    const announcement = [message.multiKillLabel, message.streakLabel].filter(Boolean).join(' • ');
    if (announcement && message.killerId === this.localPlayerId) {
      this.showStreakAnnouncement(announcement);
    }
  }

  private pushKillFeedEntry(text: string, color: string): void {
    const entry = this.add.text(0, 0, text, {
      fontSize: '12px',
      color,
      stroke: '#000000',
      strokeThickness: 2,
    });

    this.killFeedEntries.unshift(entry);
    this.killFeedContainer.add(entry);

    if (this.killFeedEntries.length > 6) {
      const removed = this.killFeedEntries.pop();
      if (removed) this.killFeedContainer.remove(removed, true);
    }

    this.killFeedEntries.forEach((item, index) => {
      item.setY(index * 18);
    });

    this.tweens.add({
      targets: entry,
      alpha: 0,
      delay: 5000,
      duration: 400,
      onComplete: () => {
        const idx = this.killFeedEntries.indexOf(entry);
        if (idx >= 0) this.killFeedEntries.splice(idx, 1);
        this.killFeedContainer.remove(entry, true);
      },
    });
  }

  private showStreakAnnouncement(text: string): void {
    this.streakAnnouncementText.setText(text);
    this.streakAnnouncementText.setAlpha(1);
    this.streakAnnouncementText.setScale(1.15);
    this.tweens.killTweensOf(this.streakAnnouncementText);
    this.tweens.add({
      targets: this.streakAnnouncementText,
      scaleX: 1,
      scaleY: 1,
      alpha: 0,
      duration: 1500,
      ease: 'Cubic.easeOut',
    });
  }

  private handlePlayerRespawn(state: PlayerState): void {
    const sprite = this.players.get(state.id);
    if (sprite) {
      sprite.updateFromState(state);
      sprite.setRespawnImmune(state.isRespawnImmune);
      sprite.playRespawnEffect();
    }
    else this.createPlayerSprite(state);
  }

  private handleStateUpdate(state: GameState): void {
    this.latestState = state;
    this.localPlayerState = state.players.find((p) => p.id === this.localPlayerId) || null;

    const playerIds = new Set(state.players.map(p => p.id));
    for (const p of state.players) {
      const s = this.players.get(p.id);
      if (s) {
        s.updateFromState(p);
        s.setPlayerLabel(p.id === this.localPlayerId ? 'You' : p.name);
        s.setRespawnImmune(p.isRespawnImmune);
      } else {
        this.createPlayerSprite(p);
      }
    }
    for (const id of Array.from(this.players.keys())) {
      if (!playerIds.has(id)) {
        this.removePlayerSprite(id);
      }
    }

    const bulletIds = new Set(state.bullets.map(b => b.id));
    for (const b of state.bullets) { const s = this.bullets.get(b.id); if (s) s.updateFromState(b); else this.createBulletSprite(b); }
    for (const [id, s] of this.bullets) {
      if (!bulletIds.has(id)) {
        this.releaseBulletSprite(s);
        this.bullets.delete(id);
      }
    }

    const lootIds = new Set(state.lootItems.map(l => l.id));
    for (const l of state.lootItems) if (!this.lootItems.has(l.id)) this.createLootSprite(l);
    for (const [id, s] of this.lootItems) {
      if (!lootIds.has(id)) {
        s.destroy();
        this.lootItems.delete(id);
        this.lootTypeById.delete(id);
      }
    }

    for (const r of state.resourceNodes) { const s = this.resourceNodes.get(r.id); if (s) s.updateFromState(r); else this.createResourceNodeSprite(r); }

    const wallIds = new Set(state.walls.map(w => w.id));
    for (const w of state.walls) { const s = this.walls.get(w.id); if (s) s.updateFromState(w); else this.createWallSprite(w); }
    for (const [id, s] of this.walls) if (!wallIds.has(id)) { s.destroy(); this.walls.delete(id); }

    this.updateUI(state);
  }

  private updateUI(state: GameState): void {
    const lp = state.players.find(p => p.id === this.localPlayerId);
    if (!lp) return;

    const wn = lp.currentWeapon === WeaponType.SPEAR ? 'Spear' : lp.currentWeapon === WeaponType.PISTOL ? 'Pistol' : 'M14';
    let at = '';
    if (lp.currentWeapon !== WeaponType.SPEAR) {
      const stats = WEAPON_STATS[lp.currentWeapon];
      const max = 'magazineSize' in stats ? stats.magazineSize : 0;
      at = lp.weaponState.isReloading ? ' (Reloading...)' : ` [${lp.weaponState.ammo}/${max}]`;
    }
    this.weaponText.setText(`Weapon: ${wn}${at}`);
    const weaponNames = lp.ownedWeapons
      .map((weapon) => weapon === WeaponType.SPEAR ? 'Spear' : weapon === WeaponType.PISTOL ? 'Pistol' : 'M14')
      .join(', ');
    this.ownedWeaponsText.setText(`Owned: ${weaponNames || 'Spear'}`);
    this.healthText.setText(`Health: ${lp.health}`).setColor(lp.health > 60 ? '#00ff00' : lp.health > 30 ? '#ffff00' : '#ff0000');
    this.hudHealthBarBg.setVisible(true);
    const healthRatio = Math.max(0, Math.min(1, lp.health / Math.max(1, lp.maxHealth)));
    this.hudHealthBar.setScale(healthRatio, 1);
    this.hudHealthBar.setFillStyle(healthRatio > 0.6 ? 0x00ff66 : healthRatio > 0.3 ? 0xffcc00 : 0xff3b30);
    this.resourceText.setText(`Wood: ${lp.resources[ResourceType.WOOD]} | Stone: ${lp.resources[ResourceType.STONE]} | Metal: ${lp.resources[ResourceType.METAL]}`);
    const ms = lp.meds.length > 0 ? lp.meds.map(m => `${MED_STATS[m.type].name}x${m.count}`).join(', ') : 'None';
    this.medText.setText(`Meds: ${ms}`);

    const secondsLeft = Math.max(0, Math.ceil(state.matchTimeRemainingMs / 1000));
    const mins = Math.floor(secondsLeft / 60).toString().padStart(2, '0');
    const secs = (secondsLeft % 60).toString().padStart(2, '0');
    this.matchTimerText.setText(`Time: ${mins}:${secs} | Limit: ${state.killLimit}`);
    this.matchTimerText.setColor(secondsLeft <= 60 ? '#ff9c7a' : '#ffe3b3');

    this.updateLeaderboard(state.leaderboard);

    if (lp.healingState.isHealing) { this.healingBarBg.setVisible(true); this.healingBar.setVisible(true).setScale(lp.healingState.healProgress, 1); }
    else { this.healingBarBg.setVisible(false); this.healingBar.setVisible(false); }
  }

  private updateLeaderboard(players: Array<{ playerId: string; name: string; kills: number; deaths: number }>): void {
    const sorted = [...players].sort((a, b) => {
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (a.deaths !== b.deaths) return a.deaths - b.deaths;
      return a.name.localeCompare(b.name);
    });

    const lines = ['Leaderboard'];
    for (let i = 0; i < Math.min(6, sorted.length); i++) {
      const p = sorted[i];
      const name = p.playerId === this.localPlayerId ? 'You' : p.name;
      lines.push(`${i + 1}. ${name} ${p.kills}/${p.deaths}`);
    }
    this.leaderboardText.setText(lines.join('\n'));
  }

  private renderMap(force: boolean = false): void {
    if (!this.mapData) return;

    const view = this.cameras.main.worldView;
    const marginTiles = 2;
    const sx = Math.max(0, Math.floor(view.x / TILE_SIZE) - marginTiles);
    const sy = Math.max(0, Math.floor(view.y / TILE_SIZE) - marginTiles);
    const ex = Math.min(this.mapData.width, Math.ceil((view.x + view.width) / TILE_SIZE) + marginTiles);
    const ey = Math.min(this.mapData.height, Math.ceil((view.y + view.height) / TILE_SIZE) + marginTiles);
    const renderKey = `${sx},${sy},${ex},${ey}`;

    if (!force && renderKey === this.lastMapRenderKey) {
      return;
    }

    this.lastMapRenderKey = renderKey;
    this.tileLayer.clear();
    this.tileLayer.lineStyle(1, 0x000000, 0.12);
    const visibleTerrainKeys = new Set<string>();

    for (let y = sy; y < ey; y++) {
      for (let x = sx; x < ex; x++) {
        const t = this.mapData.tiles[y][x];
        const tileX = x * TILE_SIZE;
        const tileY = y * TILE_SIZE;
        const terrainTextureKey = this.getTerrainTextureKey(t);

        if (terrainTextureKey) {
          const key = `${x},${y}`;
          visibleTerrainKeys.add(key);

          let tile = this.terrainTiles.get(key);
          if (!tile) {
            tile = this.acquireTerrainTile(terrainTextureKey);
            this.terrainTiles.set(key, tile);
          }

          if (tile.texture.key !== terrainTextureKey) {
            tile.setTexture(terrainTextureKey);
          }

          tile.setPosition(tileX, tileY);
          tile.setDisplaySize(TILE_SIZE, TILE_SIZE);
          tile.setTint(this.getTerrainTint(x, y, terrainTextureKey));
        } else {
          const c =
            t === TerrainType.GRASS
              ? 0x4a7c23
              : t === TerrainType.WATER
                ? 0x2980b9
                : t === TerrainType.BUSH
                  ? 0x3f6f2c
                  : 0x7f8c8d;
          this.tileLayer.fillStyle(c, 1).fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        }

        this.tileLayer.strokeRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
      }
    }

    for (const [tileKey, tile] of Array.from(this.terrainTiles.entries())) {
      if (visibleTerrainKeys.has(tileKey)) {
        continue;
      }

      tile.setVisible(false);
      tile.clearTint();
      this.terrainTilePool.push(tile);
      this.terrainTiles.delete(tileKey);
    }
  }

  private getTerrainTextureKey(terrain: TerrainType): string | null {
    if (terrain === TerrainType.ROCK) {
      return 'stoneTerrainTile';
    }

    if (terrain === TerrainType.BUSH) {
      return 'bushTerrainTile';
    }

    return null;
  }

  private buildTerrainTileTextures(): void {
    this.createRepeatedTerrainTexture('stoneTerrainTile', 'stoneTexture', this.stoneTerrainPatternScale);
    this.createBushTerrainTexture('bushTerrainTile', 'bushTexture');
  }

  private createBushTerrainTexture(textureKey: string, sourceTextureKey: string): void {
    if (this.textures.exists(textureKey)) {
      return;
    }

    const sourceTexture = this.textures.get(sourceTextureKey);
    const sourceImage = sourceTexture?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | null;
    const canvasTexture = this.textures.createCanvas(textureKey, TILE_SIZE, TILE_SIZE);
    if (!canvasTexture) {
      return;
    }

    const context = canvasTexture.getContext();
    context.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
    context.imageSmoothingEnabled = false;
    context.fillStyle = '#4a7c23';
    context.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

    if (!sourceImage) {
      canvasTexture.refresh();
      return;
    }

    const srcWidth = (sourceImage as any).width as number;
    const srcHeight = (sourceImage as any).height as number;

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = srcWidth;
    sampleCanvas.height = srcHeight;
    const sampleContext = sampleCanvas.getContext('2d');
    if (!sampleContext) {
      context.drawImage(sourceImage, 0, 0, srcWidth, srcHeight, 0, 0, TILE_SIZE, TILE_SIZE);
      canvasTexture.refresh();
      return;
    }

    sampleContext.imageSmoothingEnabled = false;
    sampleContext.drawImage(sourceImage, 0, 0, srcWidth, srcHeight);
    const imageData = sampleContext.getImageData(0, 0, srcWidth, srcHeight);
    const pixels = imageData.data;

    let minX = srcWidth;
    let minY = srcHeight;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < srcHeight; y++) {
      for (let x = 0; x < srcWidth; x++) {
        const idx = (y * srcWidth + x) * 4;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];

        const maxChannel = Math.max(r, g, b);
        const minChannel = Math.min(r, g, b);
        const saturation = maxChannel === 0 ? 0 : (maxChannel - minChannel) / maxChannel;
        const isBushPixel = g > r + 16 && g > b + 10 && g >= 45 && saturation > 0.17;

        if (isBushPixel) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        } else {
          pixels[idx + 3] = 0;
        }
      }
    }

    if (maxX >= minX && maxY >= minY) {
      sampleContext.clearRect(0, 0, srcWidth, srcHeight);
      sampleContext.putImageData(imageData, 0, 0);

      const cropWidth = maxX - minX + 1;
      const cropHeight = maxY - minY + 1;
      context.drawImage(sampleCanvas, minX, minY, cropWidth, cropHeight, 0, 0, TILE_SIZE, TILE_SIZE);
    } else {
      context.drawImage(sourceImage, 0, 0, srcWidth, srcHeight, 0, 0, TILE_SIZE, TILE_SIZE);
    }

    canvasTexture.refresh();
  }

  private createRepeatedTerrainTexture(textureKey: string, sourceTextureKey: string, patternScale: number): void {
    if (this.textures.exists(textureKey)) {
      return;
    }

    const sourceTexture = this.textures.get(sourceTextureKey);
    const sourceImage = sourceTexture?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | null;
    const canvasTexture = this.textures.createCanvas(textureKey, TILE_SIZE, TILE_SIZE);
    if (!canvasTexture) {
      return;
    }
    const context = canvasTexture.getContext();

    if (!sourceImage) {
      context.fillStyle = '#5d5d5d';
      context.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
      canvasTexture.refresh();
      return;
    }

    const srcWidth = (sourceImage as any).width as number;
    const srcHeight = (sourceImage as any).height as number;
    const cropSize = Math.max(1, Math.floor(Math.min(srcWidth, srcHeight) * Phaser.Math.Clamp(patternScale, 0.1, 1)));
    const cropX = Math.floor((srcWidth - cropSize) / 2);
    const cropY = Math.floor((srcHeight - cropSize) / 2);
    context.clearRect(0, 0, TILE_SIZE, TILE_SIZE);

    // Draw one texture sample per map cell (no internal 2x2 repeats inside a tile).
    context.drawImage(sourceImage, cropX, cropY, cropSize, cropSize, 0, 0, TILE_SIZE, TILE_SIZE);

    canvasTexture.refresh();
  }

  private acquireTerrainTile(textureKey: string): Phaser.GameObjects.Image {
    let tile = this.terrainTilePool.pop();

    if (!tile) {
      tile = this.add.image(0, 0, textureKey).setOrigin(0, 0);
      this.terrainTileContainer.add(tile);
    }

    tile.setVisible(true);
    if (tile.texture.key !== textureKey) {
      tile.setTexture(textureKey);
    }

    return tile;
  }

  private getTerrainTint(tileX: number, tileY: number, textureKey: string): number {
    const hash = ((tileX * 73856093) ^ (tileY * 19349663)) >>> 0;
    const variation = (hash % 18) - 9;

    if (textureKey === 'stoneTerrainTile') {
      const channel = Phaser.Math.Clamp(228 + variation, 205, 255);
      return Phaser.Display.Color.GetColor(channel, channel, channel);
    }

    if (textureKey === 'bushTerrainTile') {
      return 0xffffff;
    }

    const channel = Phaser.Math.Clamp(236 + variation, 205, 255);
    return Phaser.Display.Color.GetColor(channel, channel, channel);
  }

  private worldToMinimap(x: number, y: number): { x: number; y: number; inside: boolean } {
    const nx = (x / WORLD_PIXEL_WIDTH) * 2 - 1;
    const ny = (y / WORLD_PIXEL_HEIGHT) * 2 - 1;
    const px = this.minimapCenter.x + nx * (this.minimapRadius - 6);
    const py = this.minimapCenter.y + ny * (this.minimapRadius - 6);
    const dx = px - this.minimapCenter.x;
    const dy = py - this.minimapCenter.y;
    const inside = (dx * dx + dy * dy) <= (this.minimapRadius - 4) * (this.minimapRadius - 4);
    return { x: px, y: py, inside };
  }

  private drawMinimap(): void {
    this.minimapGraphics.clear();

    if (!this.latestState || !this.localPlayerId) {
      return;
    }

    const now = Date.now();
    const blinkOn = Math.floor(now / 120) % 2 === 0;
    const localPlayer = this.latestState.players.find((player) => player.id === this.localPlayerId);
    const localInBush = !!localPlayer && this.isWorldPositionInBush(localPlayer.x, localPlayer.y);

    for (const player of this.latestState.players) {
      const dot = this.worldToMinimap(player.x, player.y);
      if (!dot.inside) continue;

      if (player.id === this.localPlayerId) {
        this.minimapGraphics.fillStyle(0xffffff, 1);
        this.minimapGraphics.fillCircle(dot.x, dot.y, 3.4);
        continue;
      }

      if (this.isWorldPositionInBush(player.x, player.y) && !localInBush) {
        continue;
      }

      const shooting = (this.playerShootingUntil.get(player.id) || 0) > now;
      if (shooting && !blinkOn) {
        continue;
      }
      this.minimapGraphics.fillStyle(0xff4d4d, shooting ? 1 : 0.85);
      this.minimapGraphics.fillCircle(dot.x, dot.y, shooting ? 3.6 : 3);
    }

    for (const resourceNode of this.latestState.resourceNodes) {
      if (resourceNode.depleted) continue;
      if (resourceNode.resourceType !== ResourceType.WOOD && resourceNode.resourceType !== ResourceType.STONE) {
        continue;
      }

      const dot = this.worldToMinimap(resourceNode.x, resourceNode.y);
      if (!dot.inside) continue;

      const isTree = resourceNode.resourceType === ResourceType.WOOD;
      this.minimapGraphics.fillStyle(isTree ? 0x9c6a35 : 0x8f969f, 0.9);
      this.minimapGraphics.fillCircle(dot.x, dot.y, isTree ? 2.8 : 2.5);
    }

    for (const [lootId, lootSprite] of this.lootItems) {
      const dot = this.worldToMinimap(lootSprite.x, lootSprite.y);
      if (!dot.inside) continue;

      const lootType = this.lootTypeById.get(lootId);
      if (lootType === LootType.WEAPON) {
        this.minimapGraphics.fillStyle(0xffd166, 0.9);
      } else if (lootType === LootType.MED) {
        this.minimapGraphics.fillStyle(0x5df08a, 0.9);
      } else {
        continue;
      }
      this.minimapGraphics.fillCircle(dot.x, dot.y, 2.4);
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.audioContext) {
      return this.audioContext;
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return null;
      this.audioContext = new AudioCtx();
      return this.audioContext;
    } catch {
      return null;
    }
  }

  private playHitSound(type: 'hit' | 'hurt'): void {
    const audioContext = this.ensureAudioContext();
    if (!audioContext) return;

    if (audioContext.state === 'suspended') {
      audioContext.resume().catch(() => undefined);
    }

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();

    oscillator.type = type === 'hit' ? 'triangle' : 'square';
    oscillator.frequency.setValueAtTime(type === 'hit' ? 1200 : 220, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(type === 'hit' ? 880 : 140, audioContext.currentTime + 0.07);

    gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(type === 'hit' ? 0.04 : 0.06, audioContext.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.08);

    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.09);
  }

  private drawAimLaser(): void {
    this.aimLaserGraphics.clear();

    const localPlayer = this.localPlayerState;
    if (!localPlayer || !this.mapData) {
      return;
    }

    const localSprite = this.players.get(localPlayer.id);
    if (!localSprite) {
      return;
    }

    const pointerWorld = this.cameras.main.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y);
    const dx = pointerWorld.x - localSprite.x;
    const dy = pointerWorld.y - localSprite.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const dirX = dx / len;
    const dirY = dy / len;

    const laserStartOffset = localPlayer.currentWeapon === WeaponType.SPEAR
      ? PLAYER_SIZE / 2
      : PLAYER_SIZE / 2 + 6;
    const startX = localSprite.x + dirX * laserStartOffset;
    const startY = localSprite.y + dirY * laserStartOffset;

    const weaponRange = localPlayer.currentWeapon === WeaponType.SPEAR
      ? WEAPON_STATS[WeaponType.SPEAR].range
      : localPlayer.currentWeapon === WeaponType.PISTOL
        ? WEAPON_STATS[WeaponType.PISTOL].bulletRange
        : WEAPON_STATS[WeaponType.M14].bulletRange;

    let endX = startX;
    let endY = startY;
    let traveled = 0;
    const step = 8;

    while (traveled < weaponRange) {
      const sampleX = startX + dirX * traveled;
      const sampleY = startY + dirY * traveled;

      if (this.isLaserBlocked(sampleX, sampleY)) {
        break;
      }

      endX = sampleX;
      endY = sampleY;
      traveled += step;
    }

    let onEnemy = false;
    for (const player of this.latestState?.players ?? []) {
      if (player.id === localPlayer.id || player.health <= 0) {
        continue;
      }

      const segDx = endX - startX;
      const segDy = endY - startY;
      const segLenSq = segDx * segDx + segDy * segDy;
      if (segLenSq <= 0.0001) {
        continue;
      }

      const t = Math.max(0, Math.min(1, ((player.x - startX) * segDx + (player.y - startY) * segDy) / segLenSq));
      const projX = startX + segDx * t;
      const projY = startY + segDy * t;
      const ddx = player.x - projX;
      const ddy = player.y - projY;
      const distance = Math.sqrt(ddx * ddx + ddy * ddy);
      if (distance <= PLAYER_SIZE * 0.55) {
        onEnemy = true;
        break;
      }
    }

    this.aimLaserGraphics.lineStyle(1.5, onEnemy ? 0xff4d4d : 0xffffff, 0.55);
    this.aimLaserGraphics.lineBetween(startX, startY, endX, endY);
  }

  private isLaserBlocked(pixelX: number, pixelY: number): boolean {
    if (!this.mapData) return false;

    const tileX = Math.floor(pixelX / TILE_SIZE);
    const tileY = Math.floor(pixelY / TILE_SIZE);

    if (tileX < 0 || tileY < 0 || tileX >= this.mapData.width || tileY >= this.mapData.height) {
      return true;
    }

    if (this.mapData.tiles[tileY][tileX] === TerrainType.ROCK) {
      return true;
    }

    for (const wall of this.latestState?.walls ?? []) {
      if (wall.tileX === tileX && wall.tileY === tileY) {
        return true;
      }
    }

    return false;
  }

  private kickCrosshair(amount: number): void {
    this.crosshairTargetSpread = Math.min(24, this.crosshairTargetSpread + amount);
  }

  private drawCrosshair(deltaTime: number): void {
    const pointer = this.input.activePointer;
    this.crosshairTargetSpread = Phaser.Math.Linear(this.crosshairTargetSpread, 8, Math.min(1, deltaTime * 8));
    this.crosshairSpread = Phaser.Math.Linear(this.crosshairSpread, this.crosshairTargetSpread, Math.min(1, deltaTime * 18));
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - deltaTime);

    const spread = this.crosshairSpread;
    const x = pointer.x;
    const y = pointer.y;

    this.crosshairGraphics.clear();
    this.crosshairGraphics.lineStyle(2, 0xffffff, 0.95);
    this.crosshairGraphics.lineBetween(x - spread - 8, y, x - spread, y);
    this.crosshairGraphics.lineBetween(x + spread, y, x + spread + 8, y);
    this.crosshairGraphics.lineBetween(x, y - spread - 8, x, y - spread);
    this.crosshairGraphics.lineBetween(x, y + spread, x, y + spread + 8);
    this.crosshairGraphics.fillStyle(0xffffff, 0.9);
    this.crosshairGraphics.fillCircle(x, y, 1.5);

    if (this.localPlayerState && this.localPlayerState.weaponState.isReloading) {
      const progress = this.localPlayerState.weaponState.reloadProgress;
      this.crosshairGraphics.lineStyle(2, 0x00ccff, 0.9);
      this.crosshairGraphics.beginPath();
      this.crosshairGraphics.arc(x, y, spread + 11, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      this.crosshairGraphics.strokePath();
    }

    if (this.hitMarkerTimer > 0) {
      const alpha = Math.min(1, this.hitMarkerTimer / 0.16);
      const markerGap = 12;
      const markerSize = 8;
      this.crosshairGraphics.lineStyle(2.5, 0xffffff, alpha);
      this.crosshairGraphics.lineBetween(x - markerGap, y - markerGap, x - markerGap - markerSize, y - markerGap - markerSize);
      this.crosshairGraphics.lineBetween(x + markerGap, y - markerGap, x + markerGap + markerSize, y - markerGap - markerSize);
      this.crosshairGraphics.lineBetween(x - markerGap, y + markerGap, x - markerGap - markerSize, y + markerGap + markerSize);
      this.crosshairGraphics.lineBetween(x + markerGap, y + markerGap, x + markerGap + markerSize, y + markerGap + markerSize);
    }
  }

  private tryPlaceBuild(): void {
    if (!this.buildMode) {
      return;
    }

    const candidate = this.getBuildPlacementCandidate();
    if (!candidate || !candidate.valid) {
      return;
    }

    this.pendingBuildPlacement = {
      wallType: this.buildMode,
      tileX: candidate.tileX,
      tileY: candidate.tileY,
    };
  }

  private setBuildMode(wallType: WallType | null): void {
    this.buildMode = wallType;
    this.isBuildDragActive = false;
    if (wallType !== null) {
      this.isAttacking = false;
    }
    this.clearBuildPreview();
  }

  private clearBuildPreview(): void {
    if (!this.buildPreview) {
      return;
    }

    this.buildPreview.destroy();
    this.buildPreview = null;
  }

  private getBuildPlacementCandidate(): { tileX: number; tileY: number; valid: boolean } | null {
    if (!this.buildMode || !this.mapData) {
      return null;
    }

    const worldPoint = this.cameras.main.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y);
    const tileX = Math.floor(worldPoint.x / TILE_SIZE);
    const tileY = Math.floor(worldPoint.y / TILE_SIZE);

    const inBounds =
      tileX >= 0 &&
      tileY >= 0 &&
      tileX < this.mapData.width &&
      tileY < this.mapData.height;

    let valid = false;
    if (inBounds) {
      const terrain = this.mapData.tiles[tileY][tileX];
      const onBuildableSurface = terrain === TerrainType.GRASS || terrain === TerrainType.BUSH;
      const blockedByWall = (this.latestState?.walls ?? []).some((wall) => wall.tileX === tileX && wall.tileY === tileY);
      const localState = this.localPlayerState;
      const notOverlappingPlayer = !localState || !this.doesTileOverlapPlayerBounds(tileX, tileY, localState.x, localState.y);
      const canAfford = !!localState &&
        Object.entries(WALL_STATS[this.buildMode].cost).every(
          ([resource, amount]) => localState.resources[resource as ResourceType] >= amount
        );
      valid = onBuildableSurface && !blockedByWall && canAfford && notOverlappingPlayer;
    }

    return { tileX, tileY, valid };
  }

  private doesTileOverlapPlayerBounds(tileX: number, tileY: number, playerX: number, playerY: number): boolean {
    const halfSize = PLAYER_SIZE / 2;
    const playerMinX = playerX - halfSize;
    const playerMaxX = playerX + halfSize;
    const playerMinY = playerY - halfSize;
    const playerMaxY = playerY + halfSize;

    const wallMinX = tileX * TILE_SIZE;
    const wallMaxX = wallMinX + TILE_SIZE;
    const wallMinY = tileY * TILE_SIZE;
    const wallMaxY = wallMinY + TILE_SIZE;

    return (
      playerMinX < wallMaxX &&
      playerMaxX > wallMinX &&
      playerMinY < wallMaxY &&
      playerMaxY > wallMinY
    );
  }

  public update(_time: number, delta: number): void {
    const dt = delta / 1000;
    if (this.localPlayerId && this.networkManager.isConnected()) this.processInput(dt);
    for (const b of this.bullets.values()) b.update(dt);
    for (const s of this.players.values()) if (!s.isLocalPlayer) s.interpolate(dt);
    this.updateBuildPreview();
    this.drawAimLaser();
    this.drawCrosshair(dt);
    this.applyEntityCulling();
    this.updateBushStealthVisuals();

    this.minimapRefreshCooldown -= dt;
    if (this.minimapRefreshCooldown <= 0) {
      this.minimapRefreshCooldown = 0.12;
      this.drawMinimap();
    }

    if (this.mapData) this.renderMap();
  }

  private applyEntityCulling(): void {
    const view = this.cameras.main.worldView;
    const margin = 220;
    const minX = view.x - margin;
    const minY = view.y - margin;
    const maxX = view.x + view.width + margin;
    const maxY = view.y + view.height + margin;

    const inView = (x: number, y: number): boolean => x >= minX && x <= maxX && y >= minY && y <= maxY;

    for (const player of this.players.values()) {
      if (player.playerId === this.localPlayerId) {
        player.setVisible(true);
      } else {
        player.setVisible(inView(player.x, player.y));
      }
    }

    for (const bullet of this.bullets.values()) {
      bullet.setVisible(inView(bullet.x, bullet.y));
    }

    for (const loot of this.lootItems.values()) {
      loot.setVisible(inView(loot.x, loot.y));
    }

    for (const node of this.resourceNodes.values()) {
      node.setVisible(inView(node.x, node.y));
    }

    for (const wall of this.walls.values()) {
      wall.setVisible(inView(wall.x, wall.y));
    }
  }

  private isWorldPositionInBush(x: number, y: number): boolean {
    if (!this.mapData) {
      return false;
    }

    const tileX = Math.floor(x / TILE_SIZE);
    const tileY = Math.floor(y / TILE_SIZE);

    if (tileX < 0 || tileY < 0 || tileX >= this.mapData.width || tileY >= this.mapData.height) {
      return false;
    }

    return this.mapData.tiles[tileY][tileX] === TerrainType.BUSH;
  }

  private updateBushStealthVisuals(): void {
    if (!this.latestState || !this.localPlayerId) {
      return;
    }

    const localPlayerState = this.latestState.players.find((player) => player.id === this.localPlayerId);
    const localInBush = !!localPlayerState && this.isWorldPositionInBush(localPlayerState.x, localPlayerState.y);

    for (const playerState of this.latestState.players) {
      const sprite = this.players.get(playerState.id);
      if (!sprite || playerState.id === this.localPlayerId) {
        continue;
      }

      if (playerState.health <= 0) {
        continue;
      }

      const inBush = this.isWorldPositionInBush(playerState.x, playerState.y);
      if (inBush && !localInBush) {
        // Enemies outside bushes should not see hidden players at all.
        sprite.setAlpha(0);
        continue;
      }

      if (this.tweens.isTweening(sprite)) {
        continue;
      }

      if (inBush) {
        sprite.setAlpha(0.45);
      } else {
        sprite.setAlpha(1);
      }
    }
  }

  private updateBuildPreview(): void {
    if (!this.buildMode) {
      this.clearBuildPreview();
      return;
    }

    const candidate = this.getBuildPlacementCandidate();
    if (!candidate) {
      this.clearBuildPreview();
      return;
    }

    if (!this.buildPreview) {
      this.buildPreview = this.add.rectangle(0, 0, TILE_SIZE - 2, TILE_SIZE - 2, WALL_STATS[this.buildMode].color, 0.28).setStrokeStyle(2, 0xffffff, 0.95).setDepth(500);
      this.ignoreFromUiCamera(this.buildPreview);
    }

    this.buildPreview.setPosition(candidate.tileX * TILE_SIZE + TILE_SIZE / 2, candidate.tileY * TILE_SIZE + TILE_SIZE / 2);
    if (candidate.valid) {
      this.buildPreview.setFillStyle(WALL_STATS[this.buildMode].color, 0.28);
      this.buildPreview.setStrokeStyle(2, 0xffffff, 0.95);
    } else {
      this.buildPreview.setFillStyle(0xff3b30, 0.25);
      this.buildPreview.setStrokeStyle(2, 0xff4d4d, 0.95);
    }
  }

  private processInput(dt: number): void {
    const up = this.wasd.W.isDown || this.cursors.up.isDown;
    const down = this.wasd.S.isDown || this.cursors.down.isDown;
    const left = this.wasd.A.isDown || this.cursors.left.isDown;
    const right = this.wasd.D.isDown || this.cursors.right.isDown;

    const lp = this.players.get(this.localPlayerId!);
    let rotation = 0;
    if (lp) { const wp = this.cameras.main.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y); rotation = Math.atan2(wp.y - lp.y, wp.x - lp.x); lp.setAimRotation(rotation); }

    let sw: WeaponType | null = null;
    if (Phaser.Input.Keyboard.JustDown(this.weapon1Key)) { sw = WeaponType.SPEAR; this.setBuildMode(null); }
    else if (Phaser.Input.Keyboard.JustDown(this.weapon2Key)) { sw = WeaponType.PISTOL; this.setBuildMode(null); }
    else if (Phaser.Input.Keyboard.JustDown(this.weapon3Key)) { sw = WeaponType.M14; this.setBuildMode(null); }

    let heal: MedType | null = null;
    if (Phaser.Input.Keyboard.JustDown(this.healKey1)) heal = MedType.SMALL;
    else if (Phaser.Input.Keyboard.JustDown(this.healKey2)) heal = MedType.BIG;

    if (Phaser.Input.Keyboard.JustDown(this.buildKey1)) { this.setBuildMode(this.buildMode === WallType.WEAK ? null : WallType.WEAK); }
    else if (Phaser.Input.Keyboard.JustDown(this.buildKey2)) { this.setBuildMode(this.buildMode === WallType.STRONG ? null : WallType.STRONG); }

    let build: WallType | null = null, btx: number | undefined, bty: number | undefined;
    if (this.pendingBuildPlacement) {
      build = this.pendingBuildPlacement.wallType;
      btx = this.pendingBuildPlacement.tileX;
      bty = this.pendingBuildPlacement.tileY;
      this.pendingBuildPlacement = null;
    }

    const reload = Phaser.Input.Keyboard.JustDown(this.reloadKey);
    const hasMove = up || down || left || right;
    const hasCombat = this.isAttacking || reload || sw !== null || heal !== null || build !== null;
    const rotationChanged = this.lastSentRotation === null || this.getAngleDelta(rotation, this.lastSentRotation) > 0.02;

    if (hasMove || hasCombat || rotationChanged || this.lastInputTime > 0) {
      const input: PlayerInput = {
        sequenceNumber: ++this.inputSequenceNumber,
        clientTimestamp: Date.now(),
        up,
        down,
        left,
        right,
        deltaTime: dt,
        rotation,
        attack: this.isAttacking && !this.buildMode,
        reload,
        switchWeapon: sw,
        heal,
        cancelHeal: false,
        build,
        buildTileX: btx,
        buildTileY: bty,
        evolutionChoice: null,
      };
      this.networkManager.sendInput(input);
      this.lastSentRotation = rotation;
      if (lp) { lp.applyInput({ up, down, left, right }, dt); lp.addPendingInput(input.sequenceNumber, { up, down, left, right }, dt); if (this.isAttacking && !this.buildMode && sw === null) lp.playMeleeSwing(); }
      this.lastInputTime = hasMove || hasCombat || rotationChanged ? Date.now() : 0;
    }
  }

  private getAngleDelta(a: number, b: number): number {
    let diff = a - b;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff);
  }
}
