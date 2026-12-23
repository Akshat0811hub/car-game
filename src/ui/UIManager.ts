import {
  ALLOY_OPTIONS,
  AVATAR_OPTIONS,
  CAR_STYLES,
  CAREER_LEVELS,
  MAX_UPGRADE_LEVEL,
  PAINT_PRESETS,
  type AlloyOption,
  type AlloyStyleId,
  type AvatarOption,
  type CarPaint,
  type CarStyle,
  type GameMode,
  type GameState,
  type HudSnapshot,
  type LevelCompleteSummary,
  type RunSummary,
  type UpgradeKey,
} from '../types';
import { isValidHexColor, normalizePlayerId, type Storage } from './Storage';
import type { IncomingFriendRequest, IncomingRaceInvite, NetworkStatus } from '../net/MultiplayerManager';
import {
  buildAlloyIconSvg,
  buildSideProfileCarSvg,
  buildTopDownCarSvg,
  getNitroCylinderCount,
} from './CarPreviewSvg';

export interface UIActions {
  onStartRun: () => void;
  onStartNextLevel: () => void;
  onResume: () => void;
  onPause: () => void;
  onOpenGarage: (tab?: GarageTab) => void;
  onOpenLevels: () => void;
  onOpenFriends: () => void;
  onOpenProfile: () => void;
  onBackToMenu: () => void;
  onToggleMute: () => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectLevel: (levelId: number) => void;
  onConfirmCar: (carId: string) => void;
  onConfirmAlloy: (alloyId: AlloyStyleId) => void;
  onConfirmPaint: (carId: string, paint: CarPaint) => void;
  onConfirmPaintReset: (carId: string) => void;
  onConfirmUpgrade: (key: UpgradeKey) => void;
  onSaveProfile: (name: string, avatarId: string) => void;
  onSendFriendRequest: (friendId: string) => void;
  onSaveFriendOffline: (friendId: string) => void;
  onRemoveFriend: (friendId: string) => void;
  onChallengeFriend: (friendId: string) => void;
  onReconnectMultiplayer: () => void;
  onRespondFriendRequest: (req: IncomingFriendRequest, accept: boolean) => void;
  onRespondRaceInvite: (invite: IncomingRaceInvite, accept: boolean) => void;
  onPreviewClickSound: () => void;
}

export type GarageTab = 'cars' | 'alloys' | 'paint' | 'upgrades';

type PendingAction =
  | { kind: 'car'; carId: string }
  | { kind: 'alloy'; alloyId: AlloyStyleId }
  | { kind: 'paint'; carId: string; paint: CarPaint; label: string }
  | { kind: 'paint-reset'; carId: string }
  | { kind: 'upgrade'; key: UpgradeKey };

export class UIManager {
  private readonly hud = this.getEl('hud');
  private readonly overlayMenu = this.getEl('overlay-menu');
  private readonly overlayLevels = this.getEl('overlay-levels');
  private readonly overlayFriends = this.getEl('overlay-friends');
  private readonly overlayProfile = this.getEl('overlay-profile');
  private readonly overlayGarage = this.getEl('overlay-garage');
  private readonly overlayPause = this.getEl('overlay-pause');
  private readonly overlayLevelComplete = this.getEl('overlay-level-complete');
  private readonly overlayGameOver = this.getEl('overlay-gameover');

  // HUD elements
  private readonly hudAvatar = this.getEl('hud-avatar');
  private readonly hudDriverName = this.getEl('hud-driver-name');
  private readonly hudTier = this.getEl('hud-tier');
  private readonly hudTierToast = this.getEl('hud-tier-toast');
  private readonly hudScore = this.getEl('hud-score');
  private readonly hudCombo = this.getEl('hud-combo');
  private readonly hudComboText = this.getEl('hud-combo-text');
  private readonly hudComboBar = this.getEl('hud-combo-bar');
  private readonly hudCoins = this.getEl('hud-coins');
  private readonly hudRunCoins = this.getEl('hud-run-coins');
  private readonly hudShield = this.getEl('hud-shield');
  private readonly hudSpeed = this.getEl('hud-speed');
  private readonly hudNitroBar = this.getEl('hud-nitro-bar');
  private readonly hudBrakePill = this.getEl('hud-brake-pill');
  private readonly hudMuteIcon = this.getEl('hud-mute-icon');
  private readonly hudMission = this.getEl('hud-mission');
  private readonly hudMissionTitle = this.getEl('hud-mission-title');
  private readonly hudMissionTimer = this.getEl('hud-mission-timer');
  private readonly hudMissionText = this.getEl('hud-mission-progress-text');
  private readonly hudMissionBar = this.getEl('hud-mission-bar');
  private readonly hudRace = this.getEl('hud-race');
  private readonly hudRaceRank = this.getEl('hud-race-rank');
  private readonly hudRaceGap = this.getEl('hud-race-gap');
  private readonly hudRacePlayerDot = this.getEl('hud-race-player-dot');
  private readonly hudRaceAiDot = this.getEl('hud-race-ai-dot');

  // Main Dashboard elements
  private readonly menuAvatar = this.getEl('menu-avatar');
  private readonly menuDriverName = this.getEl('menu-driver-name');
  private readonly menuHighScore = this.getEl('menu-highscore');
  private readonly menuCoins = this.getEl('menu-coins');
  private readonly menuMuteLabel = this.getEl('menu-mute-label');
  private readonly dashCarBrand = this.getEl('dash-car-brand');
  private readonly dashCarName = this.getEl('dash-car-name');
  private readonly dashAlloyName = this.getEl('dash-alloy-name');
  private readonly dashCarStage = this.getEl('dash-car-stage');
  private readonly dashSpecSpeed = this.getEl('dash-spec-speed');
  private readonly dashBarSpeed = this.getEl('dash-bar-speed');
  private readonly dashSpecGrip = this.getEl('dash-spec-grip');
  private readonly dashBarGrip = this.getEl('dash-bar-grip');
  private readonly dashSpecNitro = this.getEl('dash-spec-nitro');
  private readonly dashBarNitro = this.getEl('dash-bar-nitro');
  private readonly btnModeCareer = this.getEl('btn-mode-career');
  private readonly btnModeAi = this.getEl('btn-mode-ai');
  private readonly btnModeFriend = this.getEl('btn-mode-friend');
  private readonly btnModeEndless = this.getEl('btn-mode-endless');
  private readonly dashCareerCard = this.getEl('dash-career-card');
  private readonly dashAiCard = this.getEl('dash-ai-card');
  private readonly dashFriendCard = this.getEl('dash-friend-card');
  private readonly dashEndlessCard = this.getEl('dash-endless-card');
  private readonly dashMpStatus = this.getEl('dash-mp-status');
  private readonly dashMyId = this.getEl('dash-my-id');

  // Friends & Multiplayer popup elements
  private readonly friendsMpStatus = this.getEl('friends-mp-status');
  private readonly friendsMyId = this.getEl('friends-my-id');
  private readonly inputFriendId = this.getEl('input-friend-id') as HTMLInputElement;
  private readonly friendsNotice = this.getEl('friends-notice');
  private readonly friendsList = this.getEl('friends-list');
  private readonly mpPopup = this.getEl('mp-popup');
  private readonly mpPopupAvatar = this.getEl('mp-popup-avatar');
  private readonly mpPopupTitle = this.getEl('mp-popup-title');
  private readonly mpPopupDesc = this.getEl('mp-popup-desc');
  private readonly raceCountdown = this.getEl('race-countdown');
  private readonly raceCountdownNum = this.getEl('race-countdown-num');
  private readonly profilePlayerId = this.getEl('profile-player-id');
  private readonly dashLevelBadge = this.getEl('dash-level-badge');
  private readonly dashLevelReward = this.getEl('dash-level-reward');
  private readonly dashLevelTitle = this.getEl('dash-level-title');
  private readonly dashLevelDesc = this.getEl('dash-level-desc');
  private readonly btnPlayLabel = this.getEl('btn-play-label');

