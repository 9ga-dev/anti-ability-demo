/**
 * BOSS_BATTLE 状態（ボス・強敵専用のクラシックなターン制コマンドバトル）
 *
 * - コマンド:
 *   1. こうげき（共有結合アタック）
 *   2. スキル（分子間力・化学反応：連結アミノ酸で解放）
 *   3. アンチアビリティ（競合阻害／再フォールディング）
 *   4. アイテム（ATPカプセル・安定化バッファー・触媒オーバードライブ・撤退）
 * - ボスのギミック:
 *   予兆付きで「変性（アンチアビリティ）」を放つ。
 *   プレイヤーは「競合阻害」で予兆を打ち消して反撃、または「ジスルフィドシールド」「再フォールディング」で対抗！
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const BossBattleState = {
    enter(ctx, payload) {
      // ボス戦突入時にフィールド専用UI（ミニマップ・全体マップ・ホットバー・ツールチップ）を確実に非表示化
      ctx.worldMapOpen = false;
      const hideIds = ['world-map-overlay', 'minimap-box', 'hotbar', 'hotbar-tooltip', 'action-chat-log'];
      for (const id of hideIds) {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
      }

      const bossData = AA.DATA.BOSSES[payload.bossId];
      this.time = 0;
      this.boss = {
        ...bossData,
        hp: bossData.maxHp,
        maxDomain: bossData.maxDomain || 120,
        domainHp: bossData.maxDomain || 120,
        domainCutRatio: bossData.domainCutRatio || 0.5,
        domainHardness: bossData.domainHardness || 1.0,
        phase: 1,
        enraged: false,
        omegaCountdown: 0,
        omegaStormToggle: false,
        omegaLockCooldown: 0,
        breakTurns: 0,
        breakJustTriggered: false,
        hitFlash: 0,
        telegraphing: false,
        stunnedTurns: 0,
        atkDebuffTurns: 0,
      };
      this.turn = 1;
      this.phase = 'PLAYER_INPUT'; // PLAYER_INPUT | ANIMATING | FINISHED
      this.subMenu = null;         // null | 'SKILL' | 'ANTI' | 'ITEM'
      this.selectedIndex = 0;
      this.subIndex = 0;
      this.effects = [];
      this.shakeTimer = 0;
      this.logs = [];

      const stats = AA.DATA.computePlayerStats(ctx.player);
      const rawScaleMod = AA.DATA.getUnitScaleModifiers(stats.maxHp, bossData.maxHp, bossData.recommendedUnitRank);
      const scaleMod = bossData.noUnitWall
        ? { ...rawScaleMod, isWalled: false, dmgOutMult: 1.0, dmgInMult: 1.0 }
        : rawScaleMod;
      this.unitWallAdvice = scaleMod.isWalled
        ? AA.DATA.getUnitWallAdvice(ctx.player, bossData.maxHp, bossData.recommendedUnitRank)
        : '';
      const lvGapMod = AA.DATA.getBossLevelGapModifiers(ctx.player.level || 1, bossData.recommendedLv || 1);

      // バトル中の一時バフ・デバフ（変性状態）
      this.buffs = {
        defShieldTurns: stats.autoBarrier ? 2 : 0, // EFハンド＋Ca2+ で開幕自動バリア
        guardActive: false,    // 防御（共有結合ガード：次ターン被ダメ55%減＆H結合断裂半減）
        regenTurns: 0,         // インスリン持続再生
        chargeReady: false,    // 疎水コア圧縮（次攻撃2.2倍）
        atkBoostTurns: 0,      // 触媒オーバードライブ
        denaturedTurns: 0,     // 変性（攻防ダウン）
        skillSealedTurns: 0,   // スキル封印
      };

      ctx.audio.playBossAlert();
      ctx.unlockGlossary('denaturation');
      ctx.unlockGlossary('competitive_inhibition');

      this.addLog(bossData.introText, 'warn');
      this.addLog(
        `🛡 外殻制御ドメイン展開中（被ダメ${Math.round(this.boss.domainCutRatio * 100)}%カット）｜弱点：${bossData.weaknessLabel || '競合阻害'}`,
        'info'
      );
      if (scaleMod.isWalled) {
        this.addLog(
          `🧱 警告【単位の壁】現在 ${scaleMod.playerUnit} 帯 vs ボス ${scaleMod.enemyUnit} 帯！与ダメ95%カット(1/20)・被ダメ5倍！`,
          'warn'
        );
        this.addLog(this.unitWallAdvice, 'warn');
      }
      if (lvGapMod.penalized) {
        this.addLog(
          `⚠ 警告【格上ボス補正】推奨Lv.${bossData.recommendedLv} に対し Lv差${lvGapMod.gap}！与ダメ-${Math.round((1 - lvGapMod.dmgOutMult) * 100)}%・被ダメ+${Math.round((lvGapMod.dmgInMult - 1) * 100)}%！`,
          'warn'
        );
      }
      if (stats.autoBarrier) {
        this.addLog('✨ EFハンド＋Ca²⁺共鳴：自動防御バリアが展開された！', 'good');
      }
      if (stats.statusReduce50) {
        this.addLog('✨ GFP 緑色蛍光：状態異常確率＆変性ダメージを50%軽減！', 'good');
      }
      this.addLog('コマンドを選択しよう！（矢印/WASD＋Enter、またはクリック）', 'info');
      this.renderCommandUI(ctx);
      ctx.syncHud();
    },

    exit() {
      this.subMenu = null;
      document.getElementById('battle-telegraph').classList.add('hidden');
      document.getElementById('battle-subcommands').classList.add('hidden');
      document.getElementById('battle-commands').classList.remove('hidden');
    },

    addLog(text, cls = '') {
      this.logs.push({ text, cls });
      if (this.logs.length > 24) this.logs.shift();
      const box = document.getElementById('battle-log');
      if (!box) return;
      box.innerHTML = this.logs
        .map((l) => `<div class="battle-log-entry ${l.cls}">${this.escapeHtml(l.text)}</div>`)
        .join('');
      box.scrollTop = box.scrollHeight;
    },

    escapeHtml(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    updateTelegraphBanner(ctx) {
      const banner = document.getElementById('battle-telegraph');
      if (!banner) return;
      const st = ctx ? AA.DATA.computePlayerStats(ctx.player) : null;
      if (this.boss.omegaCountdown > 0) {
        banner.textContent = `☢ 警告【フェーズ2 発狂／あと${this.boss.omegaCountdown}ターン】即死級大技『不可逆・共有結合崩壊（最大HP85%＋H結合40%断裂）』詠唱中！ドメイン破壊で強制キャンセル／未破壊時は「共有結合ガード」必須！`;
        banner.classList.remove('hidden');
      } else if (this.boss.telegraphing) {
        banner.textContent = `⚠ 予兆：${this.boss.antiTelegraph}`;
        banner.classList.remove('hidden');
      } else if (this.unitWallAdvice) {
        banner.textContent = this.unitWallAdvice;
        banner.classList.remove('hidden');
      } else if (this.buffs.denaturedTurns > 0 || this.buffs.skillSealedTurns > 0) {
        banner.textContent = `⚡ 変性デバフ発生中！（アンチアビリティ → 再フォールディングで修復可能）`;
        banner.classList.remove('hidden');
      } else if (st && st.hBondCritical) {
        banner.textContent = `💥 水素結合40%未満(${st.currentHBonds}/${st.maxHBonds})：攻防-50%＆レシピ効果半減！（分子シャペロン／再フォールディングで修復）`;
        banner.classList.remove('hidden');
      } else if (st && st.hBondUnstable) {
        banner.textContent = `⚠ 水素結合70%未満(${st.currentHBonds}/${st.maxHBonds})：攻防-20%低下中！（修復推奨）`;
        banner.classList.remove('hidden');
      } else if (st && st.phStatus.slipDamageRatio > 0) {
        banner.textContent = `☣ 環境pH崩壊(pH ${st.phStatus.ph.toFixed(1)})：毎ターン5%変性スリップ＆ATP消費1.5倍！（pH緩衝液で中和）`;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    },

    renderCommandUI(ctx, showFocusRing = false) {
      this.updateTelegraphBanner(ctx);
      const cmdGrid = document.getElementById('battle-commands');
      const subList = document.getElementById('battle-subcommands');
      const disabled = this.phase !== 'PLAYER_INPUT';

      if (!this.subMenu) {
        subList.classList.add('hidden');
        cmdGrid.classList.remove('hidden');

        const mainCmds = [
          {
            id: 'ATTACK',
            name: '⚔ こうげき',
            desc: '共有結合アタック（残基数に比例）',
            cls: '',
          },
          {
            id: 'SKILL',
            name: '🧪 スキル',
            desc: this.buffs.skillSealedTurns > 0 ? '※ 変性により封印中！' : '分子間力・化学反応',
            cls: '',
            blocked: this.buffs.skillSealedTurns > 0,
            lockReason: this.buffs.skillSealedTurns > 0 ? '変性デバフによりスキル封印中（再フォールディングで解除）' : '',
          },
          {
            id: 'ANTI',
            name: '🛡 アンチアビリティ',
            desc: '競合阻害 / 共有結合ガード / 再フォールディング',
            cls: 'anti',
          },
          {
            id: 'ITEM',
            name: '💊 アイテム / 撤退',
            desc: 'ATP回復・バッファー・一時撤退',
            cls: '',
          },
        ];

        cmdGrid.innerHTML = mainCmds
          .map(
            (c, idx) => `
          <button class="cmd-btn ${c.cls} ${idx === this.selectedIndex ? 'selected' : ''}"
                  data-idx="${idx}" ${c.lockReason ? `data-lock-reason="${c.lockReason}"` : ''} ${disabled || c.blocked ? 'disabled' : ''}>
            <span class="cmd-name">${c.name}</span>
            <span class="cmd-desc">${c.desc}</span>
          </button>`
          )
          .join('');

        cmdGrid.querySelectorAll('.cmd-btn').forEach((btn) => {
          btn.onclick = () => {
            if (this.phase !== 'PLAYER_INPUT') return;
            const idx = Number(btn.dataset.idx);
            this.selectedIndex = idx;
            this.executeMainChoice(ctx, mainCmds[idx].id);
          };
        });

        if (AA.UIFX) {
          const sel = cmdGrid.querySelector('.cmd-btn.selected');
          if (showFocusRing && sel && !disabled) AA.UIFX.focusRingTo(sel);
          else if (disabled) AA.UIFX.hideFocusRing();
        }
      } else {
        cmdGrid.classList.add('hidden');
        subList.classList.remove('hidden');

        const options = this.getSubOptions(ctx);
        if (this.subIndex >= options.length) this.subIndex = 0;

        subList.innerHTML = options
          .map(
            (opt, idx) => `
          <button class="sub-cmd-btn ${idx === this.subIndex ? 'selected' : ''}"
                  data-sub="${idx}" ${opt.lockReason ? `data-lock-reason="${opt.lockReason}"` : ''} ${disabled || opt.disabled ? 'disabled' : ''}>
            <span><strong>${opt.label}</strong> <small style="color:#94c7c1">${opt.desc}</small></span>
            <span class="sub-cost">${opt.cost || ''}</span>
          </button>`
          )
          .join('');

        subList.querySelectorAll('.sub-cmd-btn').forEach((btn) => {
          const idx = Number(btn.dataset.sub);
          const opt = options[idx];
          if (!opt) return;
          if (opt.holdToConfirm && AA.UIFX) {
            AA.UIFX.bindHoldButton(btn, {
              durationMs: 1000,
              onComplete: () => {
                if (this.phase === 'PLAYER_INPUT' && !opt.disabled) opt.run();
              },
            });
          } else {
            btn.onclick = () => {
              if (this.phase !== 'PLAYER_INPUT') return;
              if (opt.disabled) return;
              opt.run();
            };
          }
        });

        if (AA.UIFX) {
          const sel = subList.querySelector('.sub-cmd-btn.selected');
          if (showFocusRing && sel && !disabled) AA.UIFX.focusRingTo(sel);
          else if (disabled) AA.UIFX.hideFocusRing();
        }
      }
    },

    getSubOptions(ctx) {
      const p = ctx.player;
      const options = [];

      if (this.subMenu === 'SKILL') {
        const skills = AA.DATA.getUnlockedSkills(p);
        if (skills.length === 0) {
          options.push({
            label: '未解放（リボソーム合成でCys/His/Leu/Glu/Trpを連結）',
            desc: '',
            cost: '',
            disabled: true,
            run: () => {},
          });
        } else {
          const phMult = AA.DATA.evaluatePhStatus(p.envPh).atpCostMult;
          for (const sk of skills) {
            const effCost = Math.round(sk.atpCost * phMult);
            const enough = p.atp >= effCost;
            options.push({
              label: sk.name,
              desc: sk.desc,
              cost: phMult > 1 ? `ATP ${effCost}(pH↑)` : `ATP ${effCost}`,
              disabled: !enough,
              lockReason: !enough ? `ATP不足（必要 ${effCost} / 現在 ${Math.floor(p.atp)}）` : '',
              run: () => this.performPlayerAction(ctx, { type: 'SKILL', skill: { ...sk, effAtpCost: effCost } }),
            });
          }
        }
      } else if (this.subMenu === 'ANTI') {
        const phMult = AA.DATA.evaluatePhStatus(p.envPh).atpCostMult;
        const ciCost = Math.round(10 * phMult);
        const refoldCost = Math.round(8 * phMult);
        options.push({
          label: '🛡 共有結合ガード（防御）',
          desc: this.boss.omegaCountdown === 1 || this.boss.telegraphing
            ? '★ 緊急推奨！次ターン被ダメ55%軽減（大技85%→38%）＆H結合断裂半減＆ATP+8'
            : '次ターンの被ダメ55%軽減・H結合断裂半減＆スキル封印無効＆ATP+8回復',
          cost: 'ATP 0 (+8)',
          disabled: false,
          run: () => this.performPlayerAction(ctx, { type: 'COVALENT_GUARD' }),
        });
        options.push({
          label: '競合阻害（カウンター）',
          desc: this.boss.telegraphing
            ? '★ 予兆を打ち消し1ターン行動不能＋反撃！'
            : 'ボスの強化を牽制＆制御ドメイン削り（予兆時に絶大）',
          cost: phMult > 1 ? `ATP ${ciCost}(pH↑)` : `ATP ${ciCost}`,
          disabled: p.atp < ciCost,
          lockReason: p.atp < ciCost ? `ATP不足（必要 ${ciCost} / 現在 ${Math.floor(p.atp)}）` : '',
          run: () => this.performPlayerAction(ctx, { type: 'COMPETITIVE_INHIBITION', effAtpCost: ciCost }),
        });
        options.push({
          label: '再フォールディング（構造修復）',
          desc: '変性・スキル封印を完全修復＋H結合4本修復＋HP40%回復',
          cost: phMult > 1 ? `ATP ${refoldCost}(pH↑)` : `ATP ${refoldCost}`,
          disabled: p.atp < refoldCost,
          lockReason: p.atp < refoldCost ? `ATP不足（必要 ${refoldCost} / 現在 ${Math.floor(p.atp)}）` : '',
          run: () => this.performPlayerAction(ctx, { type: 'REFOLD', effAtpCost: refoldCost }),
        });
      } else if (this.subMenu === 'ITEM') {
        for (const item of Object.values(AA.DATA.ITEMS)) {
          const count = p.items[item.id] || 0;
          options.push({
            label: item.name,
            desc: item.desc,
            cost: `残 ${count}`,
            disabled: count <= 0,
            lockReason: count <= 0 ? `${item.name} の所持数が 0 です` : '',
            run: () => this.performPlayerAction(ctx, { type: 'ITEM', item }),
          });
        }
        options.push({
          label: '一時撤退（1秒長押しで安全地帯へ）',
          desc: '誤操作防止：長押しゲージ満了で撤退',
          cost: '1秒長押し',
          disabled: false,
          holdToConfirm: true,
          run: () => this.fleeBattle(ctx),
        });
      }

      options.push({
        label: '◀ もどる',
        desc: '',
        cost: 'Esc',
        disabled: false,
        run: () => {
          ctx.audio.playCancel();
          this.subMenu = null;
          this.renderCommandUI(ctx);
        },
      });
      return options;
    },

    executeMainChoice(ctx, id) {
      ctx.audio.playConfirm();
      if (id === 'ATTACK') {
        this.performPlayerAction(ctx, { type: 'ATTACK' });
      } else {
        this.subMenu = id;
        this.subIndex = 0;
        this.renderCommandUI(ctx);
      }
    },

    performPlayerAction(ctx, action) {
      this.phase = 'ANIMATING';
      this.subMenu = null;
      this.renderCommandUI(ctx);

      const p = ctx.player;
      const stats = AA.DATA.computePlayerStats(p);
      const { formatMol } = AA.DATA;

      let atkMult = 1.0;
      if (this.buffs.denaturedTurns > 0) atkMult *= 0.72;
      if (this.buffs.atkBoostTurns > 0) atkMult *= 1.5;
      if (this.buffs.chargeReady && (action.type === 'ATTACK' || action.type === 'SKILL')) {
        atkMult *= 2.2;
        this.buffs.chargeReady = false;
      }

      // 補酵素・レシピの会心＆単位スケール補正＆格上ボスレベル補正＆ドメインブレイク補正
      const activeCo = AA.DATA.isCoenzymeUnlocked(p) ? (p.equippedCoenzymes || []) : [];
      const hasFAD = activeCo.includes('FAD');
      const hasNAD = activeCo.includes('NAD_PLUS');
      const hasZinc = activeCo.includes('ZINC_ION');
      const rawScaleMod = AA.DATA.getUnitScaleModifiers(stats.maxHp, this.boss.maxHp, this.boss.recommendedUnitRank);
      const scaleMod = this.boss.noUnitWall
        ? { ...rawScaleMod, isWalled: false, dmgOutMult: 1.0, dmgInMult: 1.0 }
        : rawScaleMod;
      const lvGapMod = AA.DATA.getBossLevelGapModifiers(p.level || 1, this.boss.recommendedLv || 1);
      const domainCut = this.boss.domainCutRatio || 0.5;
      const domainDamageMult = this.boss.breakTurns > 0 ? 2.0 : this.boss.domainHp > 0 ? (1 - domainCut) : 1.0;

      const critChance = Math.min(0.75, stats.critBonus + (hasFAD ? 0.22 : 0));
      const isCrit = Math.random() < critChance;
      const critMult = isCrit ? 1.28 : 1.0;

      const calcDamage = (power = 1.0, pierce = false, forceCrit = false) => {
        const cMult = forceCrit ? 1.3 : critMult;
        const raw = stats.atk * power * atkMult * cMult * (0.94 + Math.random() * 0.12);
        const mitigation = pierce ? 0 : this.boss.def * 0.4;
        const baseDmg = Math.max(Math.round(stats.atk * 0.25), Math.round(raw - mitigation));
        return Math.max(1, Math.round(baseDmg * scaleMod.dmgOutMult * lvGapMod.dmgOutMult * domainDamageMult));
      };

      // 制御ドメイン破壊計算：通常ボス2〜3T、Stage7ボス3T、ラスボスΩ 3〜4T（フェーズ2 60%外殻は制限酵素2Tで詠唱キャンセル可）
      const applyDomainHit = (baseRatio, trait = null) => {
        if (this.boss.domainHp <= 0) return;
        const weakBonus =
          trait === 'restriction' || trait === 'anti' || (trait && trait === this.boss.weakness)
            ? 1.55
            : 1.0;
        const relPower = Math.max(0.82, Math.min(1.15, (stats.atk * 11.5) / Math.max(1, this.boss.maxHp)));
        const hardness = this.boss.domainHardness || 1.0;
        const dHit = Math.max(
          1,
          Math.round(((this.boss.maxDomain * baseRatio * weakBonus * relPower) / hardness) * scaleMod.dmgOutMult * lvGapMod.dmgOutMult)
        );
        this.boss.domainHp = Math.max(0, this.boss.domainHp - dHit);
        if (this.boss.domainHp === 0) {
          this.boss.breakTurns = 2;
          this.boss.breakJustTriggered = true;
          this.boss.stunnedTurns = Math.max(this.boss.stunnedTurns, 2);
          this.boss.telegraphing = false;
          ctx.audio.playLevelUp();
          this.shakeTimer = 0.45;
          if (this.boss.omegaCountdown > 0) {
            this.boss.omegaCountdown = 0;
            this.boss.omegaLockCooldown = 3;
            this.spawnEffect(640, 145, '#00f5d4', '⚡ 大技詠唱キャンセル!! 2.0x!');
            this.addLog('💥 制御ドメイン完全粉砕！『不可逆・共有結合崩壊』の即死級詠唱を強制キャンセルし、活性中心が露出した！（2ターン行動不能＆与ダメ2.0倍！）', 'good');
          } else {
            this.spawnEffect(640, 155, '#fde047', '💥 DOMAIN BREAK! 2.0x!');
            this.addLog('💥 ドメインブレイク！ボスの外殻が弾け飛び、活性中心が露出した！（2ターン行動不能＆与ダメ2.0倍！）', 'good');
          }
        }
      };

      if (action.type === 'ATTACK') {
        const chainScale = 1 + Math.min(p.chain.length, 16) * 0.008;
        applyDomainHit(0.16, null);
        const dmg = calcDamage(chainScale, false);
        this.dealBossDamage(ctx, dmg, isCrit ? '★会心！' : '');
        this.addLog(
          `共有結合アタック！（残基数${p.chain.length}）${this.boss.name} に ${formatMol(dmg)} のダメージ！${isCrit ? '（会心！）' : ''}`,
          'good'
        );
      } else if (action.type === 'SKILL') {
        const sk = action.skill;
        p.atp = Math.max(0, p.atp - (sk.effAtpCost || sk.atpCost));
        const skillBoost = hasNAD ? 1.12 : 1.0;

        if (sk.type === 'buff_def') {
          this.buffs.defShieldTurns = 3;
          ctx.audio.playRefold();
          this.spawnEffect(240, 320, '#facc15', 'S-S SHIELD!');
          this.addLog(`「${sk.name}」発動！ジスルフィド結合が3ターン構造を鉄壁に守る！`, 'good');
        } else if (sk.type === 'charge') {
          this.buffs.chargeReady = true;
          const heal = Math.round(stats.maxHp * 0.18);
          p.hp = Math.min(stats.maxHp, p.hp + heal);
          ctx.audio.playHeal();
          this.spawnEffect(240, 320, '#fb923c', 'CORE CHARGE!');
          this.addLog(`「${sk.name}」発動！次の攻撃威力が2.2倍になり、HPが ${formatMol(heal)} 回復！`, 'good');
        } else if (sk.type === 'heal') {
          const heal = Math.round(stats.maxHp * sk.healRatio);
          p.hp = Math.min(stats.maxHp, p.hp + heal);
          ctx.audio.playHeal();
          this.spawnEffect(240, 320, '#34d399', `+${formatMol(heal)}`);
          this.addLog(`「${sk.name}」発動！構造が安定し HPが ${formatMol(heal)} 回復！`, 'good');
        } else if (sk.type === 'regen_heal') {
          const heal = Math.round(stats.maxHp * sk.healRatio);
          p.hp = Math.min(stats.maxHp, p.hp + heal);
          this.buffs.regenTurns = 3;
          ctx.audio.playHeal();
          this.spawnEffect(240, 320, '#6ee7b7', 'INSULIN REGEN!');
          this.addLog(`「${sk.name}」発動！HP+${formatMol(heal)}＆3ターン毎ターンHP20%持続再生！`, 'good');
        } else if (sk.type === 'light_burst') {
          applyDomainHit(0.29, sk.trait);
          const dmg = calcDamage(1.45 * skillBoost, true, true);
          ctx.audio.playRefold();
          this.dealBossDamage(ctx, dmg, '✨光必中!');
          this.addLog(`✨ ルシフェラーゼ「${sk.name}」！生物発光の必中会心で ${formatMol(dmg)} の大ダメージ！`, 'good');
        } else if (sk.type === 'cleave_dispel') {
          applyDomainHit(0.34, 'restriction');
          const dmg = calcDamage(1.85 * skillBoost, true);
          let extraMsg = '';
          if (this.boss.telegraphing) {
            this.boss.telegraphing = false;
            this.boss.stunnedTurns = Math.max(this.boss.stunnedTurns, 1);
            extraMsg = 'さらに敵の予兆・強化を完全に断ち切った！';
          }
          ctx.audio.playRefold();
          this.dealBossDamage(ctx, dmg, 'GAATTC切断!');
          this.addLog(`✂ EcoRI「${sk.name}」！防御を完全切断し ${formatMol(dmg)} の超ダメージ！${extraMsg}`, 'good');
        } else if (sk.type === 'debuff_multi') {
          applyDomainHit(0.3, 'restriction');
          let total = 0;
          for (let h = 0; h < sk.hits; h++) {
            total += calcDamage(0.8 * skillBoost, true);
          }
          this.boss.atkDebuffTurns = 2;
          this.dealBossDamage(ctx, total, '粘着末端2連!');
          this.addLog(`✂ 「${sk.name}」発動！2連貫通で ${formatMol(total)} ダメージ＆2ターン敵攻撃力30%ダウン！`, 'good');
        } else if (sk.type === 'multi') {
          applyDomainHit(0.29, sk.trait);
          let total = 0;
          for (let h = 0; h < sk.hits; h++) {
            total += calcDamage(0.55 * skillBoost, false);
          }
          this.dealBossDamage(ctx, total, `${sk.hits}HIT!`);
          this.addLog(`「${sk.name}」発動！${sk.hits}連撃で合計 ${formatMol(total)} の大ダメージ！`, 'good');
        } else {
          applyDomainHit(0.26, sk.trait);
          const skillPower = sk.id === 'SERINE_NUCLEOPHILE' ? 1.55 : 1.4;
          const dmg = calcDamage(skillPower * skillBoost, Boolean(sk.pierce));
          this.dealBossDamage(ctx, dmg, sk.pierce ? '防御貫通!' : '');
          this.addLog(`「${sk.name}」発動！化学反応で ${formatMol(dmg)} のダメージ！`, 'good');
        }
      } else if (action.type === 'COVALENT_GUARD') {
        this.buffs.guardActive = true;
        p.atp = Math.min(stats.maxAtp, p.atp + 8);
        ctx.audio.playRefold();
        this.spawnEffect(240, 320, '#38bdf8', '🛡 共有結合ガード!');
        this.addLog('🛡 共有結合ガードを展開！次ターンの被ダメージ55%軽減・H結合断裂半減＆ATP+8回復！', 'good');
      } else if (action.type === 'COMPETITIVE_INHIBITION') {
        p.atp = Math.max(0, p.atp - (action.effAtpCost || 10));
        applyDomainHit(0.26, 'anti');
        if (this.boss.telegraphing) {
          this.boss.telegraphing = false;
          this.boss.stunnedTurns = Math.max(this.boss.stunnedTurns, 1);
          const counterPower = hasZinc ? 1.75 : 1.5;
          const dmg = calcDamage(counterPower, true);
          ctx.audio.playRefold();
          this.dealBossDamage(ctx, dmg, '競合阻害成功!');
          this.addLog(
            `⚡ 競合阻害が完璧に決まった！ボスの「${this.boss.antiName}」を完全に打ち消し、${formatMol(dmg)} のカウンターダメージ！`,
            'good'
          );
        } else {
          const dmg = calcDamage(0.85, true);
          ctx.audio.playAttack();
          this.dealBossDamage(ctx, dmg, 'ドメイン阻害');
          this.addLog(`競合阻害でボスの制御ドメインを大きく削り、${formatMol(dmg)} のダメージ！`, 'info');
        }
      } else if (action.type === 'REFOLD') {
        p.atp = Math.max(0, p.atp - (action.effAtpCost || 8));
        this.buffs.denaturedTurns = 0;
        this.buffs.skillSealedTurns = 0;
        const maxH = AA.DATA.computeMaxHBonds(p);
        p.hBonds = Math.min(maxH, (Number.isFinite(p.hBonds) ? p.hBonds : maxH) + 4);
        const healRatio = hasZinc ? 0.5 : 0.4;
        const heal = Math.round(stats.maxHp * healRatio);
        p.hp = Math.min(stats.maxHp, p.hp + heal);
        ctx.audio.playRefold();
        this.spawnEffect(240, 320, '#00f5d4', 'REFOLDED!');
        this.addLog(`✨ 再フォールディング完了！変性・封印を修復し水素結合も回復(${p.hBonds}/${maxH})、HP+${formatMol(heal)}！`, 'good');
      } else if (action.type === 'ITEM') {
        const it = action.item;
        p.items[it.id] = Math.max(0, (p.items[it.id] || 0) - 1);
        ctx.audio.playHeal();
        if (it.id === 'ATP_CAPSULE') {
          p.atp = stats.maxAtp;
          this.spawnEffect(240, 320, '#38bdf8', 'ATP FULL!');
          this.addLog('ATPカプセルを使用！MP(ATP)が全回復した！', 'good');
        } else if (it.id === 'MOLECULAR_CHAPERONE') {
          const maxH = AA.DATA.computeMaxHBonds(p);
          p.hBonds = Math.min(maxH, (Number.isFinite(p.hBonds) ? p.hBonds : maxH) + 4);
          const heal = Math.round(stats.maxHp * 0.45);
          p.hp = Math.min(stats.maxHp, p.hp + heal);
          this.buffs.denaturedTurns = 0;
          this.buffs.skillSealedTurns = 0;
          this.buffs.defShieldTurns = Math.max(this.buffs.defShieldTurns, 2);
          this.spawnEffect(240, 320, '#fde047', 'CHAPERONE!');
          this.addLog(`分子シャペロンを使用！水素結合を4本修復(${p.hBonds}/${maxH})・変性解除・HP+${formatMol(heal)}・2ターン防御バリア展開！`, 'good');
        } else if (it.id === 'PH_BUFFER') {
          const heal = Math.round(stats.maxHp * 0.55);
          p.hp = Math.min(stats.maxHp, p.hp + heal);
          p.envPh = 7.4;
          this.buffs.denaturedTurns = 0;
          this.buffs.skillSealedTurns = 0;
          this.buffs.defShieldTurns = Math.max(this.buffs.defShieldTurns, 3);
          this.spawnEffect(240, 320, '#6ee7b7', 'pH 7.4!');
          this.addLog(`pH緩衝液を使用！周辺pHを7.4へ中和・変性完全解除・HP+${formatMol(heal)}＆3ターン構造保護！`, 'good');
        } else if (it.id === 'PROTEASE_INHIBITOR') {
          const dmg = calcDamage(1.6, true);
          this.boss.atkDebuffTurns = 3;
          this.dealBossDamage(ctx, dmg, '阻害薬!');
          this.addLog(`プロテアーゼ阻害薬を投下！${formatMol(dmg)}の貫通ダメージ＆3ターン敵攻撃力35%低下！`, 'good');
        } else if (it.id === 'BUFFER_SOLUTION') {
          const heal = Math.round(stats.maxHp * 0.65);
          p.hp = Math.min(stats.maxHp, p.hp + heal);
          p.envPh = 7.4;
          this.buffs.denaturedTurns = 0;
          this.buffs.skillSealedTurns = 0;
          this.spawnEffect(240, 320, '#34d399', `+${formatMol(heal)}`);
          this.addLog(`安定化バッファーを使用！HPが ${formatMol(heal)} 回復し、変性＆pH異常が解除された！`, 'good');
        } else if (it.id === 'CATALYST_BOOST') {
          this.buffs.atkBoostTurns = 3;
          p.atp = Math.min(stats.maxAtp, p.atp + 20);
          this.spawnEffect(240, 320, '#fbbf24', 'ATK UP!');
          this.addLog('触媒オーバードライブ！3ターン攻撃力1.5倍＆ATP+20回復！', 'good');
        }
      }

      ctx.syncHud();

      // ボス撃破判定
      if (this.boss.hp <= 0) {
        this.phase = 'FINISHED';
        setTimeout(() => this.handleVictory(ctx), 750);
        return;
      }

      // 敵ターンへ
      setTimeout(() => this.performBossTurn(ctx), 680);
    },

    dealBossDamage(ctx, dmg, tag = '') {
      this.boss.hp = Math.max(0, this.boss.hp - dmg);
      this.boss.hitFlash = 0.25;
      this.shakeTimer = 0.22;
      ctx.audio.playHit();
      this.spawnEffect(650, 210, '#fef08a', `${tag ? tag + ' ' : ''}-${AA.DATA.formatMol(dmg)}`);
    },

    performBossTurn(ctx) {
      if (ctx.stateMachine.getCurrentStateName() !== AA.STATES.BOSS_BATTLE) return;

      const p = ctx.player;
      const stats = AA.DATA.computePlayerStats(p);
      const rawScaleMod = AA.DATA.getUnitScaleModifiers(stats.maxHp, this.boss.maxHp, this.boss.recommendedUnitRank);
      const scaleMod = this.boss.noUnitWall
        ? { ...rawScaleMod, isWalled: false, dmgOutMult: 1.0, dmgInMult: 1.0 }
        : rawScaleMod;
      const lvGapMod = AA.DATA.getBossLevelGapModifiers(p.level || 1, this.boss.recommendedLv || 1);
      const bossAtkDebuff = this.boss.atkDebuffTurns > 0 ? 0.7 : 1.0;
      const incomingMult = scaleMod.dmgInMult * lvGapMod.dmgInMult;
      const guardMult = this.buffs.guardActive ? 0.45 : 1.0;
      const isOmega = this.boss.id === 'BOSS_CH4';
      const { formatMol } = AA.DATA;

      // === ラスボス『不可逆的阻害剤 Ω』専用フェーズ2突入（HP 50%未満で発狂＋共有結合ロック詠唱） ===
      if (isOmega && this.boss.phase === 1 && this.boss.hp > 0 && this.boss.hp < this.boss.maxHp * 0.5) {
        this.boss.phase = 2;
        this.boss.enraged = true;
        this.boss.omegaCountdown = 2;
        this.boss.domainHp = Math.round(this.boss.maxDomain * 0.6);
        this.boss.breakTurns = 0;
        this.boss.breakJustTriggered = false;
        this.boss.stunnedTurns = 0;
        this.boss.telegraphing = false;
        this.shakeTimer = 0.55;
        ctx.audio.playBossAlert();
        this.spawnEffect(640, 165, '#f43f5e', '☢ PHASE 2: 共有結合ロック!');
        this.addLog(
          '☢ 【フェーズ2突入：共有結合ロック（不可逆的阻害モード）】不可逆的阻害剤 Ω が発狂オーラを纏った！外殻ドメイン(60%)を再展開し、2ターン後に即死級大技（最大HP85%ダメージ＋H結合40%断裂）を放つ！',
          'warn'
        );
        this.addLog(
          '💡 2ターン以内に制限酵素で制御ドメインを割り切れば詠唱を強制キャンセル！間に合わない場合は「アンチアビリティ → 共有結合ガード」＋「分子シャペロン」で耐え抜け！',
          'info'
        );
      } else if (isOmega && this.boss.omegaCountdown > 0) {
        this.boss.omegaCountdown--;
        if (this.boss.omegaCountdown > 0) {
          // カウントダウン中（残り1ターン）：威圧パルス攻撃＋最終警告
          const shieldMult = this.buffs.defShieldTurns > 0 ? 0.55 : 1.0;
          const rawPulse = this.boss.atk * bossAtkDebuff * 0.78;
          const pulseDmg = Math.round(
            Math.max(Math.round(stats.maxHp * 0.05), Math.round((rawPulse - stats.def * 0.45) * shieldMult * guardMult)) * incomingMult
          );
          p.hp = Math.max(0, p.hp - pulseDmg);
          this.shakeTimer = 0.28;
          ctx.audio.playBossAlert();
          this.spawnEffect(240, 310, '#f43f5e', `ロック圧迫 -${formatMol(pulseDmg)}`);
          this.addLog(
            `☢ 【あと1ターン！】不可逆的阻害剤 Ω が共有結合ロックを臨界充填！（余波ダメージ ${formatMol(pulseDmg)}）次ターン即死級大技が来る！ドメインを割るか「共有結合ガード」を構えろ！`,
            'warn'
          );
        } else {
          // カウントダウン0：即死級大技『不可逆・共有結合崩壊』（最大HP85%ダメージ＋H結合40%断裂）
          const shieldMult = this.buffs.defShieldTurns > 0 ? 0.75 : 1.0;
          let nukeDmg = Math.round(stats.maxHp * 0.85 * guardMult * shieldMult * incomingMult);
          nukeDmg = Math.max(1, nukeDmg);
          p.hp = Math.max(0, p.hp - nukeDmg);
          const tearRatio = this.buffs.guardActive ? 0.2 : 0.4;
          const lostH = Math.max(1, Math.round(stats.maxHBonds * tearRatio));
          p.hBonds = Math.max(0, stats.currentHBonds - lostH);
          this.boss.omegaLockCooldown = 3;
          this.shakeTimer = 0.58;
          ctx.audio.playDenature();
          this.spawnEffect(
            240,
            295,
            '#ef4444',
            this.buffs.guardActive ? `🛡ガード軽減! -${formatMol(nukeDmg)}` : `☠ 共有結合崩壊! -${formatMol(nukeDmg)}`
          );
          if (this.buffs.guardActive) {
            this.addLog(
              `🛡 共有結合ガードで即死級大技『不可逆・共有結合崩壊』を凌いだ！被ダメ ${formatMol(nukeDmg)}（H結合-${lostH}本 → 残り ${p.hBonds}/${stats.maxHBonds}）！分子シャペロンで修復しよう！`,
              'warn'
            );
          } else {
            this.buffs.denaturedTurns = 2;
            this.addLog(
              `☠ 不可逆的阻害剤 Ω の即死級大技『不可逆・共有結合崩壊』が炸裂！！最大HP85%級の ${formatMol(nukeDmg)} ダメージ＆水素結合 ${lostH}本（40%）断裂（残り ${p.hBonds}/${stats.maxHBonds}）！！`,
              'warn'
            );
          }
        }
      } else if (this.boss.stunnedTurns > 0) {
        this.boss.stunnedTurns--;
        this.addLog(`${this.boss.name} は構造が破壊され、動けない！`, 'info');
      } else if (this.boss.telegraphing) {
        this.boss.telegraphing = false;
        const rawUlt = this.boss.atk * bossAtkDebuff * this.boss.antiMult;
        const shieldMult = this.buffs.defShieldTurns > 0 ? 0.55 : 1.0;
        const heatResMult = this.boss.isHeatBoss && stats.heatImmune ? 0.65 : 1.0;
        const gfpDmgMult = stats.statusReduce50 ? 0.8 : 1.0;
        const resistMult = 1 - Math.min(0.15, stats.denatureResist * 0.18);
        let dmg = Math.max(
          Math.round(stats.maxHp * 0.1),
          Math.round((rawUlt - stats.def * 0.35) * shieldMult * guardMult * resistMult * heatResMult * gfpDmgMult)
        );
        dmg = Math.round(dmg * incomingMult);

        p.hp = Math.max(0, p.hp - dmg);
        this.shakeTimer = 0.35;
        ctx.audio.playDenature();
        this.spawnEffect(240, 310, '#fb7185', scaleMod.isWalled ? `格差×5! -${formatMol(dmg)}` : `変性! -${formatMol(dmg)}`);

        const heatProtected = this.boss.isHeatBoss && stats.heatImmune;
        const gfpResisted = stats.statusReduce50 && Math.random() < 0.5;
        if (!heatProtected && !gfpResisted && stats.currentHBonds > 0) {
          const lostH = this.buffs.guardActive || this.buffs.defShieldTurns > 0 ? 1 : 2;
          p.hBonds = Math.max(0, stats.currentHBonds - lostH);
          this.addLog(`💥 ボスの変性衝撃で水素結合が ${lostH}本 ちぎれた！（残り ${p.hBonds}/${stats.maxHBonds}）`, 'warn');
        }

        if (heatProtected) {
          this.addLog(`🔥 タキポリメラーゼ耐熱無敵！熱変性デバフを完全無効化した！（被ダメ ${formatMol(dmg)}）`, 'good');
        } else if (gfpResisted) {
          this.addLog(`✨ GFP 緑色蛍光（50%耐性発動）！${this.boss.name} の状態異常を弾いた！（被ダメ ${formatMol(dmg)}）`, 'good');
        } else if (this.buffs.guardActive) {
          this.addLog(`🛡 共有結合ガードで大技『${this.boss.antiName}』を防ぎきった！（被ダメ ${formatMol(dmg)}・スキル封印無効）`, 'good');
        } else if (this.boss.antiEffect === 'seal_skills') {
          this.buffs.skillSealedTurns = 2;
          this.addLog(`💥 ${this.boss.name} の『${this.boss.antiName}』！${formatMol(dmg)} のダメージ＆スキルが2ターン封印された！`, 'warn');
        } else if (this.boss.antiEffect === 'denature_all') {
          this.buffs.denaturedTurns = 2;
          if (this.buffs.defShieldTurns <= 0) this.buffs.skillSealedTurns = 1;
          this.addLog(`🔥 ${this.boss.name} の『${this.boss.antiName}』！${formatMol(dmg)} のダメージ＆立体構造が変性した！`, 'warn');
        } else if (this.boss.antiEffect === 'acid_cut') {
          this.buffs.denaturedTurns = 2;
          this.buffs.skillSealedTurns = 1;
          p.envPh = Math.max(5.8, Math.round(((p.envPh || 7.4) - 0.6) * 10) / 10);
          this.addLog(`☢ ${this.boss.name} の『${this.boss.antiName}』！${formatMol(dmg)} の大ダメージ＆環境pHが ${p.envPh.toFixed(1)} へ急落！`, 'warn');
        } else {
          this.buffs.denaturedTurns = 2;
          this.buffs.skillSealedTurns = 2;
          this.addLog(`☢ ${this.boss.name} の『${this.boss.antiName}』！${formatMol(dmg)} の大ダメージ＆変性・スキル封印！`, 'warn');
        }
      } else {
        const shieldMult = this.buffs.defShieldTurns > 0 ? 0.55 : 1.0;
        const denaturePenalty = this.buffs.denaturedTurns > 0 ? 1.25 : 1.0;
        const raw = this.boss.atk * bossAtkDebuff * (0.94 + Math.random() * 0.12);
        const dmg = Math.round(
          Math.max(Math.round(stats.maxHp * 0.05), Math.round((raw - stats.def * 0.45) * shieldMult * guardMult * denaturePenalty)) * incomingMult
        );
        p.hp = Math.max(0, p.hp - dmg);
        this.shakeTimer = 0.2;
        ctx.audio.playDamage();
        this.spawnEffect(240, 310, '#fda4af', scaleMod.isWalled ? `格差×5! -${formatMol(dmg)}` : `-${formatMol(dmg)}`);
        this.addLog(`${this.boss.name} の攻撃！ ${formatMol(dmg)} のダメージを受けた！`, 'warn');

        if (!isOmega && this.turn % 3 === 2) {
          this.boss.telegraphing = true;
          ctx.audio.playBossAlert();
          this.addLog(`⚠ 予兆：${this.boss.antiTelegraph}`, 'warn');
        } else if (isOmega && this.boss.phase === 1 && this.turn % 3 === 2) {
          this.boss.telegraphing = true;
          ctx.audio.playBossAlert();
          this.addLog(`⚠ 予兆：${this.boss.antiTelegraph}`, 'warn');
        }
      }

      // === ラスボス Ω フェーズ1専用ギミック：2ターン毎に環境pHを極端な強酸(5.0)／強塩基(9.2)へ強制撹乱 ===
      if (isOmega && this.boss.phase === 1 && this.turn % 2 === 0 && p.hp > 0) {
        this.boss.omegaStormToggle = !this.boss.omegaStormToggle;
        const targetPh = this.boss.omegaStormToggle ? 5.0 : 9.2;
        p.envPh = targetPh;
        ctx.audio.playDenature();
        this.spawnEffect(
          480,
          170,
          targetPh < 7 ? '#fb7185' : '#c084fc',
          targetPh < 7 ? '☣ プロトンストーム pH 5.0!' : '☣ アルカリサージ pH 9.2!'
        );
        this.addLog(
          `☣ 【フェーズ1：プロトンストーム】不可逆的阻害剤 Ω が環境pHを ${targetPh.toFixed(1)}（${targetPh < 7 ? '強酸性' : '強塩基性'}）へ強制撹乱！pH緩衝液での立て直し、またはpI相性スキルで対抗せよ！`,
          'warn'
        );
      }

      // 共有結合ガードは1ターンのみ有効
      this.buffs.guardActive = false;

      // 環境pH崩壊ペナルティ（正常値 7.2〜7.6 外で毎ターン最大HPの5%変性スリップダメージ）
      const postPhStatus = AA.DATA.evaluatePhStatus(p.envPh);
      if (p.hp > 0 && postPhStatus.slipDamageRatio > 0) {
        const gfpMult = stats.statusReduce50 ? 0.5 : 1.0;
        const phSlip = Math.max(1, Math.round(stats.maxHp * postPhStatus.slipDamageRatio * gfpMult));
        p.hp = Math.max(0, p.hp - phSlip);
        this.spawnEffect(240, 280, postPhStatus.color, `pH変性 -${formatMol(phSlip)}`);
        this.addLog(`☣ 環境pH崩壊(${postPhStatus.ph.toFixed(1)})による変性スリップダメージ ${formatMol(phSlip)}！（pH緩衝液で中和可能）`, 'warn');
      }

      // 敗北チェック（現在ステージの初期地点で全快＋無敵2.8秒でリスポーン）
      if (p.hp <= 0) {
        this.phase = 'FINISHED';
        ctx.syncHud();
        const curArea = AA.WORLD.AREAS[p.areaId] || AA.WORLD.AREAS.CYTOPLASM;
        this.addLog(`構造が限界に達した……！Stage ${curArea.stage} の初期地点で再フォールディングします（所持原子や進行は失われません）。`, 'warn');
        setTimeout(() => {
          const st = AA.DATA.computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          p.hBonds = st.maxHBonds;
          p.envPh = 7.4;
          p.x = curArea.safeSpawn.x;
          p.y = curArea.safeSpawn.y;
          p.trail = [];
          p.invulnTimer = 2.8;
          ctx.saveGame(true);
          ctx.transitionWithFade(AA.STATES.FIELD, {
            respawnedStage: curArea.stage,
            postBattleMessage: `Stage ${curArea.stage} の初期地点で再構成された！装備やアイテムを整えて再挑戦しよう！`,
          });
        }, 1450);
        return;
      }

      // ターン終了時のパッシブ回復（補酵素 / 基本ATP回復）＆バフ経過
      p.atp = Math.min(stats.maxAtp, p.atp + stats.atpRegen);
      if (stats.hpRegenRatio > 0) {
        const regenHp = Math.round(stats.maxHp * stats.hpRegenRatio);
        p.hp = Math.min(stats.maxHp, p.hp + regenHp);
        this.addLog(`✨ 補酵素パッシブ効果：HP +${formatMol(regenHp)}、ATP +${stats.atpRegen} 回復！`, 'info');
      }

      if (this.buffs.regenTurns > 0) {
        const reg = Math.round(stats.maxHp * 0.2);
        p.hp = Math.min(stats.maxHp, p.hp + reg);
        this.buffs.regenTurns--;
        this.addLog(`✨ インスリン持続再生：HP +${formatMol(reg)} 回復！`, 'good');
      }

      if (this.buffs.defShieldTurns > 0) this.buffs.defShieldTurns--;
      if (this.buffs.atkBoostTurns > 0) this.buffs.atkBoostTurns--;
      if (this.buffs.denaturedTurns > 0) this.buffs.denaturedTurns--;
      if (this.buffs.skillSealedTurns > 0) this.buffs.skillSealedTurns--;
      if (this.boss.atkDebuffTurns > 0) this.boss.atkDebuffTurns--;

      // 部位破壊ブレイクの経過（ブレイク発生ターンは消費せず、次の2ターンまるごと活性中心露出を維持）
      if (this.boss.breakJustTriggered) {
        this.boss.breakJustTriggered = false;
      } else if (this.boss.breakTurns > 0) {
        this.boss.breakTurns--;
        if (this.boss.breakTurns === 0) {
          this.boss.domainHp = Math.round(this.boss.maxDomain * 0.7);
          this.addLog(`🛡 ${this.boss.name} の制御ドメインが再形成された！`, 'warn');
        }
      } else if (isOmega && this.boss.phase === 2 && this.boss.omegaCountdown === 0) {
        if (this.boss.omegaLockCooldown > 0) {
          this.boss.omegaLockCooldown--;
        }
        if (this.boss.omegaLockCooldown === 0) {
          this.boss.omegaCountdown = 2;
          this.boss.domainHp = Math.max(this.boss.domainHp, Math.round(this.boss.maxDomain * 0.6));
          ctx.audio.playBossAlert();
          this.addLog(
            '☢ 【フェーズ2：共有結合ロック再詠唱】2ターン後に再び即死級大技『不可逆・共有結合崩壊（最大HP85%＋H結合40%断裂）』が来る！ドメイン破壊で阻止するか「共有結合ガード」で備えろ！',
            'warn'
          );
        }
      }

      // EFハンド＋Ca2+ の3ターン毎自動防御バリア展開
      if (stats.autoBarrier && this.turn % 3 === 0 && this.buffs.defShieldTurns === 0) {
        this.buffs.defShieldTurns = 2;
        this.addLog('✨ EFハンド＋Ca²⁺：防御バリアが自動で再展開された！', 'info');
      }

      this.turn++;
      this.phase = 'PLAYER_INPUT';
      this.renderCommandUI(ctx);
      ctx.syncHud();
    },

    handleVictory(ctx) {
      const p = ctx.player;
      const r = this.boss.rewards;

      ctx.audio.playLevelUp();
      p.flags[r.unlockFlag] = true;

      if (r.atoms) {
        for (const [k, v] of Object.entries(r.atoms)) {
          p.atoms[k] = (p.atoms[k] || 0) + v;
        }
      }
      if (r.items) {
        for (const [k, v] of Object.entries(r.items)) {
          p.items[k] = (p.items[k] || 0) + v;
        }
      }
      if (r.rare && !p.rares.includes(r.rare)) {
        p.rares.push(r.rare);
      }
      if (r.coenzyme && !p.ownedCoenzymes.includes(r.coenzyme)) {
        p.ownedCoenzymes.push(r.coenzyme);
        ctx.unlockGlossary('coenzyme_holo');
      }
      if (this.boss.expReward) {
        const lvUps = AA.DATA.grantExp(p, this.boss.expReward);
        if (lvUps > 0) {
          ctx.toast(`⬆ LEVEL UP! Lv.${p.level} に到達！`, 'gold');
        }
      }

      const st = AA.DATA.computePlayerStats(p);
      p.hp = st.maxHp;
      p.atp = st.maxAtp;

      this.addLog(`🎉 ${this.boss.defeatText}`, 'good');
      if (this.boss.id === 'BOSS_CH4') {
        ctx.registerUnlockedStage(9);
        this.addLog('🔓 [LIMIT BREAK] 第2部領域への扉が開かれた！レベル上限および生化学強化リミッターが解除された！', 'good');
      }
      ctx.toast(`🏆 撃破: ${this.boss.name}！`, 'gold');
      ctx.saveGame(true);

      setTimeout(() => {
        ctx.transitionWithFade(AA.STATES.FIELD, {
          postBattleMessage: this.boss.defeatText,
          victoryEnding: this.boss.id === 'BOSS_CH4',
        });
      }, 1700);
    },

    fleeBattle(ctx) {
      ctx.audio.playCancel();
      const p = ctx.player;
      // ボス位置から少し離して安全に戻す
      p.x = Math.max(120, p.x - 95);
      p.trail = [];
      ctx.transitionWithFade(AA.STATES.FIELD, {
        postBattleMessage: 'ボス戦から一時撤退した。合成や補酵素装備を整えて再挑戦しよう！',
      });
    },

    spawnEffect(x, y, color, text) {
      this.effects.push({ x, y, color, text, life: 1.15 });
    },

    update(ctx, dt) {
      this.time += dt;
      if (this.boss.hitFlash > 0) this.boss.hitFlash = Math.max(0, this.boss.hitFlash - dt);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

      for (let i = this.effects.length - 1; i >= 0; i--) {
        const ef = this.effects[i];
        ef.y -= 28 * dt;
        ef.life -= dt;
        if (ef.life <= 0) this.effects.splice(i, 1);
      }
    },

    render(ctx, g) {
      const { formatMol } = AA.DATA;

      g.save();
      if (this.shakeTimer > 0) {
        g.translate((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      }

      // バトル背景アリーナ（フェーズ2発狂時は深紅×紫の臨界オーラ背景）
      const bg = g.createRadialGradient(540, 220, 40, 480, 280, 560);
      bg.addColorStop(
        0,
        this.boss.omegaCountdown > 0
          ? '#520a24'
          : this.boss.enraged
            ? '#3f0c2e'
            : this.boss.telegraphing
              ? '#3b0d1f'
              : '#0f2938'
      );
      bg.addColorStop(0.65, this.boss.enraged ? '#17071e' : '#07141f');
      bg.addColorStop(1, '#03080d');
      g.fillStyle = bg;
      g.fillRect(0, 0, 960, 600);

      // パース付き生体グリッド床
      g.strokeStyle = 'rgba(0, 245, 212, 0.12)';
      g.lineWidth = 1;
      for (let y = 260; y <= 460; y += 28) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(960, y);
        g.stroke();
      }
      for (let x = -200; x <= 1160; x += 80) {
        g.beginPath();
        g.moveTo(480 + (x - 480) * 0.3, 260);
        g.lineTo(x, 460);
        g.stroke();
      }

      // ボスの影＆ベクター描画（右上方）
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath();
      g.ellipse(640, 310, 95, 22, 0, 0, Math.PI * 2);
      g.fill();

      // フェーズ2発狂オーラリング（ラスボス『不可逆的阻害剤 Ω』専用演出）
      if (this.boss.enraged) {
        g.save();
        const pulseR = 104 + Math.sin(this.time * 7) * 8;
        g.strokeStyle = this.boss.omegaCountdown > 0 ? 'rgba(244, 63, 94, 0.85)' : 'rgba(192, 132, 252, 0.65)';
        g.lineWidth = this.boss.omegaCountdown > 0 ? 4 : 2.5;
        g.setLineDash([10, 6]);
        g.beginPath();
        g.arc(640, 215, pulseR, this.time * 0.9, this.time * 0.9 + Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = this.boss.omegaCountdown > 0 ? '#fda4af' : '#e879f9';
        g.font = 'bold 12px monospace';
        g.textAlign = 'center';
        g.fillText(
          this.boss.omegaCountdown > 0
            ? `☢ PHASE 2 発狂：共有結合崩壊まで あと ${this.boss.omegaCountdown}T`
            : '🔥 PHASE 2：不可逆的阻害モード',
          640,
          106
        );
        g.restore();
      }

      AA.RIBBON.drawBossVector(
        g,
        640,
        215,
        this.boss,
        this.time,
        1.75,
        this.boss.telegraphing || this.boss.omegaCountdown > 0,
        this.boss.hitFlash,
        this.boss.breakTurns > 0
      );

      // ボス HP バー ＋ 外殻制御ドメインゲージ（上部中央）
      const barW = 350;
      const barX = 305;
      const barY = 16;
      g.fillStyle = 'rgba(6, 18, 28, 0.9)';
      g.strokeStyle = this.boss.breakTurns > 0 ? '#fde047' : '#fb7185';
      g.lineWidth = 1.6;
      g.beginPath();
      g.roundRect(barX, barY, barW, 76, 8);
      g.fill();
      g.stroke();

      g.fillStyle = '#ffffff';
      g.font = 'bold 13.5px sans-serif';
      g.textAlign = 'left';
      g.fillText(`${this.boss.name} (推奨Lv.${this.boss.recommendedLv || 10})`, barX + 12, barY + 19);
      g.fillStyle = '#fda4af';
      g.font = '11px monospace';
      g.textAlign = 'right';
      g.fillText(`${formatMol(this.boss.hp)} / ${formatMol(this.boss.maxHp)}`, barX + barW - 12, barY + 19);

      const ratio = Math.max(0, this.boss.hp / this.boss.maxHp);
      g.fillStyle = '#1e293b';
      g.fillRect(barX + 12, barY + 26, barW - 24, 11);
      const hpG = g.createLinearGradient(barX + 12, 0, barX + barW - 12, 0);
      hpG.addColorStop(0, '#e11d48');
      hpG.addColorStop(1, '#fb923c');
      g.fillStyle = hpG;
      g.fillRect(barX + 12, barY + 26, (barW - 24) * ratio, 11);

      // 外殻制御ドメイン耐久ゲージ
      const domRatio = Math.max(0, this.boss.domainHp / Math.max(1, this.boss.maxDomain));
      g.fillStyle = this.boss.breakTurns > 0 ? '#fde047' : '#7dd3fc';
      g.font = 'bold 10.5px monospace';
      g.textAlign = 'left';
      g.fillText(
        this.boss.breakTurns > 0
          ? `💥 活性中心露出！(与ダメ2.0倍 / 残${this.boss.breakTurns}T)`
          : `🛡 制御ドメイン (${this.boss.domainHp.toLocaleString()}/${this.boss.maxDomain.toLocaleString()}) 被ダメ${Math.round((this.boss.domainCutRatio || 0.5) * 100)}%減`,
        barX + 12,
        barY + 52
      );
      g.fillStyle = '#0f172a';
      g.fillRect(barX + 12, barY + 58, barW - 24, 8);
      g.fillStyle = this.boss.breakTurns > 0 ? '#fde047' : '#38bdf8';
      g.fillRect(barX + 12, barY + 58, (barW - 24) * (this.boss.breakTurns > 0 ? 1 : domRatio), 8);

      // プレイヤーの進化リボンモデル（左下）
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath();
      g.ellipse(240, 395, 76, 18, 0, 0, Math.PI * 2);
      g.fill();

      // ジスルフィドシールド演出
      if (this.buffs.defShieldTurns > 0) {
        g.save();
        g.strokeStyle = '#facc15';
        g.lineWidth = 3;
        g.setLineDash([7, 5]);
        g.beginPath();
        g.arc(240, 325, 78, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      AA.RIBBON.drawHeroPortrait(g, 240, 325, ctx.player, this.time, 1.35);

      // プレイヤーバフ表示
      const badges = [];
      if (this.buffs.guardActive) badges.push('🛡 共有結合ガード');
      if (this.buffs.defShieldTurns > 0) badges.push(`🛡 S-Sシールド(${this.buffs.defShieldTurns})`);
      if (this.buffs.chargeReady) badges.push('🔥 疎水コア圧縮(2.2x)');
      if (this.buffs.atkBoostTurns > 0) badges.push(`⚡ 触媒ブースト(${this.buffs.atkBoostTurns})`);
      if (this.buffs.denaturedTurns > 0) badges.push(`☣ 変性(${this.buffs.denaturedTurns})`);
      if (this.buffs.skillSealedTurns > 0) badges.push(`🔒 スキル封印(${this.buffs.skillSealedTurns})`);
      if (badges.length > 0) {
        g.fillStyle = '#fde68a';
        g.font = 'bold 12px sans-serif';
        g.textAlign = 'center';
        g.fillText(badges.join('  '), 240, 424);
      }

      // 浮遊ダメージ・エフェクト
      for (const ef of this.effects) {
        g.save();
        g.globalAlpha = Math.min(1, ef.life * 1.3);
        g.fillStyle = ef.color;
        g.font = 'bold 18px monospace';
        g.textAlign = 'center';
        g.shadowColor = '#000';
        g.shadowBlur = 6;
        g.fillText(ef.text, ef.x, ef.y);
        g.restore();
      }

      g.restore();
    },

    handleKeyDown(ctx, e) {
      if (this.phase !== 'PLAYER_INPUT') return;

      if (!this.subMenu) {
        if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          this.selectedIndex = (this.selectedIndex + 1) % 4;
          this.renderCommandUI(ctx, true);
        } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          this.selectedIndex = (this.selectedIndex + 3) % 4;
          this.renderCommandUI(ctx, true);
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          this.selectedIndex = (this.selectedIndex + 2) % 4;
          this.renderCommandUI(ctx, true);
        } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          this.selectedIndex = (this.selectedIndex + 2) % 4;
          this.renderCommandUI(ctx, true);
        } else if (e.code === 'Enter' || e.code === 'KeyZ' || e.code === 'Space') {
          e.preventDefault();
          const ids = ['ATTACK', 'SKILL', 'ANTI', 'ITEM'];
          if (ids[this.selectedIndex] === 'SKILL' && this.buffs.skillSealedTurns > 0) {
            ctx.audio.playCancel();
            return;
          }
          this.executeMainChoice(ctx, ids[this.selectedIndex]);
        }
      } else {
        const opts = this.getSubOptions(ctx);
        if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          this.subIndex = (this.subIndex + 1) % opts.length;
          this.renderCommandUI(ctx, true);
        } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          this.subIndex = (this.subIndex + opts.length - 1) % opts.length;
          this.renderCommandUI(ctx, true);
        } else if (e.code === 'Escape' || e.code === 'KeyX') {
          e.preventDefault();
          ctx.audio.playCancel();
          this.subMenu = null;
          this.renderCommandUI(ctx, true);
        } else if (e.code === 'Enter' || e.code === 'KeyZ' || e.code === 'Space') {
          e.preventDefault();
          const chosen = opts[this.subIndex];
          if (chosen && chosen.holdToConfirm) {
            if (!e.repeat) {
              const holdEl = document.querySelector('#battle-subcommands .sub-cmd-btn.selected');
              if (holdEl) {
                holdEl.focus();
                holdEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
              }
            }
            return;
          }
          if (chosen && !chosen.disabled) chosen.run();
          else ctx.audio.playCancel();
        }
      }
    },

    handleKeyUp(ctx, e) {
      if (this.subMenu && (e.code === 'Enter' || e.code === 'KeyZ' || e.code === 'Space')) {
        const holdEl = document.querySelector('#battle-subcommands .sub-cmd-btn.selected.hold-btn');
        if (holdEl) {
          holdEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        }
      }
    },
  };

  AA.BossBattleState = BossBattleState;
})(window);
