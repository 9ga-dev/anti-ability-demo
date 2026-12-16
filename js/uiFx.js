/**
 * UIマイクロインタラクション統合エンジン（60fps GPUアクセラレーション中心）
 * 1. リップル（波紋）＋ラバーバンド（弾力）［全ボタン共通］
 * 2. パーティクルバースト（粒子弾け）［合成・進化・装備ボタン］
 * 3. テキストスクランブル（文字解読演出）［メニュー見出し・図鑑・BOSS戦コマンド］
 * 4. 長押しボタン（1.0秒誤操作防止ゲージ）［配列リセット・データ初期化・ボス戦撤退］
 * 5. 禁止カーソル＆赤シェイク＆理由ツールチップ［レベル不足・素材不足ボタン］
 * 6. 発光フォーカスリング［キーボード選択追従］
 * 7. カスタムカーソルフォロワー＆トレイル＆スティッキー吸着
 * 8. 分子構造ルーペ（拡大鏡）［3Dリボンプレビュー・分子メモ図鑑］
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const SCRAMBLE_CHARS = 'AGCTαβΩΨΔΦλ01+-=';
  const TRAIL_POOL_SIZE = 14;
  const STICKY_SELECTOR = [
    '.menu-tab',
    '.action-btn:not(:disabled):not(.btn-locked)',
    '.mini-btn:not(:disabled)',
    '.hotbar-slot',
    '.cmd-btn:not(:disabled)',
    '.sub-cmd-btn:not(:disabled)',
    '.primary-btn:not(:disabled)',
    '.secondary-btn:not(:disabled)',
    '.stage-node.warpable',
    '.glossary-filter-btn',
  ].join(',');

  const BURST_SELECTOR = [
    'button[data-recipe]:not(.btn-locked):not(:disabled)',
    'button[data-aa]:not(.btn-locked):not(:disabled)',
    'button[data-toggle-rec]:not(:disabled)',
    'button[data-sec]:not(.btn-locked):not(:disabled)',
    '#btn-do-fold:not(.btn-locked):not(:disabled)',
    '#btn-unlock-holo:not(.btn-locked):not(:disabled)',
    '#btn-co-unlock-holo:not(.btn-locked):not(:disabled)',
    'button[data-co]:not(:disabled)',
    'button[data-warp-area]:not(:disabled)',
  ].join(',');

  const SCRAMBLE_SELECTOR = [
    '.menu-tab',
    '.cmd-btn .cmd-name',
    '.sub-cmd-btn strong',
    '.glossary-term',
    '.drop-card-name',
    '.menu-title-group h2',
    '.tier-heading',
  ].join(',');

  const LOCKED_SELECTOR = 'button:disabled, .btn-locked, [aria-disabled="true"]';

  const UIFX = {
    initialized: false,
    ctx: null,
    shell: null,
    fxLayer: null,
    cursorLayer: null,
    follower: null,
    focusRing: null,
    lockTooltip: null,
    loupe: null,
    loupeCanvas: null,
    loupeCtx: null,
    loupeLabel: null,
    loupeTarget: null,

    // カーソル状態
    mouseInShell: false,
    mx: 480,
    my: 300,
    fx: 480,
    fy: 300,
    lastTrailX: 480,
    lastTrailY: 300,
    stickyEl: null,
    lockedHoverEl: null,
    trailPool: [],
    trailIdx: 0,
    usingKeyboard: false,
    activeScrambleMap: new WeakMap(),
    rafId: null,
    time: 0,

    init(ctx) {
      if (this.initialized) return;
      this.initialized = true;
      this.ctx = ctx;
      this.shell = document.getElementById('game-shell');
      this.fxLayer = document.getElementById('ui-fx-layer');
      this.cursorLayer = document.getElementById('ui-cursor-layer');
      this.follower = document.getElementById('cursor-follower');
      this.focusRing = document.getElementById('ui-focus-ring');
      this.lockTooltip = document.getElementById('ui-lock-tooltip');
      this.loupe = document.getElementById('ui-loupe');
      this.loupeCanvas = document.getElementById('ui-loupe-canvas');
      this.loupeLabel = document.getElementById('ui-loupe-label');
      if (this.loupeCanvas) this.loupeCtx = this.loupeCanvas.getContext('2d');

      if (!this.shell || !this.fxLayer || !this.cursorLayer) return;

      // トレイル用DOMプールを事前生成（GC負荷ゼロ・GPU合成）
      this.trailPool = [];
      for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
        const dot = document.createElement('div');
        dot.className = 'cursor-trail-dot';
        dot.style.opacity = '0';
        this.cursorLayer.appendChild(dot);
        this.trailPool.push({ el: dot, x: 0, y: 0, life: 0, maxLife: 0.34, size: 6 });
      }

      this.bindGlobalEvents();
      this.startLoop();
    },

    getShellScale() {
      if (this.ctx && Number.isFinite(this.ctx.shellScale) && this.ctx.shellScale > 0) {
        return this.ctx.shellScale;
      }
      if (this.shell) {
        const w = this.shell.getBoundingClientRect().width;
        if (w > 0) return w / 960;
      }
      return 1;
    },

    getShellPoint(clientX, clientY) {
      const rect = this.shell.getBoundingClientRect();
      const scale = this.getShellScale();
      return {
        x: (clientX - rect.left) / scale,
        y: (clientY - rect.top) / scale,
        rect,
        scale,
      };
    },

    /** ① リップル（波紋）＋ ラバーバンド（弾力） */
    spawnRipple(targetEl, clientX, clientY) {
      if (!this.fxLayer || !targetEl) return;
      const scale = this.getShellScale();
      const shellRect = this.shell.getBoundingClientRect();
      const btnRect = targetEl.getBoundingClientRect();
      if (btnRect.width <= 0 || btnRect.height <= 0) return;

      const bw = btnRect.width / scale;
      const bh = btnRect.height / scale;
      const cs = getComputedStyle(targetEl);
      const clipBox = document.createElement('div');
      clipBox.className = 'ui-ripple-clip';
      clipBox.style.left = `${(btnRect.left - shellRect.left) / scale}px`;
      clipBox.style.top = `${(btnRect.top - shellRect.top) / scale}px`;
      clipBox.style.width = `${bw}px`;
      clipBox.style.height = `${bh}px`;
      clipBox.style.borderRadius = cs.borderRadius || '6px';

      const wave = document.createElement('span');
      wave.className = 'ui-ripple-wave';
      const localX = clientX != null ? (clientX - btnRect.left) / scale : bw / 2;
      const localY = clientY != null ? (clientY - btnRect.top) / scale : bh / 2;
      const size = Math.max(bw, bh) * 2.2;
      wave.style.width = `${size}px`;
      wave.style.height = `${size}px`;
      wave.style.left = `${localX - size / 2}px`;
      wave.style.top = `${localY - size / 2}px`;

      clipBox.appendChild(wave);
      this.fxLayer.appendChild(clipBox);
      setTimeout(() => clipBox.remove(), 540);
    },

    triggerRubberBand(targetEl) {
      if (!targetEl) return;
      targetEl.classList.remove('ui-rubber');
      // 強制リフローで連続クリックでも確実に再発火
      void targetEl.offsetWidth;
      targetEl.classList.add('ui-rubber');
      setTimeout(() => targetEl.classList.remove('ui-rubber'), 360);
    },

    /** ② パーティクルバースト（分子光点の四方弾け） */
    burstAtPoint(x, y, palette = null) {
      if (!this.fxLayer) return;
      const colors = palette || ['#00f5d4', '#34d399', '#fde047', '#38bdf8', '#c084fc'];
      const count = 16;
      for (let i = 0; i < count; i++) {
        const p = document.createElement('span');
        p.className = 'ui-burst-particle';
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const dist = 24 + Math.random() * 44;
        const dx = Math.cos(ang) * dist;
        const dy = Math.sin(ang) * dist;
        const sz = 4 + Math.random() * 4;
        const col = colors[i % colors.length];
        p.style.left = `${x - sz / 2}px`;
        p.style.top = `${y - sz / 2}px`;
        p.style.width = `${sz}px`;
        p.style.height = `${sz}px`;
        p.style.background = col;
        p.style.boxShadow = `0 0 8px ${col}`;
        p.style.setProperty('--bx', `${dx.toFixed(1)}px`);
        p.style.setProperty('--by', `${dy.toFixed(1)}px`);
        this.fxLayer.appendChild(p);
        setTimeout(() => p.remove(), 580);
      }
    },

    burstAtElement(el, palette = null) {
      if (!el || !this.shell) return;
      const scale = this.getShellScale();
      const shellRect = this.shell.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      this.burstAtPoint(
        (r.left - shellRect.left + r.width / 2) / scale,
        (r.top - shellRect.top + r.height / 2) / scale,
        palette
      );
    },

    /** ③ テキストスクランブル（サイバー・バイオ解読演出） */
    scrambleElement(el) {
      if (!el) return;
      // 子要素にボタンやバッジがある場合は直接テキストノードのみ安全に扱う
      if (el.children && el.children.length > 0 && !el.classList.contains('cmd-name')) {
        return;
      }
      const orig = el.dataset.scrambleOrig || el.textContent;
      if (!orig || orig.trim().length < 2) return;
      el.dataset.scrambleOrig = orig;

      const prevCancel = this.activeScrambleMap.get(el);
      if (prevCancel) prevCancel();

      const chars = Array.from(orig);
      const totalMs = 240;
      const startTs = performance.now();
      let cancelled = false;

      const step = (now) => {
        if (cancelled || !el.isConnected) return;
        const t = Math.min(1, (now - startTs) / totalMs);
        const revealCount = Math.floor(t * chars.length);
        let out = '';
        for (let i = 0; i < chars.length; i++) {
          const c = chars[i];
          if (i < revealCount || /\s/.test(c) || c.codePointAt(0) > 0x2600 && c.codePointAt(0) < 0x3000 || c.codePointAt(0) >= 0x1f000) {
            out += c;
          } else {
            out += SCRAMBLE_CHARS[(Math.floor(now / 28) + i * 7) % SCRAMBLE_CHARS.length];
          }
        }
        el.textContent = out;
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          el.textContent = orig;
          this.activeScrambleMap.delete(el);
        }
      };

      this.activeScrambleMap.set(el, () => {
        cancelled = true;
        el.textContent = orig;
      });
      requestAnimationFrame(step);
    },

    /** ④ 長押しボタン（1.0秒ゲージ充填で確定実行・途中離しでキャンセル） */
    bindHoldButton(btn, { durationMs = 1000, onComplete } = {}) {
      if (!btn || typeof onComplete !== 'function') return;
      btn.classList.add('hold-btn');

      // ゲージ要素を内包（既存ラベルは .hold-label で前面保持）
      if (!btn.querySelector('.hold-fill')) {
        const inner = btn.innerHTML;
        btn.innerHTML = `<span class="hold-fill"></span><span class="hold-label">${inner}</span>`;
      }
      const fillEl = btn.querySelector('.hold-fill');

      let holding = false;
      let startTs = 0;
      let holdRaf = null;
      let completed = false;

      const cancelHold = () => {
        if (!holding) return;
        holding = false;
        if (holdRaf) cancelAnimationFrame(holdRaf);
        holdRaf = null;
        btn.classList.remove('holding');
        if (fillEl) fillEl.style.transform = 'scaleX(0)';
      };

      const tickHold = (now) => {
        if (!holding) return;
        const prog = Math.min(1, (now - startTs) / durationMs);
        if (fillEl) fillEl.style.transform = `scaleX(${prog.toFixed(3)})`;
        if (prog >= 1) {
          holding = false;
          completed = true;
          btn.classList.remove('holding');
          if (fillEl) fillEl.style.transform = 'scaleX(0)';
          this.burstAtElement(btn, ['#fb7185', '#fbbf24', '#00f5d4']);
          this.triggerRubberBand(btn);
          onComplete();
          setTimeout(() => { completed = false; }, 120);
          return;
        }
        holdRaf = requestAnimationFrame(tickHold);
      };

      const startHold = (e) => {
        if (btn.disabled || btn.classList.contains('btn-locked') || completed) return;
        if (e.type === 'pointerdown' && e.button !== 0) return;
        holding = true;
        startTs = performance.now();
        btn.classList.add('holding');
        if (this.ctx && this.ctx.audio) this.ctx.audio.playTalk();
        holdRaf = requestAnimationFrame(tickHold);
      };

      btn.addEventListener('pointerdown', startHold);
      btn.addEventListener('pointerup', cancelHold);
      btn.addEventListener('pointerleave', cancelHold);
      btn.addEventListener('pointercancel', cancelHold);
      btn.addEventListener('keydown', (e) => {
        if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
          e.preventDefault();
          startHold(e);
        }
      });
      btn.addEventListener('keyup', (e) => {
        if (e.code === 'Enter' || e.code === 'Space') cancelHold();
      });
      btn.onclick = (e) => {
        e.preventDefault();
      };
    },

    /** ⑤ 禁止ボタンの赤シェイク＆ロック理由ツールチップ表示 */
    showLockTooltip(btn) {
      if (!this.lockTooltip || !btn || !this.shell) return;
      const reason =
        btn.dataset.lockReason ||
        btn.getAttribute('title') ||
        (btn.textContent || '').trim();
      if (!reason) return;

      this.lockTooltip.textContent = reason.startsWith('🔒') || reason.startsWith('⚠') ? reason : `🔒 ${reason}`;
      this.lockTooltip.classList.remove('hidden');

      const scale = this.getShellScale();
      const shellRect = this.shell.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const ttW = this.lockTooltip.offsetWidth || 220;
      const ttH = this.lockTooltip.offsetHeight || 34;
      const centerX = (btnRect.left - shellRect.left + btnRect.width / 2) / scale;
      const left = Math.max(8, Math.min(960 - ttW - 8, centerX - ttW / 2));
      let top = (btnRect.top - shellRect.top) / scale - ttH - 8;
      if (top < 8) top = (btnRect.bottom - shellRect.top) / scale + 8;
      this.lockTooltip.style.left = `${Math.round(left)}px`;
      this.lockTooltip.style.top = `${Math.round(top)}px`;
    },

    hideLockTooltip() {
      if (this.lockTooltip) this.lockTooltip.classList.add('hidden');
    },

    triggerLockShake(btn) {
      if (!btn) return;
      btn.classList.remove('ui-lock-shake');
      void btn.offsetWidth;
      btn.classList.add('ui-lock-shake');
      setTimeout(() => btn.classList.remove('ui-lock-shake'), 380);
    },

    /** ⑥ 発光フォーカスリングを指定要素へ滑らかに追従させる */
    focusRingTo(el) {
      if (!this.focusRing || !this.shell) return;
      if (!el || !el.isConnected) {
        this.hideFocusRing();
        return;
      }
      const scale = this.getShellScale();
      const shellRect = this.shell.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        this.hideFocusRing();
        return;
      }
      const pad = 3;
      const x = (r.left - shellRect.left) / scale - pad;
      const y = (r.top - shellRect.top) / scale - pad;
      this.focusRing.style.width = `${Math.round(r.width / scale + pad * 2)}px`;
      this.focusRing.style.height = `${Math.round(r.height / scale + pad * 2)}px`;
      this.focusRing.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      this.focusRing.style.borderRadius = getComputedStyle(el).borderRadius || '8px';
      this.focusRing.classList.add('visible');
    },

    hideFocusRing() {
      if (this.focusRing) this.focusRing.classList.remove('visible');
    },

    /** ⑧ 分子構造ルーペ（3Dリボンプレビュー＆分子メモ図鑑）の描画更新 */
    updateLoupe() {
      if (!this.loupe || !this.loupeCtx) return;
      if (!this.mouseInShell || !this.loupeTarget || !this.loupeTarget.isConnected) {
        this.loupe.classList.add('hidden');
        return;
      }

      const scale = this.getShellScale();
      const shellRect = this.shell.getBoundingClientRect();
      const tRect = this.loupeTarget.getBoundingClientRect();
      const cx = this.mx * scale + shellRect.left;
      const cy = this.my * scale + shellRect.top;
      if (cx < tRect.left || cx > tRect.right || cy < tRect.top || cy > tRect.bottom) {
        this.loupeTarget = null;
        this.loupe.classList.add('hidden');
        return;
      }

      const loupeSize = 128;
      // カーソル上に重なりすぎないよう少し左上/右上にオフセット配置（画面端自動補正）
      let lx = this.mx + 18;
      let ly = this.my - loupeSize - 14;
      if (lx + loupeSize > 960 - 8) lx = this.mx - loupeSize - 18;
      if (ly < 8) ly = this.my + 20;
      lx = Math.max(8, Math.min(960 - loupeSize - 8, lx));
      ly = Math.max(8, Math.min(600 - loupeSize - 8, ly));

      this.loupe.style.transform = `translate3d(${Math.round(lx)}px, ${Math.round(ly)}px, 0)`;
      this.loupe.classList.remove('hidden');

      const g = this.loupeCtx;
      g.clearRect(0, 0, loupeSize, loupeSize);

      // 背景グリッド
      const bg = g.createRadialGradient(64, 64, 6, 64, 64, 64);
      bg.addColorStop(0, '#0c2d3e');
      bg.addColorStop(1, '#030b12');
      g.fillStyle = bg;
      g.fillRect(0, 0, loupeSize, loupeSize);

      if (this.loupeTarget.tagName === 'CANVAS') {
        // 3Dリボンプレビュー等のライブ 2.2倍 拡大鏡クロップ
        const canvas = this.loupeTarget;
        const rx = (cx - tRect.left) / Math.max(1, tRect.width);
        const ry = (cy - tRect.top) / Math.max(1, tRect.height);
        const zoom = 2.2;
        const srcW = loupeSize / zoom;
        const srcH = loupeSize / zoom;
        const sx = Math.max(0, Math.min(canvas.width - srcW, rx * canvas.width - srcW / 2));
        const sy = Math.max(0, Math.min(canvas.height - srcH, ry * canvas.height - srcH / 2));
        g.drawImage(canvas, sx, sy, srcW, srcH, 0, 0, loupeSize, loupeSize);
        if (this.loupeLabel) this.loupeLabel.textContent = '2.2× RIBBON';
      } else {
        // 分子メモ図鑑カード・用語アイテム向け：回転する分子構造ズームモデル描画
        const relX = (cx - tRect.left) / Math.max(1, tRect.width) - 0.5;
        const relY = (cy - tRect.top) / Math.max(1, tRect.height) - 0.5;
        const seedStr = this.loupeTarget.dataset.catalogKey || this.loupeTarget.textContent || 'mol';
        let hash = 0;
        for (let i = 0; i < seedStr.length; i++) hash = (hash * 31 + seedStr.charCodeAt(i)) & 0xffff;
        const hue = (hash % 360);
        const accent = `hsl(${hue}, 88%, 66%)`;
        const t = this.time * 1.4;
        const ox = 64 - relX * 26;
        const oy = 64 - relY * 26;

        g.save();
        g.translate(ox, oy);
        g.rotate(t * 0.45);
        // ベンゼン環＋側鎖分子の拡大イラストレーション
        g.strokeStyle = 'rgba(0, 245, 212, 0.72)';
        g.lineWidth = 2.4;
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = Math.cos(a) * 32;
          const py = Math.sin(a) * 32;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.stroke();

        // 共鳴二重結合リング
        g.strokeStyle = 'rgba(253, 224, 71, 0.55)';
        g.lineWidth = 1.4;
        g.setLineDash([5, 4]);
        g.beginPath();
        g.arc(0, 0, 21, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);

        // 頂点原子＆外部結合
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = Math.cos(a) * 32;
          const py = Math.sin(a) * 32;
          if (i % 2 === 0) {
            const ex = Math.cos(a) * 52;
            const ey = Math.sin(a) * 52;
            g.strokeStyle = 'rgba(148, 199, 193, 0.7)';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(px, py);
            g.lineTo(ex, ey);
            g.stroke();
            g.fillStyle = accent;
            g.beginPath();
            g.arc(ex, ey, 5.5, 0, Math.PI * 2);
            g.fill();
          }
          g.fillStyle = i % 2 === 0 ? '#00f5d4' : '#38bdf8';
          g.beginPath();
          g.arc(px, py, 4.5, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();

        // 中央のアイコン記号
        const iconEl = this.loupeTarget.querySelector('.drop-card-icon');
        if (iconEl) {
          g.font = 'bold 20px sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = '#ffffff';
          g.fillText((iconEl.textContent || '').trim(), 64, 64);
        }
        if (this.loupeLabel) this.loupeLabel.textContent = '2.2× MOLECULE';
      }

      // レンズ照準レティクル
      g.strokeStyle = 'rgba(0, 245, 212, 0.35)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(64, 8); g.lineTo(64, 20);
      g.moveTo(64, 108); g.lineTo(64, 120);
      g.moveTo(8, 64); g.lineTo(20, 64);
      g.moveTo(108, 64); g.lineTo(120, 64);
      g.stroke();
    },

    bindGlobalEvents() {
      const shell = this.shell;

      shell.addEventListener('pointerenter', () => {
        this.mouseInShell = true;
      });
      shell.addEventListener('pointerleave', () => {
        this.mouseInShell = false;
        this.stickyEl = null;
        this.lockedHoverEl = null;
        this.loupeTarget = null;
        this.hideLockTooltip();
        if (this.follower) this.follower.style.opacity = '0';
        if (this.loupe) this.loupe.classList.add('hidden');
      });

      shell.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        this.usingKeyboard = false;
        const pt = this.getShellPoint(e.clientX, e.clientY);
        this.mouseInShell = true;
        this.mx = pt.x;
        this.my = pt.y;

        // 素早く動かしたときだけ光の点トレイルを生成
        const dist = Math.hypot(this.mx - this.lastTrailX, this.my - this.lastTrailY);
        if (dist >= 14) {
          this.lastTrailX = this.mx;
          this.lastTrailY = this.my;
          const dot = this.trailPool[this.trailIdx];
          this.trailIdx = (this.trailIdx + 1) % this.trailPool.length;
          dot.x = this.mx;
          dot.y = this.my;
          dot.life = dot.maxLife;
          dot.size = Math.min(8, 3.5 + dist * 0.08);
        }

        const el = e.target instanceof Element ? e.target : null;
        const locked = el ? el.closest(LOCKED_SELECTOR) : null;
        if (locked) {
          this.stickyEl = null;
          if (this.lockedHoverEl !== locked) {
            this.lockedHoverEl = locked;
            this.triggerLockShake(locked);
            this.showLockTooltip(locked);
          }
        } else {
          if (this.lockedHoverEl) {
            this.lockedHoverEl = null;
            this.hideLockTooltip();
          }
          this.stickyEl = el ? el.closest(STICKY_SELECTOR) : null;
        }

        // ルーペ対象検出（3Dリボンプレビュー／分子メモ図鑑カード＆用語ボックス）
        const previewCanvas = el ? el.closest('#menu-preview-canvas') : null;
        const glossCard = el ? el.closest('.drop-card, .glossary-item') : null;
        this.loupeTarget = previewCanvas || glossCard || null;
      });

      // ホバー時のテキストスクランブル
      shell.addEventListener('mouseover', (e) => {
        const el = e.target instanceof Element ? e.target : null;
        if (!el) return;
        const scrTarget = el.closest(SCRAMBLE_SELECTOR);
        if (scrTarget && !scrTarget.contains(e.relatedTarget)) {
          this.scrambleElement(scrTarget);
        }
      });

      // クリック時の①リップル＋ラバーバンド、②粒子バースト、⑤ロック時赤シェイク
      shell.addEventListener('pointerdown', (e) => {
        this.usingKeyboard = false;
        this.hideFocusRing();
        const el = e.target instanceof Element ? e.target : null;
        if (!el) return;

        const locked = el.closest(LOCKED_SELECTOR);
        if (locked) {
          this.triggerLockShake(locked);
          this.showLockTooltip(locked);
          return;
        }

        const btn = el.closest('button, .stage-node.warpable, .drop-card');
        if (btn) {
          this.spawnRipple(btn, e.clientX, e.clientY);
          this.triggerRubberBand(btn);
        }

        const burstBtn = el.closest(BURST_SELECTOR);
        if (burstBtn) {
          const pt = this.getShellPoint(e.clientX, e.clientY);
          this.burstAtPoint(pt.x, pt.y);
        }
      });

      // キーボード操作による⑥発光フォーカスリング追従
      window.addEventListener('keydown', (e) => {
        if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
          this.usingKeyboard = true;
        }
      });

      shell.addEventListener('focusin', (e) => {
        if (this.usingKeyboard && e.target instanceof Element) {
          this.focusRingTo(e.target);
        }
      });

      shell.addEventListener('focusout', () => {
        setTimeout(() => {
          if (!shell.contains(document.activeElement)) {
            this.hideFocusRing();
          }
        }, 0);
      });
    },

    startLoop() {
      let lastTs = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        this.time += dt;

        // HUD非表示時・フィールド操作時はカーソル装飾を控えめな透明度へ自動調整
        if (this.cursorLayer && this.ctx && this.ctx.stateMachine) {
          const stName = this.ctx.stateMachine.getCurrentStateName();
          const isSubtleField = stName === AA.STATES.FIELD && !this.ctx.worldMapOpen && !this.stickyEl;
          this.cursorLayer.classList.toggle('hud-hidden', Boolean(this.ctx.hudHidden));
          this.cursorLayer.classList.toggle('field-subtle', isSubtleField);
        }

        // カスタムカーソルフォロワー＆スティッキー吸着更新
        if (this.follower) {
          if (!this.mouseInShell) {
            this.follower.style.opacity = '0';
          } else {
            const shellRect = this.shell.getBoundingClientRect();
            const isLocked = Boolean(this.lockedHoverEl && this.lockedHoverEl.isConnected);
            const sticky = !isLocked && this.stickyEl && this.stickyEl.isConnected ? this.stickyEl : null;

            this.follower.classList.toggle('sticky', Boolean(sticky));
            this.follower.classList.toggle('locked-cursor', isLocked);

            if (sticky) {
              const scale = this.getShellScale();
              const r = sticky.getBoundingClientRect();
              const pad = 4;
              const tx = (r.left - shellRect.left + r.width / 2) / scale;
              const ty = (r.top - shellRect.top + r.height / 2) / scale;
              this.fx += (tx - this.fx) * 0.28;
              this.fy += (ty - this.fy) * 0.28;
              const w = Math.round(r.width / scale + pad * 2);
              const h = Math.round(r.height / scale + pad * 2);
              this.follower.style.width = `${w}px`;
              this.follower.style.height = `${h}px`;
              this.follower.style.borderRadius = getComputedStyle(sticky).borderRadius || '8px';
              this.follower.style.transform = `translate3d(${(this.fx - w / 2).toFixed(1)}px, ${(this.fy - h / 2).toFixed(1)}px, 0)`;
              this.follower.style.opacity = '0.92';
            } else {
              this.fx += (this.mx - this.fx) * 0.22;
              this.fy += (this.my - this.fy) * 0.22;
              const sz = isLocked ? 28 : 22;
              this.follower.style.width = `${sz}px`;
              this.follower.style.height = `${sz}px`;
              this.follower.style.borderRadius = '50%';
              this.follower.style.transform = `translate3d(${(this.fx - sz / 2).toFixed(1)}px, ${(this.fy - sz / 2).toFixed(1)}px, 0)`;
              this.follower.style.opacity = isLocked ? '0.9' : '0.82';
            }
          }
        }

        // トレイル点のフェード更新
        for (let i = 0; i < this.trailPool.length; i++) {
          const d = this.trailPool[i];
          if (d.life <= 0) continue;
          d.life = Math.max(0, d.life - dt);
          const ratio = d.life / d.maxLife;
          d.el.style.opacity = (ratio * 0.72).toFixed(3);
          d.el.style.width = `${d.size}px`;
          d.el.style.height = `${d.size}px`;
          d.el.style.transform = `translate3d(${(d.x - d.size / 2).toFixed(1)}px, ${(d.y - d.size / 2).toFixed(1)}px, 0) scale(${(0.35 + ratio * 0.75).toFixed(2)})`;
        }

        // ⑧ ルーペ更新
        this.updateLoupe();

        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    },
  };

  AA.UIFX = UIFX;
})(window);
