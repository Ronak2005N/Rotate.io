import Phaser from 'phaser';
import {
  ResourceNodeState,
  ResourceType,
  RESOURCE_NODE_STATS,
} from '../../../shared';

export class ResourceNodeSprite extends Phaser.GameObjects.Container {
  public nodeId: string;
  private nodeGraphics: Phaser.GameObjects.Graphics;
  private treeSprite: Phaser.GameObjects.Sprite;
  private treeShadow: Phaser.GameObjects.Ellipse;
  private stoneSprite: Phaser.GameObjects.Sprite;
  private treeScale: number;
  private stoneScale: number;
  private resourceType: ResourceType;
  private depleted: boolean = false;

  constructor(scene: Phaser.Scene, state: ResourceNodeState) {
    super(scene, state.x, state.y);

    this.nodeId = state.id;
    this.resourceType = state.resourceType;
    this.depleted = state.depleted;

    this.treeShadow = scene.add.ellipse(0, 15, 30, 12, 0x000000, 0.22);
    this.treeShadow.setVisible(false);
    this.add(this.treeShadow);

    this.nodeGraphics = scene.add.graphics();
    this.add(this.nodeGraphics);

    this.treeSprite = scene.add.sprite(0, 0, 'tree');
    this.treeSprite.setOrigin(0.5, 0.72);
    this.treeScale = this.computeTreeScale(state.id, this.treeSprite.height);
    this.treeSprite.setScale(this.treeScale);
    this.treeSprite.setVisible(false);
    this.add(this.treeSprite);

    this.stoneSprite = scene.add.sprite(0, 0, 'stoneNode');
    this.stoneSprite.setOrigin(0.5, 0.62);
    this.stoneScale = this.computeStoneScale(this.stoneSprite.height);
    this.stoneSprite.setScale(this.stoneScale);
    this.stoneSprite.setVisible(false);
    this.add(this.stoneSprite);

    this.drawNode();

    scene.add.existing(this);
    this.setDepth(5);
  }

  private computeTreeScale(seed: string, textureHeight: number): number {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) | 0;
    }
    const normalized = Math.abs(hash % 1000) / 1000;
    const targetHeight = 88 + normalized * 28;
    return targetHeight / Math.max(1, textureHeight);
  }

  private computeStoneScale(textureHeight: number): number {
    const targetHeight = 38;
    return targetHeight / Math.max(1, textureHeight);
  }

  private drawNode(): void {
    this.nodeGraphics.clear();

    if (this.depleted) {
      this.alpha = 0.3;
      return;
    }

    this.alpha = 1;
    const stats = RESOURCE_NODE_STATS[this.resourceType];
    const color = stats.color;
    this.treeSprite.setVisible(false);
    this.treeShadow.setVisible(false);
    this.stoneSprite.setVisible(false);

    switch (this.resourceType) {
      case ResourceType.WOOD:
        this.drawTree();
        break;
      case ResourceType.STONE:
        this.drawStone();
        break;
      case ResourceType.METAL:
        this.drawMetal(color);
        break;
    }
  }

  private drawTree(): void {
    this.nodeGraphics.clear();
    this.treeSprite.setVisible(true);
    this.treeShadow.setVisible(true);
    this.treeSprite.setScale(this.treeScale);
  }

  private drawStone(): void {
    this.nodeGraphics.clear();
    this.stoneSprite.setVisible(true);
    this.stoneSprite.setScale(this.stoneScale);
  }

  private drawMetal(color: number): void {
    // Metal ore with shine
    this.nodeGraphics.fillStyle(0x505050);
    this.nodeGraphics.fillRect(-12, -8, 24, 16);

    // Metal veins
    this.nodeGraphics.fillStyle(color);
    this.nodeGraphics.fillRect(-8, -5, 6, 4);
    this.nodeGraphics.fillRect(2, -3, 8, 5);
    this.nodeGraphics.fillRect(-5, 2, 10, 4);

    // Shine effect
    this.nodeGraphics.fillStyle(0xffffff, 0.3);
    this.nodeGraphics.fillRect(-10, -6, 4, 2);

    this.nodeGraphics.lineStyle(1, 0x000000, 0.5);
    this.nodeGraphics.strokeRect(-12, -8, 24, 16);
  }

  public updateFromState(state: ResourceNodeState): void {
    this.setPosition(state.x, state.y);

    const typeChanged = this.resourceType !== state.resourceType;
    const depletedChanged = this.depleted !== state.depleted;

    this.resourceType = state.resourceType;
    if (typeChanged || depletedChanged) {
      this.depleted = state.depleted;
      this.drawNode();
    }
  }

  public setDepleted(depleted: boolean): void {
    if (this.depleted !== depleted) {
      this.depleted = depleted;
      this.drawNode();
    }
  }

  public playCollectEffect(): void {
    // Create floating text
    const stats = RESOURCE_NODE_STATS[this.resourceType];
    const text = this.scene.add.text(this.x, this.y - 20, `+${stats.amount} ${stats.name}`, {
      fontSize: '12px',
      color: '#ffff00',
      stroke: '#000000',
      strokeThickness: 2,
    });
    text.setOrigin(0.5);

    this.scene.tweens.add({
      targets: text,
      y: text.y - 30,
      alpha: 0,
      duration: 1000,
      onComplete: () => text.destroy(),
    });
  }
}
