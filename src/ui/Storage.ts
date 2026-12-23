import {
  ALLOY_OPTIONS,
  AVATAR_OPTIONS,
  CAR_STYLES,
  CAREER_LEVELS,
  MAX_UPGRADE_LEVEL,
  UPGRADE_COSTS,
  type AlloyStyleId,
  type CarPaint,
  type CarStyle,
  type FriendEntry,
  type GameMode,
  type PlayerProfile,
  type SaveData,
  type UpgradeKey,
  type UpgradeLevels,
} from '../types';

const STORAGE_KEY = 'neon_overdrive_save_v3';
const LEGACY_KEYS = ['neon_overdrive_save_v2', 'neon_overdrive_save_v1'];

export function generatePlayerId(): string {
  const num = 1000 + Math.floor(Math.random() * 9000);
  return `NEO-${num}`;
}

export function normalizePlayerId(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (/^\d{4}$/.test(cleaned)) {
    return `NEO-${cleaned}`;
  }
  if (/^NEO-\d{4}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^NEO\d{4}$/.test(cleaned)) {
    return `NEO-${cleaned.slice(3)}`;
  }
  return null;
}

const DEFAULT_UPGRADES: UpgradeLevels = {
  nitro: 1,
  tyres: 1,
  engine: 1,
};

function createDefaultSave(): SaveData {
  return {
    highScore: 0,
    coins: 0,
    selectedCarId: CAR_STYLES[0].id,
    unlockedCarIds: [CAR_STYLES[0].id],
    selectedAlloyId: ALLOY_OPTIONS[0].id,
    unlockedAlloyIds: [ALLOY_OPTIONS[0].id],
    highestUnlockedLevel: 1,
    completedLevelIds: [],
    selectedLevelId: 1,
    selectedMode: 'career',
    muted: false,
    profile: {
      playerId: generatePlayerId(),
      name: 'RACER',
      avatarId: AVATAR_OPTIONS[0].id,
      totalRuns: 0,
      totalNearMisses: 0,
      totalCoinsCollected: 0,
    },
    friends: [],
    upgrades: { ...DEFAULT_UPGRADES },
    carPaints: {},
  };
}

export function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function getDefaultPaintForCar(car: CarStyle): CarPaint {
  return {
    primary: car.bodyPrimary,
    secondary: car.bodySecondary,
    accent: car.accentGlow,
    gradientAngle: 135,
  };
}

export class Storage {
  private data: SaveData;

  constructor() {
    this.data = this.load();
  }

  getData(): SaveData {
    return this.data;
  }

  addCoins(amount: number): number {
    const safeAmount = Math.max(0, Math.floor(amount));
    if (safeAmount === 0) return this.data.coins;
    this.data.coins += safeAmount;
    this.data.profile.totalCoinsCollected += safeAmount;
    this.save();
    return this.data.coins;
  }

  recordRunStats(score: number, nearMisses: number): { isNewBest: boolean; highScore: number } {
    const isNewBest = score > this.data.highScore;
    if (isNewBest) {
      this.data.highScore = score;
    }
    this.data.profile.totalRuns += 1;
    this.data.profile.totalNearMisses += Math.max(0, nearMisses);
    this.save();
    return { isNewBest, highScore: this.data.highScore };
  }

  completeLevel(levelId: number, rewardCoins: number): void {
    if (!this.data.completedLevelIds.includes(levelId)) {
      this.data.completedLevelIds.push(levelId);
    }
    const maxLevel = CAREER_LEVELS.length;
    if (levelId >= this.data.highestUnlockedLevel && levelId < maxLevel) {
      this.data.highestUnlockedLevel = levelId + 1;
    }
    this.addCoins(rewardCoins);
    this.save();
  }

  setModeAndLevel(mode: GameMode, levelId?: number): void {
    this.data.selectedMode = mode;
    if (typeof levelId === 'number' && levelId >= 1 && levelId <= this.data.highestUnlockedLevel) {
      this.data.selectedLevelId = levelId;
    }
    this.save();
  }

  updateProfile(name: string, avatarId: string): void {
    const cleaned = name.trim().slice(0, 16) || 'RACER';
    const validAvatar = AVATAR_OPTIONS.some((a) => a.id === avatarId)
      ? avatarId
      : this.data.profile.avatarId;
    this.data.profile.name = cleaned;
    this.data.profile.avatarId = validAvatar;
    this.save();
  }