  // Levels overlay elements
  private readonly levelsCoins = this.getEl('levels-coins');
  private readonly levelsGrid = this.getEl('levels-grid');

  // Profile elements
  private readonly profilePreviewAvatar = this.getEl('profile-preview-avatar');
  private readonly inputDriverName = this.getEl('input-driver-name') as HTMLInputElement;
  private readonly avatarGrid = this.getEl('avatar-grid');
  private readonly profRuns = this.getEl('prof-runs');
  private readonly profNearMisses = this.getEl('prof-nearmisses');
  private readonly profCoins = this.getEl('prof-coins');

  // Garage elements
  private readonly garageCoins = this.getEl('garage-coins');
  private readonly showcasePreviewPill = this.getEl('showcase-preview-pill');
  private readonly showcaseCarName = this.getEl('showcase-car-name');
  private readonly showcaseAlloyLabel = this.getEl('showcase-alloy-label');
  private readonly showcaseNosLabel = this.getEl('showcase-nos-label');
  private readonly garageSidePreview = this.getEl('garage-side-preview');
  private readonly garageTopPreview = this.getEl('garage-top-preview');
  private readonly confirmBar = this.getEl('garage-confirm-bar');
  private readonly confirmTitle = this.getEl('confirm-title');
  private readonly confirmDesc = this.getEl('confirm-desc');
  private readonly btnConfirmYes = this.getEl('btn-confirm-yes') as HTMLButtonElement;
  private readonly btnConfirmCancel = this.getEl('btn-confirm-cancel');
  private readonly tabCars = this.getEl('tab-cars');
  private readonly tabAlloys = this.getEl('tab-alloys');
  private readonly tabPaint = this.getEl('tab-paint');
  private readonly tabUpgrades = this.getEl('tab-upgrades');
  private readonly paneCars = this.getEl('garage-pane-cars');
  private readonly paneAlloys = this.getEl('garage-pane-alloys');
  private readonly panePaint = this.getEl('garage-pane-paint');
  private readonly paneUpgrades = this.getEl('garage-pane-upgrades');
  private readonly garageGrid = this.getEl('garage-grid');
  private readonly alloysGrid = this.getEl('alloys-grid');
  private readonly paintPresets = this.getEl('paint-presets');
  private readonly paintPrimaryPicker = this.getEl('paint-primary-picker') as HTMLInputElement;
  private readonly paintPrimaryHex = this.getEl('paint-primary-hex') as HTMLInputElement;
  private readonly paintSecondaryPicker = this.getEl('paint-secondary-picker') as HTMLInputElement;
  private readonly paintSecondaryHex = this.getEl('paint-secondary-hex') as HTMLInputElement;
  private readonly paintAccentPicker = this.getEl('paint-accent-picker') as HTMLInputElement;
  private readonly paintAccentHex = this.getEl('paint-accent-hex') as HTMLInputElement;
  private readonly paintAngleRange = this.getEl('paint-angle-range') as HTMLInputElement;
  private readonly paintAngleVal = this.getEl('paint-angle-val');
  private readonly upgradesList = this.getEl('upgrades-list');

  // Level Complete elements
  private readonly lcKicker = this.getEl('lc-kicker');
  private readonly lcTitle = this.getEl('lc-title');
  private readonly lcReward = this.getEl('lc-reward');
  private readonly lcScore = this.getEl('lc-score');
  private readonly lcNearMisses = this.getEl('lc-nearmisses');
  private readonly lcRunCoins = this.getEl('lc-run-coins');
  private readonly lcTotalCoins = this.getEl('lc-total-coins');
  private readonly btnLcNext = this.getEl('btn-lc-next');

  // Game Over elements
  private readonly goNewBest = this.getEl('gameover-newbest');
  private readonly goKicker = this.getEl('go-kicker');
  private readonly goTitle = this.getEl('go-title');
  private readonly goScore = this.getEl('go-score');
  private readonly goBest = this.getEl('go-best');
  private readonly goNearMisses = this.getEl('go-nearmisses');
  private readonly goCoins = this.getEl('go-coins');
  private readonly goTotalCoins = this.getEl('go-total-coins');
  private readonly goCombo = this.getEl('go-combo');
  private readonly goTier = this.getEl('go-tier');

  // Pending two-step preview state ("Are you sure?")
  private pending: PendingAction | null = null;
  private activePopup:
    | { kind: 'friend_req'; req: IncomingFriendRequest }
    | { kind: 'race_invite'; invite: IncomingRaceInvite }
    | null = null;
  private draftAvatarId = AVATAR_OPTIONS[0].id;
  private tierToastTimeout: number | null = null;

  // Cached HUD values
  private lastScore = -1;
  private lastCombo = -1;
  private lastTotalCoins = -1;
  private lastRunCoins = -1;
  private lastSpeed = -1;
  private lastShield = false;
  private lastNitroActive = false;
  private lastBraking = false;
  private lastTier = -1;
  private lastMissionText = '';
  private lastMissionTimeStr = '';

  constructor(
    private readonly storage: Storage,
    private readonly actions: UIActions
  ) {
    this.bindButtons();
    this.bindPaintControls();
    this.renderPaintPresets();
    this.syncProfileUI();
    this.syncDashboard();
    this.syncMuteUI(storage.getData().muted);
    this.renderGarage();
  }

  onStateChange(state: GameState): void {
    this.hud.classList.toggle('hidden', state !== 'PLAYING' && state !== 'PAUSED');
    this.overlayMenu.classList.toggle('hidden', state !== 'MENU');
    this.overlayLevels.classList.toggle('hidden', state !== 'LEVELS');
    this.overlayFriends.classList.toggle('hidden', state !== 'FRIENDS');
    this.overlayProfile.classList.toggle('hidden', state !== 'PROFILE');
    this.overlayGarage.classList.toggle('hidden', state !== 'GARAGE');
    this.overlayPause.classList.toggle('hidden', state !== 'PAUSED');
    this.overlayLevelComplete.classList.toggle('hidden', state !== 'LEVEL_COMPLETE');
    this.overlayGameOver.classList.toggle('hidden', state !== 'GAME_OVER');

    if (state === 'MENU') {
      this.pending = null;
      this.syncProfileUI();
      this.syncDashboard();
    } else if (state === 'LEVELS') {
      this.renderLevels();
    } else if (state === 'FRIENDS') {
      this.renderFriends();
    } else if (state === 'PROFILE') {
      this.openProfileEditor();
    } else if (state === 'GARAGE') {
      this.pending = null;
      this.renderGarage();
    } else if (state === 'PLAYING') {
      this.syncProfileUI();
    }
  }

  syncProfileUI(): void {
    const { profile } = this.storage.getData();
    const avatar = this.getAvatarOption(profile.avatarId);
    this.applyAvatarBadge(this.menuAvatar, avatar);
    this.applyAvatarBadge(this.hudAvatar, avatar);
    this.menuDriverName.textContent = profile.name;
    this.hudDriverName.textContent = profile.name;
    this.dashMyId.textContent = `ID: ${profile.playerId}`;
    this.friendsMyId.textContent = profile.playerId;
    this.profilePlayerId.textContent = `ID: ${profile.playerId}`;
  }

