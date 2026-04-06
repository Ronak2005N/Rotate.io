import {
  LootItemState,
  LootType,
  WeaponType,
  MedType,
  Rarity,
} from '../../../shared';

export class LootItem {
  public id: string;
  public x: number;
  public y: number;
  public lootType: LootType;
  public weaponType?: WeaponType;
  public rarity?: Rarity;
  public medType?: MedType;

  private static lootIdCounter: number = 0;

  constructor(
    x: number,
    y: number,
    lootType: LootType,
    options: {
      weaponType?: WeaponType;
      rarity?: Rarity;
      medType?: MedType;
    } = {}
  ) {
    this.id = `loot_${++LootItem.lootIdCounter}`;
    this.x = x;
    this.y = y;
    this.lootType = lootType;
    this.weaponType = options.weaponType;
    this.rarity = options.rarity;
    this.medType = options.medType;
  }

  public static createWeapon(
    x: number,
    y: number,
    weaponType: WeaponType,
    rarity: Rarity
  ): LootItem {
    return new LootItem(x, y, LootType.WEAPON, { weaponType, rarity });
  }

  public static createMed(x: number, y: number, medType: MedType): LootItem {
    return new LootItem(x, y, LootType.MED, { medType });
  }

  public toState(): LootItemState {
    return {
      id: this.id,
      x: this.x,
      y: this.y,
      lootType: this.lootType,
      weaponType: this.weaponType,
      rarity: this.rarity,
      medType: this.medType,
    };
  }
}