  addOrUpdateFriend(playerId: string, name: string, avatarId: string): FriendEntry | null {
    const norm = normalizePlayerId(playerId);
    if (!norm || norm === this.data.profile.playerId) return null;

    const existing = this.data.friends.find((f) => f.playerId === norm);
    const validAvatar = AVATAR_OPTIONS.some((a) => a.id === avatarId) ? avatarId : AVATAR_OPTIONS[0].id;
    const cleanName = name.trim().slice(0, 16) || norm;

    if (existing) {
      existing.name = cleanName;
      existing.avatarId = validAvatar;
      this.save();
      return existing;
    }

    const entry: FriendEntry = {
      playerId: norm,
      name: cleanName,
      avatarId: validAvatar,
      wins: 0,
      losses: 0,
      addedAt: Date.now(),
    };
    this.data.friends.unshift(entry);
    this.save();
    return entry;
  }

  removeFriend(playerId: string): void {
    this.data.friends = this.data.friends.filter((f) => f.playerId !== playerId);
    this.save();
  }

  recordFriendMatchResult(friendId: string, playerWon: boolean): void {
    const entry = this.data.friends.find((f) => f.playerId === friendId);
    if (!entry) return;
    if (playerWon) entry.wins += 1;
    else entry.losses += 1;
    this.save();
  }

  setMuted(muted: boolean): void {
    this.data.muted = muted;
    this.save();
  }

  isUnlocked(carId: string): boolean {
    return this.data.unlockedCarIds.includes(carId);
  }

  selectCar(carId: string): boolean {
    if (!this.isUnlocked(carId)) return false;
    this.data.selectedCarId = carId;
    this.save();
    return true;
  }

  unlockCar(carId: string): boolean {
    const style = CAR_STYLES.find((c) => c.id === carId);
    if (!style) return false;
    if (this.isUnlocked(carId)) {
      this.data.selectedCarId = carId;
      this.save();
      return true;
    }
    if (this.data.coins < style.cost) return false;

    this.data.coins -= style.cost;
    this.data.unlockedCarIds.push(carId);
    this.data.selectedCarId = carId;
    this.save();
    return true;
  }

  isAlloyUnlocked(alloyId: AlloyStyleId): boolean {
    return this.data.unlockedAlloyIds.includes(alloyId);
  }

  selectAlloy(alloyId: AlloyStyleId): boolean {
    if (!this.isAlloyUnlocked(alloyId)) return false;
    this.data.selectedAlloyId = alloyId;
    this.save();
    return true;
  }

  unlockAlloy(alloyId: AlloyStyleId): boolean {
    const alloy = ALLOY_OPTIONS.find((a) => a.id === alloyId);
    if (!alloy) return false;
    if (this.isAlloyUnlocked(alloyId)) {
      this.data.selectedAlloyId = alloyId;
      this.save();
      return true;
    }
    if (this.data.coins < alloy.cost) return false;

    this.data.coins -= alloy.cost;
    this.data.unlockedAlloyIds.push(alloyId);
    this.data.selectedAlloyId = alloyId;
    this.save();
    return true;
  }

  getCarPaint(carId: string): CarPaint {
    const style = CAR_STYLES.find((c) => c.id === carId) ?? CAR_STYLES[0];
    const custom = this.data.carPaints[carId];
    if (
      custom &&
      isValidHexColor(custom.primary) &&
      isValidHexColor(custom.secondary) &&
      isValidHexColor(custom.accent)
    ) {
      return { ...custom };
    }
    return getDefaultPaintForCar(style);
  }

  setCarPaint(carId: string, paint: CarPaint): void {
    if (
      !isValidHexColor(paint.primary) ||
      !isValidHexColor(paint.secondary) ||
      !isValidHexColor(paint.accent)
    ) {
      return;
    }
    this.data.carPaints[carId] = {
      primary: paint.primary.toLowerCase(),
      secondary: paint.secondary.toLowerCase(),
      accent: paint.accent.toLowerCase(),
      gradientAngle: Number.isFinite(paint.gradientAngle)
        ? ((paint.gradientAngle % 360) + 360) % 360
        : 135,
    };
    this.save();
  }

