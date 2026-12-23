export type GameState =
  | 'MENU'
  | 'GARAGE'
  | 'PROFILE'
  | 'LEVELS'
  | 'FRIENDS'
  | 'PLAYING'
  | 'PAUSED'
  | 'GAME_OVER'
  | 'LEVEL_COMPLETE';

export type GameMode = 'career' | 'vs_ai' | 'vs_friend' | 'endless';

export type TrafficKind = 'sedan' | 'truck' | 'sports';

export type CollectibleKind = 'coin' | 'shield' | 'nitro';

export type UpgradeKey = 'nitro' | 'tyres' | 'engine';

export type AlloyStyleId =
  | 'stock-5spoke'
  | 'turbine-blade'
  | 'mesh-gold'
  | 'neon-carbon'
  | 'star-chrome'
  | 'hyper-aero';

export interface AlloyOption {
  id: AlloyStyleId;
  name: string;
  tagline: string;
  cost: number;
  rimColor: string;
  spokeColor: string;
  lipColor: string;
  hubColor: string;
  pattern: 'five-spoke' | 'turbine' | 'mesh' | 'deep-dish' | 'split-star' | 'aero-disc';
}

export const ALLOY_OPTIONS: readonly AlloyOption[] = [
  {
    id: 'stock-5spoke',
    name: 'SPORT 5-SPOKE',
    tagline: 'Clean factory silver performance rim',
    cost: 0,
    rimColor: '#94a3b8',
    spokeColor: '#e2e8f0',
    lipColor: '#cbd5e1',
    hubColor: '#38bdf8',
    pattern: 'five-spoke',
  },
  {
    id: 'turbine-blade',
    name: 'TURBINE BLADE',
    tagline: 'Directional swept aero-turbine alloy',
    cost: 40,
    rimColor: '#64748b',
    spokeColor: '#f1f5f9',
    lipColor: '#38bdf8',
    hubColor: '#0ea5e9',
    pattern: 'turbine',
  },
  {
    id: 'mesh-gold',
    name: 'BBS MESH GOLD',
    tagline: 'Classic motorsport forged gold mesh',
    cost: 85,
    rimColor: '#78350f',
    spokeColor: '#fbbf24',
    lipColor: '#fef08a',
    hubColor: '#dc2626',
    pattern: 'mesh',
  },
  {
    id: 'neon-carbon',
    name: 'CARBON NEON LIP',
    tagline: 'Stealth matte carbon with glowing rim ring',
    cost: 130,
    rimColor: '#0f172a',
    spokeColor: '#334155',
    lipColor: '#22d3ee',
    hubColor: '#e879f9',
    pattern: 'deep-dish',
  },
  {
    id: 'star-chrome',
    name: 'FORGED STAR CHROME',
    tagline: 'Mirror-polished Y-split forged luxury rim',
    cost: 190,
    rimColor: '#cbd5e1',
    spokeColor: '#ffffff',
    lipColor: '#f8fafc',
    hubColor: '#f43f5e',
    pattern: 'split-star',
  },
  {
    id: 'hyper-aero',
    name: 'APEX TURBOFAN',
    tagline: 'Le Mans track aero-disc carbon wheel',
    cost: 260,
    rimColor: '#1e1b4b',
    spokeColor: '#a855f7',
    lipColor: '#f472b6',
    hubColor: '#fde047',
    pattern: 'aero-disc',
  },
] as const;

export type MissionKind = 'checkpoints' | 'coins_timed' | 'near_misses' | 'speed_checkpoints' | 'hybrid';

export interface LevelDefinition {
  id: number;
  title: string;
  subtitle: string;
  badge: string;
  kind: MissionKind;
  targetCheckpoints?: number;
  checkpointSpacingM?: number; // meters per checkpoint
  targetCoins?: number;
  targetNearMisses?: number;
  targetSpeedKmh?: number;
  timeLimitSec?: number; // optional countdown timer
  rewardCoins: number;
  difficultyStartOffsetSec: number; // makes later levels start spicier
}

