import './styles/main.css';
import {
  CAREER_LEVELS,
  type AlloyStyleId,
  type CarPaint,
  type GameMode,
  type RoadMetrics,
  type UpgradeKey,
} from './types';
import { GameLoop } from './engine/GameLoop';
import { StateMachine } from './engine/StateMachine';
import { InputManager } from './engine/InputManager';
import { rectsOverlap } from './engine/Collision';
import { PlayerCar } from './entities/PlayerCar';
import { RivalCar } from './entities/RivalCar';
import { ParticleSystem } from './entities/ParticleSystem';
import { HighwayRenderer } from './systems/HighwayRenderer';
import { TrafficSpawner } from './systems/TrafficSpawner';
import { DifficultySystem } from './systems/DifficultySystem';
import { ScoreSystem } from './systems/ScoreSystem';
import { MissionSystem } from './systems/MissionSystem';
import { SoundEngine } from './audio/SoundEngine';
import { Storage } from './ui/Storage';
import { UIManager, type GarageTab } from './ui/UIManager';

class NeonOverdriveGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private readonly fsm = new StateMachine();
  private readonly storage = new Storage();
  private readonly sound = new SoundEngine();
  private readonly highway = new HighwayRenderer();
  private readonly player = new PlayerCar();
  private readonly rival = new RivalCar();
  private readonly spawner = new TrafficSpawner();
  private readonly difficulty = new DifficultySystem();
  private readonly score = new ScoreSystem();
  private readonly mission = new MissionSystem();
  private readonly particles = new ParticleSystem();
  private readonly input: InputManager;
  private readonly ui: UIManager;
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
        this.startNewRun();
      },
      onStartNextLevel: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        const data = this.storage.getData();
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
      onOpenProfile: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.fsm.transition('PROFILE');
      },
      onBackToMenu: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.sound.stopEngine();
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
      onPreviewClickSound: () => {
        this.sound.unlock();
        this.sound.playUiClick();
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

  private startNewRun(): void {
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

    if (state === 'MENU' || state === 'GARAGE' || state === 'PROFILE' || state === 'LEVELS') {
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
      this.input.isNitroPressed(),
      this.input.isBrakePressed(),
      this.road
    );

    const engineMult = this.player.getEngineSpeedMultiplier();
    const paceMult = this.player.nitroActive
      ? this.player.getNitroSpeedMultiplier()
      : this.player.braking
        ? this.player.getBrakeSpeedMultiplier()
        : 1.0;

    const rawTargetSpeed = diff.baseRoadSpeed * engineMult * paceMult * this.road.scale;
    // Never come to a complete dead stop while braking — keep a smooth slow roll (~35 km/h min)
    const minRollSpeed = 100 * this.road.scale;
    const targetSpeed = Math.max(minRollSpeed, rawTargetSpeed);
    const speedLerp = this.player.braking ? 10.5 : 8.0;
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
      race: this.rival.getHudState(),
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

    // Draw glowing Checkpoint Gates & AI Race Finish Gate on the road surface
    if (isPlaying || this.fsm.is('LEVEL_COMPLETE')) {
      this.mission.drawCheckpointGate(ctx, this.road);
      this.rival.drawFinishGate(ctx, this.road);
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