  syncDashboard(): void {
    const data = this.storage.getData();
    this.menuHighScore.textContent = data.highScore.toLocaleString();
    this.menuCoins.textContent = data.coins.toLocaleString();
    this.garageCoins.textContent = data.coins.toLocaleString();
    this.levelsCoins.textContent = data.coins.toLocaleString();

    const car = this.getCarById(data.selectedCarId);
    const paint = this.storage.getCarPaint(car.id);
    const alloy = this.getAlloyById(data.selectedAlloyId);
    const tanks = getNitroCylinderCount(data.upgrades.nitro);

    this.dashCarBrand.textContent = car.manufacturer;
    this.dashCarName.textContent = car.name;
    this.dashAlloyName.textContent = alloy.name;
    this.dashCarStage.innerHTML = buildSideProfileCarSvg(car, paint, alloy, data.upgrades.nitro, 'dash-hero');

    const speedPct = Math.min(100, 38 + (data.upgrades.engine - 1) * 13 + (car.baseSpeedBonus - 1) * 140);
    const gripPct = Math.min(100, 36 + (data.upgrades.tyres - 1) * 14 + (car.baseHandlingBonus - 1) * 130);
    const nitroPct = Math.min(100, 20 + data.upgrades.nitro * 16);

    this.dashSpecSpeed.textContent = `LV.${data.upgrades.engine}`;
    this.dashBarSpeed.style.width = `${Math.round(speedPct)}%`;
    this.dashSpecGrip.textContent = `LV.${data.upgrades.tyres}`;
    this.dashBarGrip.style.width = `${Math.round(gripPct)}%`;
    this.dashSpecNitro.textContent = `${tanks}x NOS (LV.${data.upgrades.nitro})`;
    this.dashBarNitro.style.width = `${Math.round(nitroPct)}%`;

    const isCareer = data.selectedMode === 'career';
    const isAi = data.selectedMode === 'vs_ai';
    const isFriend = data.selectedMode === 'vs_friend';
    const isEndless = data.selectedMode === 'endless';
    this.btnModeCareer.classList.toggle('active', isCareer);
    this.btnModeAi.classList.toggle('active', isAi);
    this.btnModeFriend.classList.toggle('active', isFriend);
    this.btnModeEndless.classList.toggle('active', isEndless);
    this.dashCareerCard.classList.toggle('hidden', !isCareer);
    this.dashAiCard.classList.toggle('hidden', !isAi);
    this.dashFriendCard.classList.toggle('hidden', !isFriend);
    this.dashEndlessCard.classList.toggle('hidden', !isEndless);

    const lvl = CAREER_LEVELS.find((l) => l.id === data.selectedLevelId) ?? CAREER_LEVELS[0];
    this.dashLevelBadge.textContent = `LVL ${lvl.id} • ${lvl.badge}`;
    this.dashLevelReward.textContent = `REWARD +${lvl.rewardCoins} ●`;
    this.dashLevelTitle.textContent = lvl.title;
    this.dashLevelDesc.textContent = lvl.subtitle;
    this.btnPlayLabel.textContent = isCareer
      ? `▶ START LEVEL ${lvl.id}`
      : isAi
        ? '🤖 RACE VS COMPUTER'
        : isFriend
          ? '👥 OPEN 2P FRIENDS LOBBY'
          : '▶ DRIVE ENDLESS';
  }

  syncMuteUI(muted: boolean): void {
    this.hudMuteIcon.textContent = muted ? '🔇' : '🔊';
    this.menuMuteLabel.textContent = muted ? '🔇' : '🔊';
  }

  resetHudCache(): void {
    this.lastScore = -1;
    this.lastCombo = -1;
    this.lastTotalCoins = -1;
    this.lastRunCoins = -1;
    this.lastSpeed = -1;
    this.lastShield = false;
    this.lastNitroActive = false;
    this.lastBraking = false;
    this.lastTier = -1;
    this.lastMissionText = '';
    this.lastMissionTimeStr = '';
    this.hudTierToast.classList.add('hidden');
  }

  showToast(text: string): void {
    if (this.tierToastTimeout !== null) {
      window.clearTimeout(this.tierToastTimeout);
    }
    this.hudTierToast.textContent = text;
    this.hudTierToast.classList.remove('hidden');
    this.tierToastTimeout = window.setTimeout(() => {
      this.hudTierToast.classList.add('hidden');
      this.tierToastTimeout = null;
    }, 2400);
  }

  updateHud(snapshot: HudSnapshot): void {
    if (snapshot.score !== this.lastScore) {
      this.lastScore = snapshot.score;
      this.hudScore.textContent = snapshot.score.toLocaleString();
    }

    if (snapshot.totalCoins !== this.lastTotalCoins) {
      this.lastTotalCoins = snapshot.totalCoins;
      this.hudCoins.textContent = snapshot.totalCoins.toLocaleString();
    }

    if (snapshot.runCoins !== this.lastRunCoins) {
      this.lastRunCoins = snapshot.runCoins;
      this.hudRunCoins.textContent = `+${snapshot.runCoins}`;
    }

    if (snapshot.speedKmh !== this.lastSpeed) {
      this.lastSpeed = snapshot.speedKmh;
      this.hudSpeed.textContent = snapshot.speedKmh.toString();
    }

    if (snapshot.difficultyTier !== this.lastTier) {
      this.lastTier = snapshot.difficultyTier;
      this.hudTier.textContent = `LVL ${snapshot.difficultyTier} • ${snapshot.tierName}`;
    }

    if (snapshot.combo !== this.lastCombo) {
      this.lastCombo = snapshot.combo;
      this.hudCombo.classList.toggle('hidden', snapshot.combo <= 1);
      if (snapshot.combo > 1) {
        this.hudComboText.textContent = `x${snapshot.combo}`;
        this.hudCombo.classList.remove('pop');
        void this.hudCombo.offsetWidth;
        this.hudCombo.classList.add('pop');
      }
    }

    if (snapshot.combo > 1) {
      this.hudComboBar.style.transform = `scaleX(${snapshot.comboTimerRatio.toFixed(3)})`;
    }

    this.hudNitroBar.style.transform = `scaleX(${Math.max(0, Math.min(1, snapshot.nitroRatio)).toFixed(3)})`;
    if (snapshot.nitroActive !== this.lastNitroActive) {
      this.lastNitroActive = snapshot.nitroActive;
      this.hudNitroBar.classList.toggle('boosting', snapshot.nitroActive);
    }

    if (snapshot.braking !== this.lastBraking) {
      this.lastBraking = snapshot.braking;
      this.hudBrakePill.classList.toggle('active', snapshot.braking);
    }

    if (snapshot.hasShield !== this.lastShield) {
      this.lastShield = snapshot.hasShield;
      this.hudShield.classList.toggle('hidden', !snapshot.hasShield);
    }

    // Mission HUD updates
    const m = snapshot.mission;
    this.hudMission.classList.toggle('hidden', !m);
    if (m) {
      this.hudMissionTitle.textContent = m.title;
      if (m.progressText !== this.lastMissionText) {
        this.lastMissionText = m.progressText;
        this.hudMissionText.textContent = m.progressText;
      }
      this.hudMissionBar.style.transform = `scaleX(${Math.max(0, Math.min(1, m.progressRatio)).toFixed(3)})`;
      this.hudMission.classList.toggle('urgent', m.urgent);

      if (m.timeLeftSec !== null) {
        const secs = Math.ceil(m.timeLeftSec);
        const tStr = `⏱ ${secs}s`;
        this.hudMissionTimer.classList.remove('hidden');
        if (tStr !== this.lastMissionTimeStr) {
          this.lastMissionTimeStr = tStr;
          this.hudMissionTimer.textContent = tStr;
        }
      } else {
        this.hudMissionTimer.classList.add('hidden');
      }
    }

    // Top-pinned VS Computer / VS Friend Live Race Bar
    const r = snapshot.race;
    this.hudRace.classList.toggle('hidden', !r);
    if (r) {
      const pPct = Math.max(2, Math.min(98, (r.playerDistanceM / r.finishDistanceM) * 100));
      const aiPct = Math.max(2, Math.min(98, (r.rivalDistanceM / r.finishDistanceM) * 100));
      this.hudRacePlayerDot.style.left = `${pPct.toFixed(1)}%`;
      this.hudRaceAiDot.style.left = `${aiPct.toFixed(1)}%`;
      this.hudRaceAiDot.textContent = r.rivalIcon ?? '🤖';

      this.hudRaceRank.textContent = r.playerRank === 1 ? '1ST PLACE' : '2ND PLACE';
      this.hudRaceRank.classList.toggle('second', r.playerRank === 2);
      const rem = Math.max(0, r.finishDistanceM - r.playerDistanceM);
      const rivalName = r.rivalLabel ?? 'AI';
      const gapText =
        Math.abs(r.gapMeters) < 4
          ? 'NECK & NECK'
          : r.gapMeters > 0
            ? `YOU +${r.gapMeters}m AHEAD`
            : `${rivalName} +${Math.abs(r.gapMeters)}m AHEAD`;
      this.hudRaceGap.textContent = `${gapText} • ${rem}m LEFT`;
    }
  }