  resetCarPaint(carId: string): CarPaint {
    delete this.data.carPaints[carId];
    this.save();
    return this.getCarPaint(carId);
  }

  getUpgradeCost(key: UpgradeKey): number | null {
    const lvl = this.data.upgrades[key];
    if (lvl >= MAX_UPGRADE_LEVEL) return null;
    return UPGRADE_COSTS[lvl] ?? null;
  }

  buyUpgrade(key: UpgradeKey): boolean {
    const cost = this.getUpgradeCost(key);
    if (cost === null) return false;
    if (this.data.coins < cost) return false;

    this.data.coins -= cost;
    this.data.upgrades[key] = Math.min(MAX_UPGRADE_LEVEL, this.data.upgrades[key] + 1);
    this.save();
    return true;
  }

  private load(): SaveData {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        for (const key of LEGACY_KEYS) {
          raw = localStorage.getItem(key);
          if (raw) break;
        }
      }
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw) as Partial<SaveData>;

      const validCarIds = new Set(CAR_STYLES.map((c) => c.id));
      const unlocked = Array.isArray(parsed.unlockedCarIds)
        ? parsed.unlockedCarIds.filter((id): id is string => typeof id === 'string' && validCarIds.has(id))
        : [];
      if (!unlocked.includes(CAR_STYLES[0].id)) {
        unlocked.unshift(CAR_STYLES[0].id);
      }

      const selected =
        typeof parsed.selectedCarId === 'string' && unlocked.includes(parsed.selectedCarId)
          ? parsed.selectedCarId
          : CAR_STYLES[0].id;

      const validAlloyIds = new Set(ALLOY_OPTIONS.map((a) => a.id));
      const unlockedAlloys = Array.isArray(parsed.unlockedAlloyIds)
        ? parsed.unlockedAlloyIds.filter(
            (id): id is AlloyStyleId => typeof id === 'string' && validAlloyIds.has(id as AlloyStyleId)
          )
        : [];
      if (!unlockedAlloys.includes(ALLOY_OPTIONS[0].id)) {
        unlockedAlloys.unshift(ALLOY_OPTIONS[0].id);
      }
      const selectedAlloy: AlloyStyleId =
        typeof parsed.selectedAlloyId === 'string' && unlockedAlloys.includes(parsed.selectedAlloyId as AlloyStyleId)
          ? (parsed.selectedAlloyId as AlloyStyleId)
          : ALLOY_OPTIONS[0].id;

      const maxLevel = CAREER_LEVELS.length;
      const highestUnlockedLevel =
        typeof parsed.highestUnlockedLevel === 'number' && parsed.highestUnlockedLevel >= 1
          ? Math.min(maxLevel, Math.floor(parsed.highestUnlockedLevel))
          : 1;
      const completedLevelIds = Array.isArray(parsed.completedLevelIds)
        ? parsed.completedLevelIds.filter((id): id is number => typeof id === 'number' && id >= 1 && id <= maxLevel)
        : [];
      const selectedLevelId =
        typeof parsed.selectedLevelId === 'number' &&
        parsed.selectedLevelId >= 1 &&
        parsed.selectedLevelId <= highestUnlockedLevel
          ? Math.floor(parsed.selectedLevelId)
          : highestUnlockedLevel;
      const selectedMode: GameMode =
        parsed.selectedMode === 'endless'
          ? 'endless'
          : parsed.selectedMode === 'vs_ai'
            ? 'vs_ai'
            : parsed.selectedMode === 'vs_friend'
              ? 'vs_friend'
              : 'career';

      const parsedProfile = parsed.profile as Partial<PlayerProfile> | undefined;
      const validAvatarIds = new Set(AVATAR_OPTIONS.map((a) => a.id));
      const existingPid =
        typeof parsedProfile?.playerId === 'string' ? normalizePlayerId(parsedProfile.playerId) : null;
      const profile: PlayerProfile = {
        playerId: existingPid ?? generatePlayerId(),
        name:
          typeof parsedProfile?.name === 'string' && parsedProfile.name.trim().length > 0
            ? parsedProfile.name.trim().slice(0, 16)
            : 'RACER',
        avatarId:
          typeof parsedProfile?.avatarId === 'string' && validAvatarIds.has(parsedProfile.avatarId)
            ? parsedProfile.avatarId
            : AVATAR_OPTIONS[0].id,
        totalRuns:
          typeof parsedProfile?.totalRuns === 'number' && parsedProfile.totalRuns >= 0
            ? Math.floor(parsedProfile.totalRuns)
            : 0,
        totalNearMisses:
          typeof parsedProfile?.totalNearMisses === 'number' && parsedProfile.totalNearMisses >= 0
            ? Math.floor(parsedProfile.totalNearMisses)
            : 0,
        totalCoinsCollected:
          typeof parsedProfile?.totalCoinsCollected === 'number' && parsedProfile.totalCoinsCollected >= 0
            ? Math.floor(parsedProfile.totalCoinsCollected)
            : typeof parsed.coins === 'number' && parsed.coins >= 0
              ? Math.floor(parsed.coins)
              : 0,
      };

      const friends: FriendEntry[] = [];
      if (Array.isArray(parsed.friends)) {
        const seen = new Set<string>();
        for (const rawFriend of parsed.friends) {
          if (!rawFriend || typeof rawFriend !== 'object') continue;
          const norm = typeof rawFriend.playerId === 'string' ? normalizePlayerId(rawFriend.playerId) : null;
          if (!norm || norm === profile.playerId || seen.has(norm)) continue;
          seen.add(norm);
          friends.push({
            playerId: norm,
            name: typeof rawFriend.name === 'string' && rawFriend.name.trim() ? rawFriend.name.trim().slice(0, 16) : norm,
            avatarId:
              typeof rawFriend.avatarId === 'string' && validAvatarIds.has(rawFriend.avatarId)
                ? rawFriend.avatarId
                : AVATAR_OPTIONS[0].id,
            wins: typeof rawFriend.wins === 'number' && rawFriend.wins >= 0 ? Math.floor(rawFriend.wins) : 0,
            losses: typeof rawFriend.losses === 'number' && rawFriend.losses >= 0 ? Math.floor(rawFriend.losses) : 0,
            addedAt: typeof rawFriend.addedAt === 'number' ? rawFriend.addedAt : Date.now(),
          });
        }
      }

      const clampLvl = (v: unknown): number => {
        if (typeof v !== 'number' || !Number.isFinite(v)) return 1;
        return Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.floor(v)));
      };

      const parsedUpgrades = parsed.upgrades as Partial<UpgradeLevels> | undefined;
      const upgrades: UpgradeLevels = {
        nitro: clampLvl(parsedUpgrades?.nitro),
        tyres: clampLvl(parsedUpgrades?.tyres),
        engine: clampLvl(parsedUpgrades?.engine),
      };

      const carPaints: Record<string, CarPaint> = {};
      if (parsed.carPaints && typeof parsed.carPaints === 'object') {
        for (const [id, p] of Object.entries(parsed.carPaints)) {
          if (
            validCarIds.has(id) &&
            p &&
            typeof p.primary === 'string' &&
            typeof p.secondary === 'string' &&
            typeof p.accent === 'string' &&
            isValidHexColor(p.primary) &&
            isValidHexColor(p.secondary) &&
            isValidHexColor(p.accent)
          ) {
            carPaints[id] = {
              primary: p.primary.toLowerCase(),
              secondary: p.secondary.toLowerCase(),
              accent: p.accent.toLowerCase(),
              gradientAngle: typeof p.gradientAngle === 'number' ? p.gradientAngle : 135,
            };
          }
        }
      }

      return {
        highScore: typeof parsed.highScore === 'number' && parsed.highScore >= 0 ? Math.floor(parsed.highScore) : 0,
        coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? Math.floor(parsed.coins) : 0,
        selectedCarId: selected,
        unlockedCarIds: unlocked,
        selectedAlloyId: selectedAlloy,
        unlockedAlloyIds: unlockedAlloys,
        highestUnlockedLevel,
        completedLevelIds,
        selectedLevelId,
        selectedMode,
        muted: Boolean(parsed.muted),
        profile,
        friends,
        upgrades,
        carPaints,
      };
    } catch {
      return createDefaultSave();
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota / privacy mode storage failures gracefully
    }
  }
}
