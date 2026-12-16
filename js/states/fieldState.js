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
        this.spawnMobsForArea(ctx);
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

      if (payload.victoryEnding) {
        this.openDialogue(ctx, 'ホロ酵素の賢者', '細胞守護者', [
          '見事じゃ！！最終アンチアビリティ『不可逆的阻害剤 Ω』を完全に中和したか！',
          'たった1個のメチオニン（100 pmol）から始まり、アミノ酸を繋ぎ、二次構造・フォールディング・補酵素を経て、ついに mmol 級の真のホロ酵素へと至ったのじゃな！',
          '🎉 ゲームクリアおめでとう！この後も自由に全エリアを探索し、図鑑コンプリートや究極のポリペプチド合成を楽しめるぞ！',
        ], ['coenzyme_holo', 'competitive_inhibition']);
      }

      ctx.syncHud();
    },

    exit() {
      this.keys = {};
      this.dialogue = null;
      document.getElementById('dialogue-view').classList.add('hidden');
    },

    spawnMobsForArea(ctx) {
      const { AREAS, TILE, isTileBlocked, isInSafeZone } = AA.WORLD;
      const area = AREAS[ctx.player.areaId];
      this.spawnedAreaId = ctx.player.areaId;
      this.mobs = [];
      this.drops = [];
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

      // 会話中は移動・戦闘を一時停止
      if (this.dialogue) {
        AA.RIBBON.updateChainTrail(player, this.time);
        return;
      }

      // フィールドでの時間経過による ATP 回復
      if (player.atp < stats.maxAtp) {
        const regenRate = AA.WORLD.isInSafeZone(area, player.x, player.y) ? 8 : 2.6;
        player.atp = Math.min(stats.maxAtp, player.atp + regenRate * dt);
      }

      // 移動入力
      let mx = 0;
      let my = 0;
      if (this.keys.ArrowUp || this.keys.KeyW) my -= 1;
      if (this.keys.ArrowDown || this.keys.KeyS) my += 1;
      if (this.keys.ArrowLeft || this.keys.KeyA) mx -= 1;
      if (this.keys.ArrowRight || this.keys.KeyD) mx += 1;

      const isMoving = mx !== 0 || my !== 0;
      let speed = stats.moveSpeed;

      // Shift ダッシュ（ATP 微消費）
      const dashing = (this.keys.ShiftLeft || this.keys.ShiftRight) && isMoving && player.atp > 1;
      if (dashing) {
        speed *= 1.55;
        player.atp = Math.max(0, player.atp - 9.5 * dt);
        if (Math.random() < 0.45) {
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

      if (isMoving) {
        const norm = Math.hypot(mx, my);
        mx /= norm;
        my /= norm;
        player.facingAngle = Math.atan2(my, mx);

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

      // 雑魚敵 AI 更新
      this.updateMobs(ctx, area, stats, dt);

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

    checkMeleeHits(ctx, stats) {
      const player = ctx.player;
      for (const mob of this.mobs) {
        if (!mob.alive || this.attack.hitIds.has(mob.id)) continue;
        const dx = mob.x - player.x;
        const dy = mob.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > this.attack.reach + 16) continue;

        const angToMob = Math.atan2(dy, dx);
        let diff = angToMob - this.attack.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        if (Math.abs(diff) <= 1.25 || dist < 24) {
          this.attack.hitIds.add(mob.id);
          const scaleMod = AA.DATA.getUnitScaleModifiers(stats.maxHp, mob.maxHp);
          const isCrit = Math.random() < stats.critBonus;
          let rawDmg = stats.atk * (0.9 + Math.random() * 0.22) * (isCrit ? 1.45 : 1.0);
          rawDmg *= scaleMod.dmgOutMult;
          const dmg = Math.max(1, Math.round(rawDmg));
          mob.hp -= dmg;
          mob.hitFlash = 0.16;
          const kDist = dist || 1;
          const knockScale = scaleMod.isWalled ? 70 : 240;
          mob.knockX = (dx / kDist) * knockScale;
          mob.knockY = (dy / kDist) * knockScale;
          ctx.audio.playHit();

          this.floatingTexts.push({
            x: mob.x,
            y: mob.y - 18,
            text: scaleMod.isWalled
              ? `🧱 単位の壁! ${AA.DATA.formatMol(dmg)}`
              : `${isCrit ? '★' : ''}${AA.DATA.formatMol(dmg)}`,
            color: scaleMod.isWalled ? '#94a3b8' : isCrit ? '#fbbf24' : '#fef08a',
            life: 0.85,
          });

          if (scaleMod.isWalled) {
            ctx.setFieldLog(`⚠ 単位の壁（自分:${scaleMod.playerUnit} < 敵:${scaleMod.enemyUnit}）与ダメ1/100！レシピや進化で桁を上げよう！`);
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
            mob.respawnTimer = 11.0;
            this.spawnAtomDrops(mob);
            player.atp = Math.min(stats.maxAtp, player.atp + 5);

            // レベル差EXP制限（|プレイヤーLv - 敵Lv| >= 10 で EXP = 0）
            const expRes = AA.DATA.computeExpGain(player.level, mob.level || 1, mob.exp || 20);
            if (expRes.exp > 0) {
              const lvUps = AA.DATA.grantExp(player, expRes.exp);
              this.floatingTexts.push({
                x: mob.x,
                y: mob.y - 34,
                text: `+${expRes.exp} EXP`,
                color: '#a7f3d0',
                life: 0.95,
              });
              if (lvUps > 0) {
                const newSt = AA.DATA.computePlayerStats(player);
                player.hp = newSt.maxHp;
                player.atp = newSt.maxAtp;
                ctx.audio.playLevelUp();
                ctx.toast(`⬆ LEVEL UP! Lv.${player.level} に成長した！`, 'gold');
              }
              ctx.setFieldLog(`${mob.name}(Lv.${mob.level})を分解！ +${expRes.exp} EXP & 原子ドロップ！`);
            } else {
              const reasonText = expRes.reason === 'MAX_LEVEL' ? 'Lv MAX' : 'Lv差10+でEXP 0';
              this.floatingTexts.push({
                x: mob.x,
                y: mob.y - 34,
                text: `EXP 0 (${reasonText})`,
                color: '#94a3b8',
                life: 0.95,
              });
              ctx.setFieldLog(`${mob.name}(Lv.${mob.level})を分解！（${reasonText}・原子はドロップ）`);
            }
          }
        }
      }
    },

    spawnAtomDrops(mob) {
      const { ATOMS } = AA.DATA;
      for (const [sym, count] of Object.entries(mob.drops)) {
        if (!count || count <= 0) continue;
        const a = Math.random() * Math.PI * 2;
        const sp = 28 + Math.random() * 35;
        this.drops.push({
          symbol: sym,
          amount: count,
          color: ATOMS[sym].color,
          x: mob.x + Math.cos(a) * 10,
          y: mob.y + Math.sin(a) * 10,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          age: 0,
        });
      }
    },

    updateMobs(ctx, area, stats, dt) {
      const player = ctx.player;
      const inSafe = AA.WORLD.isInSafeZone(area, player.x, player.y);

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
          }
          continue;
        }

        if (mob.hitFlash > 0) mob.hitFlash -= dt;

        // ノックバック減衰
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
        const dist = Math.hypot(dx, dy);

        if (!inSafe && dist < 175) {
          mob.vx = (dx / (dist || 1)) * mob.speed;
          mob.vy = (dy / (dist || 1)) * mob.speed;
        } else {
          mob.wanderTimer -= dt;
          if (mob.wanderTimer <= 0) {
            mob.wanderTimer = 1.4 + Math.random() * 2.0;
            const ang = Math.random() * Math.PI * 2;
            mob.vx = Math.cos(ang) * mob.speed * 0.45;
            mob.vy = Math.sin(ang) * mob.speed * 0.45;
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

        // 接触ダメージ判定（単位格差10倍＆グルタチオンのラジカル軽減を適用）
        if (!inSafe && dist < 21 && player.invulnTimer <= 0) {
          const scaleMod = AA.DATA.getUnitScaleModifiers(stats.maxHp, mob.maxHp);
          let rawIn = Math.max(1, mob.atk - stats.def * 0.35);
          if (mob.isRadical && stats.radicalReduce > 0) {
            rawIn *= 1 - stats.radicalReduce;
          }
          const dmg = Math.max(1, Math.round(rawIn * scaleMod.dmgInMult));
          player.hp = Math.max(1, player.hp - dmg);
          player.invulnTimer = 0.85;
          ctx.audio.playDamage();
          this.floatingTexts.push({
            x: player.x,
            y: player.y - 20,
            text: scaleMod.isWalled ? `⚠格差×10 -${AA.DATA.formatMol(dmg)}` : `-${AA.DATA.formatMol(dmg)}`,
            color: '#fb7185',
            life: 0.9,
          });
          if (player.hp <= 1) {
            // 細胞質の村へ安全帰還
            player.areaId = 'CYTOPLASM';
            player.x = 7.5 * AA.WORLD.TILE;
            player.y = 11.5 * AA.WORLD.TILE;
            player.hp = stats.maxHp;
            player.atp = stats.maxAtp;
            player.trail = [];
            this.spawnMobsForArea(ctx);
            ctx.toast('HPが限界に！ATPの精霊の力で細胞質の村へ帰還した！', 'rose');
            return;
          }
        }
      }
    },

    updateDrops(ctx, dt) {
      const player = ctx.player;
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
        if (dist < 110) {
          const pull = 280 * dt;
          d.x += (dx / (dist || 1)) * pull;
          d.y += (dy / (dist || 1)) * pull;
        }

        if (dist < 18) {
          player.atoms[d.symbol] = (player.atoms[d.symbol] || 0) + d.amount;
          ctx.audio.playAtomPickup();
          this.floatingTexts.push({
            x: player.x,
            y: player.y - 18,
            text: `+${d.amount} ${d.symbol}`,
            color: d.color,
            life: 0.7,
          });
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

      ctx.audio.playLevelUp();
      this.openDialogue(ctx, obj.name, '探索ポイント', [obj.text]);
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
            'それと上位の単位ランク（nmol・μmol・mmol）の敵には【単位の壁（与ダメ1/100・被ダメ10倍）】がある。\nレシピ達成と進化で自分の桁を上げてから次の章へ挑むのじゃ！（H / Tab キーで画面UIを隠して景色も見られるぞ）',
          ], ['amino_acid', 'peptide_bond', 'ribosome', 'mol_unit']);
          break;

        case 'atp_heal':
          p.hp = stats.maxHp;
          p.atp = stats.maxAtp;
          ctx.audio.playHeal();
          this.openDialogue(ctx, npc.name, npc.role, [
            'きらり〜ん✨ 生命のエネルギー通貨「ATP」をチャージして、HP（構造安定度）も全回復してあげたよ！',
            'ATPはRPGでいう「MP」のこと。ダッシュ（Shift）やバトルのスキルで使うから、減ったらまた私に話しかけてね！',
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
            if (!p.ownedCoenzymes.includes('FAD')) p.ownedCoenzymes.push('FAD');
            p.items.BUFFER_SOLUTION = (p.items.BUFFER_SOLUTION || 0) + 2;
            ctx.audio.playLevelUp();
            this.openDialogue(ctx, npc.name, npc.role, [
              'おおっ！S（硫黄）原子を5個以上も集めてきたのか！最高にアツいぜ！',
              'お礼にレア補酵素『FAD』と『安定化バッファー×2』をやるぜ！\nS原子はシステイン合成にも使えるからそのまま持ってていいぞ！',
            ], ['secondary_structure', 'coenzyme_holo']);
          } else {
            if (qState === 'not_started') {
              p.quests.sulfur_hunt = 'active';
              ctx.toast('サブクエスト受注：硫黄集め', 'gold');
            }
            this.openDialogue(ctx, npc.name, npc.role, [
              'よぉ！俺はヘリックス兄貴！「αヘリックス」ってのはRPGでいう攻撃特化ジョブだぜ！\n残基数5以上でメニューの「構造進化」から変身できる！',
              '【サブクエスト：硫黄集め】\nS（硫黄）原子を5個以上集めて俺に見せてくれ！（消費はしないぜ）\n東のフィールドの敵や南の結晶だまりにあるぞ！報酬は超レア補酵素『FAD』だ！',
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
            ctx.audio.playLevelUp();
            this.openDialogue(ctx, npc.name, npc.role, [
              'まあ！あの子を無事に送り届けてくれたのね！本当にありがとう！',
              'お礼にアミノ酸の材料（C×8, H×10, O×6, N×4）と『ATPカプセル×2』を受け取ってね！',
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
          // エンドコンテンツ①：フォールディング（三次構造化）解放
          const newlyUnlocked = !p.flags.folding_unlocked;
          if (newlyUnlocked) {
            p.flags.folding_unlocked = true;
            ctx.audio.playLevelUp();
            ctx.toast('✨ エンドコンテンツ解放：フォールディング（三次構造化）！', 'gold');
          }

          const qh = p.quests.coenzyme_hunter;
          const shards = p.questItems.coenzyme_shard || 0;
          if (qh !== 'completed' && shards >= 2) {
            p.quests.coenzyme_hunter = 'completed';
            if (!p.ownedCoenzymes.includes('NAD_PLUS')) p.ownedCoenzymes.push('NAD_PLUS');
            p.items.CATALYST_BOOST = (p.items.CATALYST_BOOST || 0) + 2;
            ctx.audio.playLevelUp();
            this.openDialogue(ctx, npc.name, npc.role, [
              'おお、『補酵素の欠片』を2つ集めてきたな！見事な探索力じゃ！',
              '約束通り、毎ターンATPを大量回復してくれる伝説の補酵素『NAD⁺』と『触媒オーバードライブ×2』を授けよう！',
            ], ['chaperone_folding', 'coenzyme_holo']);
          } else {
            if (qh === 'not_started') {
              p.quests.coenzyme_hunter = 'active';
              ctx.toast('サブクエスト受注：補酵素ハンター', 'gold');
            }
            this.openDialogue(ctx, npc.name, npc.role, [
              'よくぞ『シャペロンの神殿』へ参った！わしは立体構造の介添人・シャペロン師匠じゃ。',
              'そなたに【フォールディング（三次構造化）】の秘儀を解放しよう！\nメニューの「構造進化」から実行すれば、長い鎖を立体的に折り畳み、HPが一気に μmol 帯へ覚醒するぞ！（残基数6以上推奨）',
              `【サブクエスト：補酵素ハンター】（現在 ${shards}/2 個）\n粗面小胞体とゴルジ体の試薬棚にある『補酵素の欠片』を2個集めてくれば、超強力な補酵素『NAD⁺』を授けよう！`,
            ], ['chaperone_folding', 'coenzyme_holo']);
          }
          break;
        }

        case 'holo_sage':
          this.openDialogue(ctx, npc.name, npc.role, [
            'ここが最終エリア『活性中心の深淵』じゃ。目の前のラスボス『不可逆的阻害剤 Ω』は mmol 級の強敵！',
            '必ずメニューの「構造進化」で【フォールディング】し、さらに「補酵素装備」でヘム鉄・NAD⁺・FAD・亜鉛イオン（このエリア北の鉱脈にあるぞ！）を装備して【ホロ酵素】へ覚醒せよ！',
            'ラスボスが「共有結合ロック」の予兆を出したら、迷わず『アンチアビリティ → 競合阻害』で打ち消すのじゃ！勝利を祈っておる！',
          ], ['coenzyme_holo', 'competitive_inhibition']);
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
      g.translate(-Math.round(camX), -Math.round(camY));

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
            else g.fillStyle = (tx + ty) % 2 === 0 ? area.palette.floor : area.palette.floorAccent;

            g.fillRect(px, py, TILE, TILE);

            // 有機的な細胞グリッド模様
            if (val === 0 && (tx * 7 + ty * 13) % 11 === 0) {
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

      // 6. 雑魚敵描画
      for (const mob of this.mobs) {
        if (!mob.alive) continue;
        g.save();
        g.fillStyle = mob.hitFlash > 0 ? '#ffffff' : mob.color;
        g.shadowColor = mob.color;
        g.shadowBlur = 10;
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + this.time * 2.2;
          const r = i % 2 === 0 ? 15 : 10;
          const px = mob.x + Math.cos(a) * r;
          const py = mob.y + Math.sin(a) * r;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();

        // ミニHPバー＆頭上レベル表示（Lv.XX）
        g.shadowBlur = 0;
        const hpRatio = Math.max(0, mob.hp / mob.maxHp);
        g.fillStyle = 'rgba(0,0,0,0.65)';
        g.fillRect(mob.x - 18, mob.y - 24, 36, 5);
        g.fillStyle = '#fb7185';
        g.fillRect(mob.x - 18, mob.y - 24, 36 * hpRatio, 5);

        const mobLv = mob.level || 1;
        const lvGap = Math.abs((player.level || 1) - mobLv);
        const mobUnitRank = AA.DATA.getUnitRank(mob.maxHp);
        const playerUnitRank = AA.DATA.getUnitRank(AA.DATA.computePlayerStats(player).maxHp);
        let lvColor = '#e2faf5';
        if (mobUnitRank > playerUnitRank) lvColor = '#fb7185';
        else if (lvGap >= 10) lvColor = '#94a3b8';
        else if (mobLv > (player.level || 1) + 4) lvColor = '#fde047';

        g.font = 'bold 10.5px monospace';
        g.textAlign = 'center';
        g.fillStyle = 'rgba(2, 10, 16, 0.72)';
        g.fillRect(mob.x - 21, mob.y - 38, 42, 12);
        g.fillStyle = lvColor;
        g.fillText(`Lv.${mobLv}`, mob.x, mob.y - 29);
        g.restore();
      }

      // 7. ドロップ原子粒子描画
      for (const d of this.drops) {
        const bob = Math.sin(this.time * 6 + d.x) * 2.5;
        g.save();
        g.shadowColor = d.color;
        g.shadowBlur = 10;
        g.fillStyle = d.color;
        g.beginPath();
        g.arc(d.x, d.y + bob, 7.5, 0, Math.PI * 2);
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
    },

    handleKeyDown(ctx, e) {
      this.keys[e.code] = true;

      if (this.dialogue) {
        if (e.code === 'Enter' || e.code === 'KeyZ' || e.code === 'Space') {
          e.preventDefault();
          this.advanceDialogue(ctx);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerFieldAttack(ctx);
      } else if (e.code === 'Enter' || e.code === 'KeyZ') {
        e.preventDefault();
        this.interactNearby(ctx);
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