export const CAREER_LEVELS: readonly LevelDefinition[] = [
  {
    id: 1,
    title: 'CHECKPOINT SPRINT',
    subtitle: 'Cross 3 Highway Checkpoints to qualify',
    badge: '🏁 CHECKPOINTS',
    kind: 'checkpoints',
    targetCheckpoints: 3,
    checkpointSpacingM: 450,
    rewardCoins: 35,
    difficultyStartOffsetSec: 0,
  },
  {
    id: 2,
    title: 'MIDNIGHT COIN RUSH',
    subtitle: 'Collect 15 Coins before the 45s timer hits zero',
    badge: '● TIMED COINS',
    kind: 'coins_timed',
    targetCoins: 15,
    timeLimitSec: 45,
    rewardCoins: 50,
    difficultyStartOffsetSec: 12,
  },
  {
    id: 3,
    title: 'CLOSE CALL MASTER',
    subtitle: 'Thread traffic for 8 thrilling Close Calls',
    badge: '⚡ CLOSE CALLS',
    kind: 'near_misses',
    targetNearMisses: 8,
    rewardCoins: 65,
    difficultyStartOffsetSec: 22,
  },
  {
    id: 4,
    title: 'NITRO EXPRESSWAY',
    subtitle: 'Clear 4 Checkpoints within 52 seconds using Boost',
    badge: '⏱ TIMED SPRINT',
    kind: 'checkpoints',
    targetCheckpoints: 4,
    checkpointSpacingM: 520,
    timeLimitSec: 52,
    rewardCoins: 85,
    difficultyStartOffsetSec: 32,
  },
  {
    id: 5,
    title: 'GOLDEN DRIFT',
    subtitle: 'Collect 26 Coins in 55 seconds through rush hour',
    badge: '● RUSH COINS',
    kind: 'coins_timed',
    targetCoins: 26,
    timeLimitSec: 55,
    rewardCoins: 110,
    difficultyStartOffsetSec: 44,
  },
  {
    id: 6,
    title: 'DAREDEVIL WEAVE',
    subtitle: 'Nail 14 Close Calls within 60 seconds',
    badge: '🔥 EXTREME',
    kind: 'near_misses',
    targetNearMisses: 14,
    timeLimitSec: 60,
    rewardCoins: 140,
    difficultyStartOffsetSec: 56,
  },
  {
    id: 7,
    title: 'VELOCITY TRIAL',
    subtitle: 'Hit 250+ KM/H & cross 5 Checkpoints',
    badge: '🚀 HIGH SPEED',
    kind: 'speed_checkpoints',
    targetCheckpoints: 5,
    checkpointSpacingM: 580,
    targetSpeedKmh: 250,
    rewardCoins: 180,
    difficultyStartOffsetSec: 68,
  },
  {
    id: 8,
    title: 'APEX GRAND FINAL',
    subtitle: '12 Close Calls + 20 Coins within 70 seconds',
    badge: '👑 BOSS RUN',
    kind: 'hybrid',
    targetNearMisses: 12,
    targetCoins: 20,
    timeLimitSec: 70,
    rewardCoins: 260,
    difficultyStartOffsetSec: 82,
  },
] as const;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RoadMetrics {
  canvasWidth: number;
  canvasHeight: number;
  roadLeft: number;
  roadRight: number;
  roadWidth: number;
  laneCount: number;
  laneWidth: number;
  scale: number;
}

export interface CarPaint {
  primary: string;
  secondary: string;
  accent: string;
  gradientAngle: number; // degrees, e.g. 135
}

export interface CarStyle {
  id: string;
  name: string;
  manufacturer: string;
  tagline: string;
  cost: number;
  bodyPrimary: string;
  bodySecondary: string;
  accentGlow: string;
  windshield: string;
  stripeColor: string;
  shape: 'coupe' | 'viper' | 'apex' | 'phantom' | 'drift' | 'hyper';
  baseSpeedBonus: number;
  baseHandlingBonus: number;
}

export interface AvatarOption {
  id: string;
  label: string;
  icon: string;
  bgFrom: string;
  bgTo: string;
  ring: string;
}

