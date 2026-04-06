import {
  ResourceNodeState,
  ResourceType,
  RESOURCE_NODE_STATS,
} from '../../../shared';

export class ResourceNode {
  public id: string;
  public x: number;
  public y: number;
  public resourceType: ResourceType;
  public amount: number;
  public maxAmount: number;
  public depleted: boolean = false;
  public respawnTimer: number = 0;

  private static nodeIdCounter: number = 0;

  constructor(x: number, y: number, resourceType: ResourceType) {
    this.id = `resource_${++ResourceNode.nodeIdCounter}`;
    this.x = x;
    this.y = y;
    this.resourceType = resourceType;

    const stats = RESOURCE_NODE_STATS[resourceType];
    this.amount = stats.amount;
    this.maxAmount = stats.amount;
  }

  public collect(collectAmount: number): number {
    const collected = Math.min(this.amount, collectAmount);
    this.amount -= collected;

    if (this.amount <= 0) {
      this.depleted = true;
      this.respawnTimer = RESOURCE_NODE_STATS[this.resourceType].respawnTime;
    }

    return collected;
  }

  public update(deltaTime: number): boolean {
    if (this.depleted && this.respawnTimer > 0) {
      this.respawnTimer -= deltaTime;

      if (this.respawnTimer <= 0) {
        this.respawn();
        return true; // Signal that node respawned
      }
    }
    return false;
  }

  public respawn(): void {
    this.depleted = false;
    this.amount = this.maxAmount;
    this.respawnTimer = 0;
  }

  public toState(): ResourceNodeState {
    return {
      id: this.id,
      x: this.x,
      y: this.y,
      resourceType: this.resourceType,
      amount: this.amount,
      depleted: this.depleted,
    };
  }
}
