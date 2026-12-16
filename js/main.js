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
      activeRecipes: [],
      rewardedRecipes: [],
      unlockedSecrets: [],
      secondaryStructure: 'NONE',
      folded: false,
      ownedCoenzymes: [],
      equippedCoenzymes: [],
      hp: 100,
      atp: 30,
      hBonds: 11,
      envPh: 7.4,
      fieldAtkBoostTimer: 0,
      atoms: { C: 3, H: 4, O: 2, N: 2, S: 0 },
      items: {
        ATP_CAPSULE: 2,
        MOLECULAR_CHAPERONE: 1,
        PH_BUFFER: 1,
        PROTEASE_INHIBITOR: 0,
        BUFFER_SOLUTION: 1,
        CATALYST_BOOST: 0,
      },
      materials: {},
      rares: [],
      questItems: { coenzyme_shard: 0 },
      openedObjects: {},
      flags: {
        ch1_cleared: false,
        s2_cleared: false,
        ch2_cleared: false,
        s4_cleared: false,
        ch3_cleared: false,
        s6_cleared: false,
        s7_cleared: false,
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
      worldMapOpen: false,
      _obtainBatch: new Map(),
      _obtainBatchTimer: null,

      /** マイクラ風リアルタイムチャットログへ1行追加（最新6行維持・約5.5秒でフェードアウト） */
      pushChatLog(text, category = 'kill') {
        const container = document.getElementById('action-chat-log');
        if (!container) return;
        const line = document.createElement('div');
        line.className = `chat-log-line cat-${category}`;
        line.textContent = text;
        container.appendChild(line);

        // 最新6行を超えた古い行を即座に整理
        while (container.children.length > 6) {
          container.removeChild(container.firstChild);
        }

        // 4.8秒表示 → 0.8秒かけてゆっくりフェードアウト（合計5.6秒）
        setTimeout(() => {
          line.classList.add('fading');
          setTimeout(() => {
            if (line.parentNode === container) container.removeChild(line);
          }, 820);
        }, 4800);
      },

      /** 連続ドロップ・同時拾得を短時間で1行にまとめて出力（スパム防止） */
      queueObtainLog(label, count = 1) {
        const prev = this._obtainBatch.get(label) || 0;
        this._obtainBatch.set(label, prev + count);
        if (this._obtainBatchTimer) clearTimeout(this._obtainBatchTimer);
        this._obtainBatchTimer = setTimeout(() => {
          const parts = [];
          for (const [name, qty] of this._obtainBatch.entries()) {
            parts.push(qty > 1 ? `${name} ×${qty}` : name);
          }
          this._obtainBatch.clear();
          this._obtainBatchTimer = null;
          if (parts.length > 0) {
            this.pushChatLog(`🔹 [入手] ${parts.join('、')} を獲得`, 'obtain');
          }
        }, 260);
      },

      /** 原子（H×2, O×1, N×1 / 1本）を消費してちぎれた水素結合を修復する */
      repairHBond(batch = false) {
        const p = this.player;
        const maxH = AA.DATA.computeMaxHBonds(p);
        const curH = Number.isFinite(p.hBonds) ? Math.max(0, Math.min(maxH, p.hBonds)) : maxH;
        const missing = maxH - curH;
        if (missing <= 0) {
          this.audio.playConfirm();
          this.pushChatLog('✨ 水素結合はすべて安定（断裂なし）！', 'obtain');
          return 0;
        }
        const cost = AA.DATA.HBOND_REPAIR_COST;
        const maxAffordable = Math.min(
          Math.floor((p.atoms.H || 0) / cost.H),
          Math.floor((p.atoms.O || 0) / cost.O),
          Math.floor((p.atoms.N || 0) / cost.N)
        );
        const count = batch ? Math.min(missing, maxAffordable) : Math.min(1, maxAffordable);
        if (count <= 0) {
          this.audio.playCancel();
          this.pushChatLog(
            `⚠️ [修復不可] 原子不足！1本修復には H×${cost.H}, O×${cost.O}, N×${cost.N} が必要`,
            'warn'
          );
          return 0;
        }
        p.atoms.H -= cost.H * count;
        p.atoms.O -= cost.O * count;
        p.atoms.N -= cost.N * count;
        p.hBonds = curH + count;
        this.audio.playRefold();
        this.pushChatLog(
          `🔧 [構造修復] 水素結合を ${count}本 再形成！（結合: ${p.hBonds}/${maxH}）`,
          'levelup'
        );
        this.syncHud();
        this.saveGame(true);
        return count;
      },

      /** pH緩衝液をクイック使用して周辺pHを 7.4 に中和する（Bキー対応） */
      usePhBufferQuick() {
        const p = this.player;
        if (Math.abs((p.envPh || 7.4) - 7.4) < 0.05) {
          this.audio.playConfirm();
          this.pushChatLog('🧪 周辺環境はすでに pH 7.4（正常）です', 'obtain');
          return false;
        }
        if ((p.items.PH_BUFFER || 0) > 0) {
          p.items.PH_BUFFER -= 1;
          p.envPh = 7.4;
          this.audio.playHeal();
          this.pushChatLog('🧪 [中和完了] pH緩衝液により細胞内環境が pH 7.4 に安定化した！', 'levelup');
          this.syncHud();
          this.saveGame(true);
          return true;
        }
        if ((p.items.BUFFER_SOLUTION || 0) > 0) {
          p.items.BUFFER_SOLUTION -= 1;
          p.envPh = 7.4;
          this.audio.playHeal();
          this.pushChatLog('🧪 [中和完了] 安定化バッファーにより細胞内環境が pH 7.4 に安定化した！', 'levelup');
          this.syncHud();
          this.saveGame(true);
          return true;
        }
        this.audio.playCancel();
        this.pushChatLog(
          '⚠️ [緩衝液なし] pH緩衝液を所持していません！メニュー「構造進化・修復」で調合するか安全地帯へ戻ろう',
          'warn'
        );
        return false;
      },

      /** 原子（C×1, H×3, O×3）から pH緩衝液 を簡易調合 */
      craftPhBuffer() {
        const p = this.player;
        const c = AA.DATA.PH_BUFFER_CRAFT_COST;
        if ((p.atoms.C || 0) < c.C || (p.atoms.H || 0) < c.H || (p.atoms.O || 0) < c.O) {
          this.audio.playCancel();
          return false;
        }
        p.atoms.C -= c.C;
        p.atoms.H -= c.H;
        p.atoms.O -= c.O;
        p.items.PH_BUFFER = (p.items.PH_BUFFER || 0) + 1;
        this.audio.playConfirm();
        this.pushChatLog('🧪 [調合] 原子から pH緩衝液 ×1 を生成した！', 'obtain');
        this.syncHud();
        this.saveGame(true);
        return true;
      },

      /** ホットバー（1〜4キー）即時アイテム使用 */
      useHotbarSlot(slotIndex) {
        const slotItems = ['ATP_CAPSULE', 'PH_BUFFER', 'MOLECULAR_CHAPERONE', 'PROTEASE_INHIBITOR'];
        const itemId = slotItems[slotIndex];
        if (!itemId) return false;
        const p = this.player;
        const st = AA.DATA.computePlayerStats(p);
        const count = p.items[itemId] || 0;
        if (count <= 0) {
          this.audio.playCancel();
          this.pushChatLog(`⚠️ [${slotIndex + 1}] ${AA.DATA.ITEMS[itemId].name} の所持数が 0 です`, 'warn');
          return false;
        }
        if (itemId === 'PH_BUFFER') {
          return this.usePhBufferQuick();
        }
        p.items[itemId] -= 1;
        if (itemId === 'ATP_CAPSULE') {
          p.atp = st.maxAtp;
          this.audio.playHeal();
          this.pushChatLog('⚡ [使用] ATPカプセルで MP(ATP) が全回復した！', 'levelup');
        } else if (itemId === 'MOLECULAR_CHAPERONE') {
          const maxH = AA.DATA.computeMaxHBonds(p);
          p.hBonds = Math.min(maxH, (p.hBonds ?? maxH) + 4);
          const heal = Math.round(st.maxHp * 0.45);
          p.hp = Math.min(st.maxHp, p.hp + heal);
          this.audio.playRefold();
          this.pushChatLog(`🔧 [使用] 分子シャペロンで水素結合修復(${p.hBonds}/${maxH})＆HP+${AA.DATA.formatMol(heal)}！`, 'levelup');
        } else if (itemId === 'PROTEASE_INHIBITOR') {
          p.fieldAtkBoostTimer = 15.0;
          this.audio.playConfirm();
          this.pushChatLog('⚔ [使用] プロテアーゼ阻害薬！15秒間フィールド攻撃力+30%！', 'levelup');
        }
        this.syncHud();
        this.saveGame(true);
        return true;
      },

      /** 全体マップオーバーレイ（Mキー）の開閉＆描画 */
      toggleWorldMap(forceState = null) {
        const isField = this.stateMachine && this.stateMachine.getCurrentStateName() === AA.STATES.FIELD;
        if (!isField && forceState !== false) return;
        this.worldMapOpen = forceState !== null ? forceState : !this.worldMapOpen;
        const overlay = document.getElementById('world-map-overlay');
        if (!overlay) return;
        overlay.classList.toggle('hidden', !this.worldMapOpen);
        if (this.worldMapOpen) {
          this.audio.playConfirm();
          this.renderWorldMapOverlay();
        } else {
          this.audio.playCancel();
        }
      },

      renderWorldMapOverlay() {
        const listEl = document.getElementById('world-stage-list');
        const p = this.player;
        if (listEl) {
          listEl.innerHTML = AA.WORLD.STAGE_ORDER.map((s) => {
            const isCur = p.areaId === s.id;
            const cleared = Boolean(p.flags && p.flags[s.clearFlag]);
            return `
              <div class="stage-node ${isCur ? 'current' : ''} ${cleared ? 'cleared' : ''}">
                <div class="stage-node-title" style="color:${s.color}">
                  Stage ${s.stage}：${s.name} ${isCur ? '📍' : cleared ? '✅' : ''}
                </div>
                <div class="stage-node-meta">${s.levelRange}（ボス推奨Lv.${s.recLv}）｜${s.tier}</div>
                <div class="stage-node-meta">${s.aminoTheme}</div>
              </div>
            `;
          }).join('');
        }
        const zCanvas = document.getElementById('world-map-canvas');
        if (zCanvas && AA.FieldState && typeof AA.FieldState.drawMinimapTo === 'function') {
          AA.FieldState.drawMinimapTo(this, zCanvas);
        }
      },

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
        const chatLog = document.getElementById('action-chat-log');
        const miniBox = document.getElementById('minimap-box');
        const hotbar = document.getElementById('hotbar');
        if (!isField) {
          restorePill.classList.add('hidden');
          if (chatLog) chatLog.classList.add('hidden');
          if (miniBox) miniBox.classList.add('hidden');
          if (hotbar) hotbar.classList.add('hidden');
          return;
        }
        const inDialogue = Boolean(AA.FieldState.dialogue);
        if (this.hudHidden) {
          hudL.classList.add('hidden');
          hudR.classList.add('hidden');
          bottom.classList.toggle('hidden', !inDialogue);
          restorePill.classList.remove('hidden');
          if (chatLog) chatLog.classList.add('hidden');
          if (miniBox) miniBox.classList.add('hidden');
          if (hotbar) hotbar.classList.add('hidden');
        } else {
          hudL.classList.remove('hidden');
          hudR.classList.remove('hidden');
          bottom.classList.remove('hidden');
          restorePill.classList.add('hidden');
          if (chatLog) chatLog.classList.toggle('hidden', inDialogue);
          if (miniBox) miniBox.classList.remove('hidden');
          if (hotbar) hotbar.classList.toggle('hidden', inDialogue);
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
            activeRecipes: Array.isArray(loaded.activeRecipes) ? loaded.activeRecipes.slice(0, AA.DATA.MAX_ACTIVE_RECIPES) : [],
            rewardedRecipes: Array.isArray(loaded.rewardedRecipes) ? loaded.rewardedRecipes : [],
            unlockedSecrets: Array.isArray(loaded.unlockedSecrets) ? loaded.unlockedSecrets : [],
            ownedCoenzymes: Array.isArray(loaded.ownedCoenzymes) ? loaded.ownedCoenzymes : [],
            equippedCoenzymes: Array.isArray(loaded.equippedCoenzymes) ? loaded.equippedCoenzymes : [],
            rares: Array.isArray(loaded.rares) ? loaded.rares : [],
            glossary: Array.isArray(loaded.glossary) ? loaded.glossary : base.glossary,
            atoms: { ...base.atoms, ...(loaded.atoms || {}) },
            items: { ...base.items, ...(loaded.items || {}) },
            materials: { ...(loaded.materials || {}) },
            questItems: { ...base.questItems, ...(loaded.questItems || {}) },
            openedObjects: { ...base.openedObjects, ...(loaded.openedObjects || {}) },
            flags: { ...base.flags, ...(loaded.flags || {}) },
            quests: { ...base.quests, ...(loaded.quests || {}) },
            envPh: Number.isFinite(loaded.envPh) ? Math.max(5.2, Math.min(9.4, loaded.envPh)) : 7.4,
            fieldAtkBoostTimer: 0,
            trail: [],
            invulnTimer: 0,
          };
          if (!AA.WORLD.AREAS[this.player.areaId]) {
            this.player.areaId = 'CYTOPLASM';
          }
          // マップ拡張による壁埋まり防止：現在座標が壁なら安全スポーン地点へ自動補正
          const curArea = AA.WORLD.AREAS[this.player.areaId];
          if (AA.WORLD.isTileBlocked(curArea, this.player.x, this.player.y)) {
            this.player.x = curArea.safeSpawn.x;
            this.player.y = curArea.safeSpawn.y;
          }
          const maxH = AA.DATA.computeMaxHBonds(this.player);
          this.player.hBonds = Number.isFinite(loaded.hBonds)
            ? Math.max(0, Math.min(maxH, loaded.hBonds))
            : maxH;
          // 旧セーブでレシピ達成済みだが activeRecipes 未設定の場合、最大3枠まで自動セット
          if (this.player.activeRecipes.length === 0) {
            const elig = AA.DATA.evaluateRecipes(this.player);
            this.player.activeRecipes = elig.slice(0, AA.DATA.MAX_ACTIVE_RECIPES);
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
        const lv = this.player.level || 1;
        if (f.game_cleared) return '🏆 全8ステージ制覇！隠しレシピ・図鑑コンプを楽しもう';
        if (!f.ch1_cleared) return 'Stage 1：Lv.10を目安に合成し『巨大ミスフォールド体』を倒そう';
        if (!f.s2_cleared) return lv < 15 ? 'Stage 2：解糖系の水路でLv.15にし二次構造(nmol)を解放しよう' : 'Stage 2：中ボス『ホスホフルクト異常体』(推奨Lv.20)を倒そう';
        if (!f.ch2_cleared) return 'Stage 3：粗面小胞体の街道で硫黄Sを集め『熱波スライム』(推奨Lv.32)を倒そう';
        if (!f.s4_cleared) return 'Stage 4：リソソーム廃墟でpH緩衝液を活用し『強酸ハイドロラーゼ』(推奨Lv.45)を倒そう';
        if (!f.ch3_cleared) return !this.player.folded ? 'Stage 5：Lv.40+＆神殿でフォールディング(μmol)し『プロテアーゼ』へ挑もう' : 'Stage 5：ボス『分解酵素プロテアーゼ』(推奨Lv.58)を倒してヘム鉄を得よう';
        if (!f.s6_cleared) return 'Stage 6：Lv.60で補酵素装備(mmol)を解放し『活性酸素シトクロム』(推奨Lv.70)を倒そう';
        if (!f.s7_cleared) return 'Stage 7：核膜孔の回廊でTier 3レシピを完成させ『クロマチン変異複合体』(推奨Lv.80)を倒そう';
        return 'Stage 8：活性中心の深淵でラスボス『不可逆的阻害剤 Ω』(推奨Lv.88)を撃破せよ！';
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

        // 水素結合耐久度（H-Bond）表示
        const hPill = document.getElementById('hud-hbond-pill');
        if (hPill) {
          hPill.textContent = `H結合 ${st.currentHBonds}/${st.maxHBonds}${st.hBondUnstable ? '!' : ''}`;
          hPill.className = `env-pill ${st.hBondUnstable ? 'danger' : st.currentHBonds < st.maxHBonds ? 'warn' : 'ok'}`;
        }

        // 周辺環境 pH 表示
        const phPill = document.getElementById('hud-ph-pill');
        if (phPill) {
          const ps = st.phStatus;
          phPill.textContent = `pH ${ps.ph.toFixed(1)} ${ps.label.replace(/\(.*\)/, '')}`;
          phPill.className = `env-pill ${ps.state.includes('danger') ? 'danger' : ps.state !== 'normal' ? 'warn' : 'ok'}`;
        }

        for (const sym of ['C', 'H', 'O', 'N', 'S']) {
          document.getElementById(`atom-${sym}`).textContent = p.atoms[sym] || 0;
        }

        document.getElementById('hud-quest-text').textContent = this.getCurrentMainQuestText();
        document.getElementById('hud-state-tag').textContent = `STATE: ${this.stateMachine.getCurrentStateName()}`;

        // ホットバー個数同期
        const hotIds = ['ATP_CAPSULE', 'PH_BUFFER', 'MOLECULAR_CHAPERONE', 'PROTEASE_INHIBITOR'];
        hotIds.forEach((id, idx) => {
          const cnt = p.items[id] || 0;
          const el = document.getElementById(`hb-cnt-${idx}`);
          if (el) el.textContent = cnt;
          const slotBtn = document.querySelector(`.hotbar-slot[data-slot="${idx}"]`);
          if (slotBtn) slotBtn.classList.toggle('empty', cnt <= 0);
        });
        const miniLbl = document.getElementById('minimap-label');
        if (miniLbl) miniLbl.textContent = `Stage ${area.stage}`;

        // 特性チップ（凝集警告・等電点沈殿・レシピ枠も含む）
        const traits = [];
        if (st.spam.hasSpamPenalty) traits.push('⚠凝集ペナルティ');
        if (st.piInfo.isIsoelectric) traits.push('⚡pI沈殿(DEF+30%)');
        if (p.secondaryStructure !== 'NONE' && AA.DATA.isSecondaryUnlocked(p)) traits.push(SECONDARY_STRUCTURES[p.secondaryStructure].name);
        if (p.folded && AA.DATA.isFoldingUnlocked(p)) traits.push('三次構造');
        if (st.activeRecipes.length > 0) traits.push(`装備レシピ ${st.activeRecipes.length}/3`);
        if (AA.DATA.isCoenzymeUnlocked(p)) {
          for (const coId of p.equippedCoenzymes || []) {
            if (COENZYMES[coId]) traits.push(COENZYMES[coId].name.split('（')[0]);
          }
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
    const chatLog = document.getElementById('action-chat-log');

    shell.classList.toggle('field-mode', stateName === S.FIELD);
    titleEl.classList.toggle('hidden', stateName !== S.TITLE);
    menuEl.classList.toggle('hidden', stateName !== S.MENU);

    const showHud = stateName === S.FIELD || stateName === S.BOSS_BATTLE;
    hudL.classList.toggle('hidden', !showHud);
    hudR.classList.toggle('hidden', !showHud);
    bottom.classList.toggle('hidden', !showHud);
    restorePill.classList.add('hidden');
    if (chatLog) chatLog.classList.toggle('hidden', stateName !== S.FIELD);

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

    document.getElementById('minimap-box').onclick = () => ctx.toggleWorldMap();
    document.getElementById('btn-close-worldmap').onclick = () => ctx.toggleWorldMap(false);
    document.querySelectorAll('.hotbar-slot').forEach((btn) => {
      btn.onclick = () => {
        if (sm.getCurrentStateName() === AA.STATES.FIELD) {
          ctx.useHotbarSlot(Number(btn.dataset.slot));
        }
      };
    });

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