export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  { id: 'cyber-helmet', label: 'Cyber Pilot', icon: '🪖', bgFrom: '#06b6d4', bgTo: '#3b82f6', ring: '#22d3ee' },
  { id: 'neon-fox', label: 'Neon Fox', icon: '🦊', bgFrom: '#f97316', bgTo: '#e11d48', ring: '#fb923c' },
  { id: 'shadow-wolf', label: 'Night Wolf', icon: '🐺', bgFrom: '#6366f1', bgTo: '#1e1b4b', ring: '#818cf8' },
  { id: 'volt-skull', label: 'Volt Skull', icon: '💀', bgFrom: '#a855f7', bgTo: '#ec4899', ring: '#e879f9' },
  { id: 'apex-crown', label: 'Street King', icon: '👑', bgFrom: '#eab308', bgTo: '#ea580c', ring: '#fde047' },
  { id: 'dragon-drift', label: 'Drift Dragon', icon: '🐉', bgFrom: '#10b981', bgTo: '#0f766e', ring: '#34d399' },
  { id: 'alien-ace', label: 'Hyper Alien', icon: '👽', bgFrom: '#22c55e', bgTo: '#06b6d4', ring: '#4ade80' },
  { id: 'turbo-fire', label: 'Nitro Flame', icon: '🔥', bgFrom: '#ef4444', bgTo: '#f59e0b', ring: '#fbbf24' },
  { id: 'mecha-bot', label: 'Mecha AI', icon: '🤖', bgFrom: '#0ea5e9', bgTo: '#8b5cf6', ring: '#38bdf8' },
  { id: 'lightning-pro', label: 'Storm Ace', icon: '⚡', bgFrom: '#facc15', bgTo: '#7c3aed', ring: '#fef08a' },
] as const;

export interface PaintPreset {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  gradientAngle: number;
}

export const PAINT_PRESETS: readonly PaintPreset[] = [
  { id: 'cyber-cyan', name: 'Cyber Cyan', primary: '#0284c7', secondary: '#22d3ee', accent: '#67e8f9', gradientAngle: 135 },
  { id: 'sunset-rush', name: 'Sunset Rush', primary: '#e11d48', secondary: '#fb923c', accent: '#fde047', gradientAngle: 145 },
  { id: 'plasma-violet', name: 'Plasma Violet', primary: '#6d28d9', secondary: '#ec4899', accent: '#f0abfc', gradientAngle: 135 },
  { id: 'toxic-emerald', name: 'Toxic Lime', primary: '#047857', secondary: '#4ade80', accent: '#bef264', gradientAngle: 140 },
  { id: 'midnight-gold', name: 'Royal Gold', primary: '#b45309', secondary: '#fcd34d', accent: '#fef08a', gradientAngle: 130 },
  { id: 'arctic-nova', name: 'Arctic Pearl', primary: '#334155', secondary: '#e2e8f0', accent: '#38bdf8', gradientAngle: 150 },
  { id: 'crimson-fury', name: 'Rosso Corsa', primary: '#7f1d1d', secondary: '#ef4444', accent: '#fda4af', gradientAngle: 135 },
  { id: 'synth-wave', name: 'Midnight Blue', primary: '#1d4ed8', secondary: '#a855f7', accent: '#22d3ee', gradientAngle: 120 },
] as const;

export const CAR_STYLES: readonly CarStyle[] = [
  {
    id: 'cyan-pulse',
    name: 'NISSAN APEX GT-R',
    manufacturer: 'JDM STREET',
    tagline: 'Twin-turbo AWD street legend',
    cost: 0,
    bodyPrimary: '#0891b2',
    bodySecondary: '#22d3ee',
    accentGlow: '#38bdf8',
    windshield: '#082f49',
    stripeColor: '#ecfeff',
    shape: 'coupe',
    baseSpeedBonus: 1.0,
    baseHandlingBonus: 1.0,
  },
  {
    id: 'crimson-viper',
    name: 'DODGE VIPER SRT-X',
    manufacturer: 'V10 MUSCLE',
    tagline: 'Brutal twin-stripe V10 road interceptor',
    cost: 60,
    bodyPrimary: '#be123c',
    bodySecondary: '#fb7185',
    accentGlow: '#fda4af',
    windshield: '#3b0712',
    stripeColor: '#ffe4e6',
    shape: 'viper',
    baseSpeedBonus: 1.03,
    baseHandlingBonus: 1.03,
  },
  {
    id: 'emerald-drift',
    name: 'MAZDA RX-7 DRIFT',
    manufacturer: 'TOUGE SPEC',
    tagline: 'Widebody rotary precision drifter',
    cost: 110,
    bodyPrimary: '#047857',
    bodySecondary: '#34d399',
    accentGlow: '#6ee7b7',
    windshield: '#052e16',
    stripeColor: '#d1fae5',
    shape: 'drift',
    baseSpeedBonus: 1.04,
    baseHandlingBonus: 1.08,
  },
  {
    id: 'solar-apex',
    name: 'McLAREN SOLARIS 720',
    manufacturer: 'EXOTIC GT',
    tagline: 'Mid-engine aerodynamic supercar',
    cost: 180,
    bodyPrimary: '#d97706',
    bodySecondary: '#fde047',
    accentGlow: '#fef08a',
    windshield: '#2e1a05',
    stripeColor: '#fef9c3',
    shape: 'apex',
    baseSpeedBonus: 1.07,
    baseHandlingBonus: 1.06,
  },
  {
    id: 'phantom-violet',
    name: 'LAMBO PHANTOM V12',
    manufacturer: 'HYPERCAR',
    tagline: 'Razor-angled stealth carbon flagship',
    cost: 280,
    bodyPrimary: '#6d28d9',
    bodySecondary: '#e879f9',
    accentGlow: '#f0abfc',
    windshield: '#1e0b38',
    stripeColor: '#f5d0fe',
    shape: 'phantom',
    baseSpeedBonus: 1.1,
    baseHandlingBonus: 1.09,
  },
  {
    id: 'hyper-nova',
    name: 'BUGATTI VALKYRIE RS',
    manufacturer: 'APEX PROTOTYPE',
    tagline: 'Quad-turbo track-dominating hyperbeast',
    cost: 420,
    bodyPrimary: '#1d4ed8',
    bodySecondary: '#f43f5e',
    accentGlow: '#38bdf8',
    windshield: '#0f172a',
    stripeColor: '#f8fafc',
    shape: 'hyper',
    baseSpeedBonus: 1.13,
    baseHandlingBonus: 1.12,
  },
] as const;

