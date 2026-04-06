import Phaser from 'phaser';
import {
  ResourceNodeState,
  ResourceType,
  RESOURCE_NODE_STATS,
} from '../../../shared';

export class ResourceNodeSprite extends Phaser.GameObjects.Container {
  public nodeId: string;
  private nodeGraphics: Phaser.GameObjects.Graphics;
  private resourceType: ResourceType;
  private depleted: boolean = false;

  constructor(scene: Phaser.Scene, state: ResourceNodeState) {
    super(scene, state.x, state.y);

    this.nodeId = state.id;
    this.resourceType = state.resourceType;
    this.depleted = state.depleted;

    this.nodeGraphics = scene.add.graphics();
    this.add(this.nodeGraphics);

    this.drawNode();

    scene.add.existing(this);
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

    switch (this.resourceType) {
      case ResourceType.WOOD:
        this.drawTree(color);
        break;
      case ResourceType.STONE:
        this.drawRock(color);
        break;
      case ResourceType.METAL:
        this.drawMetal(color);
        break;
    }
  }

  private drawTree(color: number): void {
    // Trunk
    this.nodeGraphics.fillStyle(color);
    this.nodeGraphics.fillRect(-5, 0, 10, 15);

    // Foliage
    this.nodeGraphics.fillStyle(0x228b22);
    this.nodeGraphics.fillCircle(0, -10, 15);
    this.nodeGraphics.fillCircle(-8, -5, 10);
    this.nodeGraphics.fillCircle(8, -5, 10);

    // Outline
    this.nodeGraphics.lineStyle(1, 0x000000, 0.5);
    this.nodeGraphics.strokeCircle(0, -10, 15);
  }

  private drawRock(color: number): void {
    // Main rock
    this.nodeGraphics.fillStyle(color);
    this.nodeGraphics.beginPath();
    this.nodeGraphics.moveTo(-15, 5);
    this.nodeGraphics.lineTo(-10, -10);
    this.nodeGraphics.lineTo(5, -12);
    this.nodeGraphics.lineTo(15, -5);
    this.nodeGraphics.lineTo(12, 8);
    this.nodeGraphics.lineTo(-5, 10);
    this.nodeGraphics.closePath();
    this.nodeGraphics.fillPath();

    // Darker accent
    this.nodeGraphics.fillStyle(0x606060);
    this.nodeGraphics.beginPath();
    this.nodeGraphics.moveTo(-5, -8);
    this.nodeGraphics.lineTo(8, -6);
    this.nodeGraphics.lineTo(5, 2);
    this.nodeGraphics.lineTo(-3, 0);
    this.nodeGraphics.closePath();
    this.nodeGraphics.fillPath();

    this.nodeGraphics.lineStyle(1, 0x000000, 0.5);
    this.nodeGraphics.strokePath();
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
    this.resourceType = state.resourceType;
    if (this.depleted !== state.depleted) {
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