  setNetworkStatus(status: NetworkStatus, detail?: string): void {
    const label =
      status === 'online'
        ? '🟢 ONLINE'
        : status === 'connecting'
          ? '🟡 CONNECTING...'
          : detail
            ? `🔴 ${detail.toUpperCase()}`
            : '🔴 OFFLINE — RETRY';
    this.dashMpStatus.textContent = label;
    this.friendsMpStatus.textContent = label;
  }

  showFriendsNotice(message: string, kind: 'info' | 'success' | 'error' = 'info'): void {
    this.friendsNotice.textContent = message;
    this.friendsNotice.className = `friends-notice ${kind}`;
    this.friendsNotice.classList.remove('hidden');
  }

  showIncomingFriendRequest(req: IncomingFriendRequest): void {
    this.activePopup = { kind: 'friend_req', req };
    this.applyAvatarBadge(this.mpPopupAvatar, this.getAvatarOption(req.avatarId));
    this.mpPopupTitle.textContent = 'FRIEND REQUEST 👋';
    this.mpPopupDesc.textContent = `${req.name} (${req.fromId}) wants to be friends!`;
    this.mpPopup.classList.remove('hidden');
  }

  showIncomingRaceInvite(invite: IncomingRaceInvite): void {
    this.activePopup = { kind: 'race_invite', invite };
    this.applyAvatarBadge(this.mpPopupAvatar, this.getAvatarOption(invite.from.avatarId));
    this.mpPopupTitle.textContent = '2P RACE CHALLENGE 🏁';
    this.mpPopupDesc.textContent = `${invite.from.name} (${invite.from.playerId}) challenged you to ${invite.finishM}m!`;
    this.mpPopup.classList.remove('hidden');
  }

  hideIncomingPopup(): void {
    this.activePopup = null;
    this.mpPopup.classList.add('hidden');
  }

  setCountdown(text: string | null): void {
    if (!text) {
      this.raceCountdown.classList.add('hidden');
      return;
    }
    this.raceCountdownNum.textContent = text;
    this.raceCountdown.classList.remove('hidden');
  }

  renderFriends(): void {
    const data = this.storage.getData();
    this.friendsMyId.textContent = data.profile.playerId;
    this.friendsList.innerHTML = '';

    if (data.friends.length === 0) {
      this.friendsList.innerHTML =
        '<div class="friends-empty">No friends added yet! Share your ID above or enter your friend’s ID to add &amp; race them live.</div>';
      return;
    }

    for (const friend of data.friends) {
      const av = this.getAvatarOption(friend.avatarId);
      const row = document.createElement('div');
      row.className = 'friend-row';
      row.innerHTML = `
        <div class="friend-left">
          <span class="avatar-badge avatar-sm" style="--av-from:${av.bgFrom};--av-to:${av.bgTo};--av-ring:${av.ring}">${av.icon}</span>
          <div class="friend-meta">
            <span class="friend-name">${friend.name}</span>
            <span class="friend-sub">${friend.playerId} • W:${friend.wins} - L:${friend.losses}</span>
          </div>
        </div>
        <div class="friend-actions">
          <button type="button" class="btn btn-primary btn-sm btn-race-friend">🏁 RACE</button>
          <button type="button" class="btn btn-ghost btn-sm btn-remove-friend" title="Remove Friend">✕</button>
        </div>
      `;

      row.querySelector('.btn-race-friend')?.addEventListener('click', () => {
        this.actions.onChallengeFriend(friend.playerId);
      });
      row.querySelector('.btn-remove-friend')?.addEventListener('click', () => {
        this.actions.onRemoveFriend(friend.playerId);
      });

      this.friendsList.appendChild(row);
    }
  }

  showLevelComplete(summary: LevelCompleteSummary): void {
    if (summary.isFriendRaceResult) {
      const { won, friendName } = summary.isFriendRaceResult;
      this.lcKicker.textContent = won ? 'ONLINE 2P VICTORY' : 'ONLINE 2P FINISH';
      this.lcTitle.textContent = won ? `YOU BEAT ${friendName}! 🏆` : `${friendName} WON! 🏁`;
      this.lcReward.textContent = `+${summary.rewardCoins} COINS`;
      this.lcScore.textContent = summary.score.toLocaleString();
      this.lcNearMisses.textContent = summary.nearMisses.toString();
      this.lcRunCoins.textContent = `+${summary.runCoins}`;
      this.lcTotalCoins.textContent = summary.totalCoins.toLocaleString();
      this.btnLcNext.textContent = `↻ REMATCH ${friendName}`;
      return;
    }

    if (summary.isAiRaceWin) {
      this.lcKicker.textContent = '1V1 STREET VICTORY';
      this.lcTitle.textContent = 'YOU BEAT THE COMPUTER! 🏆';
      this.lcReward.textContent = `+${summary.rewardCoins} COINS`;
      this.lcScore.textContent = summary.score.toLocaleString();
      this.lcNearMisses.textContent = summary.nearMisses.toString();
      this.lcRunCoins.textContent = `+${summary.runCoins}`;
      this.lcTotalCoins.textContent = summary.totalCoins.toLocaleString();
      this.btnLcNext.textContent = '↻ RACE AI AGAIN';
      return;
    }

    this.lcKicker.textContent = `LEVEL ${summary.levelId} CLEARED`;
    this.lcTitle.textContent = summary.levelTitle;
    this.lcReward.textContent = `+${summary.rewardCoins} COINS`;
    this.lcScore.textContent = summary.score.toLocaleString();
    this.lcNearMisses.textContent = summary.nearMisses.toString();
    this.lcRunCoins.textContent = `+${summary.runCoins}`;
    this.lcTotalCoins.textContent = summary.totalCoins.toLocaleString();
    this.btnLcNext.textContent = summary.hasNextLevel
      ? `▶ NEXT LEVEL (LVL ${summary.levelId + 1})`
      : '🏆 REPLAY OR ENDLESS';
  }

