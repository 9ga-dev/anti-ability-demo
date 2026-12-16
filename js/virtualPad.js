/**
 * スマートフォン・タブレット向けマルチタッチ仮想コントローラー（バーチャルパッド）
 * - 左手：360度アナログスティック（移動ベクトル dx, dy）
 * - 右手：通常攻撃 / ダッシュ（回避ステップ付） / スキル＆インタラクト / メニュー / マップ
 * - changedTouches（タッチID単位）で移動＋攻撃＋ダッシュの同時押しマルチタッチに完全対応
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});
  const VPAD_PREF_KEY = 'anti_ability_vpad_pref_v1';

  const VirtualPad = {
    initialized: false,
    ctx: null,
    rootEl: null,
    stickZoneEl: null,
    stickBaseEl: null,
    stickKnobEl: null,
    toggleBtnEl: null,
    skillBtnEl: null,
    dashBtnEl: null,

    // 表示・デバイス状態
    isTouchDevice: false,
    userPref: null, // 'on' | 'off' | null (auto)
    enabled: false,

    // 入力状態（FieldState から毎フレーム参照）
    moveX: 0,
    moveY: 0,
    dashHeld: false,
    dashJustPressed: false,

    // マルチタッチID管理
    stickTouchId: null,
    stickMouseDown: false,
    stickOriginX: 0,
    stickOriginY: 0,
    stickMaxRadius: 44,
    activeButtonTouches: new Map(), // touchId -> { action, btnEl }
    activeMouseAction: null,

    detectTouchCapability() {
      const coarse = Boolean(global.matchMedia && global.matchMedia('(pointer: coarse)').matches);
      return Boolean('ontouchstart' in global || (navigator && navigator.maxTouchPoints > 0) || coarse);
    },

    init(ctx) {
      if (this.initialized) return;
      this.initialized = true;
      this.ctx = ctx;

      this.rootEl = document.getElementById('virtual-pad');
      this.stickZoneEl = document.getElementById('vpad-stick-zone');
      this.stickBaseEl = document.getElementById('vpad-stick-base');
      this.stickKnobEl = document.getElementById('vpad-stick-knob');
      this.toggleBtnEl = document.getElementById('btn-vpad-toggle');
      this.skillBtnEl = document.getElementById('vpad-btn-skill');
      this.dashBtnEl = document.getElementById('vpad-btn-dash');

      this.isTouchDevice = this.detectTouchCapability();
      try {
        const saved = localStorage.getItem(VPAD_PREF_KEY);
        if (saved === 'on' || saved === 'off') this.userPref = saved;
      } catch {
        // storage unavailable
      }

      this.enabled = this.userPref === 'on' ? true : this.userPref === 'off' ? false : this.isTouchDevice;

      this.bindToggle();
      this.bindStickEvents();
      this.bindActionButtons();
      this.bindFirstTouchAutoEnable();
      this.syncVisibility();
    },

    bindFirstTouchAutoEnable() {
      const onFirstTouch = () => {
        this.isTouchDevice = true;
        document.body.classList.add('is-touch-device');
        if (this.userPref === null && !this.enabled) {
          this.enabled = true;
          this.syncVisibility();
          if (this.ctx && typeof this.ctx.fitViewport === 'function') {
            this.ctx.fitViewport();
          }
        }
      };
      if (this.isTouchDevice) {
        document.body.classList.add('is-touch-device');
      }
      global.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    },

    bindToggle() {
      if (!this.toggleBtnEl) return;
      this.toggleBtnEl.onclick = () => {
        this.setEnabled(!this.enabled, true);
        if (this.ctx && this.ctx.audio) this.ctx.audio.playConfirm();
      };
    },

    setEnabled(flag, persist = false) {
      this.enabled = Boolean(flag);
      if (persist) {
        this.userPref = this.enabled ? 'on' : 'off';
        try {
          localStorage.setItem(VPAD_PREF_KEY, this.userPref);
        } catch {
          // ignore
        }
      }
      if (!this.enabled) {
        this.resetInput();
      }
      this.syncVisibility();
      if (this.ctx && typeof this.ctx.fitViewport === 'function') {
        this.ctx.fitViewport();
      }
    },

    resetInput() {
      this.moveX = 0;
      this.moveY = 0;
      this.dashHeld = false;
      this.dashJustPressed = false;
      this.stickTouchId = null;
      this.stickMouseDown = false;
      this.activeButtonTouches.clear();
      this.activeMouseAction = null;
      if (this.stickKnobEl) {
        this.stickKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
      }
      if (this.stickBaseEl) {
        this.stickBaseEl.classList.remove('active');
      }
      if (this.rootEl) {
        this.rootEl.querySelectorAll('.vpad-btn.pressed').forEach((b) => b.classList.remove('pressed'));
      }
    },

    syncVisibility() {
      if (this.toggleBtnEl) {
        this.toggleBtnEl.textContent = this.enabled ? '🕹 PAD ON' : '🕹 PAD';
        this.toggleBtnEl.classList.toggle('vpad-on', this.enabled);
      }
      if (!this.rootEl) return;
      const curState = this.ctx && this.ctx.stateMachine ? this.ctx.stateMachine.getCurrentStateName() : null;
      const inField = curState === AA.STATES.FIELD && !this.ctx.worldMapOpen;
      const showPad = this.enabled && inField;
      this.rootEl.classList.toggle('hidden', !showPad);
      document.body.classList.toggle('vpad-active', showPad);
      if (!showPad) {
        this.resetInput();
      }
    },

    /** 近くに話しかけられるNPC/宝箱があるかどうかに応じてスキルボタン表記を動的同期 */
    updateContextHints(hasNearbyInteract, inDialogue, dashCoolingDown) {
      if (!this.enabled) return;
      if (this.skillBtnEl) {
        const lbl = this.skillBtnEl.querySelector('.vpad-btn-sub');
        const ico = this.skillBtnEl.querySelector('.vpad-btn-ico');
        if (inDialogue) {
          if (ico) ico.textContent = '▶';
          if (lbl) lbl.textContent = 'つぎへ';
          this.skillBtnEl.classList.add('interact-ready');
        } else if (hasNearbyInteract) {
          if (ico) ico.textContent = '💬';
          if (lbl) lbl.textContent = '調べる';
          this.skillBtnEl.classList.add('interact-ready');
        } else {
          if (ico) ico.textContent = '✨';
          if (lbl) lbl.textContent = 'スキル';
          this.skillBtnEl.classList.remove('interact-ready');
        }
      }
      if (this.dashBtnEl) {
        this.dashBtnEl.classList.toggle('cooling', Boolean(dashCoolingDown));
      }
    },

    consumeDashJustPressed() {
      const v = this.dashJustPressed;
      this.dashJustPressed = false;
      return v;
    },

    updateStickFromClient(clientX, clientY) {
      const dx = clientX - this.stickOriginX;
      const dy = clientY - this.stickOriginY;
      const dist = Math.hypot(dx, dy);
      const maxR = this.stickMaxRadius;
      const clamped = Math.min(dist, maxR);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      if (this.stickKnobEl) {
        this.stickKnobEl.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
      }

      const normMag = clamped / maxR;
      if (normMag < 0.14) {
        this.moveX = 0;
        this.moveY = 0;
      } else {
        // 滑らかな360度入力（外縁近くで1.0へ到達）
        const eff = Math.min(1, (normMag - 0.14) / 0.72);
        this.moveX = Math.cos(angle) * eff;
        this.moveY = Math.sin(angle) * eff;
      }
    },

    bindStickEvents() {
      const zone = this.stickZoneEl;
      if (!zone) return;

      const startStickAt = (clientX, clientY) => {
        const rect = this.stickBaseEl.getBoundingClientRect();
        this.stickOriginX = rect.left + rect.width / 2;
        this.stickOriginY = rect.top + rect.height / 2;
        this.stickMaxRadius = Math.max(32, Math.min(52, rect.width * 0.37));
        this.stickBaseEl.classList.add('active');
        this.updateStickFromClient(clientX, clientY);
      };

      const endStick = () => {
        this.stickTouchId = null;
        this.stickMouseDown = false;
        this.moveX = 0;
        this.moveY = 0;
        if (this.stickKnobEl) {
          this.stickKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
        }
        if (this.stickBaseEl) {
          this.stickBaseEl.classList.remove('active');
        }
      };

      zone.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          if (this.stickTouchId !== null) return;
          const t = e.changedTouches[0];
          if (!t) return;
          this.stickTouchId = t.identifier;
          startStickAt(t.clientX, t.clientY);
        },
        { passive: false }
      );

      zone.addEventListener(
        'touchmove',
        (e) => {
          if (this.stickTouchId === null) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === this.stickTouchId) {
              e.preventDefault();
              this.updateStickFromClient(t.clientX, t.clientY);
              break;
            }
          }
        },
        { passive: false }
      );

      const handleStickTouchEnd = (e) => {
        if (this.stickTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.stickTouchId) {
            e.preventDefault();
            endStick();
            break;
          }
        }
      };
      zone.addEventListener('touchend', handleStickTouchEnd, { passive: false });
      zone.addEventListener('touchcancel', handleStickTouchEnd, { passive: false });

      // PC上で手動ONにした際のマウス操作テストにも対応
      zone.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        this.stickMouseDown = true;
        startStickAt(e.clientX, e.clientY);
      });
      global.addEventListener('mousemove', (e) => {
        if (!this.stickMouseDown) return;
        this.updateStickFromClient(e.clientX, e.clientY);
      });
      global.addEventListener('mouseup', () => {
        if (this.stickMouseDown) endStick();
      });
    },

    triggerActionDown(action, btnEl) {
      if (btnEl) btnEl.classList.add('pressed');
      const ctx = this.ctx;
      if (!ctx || !ctx.stateMachine) return;
      if (ctx.stateMachine.getCurrentStateName() !== AA.STATES.FIELD) return;

      const fs = AA.FieldState;
      if (action === 'dash') {
        this.dashHeld = true;
        this.dashJustPressed = true;
        return;
      }

      if (fs && fs.dialogue) {
        if (action === 'attack' || action === 'skill') {
          fs.advanceDialogue(ctx);
        }
        return;
      }

      if (action === 'attack') {
        if (fs) fs.triggerFieldAttack(ctx);
      } else if (action === 'skill') {
        if (fs) {
          if (typeof fs.hasNearbyInteractable === 'function' && fs.hasNearbyInteractable(ctx)) {
            fs.interactNearby(ctx);
          } else if (typeof fs.triggerFieldSkill === 'function') {
            fs.triggerFieldSkill(ctx);
          }
        }
      } else if (action === 'menu') {
        ctx.audio.playConfirm();
        const pendingEvo = AA.DATA.getPendingEvolution(ctx.player);
        ctx.stateMachine.transition(AA.STATES.MENU, { tab: pendingEvo ? pendingEvo.tab : 'status' });
      } else if (action === 'map') {
        ctx.toggleWorldMap();
      }
    },

    triggerActionUp(action, btnEl) {
      if (btnEl) btnEl.classList.remove('pressed');
      if (action === 'dash') {
        // 他にダッシュボタンを押し続けているタッチIDがなければ解除
        let stillHeld = false;
        for (const entry of this.activeButtonTouches.values()) {
          if (entry.action === 'dash') stillHeld = true;
        }
        if (!stillHeld && this.activeMouseAction !== 'dash') {
          this.dashHeld = false;
        }
      }
    },

    bindActionButtons() {
      if (!this.rootEl) return;
      const buttons = this.rootEl.querySelectorAll('.vpad-btn[data-vpad-action]');
      buttons.forEach((btn) => {
        const action = btn.dataset.vpadAction;

        btn.addEventListener(
          'touchstart',
          (e) => {
            e.preventDefault();
            for (let i = 0; i < e.changedTouches.length; i++) {
              const t = e.changedTouches[i];
              this.activeButtonTouches.set(t.identifier, { action, btnEl: btn });
            }
            this.triggerActionDown(action, btn);
          },
          { passive: false }
        );

        const onTouchRelease = (e) => {
          e.preventDefault();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const entry = this.activeButtonTouches.get(t.identifier);
            if (entry) {
              this.activeButtonTouches.delete(t.identifier);
              this.triggerActionUp(entry.action, entry.btnEl);
            }
          }
        };
        btn.addEventListener('touchend', onTouchRelease, { passive: false });
        btn.addEventListener('touchcancel', onTouchRelease, { passive: false });

        // PCマウスでのテスト操作対応
        btn.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          this.activeMouseAction = action;
          this.triggerActionDown(action, btn);
        });
        btn.addEventListener('mouseup', () => {
          if (this.activeMouseAction === action) {
            this.activeMouseAction = null;
            this.triggerActionUp(action, btn);
          }
        });
        btn.addEventListener('mouseleave', () => {
          if (this.activeMouseAction === action) {
            this.activeMouseAction = null;
            this.triggerActionUp(action, btn);
          }
        });
      });
    },
  };

  AA.VirtualPad = VirtualPad;
})(window);
