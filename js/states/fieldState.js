/**
 * FIELD 状態（2D見下ろしマップ探索・NPC会話・原子回収・ゼルダ風リアルタイム雑魚戦）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const FieldState = {
    enter(ctx, payload = {}) {
      this.time = this.time || 0;
      this.keys = {};
      this.attack = { active: false, timer: 0, duration: 0.24, cooldown: 0, angle: 0, reach: 54, hitIds: new Set() };
      this.dialogue = null;
      this.portalCooldown = 0.4;
      this.hitstopTimer = 0;
      this.shakeTimer = 0;
      this.damageFlash = 0;
      this.dashBurstTimer = 0;
      this.dashBurstCooldown = 0;
      this.fieldSkillCooldown = 0;
      this.shiftPrevHeld = false;

      const needRespawn =
        payload.introDialogue ||
        payload.respawnMobs ||
        this.spawnedAreaId !== ctx.player.areaId ||
        !this.mobs ||
        this.mobs.length === 0;

      if (needRespawn) {
        this.floatingTexts = [];
        this.particles = [];
        this.drops = [];
        this.emergencyRefoldUsed = false;
        this.clearCombatEffects();
        this.spawnMobsForArea(ctx);
      } else {
        this.projectiles = this.projectiles || [];
        this.enemySlashes = this.enemySlashes || [];
        this.hazardZones = this.hazardZones || [];
      }

      const curArea = AA.WORLD.AREAS[ctx.player.areaId];
      if (curArea && curArea.stage >= 9) {
        ctx.triggerPart2LimitBreak();
      }

      if (payload.introDialogue) {
        this.openDialogue(ctx, 'リボソーム長老', '合成ガイド', [
          'おお、目覚めたか！お前は今、たった1個の必須アミノ酸「メチオニン（Met）」じゃ。',
          '難しく考えんでいい！この世界の基本はRPGと同じじゃ。\n「原子（C・H・O・N・S）」は素材、つなげた「アミノ酸」はパーティの仲間、HPの「pmol」は分子の数じゃよ！',
          'まずは村のみんなに話しかけ、東のフィールドで光る敵を Space キーのリボン攻撃で倒して原子を集めてくるのじゃ！\n（Esc または X キーのメニューから、いつでもアミノ酸合成ができるぞ）',
        ], ['amino_acid', 'peptide_bond', 'ribosome', 'mol_unit']);
      } else if (payload.postBattleMessage) {
        ctx.setFieldLog(payload.postBattleMessage);
      }

      if (payload.warpEffect) {
        this.spawnWarpBurst(ctx.player.x, ctx.player.y);
      }

      if (payload.respawnedStage) {
        ctx.player.invulnTimer = 2.8;
        this.spawnWarpBurst(ctx.player.x, ctx.player.y);
        ctx.pushChatLog(`💫 [再フォールディング完了] Stage ${payload.respawnedStage} の初期地点で再構成された！`, 'levelup');
      }

      if (payload.victoryEnding) {
        ctx.registerUnlockedStage(9);
        ctx.triggerPart2LimitBreak();
        this.openDialogue(ctx, 'ホロ酵素の賢者', '細胞守護者', [
          '見事じゃ！！最終アンチアビリティ『不可逆的阻害剤 Ω』を完全に中和したか！',
          'たった1個のメチオニン（100 pmol）から始まり、アミノ酸を繋ぎ、二次構造・フォールディング・補酵素を経て、ついに mmol 級の真のホロ酵素へと至ったのじゃな！',
          '🎉 第1部クリアおめでとう！東のゲート（およびワープ一覧）から【第2部（本番編）Stage 9：塩基の海（ヌクレオチド・プール）】が解放されたぞ！核酸塩基の群れとリアルタイム即死AoEに挑むのじゃ！',
        ], ['coenzyme_holo', 'competitive_inhibition', 'nucleotide_sea']);
      }

      ctx.syncHud();
    },

    exit(ctx, nextState) {
      this.keys = {};
      this.dialogue = null;
      document.getElementById('dialogue-view').classList.add('hidden');
      // MENU 遷移時は一時停止（保持）、それ以外（BOSS_BATTLE / TITLE 等）では弾・エフェクトを完全リセット
      if (nextState !== AA.STATES.MENU) {
        this.clearCombatEffects();
      }
    },

    clearCombatEffects() {
      this.projectiles = [];
      this.enemySlashes = [];
      this.enemyBeams = [];
      this.delayedAoes = [];
      this.lethalAoes = [];
      this.lethalExplosions = [];
      this.hazardZones = [];
      this.phLeakRipples = [];
      this.hitstopTimer = 0;
      this.shakeTimer = 0;
      this.damageFlash = 0;
      this.dashBurstTimer = 0;
      this.dashBurstCooldown = 0;
      this.fieldSkillCooldown = 0;
      this.shiftPrevHeld = false;
      this.phSlipTimer = 0;
      this.heatTickTimer = 0;
    },

    spawnWarpBurst(x, y) {
      if (!this.particles) this.particles = [];
      if (!this.phLeakRipples) this.phLeakRipples = [];
      if (!this.floatingTexts) this.floatingTexts = [];
      const colors = ['#00f5d4', '#38bdf8', '#c084fc', '#e879f9'];
      for (let i = 0; i < 28; i++) {
        const ang = (Math.PI * 2 * i) / 28 + (i % 2) * 0.14;
        const spd = 55 + (i % 3) * 38 + Math.random() * 24;
        const life = 0.48 + Math.random() * 0.3;
        this.particles.push({
          x: x + Math.cos(ang) * 8,
          y: y + Math.sin(ang) * 8,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life,
          maxLife: life,
          r: 3 + (i % 2) * 1.4,
          color: colors[i % colors.length],
        });
      }
      this.phLeakRipples.push(
        { x, y, radius: 8, maxRadius: 72, color: '#00f5d4', life: 0.55, maxLife: 0.55 },
        { x, y, radius: 14, maxRadius: 108, color: '#c084fc', life: 0.78, maxLife: 0.78 }
      );
      this.floatingTexts.push({
        x,
        y: y - 28,
        text: '🌀 転移完了!',
        color: '#67e8f9',
        life: 0.95,
      });
    },

    /** 全体マップ（Mキー）等からフィールド滞在中のままワープした際の着地処理 */
    applyWarpArrival(ctx, logMsg = '') {
      this.portalCooldown = 0.8;
      this.dialogue = null;
      this.floatingTexts = [];
      this.particles = [];
      this.spawnMobsForArea(ctx);
      this.spawnWarpBurst(ctx.player.x, ctx.player.y);
      if (logMsg) ctx.setFieldLog(logMsg);
      ctx.syncHud();
    },

    spawnMobsForArea(ctx) {
      const { AREAS, TILE, isTileBlocked, isInSafeZone } = AA.WORLD;
      const area = AREAS[ctx.player.areaId];
      this.spawnedAreaId = ctx.player.areaId;
      this.mobs = [];
      this.drops = [];
      this.emergencyRefoldUsed = false;
      this.clearCombatEffects();
      if (!area || !area.mobTemplates || area.mobTemplates.length === 0) return;

      let idSeq = 1;
      for (let i = 0; i < area.mobCount; i++) {
        const tpl = area.mobTemplates[i % area.mobTemplates.length];
        const r = tpl.spawnRect;
        let sx = (r.x0 + 1) * TILE;
        let sy = (r.y0 + 1) * TILE;
        for (let tries = 0; tries < 25; tries++) {
          const rx = (r.x0 + Math.random() * (r.x1 - r.x0)) * TILE;
          const ry = (r.y0 + Math.random() * (r.y1 - r.y0)) * TILE;
          if (!isTileBlocked(area, rx, ry) && !isInSafeZone(area, rx, ry)) {
            sx = rx;
            sy = ry;
            break;
          }
        }
        this.mobs.push({
          id: `mob_${area.id}_${idSeq++}`,
          ...tpl,
          maxHp: tpl.hp,
          hp: tpl.hp,
          x: sx,
          y: sy,
          homeX: sx,
          homeY: sy,
          vx: 0,
          vy: 0,
          wanderTimer: Math.random() * 2,
          hitFlash: 0,
          knockX: 0,
          knockY: 0,
          respawnTimer: 0,
          alive: true,
          aiState: 'idle', // idle | windup | charging | reaim
          aiTimer: 0,
          aiMaxTimer: 0.5,
          activePattern: tpl.attackPatterns ? tpl.attackPatterns[0] : (tpl.aiType || 'melee'),
          patternIdx: 0,
          chargeStage: 0,
          attackCooldown: 0.7 + Math.random() * 0.9,
          aimAngle: 0,
          chargeVx: 0,
          chargeVy: 0,
        });
      }

      // 第2部：リアルタイム・フィールドボス（Stage 9 一本鎖DNA 等）
      if (area.fieldBossTemplate) {
        const fb = area.fieldBossTemplate;
        this.mobs.push({
          id: `field_boss_${area.id}`,
          ...fb,
          maxHp: fb.hp,
          hp: fb.hp,
          x: fb.spawnX,
          y: fb.spawnY,
          homeX: fb.spawnX,
          homeY: fb.spawnY,
          vx: 0,
          vy: 0,
          wanderTimer: 0.8,
          hitFlash: 0,
          knockX: 0,
          knockY: 0,
          respawnTimer: 0,
          alive: true,
          aiState: 'idle',
          aiTimer: 0,
          aiMaxTimer: 0.6,
          activePattern: fb.attackPatterns ? fb.attackPatterns[0] : 'lethal_aoe_circle',
          patternIdx: 0,
          chargeStage: 0,
          attackCooldown: 1.6,
          aimAngle: Math.PI,
          chargeVx: 0,
          chargeVy: 0,
        });
      }
    },

    openDialogue(ctx, speaker, role, pages, unlockGlossaryIds = [], onFinish = null) {
      this.dialogue = {
        speaker,
        role,
        pages,
        index: 0,
        onFinish,
      };
      this.keys = {};

      if (unlockGlossaryIds && unlockGlossaryIds.length > 0) {
        for (const gid of unlockGlossaryIds) {
          ctx.unlockGlossary(gid);
        }
      }

      document.getElementById('bottom-window').classList.remove('hidden');
      document.getElementById('field-bar-view').classList.add('hidden');
      document.getElementById('dialogue-view').classList.remove('hidden');
      const chatEl = document.getElementById('action-chat-log');
      if (chatEl) chatEl.classList.add('hidden');
      this.renderDialogueBox(ctx);
      ctx.audio.playTalk();
    },

    renderDialogueBox() {
      if (!this.dialogue) return;
      document.getElementById('dialogue-speaker').textContent = this.dialogue.speaker;
      document.getElementById('dialogue-role').textContent = this.dialogue.role;
      document.getElementById('dialogue-text').textContent = this.dialogue.pages[this.dialogue.index];
    },

    advanceDialogue(ctx) {
      if (!this.dialogue) return;
      this.dialogue.index++;
      if (this.dialogue.index >= this.dialogue.pages.length) {
        const cb = this.dialogue.onFinish;
        this.dialogue = null;
        document.getElementById('dialogue-view').classList.add('hidden');
        document.getElementById('field-bar-view').classList.remove('hidden');
        ctx.applyFieldHudVisibility();
        ctx.audio.playConfirm();
        if (typeof cb === 'function') cb();
        ctx.syncHud();
      } else {
        this.renderDialogueBox();
        ctx.audio.playTalk();
      }
    },

    update(ctx, dt) {
      this.time += dt;
      if (this.portalCooldown > 0) this.portalCooldown -= dt;

      const player = ctx.player;
      const stats = AA.DATA.computePlayerStats(player);
      const area = AA.WORLD.AREAS[player.areaId];

      // 無敵タイマー更新
      if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);

      // 会話中・全体マップ表示中は移動・戦闘を一時停止
      if (this.dialogue || ctx.worldMapOpen) {
        AA.RIBBON.updateChainTrail(player, this.time);
        return;
      }

      if (player.fieldAtkBoostTimer > 0) {
        player.fieldAtkBoostTimer = Math.max(0, player.fieldAtkBoostTimer - dt);
      }

      // フィールドでの時間経過による ATP 回復 & ホメオスタシス安全地帯 / 環境ギミック床 / pHスリップ
      const inSafeNow = AA.WORLD.isInSafeZone(area, player.x, player.y);
      const curTile = AA.WORLD.getTileAt(area, player.x, player.y);
      if (player.atp < stats.maxAtp) {
        const regenRate = inSafeNow ? 8 : 2.6;
        player.atp = Math.min(stats.maxAtp, player.atp + regenRate * dt);
      }

      if (inSafeNow) {
        if (Math.abs((player.envPh || 7.4) - 7.4) >= 0.05) {
          player.envPh = 7.4;
          ctx.pushChatLog('🏡 [ホメオスタシス] 安全地帯の緩衝作用により pH 7.4 に安定化した！', 'levelup');
        }
        this.phSlipTimer = 0;
        this.heatTickTimer = 0;
      } else {
        // 環境床 5: 高熱ストレス地帯（ヒートショック：Taqポリメラーゼで完全無効）
        if (curTile === 5 && !stats.heatImmune) {
          this.heatTickTimer = (this.heatTickTimer || 0) + dt;
          if (this.heatTickTimer >= 1.15) {
            this.heatTickTimer -= 1.15;
            const heatDmg = Math.max(1, Math.round(stats.maxHp * 0.025 * (stats.statusReduce50 ? 0.5 : 1)));
            if (player.hp > 1) player.hp = Math.max(1, player.hp - heatDmg);
            this.floatingTexts.push({ x: player.x, y: player.y - 24, text: `🔥熱ストレス -${AA.DATA.formatMol(heatDmg)}`, color: '#fb923c', life: 0.85 });
            if (stats.currentHBonds > 0 && Math.random() < 0.38 * (1 - stats.hBondResist)) {
              player.hBonds = Math.max(0, stats.currentHBonds - 1);
              ctx.pushChatLog(`🔥 [高熱ストレス] ヒートショックで水素結合が断裂！(残り ${player.hBonds}/${stats.maxHBonds})`, 'warn');
            }
          }
        } else {
          this.heatTickTimer = 0;
        }

        // 環境床 6: 強酸沼（pH 5.5 方向へ急落） / 7: 強アルカリ沼（pH 9.0 方向へ急上昇）
        if (curTile === 6) {
          player.envPh = Math.max(5.5, Math.round(((player.envPh || 7.4) - 0.48 * dt) * 100) / 100);
        } else if (curTile === 7) {
          player.envPh = Math.min(9.0, Math.round(((player.envPh || 7.4) + 0.48 * dt) * 100) / 100);
        }

        // pH危険域のスリップダメージ（GFPは50%軽減）
        if (stats.phStatus.slipDamageRatio > 0) {
          this.phSlipTimer = (this.phSlipTimer || 0) + dt;
          if (this.phSlipTimer >= 1.0) {
            this.phSlipTimer -= 1.0;
            const gfpMult = stats.statusReduce50 ? 0.5 : 1.0;
            const slip = Math.max(1, Math.round(stats.maxHp * stats.phStatus.slipDamageRatio * gfpMult));
            if (player.hp > 1) {
              player.hp = Math.max(1, player.hp - slip);
              this.floatingTexts.push({ x: player.x, y: player.y - 26, text: `-${AA.DATA.formatMol(slip)} (pH)`, color: stats.phStatus.color, life: 0.85 });
            }
          }
        }
      }

      // 移動入力（キーボード WASD/矢印 ＋ モバイル仮想アナログスティック両対応）
      let mx = 0;
      let my = 0;
      if (this.keys.ArrowUp || this.keys.KeyW) my -= 1;
      if (this.keys.ArrowDown || this.keys.KeyS) my += 1;
      if (this.keys.ArrowLeft || this.keys.KeyA) mx -= 1;
      if (this.keys.ArrowRight || this.keys.KeyD) mx += 1;

      const vpad = AA.VirtualPad;
      if (vpad && vpad.enabled && (vpad.moveX !== 0 || vpad.moveY !== 0)) {
        mx += vpad.moveX;
        my += vpad.moveY;
      }

      const rawMag = Math.hypot(mx, my);
      const isMoving = rawMag > 0.05;
      let speed = stats.moveSpeed;
      // 環境床 8: 高粘度・ATP消費フィールド（移動速度×0.68＋移動中ATP消費・pH異常時1.5倍）
      if (curTile === 8) {
        speed *= 0.68;
        if (isMoving) player.atp = Math.max(0, player.atp - 4.5 * stats.phStatus.atpCostMult * dt);
      }

      // クールダウン更新
      if (this.dashBurstTimer > 0) this.dashBurstTimer = Math.max(0, this.dashBurstTimer - dt);
      if (this.dashBurstCooldown > 0) this.dashBurstCooldown = Math.max(0, this.dashBurstCooldown - dt);
      if (this.fieldSkillCooldown > 0) this.fieldSkillCooldown = Math.max(0, this.fieldSkillCooldown - dt);

      // 回避ダッシュ入力（PC Shift / スマホ仮想ダッシュボタン両対応＋初動回避ステップでAoE回避性向上）
      const shiftHeld = Boolean(this.keys.ShiftLeft || this.keys.ShiftRight);
      const shiftJustPressed = shiftHeld && !this.shiftPrevHeld;
      this.shiftPrevHeld = shiftHeld;
      const vpadDashHeld = Boolean(vpad && vpad.enabled && vpad.dashHeld);
      const vpadDashJustPressed = Boolean(vpad && vpad.enabled && vpad.consumeDashJustPressed());

      if ((shiftJustPressed || vpadDashJustPressed) && this.dashBurstCooldown <= 0 && player.atp >= 4) {
        this.dashBurstTimer = 0.2;
        this.dashBurstCooldown = 0.48;
        player.atp = Math.max(0, player.atp - 4 * stats.phStatus.atpCostMult);
        ctx.audio.playAttack();
        for (let k = 0; k < 6; k++) {
          const a = player.facingAngle + Math.PI + (Math.random() - 0.5) * 1.1;
          this.particles.push({
            x: player.x,
            y: player.y,
            vx: Math.cos(a) * (75 + Math.random() * 55),
            vy: Math.sin(a) * (75 + Math.random() * 55),
            life: 0.24,
            maxLife: 0.24,
            r: 3.6,
            color: '#00f5d4',
          });
        }
      }

      const dashBurstActive = this.dashBurstTimer > 0;
      const dashing = (shiftHeld || vpadDashHeld) && isMoving && player.atp > 1;
      if (dashBurstActive) {
        speed *= 2.25;
      } else if (dashing) {
        speed *= 1.58;
        player.atp = Math.max(0, player.atp - 9.0 * stats.phStatus.atpCostMult * dt);
        if (Math.random() < 0.48) {
          this.particles.push({
            x: player.x,
            y: player.y,
            vx: -mx * 24,
            vy: -my * 24,
            life: 0.25,
            maxLife: 0.25,
            r: 3.5,
            color: '#38bdf8',
          });
        }
      }

      if (isMoving || dashBurstActive) {
        if (isMoving) {
          const effMag = Math.min(1, rawMag);
          mx = (mx / rawMag) * effMag;
          my = (my / rawMag) * effMag;
          player.facingAngle = Math.atan2(my, mx);
        } else {
          // 立ち止まり状態で回避ダッシュを押した瞬間は向いている方向へステップ回避
          mx = Math.cos(player.facingAngle);
          my = Math.sin(player.facingAngle);
        }

        const nextX = player.x + mx * speed * dt;
        const nextY = player.y + my * speed * dt;
        const pad = 11;

        if (
          !AA.WORLD.isTileBlocked(area, nextX - pad, player.y - pad) &&
          !AA.WORLD.isTileBlocked(area, nextX + pad, player.y + pad) &&
          !AA.WORLD.isTileBlocked(area, nextX + pad, player.y - pad) &&
          !AA.WORLD.isTileBlocked(area, nextX - pad, player.y + pad)
        ) {
          player.x = nextX;
        }
        if (
          !AA.WORLD.isTileBlocked(area, player.x - pad, nextY - pad) &&
          !AA.WORLD.isTileBlocked(area, player.x + pad, nextY + pad) &&
          !AA.WORLD.isTileBlocked(area, player.x + pad, nextY - pad) &&
          !AA.WORLD.isTileBlocked(area, player.x - pad, nextY + pad)
        ) {
          player.y = nextY;
        }
      }

      // 仮想パッドのコンテキスト表記（スキル／調べる／つぎへ・回避クールダウン）同期
      if (vpad && vpad.enabled) {
        vpad.updateContextHints(this.hasNearbyInteractable(ctx), Boolean(this.dialogue), this.dashBurstCooldown > 0);
      }

      // リボンモデルの追従物理更新
      AA.RIBBON.updateChainTrail(player, this.time);

      // リアルタイム攻撃判定の更新
      if (this.attack.cooldown > 0) this.attack.cooldown -= dt;
      if (this.attack.active) {
        this.attack.timer -= dt;
        this.checkMeleeHits(ctx, stats);
        if (this.attack.timer <= 0) {
          this.attack.active = false;
        }
      }

      // 被弾時のヒットストップ・シェイク・赤フラッシュ更新
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt);
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        return;
      }

      // 雑魚敵 AI 更新（近距離・遠距離・突進）
      this.updateMobs(ctx, area, stats, dt);

      // 敵プロジェクタイル・斬撃・毒霧フィールドの更新
      this.updateProjectilesAndHazards(ctx, area, stats, dt);

      // ドロップ原子粒子の磁気吸い寄せ＆回収
      this.updateDrops(ctx, dt);

      // パーティクル＆浮遊ダメージ文字
      this.updateEffects(dt);

      // ボス接触判定
      this.checkBossTrigger(ctx, area);

      // エリア移動ポータル判定
      this.checkPortals(ctx, area);

      ctx.syncHud();
    },

    triggerFieldAttack(ctx) {
      if (this.dialogue || this.attack.cooldown > 0) return;
      const stats = AA.DATA.computePlayerStats(ctx.player);
      this.attack.active = true;
      this.attack.duration = 0.22;
      this.attack.timer = 0.22;
      this.attack.cooldown = 0.32;
      this.attack.angle = ctx.player.facingAngle;
      this.attack.reach = stats.attackReach;
      this.attack.hitIds = new Set();
      ctx.audio.playAttack();
    },

    /** フィールドスキル（Qキー / 仮想パッド「スキル」）：ATP 10 消費の360°リボン共鳴波＋敵弾消去 */
    triggerFieldSkill(ctx) {
      if (this.dialogue || (this.fieldSkillCooldown || 0) > 0) return;
      const player = ctx.player;
      const stats = AA.DATA.computePlayerStats(player);
      const cost = Math.round(10 * stats.phStatus.atpCostMult);
      if (player.atp < cost) {
        ctx.audio.playCancel();
        this.floatingTexts.push({
          x: player.x,
          y: player.y - 26,
          text: `ATP不足 (${cost}必要)`,
          color: '#fb7185',
          life: 0.75,
        });
        return;
      }

      player.atp -= cost;
      this.fieldSkillCooldown = 1.5;
      const radius = stats.attackReach + 62;

      if (!this.phLeakRipples) this.phLeakRipples = [];
      this.phLeakRipples.push(
        { x: player.x, y: player.y, radius: 12, maxRadius: radius, color: '#00f5d4', life: 0.44, maxLife: 0.44 },
        { x: player.x, y: player.y, radius: 16, maxRadius: radius * 0.85, color: '#a78bfa', life: 0.36, maxLife: 0.36 }
      );
      for (let k = 0; k < 16; k++) {
        const a = (Math.PI * 2 * k) / 16;
        this.particles.push({
          x: player.x + Math.cos(a) * 14,
          y: player.y + Math.sin(a) * 14,
          vx: Math.cos(a) * 165,
          vy: Math.sin(a) * 165,
          life: 0.32,
          maxLife: 0.32,
          r: 3.4,
          color: k % 2 === 0 ? '#00f5d4' : '#c084fc',
        });
      }
      ctx.audio.playRefold();

      // 周囲の敵弾を一括消去
      let deflected = 0;
      for (let i = (this.projectiles || []).length - 1; i >= 0; i--) {
        const proj = this.projectiles[i];
        if (!proj.deflectable) continue;
        if (Math.hypot(proj.x - player.x, proj.y - player.y) <= radius + proj.radius) {
          this.projectiles.splice(i, 1);
          deflected++;
        }
      }
      if (deflected > 0) {
        ctx.audio.playDeflect();
        this.floatingTexts.push({
          x: player.x,
          y: player.y - 36,
          text: `✨ 共鳴消去 ×${deflected}!`,
          color: '#67e8f9',
          life: 0.85,
        });
      }

      // 範囲内の敵へ1.35倍の共鳴波ダメージ（既存撃破ロジックと連携）
      this.attack.active = true;
      this.attack.duration = 0.14;
      this.attack.timer = 0.14;
      this.attack.angle = player.facingAngle;
      this.attack.reach = radius;
      this.attack.hitIds = new Set();

      const prevBoost = player.fieldAtkBoostTimer;
      player.fieldAtkBoostTimer = Math.max(prevBoost, 0.25);
      // 360度全方向へ届くよう一時的に全周チェック
      for (const mob of this.mobs || []) {
        if (!mob.alive) continue;
        const dist = Math.hypot(mob.x - player.x, mob.y - player.y);
        if (dist <= radius + (mob.isFieldBoss ? 36 : 14)) {
          this.attack.angle = Math.atan2(mob.y - player.y, mob.x - player.x);
          this.checkMeleeHits(ctx, stats);
        }
      }
      player.fieldAtkBoostTimer = prevBoost;
    },

    /** プレイヤー周囲に話しかけ可能なNPC・宝箱・ボスがいるかを判定（仮想パッド用） */
    hasNearbyInteractable(ctx) {
      const player = ctx.player;
      const area = AA.WORLD.AREAS[player.areaId];
      if (!area) return false;
      for (const npc of area.npcs || []) {
        if (npc.id === 'lost_glu_npc' && player.quests.lost_glu === 'completed') continue;
        if (Math.hypot(player.x - npc.x, player.y - npc.y) < 70) return true;
      }
      for (const obj of area.objects || []) {
        if (!player.openedObjects[obj.id] && Math.hypot(player.x - obj.x, player.y - obj.y) < 64) return true;
      }
      if (area.bossTrigger) {
        const boss = AA.DATA.BOSSES[area.bossTrigger.bossId];
        if (boss && !player.flags[boss.rewards.unlockFlag] && Math.hypot(player.x - area.bossTrigger.x, player.y - area.bossTrigger.y) < 88) {
          return true;
        }
      }
      return false;
    },

    checkMeleeHits(ctx, stats) {
      const player = ctx.player;

      // 1. 自分のリボン攻撃で敵の弾丸（deflectable）を打ち消すアクション！
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const proj = this.projectiles[i];
        if (!proj.deflectable) continue;
        const dx = proj.x - player.x;
        const dy = proj.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > this.attack.reach + proj.radius + 8) continue;

        let diff = Math.atan2(dy, dx) - this.attack.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= 1.3 || dist < 24) {
          this.projectiles.splice(i, 1);
          ctx.audio.playDeflect();
          this.floatingTexts.push({
            x: proj.x,
            y: proj.y - 10,
            text: '⚡弾き返し!',
            color: '#00f5d4',
            life: 0.65,
          });
          for (let k = 0; k < 6; k++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.push({
              x: proj.x,
              y: proj.y,
              vx: Math.cos(a) * 90,
              vy: Math.sin(a) * 90,
              life: 0.25,
              maxLife: 0.25,
              r: 2.8,
              color: '#7dd3fc',
            });
          }
        }
      }

      // 2. 雑魚敵・フィールドボスへのヒット判定
      for (const mob of this.mobs) {
        if (!mob.alive || this.attack.hitIds.has(mob.id)) continue;
        const dx = mob.x - player.x;
        const dy = mob.y - player.y;
        const dist = Math.hypot(dx, dy);
        const hitPad = mob.isFieldBoss ? 40 : 16;
        if (dist > this.attack.reach + hitPad) continue;

        const angToMob = Math.atan2(dy, dx);
        let diff = angToMob - this.attack.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        if (Math.abs(diff) <= 1.25 || dist < (mob.isFieldBoss ? 44 : 24)) {
          this.attack.hitIds.add(mob.id);
          const scaleMod = AA.DATA.getUnitScaleModifiers(stats.maxHp, mob.maxHp);
          const isCrit = Math.random() < stats.critBonus;
          const boostMult = player.fieldAtkBoostTimer > 0 ? 1.3 : 1.0;
          let rawDmg = stats.atk * boostMult * (0.9 + Math.random() * 0.22) * (isCrit ? 1.45 : 1.0);
          // 敵DEFによる防御軽減（同格撃破 5〜7発 基準）
          rawDmg = Math.max(stats.atk * 0.45, rawDmg - (mob.def || 0) * 0.35);
          rawDmg *= scaleMod.dmgOutMult;
          const dmg = Math.max(1, Math.round(rawDmg));
          mob.hp -= dmg;
          mob.hitFlash = 0.16;
          const kDist = dist || 1;
          const knockScale = mob.isFieldBoss ? 45 : scaleMod.isWalled ? 70 : 210;
          mob.knockX = (dx / kDist) * knockScale;
          mob.knockY = (dy / kDist) * knockScale;
          ctx.audio.playHit();

          this.floatingTexts.push({
            x: mob.x,
            y: mob.y - (mob.isFieldBoss ? 34 : 18),
            text: scaleMod.isWalled
              ? `🧱 単位の壁! ${AA.DATA.formatMol(dmg)}`
              : `${isCrit ? '★' : ''}${AA.DATA.formatMol(dmg)}`,
            color: scaleMod.isWalled ? '#94a3b8' : isCrit ? '#fbbf24' : '#fef08a',
            life: 0.85,
          });

          if (scaleMod.isWalled) {
            ctx.setFieldLog(`⚠ 単位の壁（自分:${scaleMod.playerUnit} < 敵:${scaleMod.enemyUnit}）与ダメ95%カット(1/20)！メニューの構造進化から上位構造へ進化しよう！`);
            if (!this._lastWallWarn || this.time - this._lastWallWarn > 2.2) {
              this._lastWallWarn = this.time;
              ctx.pushChatLog(
                `⚠️ [警告] 単位ランク差 (${scaleMod.playerUnit} < ${scaleMod.enemyUnit}) によりダメージが 95%カット(1/20) に激減！メニューの構造進化から上位構造へ進化してください`,
                'warn'
              );
            }
          }

          for (let k = 0; k < 7; k++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.push({
              x: mob.x,
              y: mob.y,
              vx: Math.cos(a) * (50 + Math.random() * 70),
              vy: Math.sin(a) * (50 + Math.random() * 70),
              life: 0.35,
              maxLife: 0.35,
              r: 3,
              color: scaleMod.isWalled ? '#94a3b8' : '#00f5d4',
            });
          }

          if (mob.hp <= 0) {
            mob.alive = false;
            mob.respawnTimer = mob.isFieldBoss ? 35.0 : 11.0;
            this.spawnMobDrops(mob);
            this.tryTriggerMalignantLeak(ctx, mob);
            player.atp = Math.min(stats.maxAtp, player.atp + (mob.isFieldBoss ? 25 : 5));

            // 第2部：塩基エネミー撃破時、近くの相補塩基（A-T / A-U / G-C）へ連鎖崩壊ダメージ！
            if (mob.baseCode && Array.isArray(mob.basePair)) {
              for (const other of this.mobs) {
                if (!other.alive || other.id === mob.id || !other.baseCode) continue;
                if (!mob.basePair.includes(other.baseCode)) continue;
                const pd = Math.hypot(other.x - mob.x, other.y - mob.y);
                if (pd <= 195) {
                  const chainDmg = Math.max(1, Math.round(other.maxHp * 0.3));
                  other.hp = Math.max(1, other.hp - chainDmg);
                  other.hitFlash = 0.25;
                  other.knockX = ((other.x - mob.x) / (pd || 1)) * 180;
                  other.knockY = ((other.y - mob.y) / (pd || 1)) * 180;
                  this.floatingTexts.push({
                    x: other.x,
                    y: other.y - 26,
                    text: `⚡相補崩壊(${mob.baseCode}-${other.baseCode}) -${AA.DATA.formatMol(chainDmg)}`,
                    color: '#67e8f9',
                    life: 1.0,
                  });
                }
              }
            }

            if (mob.isFieldBoss) {
              if (mob.bossFlag) player.flags[mob.bossFlag] = true;
              if (!player.rares.includes('核酸の鍵')) player.rares.push('核酸の鍵');
              ctx.unlockGlossary('nucleotide_sea');
              ctx.audio.playLevelUp();
              ctx.toast(`🏆 第2部リアルタイムボス撃破：${mob.name}！`, 'gold');
              ctx.pushChatLog(`🏆 [第2部ボス撃破] ${mob.name} を完全分解！『核酸の鍵』を獲得した！`, 'levelup');
              ctx.saveGame(true);
            }

            // レベル差による経験値減衰・ボーナス計算（+8Lv格下でEXP 0、素材ドロップは継続）
            const expRes = AA.DATA.computeExpGain(player.level, mob.level || 1, mob.exp || 20, player);
            if (expRes.exp > 0) {
              const lvUps = AA.DATA.grantExp(player, expRes.exp);
              const multTag =
                expRes.reason === 'BONUS_UNDER'
                  ? ` (格上+${Math.round((expRes.mult - 1) * 100)}%)`
                  : expRes.reason === 'DECAY_50'
                    ? ' (減衰50%)'
                    : expRes.reason === 'DECAY_15'
                      ? ' (減衰15%)'
                      : '';
              this.floatingTexts.push({
                x: mob.x,
                y: mob.y - 34,
                text: `+${expRes.exp} EXP${multTag}`,
                color: expRes.reason === 'BONUS_UNDER' ? '#fde047' : expRes.mult < 1 ? '#cbd5e1' : '#a7f3d0',
                life: 0.95,
              });
              ctx.pushChatLog(
                `⚔️ [討伐] ${mob.name} (Lv.${mob.level}) を分解した！ (+${expRes.exp} EXP${multTag})`,
                'kill'
              );
              if (lvUps > 0) {
                const newSt = AA.DATA.computePlayerStats(player);
                player.hp = newSt.maxHp;
                player.atp = newSt.maxAtp;
                ctx.audio.playLevelUp();
                ctx.pushChatLog(
                  `🎉 [LEVEL UP] Lv.${player.level} に到達！基礎ステータスが上昇した`,
                  'levelup'
                );
              }
              ctx.setFieldLog(`${mob.name}(Lv.${mob.level})を分解！ +${expRes.exp} EXP${multTag}`);
            } else if (expRes.reason === 'LEVEL_GAP') {
              this.floatingTexts.push({
                x: mob.x,
                y: mob.y - 34,
                text: 'EXP 0 (格下)',
                color: '#94a3b8',
                life: 0.95,
              });
              ctx.pushChatLog(
                '⚪ [EXP 0] 格下のため経験値を得られない（より高難度の領域へ進もう）',
                'info'
              );
              ctx.setFieldLog(`${mob.name}(Lv.${mob.level})を分解！（格下のためEXP 0・ドロップ回収可能）`);
            } else {
              this.floatingTexts.push({
                x: mob.x,
                y: mob.y - 34,
                text: 'EXP 0 (Lv MAX)',
                color: '#94a3b8',
                life: 0.95,
              });
              ctx.pushChatLog(
                `⚔️ [討伐] ${mob.name} (Lv.${mob.level}) を分解した！ (Lv MAX)`,
                'kill'
              );
              ctx.setFieldLog(`${mob.name}(Lv.${mob.level})を分解！（Lv MAX）`);
            }
          }
        }
      }
    },

    spawnMobDrops(mob) {
      const { ATOMS, ITEMS, MATERIALS, COENZYMES, rollEnemyDrops } = AA.DATA;
      const rolled = rollEnemyDrops(mob);
      for (const entry of rolled) {
        const a = Math.random() * Math.PI * 2;
        const sp = 30 + Math.random() * 40;
        let color = '#67e8f9';
        let symbol = '◆';
        if (entry.kind === 'atom') {
          color = ATOMS[entry.id]?.color || '#cbd5e1';
          symbol = entry.id;
        } else if (entry.kind === 'coenzyme') {
          color = COENZYMES[entry.id]?.color || '#fde047';
          symbol = '★';
        } else if (entry.kind === 'material') {
          color = MATERIALS[entry.id]?.color || '#f472b6';
          symbol = entry.isRare ? '★' : '◆';
        } else if (entry.kind === 'item') {
          color = entry.isRare ? '#fde047' : '#38bdf8';
          symbol = entry.isRare ? '★' : '💊';
        }
        this.drops.push({
          kind: entry.kind,
          id: entry.id,
          symbol,
          amount: entry.amount,
          isRare: entry.isRare,
          color,
          x: mob.x + Math.cos(a) * 10,
          y: mob.y + Math.sin(a) * 10,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          age: 0,
        });
      }
    },

    /** 敵撃破時の低確率（18%）悪性物質リークによる周辺pH崩壊ギミック */
    tryTriggerMalignantLeak(ctx, mob) {
      const dangerousTypes = ['ros', 'proton', 'protease', 'lipid_mutant', 'heavy_metal'];
      if (!dangerousTypes.includes(mob.visualType)) return;
      if (Math.random() > 0.18) return;

      const p = ctx.player;
      const isAlkaline = mob.visualType === 'protease';
      const delta = (0.9 + Math.random() * 0.35) * (isAlkaline ? 1 : -1);
      const nextPh = Math.round(Math.max(5.2, Math.min(9.4, (p.envPh || 7.4) + delta)) * 10) / 10;
      p.envPh = nextPh;

      if (!this.phLeakRipples) this.phLeakRipples = [];
      this.phLeakRipples.push({
        x: mob.x,
        y: mob.y,
        radius: 10,
        maxRadius: 95,
        color: isAlkaline ? '#c084fc' : '#fb7185',
        life: 1.4,
        maxLife: 1.4,
      });

      ctx.audio.playDenature();
      const sideText = isAlkaline ? '塩基性' : '酸性';
      const causeText = isAlkaline ? 'アミン分解産物' : 'プロトン・酸性物質';
      ctx.pushChatLog(
        `☣️ [環境異常] 悪性物質（${causeText}）が漏出！周辺pHが ${nextPh.toFixed(1)}（${sideText}）に傾いた！`,
        'warn'
      );
    },

    /**
     * プレイヤー被弾の統一処理（単位格差5倍・格上Lv+5補正・ラジカル軽減・水素結合断裂・ヒットストップ・画面シェイク）
     */
    applyPlayerFieldDamage(ctx, source, stats, mult = 1.0, tag = '') {
      const player = ctx.player;
      if (player.invulnTimer > 0) return false;

      const scaleMod = AA.DATA.getUnitScaleModifiers(stats.maxHp, source.maxHp || stats.maxHp);
      const fieldLvGap = scaleMod.isWalled
        ? { isHigher: false, gap: 0, dmgInMult: 1.0 }
        : AA.DATA.getFieldLevelGapModifiers(player.level || 1, source.level || player.level || 1);
      let rawIn = Math.max(1, (source.atk || 20) * mult - stats.def * 0.32);
      if (source.isRadical && stats.radicalReduce > 0) {
        rawIn *= 1 - stats.radicalReduce;
      }
      if (player.fieldAtkBoostTimer > 0) {
        // プロテアーゼ阻害薬バフ中は切断・敵ダメージを35%軽減
        rawIn *= 0.65;
      }
      const dmg = Math.max(1, Math.round(rawIn * scaleMod.dmgInMult * fieldLvGap.dmgInMult));

      player.hp = Math.max(0, player.hp - dmg);
      player.invulnTimer = 0.9;
      this.hitstopTimer = 0.08;
      this.shakeTimer = 0.24;
      this.damageFlash = 0.22;
      ctx.audio.playDamage();

      // 被弾による水素結合（H-bond）断裂判定（コラーゲン耐性・GFP 50%軽減を反映）
      if (stats.currentHBonds > 0) {
        const heavyHit = dmg >= stats.maxHp * 0.14 || source.isRadical || mult >= 1.25;
        const baseBreakChance = heavyHit ? 0.44 : 0.26;
        const gfpMult = stats.statusReduce50 ? 0.5 : 1.0;
        const effChance = baseBreakChance * (1 - stats.denatureResist * 0.45) * (1 - stats.hBondResist) * gfpMult;
        if (Math.random() < effChance) {
          const lost = scaleMod.isWalled || dmg >= stats.maxHp * 0.3 ? 2 : 1;
          player.hBonds = Math.max(0, stats.currentHBonds - lost);
          ctx.pushChatLog(
            `💥 [構造損傷] 水素結合がちぎれた！（残り結合: ${player.hBonds}/${stats.maxHBonds}）`,
            'warn'
          );
          this.floatingTexts.push({
            x: player.x,
            y: player.y - 36,
            text: `💥H結合 -${lost}`,
            color: '#fde047',
            life: 0.95,
          });
        }
      }

      const prefix = scaleMod.isWalled ? '⚠格差×5 ' : fieldLvGap.isHigher ? `⚠格上Lv+${fieldLvGap.gap} ` : tag ? `${tag} ` : '';
      this.floatingTexts.push({
        x: player.x,
        y: player.y - 22,
        text: `${prefix}-${AA.DATA.formatMol(dmg)}`,
        color: '#fb7185',
        life: 0.95,
      });

      for (let k = 0; k < 9; k++) {
        const a = Math.random() * Math.PI * 2;
        this.particles.push({
          x: player.x,
          y: player.y,
          vx: Math.cos(a) * (65 + Math.random() * 85),
          vy: Math.sin(a) * (65 + Math.random() * 85),
          life: 0.35,
          maxLife: 0.35,
          r: 3.4,
          color: '#fb7185',
        });
      }

      if (player.hp <= 0) {
        this.clearCombatEffects();
        ctx.respawnInCurrentStage();
        this.spawnWarpBurst(player.x, player.y);
        return true;
      }
      return false;
    },

    /** 第2部：即死級／確定即死「範囲予兆（AoE）」被弾処理（フィールドボス赤AoEはDEF無視で確定即死＋緊急リフォールディング拡張フック対応） */
    applyLethalAoeHit(ctx, aoe, stats) {
      const player = ctx.player;
      // 確定即死AoEは通常被弾の無敵(0.9s)を貫通（リスポーン直後・緊急リフォールディング直後の1.1s超のみ保護）
      if (aoe.isInstantKill) {
        if (player.invulnTimer > 1.1) return false;
      } else if (player.invulnTimer > 0) {
        return false;
      }

      this.hitstopTimer = aoe.isInstantKill ? 0.18 : 0.14;
      this.shakeTimer = aoe.isInstantKill ? 0.62 : 0.5;
      this.damageFlash = aoe.isInstantKill ? 0.52 : 0.42;

      if (aoe.isInstantKill) {
        // 将来拡張フック：「緊急リフォールディング」所持／準備中なら1度だけ HP 1 で耐える
        const hasEmergencyRefold = Boolean(
          (player.flags && player.flags.emergency_refold_ready) ||
          (Array.isArray(player.rares) && player.rares.includes('緊急リフォールディング') && !this.emergencyRefoldUsed)
        );
        if (hasEmergencyRefold) {
          this.emergencyRefoldUsed = true;
          if (player.flags) player.flags.emergency_refold_ready = false;
          player.hp = 1;
          player.invulnTimer = 1.6;
          ctx.audio.playRefold();
          this.floatingTexts.push({
            x: player.x,
            y: player.y - 34,
            text: '✨ 緊急リフォールディング! HP 1耐え!',
            color: '#6ee7b7',
            life: 1.4,
          });
          ctx.pushChatLog('✨ [緊急リフォールディング] 確定即死攻撃を HP 1 で食いしばった！', 'levelup');
          ctx.syncHud();
          return false;
        }

        // DEF・現在HP・軽減バフをすべて無視して確定即死（HP = 0）
        player.hp = 0;
        ctx.audio.playDenature();
        this.floatingTexts.push({
          x: player.x,
          y: player.y - 32,
          text: '☠ 確定即死! (HP 0)',
          color: '#ef4444',
          life: 1.35,
        });
        ctx.pushChatLog(`☠️ [確定即死] ${aoe.title} により構造が完全切断された！`, 'warn');
        this.clearCombatEffects();
        ctx.respawnInCurrentStage();
        this.spawnWarpBurst(player.x, player.y);
        return true;
      }

      const boostReduce = player.fieldAtkBoostTimer > 0 ? 0.85 : 1.0;
      const dmg = Math.max(1, Math.round(stats.maxHp * (aoe.damageRatio || 0.92) * boostReduce));
      player.hp = Math.max(0, player.hp - dmg);
      player.invulnTimer = 1.0;
      ctx.audio.playDenature();

      if (stats.currentHBonds > 0) {
        const lost = Math.min(stats.currentHBonds, 2);
        player.hBonds = Math.max(0, stats.currentHBonds - lost);
      }

      this.floatingTexts.push({
        x: player.x,
        y: player.y - 30,
        text: `☠ ${aoe.label || '即死級AoE'}! -${AA.DATA.formatMol(dmg)}`,
        color: '#ef4444',
        life: 1.25,
      });
      ctx.pushChatLog(`☠️ [即死級AoE被弾] ${aoe.title} を回避できず ${AA.DATA.formatMol(dmg)} の致命ダメージ！`, 'warn');

      if (player.hp <= 0) {
        this.clearCombatEffects();
        ctx.respawnInCurrentStage();
        this.spawnWarpBurst(player.x, player.y);
        return true;
      }
      return false;
    },

    /** 座標(px, py)が即死AoEの範囲内かどうかを判定 */
    isPointInsideLethalAoe(aoe, px, py) {
      if (aoe.shape === 'circle') {
        return Math.hypot(px - aoe.x, py - aoe.y) <= aoe.radius;
      }
      if (aoe.shape === 'laser') {
        const bx2 = aoe.x + Math.cos(aoe.angle) * aoe.length;
        const by2 = aoe.y + Math.sin(aoe.angle) * aoe.length;
        return this.distPointToSegment(px, py, aoe.x, aoe.y, bx2, by2) <= aoe.halfWidth + 4;
      }
      if (aoe.shape === 'donut') {
        const d = Math.hypot(px - aoe.x, py - aoe.y);
        return d >= aoe.innerRadius && d <= aoe.outerRadius;
      }
      if (aoe.shape === 'grid') {
        const dx = px - aoe.x;
        const dy = py - aoe.y;
        if (Math.abs(dx) <= aoe.extent && Math.abs(dy) <= aoe.extent) {
          const offsets = [-aoe.spacing, 0, aoe.spacing];
          return offsets.some((o) => Math.abs(dx - o) <= aoe.halfWidth || Math.abs(dy - o) <= aoe.halfWidth);
        }
      }
      return false;
    },

    /** 即死AoEの外縁までの最短距離（px）を算出（JUST DODGE 判定用） */
    getLethalAoeClearance(aoe, px, py) {
      if (aoe.shape === 'circle') {
        return Math.max(0, Math.hypot(px - aoe.x, py - aoe.y) - aoe.radius);
      }
      if (aoe.shape === 'laser') {
        const bx2 = aoe.x + Math.cos(aoe.angle) * aoe.length;
        const by2 = aoe.y + Math.sin(aoe.angle) * aoe.length;
        return Math.max(0, this.distPointToSegment(px, py, aoe.x, aoe.y, bx2, by2) - (aoe.halfWidth + 4));
      }
      if (aoe.shape === 'donut') {
        const d = Math.hypot(px - aoe.x, py - aoe.y);
        if (d < aoe.innerRadius) return aoe.innerRadius - d;
        return Math.max(0, d - aoe.outerRadius);
      }
      if (aoe.shape === 'grid') {
        const dx = px - aoe.x;
        const dy = py - aoe.y;
        const offsets = [-aoe.spacing, 0, aoe.spacing];
        let minClear = 9999;
        for (const o of offsets) {
          const cx = Math.abs(dx - o) - aoe.halfWidth;
          const cy = Math.abs(dy - o) - aoe.halfWidth;
          if (Math.abs(dy) <= aoe.extent + 45) minClear = Math.min(minClear, Math.max(0, cx));
          if (Math.abs(dx) <= aoe.extent + 45) minClear = Math.min(minClear, Math.max(0, cy));
        }
        return minClear;
      }
      return 9999;
    },

    /** 第2部：赤い警告エリア＋カウントダウンゲージ（2.5秒〜3.5秒）の即死級／確定即死AoEを生成 */
    spawnLethalAoe(ctx, mob, shape, aimAngle) {
      if (!this.lethalAoes) this.lethalAoes = [];
      // 画面上の同時即死AoEは最大3個までに制限して回避の公正さを保つ
      if (this.lethalAoes.length >= 3) return;
      const p = ctx.player;
      const isBoss = Boolean(mob.isFieldBoss);
      const damageRatio = isBoss ? 1.0 : 0.92;

      let entry = null;
      if (shape === 'circle') {
        entry = {
          shape: 'circle',
          x: p.x,
          y: p.y,
          radius: isBoss ? 98 : 82,
          timer: isBoss ? 2.6 : 2.7,
          maxTimer: isBoss ? 2.6 : 2.7,
          damageRatio,
          isInstantKill: isBoss,
          playerWasInside: false,
          warnedFinal: false,
          title: '高エネルギー紫外線（UV照射）',
          label: isBoss ? '確定即死UV' : '紫外線即死',
        };
      } else if (shape === 'laser') {
        entry = {
          shape: 'laser',
          x: mob.x,
          y: mob.y,
          angle: aimAngle,
          length: 440,
          halfWidth: isBoss ? 30 : 24,
          timer: 2.8,
          maxTimer: 2.8,
          damageRatio,
          isInstantKill: isBoss,
          playerWasInside: false,
          warnedFinal: false,
          title: '制限切断ビーム（Restriction Cleavage）',
          label: isBoss ? '確定即死切断' : '制限切断',
        };
      } else if (shape === 'donut') {
        entry = {
          shape: 'donut',
          x: isBoss ? mob.x : p.x,
          y: isBoss ? mob.y : p.y,
          innerRadius: 58,
          outerRadius: isBoss ? 175 : 148,
          timer: 3.0,
          maxTimer: 3.0,
          damageRatio,
          isInstantKill: isBoss,
          playerWasInside: false,
          warnedFinal: false,
          title: '相補共鳴リング（内側SAFE）',
          label: isBoss ? '確定即死リング' : '共鳴崩壊',
        };
      } else if (shape === 'grid') {
        entry = {
          shape: 'grid',
          x: p.x,
          y: p.y,
          extent: 210,
          spacing: 112,
          halfWidth: 20,
          timer: 3.4,
          maxTimer: 3.4,
          damageRatio,
          isInstantKill: isBoss,
          playerWasInside: false,
          warnedFinal: false,
          title: 'インターカレーション格子',
          label: isBoss ? '確定即死格子' : 'インターカレーション',
        };
      }
      if (!entry) return;
      this.lethalAoes.push(entry);
      ctx.audio.playAoeWarning();
      const lethalTag = isBoss ? '【確定即死（DEF無視）】' : '【即死級】';
      ctx.setFieldLog(`☢ 警告${lethalTag}${entry.title}：${entry.maxTimer.toFixed(1)}秒後に着弾！赤い範囲外へ完全回避せよ！`);
    },

    spawnEnemyProjectile(ctx, mob, aimAngle, mode = null) {
      const pType = mode || mob.projectileType || 'proton_beam';
      ctx.audio.playShoot();

      if (pType === 'fan5') {
        // 5方向扇状弾幕（弾速 1.25倍）
        for (const offset of [-0.52, -0.26, 0, 0.26, 0.52]) {
          const ang = aimAngle + offset;
          this.projectiles.push({
            kind: 'radical_spread', x: mob.x + Math.cos(ang) * 14, y: mob.y + Math.sin(ang) * 14,
            vx: Math.cos(ang) * 250, vy: Math.sin(ang) * 250, radius: 6, life: 1.55,
            atk: mob.atk * 0.9, maxHp: mob.maxHp, level: mob.level, isRadical: true, deflectable: true, trail: [],
          });
        }
      } else if (pType === 'homing_proton') {
        // 追尾プロトン弾（弾速 1.25倍）
        for (const offset of [-0.35, 0.35]) {
          const ang = aimAngle + offset;
          this.projectiles.push({
            kind: 'proton_beam', x: mob.x + Math.cos(ang) * 14, y: mob.y + Math.sin(ang) * 14,
            vx: Math.cos(ang) * 182, vy: Math.sin(ang) * 182, speed: 194, homing: true,
            radius: 7.5, life: 2.35, atk: mob.atk * 1.0, maxHp: mob.maxHp, level: mob.level, isRadical: false, deflectable: true, trail: [],
          });
        }
      } else if (pType === 'radical_spread') {
        for (const offset of [-0.3, 0, 0.3]) {
          const ang = aimAngle + offset;
          this.projectiles.push({
            kind: 'radical_spread', x: mob.x + Math.cos(ang) * 14, y: mob.y + Math.sin(ang) * 14,
            vx: Math.cos(ang) * 256, vy: Math.sin(ang) * 256, radius: 6, life: 1.55,
            atk: mob.atk * 0.95, maxHp: mob.maxHp, level: mob.level, isRadical: true, deflectable: true, trail: [],
          });
        }
      } else if (pType === 'heavy_toxic') {
        this.projectiles.push({
          kind: 'heavy_toxic', x: mob.x + Math.cos(aimAngle) * 14, y: mob.y + Math.sin(aimAngle) * 14,
          vx: Math.cos(aimAngle) * 238, vy: Math.sin(aimAngle) * 238, radius: 8, life: 1.4,
          atk: mob.atk * 1.05, maxHp: mob.maxHp, level: mob.level, isRadical: true, deflectable: true, trail: [],
        });
      } else {
        this.projectiles.push({
          kind: 'proton_beam', x: mob.x + Math.cos(aimAngle) * 14, y: mob.y + Math.sin(aimAngle) * 14,
          vx: Math.cos(aimAngle) * 368, vy: Math.sin(aimAngle) * 368, radius: 7, life: 1.5,
          atk: mob.atk * 1.0, maxHp: mob.maxHp, level: mob.level, isRadical: false, deflectable: true, trail: [],
        });
      }
    },

    spawnToxicMist(x, y, source, acidPool = false) {
      this.hazardZones.push({
        x, y, radius: acidPool ? 50 : 46,
        life: acidPool ? 3.2 : 2.3, maxLife: acidPool ? 3.2 : 2.3,
        atk: source.atk * 0.65, maxHp: source.maxHp, level: source.level, isRadical: true, acidPool,
      });
    },

    updateProjectilesAndHazards(ctx, area, stats, dt) {
      const player = ctx.player;
      const inSafe = AA.WORLD.isInSafeZone(area, player.x, player.y);

      // 1. 敵プロジェクタイル更新（追尾弾対応）
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.life -= dt;
        pr.trail.push({ x: pr.x, y: pr.y });
        if (pr.trail.length > 7) pr.trail.shift();

        if (pr.homing && !inSafe) {
          const desired = Math.atan2(player.y - pr.y, player.x - pr.x);
          const cur = Math.atan2(pr.vy, pr.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAng = cur + Math.max(-2.1 * dt, Math.min(2.1 * dt, diff));
          const sp = pr.speed || 155;
          pr.vx = Math.cos(nextAng) * sp;
          pr.vy = Math.sin(nextAng) * sp;
        }

        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;

        const hitWall = AA.WORLD.isTileBlocked(area, pr.x, pr.y) || AA.WORLD.isInSafeZone(area, pr.x, pr.y);
        if (hitWall || pr.life <= 0) {
          if (pr.kind === 'heavy_toxic' && !AA.WORLD.isInSafeZone(area, pr.x, pr.y)) {
            this.spawnToxicMist(pr.x, pr.y, pr, false);
          }
          this.projectiles.splice(i, 1);
          continue;
        }

        if (!inSafe && Math.hypot(player.x - pr.x, player.y - pr.y) < pr.radius + 12) {
          if (pr.kind === 'heavy_toxic') this.spawnToxicMist(pr.x, pr.y, pr, false);
          this.projectiles.splice(i, 1);
          const respawned = this.applyPlayerFieldDamage(ctx, pr, stats, 1.0, pr.kind === 'heavy_toxic' ? '☣変性弾' : '');
          if (respawned) return;
        }
      }

      // 2. 敵の近接斬撃・ドーナツパルスエフェクト更新
      for (let i = this.enemySlashes.length - 1; i >= 0; i--) {
        const sl = this.enemySlashes[i];
        sl.life -= dt;
        if (sl.life <= 0) this.enemySlashes.splice(i, 1);
      }

      // 2.5 電子レーザービーム更新
      if (this.enemyBeams) {
        for (let i = this.enemyBeams.length - 1; i >= 0; i--) {
          const bm = this.enemyBeams[i];
          bm.life -= dt;
          if (bm.life <= 0) this.enemyBeams.splice(i, 1);
        }
      }

      // 2.8 時間差 AoE（パターンE：足元酸性プール予兆）更新
      if (this.delayedAoes) {
        for (let i = this.delayedAoes.length - 1; i >= 0; i--) {
          const aoe = this.delayedAoes[i];
          aoe.timer -= dt;
          if (aoe.timer <= 0) {
            this.spawnToxicMist(aoe.x, aoe.y, aoe, true);
            ctx.audio.playEnemySlash();
            if (!inSafe && Math.hypot(player.x - aoe.x, player.y - aoe.y) <= aoe.radius) {
              player.envPh = Math.max(5.4, Math.round(((player.envPh || 7.4) - 0.35) * 10) / 10);
              const respawned = this.applyPlayerFieldDamage(ctx, aoe, stats, 1.15, '☣酸着弾!');
              if (respawned) return;
            }
            this.delayedAoes.splice(i, 1);
          }
        }
      }

      // 2.9 第2部：即死級／確定即死「範囲予兆（AoE）」カウントダウン・着弾＆JUST DODGE判定
      if (this.lethalAoes) {
        for (let i = this.lethalAoes.length - 1; i >= 0; i--) {
          const aoe = this.lethalAoes[i];
          if (!inSafe && this.isPointInsideLethalAoe(aoe, player.x, player.y)) {
            aoe.playerWasInside = true;
          }
          aoe.timer -= dt;
          if (aoe.timer > 0 && aoe.timer <= 0.7 && !aoe.warnedFinal) {
            aoe.warnedFinal = true;
            ctx.audio.playAoeWarning();
          }
          if (aoe.timer <= 0) {
            ctx.audio.playAoeDetonate();
            if (!this.lethalExplosions) this.lethalExplosions = [];
            this.lethalExplosions.push({ ...aoe, life: 0.42, maxLife: 0.42 });

            const hit = !inSafe && this.isPointInsideLethalAoe(aoe, player.x, player.y);
            this.lethalAoes.splice(i, 1);
            if (hit) {
              const respawned = this.applyLethalAoeHit(ctx, aoe, stats);
              if (respawned) return;
            } else if (!inSafe) {
              const clearDist = this.getLethalAoeClearance(aoe, player.x, player.y);
              if ((aoe.playerWasInside && clearDist <= 90) || clearDist <= 42) {
                ctx.audio.playDeflect();
                player.atp = Math.min(stats.maxAtp, player.atp + 8);
                this.floatingTexts.push({
                  x: player.x,
                  y: player.y - 34,
                  text: '⚡ JUST DODGE!',
                  color: '#fde047',
                  life: 1.15,
                });
                ctx.pushChatLog('⚡ JUST DODGE!（ヌクレオチド切断を回避！）', 'levelup');
              }
            }
          }
        }
      }
      if (this.lethalExplosions) {
        for (let i = this.lethalExplosions.length - 1; i >= 0; i--) {
          this.lethalExplosions[i].life -= dt;
          if (this.lethalExplosions[i].life <= 0) this.lethalExplosions.splice(i, 1);
        }
      }

      // 3. 毒霧・酸性プール更新
      for (let i = this.hazardZones.length - 1; i >= 0; i--) {
        const hz = this.hazardZones[i];
        hz.life -= dt;
        if (hz.life <= 0) {
          this.hazardZones.splice(i, 1);
          continue;
        }
        if (!inSafe && Math.hypot(player.x - hz.x, player.y - hz.y) < hz.radius + 8) {
          if (hz.acidPool) {
            player.envPh = Math.max(5.5, Math.round(((player.envPh || 7.4) - 0.45 * dt) * 100) / 100);
          }
          const respawned = this.applyPlayerFieldDamage(ctx, hz, stats, 1.0, hz.acidPool ? '☣酸性プール' : '☣毒霧');
          if (respawned) return;
        }
      }

      // 4. 悪性物質リーク波紋の更新
      if (this.phLeakRipples) {
        for (let i = this.phLeakRipples.length - 1; i >= 0; i--) {
          const rp = this.phLeakRipples[i];
          rp.life -= dt;
          rp.radius = rp.maxRadius * (1 - Math.max(0, rp.life / rp.maxLife));
          if (rp.life <= 0) this.phLeakRipples.splice(i, 1);
        }
      }
    },

    /** 直線ビームとの距離判定（パターンC：貫通電子レーザー用） */
    distPointToSegment(px, py, x1, y1, x2, y2) {
      const vx = x2 - x1;
      const vy = y2 - y1;
      const lenSq = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
      return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
    },

    updateMobs(ctx, area, stats, dt) {
      const player = ctx.player;
      const inSafe = AA.WORLD.isInSafeZone(area, player.x, player.y);
      const stageNum = area.stage || 1;
      // ステージ進行に応じた予備動作＆クールダウン調整（全ステージ攻撃・突進頻度約1.25倍へ強化）
      const windupScale = (stageNum <= 2 ? 1.15 : stageNum >= 6 ? 0.82 : 0.95) * 0.92;
      const cdScale = (stageNum <= 2 ? 1.15 : stageNum >= 6 ? 0.78 : 0.95) * 0.8;

      for (const mob of this.mobs) {
        if (!mob.alive) {
          mob.respawnTimer -= dt;
          if (mob.respawnTimer <= 0) {
            mob.alive = true;
            mob.hp = mob.maxHp;
            mob.x = mob.homeX;
            mob.y = mob.homeY;
            mob.knockX = 0;
            mob.knockY = 0;
            mob.aiState = 'idle';
            mob.aiTimer = 0;
            mob.attackCooldown = 0.8;
          }
          continue;
        }

        if (mob.hitFlash > 0) mob.hitFlash -= dt;
        if (mob.attackCooldown > 0) mob.attackCooldown -= dt;

        if (Math.abs(mob.knockX) > 2 || Math.abs(mob.knockY) > 2) {
          const nx = mob.x + mob.knockX * dt;
          const ny = mob.y + mob.knockY * dt;
          if (!AA.WORLD.isTileBlocked(area, nx, ny) && !AA.WORLD.isInSafeZone(area, nx, ny)) {
            mob.x = nx;
            mob.y = ny;
          }
          mob.knockX *= Math.pow(0.05, dt);
          mob.knockY *= Math.pow(0.05, dt);
          continue;
        }

        const dx = player.x - mob.x;
        const dy = player.y - mob.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const angToPlayer = Math.atan2(dy, dx);
        const patterns = mob.attackPatterns && mob.attackPatterns.length > 0 ? mob.attackPatterns : [mob.aiType || 'melee'];

        if (inSafe && mob.aiState !== 'idle') {
          mob.aiState = 'idle';
          mob.aiTimer = 0;
        }

        if (mob.aiState === 'windup') {
          mob.vx = 0;
          mob.vy = 0;
          mob.aiTimer -= dt;
          const pat = mob.activePattern;
          if (pat === 'melee' || pat === 'ranged' || pat === 'spread_homing') {
            mob.aimAngle = angToPlayer;
          }

          if (mob.aiTimer <= 0) {
            if (pat === 'fan_slash') {
              // パターンA：前方120度広範囲ファンスラッシュ
              ctx.audio.playEnemySlash();
              this.enemySlashes.push({
                x: mob.x, y: mob.y, angle: mob.aimAngle, radius: 88, halfAngle: Math.PI / 3,
                kind: 'fan', color: '#fb7185', life: 0.3, maxLife: 0.3,
              });
              let diff = angToPlayer - mob.aimAngle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              if (!inSafe && dist <= 94 && Math.abs(diff) <= Math.PI / 3 + 0.12) {
                const respawned = this.applyPlayerFieldDamage(ctx, mob, stats, 1.18, '🌊扇斬撃!');
                if (respawned) return;
              }
              // Stage 3〜5 以降は扇状攻撃後に小さくバックステップ
              if (stageNum >= 3) {
                mob.knockX = -Math.cos(mob.aimAngle) * 140;
                mob.knockY = -Math.sin(mob.aimAngle) * 140;
              }
              mob.aiState = 'idle';
              mob.attackCooldown = 1.75 * cdScale;
            } else if (pat === 'donut_pulse') {
              // パターンB：ドーナツ型パルス（内側安全 r<44 / 外側リング 44〜114 危険！）
              ctx.audio.playBossAlert();
              this.enemySlashes.push({
                x: mob.x, y: mob.y, angle: 0, innerRadius: 44, radius: 114,
                kind: 'donut', color: '#38bdf8', life: 0.36, maxLife: 0.36,
              });
              if (!inSafe && dist >= 44 && dist <= 116) {
                const respawned = this.applyPlayerFieldDamage(ctx, mob, stats, 1.2, '⚡リング放電!');
                if (respawned) return;
              }
              mob.aiState = 'idle';
              mob.attackCooldown = 2.0 * cdScale;
            } else if (pat === 'laser_beam') {
              // パターンC：長射程・貫通電子レーザー（Stage 6〜8は直後に拡散弾コンボ！）
              const beamLen = 280;
              const bx2 = mob.x + Math.cos(mob.aimAngle) * beamLen;
              const by2 = mob.y + Math.sin(mob.aimAngle) * beamLen;
              ctx.audio.playDenature();
              if (!this.enemyBeams) this.enemyBeams = [];
              this.enemyBeams.push({ x1: mob.x, y1: mob.y, x2: bx2, y2: by2, width: 16, life: 0.34, maxLife: 0.34 });
              if (!inSafe && this.distPointToSegment(player.x, player.y, mob.x, mob.y, bx2, by2) <= 18) {
                const respawned = this.applyPlayerFieldDamage(ctx, mob, stats, 1.24, '⚡電子ビーム!');
                if (respawned) return;
              }
              if (stageNum >= 6) {
                this.spawnEnemyProjectile(ctx, mob, mob.aimAngle, 'radical_spread');
              }
              mob.aiState = 'idle';
              mob.attackCooldown = 2.3 * cdScale;
            } else if (pat === 'spread_homing') {
              // パターンD：5連拡散ショット or 追尾プロトン弾を撃ち分け
              const useHoming = mob.patternIdx % 2 === 1;
              this.spawnEnemyProjectile(ctx, mob, mob.aimAngle, useHoming ? 'homing_proton' : 'fan5');
              mob.aiState = 'idle';
              mob.attackCooldown = 2.1 * cdScale;
            } else if (pat === 'acid_pool_aoe') {
              // パターンE：プレイヤー足元に時間差酸性プールを設置
              if (!this.delayedAoes) this.delayedAoes = [];
              this.delayedAoes.push({
                x: player.x, y: player.y, radius: 50, timer: 0.78, maxTimer: 0.78,
                atk: mob.atk, maxHp: mob.maxHp, level: mob.level, isRadical: true,
              });
              ctx.audio.playShoot();
              mob.aiState = 'idle';
              mob.attackCooldown = 2.2 * cdScale;
            } else if (pat === 'double_charge' || pat === 'charger') {
              // パターンF：2段階連続突進 / 通常突進（速度 1.25倍）
              const rushSpeed = pat === 'double_charge' ? 505 : 460;
              mob.chargeVx = Math.cos(mob.aimAngle) * rushSpeed;
              mob.chargeVy = Math.sin(mob.aimAngle) * rushSpeed;
              mob.aiState = 'charging';
              mob.aiTimer = mob.chargeStage === 1 ? 0.3 : 0.42;
              ctx.audio.playEnemySlash();
            } else if (pat.startsWith('lethal_aoe_')) {
              // 第2部：即死級「範囲予兆（AoE）」発動
              const shape = pat.replace('lethal_aoe_', '');
              this.spawnLethalAoe(ctx, mob, shape, mob.aimAngle);
              mob.aiState = 'idle';
              mob.attackCooldown = (mob.isFieldBoss ? 3.2 : 4.1) * cdScale;
            } else if (pat === 'melee') {
              ctx.audio.playEnemySlash();
              this.enemySlashes.push({
                x: mob.x, y: mob.y, angle: mob.aimAngle, radius: 50,
                kind: mob.visualType === 'protease' ? 'scissor' : 'crescent',
                color: mob.visualType === 'protease' ? '#e879f9' : '#fb7185',
                life: 0.26, maxLife: 0.26,
              });
              if (!inSafe && dist <= 58) {
                const respawned = this.applyPlayerFieldDamage(ctx, mob, stats, 1.15, mob.visualType === 'protease' ? '✂切断!' : '⚔強撃!');
                if (respawned) return;
              }
              mob.aiState = 'idle';
              mob.attackCooldown = 1.6 * cdScale;
            } else {
              this.spawnEnemyProjectile(ctx, mob, mob.aimAngle);
              mob.aiState = 'idle';
              mob.attackCooldown = 2.05 * cdScale;
            }
          }
        } else if (mob.aiState === 'charging') {
          mob.aiTimer -= dt;
          const nx = mob.x + mob.chargeVx * dt;
          const ny = mob.y + mob.chargeVy * dt;
          if (!AA.WORLD.isTileBlocked(area, nx, ny) && !AA.WORLD.isInSafeZone(area, nx, ny)) {
            mob.x = nx;
            mob.y = ny;
            if (Math.random() < 0.65) {
              this.particles.push({ x: mob.x, y: mob.y, vx: -mob.chargeVx * 0.15, vy: -mob.chargeVy * 0.15, life: 0.22, maxLife: 0.22, r: 3.5, color: '#fb7185' });
            }
          } else {
            mob.aiTimer = 0;
          }

          if (!inSafe && Math.hypot(player.x - mob.x, player.y - mob.y) < 25) {
            const respawned = this.applyPlayerFieldDamage(ctx, mob, stats, 1.22, '💥突進!');
            if (respawned) return;
            mob.aiTimer = 0;
          }

          if (mob.aiTimer <= 0) {
            if (mob.activePattern === 'double_charge' && mob.chargeStage === 0 && !inSafe) {
              // 2段階連続突進のフェイント再照準！
              mob.chargeStage = 1;
              mob.aimAngle = Math.atan2(player.y - mob.y, player.x - mob.x);
              mob.aiState = 'windup';
              mob.aiTimer = 0.28;
              mob.aiMaxTimer = 0.28;
            } else {
              mob.chargeStage = 0;
              mob.aiState = 'idle';
              mob.attackCooldown = 2.2 * cdScale;
            }
          }
        } else {
          // 待機・追尾・攻撃パターン抽選（索敵範囲拡大：通常380px / フィールドボス480px）
          const aggroRange = mob.isFieldBoss ? 480 : 380;
          if (!inSafe && dist < aggroRange) {
            mob.aimAngle = angToPlayer;
            const nextPat = patterns[mob.patternIdx % patterns.length];

            const triggerWindup = (patName, baseSec) => {
              mob.activePattern = patName;
              mob.patternIdx = (mob.patternIdx + 1) % Math.max(2, patterns.length * 2);
              mob.chargeStage = 0;
              mob.aimAngle = angToPlayer;
              mob.aiState = 'windup';
              mob.aiTimer = baseSec * windupScale;
              mob.aiMaxTimer = mob.aiTimer;
              mob.vx = 0;
              mob.vy = 0;
            };

            if (mob.attackCooldown <= 0) {
              if (nextPat.startsWith('lethal_aoe_') && dist <= (mob.isFieldBoss ? 440 : 320)) {
                triggerWindup(nextPat, 0.4);
                continue;
              } else if (nextPat === 'fan_slash' && dist <= 96) {
                triggerWindup('fan_slash', 0.65);
                continue;
              } else if (nextPat === 'donut_pulse' && dist <= 145) {
                triggerWindup('donut_pulse', 0.7);
                continue;
              } else if (nextPat === 'laser_beam' && dist <= 285) {
                triggerWindup('laser_beam', 0.85);
                continue;
              } else if (nextPat === 'spread_homing' && dist <= 280) {
                triggerWindup('spread_homing', 0.5);
                continue;
              } else if (nextPat === 'acid_pool_aoe' && dist <= 270) {
                triggerWindup('acid_pool_aoe', 0.42);
                continue;
              } else if ((nextPat === 'double_charge' || nextPat === 'charger') && dist <= 265) {
                triggerWindup(nextPat, 0.55);
                continue;
              } else if (nextPat === 'melee' && dist <= 62) {
                triggerWindup('melee', 0.38);
                continue;
              } else if (nextPat === 'ranged' && dist <= 275) {
                triggerWindup('ranged', 0.5);
                continue;
              }
            }

            if (mob.aiType === 'ranged') {
              if (dist < 105) {
                mob.vx = -(dx / dist) * (mob.speed * 0.72);
                mob.vy = -(dy / dist) * (mob.speed * 0.72);
              } else if (dist > 190) {
                mob.vx = (dx / dist) * (mob.speed * 0.9);
                mob.vy = (dy / dist) * (mob.speed * 0.9);
              } else {
                mob.vx *= 0.85;
                mob.vy *= 0.85;
              }
            } else {
              mob.vx = (dx / dist) * (mob.speed * 1.12);
              mob.vy = (dy / dist) * (mob.speed * 1.12);
            }

            // 第2部：塩基エネミーの相補的群れ行動（A↔T/U・G↔C同士が引き合って連携行動）
            if (mob.baseCode && Array.isArray(mob.basePair)) {
              for (const ally of this.mobs) {
                if (!ally.alive || ally.id === mob.id || !ally.baseCode) continue;
                if (!mob.basePair.includes(ally.baseCode)) continue;
                const adx = ally.x - mob.x;
                const ady = ally.y - mob.y;
                const ad = Math.hypot(adx, ady);
                if (ad > 58 && ad < 195) {
                  mob.vx += (adx / ad) * 26;
                  mob.vy += (ady / ad) * 26;
                  break;
                }
              }
            }
          } else {
            mob.wanderTimer -= dt;
            if (mob.wanderTimer <= 0) {
              mob.wanderTimer = 1.4 + Math.random() * 2.0;
              const ang = Math.random() * Math.PI * 2;
              mob.vx = Math.cos(ang) * mob.speed * 0.45;
              mob.vy = Math.sin(ang) * mob.speed * 0.45;
              mob.aimAngle = ang;
            }
          }

          const nx = mob.x + mob.vx * dt;
          const ny = mob.y + mob.vy * dt;
          if (!AA.WORLD.isTileBlocked(area, nx, ny) && !AA.WORLD.isInSafeZone(area, nx, ny)) {
            mob.x = nx;
            mob.y = ny;
          } else {
            mob.vx = -mob.vx;
            mob.vy = -mob.vy;
          }

          if (!inSafe && dist < 21) {
            const respawned = this.applyPlayerFieldDamage(ctx, mob, stats, 1.0, '');
            if (respawned) return;
          }
        }
      }
    },

    updateDrops(ctx, dt) {
      const player = ctx.player;
      const { ATOMS, ITEMS, MATERIALS, COENZYMES } = AA.DATA;
      if (!player.materials) player.materials = {};

      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.age += dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vx *= Math.pow(0.08, dt);
        d.vy *= Math.pow(0.08, dt);

        const dx = player.x - d.x;
        const dy = player.y - d.y;
        const dist = Math.hypot(dx, dy);

        // 近づくと磁気のように吸い寄せられる
        if (dist < 115) {
          const pull = 290 * dt;
          d.x += (dx / (dist || 1)) * pull;
          d.y += (dy / (dist || 1)) * pull;
        }

        if (dist < 18) {
          if (d.kind === 'atom') {
            player.atoms[d.id] = (player.atoms[d.id] || 0) + d.amount;
            ctx.audio.playAtomPickup();
            const atomDef = ATOMS[d.id];
            ctx.queueObtainLog(`${atomDef ? atomDef.name : d.id} (${d.id})`, d.amount);
            this.floatingTexts.push({
              x: player.x,
              y: player.y - 18,
              text: `+${d.amount} ${d.id}`,
              color: d.color,
              life: 0.7,
            });
          } else if (d.kind === 'item') {
            player.items[d.id] = (player.items[d.id] || 0) + d.amount;
            const itemName = ITEMS[d.id]?.name || d.id;
            if (d.isRare) {
              ctx.audio.playLevelUp();
              ctx.pushChatLog(`✨ [レアドロップ] ${itemName} を入手した！`, 'rare');
            } else {
              ctx.audio.playAtomPickup();
              ctx.queueObtainLog(itemName, d.amount);
            }
            this.floatingTexts.push({
              x: player.x,
              y: player.y - 20,
              text: `+${itemName}`,
              color: d.isRare ? '#fde047' : '#67e8f9',
              life: 0.9,
            });
          } else if (d.kind === 'material') {
            player.materials[d.id] = (player.materials[d.id] || 0) + d.amount;
            const matName = MATERIALS[d.id]?.name || d.id;
            if (d.isRare) {
              ctx.audio.playLevelUp();
              ctx.pushChatLog(`✨ [レアドロップ] ${matName} を入手した！`, 'rare');
            } else {
              ctx.audio.playAtomPickup();
              ctx.queueObtainLog(matName, d.amount);
            }
            this.floatingTexts.push({
              x: player.x,
              y: player.y - 20,
              text: d.isRare ? `★${matName}!` : `+${matName}`,
              color: d.isRare ? '#fde047' : d.color,
              life: 1.0,
            });
          } else if (d.kind === 'coenzyme') {
            const co = COENZYMES[d.id];
            const coName = co ? co.name : d.id;
            ctx.audio.playLevelUp();
            if (!player.ownedCoenzymes.includes(d.id)) {
              player.ownedCoenzymes.push(d.id);
              ctx.unlockGlossary('coenzyme_holo');
              ctx.pushChatLog(`✨ [レアドロップ] 補酵素 ${coName} を入手した！`, 'rare');
            } else {
              // 既所持の補酵素が再ドロップした場合は追加原子へ自動変換
              player.atoms.C += 4;
              player.atoms.N += 3;
              ctx.pushChatLog(`✨ [レアドロップ] ${coName}（所持済→原子 C×4, N×3 に還元）`, 'rare');
            }
            this.floatingTexts.push({
              x: player.x,
              y: player.y - 24,
              text: `★${coName}!`,
              color: '#fde047',
              life: 1.2,
            });
          }
          this.drops.splice(i, 1);
        }
      }
    },

    updateEffects(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const t = this.floatingTexts[i];
        t.y -= 32 * dt;
        t.life -= dt;
        if (t.life <= 0) this.floatingTexts.splice(i, 1);
      }
    },

    checkBossTrigger(ctx, area) {
      const bt = area.bossTrigger;
      if (!bt) return;
      const boss = AA.DATA.BOSSES[bt.bossId];
      if (!boss) return;
      if (ctx.player.flags[boss.rewards.unlockFlag]) return; // 撃破済み

      const dist = Math.hypot(ctx.player.x - bt.x, ctx.player.y - bt.y);
      if (dist < bt.radius + 14) {
        ctx.startBossBattle(bt.bossId);
      }
    },

    checkPortals(ctx, area) {
      if (this.portalCooldown > 0) return;
      for (const portal of area.portals || []) {
        const dist = Math.hypot(ctx.player.x - portal.x, ctx.player.y - portal.y);
        if (dist < 28) {
          if (portal.requiredFlag && !ctx.player.flags[portal.requiredFlag]) {
            this.portalCooldown = 1.4;
            ctx.audio.playCancel();
            ctx.setFieldLog(portal.lockedMsg);
            ctx.toast(portal.lockedMsg, 'gold');
            return;
          }
          ctx.player.areaId = portal.targetArea;
          ctx.player.x = portal.targetX;
          ctx.player.y = portal.targetY;
          ctx.player.trail = [];
          this.portalCooldown = 1.0;
          this.spawnMobsForArea(ctx);
          ctx.audio.playConfirm();
          const newArea = AA.WORLD.AREAS[portal.targetArea];
          ctx.registerUnlockedStage(newArea.stage);
          if (newArea.stage >= 9) {
            ctx.triggerPart2LimitBreak();
          }
          ctx.setFieldLog(`${newArea.name}（${newArea.tier}）に入った！`);
          ctx.toast(`エリア移動: ${newArea.name}`, 'gold');
          ctx.saveGame(true);
          return;
        }
      }
    },

    interactNearby(ctx) {
      if (this.dialogue) {
        this.advanceDialogue(ctx);
        return;
      }

      const player = ctx.player;
      const area = AA.WORLD.AREAS[player.areaId];

      // 1. 近くの NPC に話しかける
      let closestNpc = null;
      let minNpcDist = 66;
      for (const npc of area.npcs || []) {
        if (npc.id === 'lost_glu_npc' && player.quests.lost_glu === 'completed') continue;
        const d = Math.hypot(player.x - npc.x, player.y - npc.y);
        if (d < minNpcDist) {
          minNpcDist = d;
          closestNpc = npc;
        }
      }
      if (closestNpc) {
        this.handleNpcTalk(ctx, closestNpc);
        return;
      }

      // 2. 近くのオブジェクトを調べる
      let closestObj = null;
      let minObjDist = 60;
      for (const obj of area.objects || []) {
        const d = Math.hypot(player.x - obj.x, player.y - obj.y);
        if (d < minObjDist) {
          minObjDist = d;
          closestObj = obj;
        }
      }
      if (closestObj) {
        this.handleObjectInspect(ctx, closestObj);
        return;
      }

      // 3. 近くに撃破前のボスがいる場合は話しかけて戦闘開始も可能
      if (area.bossTrigger) {
        const boss = AA.DATA.BOSSES[area.bossTrigger.bossId];
        const d = Math.hypot(player.x - area.bossTrigger.x, player.y - area.bossTrigger.y);
        if (boss && !player.flags[boss.rewards.unlockFlag] && d < 85) {
          ctx.startBossBattle(area.bossTrigger.bossId);
          return;
        }
      }
    },

    handleObjectInspect(ctx, obj) {
      const player = ctx.player;
      if (player.openedObjects[obj.id]) {
        ctx.audio.playTalk();
        ctx.setFieldLog(`${obj.name} はもう空っぽだ。`);
        return;
      }
      player.openedObjects[obj.id] = true;
      if (obj.atoms) {
        for (const [k, v] of Object.entries(obj.atoms)) {
          player.atoms[k] = (player.atoms[k] || 0) + v;
        }
      }
      if (obj.item) {
        player.items[obj.item] = (player.items[obj.item] || 0) + 1;
      }
      if (obj.questItem === 'coenzyme_shard') {
        player.questItems.coenzyme_shard = (player.questItems.coenzyme_shard || 0) + 1;
      }
      if (obj.coenzyme && !player.ownedCoenzymes.includes(obj.coenzyme)) {
        player.ownedCoenzymes.push(obj.coenzyme);
        ctx.unlockGlossary('coenzyme_holo');
      }
      if (obj.secretRecipe) {
        if (!Array.isArray(player.unlockedSecrets)) player.unlockedSecrets = [];
        if (!player.unlockedSecrets.includes(obj.secretRecipe)) {
          player.unlockedSecrets.push(obj.secretRecipe);
          const rec = AA.DATA.RECIPES.find((r) => r.id === obj.secretRecipe);
          ctx.pushChatLog(`✨ [隠し設計図] レシピ帳に「${rec ? rec.name : obj.secretRecipe}」が解放された！`, 'rare');
        }
      }

      ctx.audio.playLevelUp();
      this.openDialogue(ctx, obj.name, obj.isChest ? '分泌小胞（宝箱）' : '探索ポイント', [obj.text]);
      ctx.saveGame(true);
    },

    handleNpcTalk(ctx, npc) {
      const p = ctx.player;
      const stats = AA.DATA.computePlayerStats(p);

      switch (npc.onInteract) {
        case 'elder':
          this.openDialogue(ctx, npc.name, npc.role, [
            'リボソームは「レシピ帳（配列合成）」じゃ！Esc / X キーでメニューを開き、実在する配列を作ってみよ！',
            'ただし注意じゃ！同じアミノ酸を3つ以上連続で並べると構造が歪んで【凝集ペナルティ】を受けてしまうぞ。\nまずは「グルタチオン(Glu-Cys-Gly)」や「カルノシン(Ala-His)」などのTier 1レシピを狙うのがおすすめじゃ！',
            'それと推奨単位ランク（nmol・μmol・mmol）に届いていない敵には【単位の壁（与ダメ95%カット(1/20)・被ダメ5倍）】がある。\nLv.15/Lv.38/Lv.65でメニューの「構造進化」から上位構造へ進化してから次の章へ挑むのじゃ！（H / Tab キーで画面UIを隠して景色も見られるぞ）',
          ], ['amino_acid', 'peptide_bond', 'ribosome', 'mol_unit']);
          break;

        case 'atp_heal':
          p.hp = stats.maxHp;
          p.atp = stats.maxAtp;
          p.envPh = 7.4;
          ctx.audio.playHeal();
          this.openDialogue(ctx, npc.name, npc.role, [
            'きらり〜ん✨ 生命のエネルギー通貨「ATP」をチャージして、HP・周辺pH(7.4)もぜんぶ正常に戻してあげたよ！',
            'ATPはRPGでいう「MP」のこと。もし悪性物質でpHが崩れて緩衝液がないときも、安全地帯に戻ればすぐ安定するからね！',
          ], ['atp']);
          break;

        case 'helix_bro': {
          const qState = p.quests.sulfur_hunt;
          if (qState === 'completed') {
            this.openDialogue(ctx, npc.name, npc.role, [
              'よぉ相棒！残基数が5以上になったらメニューの「構造進化」でオレイチオシの『αヘリックス型』を試してみてくれ！\nバネみたいに伸びて攻撃力とリーチが爆上がりするぜ！',
            ], ['secondary_structure']);
          } else if (qState === 'active' && (p.atoms.S || 0) >= 5) {
            p.quests.sulfur_hunt = 'completed';
            p.items.MOLECULAR_CHAPERONE = (p.items.MOLECULAR_CHAPERONE || 0) + 2;
            p.items.BUFFER_SOLUTION = (p.items.BUFFER_SOLUTION || 0) + 2;
            const lvUp = AA.DATA.grantExp(p, 650);
            ctx.audio.playLevelUp();
            if (lvUp > 0) ctx.pushChatLog(`🎉 [LEVEL UP] クエスト報酬で Lv.${p.level} に到達！`, 'levelup');
            this.openDialogue(ctx, npc.name, npc.role, [
              'おおっ！S（硫黄）原子を5個以上も集めてきたのか！最高にアツいぜ！',
              'お礼に 650 EXP と『分子シャペロン×2』『安定化バッファー×2』をやるぜ！',
            ], ['secondary_structure']);
          } else {
            if (qState === 'not_started') {
              p.quests.sulfur_hunt = 'active';
              ctx.toast('サブクエスト受注：硫黄集め', 'gold');
            }
            this.openDialogue(ctx, npc.name, npc.role, [
              'よぉ！俺はヘリックス兄貴！「αヘリックス」ってのはRPGでいう攻撃特化ジョブだぜ！\nLv.15＆残基数5以上でメニューの「構造進化」から変身できる！',
              '【サブクエスト：硫黄集め】\nS（硫黄）原子を5個以上集めて俺に見せてくれ！（消費はしないぜ）\nStage 3 以降の敵から集められるぞ！報酬は 650 EXP と『分子シャペロン×2』『安定化バッファー×2』だ！',
            ], ['secondary_structure']);
          }
          break;
        }

        case 'sheet_sis':
          this.openDialogue(ctx, npc.name, npc.role, [
            'こんにちは、シート姉さんよ。「βシート」は矢印の板を重ねた鉄壁の防御スタイル（防具強化みたいなもの）なの。',
            'ボス戦では敵が「変性（アンチアビリティ）」という状態異常・スキル封印を予兆付きで撃ってくるわ。\n予兆が出たら『アンチアビリティ → 競合阻害』で打ち消すか、『再フォールディング』で構造を修復するのが鉄則よ！',
          ], ['secondary_structure', 'denaturation', 'competitive_inhibition']);
          break;

        case 'glu_mother': {
          const q = p.quests.lost_glu;
          if (q === 'completed') {
            this.openDialogue(ctx, npc.name, npc.role, [
              'うちの子を見つけてくれて本当にありがとう！グルタミン酸を合成すると回復スキルも使えるようになるから、冒険に役立ててね！',
            ]);
          } else if (q === 'found') {
            p.quests.lost_glu = 'completed';
            p.atoms.C += 8;
            p.atoms.H += 10;
            p.atoms.O += 6;
            p.atoms.N += 4;
            p.items.ATP_CAPSULE = (p.items.ATP_CAPSULE || 0) + 2;
            const lvUp = AA.DATA.grantExp(p, 220);
            ctx.audio.playLevelUp();
            if (lvUp > 0) ctx.pushChatLog(`🎉 [LEVEL UP] クエスト報酬で Lv.${p.level} に到達！`, 'levelup');
            this.openDialogue(ctx, npc.name, npc.role, [
              'まあ！あの子を無事に送り届けてくれたのね！本当にありがとう！',
              'お礼に 220 EXP と原子（C×8, H×10, O×6, N×4）、『ATPカプセル×2』を受け取ってね！',
            ]);
          } else {
            if (q === 'not_started') {
              p.quests.lost_glu = 'active';
              ctx.toast('サブクエスト受注：迷子のグルタミン酸探し', 'gold');
            }
            this.openDialogue(ctx, npc.name, npc.role, [
              '大変なの！うちの「迷子のグルタミン酸」が東の細胞質フィールドの南東あたりではぐれてしまって……！',
              '【サブクエスト：迷子のグルタミン酸探し】\nもし見つけたら話しかけて村へ帰してあげてちょうだい。お礼に原子をたっぷり渡すわ！',
            ]);
          }
          break;
        }

        case 'lost_glu':
          p.quests.lost_glu = 'found';
          ctx.audio.playConfirm();
          ctx.toast('迷子のグルタミン酸を保護した！村の母へ報告しよう', 'gold');
          this.openDialogue(ctx, npc.name, npc.role, [
            'わぁん、怖かったよ〜！見つけてくれてありがとう！\nすぐ村のお母さんのところへ戻るね！お礼を受け取りに来て！',
          ]);
          break;

        case 'er_guide':
          this.openDialogue(ctx, npc.name, npc.role, [
            'ようこそ第2章『粗面小胞体の街道』へ！ここからは HP が 1,000 pmol を超えて「nmol」帯に突入するエリアだ！',
            '残基数を 5 以上に伸ばしてメニューの「構造進化」から二次構造（αヘリックス／βシート）を獲得すると、一気に nmol クラスへ進化できるぞ！',
            '奥の『熱波スライム』は 80℃ の熱変性を使ってくる。システイン（ジスルフィドシールド）やアンチアビリティ（競合阻害）が切り札だ！',
          ], ['mol_unit', 'secondary_structure', 'denaturation']);
          break;

        case 'chaperone_master': {
          // シャペロン師匠：フォールディング解放＋ちぎれた水素結合の一括修復＆pH 7.4 中和
          const maxH = AA.DATA.computeMaxHBonds(p);
          const repaired = maxH - (Number.isFinite(p.hBonds) ? p.hBonds : maxH);
          if (repaired > 0) {
            p.hBonds = maxH;
            ctx.audio.playRefold();
            ctx.pushChatLog(`✨ [シャペロン修復] シャペロン師匠が水素結合 ${repaired}本 を一括修復した！(${maxH}/${maxH})`, 'levelup');
          }
          p.envPh = 7.4;

          const newlyUnlocked = !p.flags.folding_unlocked;
          if (newlyUnlocked) {
            p.flags.folding_unlocked = true;
            ctx.audio.playLevelUp();
            ctx.toast('✨ エンドコンテンツ解放：フォールディング（三次構造化）！', 'gold');
          }

          const qh = p.quests.coenzyme_hunter;
          const shards = p.questItems.coenzyme_shard || 0;
          if (qh !== 'completed' && shards >= 2 && p.flags.s6_cleared) {
            p.quests.coenzyme_hunter = 'completed';
            if (!p.ownedCoenzymes.includes('NAD_PLUS')) p.ownedCoenzymes.push('NAD_PLUS');
            p.items.CATALYST_BOOST = (p.items.CATALYST_BOOST || 0) + 2;
            const lvUp = AA.DATA.grantExp(p, 1600);
            ctx.audio.playLevelUp();
            if (lvUp > 0) ctx.pushChatLog(`🎉 [LEVEL UP] クエスト報酬で Lv.${p.level} に到達！`, 'levelup');
            this.openDialogue(ctx, npc.name, npc.role, [
              'おお、Stage 6 を突破し『補酵素の欠片』も2つ集めてきたな！見事な力量じゃ！',
              '約束通り、1600 EXP と伝説の補酵素『NAD⁺』、『触媒オーバードライブ×2』を授けよう！',
            ], ['chaperone_folding', 'coenzyme_holo']);
          } else if (qh !== 'completed' && shards >= 2 && !p.flags.s6_cleared) {
            if (qh === 'not_started') p.quests.coenzyme_hunter = 'active';
            this.openDialogue(ctx, npc.name, npc.role, [
              'おお、『補酵素の欠片』を2つ集めてきたか！素晴らしい探索力じゃ！',
              'じゃが上位補酵素『NAD⁺』は Stage 6『ミトコンドリア内膜』の中ボスを撃破した実力者のみ扱える秘宝じゃ。\nStage 6 を突破したら再び話しかけてくれ！',
            ], ['chaperone_folding', 'coenzyme_holo']);
          } else {
            if (qh === 'not_started') {
              p.quests.coenzyme_hunter = 'active';
              ctx.toast('サブクエスト受注：補酵素ハンター', 'gold');
            }
            this.openDialogue(ctx, npc.name, npc.role, [
              'よくぞ『シャペロンの神殿』へ参った！わしは立体構造の介添人・シャペロン師匠じゃ。',
              'そなたに【フォールディング（三次構造化）】の秘儀を解放しよう！\nメニューの「構造進化」から実行すれば、長い鎖を立体的に折り畳み、HPが一気に μmol 帯へ覚醒するぞ！（Lv.38以上＆残基数6以上）',
              `【サブクエスト：補酵素ハンター】（現在 ${shards}/2 個）\n粗面小胞体とゴルジ体の試薬棚にある『補酵素の欠片』を2個集め、Stage 6 を突破したら報告に来い。強力な補酵素『NAD⁺』を授けよう！`,
            ], ['chaperone_folding', 'coenzyme_holo']);
          }
          break;
        }

        case 's2_guide':
          this.openDialogue(ctx, npc.name, npc.role, [
            'ようこそ Stage 2『解糖系の水路』(Lv.11〜22) へ！ここは nmol 帯へ昇格するためのステップエリアだ！',
            'Lv.15 に達するとメニューの「構造進化・修復」から二次構造（αヘリックス／βシート）が解放され、一気に nmol 帯へ進めるぞ！',
            '南東の緑色の泡立つ床は【強酸沼】、青紫の床は【高粘度ATP消費床】だ。強酸沼の奥には隠し設計図の宝箱が眠っているぞ！（ホットバー[2]のpH緩衝液が役立つ）',
          ], ['secondary_structure', 'mol_unit']);
          break;

        case 's4_guide':
          this.openDialogue(ctx, npc.name, npc.role, [
            'ここは Stage 4『リソソームの酸性廃墟』(Lv.36〜48)！pH が酸性に傾きやすい危険地帯だが、実はチャンスでもある！',
            '酸性環境(pH 7.0未満)では塩基性アミノ酸(Lys / Arg / His)が正電荷を帯びて最大+40%も火力が上がるぞ！さらに配列の平均等電点(pI)と環境pHが近いと沈殿して物理DEFが+30%だ！',
            'ボスの『強酸ハイドロラーゼ』は μmol 帯の強敵だ！Lv.38 になったらメニューの「構造進化・修復」から【フォールディング(μmol昇格)】を実行して挑もう！',
          ], ['amino_acid', 'denaturation', 'chaperone_folding']);
          break;

        case 's6_guide':
          this.openDialogue(ctx, npc.name, npc.role, [
            'Stage 6『ミトコンドリア内膜』(Lv.61〜72) へようこそ！ここの敵は長射程の【貫通電子ビーム】や複合攻撃を仕掛けてくる強敵ばかりだ！さらにここから上位補酵素のドロップも解禁されるぞ！',
            'Lv.65以上かつこの Stage 6 中ボス『活性酸素シトクロム』を撃破すると、メニューの「構造進化・修復」から【活性ポケット拡張（ホロ酵素化・mmol昇格）】が解禁される！北の高熱クリステ地帯の奥には耐熱の隠し設計図『タキポリメラーゼ』も眠っているぞ！',
          ], ['coenzyme_holo']);
          break;

        case 's7_guide':
          this.openDialogue(ctx, npc.name, npc.role, [
            'Stage 7『核膜孔の回廊』(Lv.73〜84) だ！ここで Tier 3 伝説レシピ（EcoRI / ミオグロビン / GFP / ルシフェラーゼ）を仕上げて、最大3枠のアクティブレシピを厳選しよう！',
            'ラスボス（推奨Lv.88）には格上レベル補正もあるから、しっかり Lv.75〜85 まで鍛えてから Stage 8 へ挑むのが鉄則だ！',
          ], ['peptide_bond', 'competitive_inhibition']);
          break;

        case 'holo_sage':
          this.openDialogue(ctx, npc.name, npc.role, [
            'ここが第1部の最終エリア『活性中心の深淵』じゃ。目の前のラスボス『不可逆的阻害剤 Ω』は mmol 級の強敵！',
            '必ずメニューの「構造進化」で【フォールディング】＆【活性ポケット拡張】を済ませ、補酵素を装備した【ホロ酵素】へ覚醒せよ！',
            '撃破すれば東の門から【第2部（本番編）Stage 9：塩基の海（ヌクレオチド・プール）】が開かれるぞ！勝利を祈っておる！',
          ], ['coenzyme_holo', 'competitive_inhibition']);
          break;

        case 'nucleotide_observer':
          this.openDialogue(ctx, npc.name, npc.role, [
            'ようこそ【第2部（本番編）】の幕開け、Stage 9『塩基の海（ヌクレオチド・プール）』へ！ここはアミノ酸を超え、核酸（DNA / RNA）の領域じゃ。',
            'この海に群れる5種の塩基『アデニン(A)』『チミン(T)』『グアニン(G)』『シトシン(C)』『ウラシル(U)』は、相補ペア（A=T / A=U / G≡C）で引き合って行動する！片方を倒せば隣の相補塩基にも【相補崩壊ダメージ】が連鎖するぞ！',
            '⚠ 最重要警告：東に潜む『オリゴヌクレオチド鎖（一本鎖DNA）』や塩基群は、フィールド上でそのままリアルタイム戦闘を行う！\n地面に赤い警告エリアとカウントダウン（2.5〜3.5秒）が出たら即死級（最大HPの90〜100%）じゃ！Shiftダッシュで必ず赤い範囲の外へ抜け出せ！',
          ], ['nucleotide_sea']);
          break;
      }
      ctx.saveGame(true);
    },

    render(ctx, g) {
      const player = ctx.player;
      const area = AA.WORLD.AREAS[player.areaId];
      const { TILE, MAP_W, MAP_H } = AA.WORLD;
      const vw = 960;
      const vh = 600;

      // ドラクエ風：プレイヤー画面中央固定カメラ（マップ端でクランプ）
      const worldW = MAP_W * TILE;
      const worldH = MAP_H * TILE;
      const camX = Math.max(0, Math.min(worldW - vw, player.x - vw / 2));
      const camY = Math.max(0, Math.min(worldH - vh, player.y - vh / 2));

      g.save();
      g.fillStyle = area.palette.floor;
      g.fillRect(0, 0, vw, vh);
      const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * 9 : 0;
      const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * 9 : 0;
      g.translate(-Math.round(camX) + shakeX, -Math.round(camY) + shakeY);

      // 1. タイルマップ描画
      const startCol = Math.max(0, Math.floor(camX / TILE));
      const endCol = Math.min(MAP_W - 1, Math.ceil((camX + vw) / TILE));
      const startRow = Math.max(0, Math.floor(camY / TILE));
      const endRow = Math.min(MAP_H - 1, Math.ceil((camY + vh) / TILE));

      for (let ty = startRow; ty <= endRow; ty++) {
        for (let tx = startCol; tx <= endCol; tx++) {
          const val = area.grid[ty][tx];
          const px = tx * TILE;
          const py = ty * TILE;

          if (val === 1) {
            // リン脂質二重層風の有機壁
            g.fillStyle = area.palette.wall;
            g.fillRect(px, py, TILE, TILE);
            g.fillStyle = area.palette.wallTop;
            g.globalAlpha = 0.25;
            g.fillRect(px + 2, py + 2, TILE - 4, 8);
            g.globalAlpha = 1;
            g.strokeStyle = 'rgba(0, 245, 212, 0.22)';
            g.lineWidth = 1;
            g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
          } else {
            if (val === 2) g.fillStyle = area.palette.safe;
            else if (val === 3) g.fillStyle = area.palette.decor;
            else if (val === 4) g.fillStyle = area.palette.altar;
            else if (val === 5) g.fillStyle = '#431407'; // 高熱ストレス床
            else if (val === 6) g.fillStyle = '#143310'; // 強酸沼
            else if (val === 7) g.fillStyle = '#2e1042'; // 強アルカリ沼
            else if (val === 8) g.fillStyle = '#171544'; // 高粘度ATP消費床
            else g.fillStyle = (tx + ty) % 2 === 0 ? area.palette.floor : area.palette.floorAccent;

            g.fillRect(px, py, TILE, TILE);

            // 環境ギミック床のアニメーション演出
            if (val === 5) {
              const shimmer = 0.28 + Math.sin(this.time * 7 + tx + ty) * 0.16;
              g.fillStyle = `rgba(249, 115, 22, ${shimmer})`;
              g.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
              g.strokeStyle = 'rgba(253, 224, 71, 0.35)';
              g.beginPath();
              g.moveTo(px + 6, py + 20 + Math.sin(this.time * 8 + tx) * 4);
              g.lineTo(px + 34, py + 20 - Math.sin(this.time * 8 + ty) * 4);
              g.stroke();
            } else if (val === 6) {
              g.fillStyle = 'rgba(132, 204, 22, 0.25)';
              g.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
              const br = 3 + ((this.time * 5 + tx * 3 + ty) % 5);
              g.strokeStyle = 'rgba(190, 242, 100, 0.55)';
              g.beginPath();
              g.arc(px + 20, py + 20, br, 0, Math.PI * 2);
              g.stroke();
            } else if (val === 7) {
              g.fillStyle = 'rgba(168, 85, 247, 0.26)';
              g.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
              const br = 3 + ((this.time * 4 + tx + ty * 2) % 5);
              g.strokeStyle = 'rgba(232, 121, 249, 0.55)';
              g.beginPath();
              g.arc(px + 20, py + 20, br, 0, Math.PI * 2);
              g.stroke();
            } else if (val === 8) {
              g.fillStyle = 'rgba(79, 70, 229, 0.32)';
              g.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
              g.strokeStyle = 'rgba(129, 140, 248, 0.38)';
              g.beginPath();
              g.arc(px + 20, py + 20, 11, this.time * 1.4, this.time * 1.4 + Math.PI);
              g.stroke();
            } else if (val === 0 && (tx * 7 + ty * 13) % 11 === 0) {
              g.fillStyle = 'rgba(45, 212, 191, 0.06)';
              g.beginPath();
              g.arc(px + 20, py + 20, 7, 0, Math.PI * 2);
              g.fill();
            }
          }
        }
      }

      // 村/神殿の安全地帯ラベル
      if (area.id === 'CYTOPLASM') {
        g.fillStyle = 'rgba(0, 245, 212, 0.28)';
        g.font = 'bold 13px sans-serif';
        g.fillText('🏡 細胞質の村（安全地帯）', 2.4 * TILE, 3.2 * TILE);
        g.fillText('⚔ 細胞質フィールド（Space で攻撃！）', 17.0 * TILE, 2.8 * TILE);
      } else if (area.id === 'GOLGI') {
        g.fillStyle = 'rgba(251, 191, 36, 0.45)';
        g.font = 'bold 13px sans-serif';
        g.fillText('✦ シャペロンの神殿（フォールディング解放）', 2.5 * TILE, 3.2 * TILE);
      }

      // 2. ポータル描画
      for (const portal of area.portals || []) {
        const unlocked = !portal.requiredFlag || player.flags[portal.requiredFlag];
        const pulse = 18 + Math.sin(this.time * 4) * 3;
        g.save();
        g.strokeStyle = unlocked ? '#00f5d4' : '#f43f5e';
        g.fillStyle = unlocked ? 'rgba(0, 245, 212, 0.22)' : 'rgba(244, 63, 94, 0.2)';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(portal.x, portal.y, pulse, 0, Math.PI * 2);
        g.fill();
        g.stroke();

        g.fillStyle = '#ffffff';
        g.font = 'bold 11px sans-serif';
        g.textAlign = 'center';
        g.fillText(unlocked ? portal.label : '🔒 ボス撃破で解放', portal.x, portal.y - 26);
        g.restore();
      }

      // 3. 調べられるオブジェクト描画
      for (const obj of area.objects || []) {
        const opened = Boolean(player.openedObjects[obj.id]);
        g.save();
        g.fillStyle = opened ? '#334155' : obj.color;
        if (!opened) {
          g.shadowColor = obj.color;
          g.shadowBlur = 12;
        }
        g.beginPath();
        g.roundRect(obj.x - 12, obj.y - 12, 24, 24, 6);
        g.fill();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.5;
        g.stroke();
        g.shadowBlur = 0;

        g.fillStyle = opened ? '#94a3b8' : '#fef08a';
        g.font = 'bold 10.5px sans-serif';
        g.textAlign = 'center';
        g.fillText(opened ? '済' : `✦ ${obj.name}`, obj.x, obj.y - 18);
        g.restore();
      }

      // 4. NPC 描画
      for (const npc of area.npcs || []) {
        if (npc.id === 'lost_glu_npc' && player.quests.lost_glu === 'completed') continue;
        const bob = Math.sin(this.time * 3.2 + npc.x) * 3;
        g.save();
        g.shadowColor = npc.color;
        g.shadowBlur = 12;
        g.fillStyle = npc.color;
        g.beginPath();
        g.arc(npc.x, npc.y + bob, 14, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.stroke();

        g.shadowBlur = 0;
        g.fillStyle = '#041219';
        g.font = 'bold 13px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(npc.icon, npc.x, npc.y + bob + 0.5);

        g.fillStyle = '#e2faf5';
        g.font = 'bold 11px sans-serif';
        g.fillText(npc.name, npc.x, npc.y - 22);
        g.restore();
      }

      // 5. エリアボス（未撃破時）
      if (area.bossTrigger) {
        const boss = AA.DATA.BOSSES[area.bossTrigger.bossId];
        if (boss && !player.flags[boss.rewards.unlockFlag]) {
          AA.RIBBON.drawBossVector(g, area.bossTrigger.x, area.bossTrigger.y, boss, this.time, 0.72, true, 0);
          g.save();
          g.fillStyle = '#fda4af';
          g.font = 'bold 12px sans-serif';
          g.textAlign = 'center';
          g.fillText(`⚠ BOSS: ${boss.name}`, area.bossTrigger.x, area.bossTrigger.y - 44);
          g.restore();
        }
      }

      // 5.5 毒霧・酸性プール＆時間差AoE予兆描画
      for (const aoe of this.delayedAoes || []) {
        const prog = 1 - Math.max(0, aoe.timer / aoe.maxTimer);
        g.save();
        g.fillStyle = `rgba(132, 204, 22, ${0.14 + prog * 0.24})`;
        g.strokeStyle = '#bef264';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(aoe.x, aoe.y, aoe.radius, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(aoe.x, aoe.y, aoe.radius * prog, 0, Math.PI * 2);
        g.strokeStyle = '#fb7185';
        g.stroke();
        g.restore();
      }
      for (const hz of this.hazardZones || []) {
        const alpha = Math.min(1, hz.life / 0.6) * 0.52;
        g.save();
        const hg = g.createRadialGradient(hz.x, hz.y, 4, hz.x, hz.y, hz.radius);
        if (hz.acidPool) {
          hg.addColorStop(0, `rgba(132, 204, 22, ${alpha})`);
          hg.addColorStop(0.7, `rgba(77, 124, 15, ${alpha * 0.7})`);
          hg.addColorStop(1, 'rgba(54, 83, 20, 0)');
        } else {
          hg.addColorStop(0, `rgba(168, 85, 247, ${alpha})`);
          hg.addColorStop(0.7, `rgba(126, 34, 206, ${alpha * 0.7})`);
          hg.addColorStop(1, 'rgba(88, 28, 135, 0)');
        }
        g.fillStyle = hg;
        g.beginPath();
        g.arc(hz.x, hz.y, hz.radius, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = hz.acidPool ? `rgba(190, 242, 100, ${alpha})` : `rgba(216, 180, 254, ${alpha})`;
        g.lineWidth = 1.5;
        g.setLineDash([5, 5]);
        g.stroke();
        g.restore();
      }

      // 5.6 悪性物質リーク波紋エフェクト描画
      for (const rp of this.phLeakRipples || []) {
        const a = Math.max(0, rp.life / rp.maxLife);
        g.save();
        g.strokeStyle = rp.color;
        g.globalAlpha = a * 0.85;
        g.lineWidth = 4 * a + 1.5;
        g.beginPath();
        g.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = a * 0.22;
        g.fillStyle = rp.color;
        g.fill();
        g.restore();
      }

      // 5.7 第2部：即死級／確定即死「範囲予兆（AoE）」赤い警告エリア＆カウントダウンゲージ描画
      for (const aoe of this.lethalAoes || []) {
        const prog = 1 - Math.max(0, aoe.timer / aoe.maxTimer);
        const isFinal = aoe.timer <= 0.7;
        const pulse = 0.55 + Math.sin(this.time * (isFinal ? 30 : 18)) * 0.35;
        const borderCol = isFinal
          ? (Math.floor(this.time * 18) % 2 === 0 ? '#ffffff' : '#ff2d55')
          : aoe.isInstantKill
            ? `rgba(255, 70, 95, ${0.8 + pulse * 0.2})`
            : `rgba(254, 202, 202, ${0.7 + pulse * 0.3})`;
        g.save();
        if (aoe.shape === 'circle') {
          g.fillStyle = `rgba(239, 68, 68, ${0.16 + prog * 0.3})`;
          g.strokeStyle = borderCol;
          g.lineWidth = aoe.isInstantKill ? (isFinal ? 4.5 : 3.6) : 3;
          g.beginPath();
          g.arc(aoe.x, aoe.y, aoe.radius, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          // 進行に合わせて内側から満ちる即死カウント円
          g.fillStyle = `rgba(220, 38, 38, ${0.2 + prog * 0.38})`;
          g.beginPath();
          g.arc(aoe.x, aoe.y, aoe.radius * prog, 0, Math.PI * 2);
          g.fill();
        } else if (aoe.shape === 'laser') {
          g.translate(aoe.x, aoe.y);
          g.rotate(aoe.angle);
          g.fillStyle = `rgba(239, 68, 68, ${0.18 + prog * 0.28})`;
          g.strokeStyle = borderCol;
          g.lineWidth = aoe.isInstantKill ? (isFinal ? 4.2 : 3.2) : 2.5;
          g.fillRect(0, -aoe.halfWidth, aoe.length, aoe.halfWidth * 2);
          g.strokeRect(0, -aoe.halfWidth, aoe.length, aoe.halfWidth * 2);
          // 中央から広がる即死帯
          const innerH = aoe.halfWidth * prog;
          g.fillStyle = `rgba(220, 38, 38, ${0.28 + prog * 0.4})`;
          g.fillRect(0, -innerH, aoe.length, innerH * 2);
        } else if (aoe.shape === 'donut') {
          g.fillStyle = `rgba(239, 68, 68, ${0.18 + prog * 0.32})`;
          g.beginPath();
          g.arc(aoe.x, aoe.y, aoe.outerRadius, 0, Math.PI * 2);
          g.arc(aoe.x, aoe.y, aoe.innerRadius, 0, Math.PI * 2, true);
          g.fill('evenodd');
          g.strokeStyle = borderCol;
          g.lineWidth = aoe.isInstantKill ? (isFinal ? 4.2 : 3.4) : 2.8;
          g.beginPath();
          g.arc(aoe.x, aoe.y, aoe.outerRadius, 0, Math.PI * 2);
          g.stroke();
          // 内側セーフゾーン明示（緑）
          g.fillStyle = 'rgba(16, 185, 129, 0.18)';
          g.strokeStyle = '#34d399';
          g.lineWidth = 2.6;
          g.beginPath();
          g.arc(aoe.x, aoe.y, aoe.innerRadius, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.fillStyle = '#6ee7b7';
          g.font = 'bold 11px monospace';
          g.textAlign = 'center';
          g.fillText('SAFE', aoe.x, aoe.y + 4);
        } else if (aoe.shape === 'grid') {
          const offsets = [-aoe.spacing, 0, aoe.spacing];
          g.fillStyle = `rgba(239, 68, 68, ${0.18 + prog * 0.32})`;
          g.strokeStyle = borderCol;
          g.lineWidth = aoe.isInstantKill ? (isFinal ? 3.5 : 2.6) : 1.8;
          for (const o of offsets) {
            // 縦帯
            g.fillRect(aoe.x + o - aoe.halfWidth, aoe.y - aoe.extent, aoe.halfWidth * 2, aoe.extent * 2);
            g.strokeRect(aoe.x + o - aoe.halfWidth, aoe.y - aoe.extent, aoe.halfWidth * 2, aoe.extent * 2);
            // 横帯
            g.fillRect(aoe.x - aoe.extent, aoe.y + o - aoe.halfWidth, aoe.extent * 2, aoe.halfWidth * 2);
            g.strokeRect(aoe.x - aoe.extent, aoe.y + o - aoe.halfWidth, aoe.extent * 2, aoe.halfWidth * 2);
          }
        }
        g.restore();

        // カウントダウンゲージ＆攻撃名ラベル（ワールド座標）
        g.save();
        const lx = aoe.shape === 'laser' ? aoe.x + Math.cos(aoe.angle) * 110 : aoe.x;
        const ly = aoe.shape === 'laser' ? aoe.y + Math.sin(aoe.angle) * 110 - 28 : aoe.y - 24;
        const bw = aoe.isInstantKill ? 128 : 112;
        g.fillStyle = 'rgba(15, 5, 10, 0.9)';
        g.strokeStyle = isFinal ? '#fde047' : '#ef4444';
        g.lineWidth = isFinal ? 2.2 : 1.5;
        g.beginPath();
        g.roundRect(lx - bw / 2, ly - 18, bw, 28, 5);
        g.fill();
        g.stroke();
        g.fillStyle = isFinal ? '#fef08a' : '#fecaca';
        g.font = 'bold 10px sans-serif';
        g.textAlign = 'center';
        const icon = aoe.isInstantKill ? '☠' : '☢';
        g.fillText(`${icon} ${aoe.label} ${Math.max(0, aoe.timer).toFixed(1)}s`, lx, ly - 5);
        g.fillStyle = '#3f0d16';
        g.fillRect(lx - bw / 2 + 6, ly, bw - 12, 6);
        g.fillStyle = isFinal ? '#fde047' : '#ef4444';
        g.fillRect(lx - bw / 2 + 6, ly, (bw - 12) * prog, 6);
        g.restore();
      }

      // 即死級AoE着弾フラッシュ
      for (const ex of this.lethalExplosions || []) {
        const a = Math.max(0, ex.life / ex.maxLife);
        g.save();
        g.globalAlpha = a * 0.85;
        g.fillStyle = '#fef08a';
        if (ex.shape === 'circle') {
          g.beginPath();
          g.arc(ex.x, ex.y, ex.radius, 0, Math.PI * 2);
          g.fill();
        } else if (ex.shape === 'laser') {
          g.translate(ex.x, ex.y);
          g.rotate(ex.angle);
          g.fillRect(0, -ex.halfWidth, ex.length, ex.halfWidth * 2);
        } else if (ex.shape === 'donut') {
          g.beginPath();
          g.arc(ex.x, ex.y, ex.outerRadius, 0, Math.PI * 2);
          g.arc(ex.x, ex.y, ex.innerRadius, 0, Math.PI * 2, true);
          g.fill('evenodd');
        } else if (ex.shape === 'grid') {
          for (const o of [-ex.spacing, 0, ex.spacing]) {
            g.fillRect(ex.x + o - ex.halfWidth, ex.y - ex.extent, ex.halfWidth * 2, ex.extent * 2);
            g.fillRect(ex.x - ex.extent, ex.y + o - ex.halfWidth, ex.extent * 2, ex.halfWidth * 2);
          }
        }
        g.restore();
      }

      // 5.8 第2部：相補塩基ペア（A=T / A=U / G≡C）の水素結合リンク描画
      for (let i = 0; i < this.mobs.length; i++) {
        const m1 = this.mobs[i];
        if (!m1.alive || !m1.baseCode || !Array.isArray(m1.basePair)) continue;
        for (let j = i + 1; j < this.mobs.length; j++) {
          const m2 = this.mobs[j];
          if (!m2.alive || !m2.baseCode || !m1.basePair.includes(m2.baseCode)) continue;
          const d = Math.hypot(m2.x - m1.x, m2.y - m1.y);
          if (d > 170) continue;
          const isGC = m1.baseCode === 'G' || m1.baseCode === 'C';
          g.save();
          g.strokeStyle = isGC ? 'rgba(52, 211, 153, 0.55)' : 'rgba(56, 189, 248, 0.55)';
          g.lineWidth = 1.6;
          g.setLineDash([4, 4]);
          const nx = -(m2.y - m1.y) / (d || 1);
          const ny = (m2.x - m1.x) / (d || 1);
          const lines = isGC ? [-4, 0, 4] : [-2.5, 2.5];
          for (const off of lines) {
            g.beginPath();
            g.moveTo(m1.x + nx * off, m1.y + ny * off);
            g.lineTo(m2.x + nx * off, m2.y + ny * off);
            g.stroke();
          }
          g.restore();
        }
      }

      // 6. 雑魚敵描画（固有分子ビジュアル＋攻撃予兆リング・突進予測線）
      for (const mob of this.mobs) {
        if (!mob.alive) continue;

        // 予兆エフェクト（パターンA:扇状 / B:ドーナツ / C:レーザー照準 / F:突進線 / 近接円）
        if (mob.aiState === 'windup') {
          g.save();
          const p = 1 - Math.max(0, mob.aiTimer / (mob.aiMaxTimer || 0.5));
          const pat = mob.activePattern;
          if (pat === 'fan_slash') {
            g.fillStyle = `rgba(244, 63, 94, ${0.15 + p * 0.28})`;
            g.strokeStyle = '#fb7185';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(mob.x, mob.y);
            g.arc(mob.x, mob.y, 90, mob.aimAngle - Math.PI / 3, mob.aimAngle + Math.PI / 3);
            g.closePath();
            g.fill();
            g.stroke();
          } else if (pat === 'donut_pulse') {
            g.fillStyle = `rgba(56, 189, 248, ${0.12 + p * 0.24})`;
            g.strokeStyle = '#fb7185';
            g.lineWidth = 2;
            g.beginPath();
            g.arc(mob.x, mob.y, 114, 0, Math.PI * 2);
            g.arc(mob.x, mob.y, 44, 0, Math.PI * 2, true);
            g.fill('evenodd');
            g.beginPath();
            g.arc(mob.x, mob.y, 114, 0, Math.PI * 2);
            g.stroke();
            g.strokeStyle = '#34d399';
            g.beginPath();
            g.arc(mob.x, mob.y, 44, 0, Math.PI * 2);
            g.stroke();
          } else if (pat === 'laser_beam') {
            const ex = mob.x + Math.cos(mob.aimAngle) * 280;
            const ey = mob.y + Math.sin(mob.aimAngle) * 280;
            g.strokeStyle = `rgba(244, 63, 94, ${0.45 + p * 0.55})`;
            g.lineWidth = 2 + p * 4;
            g.beginPath();
            g.moveTo(mob.x, mob.y);
            g.lineTo(ex, ey);
            g.stroke();
          } else if (pat === 'melee') {
            g.fillStyle = `rgba(244, 63, 94, ${0.14 + p * 0.22})`;
            g.strokeStyle = '#fb7185';
            g.lineWidth = 2;
            g.beginPath();
            g.arc(mob.x, mob.y, 50, 0, Math.PI * 2);
            g.fill();
            g.stroke();
          } else if (pat === 'charger' || pat === 'double_charge') {
            const endX = mob.x + Math.cos(mob.aimAngle) * 195;
            const endY = mob.y + Math.sin(mob.aimAngle) * 195;
            g.strokeStyle = 'rgba(244, 63, 94, 0.88)';
            g.lineWidth = 4;
            g.setLineDash([10, 6]);
            g.beginPath();
            g.moveTo(mob.x, mob.y);
            g.lineTo(endX, endY);
            g.stroke();
            g.setLineDash([]);
          }
          g.restore();
        }

        // 固有分子モデル本体を描画
        AA.RIBBON.drawMobMolecule(g, mob, this.time);

        // ミニHPバー＆頭上レベル表示（Lv.XX）
        g.save();
        const hpRatio = Math.max(0, mob.hp / mob.maxHp);
        g.fillStyle = 'rgba(0,0,0,0.68)';
        g.fillRect(mob.x - 18, mob.y - 25, 36, 5);
        g.fillStyle = '#fb7185';
        g.fillRect(mob.x - 18, mob.y - 25, 36 * hpRatio, 5);

        const mobLv = mob.level || 1;
        const lvDiff = (player.level || 1) - mobLv;
        const mobUnitRank = AA.DATA.getUnitRank(mob.maxHp);
        const playerUnitRank = AA.DATA.getUnitRank(AA.DATA.computePlayerStats(player).maxHp);
        let lvColor = '#e2faf5';
        if (mobUnitRank > playerUnitRank) lvColor = '#fb7185';
        else if (lvDiff >= 8) lvColor = '#94a3b8';
        else if (mobLv >= (player.level || 1) + 5) lvColor = '#fde047';

        g.font = 'bold 10.5px monospace';
        g.textAlign = 'center';
        g.fillStyle = 'rgba(2, 10, 16, 0.72)';
        g.fillRect(mob.x - 21, mob.y - 39, 42, 12);
        g.fillStyle = lvColor;
        g.fillText(`Lv.${mobLv}`, mob.x, mob.y - 30);
        g.restore();
      }

      // 6.5 敵の近接斬撃・ファン波・ドーナツパルス・電子レーザー描画
      for (const sl of this.enemySlashes || []) {
        const ratio = Math.max(0, sl.life / sl.maxLife);
        g.save();
        g.translate(sl.x, sl.y);
        g.rotate(sl.angle);
        g.globalAlpha = ratio;
        if (sl.kind === 'fan') {
          g.fillStyle = 'rgba(251, 113, 133, 0.38)';
          g.strokeStyle = '#fda4af';
          g.lineWidth = 4;
          g.beginPath();
          g.moveTo(0, 0);
          g.arc(0, 0, sl.radius, -sl.halfAngle, sl.halfAngle);
          g.closePath();
          g.fill();
          g.stroke();
        } else if (sl.kind === 'donut') {
          g.strokeStyle = '#38bdf8';
          g.lineWidth = (sl.radius - sl.innerRadius) * 0.5 * ratio + 4;
          g.shadowColor = '#38bdf8';
          g.shadowBlur = 16;
          g.beginPath();
          g.arc(0, 0, (sl.radius + sl.innerRadius) * 0.5, 0, Math.PI * 2);
          g.stroke();
        } else if (sl.kind === 'scissor') {
          g.strokeStyle = '#fde047';
          g.lineWidth = 4;
          g.shadowColor = '#e879f9';
          g.shadowBlur = 12;
          g.beginPath();
          g.moveTo(8, -28 * ratio);
          g.lineTo(52, 18 * ratio);
          g.moveTo(8, 28 * ratio);
          g.lineTo(52, -18 * ratio);
          g.stroke();
        } else {
          g.strokeStyle = sl.color;
          g.lineWidth = 7 * ratio + 2;
          g.shadowColor = sl.color;
          g.shadowBlur = 14;
          g.lineCap = 'round';
          g.beginPath();
          g.arc(0, 0, sl.radius * (1.08 - ratio * 0.2), -1.1, 1.1);
          g.stroke();
        }
        g.restore();
      }
      for (const bm of this.enemyBeams || []) {
        const ratio = Math.max(0, bm.life / bm.maxLife);
        g.save();
        g.globalAlpha = ratio;
        g.lineCap = 'round';
        g.strokeStyle = '#38bdf8';
        g.shadowColor = '#00f5d4';
        g.shadowBlur = 18;
        g.lineWidth = bm.width * ratio + 4;
        g.beginPath();
        g.moveTo(bm.x1, bm.y1);
        g.lineTo(bm.x2, bm.y2);
        g.stroke();
        g.strokeStyle = '#ffffff';
        g.lineWidth = bm.width * 0.4 * ratio + 1;
        g.stroke();
        g.restore();
      }

      // 6.8 敵プロジェクタイル（プロトン弾・ラジカル拡散弾・重金属デバフ弾）描画
      for (const pr of this.projectiles || []) {
        g.save();
        // 尾を引く軌跡エフェクト
        if (pr.trail.length > 1) {
          g.beginPath();
          g.moveTo(pr.trail[0].x, pr.trail[0].y);
          for (let i = 1; i < pr.trail.length; i++) g.lineTo(pr.trail[i].x, pr.trail[i].y);
          g.lineTo(pr.x, pr.y);
          g.strokeStyle =
            pr.kind === 'proton_beam'
              ? 'rgba(56, 189, 248, 0.55)'
              : pr.kind === 'heavy_toxic'
                ? 'rgba(168, 85, 247, 0.55)'
                : 'rgba(251, 146, 60, 0.55)';
          g.lineWidth = pr.radius * 1.1;
          g.lineCap = 'round';
          g.stroke();
        }

        const coreCol =
          pr.kind === 'proton_beam'
            ? '#38bdf8'
            : pr.kind === 'heavy_toxic'
              ? '#a855f7'
              : '#fb923c';
        const rimCol = pr.kind === 'proton_beam' ? '#fde047' : pr.kind === 'heavy_toxic' ? '#e879f9' : '#c084fc';
        g.shadowColor = coreCol;
        g.shadowBlur = 12;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = rimCol;
        g.lineWidth = 2.6;
        g.stroke();
        g.restore();
      }

      // 7. ドロップ粒子・素材・レア補酵素オーブ描画
      for (const d of this.drops) {
        const bob = Math.sin(this.time * 6 + d.x) * 2.5;
        g.save();
        if (d.isRare) {
          // レアドロップ：金色に脈動する発光スターオーブ
          g.shadowColor = '#facc15';
          g.shadowBlur = 16;
          g.strokeStyle = '#fde047';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(d.x, d.y + bob, 11 + Math.sin(this.time * 8) * 1.8, 0, Math.PI * 2);
          g.stroke();
        } else {
          g.shadowColor = d.color;
          g.shadowBlur = 10;
        }
        g.fillStyle = d.isRare ? '#fde047' : d.color;
        g.beginPath();
        g.arc(d.x, d.y + bob, d.kind === 'atom' ? 7.5 : 9, 0, Math.PI * 2);
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#041218';
        g.font = 'bold 9.5px monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(d.symbol, d.x, d.y + bob + 0.5);
        g.restore();
      }

      // 8. プレイヤー（動的タンパク質リボンモデル）描画
      AA.RIBBON.drawFieldPlayer(g, player, this.time, this.attack);

      // 9. パーティクル＆浮遊ダメージ・原子テキスト
      for (const p of this.particles) {
        g.save();
        g.globalAlpha = Math.max(0, p.life / p.maxLife);
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      for (const ft of this.floatingTexts) {
        g.save();
        g.globalAlpha = Math.min(1, ft.life * 1.6);
        g.fillStyle = ft.color;
        g.font = 'bold 13px monospace';
        g.textAlign = 'center';
        g.fillText(ft.text, ft.x, ft.y);
        g.restore();
      }

      g.restore();

      // pH環境崩壊時の危険色ビネット（常時うっすら脈動）
      const phSt = AA.DATA.evaluatePhStatus(player.envPh);
      if (phSt.vignetteColor) {
        const pAlpha = 0.65 + Math.sin(this.time * 4.5) * 0.25;
        g.save();
        g.globalAlpha = pAlpha;
        const pg = g.createRadialGradient(vw / 2, vh / 2, 230, vw / 2, vh / 2, 540);
        pg.addColorStop(0, 'rgba(0,0,0,0)');
        pg.addColorStop(1, phSt.vignetteColor);
        g.fillStyle = pg;
        g.fillRect(0, 0, vw, vh);
        g.restore();
      }

      // 即死級AoEカウントダウン中の赤い緊張ビネット（スクリーン座標）
      if (this.lethalAoes && this.lethalAoes.length > 0) {
        const tAlpha = 0.22 + Math.sin(this.time * 12) * 0.12;
        g.save();
        const lg = g.createRadialGradient(vw / 2, vh / 2, 200, vw / 2, vh / 2, 540);
        lg.addColorStop(0, 'rgba(220, 38, 38, 0)');
        lg.addColorStop(1, `rgba(220, 38, 38, ${tAlpha})`);
        g.fillStyle = lg;
        g.fillRect(0, 0, vw, vh);
        g.restore();
      }

      // 第2部：リアルタイム・フィールドボス（一本鎖DNA）用の上部中央HPバー
      const fieldBoss = (this.mobs || []).find((m) => m.alive && m.isFieldBoss);
      if (fieldBoss && !ctx.hudHidden) {
        const bw = 340;
        const bx = (vw - bw) / 2;
        const by = 14;
        g.save();
        g.fillStyle = 'rgba(4, 14, 26, 0.9)';
        g.strokeStyle = '#00f5d4';
        g.lineWidth = 1.6;
        g.beginPath();
        g.roundRect(bx, by, bw, 46, 8);
        g.fill();
        g.stroke();
        g.fillStyle = '#ffffff';
        g.font = 'bold 12px sans-serif';
        g.textAlign = 'left';
        g.fillText(`🧬 FIELD BOSS: ${fieldBoss.name} (Lv.${fieldBoss.level})`, bx + 10, by + 17);
        g.fillStyle = '#67e8f9';
        g.font = '10.5px monospace';
        g.textAlign = 'right';
        g.fillText(`${AA.DATA.formatMol(fieldBoss.hp)} / ${AA.DATA.formatMol(fieldBoss.maxHp)}`, bx + bw - 10, by + 17);
        const br = Math.max(0, fieldBoss.hp / fieldBoss.maxHp);
        g.fillStyle = '#0f172a';
        g.fillRect(bx + 10, by + 25, bw - 20, 12);
        const bg = g.createLinearGradient(bx + 10, 0, bx + bw - 10, 0);
        bg.addColorStop(0, '#00f5d4');
        bg.addColorStop(0.5, '#38bdf8');
        bg.addColorStop(1, '#c084fc');
        g.fillStyle = bg;
        g.fillRect(bx + 10, by + 25, (bw - 20) * br, 12);
        g.restore();
      }

      // 被弾時の赤いエッジ衝撃フラッシュ（スクリーン座標）
      if (this.damageFlash > 0) {
        const a = Math.min(0.45, (this.damageFlash / 0.22) * 0.42);
        g.save();
        const vg = g.createRadialGradient(vw / 2, vh / 2, 190, vw / 2, vh / 2, 560);
        vg.addColorStop(0, 'rgba(244, 63, 94, 0)');
        vg.addColorStop(1, `rgba(244, 63, 94, ${a})`);
        g.fillStyle = vg;
        g.fillRect(0, 0, vw, vh);
        g.restore();
      }

      // ミニマップ描画（常時リアルタイム更新）
      const miniCanvas = document.getElementById('minimap-canvas');
      if (miniCanvas && !ctx.hudHidden) {
        this.drawMinimapTo(ctx, miniCanvas);
      }
    },

    /** 指定キャンバスに現在エリアのミニマップ／拡大マップを描画 */
    drawMinimapTo(ctx, canvas) {
      const mctx = canvas.getContext('2d');
      const player = ctx.player;
      const area = AA.WORLD.AREAS[player.areaId];
      if (!area) return;
      const { MAP_W, MAP_H, TILE } = AA.WORLD;
      const cw = canvas.width;
      const ch = canvas.height;
      const tw = cw / MAP_W;
      const th = ch / MAP_H;

      mctx.clearRect(0, 0, cw, ch);
      for (let ty = 0; ty < MAP_H; ty++) {
        for (let tx = 0; tx < MAP_W; tx++) {
          const v = area.grid[ty][tx];
          if (v === 1) mctx.fillStyle = '#1e3a4c';
          else if (v === 2) mctx.fillStyle = '#0d3b3e';
          else if (v === 4) mctx.fillStyle = '#2d1c3c';
          else if (v === 5) mctx.fillStyle = '#9a3412';
          else if (v === 6) mctx.fillStyle = '#3f6212';
          else if (v === 7) mctx.fillStyle = '#581c87';
          else if (v === 8) mctx.fillStyle = '#312e81';
          else mctx.fillStyle = '#07141f';
          mctx.fillRect(tx * tw, ty * th, Math.ceil(tw), Math.ceil(th));
        }
      }

      const dot = (wx, wy, col, r) => {
        mctx.fillStyle = col;
        mctx.beginPath();
        mctx.arc((wx / (MAP_W * TILE)) * cw, (wy / (MAP_H * TILE)) * ch, r, 0, Math.PI * 2);
        mctx.fill();
      };

      const dotScale = cw > 200 ? 1.7 : 1.0;
      for (const obj of area.objects || []) {
        if (!player.openedObjects[obj.id]) dot(obj.x, obj.y, '#38bdf8', 2.4 * dotScale);
      }
      for (const npc of area.npcs || []) {
        if (npc.id === 'lost_glu_npc' && player.quests.lost_glu === 'completed') continue;
        dot(npc.x, npc.y, '#facc15', 2.4 * dotScale);
      }
      for (const p of area.portals || []) {
        dot(p.x, p.y, '#c084fc', 3.0 * dotScale);
      }
      if (area.bossTrigger) {
        const b = AA.DATA.BOSSES[area.bossTrigger.bossId];
        if (b && !player.flags[b.rewards.unlockFlag]) {
          dot(area.bossTrigger.x, area.bossTrigger.y, '#e879f9', 3.6 * dotScale);
        }
      }
      for (const mob of this.mobs || []) {
        if (mob.alive) dot(mob.x, mob.y, '#fb7185', 2.0 * dotScale);
      }
      dot(player.x, player.y, '#34d399', 3.0 * dotScale);
    },

    handleKeyDown(ctx, e) {
      this.keys[e.code] = true;

      if (ctx.worldMapOpen) {
        if (e.code === 'KeyM' || e.code === 'Escape') {
          e.preventDefault();
          ctx.toggleWorldMap(false);
        }
        return;
      }

      if (this.dialogue) {
        if (e.code === 'Enter' || e.code === 'KeyZ' || e.code === 'Space') {
          e.preventDefault();
          this.advanceDialogue(ctx);
        }
        return;
      }

      if (e.code === 'Digit1') { e.preventDefault(); ctx.useHotbarSlot(0); return; }
      if (e.code === 'Digit2') { e.preventDefault(); ctx.useHotbarSlot(1); return; }
      if (e.code === 'Digit3') { e.preventDefault(); ctx.useHotbarSlot(2); return; }
      if (e.code === 'Digit4') { e.preventDefault(); ctx.useHotbarSlot(3); return; }
      if (e.code === 'KeyM') { e.preventDefault(); ctx.toggleWorldMap(); return; }

      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerFieldAttack(ctx);
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        this.triggerFieldSkill(ctx);
      } else if (e.code === 'Enter' || e.code === 'KeyZ') {
        e.preventDefault();
        this.interactNearby(ctx);
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        const repaired = ctx.repairHBond(false);
        if (repaired > 0) {
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            this.particles.push({
              x: ctx.player.x,
              y: ctx.player.y,
              vx: Math.cos(a) * 85,
              vy: Math.sin(a) * 85,
              life: 0.4,
              maxLife: 0.4,
              r: 3.2,
              color: '#00f5d4',
            });
          }
        }
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        const neutralized = ctx.usePhBufferQuick();
        if (neutralized) {
          if (!this.phLeakRipples) this.phLeakRipples = [];
          this.phLeakRipples.push({
            x: ctx.player.x,
            y: ctx.player.y,
            radius: 8,
            maxRadius: 110,
            color: '#34d399',
            life: 0.85,
            maxLife: 0.85,
          });
        }
      } else if (e.code === 'KeyH' || e.code === 'Tab') {
        e.preventDefault();
        ctx.toggleFieldHud();
      } else if (e.code === 'Escape' || e.code === 'KeyX') {
        e.preventDefault();
        ctx.audio.playConfirm();
        ctx.stateMachine.transition(AA.STATES.MENU, { tab: 'status' });
      }
    },

    handleKeyUp(ctx, e) {
      this.keys[e.code] = false;
    },
  };

  AA.FieldState = FieldState;
})(window);