  showGameOver(summary: RunSummary): void {
    this.goNewBest.classList.toggle('hidden', !summary.isNewBest);
    this.goKicker.textContent = summary.failReason ? summary.failReason : 'WIPED OUT';
    this.goTitle.textContent =
      summary.mode === 'vs_ai'
        ? summary.failReason
          ? 'COMPUTER WINS! 🤖'
          : 'CRASHED OUT'
        : summary.mode === 'career'
          ? `LEVEL ${summary.levelId} FAILED`
          : 'RUN OVER';
    this.goScore.textContent = summary.score.toLocaleString();
    this.goBest.textContent = summary.highScore.toLocaleString();
    this.goNearMisses.textContent = summary.nearMisses.toString();
    this.goCoins.textContent = `+${summary.coinsEarned}`;
    this.goTotalCoins.textContent = summary.totalCoins.toLocaleString();
    this.goCombo.textContent = `x${summary.maxCombo}`;
    this.goTier.textContent = `LVL ${summary.tierReached}`;
  }

  /* ===========================
     CAREER LEVELS SELECTOR
     =========================== */
  renderLevels(): void {
    const data = this.storage.getData();
    this.levelsCoins.textContent = data.coins.toLocaleString();
    this.levelsGrid.innerHTML = '';

    for (const lvl of CAREER_LEVELS) {
      const unlocked = lvl.id <= data.highestUnlockedLevel;
      const completed = data.completedLevelIds.includes(lvl.id);
      const selected = data.selectedLevelId === lvl.id && data.selectedMode === 'career';

      const card = document.createElement('button');
      card.type = 'button';
      card.disabled = !unlocked;
      card.className = `level-card${selected ? ' selected' : ''}${completed ? ' completed' : ''}`;

      const statusTag = completed
        ? '<span class="level-status-tag done">CLEARED ★</span>'
        : unlocked
          ? '<span class="level-status-tag">PLAYABLE</span>'
          : '<span class="level-status-tag">🔒 LOCKED</span>';

      card.innerHTML = `
        <div class="level-card-top">
          <span class="level-num">LEVEL ${lvl.id}</span>
          ${statusTag}
        </div>
        <div class="level-card-title">${lvl.title}</div>
        <div class="level-card-sub">${lvl.subtitle}</div>
        <div class="level-card-foot">
          <span class="cyan-text">${lvl.badge}</span>
          <span class="gold-text">+${lvl.rewardCoins} ●</span>
        </div>
      `;

      card.addEventListener('click', () => {
        if (!unlocked) return;
        this.actions.onSelectLevel(lvl.id);
        this.renderLevels();
        this.syncDashboard();
      });

      this.levelsGrid.appendChild(card);
    }
  }

  /* ===========================
     PROFILE EDITOR
     =========================== */
  private openProfileEditor(): void {
    const { profile } = this.storage.getData();
    this.draftAvatarId = profile.avatarId;
    this.inputDriverName.value = profile.name;
    this.profRuns.textContent = profile.totalRuns.toLocaleString();
    this.profNearMisses.textContent = profile.totalNearMisses.toLocaleString();
    this.profCoins.textContent = profile.totalCoinsCollected.toLocaleString();
    this.applyAvatarBadge(this.profilePreviewAvatar, this.getAvatarOption(this.draftAvatarId));
    this.renderAvatarGrid();
  }

  private renderAvatarGrid(): void {
    this.avatarGrid.innerHTML = '';
    for (const av of AVATAR_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `avatar-option${av.id === this.draftAvatarId ? ' selected' : ''}`;
      btn.innerHTML = `
        <span class="avatar-badge avatar-md" style="--av-from:${av.bgFrom};--av-to:${av.bgTo};--av-ring:${av.ring}">${av.icon}</span>
        <span class="avatar-option-label">${av.label}</span>
      `;
      btn.addEventListener('click', () => {
        this.actions.onPreviewClickSound();
        this.draftAvatarId = av.id;
        this.applyAvatarBadge(this.profilePreviewAvatar, av);
        this.renderAvatarGrid();
      });
      this.avatarGrid.appendChild(btn);
    }
  }

  /* ===========================
     GARAGE (TWO-STEP PREVIEW + "ARE YOU SURE?")
     =========================== */
  setGarageTab(tab: GarageTab): void {
    this.tabCars.classList.toggle('active', tab === 'cars');
    this.tabAlloys.classList.toggle('active', tab === 'alloys');
    this.tabPaint.classList.toggle('active', tab === 'paint');
    this.tabUpgrades.classList.toggle('active', tab === 'upgrades');

    this.paneCars.classList.toggle('hidden', tab !== 'cars');
    this.paneAlloys.classList.toggle('hidden', tab !== 'alloys');
    this.panePaint.classList.toggle('hidden', tab !== 'paint');
    this.paneUpgrades.classList.toggle('hidden', tab !== 'upgrades');
  }

  clearPendingAndRenderGarage(): void {
    this.pending = null;
    this.renderGarage();
  }

  renderGarage(): void {
    const data = this.storage.getData();
    this.garageCoins.textContent = data.coins.toLocaleString();

    // Compute what is currently shown in the LIVE SHOWROOM (either equipped OR active preview!)
    let previewCar = this.getCarById(data.selectedCarId);
    let previewAlloy = this.getAlloyById(data.selectedAlloyId);
    let previewPaint = this.storage.getCarPaint(previewCar.id);
    let previewNitroLvl = data.upgrades.nitro;

    if (this.pending?.kind === 'car') {
      previewCar = this.getCarById(this.pending.carId);
      previewPaint = this.storage.getCarPaint(previewCar.id);
    } else if (this.pending?.kind === 'alloy') {
      previewAlloy = this.getAlloyById(this.pending.alloyId);
    } else if (this.pending?.kind === 'paint') {
      previewCar = this.getCarById(this.pending.carId);
      previewPaint = this.pending.paint;
    } else if (this.pending?.kind === 'paint-reset') {
      previewCar = this.getCarById(this.pending.carId);
      previewPaint = {
        primary: previewCar.bodyPrimary,
        secondary: previewCar.bodySecondary,
        accent: previewCar.accentGlow,
        gradientAngle: 135,
      };
    } else if (this.pending?.kind === 'upgrade' && this.pending.key === 'nitro') {
      previewNitroLvl = Math.min(MAX_UPGRADE_LEVEL, data.upgrades.nitro + 1);
    }

    const tanksCount = getNitroCylinderCount(previewNitroLvl);

    this.showcasePreviewPill.classList.toggle('hidden', this.pending === null);
    this.showcaseCarName.textContent = previewCar.name;
    this.showcaseAlloyLabel.textContent = `🛞 ${previewAlloy.name}`;
    this.showcaseNosLabel.textContent = `⚡ ${tanksCount}x NITRO ${tanksCount > 1 ? 'CYLINDERS' : 'CYLINDER'} (LV.${previewNitroLvl})`;

    this.garageSidePreview.innerHTML = buildSideProfileCarSvg(
      previewCar,
      previewPaint,
      previewAlloy,
      previewNitroLvl,
      'garage-side'
    );
    this.garageTopPreview.innerHTML = buildTopDownCarSvg(
      previewCar,
      previewPaint,
      previewAlloy,
      previewNitroLvl,
      54,
      90,
      'garage-top'
    );

    this.renderConfirmBar();
    this.syncPaintInputs(previewPaint);
    this.renderCarsGrid();
    this.renderAlloysGrid();
    this.renderUpgradesList();
  }