export const MAX_UPGRADE_LEVEL = 5;

export const UPGRADE_COSTS: readonly number[] = [0, 35, 80, 150, 260];

export interface UpgradeLevels {
  nitro: number; // 1..5
  tyres: number; // 1..5
  engine: number; // 1..5
}

export interface PlayerProfile {
  playerId: string;
  name: string;
  avatarId: string;
  totalRuns: number;
  totalNearMisses: number;
  totalCoinsCollected: number;
}

export interface FriendEntry {
  playerId: string;
  name: string;
  avatarId: string;
  wins: number;
  losses: number;
  addedAt: number;
}

export interface RemoteRacerSpec {
  playerId: string;
  name: string;
  avatarId: string;
  carId: string;
  paint: CarPaint;
  alloyId: AlloyStyleId;
  nitroLevel: number;
}

export interface SaveData {
  highScore: number;
  coins: number;
  selectedCarId: string;
  unlockedCarIds: string[];
  selectedAlloyId: AlloyStyleId;
  unlockedAlloyIds: AlloyStyleId[];
  highestUnlockedLevel: number;
  completedLevelIds: number[];
  selectedLevelId: number;
  selectedMode: GameMode;
  muted: boolean;
  profile: PlayerProfile;
  friends: FriendEntry[];
  upgrades: UpgradeLevels;
  carPaints: Record<string, CarPaint>;
}

export interface MissionHudState {
  active: boolean;
  levelId: number;
  title: string;
  progressText: string;
  progressRatio: number; // 0..1
  timeLeftSec: number | null;
  urgent: boolean;
}

export interface RunSummary {
  score: number;
  highScore: number;
  isNewBest: boolean;
  nearMisses: number;
  coinsEarned: number;
  totalCoins: number;
  maxCombo: number;
  tierReached: number;
  failReason?: string;
  mode: GameMode;
  levelId: number;
}

export interface LevelCompleteSummary {
  levelId: number;
  levelTitle: string;
  rewardCoins: number;
  runCoins: number;
  totalCoins: number;
  score: number;
  nearMisses: number;
  hasNextLevel: boolean;
  isAiRaceWin?: boolean;
  isFriendRaceResult?: {
    won: boolean;
    friendName: string;
    friendId: string;
  };
}

export interface RaceHudState {
  playerDistanceM: number;
  rivalDistanceM: number;
  finishDistanceM: number;
  playerRank: 1 | 2;
  gapMeters: number; // positive = player ahead, negative = rival ahead
  rivalLabel?: string; // e.g. "AI" or friend's name
  rivalIcon?: string; // e.g. "🤖" or friend's avatar emoji
}

export interface HudSnapshot {
  score: number;
  combo: number;
  comboTimerRatio: number;
  speedKmh: number;
  nitroRatio: number;
  nitroActive: boolean;
  braking: boolean;
  hasShield: boolean;
  runCoins: number;
  totalCoins: number;
  difficultyTier: number;
  tierName: string;
  mission: MissionHudState | null;
  race: RaceHudState | null;
}
