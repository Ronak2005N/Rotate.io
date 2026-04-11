import {
  TerrainType,
  MapData,
  TILE_SIZE,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  TERRAIN_SPEED_MULTIPLIER,
} from '../../../shared';

export class WorldMap {
  public readonly width: number = WORLD_WIDTH;
  public readonly height: number = WORLD_HEIGHT;
  public readonly tileSize: number = TILE_SIZE;
  public readonly tiles: TerrainType[][];

  constructor() {
    this.tiles = this.generateMap();
  }

  private generateMap(): TerrainType[][] {
    const tiles: TerrainType[][] = [];

    // Simple procedural generation using noise-like patterns
    for (let y = 0; y < this.height; y++) {
      tiles[y] = [];
      for (let x = 0; x < this.width; x++) {
        tiles[y][x] = this.generateTile(x, y);
      }
    }

    // Ensure spawn area (center) is always grass
    const centerX = Math.floor(this.width / 2);
    const centerY = Math.floor(this.height / 2);
    const spawnRadius = 5;

    this.addBushGardens(tiles, centerX, centerY, spawnRadius + 2);

    for (let dy = -spawnRadius; dy <= spawnRadius; dy++) {
      for (let dx = -spawnRadius; dx <= spawnRadius; dx++) {
        const tx = centerX + dx;
        const ty = centerY + dy;
        if (tx >= 0 && tx < this.width && ty >= 0 && ty < this.height) {
          tiles[ty][tx] = TerrainType.GRASS;
        }
      }
    }

    return tiles;
  }

  private addBushGardens(
    tiles: TerrainType[][],
    centerX: number,
    centerY: number,
    protectedRadius: number
  ): void {
    const gardenCount = Math.max(16, Math.floor((this.width * this.height) / 650));
    const protectedRadiusSq = protectedRadius * protectedRadius;

    for (let i = 0; i < gardenCount; i++) {
      const radius = this.randomInt(2, 4);
      const cx = this.randomInt(radius + 1, this.width - radius - 2);
      const cy = this.randomInt(radius + 1, this.height - radius - 2);

      const dxCenter = cx - centerX;
      const dyCenter = cy - centerY;
      if (dxCenter * dxCenter + dyCenter * dyCenter < protectedRadiusSq) {
        continue;
      }

      for (let y = cy - radius; y <= cy + radius; y++) {
        if (y < 0 || y >= this.height) continue;

        for (let x = cx - radius; x <= cx + radius; x++) {
          if (x < 0 || x >= this.width) continue;
          if (tiles[y][x] !== TerrainType.GRASS) continue;

          const nx = (x - cx) / Math.max(1, radius);
          const ny = (y - cy) / Math.max(1, radius);
          const distanceSq = nx * nx + ny * ny;
          const edgeNoise = Math.random() * 0.35;

          if (distanceSq <= 1 + edgeNoise) {
            tiles[y][x] = TerrainType.BUSH;
          }
        }
      }
    }
  }

  private randomInt(min: number, max: number): number {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  private generateTile(x: number, y: number): TerrainType {
    // Simple pseudo-random terrain generation
    const noise = this.simpleNoise(x, y);

    if (noise < 0.15) {
      return TerrainType.WATER;
    } else if (noise < 0.25) {
      return TerrainType.ROCK;
    }
    return TerrainType.GRASS;
  }

  private simpleNoise(x: number, y: number): number {
    // Simple hash-based noise function
    const seed = 12345;
    let hash = seed;
    hash = ((hash << 5) - hash) + x;
    hash = ((hash << 5) - hash) + y;
    hash = hash & hash; // Convert to 32-bit integer

    // Create multiple octaves of noise
    const n1 = this.hash2d(x * 0.1, y * 0.1, seed);
    const n2 = this.hash2d(x * 0.05, y * 0.05, seed + 1) * 0.5;
    const n3 = this.hash2d(x * 0.02, y * 0.02, seed + 2) * 0.25;

    return (n1 + n2 + n3) / 1.75;
  }

  private hash2d(x: number, y: number, seed: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;

    const a = this.hashInt(ix, iy, seed);
    const b = this.hashInt(ix + 1, iy, seed);
    const c = this.hashInt(ix, iy + 1, seed);
    const d = this.hashInt(ix + 1, iy + 1, seed);

    // Bilinear interpolation
    const ab = a + fx * (b - a);
    const cd = c + fx * (d - c);
    return ab + fy * (cd - ab);
  }

  private hashInt(x: number, y: number, seed: number): number {
    let h = seed + x * 374761393 + y * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    h = h ^ (h >> 16);
    return (h & 0x7fffffff) / 0x7fffffff;
  }

  public getTileAt(pixelX: number, pixelY: number): TerrainType {
    const tileX = Math.floor(pixelX / this.tileSize);
    const tileY = Math.floor(pixelY / this.tileSize);

    if (tileX < 0 || tileX >= this.width || tileY < 0 || tileY >= this.height) {
      return TerrainType.ROCK; // Out of bounds is treated as rock
    }

    return this.tiles[tileY][tileX];
  }

  public isWalkableAt(pixelX: number, pixelY: number): boolean {
    const terrain = this.getTileAt(pixelX, pixelY);
    return terrain !== TerrainType.ROCK;
  }

  public getSpeedMultiplierAt(pixelX: number, pixelY: number): number {
    const terrain = this.getTileAt(pixelX, pixelY);

    switch (terrain) {
      case TerrainType.GRASS:
        return TERRAIN_SPEED_MULTIPLIER.GRASS;
      case TerrainType.WATER:
        return TERRAIN_SPEED_MULTIPLIER.WATER;
      case TerrainType.BUSH:
        return TERRAIN_SPEED_MULTIPLIER.BUSH;
      case TerrainType.ROCK:
        return TERRAIN_SPEED_MULTIPLIER.ROCK;
      default:
        return 1.0;
    }
  }

  public toMapData(): MapData {
    return {
      width: this.width,
      height: this.height,
      tileSize: this.tileSize,
      tiles: this.tiles,
    };
  }

  public findSpawnPosition(): { x: number; y: number } {
    // Find a valid spawn position near the center
    const centerX = (this.width * this.tileSize) / 2;
    const centerY = (this.height * this.tileSize) / 2;

    // Add some randomness to spawn position
    const offsetX = (Math.random() - 0.5) * 200;
    const offsetY = (Math.random() - 0.5) * 200;

    return {
      x: centerX + offsetX,
      y: centerY + offsetY,
    };
  }
}