  private renderConfirmBar(): void {
    if (!this.pending) {
      this.confirmBar.classList.add('hidden');
      return;
    }

    const data = this.storage.getData();
    this.confirmBar.classList.remove('hidden');
    let title = 'ARE YOU SURE?';
    let desc = '';
    let canConfirm = true;
    let confirmLabel = '✓ YES, CONFIRM';

    if (this.pending.kind === 'car') {
      const car = this.getCarById(this.pending.carId);
      const owned = data.unlockedCarIds.includes(car.id);
      if (owned) {
        title = `EQUIP ${car.name}?`;
        desc = 'Previewing on showroom. Confirm to switch to this car?';
      } else {
        title = `BUY ${car.name}?`;
        desc = `Cost: ${car.cost} Coins • Confirm purchase & equip?`;
        canConfirm = data.coins >= car.cost;
        confirmLabel = canConfirm ? `✓ BUY (${car.cost} ●)` : `NEED ${car.cost - data.coins} MORE ●`;
      }
    } else if (this.pending.kind === 'alloy') {
      const alloy = this.getAlloyById(this.pending.alloyId);
      const owned = data.unlockedAlloyIds.includes(alloy.id);
      if (owned) {
        title = `MOUNT ${alloy.name} ALLOYS?`;
        desc = 'Look at the preview above! Confirm to install these alloys?';
      } else {
        title = `BUY ${alloy.name} ALLOYS?`;
        desc = `Previewing live on your car • Cost: ${alloy.cost} Coins. Are you sure?`;
        canConfirm = data.coins >= alloy.cost;
        confirmLabel = canConfirm ? `✓ BUY (${alloy.cost} ●)` : `NEED ${alloy.cost - data.coins} MORE ●`;
      }
    } else if (this.pending.kind === 'paint') {
      title = `APPLY ${this.pending.label.toUpperCase()}?`;
      desc = 'Custom gradient preview active. Confirm to save this paint job?';
      confirmLabel = '✓ SAVE PAINT';
    } else if (this.pending.kind === 'paint-reset') {
      title = 'RESET TO FACTORY PAINT?';
      desc = 'Are you sure you want to restore this car’s default colors?';
      confirmLabel = '✓ YES, RESET';
    } else if (this.pending.kind === 'upgrade') {
      const key = this.pending.key;
      const curLvl = data.upgrades[key];
      const nextLvl = curLvl + 1;
      const cost = this.storage.getUpgradeCost(key) ?? 0;
      const label = key === 'nitro' ? 'NITRO TANK' : key === 'tyres' ? 'PRO TYRES' : 'TURBO ENGINE';
      const extraHint =
        key === 'nitro'
          ? ` (${getNitroCylinderCount(curLvl)}→${getNitroCylinderCount(nextLvl)} Rear Cylinders!)`
          : '';
      title = `UPGRADE ${label} TO LV.${nextLvl}?`;
      desc = `Cost: ${cost} Coins${extraHint} • Are you sure?`;
      canConfirm = data.coins >= cost;
      confirmLabel = canConfirm ? `✓ UPGRADE (${cost} ●)` : `NEED ${cost - data.coins} MORE ●`;
    }

    this.confirmTitle.textContent = title;
    this.confirmDesc.textContent = desc;
    this.btnConfirmYes.disabled = !canConfirm;
    this.btnConfirmYes.textContent = confirmLabel;
  }

  private renderCarsGrid(): void {
    const data = this.storage.getData();
    const activeAlloy = this.getAlloyById(data.selectedAlloyId);
    this.garageGrid.innerHTML = '';

    for (const car of CAR_STYLES) {
      const unlocked = data.unlockedCarIds.includes(car.id);
      const selected = data.selectedCarId === car.id;
      const isPreviewing = this.pending?.kind === 'car' && this.pending.carId === car.id;
      const canAfford = data.coins >= car.cost;
      const paint = this.storage.getCarPaint(car.id);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `garage-card${selected ? ' selected' : ''}${isPreviewing ? ' previewing' : ''}`;
      card.style.setProperty('--car-accent', paint.accent);

      let statusMarkup = '';
      if (isPreviewing) {
        statusMarkup = '<span class="car-status cost affordable">👁 PREVIEWING</span>';
      } else if (selected) {
        statusMarkup = '<span class="car-status equipped">EQUIPPED</span>';
      } else if (unlocked) {
        statusMarkup = '<span class="car-status owned">PREVIEW / SELECT</span>';
      } else {
        statusMarkup = `<span class="car-status cost${canAfford ? ' affordable' : ''}">● ${car.cost}</span>`;
      }

      card.innerHTML = `
        <div class="car-preview">${buildTopDownCarSvg(car, paint, activeAlloy, data.upgrades.nitro, 38, 66, `card-${car.id}`)}</div>
        <div class="car-meta">
          <div class="car-name">${car.name}</div>
          <div class="car-tagline">${car.tagline}</div>
          ${statusMarkup}
        </div>
      `;

      card.addEventListener('click', () => {
        if (selected && !this.pending) return;
        this.actions.onPreviewClickSound();
        this.pending = { kind: 'car', carId: car.id };
        this.renderGarage();
      });

      this.garageGrid.appendChild(card);
    }
  }

  private renderAlloysGrid(): void {
    const data = this.storage.getData();
    this.alloysGrid.innerHTML = '';

    for (const alloy of ALLOY_OPTIONS) {
      const unlocked = data.unlockedAlloyIds.includes(alloy.id);
      const selected = data.selectedAlloyId === alloy.id;
      const isPreviewing = this.pending?.kind === 'alloy' && this.pending.alloyId === alloy.id;
      const canAfford = data.coins >= alloy.cost;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `garage-card${selected ? ' selected' : ''}${isPreviewing ? ' previewing' : ''}`;
      card.style.setProperty('--car-accent', alloy.lipColor);

      let statusMarkup = '';
      if (isPreviewing) {
        statusMarkup = '<span class="car-status cost affordable">👁 TRYING ON CAR</span>';
      } else if (selected) {
        statusMarkup = '<span class="car-status equipped">MOUNTED</span>';
      } else if (unlocked) {
        statusMarkup = '<span class="car-status owned">PREVIEW / MOUNT</span>';
      } else {
        statusMarkup = `<span class="car-status cost${canAfford ? ' affordable' : ''}">● ${alloy.cost}</span>`;
      }

      card.innerHTML = `
        <div class="alloy-preview-box">${buildAlloyIconSvg(alloy, 44)}</div>
        <div class="car-meta">
          <div class="car-name">${alloy.name}</div>
          <div class="car-tagline">${alloy.tagline}</div>
          ${statusMarkup}
        </div>
      `;

      card.addEventListener('click', () => {
        if (selected && !this.pending) return;
        this.actions.onPreviewClickSound();
        this.pending = { kind: 'alloy', alloyId: alloy.id };
        this.renderGarage();
      });

      this.alloysGrid.appendChild(card);
    }
  }

