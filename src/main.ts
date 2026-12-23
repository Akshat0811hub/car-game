import './styles/main.css';
import {
  CAREER_LEVELS,
  type AlloyStyleId,
  type CarPaint,
  type GameMode,
  type RemoteRacerSpec,
  type RoadMetrics,
  type UpgradeKey,
} from './types';
import { GameLoop } from './engine/GameLoop';
import { StateMachine } from './engine/StateMachine';
import { InputManager } from './engine/InputManager';
import { rectsOverlap } from './engine/Collision';
import { PlayerCar } from './entities/PlayerCar';
import { RivalCar } from './entities/RivalCar';
import { RemoteRivalCar } from './entities/RemoteRivalCar';
import { ParticleSystem } from './entities/ParticleSystem';
import { HighwayRenderer } from './systems/HighwayRenderer';
import { TrafficSpawner } from './systems/TrafficSpawner';
import { DifficultySystem } from './systems/DifficultySystem';
import { ScoreSystem } from './systems/ScoreSystem';
import { MissionSystem } from './systems/MissionSystem';
import { SoundEngine } from './audio/SoundEngine';
import { Storage } from './ui/Storage';
import { UIManager, type GarageTab } from './ui/UIManager';
import { MultiplayerManager } from './net/MultiplayerManager';

class NeonOverdriveGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private readonly fsm = new StateMachine();
  private readonly storage = new Storage();
  private readonly sound = new SoundEngine();
  private readonly highway = new HighwayRenderer();
  private readonly player = new PlayerCar();
  private readonly rival = new RivalCar();
  private readonly remoteRival = new RemoteRivalCar();
  private readonly spawner = new TrafficSpawner();
  private readonly difficulty = new DifficultySystem();
  private readonly score = new ScoreSystem();
  private readonly mission = new MissionSystem();
  private readonly particles = new ParticleSystem();
  private readonly input: InputManager;
  private readonly ui: UIManager;
  private readonly mp: MultiplayerManager;
  private readonly loop: GameLoop;

  private road: RoadMetrics = {
    canvasWidth: 800,
    canvasHeight: 600,
    roadLeft: 180,
    roadRight: 620,
    roadWidth: 440,
    laneCount: 4,
    laneWidth: 110,
    scale: 1,
  };

  private shakeTimer = 0;
  private shakeIntensity = 0;
  private crashFlashAlpha = 0;
  private exhaustTimer = 0;
  private gameOverInputGuard = 0;
  private currentRoadSpeed = 420;
  private lastAnnouncedTier = 1;

  // Online 2P race state
  private mpCountdownTimer = 0;
  private mpNetSyncTimer = 0;
  private mpCrashPenaltyTimer = 0;
  private mpRaceStartMs = 0;
  private lastFriendOpponentId: string | null = null;

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    if (!canvas) throw new Error('Missing #game-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Unable to acquire 2D canvas context');

    this.canvas = canvas;
    this.ctx = ctx;

    const saved = this.storage.getData();
    this.sound.setMuted(saved.muted);
    this.syncPlayerConfig();

    const nitroBtn = document.getElementById('btn-touch-nitro') as HTMLButtonElement | null;
    const brakeBtn = document.getElementById('btn-touch-brake') as HTMLButtonElement | null;
    this.input = new InputManager(this.canvas, nitroBtn, brakeBtn, {
      onPauseToggle: () => this.togglePause(),
      onMuteToggle: () => this.toggleMute(),
      onSpaceAction: () => this.handleSpaceShortcut(),
      onUserInteraction: () => this.sound.unlock(),
    });

    this.ui = new UIManager(this.storage, {
      onStartRun: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        if (this.storage.getData().selectedMode === 'vs_friend') {
          this.fsm.transition('FRIENDS');
          return;
        }
        this.startNewRun();
      },
      onStartNextLevel: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        const data = this.storage.getData();
        if (this.lastFriendOpponentId && data.selectedMode === 'vs_friend') {
          this.fsm.transition('FRIENDS');
          this.mp.sendRaceChallenge(this.lastFriendOpponentId, this.buildMyRacerSpec(), 2000);
          return;
        }
        if (data.selectedMode === 'vs_ai') {
          this.startNewRun();
          return;
        }
        if (data.selectedLevelId < CAREER_LEVELS.length) {
          this.storage.setModeAndLevel('career', data.selectedLevelId + 1);
          this.startNewRun();
        } else {
          this.fsm.transition('LEVELS');
        }
      },
      onResume: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.resumeRun();
      },
      onPause: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.pauseRun();
      },
      onOpenGarage: (tab?: GarageTab) => {
        this.sound.unlock();
        this.sound.playUiClick();
        if (tab) this.ui.setGarageTab(tab);
        this.fsm.transition('GARAGE');
      },
      onOpenLevels: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.fsm.transition('LEVELS');
      },
      onOpenFriends: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.fsm.transition('FRIENDS');
      },
      onOpenProfile: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.fsm.transition('PROFILE');
      },
      onBackToMenu: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.sound.stopEngine();
        if (this.remoteRival.active) {
          this.mp.abortActiveRace('Opponent returned to menu');
          this.remoteRival.stop();
        }
        this.ui.setCountdown(null);
        this.fsm.transition('MENU');
      },
      onToggleMute: () => this.toggleMute(),
      onSelectMode: (mode: GameMode) => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.storage.setModeAndLevel(mode);
        this.ui.syncDashboard();
      },
      onSelectLevel: (levelId: number) => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.storage.setModeAndLevel('career', levelId);
        this.ui.syncDashboard();
      },
      onConfirmCar: (carId) => this.handleConfirmCar(carId),
      onConfirmAlloy: (alloyId) => this.handleConfirmAlloy(alloyId),
      onConfirmPaint: (carId, paint) => this.handleConfirmPaint(carId, paint),
      onConfirmPaintReset: (carId) => this.handleConfirmPaintReset(carId),
      onConfirmUpgrade: (key) => this.handleConfirmUpgrade(key),
      onSaveProfile: (name, avatarId) => this.handleSaveProfile(name, avatarId),
      onSendFriendRequest: (friendId) => {
        this.sound.unlock();
        this.sound.playUiClick();
        const { profile } = this.storage.getData();
        this.mp.sendFriendRequest(friendId, profile.name, profile.avatarId);
      },
      onSaveFriendOffline: (friendId) => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.storage.addOrUpdateFriend(friendId, friendId, 'cyber-helmet');
        this.ui.renderFriends();
        this.ui.showFriendsNotice(`Saved ${friendId} to your Friends List! Click RACE when they open the game.`, 'success');
      },
      onRemoveFriend: (friendId) => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.storage.removeFriend(friendId);
        this.ui.renderFriends();
      },
      onChallengeFriend: (friendId) => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.mp.sendRaceChallenge(friendId, this.buildMyRacerSpec(), 2000);
      },
      onReconnectMultiplayer: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.mp.connect();
      },
      onRespondFriendRequest: (req, accept) => {
        this.sound.unlock();
        const { profile } = this.storage.getData();
        this.mp.respondFriendRequest(req.fromId, accept, profile.name, profile.avatarId);
        if (accept) {
          this.storage.addOrUpdateFriend(req.fromId, req.name, req.avatarId);
          this.sound.playShieldActivate();
          this.ui.renderFriends();
          this.ui.showFriendsNotice(`${req.name} (${req.fromId}) added to Friends!`, 'success');
        } else {
          this.sound.playUiClick();
        }
      },
      onRespondRaceInvite: (invite, accept) => {
        this.sound.unlock();
        this.storage.addOrUpdateFriend(invite.from.playerId, invite.from.name, invite.from.avatarId);
        this.ui.renderFriends();
        this.mp.respondRaceInvite(invite, accept, this.buildMyRacerSpec());
        if (!accept) this.sound.playUiClick();
      },
      onPreviewClickSound: () => {
        this.sound.unlock();
        this.sound.playUiClick();
      },
    });

    this.mp = new MultiplayerManager(saved.profile.playerId, {
      onStatusChange: (status, detail) => {
        this.ui.setNetworkStatus(status, detail);
      },
      onNotice: (message, kind) => {
        this.ui.showFriendsNotice(message, kind);
      },
      onFriendRequestReceived: (req) => {
        this.sound.playCoin();
        this.ui.showIncomingFriendRequest(req);
      },
      onFriendAccepted: (friend) => {
        this.storage.addOrUpdateFriend(friend.playerId, friend.name, friend.avatarId);
        this.sound.playShieldActivate();
        this.ui.renderFriends();
        this.ui.showFriendsNotice(`${friend.name} (${friend.playerId}) accepted your friend request!`, 'success');
      },
      onFriendDeclined: (name) => {
        this.ui.showFriendsNotice(`${name} declined the friend request.`, 'error');
      },
      onRaceInviteReceived: (invite) => {
        this.sound.playNitroPickup();
        this.ui.showIncomingRaceInvite(invite);
      },
      onRaceStarted: (_raceId, finishM, opponent) => {
        this.storage.addOrUpdateFriend(opponent.playerId, opponent.name, opponent.avatarId);
        this.startOnlineFriendRace(finishM, opponent);
      },
      onRaceDeclined: (name) => {
        this.ui.showFriendsNotice(`${name} declined the race challenge.`, 'error');
      },
      onRemoteState: (packet) => {
        this.remoteRival.applyNetworkState(packet);
      },
      onRemoteFinish: () => {
        if (this.remoteRival.active && this.fsm.is('PLAYING')) {
          this.handleOnlineFriendRaceEnd(false);
        }
      },
      onRemoteAbort: (_raceId, reason) => {
        if (this.remoteRival.active) {
          this.remoteRival.stop();
          this.ui.setCountdown(null);
          this.sound.stopEngine();
          this.fsm.transition('FRIENDS');
          this.ui.showFriendsNotice(reason, 'error');
        }
      },
    });

    this.fsm.subscribe((next) => {
      this.ui.onStateChange(next);
      if (next !== 'PLAYING') {
        this.sound.stopEngine();
      }
    });

    this.handleResize();
    this.player.reset(this.road);
    this.spawner.reset(this.road);

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('blur', this.handleWindowBlur);

    this.loop = new GameLoop(
      (dt) => this.update(dt),
      () => this.render()
    );
    this.loop.start();
  }

  private syncPlayerConfig(): void {
    const data = this.storage.getData();
    const paint = this.storage.getCarPaint(data.selectedCarId);
    this.player.setConfig(data.selectedCarId, paint, data.selectedAlloyId, data.upgrades);
  }

  private buildMyRacerSpec(): RemoteRacerSpec {
    const data = this.storage.getData();
    return {
      playerId: data.profile.playerId,
      name: data.profile.name,
      avatarId: data.profile.avatarId,
      carId: data.selectedCarId,
      paint: this.storage.getCarPaint(data.selectedCarId),
      alloyId: data.selectedAlloyId,
      nitroLevel: data.upgrades.nitro,
    };
  }

  private startOnlineFriendRace(finishM: number, opponent: RemoteRacerSpec): void {
    this.storage.setModeAndLevel('vs_friend');
    this.lastFriendOpponentId = opponent.playerId;

    this.difficulty.reset(14);
    this.mission.startLevel(null);
    this.rival.reset(this.road, false);
    this.remoteRival.start(opponent, finishM, this.road);
    this.score.reset();
    this.particles.clear();
    this.syncPlayerConfig();
    this.player.reset(this.road);
    this.spawner.reset(this.road);
    this.input.clearTransient();
    this.ui.resetHudCache();
    this.ui.hideIncomingPopup();

    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.crashFlashAlpha = 0;
    this.mpCrashPenaltyTimer = 0;
    this.mpNetSyncTimer = 0;
    this.mpCountdownTimer = 2.7;
    this.mpRaceStartMs = performance.now() + 2700;
    this.lastAnnouncedTier = this.difficulty.getState().tier;
    this.currentRoadSpeed = 0;

    this.fsm.transition('PLAYING');
    this.sound.unlock();
    this.sound.playNitroPickup();
    this.sound.startEngine();
    this.loop.resetClock();
    this.ui.showToast(`👥 2P RACE VS ${opponent.name} — ${finishM}m!`);
  }

  private startNewRun(): void {
    if (this.remoteRival.active) {
      this.mp.abortActiveRace();
      this.remoteRival.stop();
    }
    this.mpCountdownTimer = 0;
    this.mpCrashPenaltyTimer = 0;
    this.ui.setCountdown(null);

    const data = this.storage.getData();
    const isCareer = data.selectedMode === 'career';
    const isAiRace = data.selectedMode === 'vs_ai';
    const activeLvl = isCareer
      ? CAREER_LEVELS.find((l) => l.id === data.selectedLevelId) ?? CAREER_LEVELS[0]
      : null;

    this.difficulty.reset(activeLvl ? activeLvl.difficultyStartOffsetSec : isAiRace ? 16 : 0);
    this.mission.startLevel(activeLvl ? activeLvl.id : null);
    this.score.reset();
    this.particles.clear();
    this.syncPlayerConfig();
    this.player.reset(this.road);
    this.rival.reset(this.road, isAiRace);
    this.spawner.reset(this.road);
    this.input.clearTransient();
    this.ui.resetHudCache();

    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.crashFlashAlpha = 0;
    this.lastAnnouncedTier = this.difficulty.getState().tier;
    this.currentRoadSpeed =
      this.difficulty.getState().baseRoadSpeed * this.player.getEngineSpeedMultiplier() * this.road.scale;

    this.fsm.transition('PLAYING');
    this.sound.unlock();
    this.sound.startEngine();
    this.loop.resetClock();

    if (activeLvl) {
      this.ui.showToast(`🏁 LEVEL ${activeLvl.id}: ${activeLvl.title}`);
    } else if (isAiRace) {
      this.ui.showToast('🤖 RACE VS COMPUTER — FIRST TO 2,000m WINS!');
    }
  }

  private pauseRun(): void {
    if (!this.fsm.is('PLAYING')) return;
    this.input.clearTransient();
    this.fsm.transition('PAUSED');
  }

  private resumeRun(): void {
    if (!this.fsm.is('PAUSED')) return;
    this.input.clearTransient();
    this.fsm.transition('PLAYING');
    this.sound.unlock();
    this.sound.startEngine();
    this.loop.resetClock();
  }

  private togglePause(): void {
    if (this.fsm.is('PLAYING')) {
      this.pauseRun();
    } else if (this.fsm.is('PAUSED')) {
      this.resumeRun();
    }
  }

  private toggleMute(): void {
    this.sound.unlock();
    const nextMuted = !this.sound.isMuted();
    this.sound.setMuted(nextMuted);
    this.storage.setMuted(nextMuted);
    this.ui.syncMuteUI(nextMuted);
    if (!nextMuted) {
      this.sound.playUiClick();
    }
  }

  private handleSpaceShortcut(): void {
    if (this.fsm.is('GAME_OVER') && this.gameOverInputGuard <= 0) {
      this.startNewRun();
    } else if (this.fsm.is('MENU')) {
      this.startNewRun();
    }
  }

  private handleConfirmCar(carId: string): void {
    this.sound.unlock();
    if (this.storage.isUnlocked(carId)) {
      this.storage.selectCar(carId);
      this.syncPlayerConfig();
      this.sound.playUiClick();
      this.ui.renderGarage();
      this.ui.syncDashboard();
      return;
    }

    if (this.storage.unlockCar(carId)) {
      this.syncPlayerConfig();
      this.sound.playShieldActivate();
      this.ui.renderGarage();
      this.ui.syncDashboard();
    }
  }

  private handleConfirmAlloy(alloyId: AlloyStyleId): void {
    this.sound.unlock();
    if (this.storage.isAlloyUnlocked(alloyId)) {
      this.storage.selectAlloy(alloyId);
      this.syncPlayerConfig();
      this.sound.playUiClick();
      this.ui.renderGarage();
      this.ui.syncDashboard();
      return;
    }

    if (this.storage.unlockAlloy(alloyId)) {
      this.syncPlayerConfig();
      this.sound.playShieldActivate();
      this.ui.renderGarage();
      this.ui.syncDashboard();
    }
  }

  private handleConfirmPaint(carId: string, paint: CarPaint): void {
    this.sound.unlock();
    this.storage.setCarPaint(carId, paint);
    this.syncPlayerConfig();
    this.sound.playShieldActivate();
    this.ui.renderGarage();
    this.ui.syncDashboard();
  }

  private handleConfirmPaintReset(carId: string): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.storage.resetCarPaint(carId);
    this.syncPlayerConfig();
    this.ui.renderGarage();
    this.ui.syncDashboard();
  }

  private handleConfirmUpgrade(key: UpgradeKey): void {
    this.sound.unlock();
    if (this.storage.buyUpgrade(key)) {
      this.syncPlayerConfig();
      this.sound.playShieldActivate();
      this.ui.renderGarage();
      this.ui.syncDashboard();
    }
  }

  private handleSaveProfile(name: string, avatarId: string): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.storage.updateProfile(name, avatarId);
    this.ui.syncProfileUI();
    this.fsm.transition('MENU');
  }

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden && this.fsm.is('PLAYING')) {
      this.pauseRun();
    }
  };

  private readonly handleWindowBlur = (): void => {
    if (this.fsm.is('PLAYING')) {
      this.pauseRun();
    }
  };

  private readonly handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Generous 4-lane highway width so bigger realistic cars look bold & weave cleanly
    const laneCount = 4;
    const maxDesktopRoad = Math.min(540, Math.max(390, height * 0.62));
    const roadWidth = width < 560 ? Math.max(300, width - 16) : Math.min(maxDesktopRoad, width - 56);
    const roadLeft = Math.round((width - roadWidth) * 0.5);
    const scale = Math.max(0.76, Math.min(1.22, roadWidth / 430));

    this.road = {
      canvasWidth: width,
      canvasHeight: height,
      roadLeft,
      roadRight: roadLeft + roadWidth,
      roadWidth,
      laneCount,
      laneWidth: roadWidth / laneCount,
      scale,
    };

    this.player.syncDimensions(this.road);
    this.rival.syncDimensions(this.road);
    this.remoteRival.syncDimensions(this.road);
    this.spawner.syncResize(this.road);
  };

  private update(dt: number): void {
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.crashFlashAlpha > 0) {
      this.crashFlashAlpha = Math.max(0, this.crashFlashAlpha - dt * 2.4);
    }
    if (this.gameOverInputGuard > 0) {
      this.gameOverInputGuard = Math.max(0, this.gameOverInputGuard - dt);
    }

    const state = this.fsm.state;

    if (state === 'MENU' || state === 'GARAGE' || state === 'PROFILE' || state === 'LEVELS' || state === 'FRIENDS') {
      const idleSpeed = 280 * this.road.scale;
      this.highway.update(dt, idleSpeed, this.road);
      this.particles.update(dt);
      return;
    }

    if (state === 'PAUSED') {
      return;
    }

    if (state === 'GAME_OVER' || state === 'LEVEL_COMPLETE') {
      this.currentRoadSpeed *= Math.exp(-3.5 * dt);
      this.highway.update(dt, this.currentRoadSpeed, this.road);
      this.particles.update(dt);
      return;
    }

    // === PLAYING STATE ===
    // Synchronized 3..2..1..GO countdown before Online 2P Race launches!
    if (this.remoteRival.active && this.mpCountdownTimer > 0) {
      this.mpCountdownTimer = Math.max(0, this.mpCountdownTimer - dt);
      if (this.mpCountdownTimer > 1.8) {
        this.ui.setCountdown('3');
      } else if (this.mpCountdownTimer > 0.9) {
        this.ui.setCountdown('2');
      } else if (this.mpCountdownTimer > 0.15) {
        this.ui.setCountdown('1');
      } else {
        this.ui.setCountdown('GO!');
      }
      if (this.mpCountdownTimer <= 0) {
        this.ui.setCountdown(null);
        this.sound.playShieldActivate();
      }
      this.ui.updateHud({
        score: 0,
        combo: 1,
        comboTimerRatio: 0,
        speedKmh: 0,
        nitroRatio: 1,
        nitroActive: false,
        braking: false,
        hasShield: false,
        runCoins: 0,
        totalCoins: this.storage.getData().coins,
        difficultyTier: 1,
        tierName: '2P RACE',
        mission: null,
        race: this.remoteRival.getHudState(),
      });
      return;
    }

    if (this.mpCrashPenaltyTimer > 0) {
      this.mpCrashPenaltyTimer = Math.max(0, this.mpCrashPenaltyTimer - dt);
    }

    this.difficulty.update(dt);
    const diff = this.difficulty.getState();

    if (diff.tier > this.lastAnnouncedTier) {
      this.lastAnnouncedTier = diff.tier;
      this.ui.showToast(`⚡ LVL ${diff.tier} • ${diff.tierName}`);
      this.sound.playNitroPickup();
    }

    this.player.update(
      dt,
      this.input.getSteerAxis(),
      this.input.getDragTargetX(),
      this.mpCrashPenaltyTimer <= 0 && this.input.isNitroPressed(),
      this.input.isBrakePressed(),
      this.road
    );

    const engineMult = this.player.getEngineSpeedMultiplier();
    const paceMult =
      this.mpCrashPenaltyTimer > 0
        ? 0.18
        : this.player.nitroActive
          ? this.player.getNitroSpeedMultiplier()
          : this.player.braking
            ? this.player.getBrakeSpeedMultiplier()
            : 1.0;

    const rawTargetSpeed = diff.baseRoadSpeed * engineMult * paceMult * this.road.scale;
    // Never come to a complete dead stop while braking — keep a smooth slow roll (~35 km/h min)
    const minRollSpeed = this.mpCrashPenaltyTimer > 0 ? 55 * this.road.scale : 100 * this.road.scale;
    const targetSpeed = Math.max(minRollSpeed, rawTargetSpeed);
    const speedLerp = this.player.braking || this.mpCrashPenaltyTimer > 0 ? 10.5 : 8.0;
    this.currentRoadSpeed += (targetSpeed - this.currentRoadSpeed) * Math.min(1, dt * speedLerp);

    this.highway.update(dt, this.currentRoadSpeed, this.road);
    this.spawner.update(
      dt,
      this.currentRoadSpeed,
      this.road,
      diff,
      this.player.hasShield,
      this.player.x,
      this.player.y
    );

    const unscaledSpeed = this.currentRoadSpeed / this.road.scale;
    const speedKmh = Math.round(unscaledSpeed * 0.34);

    this.score.update(dt, unscaledSpeed, this.player.nitroActive);
    this.particles.update(dt);

    // Exhaust & nitro trail
    this.exhaustTimer -= dt;
    if (this.exhaustTimer <= 0 && !this.player.braking) {
      this.particles.emitExhaust(
        this.player.x,
        this.player.y + this.player.height * 0.5,
        this.player.nitroActive,
        this.road.scale
      );
      this.exhaustTimer = this.player.nitroActive ? 0.02 : 0.055;
    }

    // Engine synth modulation
    const speedNorm = Math.min(1.2, Math.max(0, (unscaledSpeed - 320) / 560));
    this.sound.updateEngine(speedNorm, this.player.nitroActive, this.player.braking);

    // Collisions, pickups, and close calls (Note: AI Rival never collides with Player!)
    const crashed = this.checkCollisions();
    if (crashed) return;

    // Update Online 2-Player Friend Race if active
    if (this.remoteRival.active) {
      const localFinished = this.remoteRival.update(
        dt,
        speedKmh,
        this.currentRoadSpeed,
        this.player.x,
        this.player.y,
        this.player.getHitbox(),
        this.road
      );

      // Stream live position & speed to friend at ~25 Hz
      this.mpNetSyncTimer -= dt;
      if (this.mpNetSyncTimer <= 0) {
        this.mpNetSyncTimer = 0.04;
        const minX = this.road.roadLeft + this.player.width * 0.55;
        const maxX = this.road.roadRight - this.player.width * 0.55;
        const xRatio = (this.player.x - minX) / Math.max(1, maxX - minX);
        this.mp.sendRaceState({
          xRatio,
          distanceM: this.remoteRival.playerDistanceM,
          speedKmh,
          tilt: this.player.tilt,
          nitroActive: this.player.nitroActive,
          braking: this.player.braking,
          staggered: this.mpCrashPenaltyTimer > 0,
        });
      }

      if (localFinished) {
        this.mp.sendRaceFinish(this.remoteRival.playerDistanceM, performance.now() - this.mpRaceStartMs);
        this.handleOnlineFriendRaceEnd(true);
        return;
      }
    }

    // Update AI Rival Race if in VS COMPUTER mode
    if (this.rival.active) {
      const baseCruisingKmh = diff.baseRoadSpeed * engineMult * 0.34;
      const raceWinner = this.rival.update(
        dt,
        baseCruisingKmh,
        speedKmh,
        this.currentRoadSpeed,
        this.player.x,
        this.player.y,
        this.player.getHitbox(),
        this.spawner.trafficPool,
        this.road
      );
      if (raceWinner === 'player') {
        this.handleAiRaceVictory();
        return;
      }
      if (raceWinner === 'ai') {
        this.handleCrash('COMPUTER REACHED THE FINISH LINE FIRST!');
        return;
      }
    }

    // Update Career Mission progress & checkpoints
    const mRes = this.mission.update(dt, this.currentRoadSpeed, speedKmh, this.player.y, this.road);
    if (mRes.checkpointCrossed) {
      const { index, total } = mRes.checkpointCrossed;
      this.sound.playShieldActivate();
      this.particles.emitPickup(this.player.x, this.player.y - 24, '#34d399', this.road.scale);
      this.particles.spawnFloatingText(
        this.player.x,
        this.player.y - this.player.height * 0.7,
        `CHECKPOINT ${index}/${total}!`,
        '#34d399',
        'KEEP PUSHING!',
        this.road.scale * 1.05
      );
    }

    if (mRes.completed) {
      this.handleLevelComplete();
      return;
    }

    if (mRes.failedReason) {
      this.handleCrash(mRes.failedReason);
      return;
    }

    // Update HUD
    this.ui.updateHud({
      score: this.score.getDisplayScore(),
      combo: this.score.combo,
      comboTimerRatio: this.score.getComboTimerRatio(),
      speedKmh,
      nitroRatio: this.player.nitro,
      nitroActive: this.player.nitroActive,
      braking: this.player.braking,
      hasShield: this.player.hasShield,
      runCoins: this.score.runCoins,
      totalCoins: this.storage.getData().coins,
      difficultyTier: diff.tier,
      tierName: diff.tierName,
      mission: this.mission.getHudState(),
      race: this.remoteRival.active ? this.remoteRival.getHudState() : this.rival.getHudState(),
    });
  }

  private checkCollisions(): boolean {
    const playerBox = this.player.getHitbox();

    // 1. Collectibles
    for (const item of this.spawner.collectiblePool) {
      if (!item.active) continue;
      if (rectsOverlap(playerBox, item.getHitbox())) {
        item.active = false;
        if (item.kind === 'coin') {
          this.score.addCoin(1);
          this.storage.addCoins(1);
          this.mission.recordCoins(1);
          this.sound.playCoin();
          this.particles.emitPickup(item.x, item.y, '#fbbf24', this.road.scale);
          this.particles.spawnFloatingText(
            item.x,
            item.y - 12,
            '+1 COIN',
            '#fbbf24',
            '',
            this.road.scale * 0.85
          );
        } else if (item.kind === 'shield') {
          this.player.hasShield = true;
          this.sound.playShieldActivate();
          this.particles.emitPickup(item.x, item.y, '#22d3ee', this.road.scale);
          this.particles.spawnFloatingText(
            item.x,
            item.y - 14,
            'SHIELD ON!',
            '#22d3ee',
            'ABSORBS 1 HIT',
            this.road.scale
          );
        } else {
          this.player.addNitro(0.55);
          this.sound.playNitroPickup();
          this.particles.emitPickup(item.x, item.y, '#e879f9', this.road.scale);
          this.particles.spawnFloatingText(
            item.x,
            item.y - 14,
            'NITRO +55%',
            '#e879f9',
            '',
            this.road.scale
          );
        }
      }
    }

    // 2. Traffic collision & Close Call detection
    for (const car of this.spawner.trafficPool) {
      if (!car.active) continue;

      const carBox = car.getHitbox();
      if (rectsOverlap(playerBox, carBox)) {
        if (this.player.invulnTimer > 0) {
          continue;
        }

        if (this.player.hasShield) {
          this.player.hasShield = false;
          this.player.invulnTimer = 1.35;
          car.active = false;
          this.triggerShake(0.32, 11 * this.road.scale);
          this.sound.playShieldBreak();
          this.particles.emitShieldBreak(this.player.x, this.player.y, this.road.scale);
          this.particles.spawnFloatingText(
            this.player.x,
            this.player.y - 36,
            'SHIELD SAVED!',
            '#22d3ee',
            '',
            this.road.scale
          );
          continue;
        }

        // In Online 2P Friend Race, hitting traffic applies a heavy 2s Wreck Penalty instead of aborting the match!
        if (this.remoteRival.active) {
          car.active = false;
          this.mpCrashPenaltyTimer = 2.0;
          this.player.invulnTimer = 2.4;
          this.triggerShake(0.4, 14 * this.road.scale);
          this.crashFlashAlpha = 0.4;
          this.sound.playCrash();
          this.particles.emitCrash(this.player.x, this.player.y, this.road.scale);
          this.particles.spawnFloatingText(
            this.player.x,
            this.player.y - 36,
            'CRASH PENALTY!',
            '#ff2a6d',
            'SLOWED FOR 2s',
            this.road.scale
          );
          continue;
        }

        this.handleCrash();
        return true;
      }

      if (!car.nearMissed && rectsOverlap(playerBox, car.getNearMissBox(this.road.scale))) {
        const verticalDist = Math.abs(car.y - this.player.y);
        if (verticalDist < (car.height + this.player.height) * 0.48) {
          car.nearMissed = true;
          const { points, combo, coinsBonus } = this.score.registerNearMiss();
          this.storage.addCoins(coinsBonus);
          this.mission.recordNearMiss();
          this.mission.recordCoins(coinsBonus);
          this.player.addNitro(0.11);

          const sparkX = (this.player.x + car.x) * 0.5;
          const sparkY = (this.player.y + car.y) * 0.5;
          const sideDir = this.player.x < car.x ? -1 : 1;

          this.particles.emitNearMissSparks(sparkX, sparkY, sideDir, this.road.scale);
          this.particles.spawnFloatingText(
            this.player.x,
            this.player.y - this.player.height * 0.65,
            `CLOSE CALL! +${coinsBonus} COINS`,
            '#fbbf24',
            `+${points} PTS • COMBO x${combo}`,
            this.road.scale
          );
          this.sound.playNearMiss(combo);
        }
      }
    }

    return false;
  }

  private handleOnlineFriendRaceEnd(playerWon: boolean): void {
    const opponent = this.remoteRival.getSpec();
    const friendName = opponent?.name ?? 'FRIEND';
    const friendId = opponent?.playerId ?? '';

    this.remoteRival.stop();
    this.mp.clearActiveRace();
    this.ui.setCountdown(null);
    this.sound.stopEngine();
    if (playerWon) {
      this.sound.playShieldActivate();
    } else {
      this.sound.playUiClick();
    }
    this.input.clearTransient();

    const rewardCoins = playerWon ? 150 : 40;
    const finalScore = this.score.getDisplayScore();
    this.storage.recordRunStats(finalScore, this.score.nearMisses);
    this.storage.addCoins(rewardCoins);
    if (friendId) {
      this.storage.recordFriendMatchResult(friendId, playerWon);
    }

    this.ui.showLevelComplete({
      levelId: 0,
      levelTitle: '2P FRIEND RACE',
      rewardCoins,
      runCoins: this.score.runCoins,
      totalCoins: this.storage.getData().coins,
      score: finalScore,
      nearMisses: this.score.nearMisses,
      hasNextLevel: false,
      isFriendRaceResult: {
        won: playerWon,
        friendName,
        friendId,
      },
    });
    this.fsm.transition('LEVEL_COMPLETE');
  }

  private handleAiRaceVictory(): void {
    this.sound.stopEngine();
    this.sound.playShieldActivate();
    this.input.clearTransient();

    const rewardCoins = 100;
    const finalScore = this.score.getDisplayScore();
    this.storage.recordRunStats(finalScore, this.score.nearMisses);
    this.storage.addCoins(rewardCoins);

    this.ui.showLevelComplete({
      levelId: 0,
      levelTitle: 'VS COMPUTER RACE',
      rewardCoins,
      runCoins: this.score.runCoins,
      totalCoins: this.storage.getData().coins,
      score: finalScore,
      nearMisses: this.score.nearMisses,
      hasNextLevel: false,
      isAiRaceWin: true,
    });
    this.fsm.transition('LEVEL_COMPLETE');
  }

  private handleLevelComplete(): void {
    const activeLvl = this.mission.getActiveLevel();
    if (!activeLvl) return;

    this.sound.stopEngine();
    this.sound.playShieldActivate();
    this.input.clearTransient();

    const finalScore = this.score.getDisplayScore();
    this.storage.recordRunStats(finalScore, this.score.nearMisses);
    this.storage.completeLevel(activeLvl.id, activeLvl.rewardCoins);

    this.ui.showLevelComplete({
      levelId: activeLvl.id,
      levelTitle: activeLvl.title,
      rewardCoins: activeLvl.rewardCoins,
      runCoins: this.score.runCoins,
      totalCoins: this.storage.getData().coins,
      score: finalScore,
      nearMisses: this.score.nearMisses,
      hasNextLevel: activeLvl.id < CAREER_LEVELS.length,
    });
    this.fsm.transition('LEVEL_COMPLETE');
  }

  private handleCrash(failReason?: string): void {
    this.sound.stopEngine();
    this.sound.playCrash();
    this.triggerShake(0.45, 16 * this.road.scale);
    if (!failReason) {
      this.crashFlashAlpha = 0.55;
      this.particles.emitCrash(this.player.x, this.player.y, this.road.scale);
    }
    this.input.clearTransient();
    this.gameOverInputGuard = 0.35;

    const finalScore = this.score.getDisplayScore();
    const { isNewBest, highScore } = this.storage.recordRunStats(finalScore, this.score.nearMisses);
    const data = this.storage.getData();

    this.ui.showGameOver({
      score: finalScore,
      highScore,
      isNewBest,
      nearMisses: this.score.nearMisses,
      coinsEarned: this.score.runCoins,
      totalCoins: data.coins,
      maxCombo: this.score.maxCombo,
      tierReached: this.difficulty.getState().tier,
      failReason,
      mode: data.selectedMode,
      levelId: data.selectedLevelId,
    });
    this.fsm.transition('GAME_OVER');
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeTimer > 0) {
      const decay = Math.min(1, this.shakeTimer / 0.35);
      const mag = this.shakeIntensity * decay;
      const dx = (Math.random() - 0.5) * 2 * mag;
      const dy = (Math.random() - 0.5) * 2 * mag;
      ctx.translate(dx, dy);
    }

    const diffLevel = Math.min(1, this.difficulty.getState().level);
    const isPlaying = this.fsm.is('PLAYING') || this.fsm.is('PAUSED');
    this.highway.draw(ctx, this.road, isPlaying ? diffLevel : 0.15, isPlaying && this.player.nitroActive);

    // Draw glowing Checkpoint Gates & Race Finish Gates on the road surface
    if (isPlaying || this.fsm.is('LEVEL_COMPLETE')) {
      this.mission.drawCheckpointGate(ctx, this.road);
      this.rival.drawFinishGate(ctx, this.road);
      this.remoteRival.drawFinishGate(ctx, this.road);
    }

    for (const item of this.spawner.collectiblePool) {
      if (item.active) item.draw(ctx);
    }

    for (const car of this.spawner.trafficPool) {
      if (car.active) car.draw(ctx);
    }

    if (this.rival.active && (isPlaying || this.fsm.is('LEVEL_COMPLETE') || this.fsm.is('GAME_OVER'))) {
      this.rival.draw(ctx, this.road);
    }

    if (this.remoteRival.active && (isPlaying || this.fsm.is('LEVEL_COMPLETE'))) {
      this.remoteRival.draw(ctx, this.road);
    }

    if (!this.fsm.is('GAME_OVER')) {
      this.player.draw(ctx);
    }

    this.particles.draw(ctx);

    if (this.crashFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 42, 109, ${this.crashFlashAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.road.canvasWidth, this.road.canvasHeight);
    }

    ctx.restore();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new NeonOverdriveGame();
});
