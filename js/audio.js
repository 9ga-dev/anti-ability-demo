/**
 * Web Audio API を用いたレトロゲーム風 SE シンセサイザー（外部音声ファイル不要）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  class RetroAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    tone(freq, duration, type = 'square', volume = 0.08, delay = 0, endFreq = null) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    playAttack() {
      this.tone(420, 0.09, 'sawtooth', 0.08, 0, 140);
      this.tone(740, 0.06, 'triangle', 0.05, 0.02, 240);
    }

    playHit() {
      this.tone(180, 0.11, 'square', 0.09, 0, 65);
    }

    playDamage() {
      this.tone(160, 0.15, 'sawtooth', 0.1, 0, 55);
      this.tone(110, 0.14, 'square', 0.07, 0.06, 48);
    }

    playAtomPickup() {
      this.tone(880, 0.06, 'square', 0.06, 0);
      this.tone(1320, 0.09, 'square', 0.06, 0.055);
    }

    playTalk() {
      this.tone(540 + Math.random() * 120, 0.035, 'square', 0.035, 0);
    }

    playConfirm() {
      this.tone(660, 0.05, 'triangle', 0.06, 0);
      this.tone(990, 0.07, 'triangle', 0.06, 0.045);
    }

    playCancel() {
      this.tone(420, 0.06, 'triangle', 0.05, 0, 260);
    }

    playHeal() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((f, idx) => this.tone(f, 0.11, 'triangle', 0.07, idx * 0.06));
    }

    playLevelUp() {
      const melody = [
        [523, 0.09, 0.0],
        [659, 0.09, 0.09],
        [784, 0.09, 0.18],
        [1046, 0.28, 0.27],
      ];
      melody.forEach(([f, d, t]) => this.tone(f, d, 'square', 0.08, t));
    }

    playBossAlert() {
      this.tone(220, 0.14, 'sawtooth', 0.09, 0.0, 440);
      this.tone(220, 0.14, 'sawtooth', 0.09, 0.17, 440);
      this.tone(330, 0.24, 'square', 0.1, 0.34, 660);
    }

    playDenature() {
      this.tone(520, 0.18, 'sawtooth', 0.09, 0, 95);
      this.tone(390, 0.22, 'square', 0.08, 0.12, 70);
    }

    playRefold() {
      const notes = [440, 554, 659, 880, 1108];
      notes.forEach((f, idx) => this.tone(f, 0.12, 'sine', 0.09, idx * 0.055));
    }

    playShoot() {
      this.tone(680, 0.08, 'triangle', 0.06, 0, 260);
    }

    playDeflect() {
      this.tone(1180, 0.06, 'sine', 0.08, 0, 1680);
      this.tone(1520, 0.09, 'triangle', 0.06, 0.03);
    }

    playEnemySlash() {
      this.tone(300, 0.11, 'sawtooth', 0.08, 0, 95);
    }

    playWarp() {
      const notes = [392, 523, 659, 784, 1046, 1318];
      notes.forEach((f, idx) => this.tone(f, 0.11, 'triangle', 0.075, idx * 0.042, f * 1.12));
    }

    playAoeWarning() {
      this.tone(880, 0.09, 'sawtooth', 0.075, 0, 620);
      this.tone(980, 0.11, 'sawtooth', 0.08, 0.13, 680);
    }

    playAoeDetonate() {
      this.tone(150, 0.28, 'sawtooth', 0.12, 0, 42);
      this.tone(520, 0.16, 'square', 0.08, 0.03, 95);
    }
  }

  AA.RetroAudio = RetroAudio;
})(window);