  private renderPaintPresets(): void {
    this.paintPresets.innerHTML = '';
    for (const preset of PAINT_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'paint-preset-btn';
      btn.innerHTML = `
        <span class="preset-swatch" style="background:linear-gradient(${preset.gradientAngle}deg, ${preset.secondary}, ${preset.primary} 65%, #0f172a);box-shadow:0 0 10px ${preset.accent}55;"></span>
        <span>${preset.name}</span>
      `;
      btn.addEventListener('click', () => {
        this.actions.onPreviewClickSound();
        const carId = this.storage.getData().selectedCarId;
        this.pending = {
          kind: 'paint',
          carId,
          label: `${preset.name} Paint`,
          paint: {
            primary: preset.primary,
            secondary: preset.secondary,
            accent: preset.accent,
            gradientAngle: preset.gradientAngle,
          },
        };
        this.renderGarage();
      });
      this.paintPresets.appendChild(btn);
    }
  }

  private syncPaintInputs(paint: CarPaint): void {
    this.paintPrimaryPicker.value = paint.primary;
    if (document.activeElement !== this.paintPrimaryHex) {
      this.paintPrimaryHex.value = paint.primary.toUpperCase();
      this.paintPrimaryHex.classList.remove('invalid');
    }

    this.paintSecondaryPicker.value = paint.secondary;
    if (document.activeElement !== this.paintSecondaryHex) {
      this.paintSecondaryHex.value = paint.secondary.toUpperCase();
      this.paintSecondaryHex.classList.remove('invalid');
    }

    this.paintAccentPicker.value = paint.accent;
    if (document.activeElement !== this.paintAccentHex) {
      this.paintAccentHex.value = paint.accent.toUpperCase();
      this.paintAccentHex.classList.remove('invalid');
    }

    this.paintAngleRange.value = String(Math.round(paint.gradientAngle));
    this.paintAngleVal.textContent = `${Math.round(paint.gradientAngle)}°`;
  }

  private bindPaintControls(): void {
    const queueCustomPaint = (partial: Partial<CarPaint>): void => {
      const carId = this.storage.getData().selectedCarId;
      const base =
        this.pending?.kind === 'paint' && this.pending.carId === carId
          ? this.pending.paint
          : this.storage.getCarPaint(carId);
      this.pending = {
        kind: 'paint',
        carId,
        label: 'Custom Gradient',
        paint: { ...base, ...partial },
      };
      this.renderGarage();
    };

    const wirePair = (
      picker: HTMLInputElement,
      hex: HTMLInputElement,
      field: 'primary' | 'secondary' | 'accent'
    ): void => {
      picker.addEventListener('input', () => {
        const val = picker.value;
        hex.value = val.toUpperCase();
        hex.classList.remove('invalid');
        queueCustomPaint({ [field]: val });
      });

      hex.addEventListener('input', () => {
        let raw = hex.value.trim();
        if (raw.length > 0 && !raw.startsWith('#')) {
          raw = `#${raw}`;
        }
        if (isValidHexColor(raw)) {
          hex.classList.remove('invalid');
          picker.value = raw.toLowerCase();
          queueCustomPaint({ [field]: raw.toLowerCase() });
        } else {
          hex.classList.add('invalid');
        }
      });
    };

    wirePair(this.paintPrimaryPicker, this.paintPrimaryHex, 'primary');
    wirePair(this.paintSecondaryPicker, this.paintSecondaryHex, 'secondary');
    wirePair(this.paintAccentPicker, this.paintAccentHex, 'accent');

    this.paintAngleRange.addEventListener('input', () => {
      const angle = Number(this.paintAngleRange.value) || 135;
      this.paintAngleVal.textContent = `${angle}°`;
      queueCustomPaint({ gradientAngle: angle });
    });

    this.getEl('btn-paint-reset').addEventListener('click', () => {
      this.actions.onPreviewClickSound();
      this.pending = { kind: 'paint-reset', carId: this.storage.getData().selectedCarId };
      this.renderGarage();
    });
  }

  private renderUpgradesList(): void {
    const data = this.storage.getData();
    const nitroDurations = [2.6, 3.6, 4.8, 6.1, 7.5];

    const specs: {
      key: UpgradeKey;
      icon: string;
      title: string;
      desc: (lvl: number) => string;
    }[] = [
      {
        key: 'nitro',
        icon: '⚡',
        title: 'NITRO CYLINDERS',
        desc: (lvl) => {
          const cur = nitroDurations[lvl - 1];
          const next = nitroDurations[lvl];
          const curT = getNitroCylinderCount(lvl);
          const nextT = next ? getNitroCylinderCount(lvl + 1) : curT;
          return next
            ? `${curT}x → ${nextT}x Rear NOS Tank • Burn ${cur.toFixed(1)}s → ${next.toFixed(1)}s`
            : `Max ${curT}x Quad NOS Tanks • ${cur.toFixed(1)}s burn!`;
        },
      },
      {
        key: 'tyres',
        icon: '🛞',
        title: 'PRO TYRES & BRAKES',
        desc: (lvl) =>
          lvl < MAX_UPGRADE_LEVEL
            ? `Grip +${(lvl - 1) * 9}% → +${lvl * 9}% • Sharper handling & braking`
            : `Max street-slick grip +36% & ultra-responsive brakes!`,
      },
      {
        key: 'engine',
        icon: '⚙',
        title: 'TURBO ENGINE',
        desc: (lvl) =>
          lvl < MAX_UPGRADE_LEVEL
            ? `Top speed +${Math.round((lvl - 1) * 6.5)}% → +${Math.round(lvl * 6.5)}% • Quad boost at Lv.4`
            : `Max twin-turbo power +26% & quad exhaust thrusters!`,
      },
    ];

    this.upgradesList.innerHTML = '';

    for (const item of specs) {
      const lvl = data.upgrades[item.key];
      const cost = this.storage.getUpgradeCost(item.key);
      const isMaxed = cost === null;
      const isPreviewing = this.pending?.kind === 'upgrade' && this.pending.key === item.key;

      const segments = Array.from({ length: MAX_UPGRADE_LEVEL }, (_, idx) =>
        `<span class="upgrade-seg${idx < lvl ? ' filled' : ''}"></span>`
      ).join('');

      const card = document.createElement('div');
      card.className = `upgrade-card${isPreviewing ? ' previewing' : ''}`;
      card.innerHTML = `
        <div class="upgrade-info">
          <div class="upgrade-header">
            <span class="upgrade-icon">${item.icon}</span>
            <span class="upgrade-title">${item.title}</span>
            <span class="upgrade-lvl-tag">LV.${lvl}/${MAX_UPGRADE_LEVEL}</span>
          </div>
          <div class="upgrade-desc">${item.desc(lvl)}</div>
          <div class="upgrade-bars">${segments}</div>
        </div>
        <button
          type="button"
          class="upgrade-buy-btn${isMaxed ? ' maxed' : ''}"
          ${isMaxed ? 'disabled' : ''}
        >
          ${isMaxed ? 'MAXED ★' : isPreviewing ? '👁 CONFIRM ▲' : `PREVIEW ● ${cost}`}
        </button>
      `;

      const buyBtn = card.querySelector('button');
      if (buyBtn && !isMaxed) {
        buyBtn.addEventListener('click', () => {
          this.actions.onPreviewClickSound();
          this.pending = { kind: 'upgrade', key: item.key };
          this.renderGarage();
        });
      }

      this.upgradesList.appendChild(card);
    }
  }

