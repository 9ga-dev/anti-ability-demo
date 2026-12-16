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
        holo_unlocked: false,
        game_cleared: false,
        s9_cleared: false,
        part2_limit_break: false,
        emergency_refold_ready: false,
      },
      quests: {
        lost_glu: 'not_started',
        sulfur_hunt: 'not_started',
        coenzyme_hunter: 'not_started',
      },
      unlockedStages: [1],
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
      shellScale: 1,
      _notifiedEvoId: null,
      _obtainBatch: new Map(),
      _obtainBatchTimer: null,

      /** 画面サイズ・縦横向きに応じて 960x600 のゲーム画面をアスペクト比維持のまま自動フィット */
      fitViewport() {
        const shell = document.getElementById('game-shell');
        if (!shell) return;
        const vv = global.visualViewport;
        const vw = Math.max(240, vv ? vv.width : global.innerWidth);
        const vh = Math.max(200, vv ? vv.height : global.innerHeight);
        const isPortraitMobile = vh > vw && vw <= 900;
        const padVisible = Boolean(AA.VirtualPad && AA.VirtualPad.enabled && this.stateMachine && this.stateMachine.getCurrentStateName() === AA.STATES.FIELD && !this.worldMapOpen);
        // 縦画面スマホで仮想パッド表示時は下部にパッド空間を確保しつつ横幅いっぱいにフィット
        const availH = isPortraitMobile && padVisible ? Math.max(200, vh - 190) : vh;
        const scale = Math.min(1, vw / 960, availH / 600);
        this.shellScale = Math.max(0.25, scale);
        shell.style.setProperty('--shell-scale', this.shellScale.toFixed(4));
      },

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
        if (AA.VirtualPad) AA.VirtualPad.syncVisibility();
        this.fitViewport();
      },

      /** ステージ到達時に転移ポイント（ファストトラベル）を自動登録 */
      registerUnlockedStage(stageNum) {
        if (!Number.isFinite(stageNum)) return false;
        if (!Array.isArray(this.player.unlockedStages)) {
          this.player.unlockedStages = [1];
        }
        if (this.player.unlockedStages.includes(stageNum)) return false;
        this.player.unlockedStages.push(stageNum);
        this.player.unlockedStages.sort((a, b) => a - b);
        this.pushChatLog(`🌀 [転移ポイント登録] Stage ${stageNum} の転移座標を記録した！`, 'recipe');
        return true;
      },

      /** 第2部（Stage 9以降）突入時のリミッター解除（レベル上限解放＆加算強化上限15.0倍化） */
      triggerPart2LimitBreak() {
        if (!this.player.flags) this.player.flags = {};
        if (this.player.flags.part2_limit_break) return false;
        this.player.flags.part2_limit_break = true;
        this.audio.playLevelUp();
        this.pushChatLog(
          '🔓 [LIMIT BREAK] 第2部領域に到達！レベル上限および生化学強化リミッターが解除された！',
          'levelup'
        );
        this.toast('🔓 LIMIT BREAK！レベル上限および生化学強化リミッター解除！', 'gold');
        this.syncHud();
        this.saveGame(true);
        return true;
      },

      /** 死亡（HP 0）時の同一ステージ初期地点リスポーン処理（進行・所持品全維持＋HP/ATP/H結合全快＋pH7.4＋無敵2.8秒） */
      respawnInCurrentStage() {
        const p = this.player;
        const area = AA.WORLD.AREAS[p.areaId] || AA.WORLD.AREAS.CYTOPLASM;
        const st = AA.DATA.computePlayerStats(p);
        p.x = area.safeSpawn.x;
        p.y = area.safeSpawn.y;
        p.trail = [];
        p.hp = st.maxHp;
        p.atp = st.maxAtp;
        p.hBonds = st.maxHBonds;
        p.envPh = 7.4;
        p.invulnTimer = 2.8;
        this.audio.playRefold();
        this.syncHud();
        this.saveGame(true);
        const msg = `💫 [再フォールディング完了] Stage ${area.stage} の初期地点で再構成された！`;
        this.pushChatLog(msg, 'levelup');
        this.toast(`💫 Stage ${area.stage} の初期地点で再構成された！（無敵保護中）`, 'gold');
        return area;
      },

      /** 解放済みステージへ即座に細胞内ファストトラベルを実行（ボス戦中は不可） */
      warpToStage(areaId) {
        const curState = this.stateMachine && this.stateMachine.getCurrentStateName();
        if (curState === AA.STATES.BOSS_BATTLE) {
          this.audio.playCancel();
          return false;
        }
        const targetArea = AA.WORLD.AREAS[areaId];
        if (!targetArea) return false;

        const stageMeta = AA.WORLD.STAGE_ORDER.find((s) => s.id === areaId);
        const unlocked = Array.isArray(this.player.unlockedStages) ? this.player.unlockedStages : [1];
        const canAccess = unlocked.includes(targetArea.stage) || Boolean(stageMeta && stageMeta.testWarpable);
        if (!canAccess) {
          this.audio.playCancel();
          return false;
        }
        if (!unlocked.includes(targetArea.stage)) {
          this.registerUnlockedStage(targetArea.stage);
        }

        const stageTitle = stageMeta ? stageMeta.name : targetArea.name;

        // 全体マップが開いていれば閉じる
        if (this.worldMapOpen) {
          this.worldMapOpen = false;
          const wm = document.getElementById('world-map-overlay');
          if (wm) wm.classList.add('hidden');
        }

        if (this.player.areaId === areaId) {
          if (curState === AA.STATES.MENU) {
            this.stateMachine.transition(AA.STATES.FIELD);
          }
          return false;
        }

        this.player.areaId = areaId;
        this.player.x = targetArea.safeSpawn.x;
        this.player.y = targetArea.safeSpawn.y;
        this.player.trail = [];
        this.player.envPh = 7.4;

        if (targetArea.stage >= 9 || Boolean(stageMeta && stageMeta.part2)) {
          this.triggerPart2LimitBreak();
        }

        this.audio.playWarp();
        this.saveGame(true);
        const arrivalMsg = `🌀 Stage ${targetArea.stage}『${stageTitle}』へ細胞内転移した！`;
        this.pushChatLog(`🌀 [細胞内転移] Stage ${targetArea.stage}『${stageTitle}』へワープした！`, 'recipe');

        if (curState === AA.STATES.MENU) {
          this.transitionWithFade(AA.STATES.FIELD, {
            respawnMobs: true,
            warpEffect: true,
            postBattleMessage: arrivalMsg,
          });
        } else if (curState === AA.STATES.FIELD && AA.FieldState && typeof AA.FieldState.applyWarpArrival === 'function') {
          AA.FieldState.applyWarpArrival(this, arrivalMsg);
        }
        return true;
      },

      renderWorldMapOverlay() {
        const listEl = document.getElementById('world-stage-list');
        const p = this.player;
        const unlocked = Array.isArray(p.unlockedStages) ? p.unlockedStages : [1];
        if (listEl) {
          listEl.innerHTML = AA.WORLD.STAGE_ORDER.map((s) => {
            const isCur = p.areaId === s.id;
            const isUnlocked = unlocked.includes(s.stage) || Boolean(s.testWarpable);
            const cleared = Boolean(p.flags && p.flags[s.clearFlag]);
            const canWarp = isUnlocked && !isCur;
            const statusText = isCur
              ? '📍 現在地'
              : canWarp
                ? `${cleared ? '✅ ' : s.testWarpable && !unlocked.includes(s.stage) ? '🧪 ' : ''}🌀 クリックでワープ`
                : '🔒 未到達';
            return `
              <div class="stage-node ${s.part2 ? 'part2' : ''} ${isCur ? 'current' : ''} ${cleared ? 'cleared' : ''} ${canWarp ? 'warpable' : ''} ${!isUnlocked ? 'locked' : ''}" ${canWarp ? `data-warp-area="${s.id}" role="button" tabindex="0"` : ''}>
                <div class="stage-node-title" style="color:${isUnlocked ? s.color : '#94a3b8'}">
                  Stage ${s.stage}：${s.name}
                  <span style="float:right;font-size:10px;color:${isCur ? '#6ee7b7' : canWarp ? '#67e8f9' : '#94a3b8'};">${statusText}</span>
                </div>
                <div class="stage-node-meta">${s.levelRange}（ボス推奨Lv.${s.recLv}）｜${s.tier}</div>
                <div class="stage-node-meta">${isUnlocked ? s.aminoTheme : '前のステージのゲートから到達するとワープ解放'}</div>
              </div>
            `;
          }).join('');

          listEl.querySelectorAll('.stage-node.warpable').forEach((node) => {
            node.onclick = () => this.warpToStage(node.dataset.warpArea);
            node.onkeydown = (ev) => {
              if (ev.code === 'Enter' || ev.code === 'Space') {
                ev.preventDefault();
                this.warpToStage(node.dataset.warpArea);
              }
            };
          });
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
        const hotTooltip = document.getElementById('hotbar-tooltip');
        if (!isField) {
          restorePill.classList.add('hidden');
          if (chatLog) chatLog.classList.add('hidden');
          if (miniBox) miniBox.classList.add('hidden');
          if (hotbar) hotbar.classList.add('hidden');
          if (hotTooltip) hotTooltip.classList.add('hidden');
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
          if (hotTooltip) hotTooltip.classList.add('hidden');
        } else {
          hudL.classList.remove('hidden');
          hudR.classList.remove('hidden');
          bottom.classList.remove('hidden');
          restorePill.classList.add('hidden');
          if (chatLog) chatLog.classList.toggle('hidden', inDialogue);
          if (miniBox) miniBox.classList.remove('hidden');
          if (hotbar) hotbar.classList.toggle('hidden', inDialogue);
          if (inDialogue && hotTooltip) hotTooltip.classList.add('hidden');
        }
      },

      /** 既存セーブ救済・テスト用：現在のレベル＆ステージ進行度に応じた適正ランクへステータスを再同期（ダウングレード調整） */
      resyncStatsToStageTier() {
        const p = this.player;
        const lv = p.level || 1;
        const { LEVEL_LOCKS, formatMol, computePlayerStats, evaluateRecipes, canUnlockCoenzyme } = AA.DATA;
        const prevUnit = AA.DATA.UNIT_NAMES[AA.DATA.getUnitRank(p.hp || 100)];
        const prevHolo = Boolean(p.flags && p.flags.holo_unlocked) || (p.equippedCoenzymes || []).length > 0;

        // Lv.65未満 または Stage 6未突破 の場合はホロ酵素・補酵素装備を解除して μmol帯（三次構造）以下へダウングレード
        if (!canUnlockCoenzyme(p)) {
          if (p.flags) p.flags.holo_unlocked = false;
          p.equippedCoenzymes = [];
          if (lv >= LEVEL_LOCKS.FOLDING.level && (p.chain || []).length >= LEVEL_LOCKS.FOLDING.minLen) {
            p.folded = true;
          }
        }
        if (lv < LEVEL_LOCKS.FOLDING.level) {
          p.folded = false;
        }
        if (lv < LEVEL_LOCKS.SECONDARY.level) {
          p.secondaryStructure = 'NONE';
        }

        // 条件から外れたアクティブレシピ枠を整理
        const eligible = evaluateRecipes(p);
        p.completedRecipes = eligible;
        p.activeRecipes = (p.activeRecipes || []).filter((id) => eligible.includes(id)).slice(0, AA.DATA.MAX_ACTIVE_RECIPES);

        const st = computePlayerStats(p);
        p.hp = st.maxHp;
        p.atp = st.maxAtp;
        this._notifiedEvoId = null;

        this.audio.playRefold();
        this.saveGame(true);
        this.syncHud();

        const note = prevHolo && !canUnlockCoenzyme(p)
          ? `🔄 ステータス再同期完了：早期mmol化を解除し ${st.stageName}（${st.unitName}帯 / 最大HP ${formatMol(st.maxHp)}）へ戻しました！`
          : `🔄 ステータス再同期完了：現在適正 ${st.stageName}（${prevUnit}→${st.unitName}帯 / 最大HP ${formatMol(st.maxHp)}）に調整しました！`;
        this.toast(note, 'gold');
        this.pushChatLog(note, 'levelup');
        return st;
      },

      /** タイトル画面から既存セーブデータを適正ランクへ再同期する */
      resyncSavedDataFromTitle() {
        if (!this.loadGame()) {
          this.audio.playCancel();
          this.toast('⚠️ 再同期対象のセーブデータが見つかりません', 'rose');
          return false;
        }
        this.resyncStatsToStageTier();
        return true;
      },

      hasSaveData() {
        try {
          return Boolean(localStorage.getItem(SAVE_KEY));
        } catch {
          return false;
        }
      },

      resetSaveData() {
        try {
          localStorage.removeItem(SAVE_KEY);
        } catch (err) {
          console.warn('セーブ削除失敗:', err);
        }
        this.player = createInitialPlayer();
        this._notifiedEvoId = null;
        this.audio.playCancel();
        this.toast('🗑 セーブデータを初期化しました', 'rose');
        if (this.stateMachine) {
          this.stateMachine.transition(AA.STATES.TITLE);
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
          const mergedFlags = { ...base.flags, ...(loaded.flags || {}) };
          const maxLvAllowed = AA.DATA.getMaxLevel({ ...loaded, flags: mergedFlags });
          this.player = {
            ...base,
            ...loaded,
            level: Number.isFinite(loaded.level) ? Math.max(1, Math.min(maxLvAllowed, loaded.level)) : base.level,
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
            flags: mergedFlags,
            quests: { ...base.quests, ...(loaded.quests || {}) },
            envPh: Number.isFinite(loaded.envPh) ? Math.max(5.0, Math.min(9.4, loaded.envPh)) : 7.4,
            fieldAtkBoostTimer: 0,
            trail: [],
            invulnTimer: 0,
          };
          if (!AA.WORLD.AREAS[this.player.areaId]) {
            this.player.areaId = 'CYTOPLASM';
          }
          // 既存セーブ互換：現在エリアおよび撃破済みフラグから到達済みステージ（Stage 10+ 拡張対応）を安全補完
          const curArea = AA.WORLD.AREAS[this.player.areaId];
          const maxStageNum = AA.WORLD.STAGE_ORDER.reduce((mx, s) => Math.max(mx, s.stage || 1), 9);
          const stageSet = new Set([1]);
          if (Array.isArray(loaded.unlockedStages)) {
            for (const s of loaded.unlockedStages) {
              const n = Number(s);
              if (Number.isInteger(n) && n >= 1 && n <= maxStageNum) stageSet.add(n);
            }
          }
          for (let s = 1; s <= (curArea.stage || 1); s++) {
            stageSet.add(s);
          }
          for (const stageDef of AA.WORLD.STAGE_ORDER) {
            if (stageDef.clearFlag && this.player.flags[stageDef.clearFlag]) {
              stageSet.add(Math.min(maxStageNum, stageDef.stage + 1));
            }
          }
          this.player.unlockedStages = Array.from(stageSet).sort((a, b) => a - b);

          // 第2部リミッター解除フラグの後方互換補完
          if (AA.DATA.isPart2Unlocked(this.player)) {
            this.player.flags.part2_limit_break = true;
          }

          // 既存セーブ互換：Lv.65以上＆Stage 6突破済みかつ補酵素装備済みのプレイヤーのみホロ酵素化フラグを自動補完
          if (this.player.equippedCoenzymes.length > 0 && AA.DATA.canUnlockCoenzyme(this.player)) {
            this.player.flags.holo_unlocked = true;
          }
          this._notifiedEvoId = null;

          // マップ拡張による壁埋まり防止：現在座標が壁なら安全スポーン地点へ自動補正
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
        this._notifiedEvoId = null;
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
        const pendingEvo = AA.DATA.getPendingEvolution(this.player);
        if (pendingEvo) {
          return `✨ 進化可能！メニュー「構造進化」で${pendingEvo.targetName}を実行しよう！`;
        }
        if (f.s9_cleared) return '🏆 第2部 Stage 9 制覇！塩基の海で図鑑コンプ・全レシピ極致を目指そう';
        if (f.game_cleared) return '🧬 第2部開幕！Stage 9『塩基の海』で一本鎖DNA（リアルタイム即死AoE）に挑もう！';
        if (!f.ch1_cleared) return 'Stage 1：Lv.10を目安に合成し『巨大ミスフォールド体』(pmol帯)を倒そう';
        if (!f.s2_cleared) return lv < 15 ? 'Stage 2：解糖系の水路でLv.15にし二次構造(nmol昇格)を解放しよう' : 'Stage 2：中ボス『ホスホフルクト異常体』(推奨Lv.20・nmol帯)を倒そう';
        if (!f.ch2_cleared) return 'Stage 3：粗面小胞体の街道で硫黄Sを集め『熱波スライム』(推奨Lv.32・nmol帯)を倒そう';
        if (!f.s4_cleared) return !this.player.folded ? 'Stage 4：Lv.38でフォールディング(μmol昇格)し『強酸ハイドロラーゼ』(推奨Lv.45)へ挑もう' : 'Stage 4：リソソーム廃墟で『強酸ハイドロラーゼ』(推奨Lv.45・μmol帯)を倒そう';
        if (!f.ch3_cleared) return 'Stage 5：ボス『分解酵素プロテアーゼ』(推奨Lv.58・μmol帯)を倒してヘム鉄を得よう';
        if (!f.s6_cleared) return 'Stage 6：『活性酸素シトクロム』(推奨Lv.70・μmol帯)を撃破し活性ポケット拡張を解禁しよう';
        if (!f.s7_cleared) return lv < 65 ? 'Stage 7：Lv.65へ育成し活性ポケット拡張（ホロ酵素化→mmol昇格）を実行しよう' : 'Stage 7：活性ポケット拡張＋補酵素装備(mmol昇格)で『クロマチン変異複合体』(推奨Lv.80)を倒そう';
        return 'Stage 8：活性中心の深淵でラスボス『不可逆的阻害剤 Ω』(推奨Lv.90・mmol帯)を撃破せよ！';
      },

      syncHud() {
        const p = this.player;
        const st = AA.DATA.computePlayerStats(p);
        const area = AA.WORLD.AREAS[p.areaId];
        const { formatMol, SECONDARY_STRUCTURES, COENZYMES, expForNextLevel } = AA.DATA;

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
        const maxLv = st.maxLevel;
        const nextExp = expForNextLevel(lv, p);
        const expPct = lv >= maxLv ? 100 : Math.min(100, ((p.exp || 0) / Math.max(1, nextExp)) * 100);
        document.getElementById('hud-exp-fill').style.width = `${expPct}%`;
        document.getElementById('hud-exp-text').textContent = lv >= maxLv ? 'MAX' : `${p.exp || 0}/${nextExp}`;

        // 水素結合耐久度（H-Bond）表示（70%未満:-20% / 40%未満:-50%＆レシピ半減）
        const hPill = document.getElementById('hud-hbond-pill');
        if (hPill) {
          const hSuffix = st.hBondCritical ? '(-50%)' : st.hBondUnstable ? '(-20%)' : '';
          hPill.textContent = `H結合 ${st.currentHBonds}/${st.maxHBonds}${hSuffix}`;
          hPill.className = `env-pill ${st.hBondCritical ? 'danger' : st.hBondUnstable ? 'warn' : st.currentHBonds < st.maxHBonds ? 'warn' : 'ok'}`;
          hPill.title = st.hBondCritical
            ? 'H結合40%未満：攻防-50%＆レシピ効果半減（Rキーまたは分子シャペロンで修復）'
            : st.hBondUnstable
              ? 'H結合70%未満：攻防-20%低下中（Rキーまたは分子シャペロンで修復）'
              : 'Rキーで原子消費修復';
        }

        // 周辺環境 pH 表示（正常値 7.2〜7.6 外で毎ターン/毎秒5%スリップ＆ATP消費1.5倍）
        const phPill = document.getElementById('hud-ph-pill');
        if (phPill) {
          const ps = st.phStatus;
          phPill.textContent = `pH ${ps.ph.toFixed(1)} ${ps.label.replace(/\(.*\)/, '')}`;
          phPill.className = `env-pill ${ps.slipDamageRatio > 0 ? 'danger' : 'ok'}`;
          phPill.title = ps.slipDamageRatio > 0
            ? 'pH異常(7.2〜7.6外)：毎ターン/毎秒5%変性スリップ＆ATP消費1.5倍（BキーでpH緩衝液を使用）'
            : 'BキーでpH緩衝液を使用';
        }

        for (const sym of ['C', 'H', 'O', 'N', 'S']) {
          document.getElementById(`atom-${sym}`).textContent = p.atoms[sym] || 0;
        }

        document.getElementById('hud-quest-text').textContent = this.getCurrentMainQuestText();
        document.getElementById('hud-state-tag').textContent = `STATE: ${this.stateMachine.getCurrentStateName()}`;

        // 進化可能アラート（Lv.15 / Lv.38 / Lv.65 未進化時に右上メニューボタンのバッジ＆チャットログで案内）
        const pendingEvo = AA.DATA.getPendingEvolution(p);
        const menuBtn = document.getElementById('btn-open-menu');
        const evoBadge = document.getElementById('menu-evo-badge');
        if (evoBadge) evoBadge.classList.toggle('hidden', !pendingEvo);
        if (menuBtn) menuBtn.classList.toggle('has-evo-alert', Boolean(pendingEvo));
        if (pendingEvo) {
          const curStateName = this.stateMachine && this.stateMachine.getCurrentStateName();
          if (curStateName === AA.STATES.FIELD && this._notifiedEvoId !== pendingEvo.id) {
            this._notifiedEvoId = pendingEvo.id;
            this.pushChatLog(
              '✨ [進化可能] レベル条件を達成！メニューの「構造進化」から上位構造（単位昇格）へ進化できます！',
              'levelup'
            );
          }
        } else {
          this._notifiedEvoId = null;
        }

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

        // 特性チップ（凝集警告・等電点沈殿・リミッター解除・レシピ枠も含む）
        const traits = [];
        if (st.part2LimitBreak) traits.push('🔓LIMIT BREAK');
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
    const miniBox = document.getElementById('minimap-box');
    const hotbar = document.getElementById('hotbar');
    const hotTooltip = document.getElementById('hotbar-tooltip');
    const glossTooltip = document.getElementById('glossary-tooltip');
    const worldMapEl = document.getElementById('world-map-overlay');

    shell.classList.toggle('field-mode', stateName === S.FIELD);
    shell.classList.toggle('boss-mode', stateName === S.BOSS_BATTLE);
    titleEl.classList.toggle('hidden', stateName !== S.TITLE);
    menuEl.classList.toggle('hidden', stateName !== S.MENU);

    const showHud = stateName === S.FIELD || stateName === S.BOSS_BATTLE;
    hudL.classList.toggle('hidden', !showHud);
    hudR.classList.toggle('hidden', !showHud);
    bottom.classList.toggle('hidden', !showHud);
    restorePill.classList.add('hidden');

    if (stateName !== S.FIELD) {
      if (ctx) ctx.worldMapOpen = false;
      if (worldMapEl) worldMapEl.classList.add('hidden');
      if (chatLog) chatLog.classList.add('hidden');
      if (miniBox) miniBox.classList.add('hidden');
      if (hotbar) hotbar.classList.add('hidden');
      if (hotTooltip) hotTooltip.classList.add('hidden');
    }
    if (stateName !== S.MENU && glossTooltip) {
      glossTooltip.classList.add('hidden');
    }

    fieldBar.classList.toggle('hidden', stateName !== S.FIELD || !dialogue.classList.contains('hidden'));
    if (stateName === S.FIELD && !AA.FieldState.dialogue) {
      dialogue.classList.add('hidden');
      fieldBar.classList.remove('hidden');
    }
    battle.classList.toggle('hidden', stateName !== S.BOSS_BATTLE);
    openMenuBtn.classList.toggle('hidden', stateName !== S.FIELD);

    if (ctx) {
      ctx.applyFieldHudVisibility();
      if (AA.VirtualPad) AA.VirtualPad.syncVisibility();
      ctx.fitViewport();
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
      if (AA.UIFX) {
        AA.UIFX.hideFocusRing();
        AA.UIFX.hideLockTooltip();
      }
    });

    if (AA.UIFX) {
      AA.UIFX.init(ctx);
    }
    if (AA.VirtualPad) {
      AA.VirtualPad.init(ctx);
    }

    // 縦横リサイズ・回転時の自動スケーリング＆モバイル誤ズーム防止
    ctx.fitViewport();
    window.addEventListener('resize', () => ctx.fitViewport());
    window.addEventListener('orientationchange', () => setTimeout(() => ctx.fitViewport(), 80));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => ctx.fitViewport());
    }
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

    document.getElementById('hud-restore-pill').onclick = () => {
      if (sm.getCurrentStateName() === AA.STATES.FIELD && ctx.hudHidden) {
        ctx.toggleFieldHud();
      }
    };

    document.getElementById('minimap-box').onclick = () => ctx.toggleWorldMap();
    document.getElementById('btn-close-worldmap').onclick = () => ctx.toggleWorldMap(false);

    // ホットバー（1〜4）クリック＆ホバーツールチップ制御
    const HOTBAR_INFO = [
      {
        itemId: 'ATP_CAPSULE',
        title: '⚡ ATPカプセル（[1]キーで使用）',
        desc: 'MP（ATP）を即座に回復するエネルギー源。スキル連発や探索時のATP枯渇対策に有効。',
      },
      {
        itemId: 'PH_BUFFER',
        title: '🧪 pH緩衝液（[2]キーで使用）',
        desc: '酸性・塩基性に傾いた周辺環境を一瞬で正常値（pH 7.4）へ中和し、スリップダメージと変性を防ぐ。',
      },
      {
        itemId: 'MOLECULAR_CHAPERONE',
        title: '🔧 分子シャペロン（[3]キーで使用）',
        desc: '敵の攻撃や熱でちぎれた「水素結合（H結合）」を修復し、変性デバフを解除して立体構造を安定化させる。',
      },
      {
        itemId: 'PROTEASE_INHIBITOR',
        title: '⚔️ プロテアーゼ阻害薬（[4]キーで使用）',
        desc: '一定時間、周囲の敵や分解酵素による切断ダメージを大幅に軽減し、攻撃・阻害耐性を高める。',
      },
    ];

    const hotTooltip = document.getElementById('hotbar-tooltip');
    const gameShell = document.getElementById('game-shell');

    const showHotbarTooltip = (btn, idx) => {
      if (sm.getCurrentStateName() !== AA.STATES.FIELD || ctx.hudHidden) return;
      const info = HOTBAR_INFO[idx];
      if (!info || !hotTooltip) return;
      const count = ctx.player.items[info.itemId] || 0;
      const unownedNote = count <= 0 ? '<div class="tt-unowned">※未所持（敵ドロップやメニューから入手）</div>' : '';
      hotTooltip.innerHTML = `
        <div class="tt-header">
          <span class="tt-title">${info.title}</span>
          <span class="quest-badge ${count > 0 ? 'done' : 'locked'}">所持 ${count}</span>
        </div>
        <div class="tt-desc">${info.desc}</div>
        ${unownedNote}
      `;
      hotTooltip.classList.remove('hidden');

      // スロットのすぐ上に配置し、右端・左端で見切れないよう自動補正（スケーリング座標対応）
      const scale = ctx.shellScale || 1;
      const shellRect = gameShell.getBoundingClientRect();
      const slotRect = btn.getBoundingClientRect();
      const ttW = hotTooltip.offsetWidth || 276;
      const ttH = hotTooltip.offsetHeight || 86;
      const slotCenterX = (slotRect.left - shellRect.left + slotRect.width / 2) / scale;
      const left = Math.max(8, Math.min(960 - ttW - 8, slotCenterX - ttW / 2));
      const top = Math.max(8, (slotRect.top - shellRect.top) / scale - ttH - 8);
      hotTooltip.style.left = `${Math.round(left)}px`;
      hotTooltip.style.top = `${Math.round(top)}px`;
    };

    const hideHotbarTooltip = () => {
      if (hotTooltip) hotTooltip.classList.add('hidden');
    };

    document.querySelectorAll('.hotbar-slot').forEach((btn) => {
      const idx = Number(btn.dataset.slot);
      btn.onclick = () => {
        if (sm.getCurrentStateName() === AA.STATES.FIELD) {
          ctx.useHotbarSlot(idx);
          showHotbarTooltip(btn, idx);
        }
      };
      btn.addEventListener('mouseenter', () => showHotbarTooltip(btn, idx));
      btn.addEventListener('mouseleave', hideHotbarTooltip);
      btn.addEventListener('focus', () => showHotbarTooltip(btn, idx));
      btn.addEventListener('blur', hideHotbarTooltip);
    });

    // ボタンイベント結線
    document.getElementById('btn-new-game').onclick = () => ctx.startNewGame();
    document.getElementById('btn-continue-game').onclick = () => ctx.continueGame();
    const resyncTitleBtn = document.getElementById('btn-resync-save-title');
    if (resyncTitleBtn) {
      resyncTitleBtn.onclick = () => ctx.resyncSavedDataFromTitle();
    }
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
        const pendingEvo = AA.DATA.getPendingEvolution(ctx.player);
        sm.transition(AA.STATES.MENU, { tab: pendingEvo ? pendingEvo.tab : 'status' });
      }
    };

    document.getElementById('btn-close-menu').onclick = () => {
      if (sm.getCurrentStateName() === AA.STATES.MENU) {
        ctx.audio.playCancel();
        sm.transition(AA.STATES.FIELD);
      }
    };

    document.getElementById('btn-save-game').onclick = () => ctx.saveGame(false);

    // 誤操作防止：セーブデータ初期化は1.0秒長押しで実行
    const resetTitleBtn = document.getElementById('btn-reset-save-title');
    if (resetTitleBtn && AA.UIFX) {
      AA.UIFX.bindHoldButton(resetTitleBtn, {
        durationMs: 1000,
        onComplete: () => ctx.resetSaveData(),
      });
    }
    const resetMenuBtn = document.getElementById('btn-reset-save-menu');
    if (resetMenuBtn && AA.UIFX) {
      AA.UIFX.bindHoldButton(resetMenuBtn, {
        durationMs: 1000,
        onComplete: () => ctx.resetSaveData(),
      });
    }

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
