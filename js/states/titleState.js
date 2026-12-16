/**
 * TITLE 状態（タイトル画面・ニューゲーム・つづきから・操作説明）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const TitleState = {
    enter(ctx) {
      this.time = 0;
      this.particles = [];
      for (let i = 0; i < 42; i++) {
        this.particles.push({
          x: Math.random() * 960,
          y: Math.random() * 600,
          r: 1.5 + Math.random() * 3.2,
          vy: -14 - Math.random() * 24,
          vx: (Math.random() - 0.5) * 12,
          color: ['#00f5d4', '#38bdf8', '#10b981', '#a78bfa', '#facc15'][i % 5],
        });
      }

      // タイトル画面用のプレビュー用リボンモデル（成長後の姿をチラ見せ）
      this.previewHero = {
        chain: ['Met', 'Ala', 'Cys', 'His', 'Leu', 'Glu', 'Trp'],
        secondaryStructure: 'MIXED_DOMAIN',
        folded: false,
        equippedCoenzymes: ['HEME_IRON', 'NAD_PLUS'],
      };

      const hasSave = ctx.hasSaveData();
      const continueBtn = document.getElementById('btn-continue-game');
      if (continueBtn) {
        continueBtn.classList.toggle('hidden', !hasSave);
      }
      const resetBtn = document.getElementById('btn-reset-save-title');
      if (resetBtn) {
        resetBtn.classList.toggle('hidden', !hasSave);
      }
      const resyncBtn = document.getElementById('btn-resync-save-title');
      if (resyncBtn) {
        resyncBtn.classList.toggle('hidden', !hasSave);
      }
      const howto = document.getElementById('title-howto-panel');
      if (howto) howto.classList.add('hidden');
    },

    exit() {
      // 状態離脱時のクリーンアップ
    },

    update(ctx, dt) {
      this.time += dt;
      // 4秒ごとに「ポリペプチド ⇔ フォールディング立体構造」を切り替え演出
      this.previewHero.folded = Math.floor(this.time / 4.5) % 2 === 1;

      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y < -10) {
          p.y = 610;
          p.x = Math.random() * 960;
        }
        if (p.x < -10) p.x = 970;
        if (p.x > 970) p.x = -10;
      }
    },

    render(ctx, g) {
      // 背景グラデーション
      const bg = g.createLinearGradient(0, 0, 960, 600);
      bg.addColorStop(0, '#040c12');
      bg.addColorStop(0.5, '#071d29');
      bg.addColorStop(1, '#09272e');
      g.fillStyle = bg;
      g.fillRect(0, 0, 960, 600);

      // 背景 DNA 二重らせん装飾（左右）
      this.drawAmbientHelix(g, 110, this.time);
      this.drawAmbientHelix(g, 850, -this.time * 0.85);

      // 浮遊する分子パーティクル
      for (const p of this.particles) {
        g.save();
        g.globalAlpha = 0.65;
        g.fillStyle = p.color;
        g.shadowColor = p.color;
        g.shadowBlur = 8;
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }

      // 下部に進化イメージのリボンモデルをゆったり表示
      AA.RIBBON.drawHeroPortrait(g, 480, 525, this.previewHero, this.time, 1.05);
    },

    drawAmbientHelix(g, centerX, t) {
      g.save();
      g.globalAlpha = 0.35;
      for (let i = 0; i < 18; i++) {
        const y = 30 + i * 32;
        const phase = t * 1.8 + i * 0.45;
        const offset = Math.sin(phase) * 44;
        g.strokeStyle = '#14b8a6';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(centerX - offset, y);
        g.lineTo(centerX + offset, y);
        g.stroke();

        g.fillStyle = '#00f5d4';
        g.beginPath();
        g.arc(centerX - offset, y, 4.2, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = '#38bdf8';
        g.beginPath();
        g.arc(centerX + offset, y, 4.2, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    },

    handleKeyDown(ctx, e) {
      if (e.code === 'Enter' || e.code === 'KeyZ' || e.code === 'Space') {
        e.preventDefault();
        ctx.startNewGame();
      }
    },

    handleKeyUp() {},
  };

  AA.TitleState = TitleState;
})(window);