  private handleConfirmYes(): void {
    if (!this.pending) return;
    const action = this.pending;
    this.pending = null;

    if (action.kind === 'car') {
      this.actions.onConfirmCar(action.carId);
    } else if (action.kind === 'alloy') {
      this.actions.onConfirmAlloy(action.alloyId);
    } else if (action.kind === 'paint') {
      this.actions.onConfirmPaint(action.carId, action.paint);
    } else if (action.kind === 'paint-reset') {
      this.actions.onConfirmPaintReset(action.carId);
    } else if (action.kind === 'upgrade') {
      this.actions.onConfirmUpgrade(action.key);
    }
  }

  private getCarById(id: string): CarStyle {
    return CAR_STYLES.find((c) => c.id === id) ?? CAR_STYLES[0];
  }

  private getAlloyById(id: AlloyStyleId): AlloyOption {
    return ALLOY_OPTIONS.find((a) => a.id === id) ?? ALLOY_OPTIONS[0];
  }

  private getAvatarOption(avatarId: string): AvatarOption {
    return AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];
  }

  private applyAvatarBadge(el: HTMLElement, av: AvatarOption): void {
    el.textContent = av.icon;
    el.style.setProperty('--av-from', av.bgFrom);
    el.style.setProperty('--av-to', av.bgTo);
    el.style.setProperty('--av-ring', av.ring);
  }

  private bindButtons(): void {
    this.getEl('btn-play').addEventListener('click', () => this.actions.onStartRun());
    this.getEl('btn-garage').addEventListener('click', () => this.actions.onOpenGarage('cars'));
    this.getEl('btn-dash-tyres').addEventListener('click', () => this.actions.onOpenGarage('alloys'));
    this.dashCarStage.addEventListener('click', () => this.actions.onOpenGarage('alloys'));
    this.getEl('btn-open-levels').addEventListener('click', () => this.actions.onOpenLevels());
    this.getEl('btn-profile').addEventListener('click', () => this.actions.onOpenProfile());
    this.getEl('btn-menu-mute').addEventListener('click', () => this.actions.onToggleMute());

    this.btnModeCareer.addEventListener('click', () => this.actions.onSelectMode('career'));
    this.btnModeAi.addEventListener('click', () => this.actions.onSelectMode('vs_ai'));
    this.btnModeFriend.addEventListener('click', () => this.actions.onSelectMode('vs_friend'));
    this.btnModeEndless.addEventListener('click', () => this.actions.onSelectMode('endless'));

    this.getEl('btn-dash-friends').addEventListener('click', () => this.actions.onOpenFriends());
    this.getEl('btn-friends-back').addEventListener('click', () => this.actions.onBackToMenu());
    this.getEl('btn-mp-reconnect').addEventListener('click', () => this.actions.onReconnectMultiplayer());

    this.getEl('btn-copy-id').addEventListener('click', () => {
      const id = this.storage.getData().profile.playerId;
      void navigator.clipboard?.writeText(id).catch(() => {});
      const btn = this.getEl('btn-copy-id');
      btn.textContent = '✓ COPIED!';
      this.showFriendsNotice(`Copied your Driver ID: ${id} — send it to your friend!`, 'success');
      window.setTimeout(() => {
        btn.textContent = '📋 COPY ID';
      }, 1800);
    });

    this.getEl('btn-send-friend-req').addEventListener('click', () => {
      const norm = normalizePlayerId(this.inputFriendId.value);
      if (!norm) {
        this.showFriendsNotice('Invalid ID format! Enter 4 digits or NEO-XXXX (e.g. NEO-4821).', 'error');
        return;
      }
      if (norm === this.storage.getData().profile.playerId) {
        this.showFriendsNotice('That is your own Driver ID! Enter your friend’s ID.', 'error');
        return;
      }
      this.actions.onSendFriendRequest(norm);
    });

    this.getEl('btn-save-friend-id').addEventListener('click', () => {
      const norm = normalizePlayerId(this.inputFriendId.value);
      if (!norm) {
        this.showFriendsNotice('Invalid ID format! Enter 4 digits or NEO-XXXX.', 'error');
        return;
      }
      if (norm === this.storage.getData().profile.playerId) {
        this.showFriendsNotice('That is your own Driver ID!', 'error');
        return;
      }
      this.actions.onSaveFriendOffline(norm);
      this.inputFriendId.value = '';
    });

    this.getEl('btn-mp-accept').addEventListener('click', () => {
      if (!this.activePopup) return;
      const p = this.activePopup;
      this.hideIncomingPopup();
      if (p.kind === 'friend_req') {
        this.actions.onRespondFriendRequest(p.req, true);
      } else {
        this.actions.onRespondRaceInvite(p.invite, true);
      }
    });

    this.getEl('btn-mp-decline').addEventListener('click', () => {
      if (!this.activePopup) return;
      const p = this.activePopup;
      this.hideIncomingPopup();
      if (p.kind === 'friend_req') {
        this.actions.onRespondFriendRequest(p.req, false);
      } else {
        this.actions.onRespondRaceInvite(p.invite, false);
      }
    });

    this.getEl('btn-levels-back').addEventListener('click', () => this.actions.onBackToMenu());
    this.getEl('btn-levels-play').addEventListener('click', () => this.actions.onStartRun());

    this.getEl('btn-profile-back').addEventListener('click', () => this.actions.onBackToMenu());
    this.getEl('btn-profile-save').addEventListener('click', () => {
      this.actions.onSaveProfile(this.inputDriverName.value, this.draftAvatarId);
    });

    this.tabCars.addEventListener('click', () => {
      this.actions.onPreviewClickSound();
      this.setGarageTab('cars');
    });
    this.tabAlloys.addEventListener('click', () => {
      this.actions.onPreviewClickSound();
      this.setGarageTab('alloys');
    });
    this.tabPaint.addEventListener('click', () => {
      this.actions.onPreviewClickSound();
      this.setGarageTab('paint');
    });
    this.tabUpgrades.addEventListener('click', () => {
      this.actions.onPreviewClickSound();
      this.setGarageTab('upgrades');
    });

    this.btnConfirmYes.addEventListener('click', () => this.handleConfirmYes());
    this.btnConfirmCancel.addEventListener('click', () => {
      this.actions.onPreviewClickSound();
      this.clearPendingAndRenderGarage();
    });

    this.getEl('btn-garage-back').addEventListener('click', () => this.actions.onBackToMenu());
    this.getEl('btn-garage-play').addEventListener('click', () => this.actions.onStartRun());

    this.getEl('btn-hud-pause').addEventListener('click', () => this.actions.onPause());
    this.getEl('btn-hud-mute').addEventListener('click', () => this.actions.onToggleMute());

    this.getEl('btn-resume').addEventListener('click', () => this.actions.onResume());
    this.getEl('btn-pause-restart').addEventListener('click', () => this.actions.onStartRun());
    this.getEl('btn-pause-menu').addEventListener('click', () => this.actions.onBackToMenu());

    this.btnLcNext.addEventListener('click', () => this.actions.onStartNextLevel());
    this.getEl('btn-lc-garage').addEventListener('click', () => this.actions.onOpenGarage('cars'));
    this.getEl('btn-lc-menu').addEventListener('click', () => this.actions.onBackToMenu());

    this.getEl('btn-restart').addEventListener('click', () => this.actions.onStartRun());
    this.getEl('btn-go-garage').addEventListener('click', () => this.actions.onOpenGarage('cars'));
    this.getEl('btn-go-menu').addEventListener('click', () => this.actions.onBackToMenu());
  }

  private getEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required DOM element: #${id}`);
    return el;
  }
}
