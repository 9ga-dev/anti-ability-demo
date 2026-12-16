/**
 * メインエントリポイント：GameContext、状態マシン登録、HUD同期、セーブ/ロード、メインループ
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});
  const SAVE_KEY = 'anti_ability_rpg_save_v1';

  function createInitialPlayer() {
    const { TILE } = AA.WORLD;
    return {
      name: 'Met-01',
      level: 1,
      exp: 0,
      areaId: 'CYTOPLASM',
      x: 7.5 * TILE,
      y: 11.5 * TILE,
      facingAngle: 0,
      trail: [],
      invulnTimer: 0,
      chain: ['Met'],
      completedRecipes: [],
      secondaryStructure: 'NONE',
      folded: false,
      ownedCoenzymes: [],
      equippedCoenzymes: [],
      hp: 100,
      atp: 30,
      atoms: { C: 3, H: 4, O: 2, N: 2, S: 1 },
      items: {
        ATP_CAPSULE: 2,
        BUFFER_SOLUTION: 1,
        CATALYST_BOOST: 0,
      },
      rares: [],
      questItems: { coenzyme_shard: 0 },
      openedObjects: {},
      flags: {
        ch1_cleared: false,
        ch2_cleared: false,
        ch3_cleared: false,
        folding_unlocked: false,
        game_cleared: false,
      },
      quests: {
        lost_glu: 'not_started',
        sulfur_hunt: 'not_started',
        coenzyme_hunter: 'not_started',
      },
      glossary: ['amino_acid', 'atp'],
    };
  }

  function createGameContext() {
    const canvas = document.getElementById('game-canvas');
    const g = canvas.getContext('2d');
    const audio = new AA.RetroAudio();

    const ctx = {
      canvas,
      g,
      audio,
      player: createInitialPlayer(),
      stateMachine: null,
      hudHidden: false,

      toggleFieldHud() {
        this.hudHidden = !this.hudHidden;
        this.audio.playConfirm();
        this.applyFieldHudVisibility();
      },

      applyFieldHudVisibility() {
        const isField = this.stateMachine && this.stateMachine.getCurrentStateName() === AA.STATES.FIELD;
        const hudL = document.getElementById('hud-left');
        const hudR = document.getElementById('hud-right');
        const bottom = document.getElementById('bottom-window');
        const restorePill = document.getElementById('hud-restore-pill');
        if (!isField) {
          restorePill.classList.add('hidden');
          return;
        }
        const inDialogue = Boolean(AA.FieldState.dialogue);
        if (this.hudHidden) {
          hudL.classList.add('hidden');
          hudR.classList.add('hidden');
          bottom.classList.toggle('hidden', !inDialogue);
          restorePill.classList.remove('hidden');
        } else {
          hudL.classList.remove('hidden');
          hudR.classList.remove('hidden');
          bottom.classList.remove('hidden');
          restorePill.classList.add('hidden');
        }
      },

      hasSaveData() {
        try {
          return Boolean(localStorage.getItem(SAVE_KEY));
        } catch {
          return false;
        }
      },

      saveGame(silent = false) {
        try {
          const snapshot = { ...this.player, trail: [], invulnTimer: 0 };
          localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
          if (!silent) {
            this.audio.playConfirm();
            this.toast('💾 セーブデータを保存しました！', 'gold');
          }
        } catch (err) {
          console.warn('セーブ失敗:', err);
        }
      },

      loadGame() {
        try {
          const raw = localStorage.getItem(SAVE_KEY);
          if (!raw) return false;
          const loaded = JSON.parse(raw);
          const base = createInitialPlayer();
          // 既存セーブデータとの後方互換マイグレーション（ネストされたオブジェクトも安全補完）
          this.player = {
            ...base,
            ...loaded,
            level: Number.isFinite(loaded.level) ? Math.max(1, Math.min(AA.DATA.MAX_LEVEL, loaded.level)) : base.level,
            exp: Number.isFinite(loaded.exp) ? Math.max(0, loaded.exp) : base.exp,
            chain: Array.isArray(loaded.chain) && loaded.chain.length > 0 ? loaded.chain : base.chain,
            completedRecipes: Array.isArray(loaded.completedRecipes) ? loaded.completedRecipes : [],
            ownedCoenzymes: Array.isArray(loaded.ownedCoenzymes) ? loaded.ownedCoenzymes : [],
            equippedCoenzymes: Array.isArray(loaded.equippedCoenzymes) ? loaded.equippedCoenzymes : [],
            rares: Array.isArray(loaded.rares) ? loaded.rares : [],
            glossary: Array.isArray(loaded.glossary) ? loaded.glossary : base.glossary,
            atoms: { ...base.atoms, ...(loaded.atoms || {}) },
            items: { ...base.items, ...(loaded.items || {}) },
            questItems: { ...base.questItems, ...(loaded.questItems || {}) },
            openedObjects: { ...base.openedObjects, ...(loaded.openedObjects || {}) },
            flags: { ...base.flags, ...(loaded.flags || {}) },
            quests: { ...base.quests, ...(loaded.quests || {}) },
            trail: [],
            invulnTimer: 0,
          };
          if (!AA.WORLD.AREAS[this.player.areaId]) {
            this.player.areaId = 'CYTOPLASM';
          }
          const st = AA.DATA.computePlayerStats(this.player);
          this.player.hp = Math.min(st.maxHp, Math.max(1, Number(this.player.hp) || st.maxHp));
          this.player.atp = Math.min(st.maxAtp, Math.max(0, Number(this.player.atp) || st.maxAtp));
          return true;
        } catch (err) {
          console.warn('セーブ読込失敗:', err);
          return false;
        }
      },

      startNewGame() {
        this.audio.playLevelUp();
        this.player = createInitialPlayer();
        this.transitionWithFade(AA.STATES.FIELD, { introDialogue: true });
      },

      continueGame() {
        if (this.loadGame()) {
          this.audio.playConfirm();
          this.transitionWithFade(AA.STATES.FIELD, {
            postBattleMessage: 'セーブデータから冒険を再開した！',
          });
        } else {
          this.startNewGame();
        }
      },

      startBossBattle(bossId) {
        this.transitionWithFade(AA.STATES.BOSS_BATTLE, { bossId });
      },

      transitionWithFade(nextState, payload = {}) {
        const overlay = document.getElementById('transition-overlay');
        overlay.classList.remove('hidden');
        requestAnimationFrame(() => overlay.classList.add('active'));
        setTimeout(() => {
          this.stateMachine.transition(nextState, payload);
          overlay.classList.remove('active');
          setTimeout(() => overlay.classList.add('hidden'), 260);
        }, 230);
      },

      unlockGlossary(id) {
        if (!AA.DATA.GLOSSARY[id]) return;
        if (!this.player.glossary.includes(id)) {
          this.player.glossary.push(id);
          this.toast(`📖 分子メモ登録：${AA.DATA.GLOSSARY[id].term}`);
        }
      },

      toast(message, variant = '') {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const div = document.createElement('div');
        div.className = `toast ${variant}`;
        div.textContent = message;
        container.appendChild(div);
        setTimeout(() => {
          div.style.opacity = '0';
          div.style.transition = 'opacity 0.3s';
          setTimeout(() => div.remove(), 320);
        }, 3100);
      },

      setFieldLog(text) {
        const el = document.getElementById('field-log-line');
        if (el) el.textContent = text;
      },

      getCurrentMainQuestText() {
        const f = this.player.flags;
        const len = this.player.chain.length;
        if (f.game_cleared) {
          return '🏆 全章クリア！自由に探索・合成・図鑑コンプを楽しもう';
        }
        if (!f.ch1_cleared) {
          if (len < 3) return '第1章：原子を集めてメニュー(Esc)からアミノ酸を3残基以上に合成しよう';
          return '第1章：細胞質フィールド北東のボス『巨大ミスフォールド体』を倒そう';
        }
        if (!f.ch2_cleared) {
          if (this.player.secondaryStructure === 'NONE') {
            return '第2章：残基数5以上で「二次構造」を獲得し、粗面小胞体へ進もう';
          }
          return '第2章：粗面小胞体の街道の奥でボス『熱波スライム』を倒そう';
        }
        if (!f.ch3_cleared) {
          if (!this.player.folded) {
            return '第3章：ゴルジ体北西『シャペロンの神殿』でフォールディングを解放＆実行しよう';
          }
          return '第3章：ゴルジ体北東のボス『分解酵素プロテアーゼ』を倒してヘム鉄を得よう';
        }
        if (this.player.equippedCoenzymes.length === 0) {
          return '第4章：メニュー「補酵素装備」でホロ酵素化し、活性中心の深淵へ挑もう';
        }
        return '最終決戦：活性中心の深淵の最奥でラスボス『不可逆的阻害剤 Ω』を撃破せよ！';
      },

      syncHud() {
        const p = this.player;
        const st = AA.DATA.computePlayerStats(p);
        const area = AA.WORLD.AREAS[p.areaId];
        const { formatMol, SECONDARY_STRUCTURES, COENZYMES, expForNextLevel, MAX_LEVEL } = AA.DATA;

        document.getElementById('hud-player-name').textContent = p.name;
        document.getElementById('hud-level-badge').textContent = `Lv.${p.level || 1}`;
        document.getElementById('hud-stage-badge').textContent = st.stageName;
        document.getElementById('hud-area-name').textContent = `${area.name}`;
        document.getElementById('hud-chain-len').textContent = `残基:${p.chain.length}`;

        document.getElementById('hud-hp-text').textContent = `${formatMol(p.hp)} / ${formatMol(st.maxHp)}`;
        document.getElementById('hud-hp-fill').style.width = `${Math.max(0, Math.min(100, (p.hp / st.maxHp) * 100))}%`;

        document.getElementById('hud-atp-text').textContent = `${Math.floor(p.atp)} / ${st.maxAtp}`;
        document.getElementById('hud-atp-fill').style.width = `${Math.max(0, Math.min(100, (p.atp / st.maxAtp) * 100))}%`;

        const lv = p.level || 1;
        const nextExp = expForNextLevel(lv);
        const expPct = lv >= MAX_LEVEL ? 100 : Math.min(100, ((p.exp || 0) / Math.max(1, nextExp)) * 100);
        document.getElementById('hud-exp-fill').style.width = `${expPct}%`;
        document.getElementById('hud-exp-text').textContent = lv >= MAX_LEVEL ? 'MAX' : `${p.exp || 0}/${nextExp}`;

        for (const sym of ['C', 'H', 'O', 'N', 'S']) {
          document.getElementById(`atom-${sym}`).textContent = p.atoms[sym] || 0;
        }

        document.getElementById('hud-quest-text').textContent = this.getCurrentMainQuestText();
        document.getElementById('hud-state-tag').textContent = `STATE: ${this.stateMachine.getCurrentStateName()}`;

        // 特性チップ（凝集警告も含む）
        const traits = [];
        if (st.spam.hasSpamPenalty) traits.push('⚠凝集ペナルティ');
        if (p.secondaryStructure !== 'NONE') traits.push(SECONDARY_STRUCTURES[p.secondaryStructure].name);
        if (p.folded) traits.push('三次構造');
        if ((st.completedRecipes || []).length > 0) traits.push(`レシピ×${st.completedRecipes.length}`);
        for (const coId of p.equippedCoenzymes || []) {
          if (COENZYMES[coId]) traits.push(COENZYMES[coId].name.split('（')[0]);
        }
        document.getElementById('hud-traits-row').innerHTML = traits
          .map((t) => `<span class="trait-chip">${t}</span>`)
          .join('');
      },
    };

    return ctx;
  }

  /** 状態遷移に応じてオーバーレイ・HUDの表示を一元同期 */
  function syncDomForState(stateName, ctx) {
    const S = AA.STATES;
    const shell = document.getElementById('game-shell');
    const titleEl = document.getElementById('title-overlay');
    const menuEl = document.getElementById('menu-overlay');
    const hudL = document.getElementById('hud-left');
    const hudR = document.getElementById('hud-right');
    const bottom = document.getElementById('bottom-window');
    const fieldBar = document.getElementById('field-bar-view');
    const dialogue = document.getElementById('dialogue-view');
    const battle = document.getElementById('battle-view');
    const openMenuBtn = document.getElementById('btn-open-menu');
    const restorePill = document.getElementById('hud-restore-pill');

    shell.classList.toggle('field-mode', stateName === S.FIELD);
    titleEl.classList.toggle('hidden', stateName !== S.TITLE);
    menuEl.classList.toggle('hidden', stateName !== S.MENU);

    const showHud = stateName === S.FIELD || stateName === S.BOSS_BATTLE;
    hudL.classList.toggle('hidden', !showHud);
    hudR.classList.toggle('hidden', !showHud);
    bottom.classList.toggle('hidden', !showHud);
    restorePill.classList.add('hidden');

    fieldBar.classList.toggle('hidden', stateName !== S.FIELD || !dialogue.classList.contains('hidden'));
    if (stateName === S.FIELD && !AA.FieldState.dialogue) {
      dialogue.classList.add('hidden');
      fieldBar.classList.remove('hidden');
    }
    battle.classList.toggle('hidden', stateName !== S.BOSS_BATTLE);
    openMenuBtn.classList.toggle('hidden', stateName !== S.FIELD);

    if (stateName === S.FIELD && ctx) {
      ctx.applyFieldHudVisibility();
    }
  }

  function bootstrap() {
    const ctx = createGameContext();
    const sm = new AA.GameStateMachine(ctx);
    ctx.stateMachine = sm;

    // 4つの明確な状態を登録
    sm.register(AA.STATES.TITLE, AA.TitleState);
    sm.register(AA.STATES.FIELD, AA.FieldState);
    sm.register(AA.STATES.BOSS_BATTLE, AA.BossBattleState);
    sm.register(AA.STATES.MENU, AA.MenuState);

    sm.onTransition((nextState) => {
      syncDomForState(nextState, ctx);
      ctx.syncHud();
    });

    document.getElementById('hud-restore-pill').onclick = () => {
      if (sm.getCurrentStateName() === AA.STATES.FIELD && ctx.hudHidden) {
        ctx.toggleFieldHud();
      }
    };

    // ボタンイベント結線
    document.getElementById('btn-new-game').onclick = () => ctx.startNewGame();
    document.getElementById('btn-continue-game').onclick = () => ctx.continueGame();
    document.getElementById('btn-how-to-play').onclick = () => {
      ctx.audio.playConfirm();
      document.getElementById('title-howto-panel').classList.toggle('hidden');
    };

    document.getElementById('btn-mute').onclick = () => {
      const muted = ctx.audio.toggleMute();
      document.getElementById('btn-mute').textContent = muted ? '🔇 ミュート' : '🔊 音ON';
    };

    document.getElementById('btn-open-menu').onclick = () => {
      if (sm.getCurrentStateName() === AA.STATES.FIELD) {
        ctx.audio.playConfirm();
        sm.transition(AA.STATES.MENU, { tab: 'status' });
      }
    };

    document.getElementById('btn-close-menu').onclick = () => {
      if (sm.getCurrentStateName() === AA.STATES.MENU) {
        ctx.audio.playCancel();
        sm.transition(AA.STATES.FIELD);
      }
    };

    document.getElementById('btn-save-game').onclick = () => ctx.saveGame(false);

    document.getElementById('btn-return-title').onclick = () => {
      ctx.audio.playCancel();
      ctx.saveGame(true);
      sm.transition(AA.STATES.TITLE);
    };

    document.getElementById('btn-dialogue-next').onclick = () => {
      if (sm.getCurrentStateName() === AA.STATES.FIELD) {
        AA.FieldState.advanceDialogue(ctx);
      }
    };

    // キャンバスクリックでも会話送り・近くのオブジェクト/NPCへインタラクト可能
    ctx.canvas.addEventListener('click', () => {
      if (sm.getCurrentStateName() === AA.STATES.FIELD) {
        if (AA.FieldState.dialogue) {
          AA.FieldState.advanceDialogue(ctx);
        } else {
          AA.FieldState.interactNearby(ctx);
        }
      }
    });

    // キーボード入力はすべて StateMachine へ一元委譲
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }
      sm.handleKeyDown(e);
    });
    window.addEventListener('keyup', (e) => sm.handleKeyUp(e));

    // 初期状態: TITLE へ遷移
    sm.transition(AA.STATES.TITLE);

    // メインゲームループ
    let lastTs = performance.now();
    function loop(now) {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      sm.update(dt);
      sm.render(ctx.g, dt);
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})(window);
