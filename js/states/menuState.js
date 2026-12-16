/**
 * MENU 状態（ステータス・リボソーム合成・二次構造/フォールディング・補酵素装備・クエスト・分子メモ図鑑）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const MenuState = {
    enter(ctx, payload = {}) {
      this.activeTab = payload.tab || 'status';
      this.time = 0;
      this.bindTabButtons(ctx);
      this.renderTab(ctx);
      ctx.syncHud();
    },

    exit() {
      // メニュー離脱時にプレビュー等停止
    },

    bindTabButtons(ctx) {
      document.querySelectorAll('#menu-tabs .menu-tab').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
        btn.onclick = () => {
          ctx.audio.playConfirm();
          this.activeTab = btn.dataset.tab;
          document.querySelectorAll('#menu-tabs .menu-tab').forEach((b) =>
            b.classList.toggle('active', b.dataset.tab === this.activeTab)
          );
          this.renderTab(ctx);
        };
      });
    },

    renderTab(ctx) {
      const container = document.getElementById('menu-content');
      if (!container) return;

      switch (this.activeTab) {
        case 'status':
          this.renderStatusTab(ctx, container);
          break;
        case 'ribosome':
          this.renderRibosomeTab(ctx, container);
          break;
        case 'folding':
          this.renderFoldingTab(ctx, container);
          break;
        case 'coenzyme':
          this.renderCoenzymeTab(ctx, container);
          break;
        case 'quests':
          this.renderQuestsTab(ctx, container);
          break;
        case 'glossary':
          this.renderGlossaryTab(ctx, container);
          break;
      }
    },

    renderStatusTab(ctx, el) {
      const p = ctx.player;
      const st = AA.DATA.computePlayerStats(p);
      const { formatMol, AMINO_ACIDS, COENZYMES, SECONDARY_STRUCTURES, RECIPES, expForNextLevel, MAX_LEVEL } = AA.DATA;
      const skills = AA.DATA.getUnlockedSkills(p);
      const nextExp = expForNextLevel(p.level || 1);

      const seqHtml = p.chain
        .map((code, idx) => {
          const aa = AMINO_ACIDS[code] || AMINO_ACIDS.Met;
          return `<span class="aa-pill" style="background:${aa.color}">${idx + 1}:${aa.code}</span>`;
        })
        .join('');

      const coNames = (p.equippedCoenzymes || [])
        .map((id) => COENZYMES[id]?.name)
        .filter(Boolean)
        .join(' / ') || 'なし';

      const recipeChips = (st.activeRecipes || [])
        .map((id) => RECIPES.find((r) => r.id === id))
        .filter(Boolean)
        .map((r) => `<span class="quest-badge done">装備 T${r.tier} ${r.name}</span>`)
        .join('') || '<span style="color:#94a3b8;font-size:12px;">装備中レシピなし（レシピ帳で最大3枠セット可能）</span>';

      const pi = st.piInfo;
      const spamHtml = st.spam.hasSpamPenalty
        ? `<div class="spam-warn-box">⚠ <strong>凝集リスク発生中！</strong> 同一アミノ酸が ${st.spam.maxRun} 連続しているため立体構造が歪み、ステータスが大幅低下しています。「レシピ帳」から末尾トリミングで修正してください。</div>`
        : '';

      el.innerHTML = `
        ${spamHtml}
        <div class="menu-grid-2">
          <div class="card-box">
            <h3>🧬 分子ステータス（Lv.${p.level || 1} / ${MAX_LEVEL}）</h3>
            <p><strong>進化段階：</strong> ${st.stageName} <span class="quest-badge active">${st.unitName}帯</span></p>
            <p><strong>経験値（EXP）：</strong> ${p.level >= MAX_LEVEL ? 'MAX' : `${p.exp || 0} / ${nextExp}`}</p>
            <p><strong>HP（構造安定度）：</strong> ${formatMol(p.hp)} / ${formatMol(st.maxHp)}</p>
            <p><strong>MP（ATP）：</strong> ${Math.floor(p.atp)} / ${st.maxAtp}（ターン回復 +${st.atpRegen}）</p>
            <p><strong>攻撃力（ATK）：</strong> ${formatMol(st.atk)}　<strong>防御力（DEF）：</strong> ${formatMol(st.def)}</p>
            <p><strong>配列平均 等電点(pI)：</strong> ${pi.avgPI.toFixed(2)} ｜ <strong>pH相性：</strong> ${pi.affinityLabel} ${pi.isIsoelectric ? '<span class="quest-badge active">⚡等電点沈殿 DEF+30%</span>' : ''}</p>
            <p><strong>水素結合：</strong> ${st.currentHBonds} / ${st.maxHBonds} 本 ${st.hBondUnstable ? '<span class="quest-badge warn">不安定</span>' : '<span class="quest-badge done">安定</span>'} ｜ <strong>周辺pH：</strong> ${st.phStatus.ph.toFixed(1)} (${st.phStatus.label})</p>
            <p><strong>二次構造：</strong> ${SECONDARY_STRUCTURES[p.secondaryStructure].name} ｜ <strong>三次構造：</strong> ${p.folded ? '✨ 覚醒済み' : '未実施'}</p>
            <p><strong>活性ポケット装備：</strong> ${coNames}</p>
          </div>
          <div class="card-box">
            <h3>🎞 3D リボンモデル（PyMOL風リアルタイム回転）</h3>
            <canvas id="menu-preview-canvas" width="390" height="205" style="width:100%;background:radial-gradient(circle at 50% 45%,#0b2535 0%,#030b12 80%);border-radius:8px;border:1px solid rgba(0,245,212,0.3);"></canvas>
            <p style="margin-top:6px;"><strong>解放スキル：</strong> ${skills.length > 0 ? skills.map((s) => s.name).join(' / ') : 'なし'}</p>
          </div>
        </div>
        <div class="card-box">
          <h3>🏅 アクティブ発動中レシピ（${(st.activeRecipes || []).length} / ${AA.DATA.MAX_ACTIVE_RECIPES} 枠）</h3>
          <div style="display:flex;flex-wrap:wrap;gap:5px;">${recipeChips}</div>
        </div>
        <div class="card-box">
          <h3>⛓ アミノ酸配列（全 ${p.chain.length} 残基）</h3>
          <div class="seq-strip">${seqHtml}</div>
        </div>
      `;
    },

    renderRibosomeTab(ctx, el) {
      const p = ctx.player;
      const { AMINO_ACIDS, SKILLS, RECIPES, formatMol, computePlayerStats } = AA.DATA;
      const st = computePlayerStats(p);

      const canAfford = (cost) =>
        Object.entries(cost).every(([k, v]) => (p.atoms[k] || 0) >= v);

      // パターン配列の 'X' を低コストかつ連打ペナルティ回避できる残基で補完してコスト算出
      const resolveRecipeSeq = (pattern) => {
        const out = [];
        for (let i = 0; i < pattern.length; i++) {
          if (pattern[i] !== 'X') {
            out.push(pattern[i]);
          } else {
            const prev = out[out.length - 1] || p.chain[p.chain.length - 1];
            out.push(prev === 'Gly' ? 'Ala' : 'Gly');
          }
        }
        return out;
      };

      const sumCost = (seq) => {
        const total = { C: 0, H: 0, O: 0, N: 0, S: 0 };
        for (const code of seq) {
          const aa = AMINO_ACIDS[code];
          if (!aa) continue;
          for (const k of ['C', 'H', 'O', 'N', 'S']) total[k] += aa.cost[k] || 0;
        }
        return total;
      };

      const formatCost = (cost) =>
        Object.entries(cost)
          .filter(([, v]) => v > 0)
          .map(([k, v]) => `${k}:${v}`)
          .join(' ');

      const renderRecipeList = (list, title) => {
        const cards = list
          .map((r) => {
            if (r.secret && !(p.unlockedSecrets || []).includes(r.id)) {
              return `
                <div class="synth-row" style="opacity:0.55;">
                  <div class="synth-info">
                    <div class="synth-name">？？？ 【隠し設計図】 <span class="quest-badge locked">未発見</span></div>
                    <div class="synth-meta">全8ステージの環境ギミック奥にある「分泌小胞（宝箱）」から設計図を入手するとアンロック！</div>
                  </div>
                </div>
              `;
            }
            const patternDone = (st.patternMetRecipes || []).includes(r.id);
            const eligible = (st.completedRecipes || []).includes(r.id);
            const isEquipped = (st.activeRecipes || []).includes(r.id);
            const lvMet = (p.level || 1) >= (r.reqLevel || 1);

            let actionHtml = '';
            let costLine = '';
            if (eligible) {
              actionHtml = `<button class="action-btn" data-toggle-rec="${r.id}">${isEquipped ? '外す' : '＋ 枠にセット'}</button>`;
            } else if (!patternDone && r.pattern) {
              const seq = resolveRecipeSeq(r.pattern);
              const cost = sumCost(seq);
              const ok = canAfford(cost) && lvMet;
              costLine = `<div class="cost-badge">配列一括コスト: ${formatCost(cost)} ${lvMet ? '' : `｜🔒 Lv.${r.reqLevel}以上で解放`}</div>`;
              actionHtml = `<button class="action-btn" data-recipe="${r.id}" ${ok ? '' : 'disabled'}>${lvMet ? '＋ 配列一括合成' : `🔒 Lv.${r.reqLevel}`}</button>`;
            } else if (!lvMet) {
              actionHtml = `<button class="action-btn" disabled>🔒 Lv.${r.reqLevel}必要</button>`;
            }

            if (r.requiresCoenzyme && !p.ownedCoenzymes.includes(r.requiresCoenzyme)) {
              const srcs = AA.DATA.getDropSources('coenzyme', r.requiresCoenzyme);
              const coName = AA.DATA.COENZYMES[r.requiresCoenzyme]?.name || r.requiresCoenzyme;
              if (srcs.length > 0) {
                costLine += `<div class="synth-meta" style="color:#fde68a;">📍 ${coName} 入手先：${srcs.map((s) => s.label).join(' / ')}</div>`;
              }
            }
            if (r.synergyCoenzyme && !p.ownedCoenzymes.includes(r.synergyCoenzyme)) {
              const srcs = AA.DATA.getDropSources('coenzyme', r.synergyCoenzyme);
              const coName = AA.DATA.COENZYMES[r.synergyCoenzyme]?.name || r.synergyCoenzyme;
              if (srcs.length > 0) {
                costLine += `<div class="synth-meta" style="color:#fde68a;">📍 共鳴補酵素 ${coName} 入手先：${srcs.map((s) => s.label).join(' / ')}</div>`;
              }
            }

            const statusBadge = isEquipped
              ? '<span class="quest-badge done">★ 発動中</span>'
              : eligible
                ? '<span class="quest-badge active">作成済(待機)</span>'
                : patternDone && !lvMet
                  ? `<span class="quest-badge warn">🔒 Lv.${r.reqLevel}不足(未発動)</span>`
                  : `<span class="quest-badge locked">未達成 (Lv.${r.reqLevel}+)</span>`;

            return `
              <div class="synth-row" style="${isEquipped ? 'border-color:rgba(16,185,129,0.8);background:rgba(6,42,36,0.72);' : ''}">
                <div class="synth-info">
                  <div class="synth-name">${r.name} ${statusBadge}</div>
                  <div class="synth-meta"><strong>条件：</strong>${r.patternLabel}</div>
                  <div class="synth-meta" style="color:#a7f3d0;">${r.effectText}</div>
                  ${costLine}
                </div>
                ${actionHtml}
              </div>
            `;
          })
          .join('');
        return `<div class="tier-heading">${title}</div>${cards}`;
      };

      const aaCardsHtml = Object.values(AMINO_ACIDS)
        .filter((aa) => aa.code !== 'Met')
        .map((aa) => {
          const ok = canAfford(aa.cost);
          const skillTag = aa.unlockSkill ? `｜★${SKILLS[aa.unlockSkill].name}` : '';
          return `
            <div class="synth-row" style="margin-bottom:0;">
              <div class="synth-info">
                <div class="synth-name">
                  <span class="aa-pill" style="background:${aa.color};margin-right:4px;">${aa.code}</span>
                  ${aa.name}
                </div>
                <div class="synth-meta">${aa.role}${skillTag}</div>
                <div class="cost-badge">${formatCost(aa.cost)}</div>
              </div>
              <button class="action-btn" data-aa="${aa.code}" ${ok ? '' : 'disabled'}>＋連結</button>
            </div>
          `;
        })
        .join('');

      const spamWarn = st.spam.hasSpamPenalty
        ? `<div class="spam-warn-box">⚠ <strong>凝集ペナルティ発生中（同一アミノ酸 ${st.spam.maxRun} 連続）</strong>：同じ残基を3つ以上並べると構造が歪んでステータスが激減します。下のトリミングで修正できます。</div>`
        : '';

      el.innerHTML = `
        <div class="card-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <h3>📖 レシピ帳（同時発動：最大 ${AA.DATA.MAX_ACTIVE_RECIPES} 枠 ｜ 現在 ${st.activeRecipes.length}/${AA.DATA.MAX_ACTIVE_RECIPES}）</h3>
              <p>作成したレシピの中から最大3つを選んでセット！Tier別レベル制限（T1:Lv.8 / T2:Lv.28 / T3:Lv.55）を満たすと発動します（<strong>${p.chain.length}残基</strong> ｜ 最大HP <strong>${formatMol(st.maxHp)}</strong>）。</p>
            </div>
            <button id="btn-trim-tail" class="mini-btn danger" ${p.chain.length <= 1 ? 'disabled' : ''}>✂ 末尾1残基を分解（原子50%返還）</button>
          </div>
        </div>
        ${spamWarn}
        ${renderRecipeList(RECIPES.filter((r) => !r.secret && r.tier === 1), 'Tier 1：機能部位・生理活性ペプチド（Lv.8以上）')}
        ${renderRecipeList(RECIPES.filter((r) => !r.secret && r.tier === 2), 'Tier 2：構造モチーフ・ドメイン（Lv.28以上）')}
        ${renderRecipeList(RECIPES.filter((r) => !r.secret && r.tier === 3), 'Tier 3：実在の完成タンパク質・制限酵素（Lv.55以上）')}
        ${renderRecipeList(RECIPES.filter((r) => r.secret), '✨ 隠しレシピ（宝箱の設計図でアンロック）')}
        <div class="tier-heading">🧪 単体アミノ酸連結（全15種・自由配列カスタマイズ）</div>
        <div class="aa-grid-mini">${aaCardsHtml}</div>
      `;

      const applyGrowthFeedback = (prevRecipes, prevMaxHp, label) => {
        if (!Array.isArray(p.activeRecipes)) p.activeRecipes = [];
        if (!Array.isArray(p.rewardedRecipes)) p.rewardedRecipes = [];
        const preAfter = computePlayerStats(p);
        for (const rId of preAfter.completedRecipes) {
          if (!prevRecipes.includes(rId)) {
            const rec = RECIPES.find((x) => x.id === rId);
            if (p.activeRecipes.length < AA.DATA.MAX_ACTIVE_RECIPES && !p.activeRecipes.includes(rId)) {
              p.activeRecipes.push(rId);
            }
            if (rec && !p.rewardedRecipes.includes(rId)) {
              p.rewardedRecipes.push(rId);
              const bonusExp = rec.tier === 1 ? 80 : rec.tier === 2 ? 240 : 550;
              const lvUp = AA.DATA.grantExp(p, bonusExp);
              ctx.pushChatLog(`🧬 [レシピ達成] ${rec.name} が有効化！(+${bonusExp} EXP)`, 'recipe');
              if (lvUp > 0) ctx.pushChatLog(`🎉 [LEVEL UP] Lv.${p.level} に到達！`, 'levelup');
            }
            if (rec) ctx.toast(`🏆 実在レシピ完成：【Tier ${rec.tier}】${rec.name}！`, 'gold');
          }
        }
        const after = computePlayerStats(p);
        const newMaxH = AA.DATA.computeMaxHBonds(p);
        if (Number.isFinite(p.hBonds) && newMaxH > p.hBonds) {
          p.hBonds = Math.min(newMaxH, p.hBonds + 1);
        }
        p.hp = after.maxHp;
        p.atp = after.maxAtp;
        ctx.audio.playLevelUp();
        ctx.unlockGlossary('peptide_bond');
        ctx.unlockGlossary('ribosome');
        ctx.toast(`🧬 ${label}（最大HP ${formatMol(prevMaxHp)} → ${formatMol(after.maxHp)}）`, 'gold');
        if (after.spam.hasSpamPenalty) {
          ctx.toast('⚠ 同一アミノ酸3連続以上！凝集ペナルティが発生しました', 'rose');
          ctx.pushChatLog('⚠️ [警告] 同一アミノ酸3連続により凝集ペナルティが発生！', 'warn');
        }
        ctx.saveGame(true);
        ctx.syncHud();
        this.renderRibosomeTab(ctx, el);
      };

      el.querySelectorAll('button[data-toggle-rec]').forEach((btn) => {
        btn.onclick = () => {
          const rId = btn.dataset.toggleRec;
          if (!Array.isArray(p.activeRecipes)) p.activeRecipes = [];
          const idx = p.activeRecipes.indexOf(rId);
          if (idx !== -1) {
            p.activeRecipes.splice(idx, 1);
            ctx.audio.playCancel();
          } else {
            if (p.activeRecipes.length >= AA.DATA.MAX_ACTIVE_RECIPES) {
              ctx.toast(`同時発動枠は最大 ${AA.DATA.MAX_ACTIVE_RECIPES} 枠までです。先に1つ外してください。`, 'rose');
              ctx.audio.playCancel();
              return;
            }
            p.activeRecipes.push(rId);
            ctx.audio.playConfirm();
          }
          const stNew = computePlayerStats(p);
          p.hp = Math.min(p.hp, stNew.maxHp);
          p.atp = Math.min(p.atp, stNew.maxAtp);
          ctx.saveGame(true);
          ctx.syncHud();
          this.renderRibosomeTab(ctx, el);
        };
      });

      el.querySelectorAll('button[data-recipe]').forEach((btn) => {
        btn.onclick = () => {
          const rec = RECIPES.find((r) => r.id === btn.dataset.recipe);
          if (!rec || !rec.pattern) return;
          const seq = resolveRecipeSeq(rec.pattern);
          const cost = sumCost(seq);
          if (!canAfford(cost)) return;
          const prevSt = computePlayerStats(p);
          const prevRecipes = [...prevSt.completedRecipes];
          for (const [k, v] of Object.entries(cost)) p.atoms[k] -= v;
          for (const code of seq) p.chain.push(code);
          applyGrowthFeedback(prevRecipes, prevSt.maxHp, `${rec.name}配列を合成`);
        };
      });

      el.querySelectorAll('button[data-aa]').forEach((btn) => {
        btn.onclick = () => {
          const code = btn.dataset.aa;
          const aa = AMINO_ACIDS[code];
          if (!aa || !canAfford(aa.cost)) return;
          const prevSt = computePlayerStats(p);
          const prevRecipes = [...prevSt.completedRecipes];
          for (const [k, v] of Object.entries(aa.cost)) p.atoms[k] -= v;
          p.chain.push(code);
          if (aa.unlockSkill) {
            ctx.toast(`✨ スキル解放：${SKILLS[aa.unlockSkill].name}！`, 'gold');
          }
          applyGrowthFeedback(prevRecipes, prevSt.maxHp, `${aa.name}(${aa.code})を連結`);
        };
      });

      const trimBtn = document.getElementById('btn-trim-tail');
      if (trimBtn) {
        trimBtn.onclick = () => {
          if (p.chain.length <= 1) return;
          const removed = p.chain.pop();
          const aa = AMINO_ACIDS[removed];
          if (aa) {
            for (const [k, v] of Object.entries(aa.cost)) {
              p.atoms[k] = (p.atoms[k] || 0) + Math.floor(v * 0.5);
            }
          }
          const stAfter = computePlayerStats(p);
          p.hp = Math.min(p.hp, stAfter.maxHp);
          p.atp = Math.min(p.atp, stAfter.maxAtp);
          ctx.audio.playCancel();
          ctx.toast(`✂ 末尾の ${removed} を分解（原子50%返還）`);
          ctx.saveGame(true);
          ctx.syncHud();
          this.renderRibosomeTab(ctx, el);
        };
      }
    },

    renderFoldingTab(ctx, el) {
      const p = ctx.player;
      const { SECONDARY_STRUCTURES, formatMol, computePlayerStats } = AA.DATA;
      const len = p.chain.length;

      const secUnlocked = AA.DATA.isSecondaryUnlocked(p);
      const secCards = ['ALPHA_HELIX', 'BETA_SHEET', 'MIXED_DOMAIN']
        .map((key) => {
          const s = SECONDARY_STRUCTURES[key];
          const unlocked = secUnlocked && len >= s.minLen;
          const isCurrent = p.secondaryStructure === key;
          return `
            <div class="synth-row">
              <div class="synth-info">
                <div class="synth-name">${s.name} ${isCurrent ? '<span class="quest-badge done">適用中</span>' : !secUnlocked ? '<span class="quest-badge warn">🔒 ロック中</span>' : ''}</div>
                <div class="synth-meta">${s.desc}</div>
                <div class="cost-badge">解放条件：${AA.DATA.LEVEL_LOCKS.SECONDARY.label} ＋ 残基数${s.minLen}以上（現在 Lv.${p.level || 1} / ${len}残基）</div>
              </div>
              <button class="action-btn" data-sec="${key}" ${!unlocked || isCurrent ? 'disabled' : ''}>
                ${isCurrent ? '適用中' : secUnlocked ? '切替・獲得' : '🔒 Lv.15+'}
              </button>
            </div>
          `;
        })
        .join('');

      const foldUnlocked = AA.DATA.isFoldingUnlocked(p);
      const canFold = foldUnlocked && len >= 6 && !p.folded;
      const stNow = computePlayerStats(p);
      const hCost = AA.DATA.HBOND_REPAIR_COST;
      const bCost = AA.DATA.PH_BUFFER_CRAFT_COST;
      const canRepair =
        stNow.currentHBonds < stNow.maxHBonds &&
        (p.atoms.H || 0) >= hCost.H &&
        (p.atoms.O || 0) >= hCost.O &&
        (p.atoms.N || 0) >= hCost.N;
      const canCraftBuf =
        (p.atoms.C || 0) >= bCost.C &&
        (p.atoms.H || 0) >= bCost.H &&
        (p.atoms.O || 0) >= bCost.O;
      const phNotNormal = Math.abs(stNow.phStatus.ph - 7.4) >= 0.05;

      el.innerHTML = `
        <div class="card-box" style="border-color:#38bdf8;">
          <h3 style="color:#7dd3fc;">🔧 水素結合の修復（リフォールディング修理）＆ pH緩衝液 調合</h3>
          <div class="synth-row">
            <div class="synth-info">
              <div class="synth-name">
                水素結合耐久度：${stNow.currentHBonds} / ${stNow.maxHBonds} 本
                ${stNow.hBondUnstable ? '<span class="quest-badge warn">⚠ 50%未満：構造不安定デバフ中</span>' : stNow.currentHBonds < stNow.maxHBonds ? '<span class="quest-badge active">一部断裂</span>' : '<span class="quest-badge done">完全安定</span>'}
              </div>
              <div class="synth-meta">被弾でちぎれた水素結合を原子で再形成します（フィールド上では <strong>Rキー</strong> で即修復、シャペロン師匠は無料一括修復）。</div>
              <div class="cost-badge">1本修復コスト: H:${hCost.H} O:${hCost.O} N:${hCost.N}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button id="btn-repair-one" class="action-btn" ${canRepair ? '' : 'disabled'}>1本修復</button>
              <button id="btn-repair-all" class="action-btn" ${canRepair ? '' : 'disabled'}>一括修復</button>
            </div>
          </div>
          <div class="synth-row" style="margin-bottom:0;">
            <div class="synth-info">
              <div class="synth-name">
                周辺環境 pH：${stNow.phStatus.ph.toFixed(1)}（${stNow.phStatus.label}）｜ pH緩衝液 所持: ${p.items.PH_BUFFER || 0}個
              </div>
              <div class="synth-meta">悪性物質リークでpHが崩れた際は <strong>pH緩衝液（Bキー）</strong> で即座に pH 7.4 へ中和できます（安全地帯へ戻っても自動回復）。</div>
              <div class="cost-badge">pH緩衝液 簡易調合コスト: C:${bCost.C} H:${bCost.H} O:${bCost.O}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button id="btn-craft-phbuf" class="action-btn" ${canCraftBuf ? '' : 'disabled'}>＋ 緩衝液を調合</button>
              <button id="btn-use-phbuf" class="action-btn" ${phNotNormal && ((p.items.PH_BUFFER || 0) > 0 || (p.items.BUFFER_SOLUTION || 0) > 0) ? '' : 'disabled'}>中和する(B)</button>
            </div>
          </div>
        </div>
        <div class="card-box">
          <h3>🌀 二次構造の獲得（αヘリックス / βシート）</h3>
          <p>残基数 5 以上になると、ポリペプチド鎖が規則正しく整列して二次構造を獲得できます（何度でも無料で切り替え可能）。</p>
        </div>
        ${secCards}
        <div class="card-box" style="margin-top:12px;border-color:#fbbf24;">
          <h3 style="color:#fbbf24;">✦ エンドコンテンツ①：フォールディング（三次構造化）</h3>
          <p>第3章『ゴルジ体の試練場』のシャペロン師匠に話しかけることで解放。長い鎖を立体的に折り畳み、<strong>HPが劇的に跳ね上がって（×125 → μmol帯）</strong>真の立体リボンモデルへ覚醒します！</p>
          <p>
            解放条件：<strong>${AA.DATA.LEVEL_LOCKS.FOLDING.label}</strong>（現在 Lv.${p.level || 1} / ${foldUnlocked ? '✅ 解放済み' : '🔒 ロック中'}）
            ｜ 必要残基数：<strong>6以上（現在 ${len}）</strong>
          </p>
          <div style="margin-top:8px;">
            <button id="btn-do-fold" class="action-btn" ${canFold ? '' : 'disabled'}>
              ${p.folded ? '✨ 三次構造へ覚醒済み' : '✦ フォールディングを実行する！'}
            </button>
          </div>
        </div>
      `;

      const repOne = document.getElementById('btn-repair-one');
      if (repOne) repOne.onclick = () => { ctx.repairHBond(false); this.renderFoldingTab(ctx, el); };
      const repAll = document.getElementById('btn-repair-all');
      if (repAll) repAll.onclick = () => { ctx.repairHBond(true); this.renderFoldingTab(ctx, el); };
      const craftBtn = document.getElementById('btn-craft-phbuf');
      if (craftBtn) craftBtn.onclick = () => { ctx.craftPhBuffer(); this.renderFoldingTab(ctx, el); };
      const useBufBtn = document.getElementById('btn-use-phbuf');
      if (useBufBtn) useBufBtn.onclick = () => { ctx.usePhBufferQuick(); this.renderFoldingTab(ctx, el); };

      el.querySelectorAll('button[data-sec]').forEach((btn) => {
        btn.onclick = () => {
          const prevMaxH = AA.DATA.computeMaxHBonds(p);
          const key = btn.dataset.sec;
          p.secondaryStructure = key;
          const nextMaxH = AA.DATA.computeMaxHBonds(p);
          if (nextMaxH > prevMaxH) p.hBonds = Math.min(nextMaxH, (p.hBonds ?? prevMaxH) + (nextMaxH - prevMaxH));
          const st = computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          ctx.audio.playLevelUp();
          ctx.unlockGlossary('secondary_structure');
          ctx.toast(`🌀 二次構造「${SECONDARY_STRUCTURES[key].name}」を獲得！HP ${formatMol(st.maxHp)}`, 'gold');
          ctx.pushChatLog(`🎉 [進化] 二次構造「${SECONDARY_STRUCTURES[key].name}」を獲得！(HP ${formatMol(st.maxHp)})`, 'levelup');
          ctx.saveGame(true);
          ctx.syncHud();
          this.renderFoldingTab(ctx, el);
        };
      });

      const foldBtn = document.getElementById('btn-do-fold');
      if (foldBtn) {
        foldBtn.onclick = () => {
          if (!canFold) return;
          const prevMaxH = AA.DATA.computeMaxHBonds(p);
          p.folded = true;
          const nextMaxH = AA.DATA.computeMaxHBonds(p);
          p.hBonds = Math.min(nextMaxH, (p.hBonds ?? prevMaxH) + (nextMaxH - prevMaxH));
          const st = computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          ctx.audio.playRefold();
          ctx.unlockGlossary('chaperone_folding');
          ctx.toast(`✨ フォールディング成功！三次構造タンパク質へ覚醒！（最大HP ${formatMol(st.maxHp)}）`, 'gold');
          ctx.pushChatLog(`🎉 [進化] フォールディング完了！三次構造タンパク質へ覚醒！(HP ${formatMol(st.maxHp)})`, 'levelup');
          ctx.saveGame(true);
          ctx.syncHud();
          this.renderFoldingTab(ctx, el);
        };
      }
    },

    renderCoenzymeTab(ctx, el) {
      const p = ctx.player;
      const { COENZYMES, formatMol, computePlayerStats } = AA.DATA;
      const equipped = p.equippedCoenzymes || [];
      const coUnlocked = AA.DATA.isCoenzymeUnlocked(p);

      const cards = Object.values(COENZYMES)
        .map((co) => {
          const owned = p.ownedCoenzymes.includes(co.id);
          const isEq = equipped.includes(co.id);
          const sources = AA.DATA.getDropSources('coenzyme', co.id);
          const srcHtml = !owned && sources.length > 0
            ? `<div class="cost-badge" style="color:#fde68a;">📍 入手先：${sources.map((s) => s.label).join(' / ')}</div>`
            : '';
          return `
            <div class="synth-row">
              <div class="synth-info">
                <div class="synth-name">
                  <span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${co.color};margin-right:6px;"></span>
                  ${co.name}
                  ${isEq && coUnlocked ? '<span class="quest-badge done">装備中</span>' : owned ? '<span class="quest-badge active">所持</span>' : '<span class="quest-badge locked">未入手</span>'}
                </div>
                <div class="synth-meta">${co.desc}</div>
                ${srcHtml}
              </div>
              <button class="action-btn" data-co="${co.id}" ${owned && coUnlocked ? '' : 'disabled'}>
                ${!coUnlocked ? '🔒 Lv.60+' : isEq ? '外す' : '活性中心へ装備'}
              </button>
            </div>
          `;
        })
        .join('');

      const lockNote = !coUnlocked
        ? `<div class="spam-warn-box">🔒 <strong>補酵素装備スロット未解放</strong>：解放には <strong>${AA.DATA.LEVEL_LOCKS.COENZYME.label}</strong> が必要です（現在 Lv.${p.level || 1}）。</div>`
        : '';

      el.innerHTML = `
        <div class="card-box" style="border-color:#a78bfa;">
          <h3 style="color:#c4b5fd;">💎 エンドコンテンツ②：補酵素・金属イオン装備（ホロ酵素化）</h3>
          <p>活性中心スロット（最大 <strong>2枠</strong>・現在 ${equipped.length}/2）に補酵素を装備すると<strong>ホロ酵素</strong>へ進化し、<strong>mmol 級</strong> へ到達します！</p>
        </div>
        ${lockNote}
        ${cards}
      `;

      el.querySelectorAll('button[data-co]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.co;
          const idx = p.equippedCoenzymes.indexOf(id);
          if (idx !== -1) {
            p.equippedCoenzymes.splice(idx, 1);
            ctx.audio.playCancel();
          } else {
            if (p.equippedCoenzymes.length >= 2) {
              ctx.toast('活性中心スロットは最大2枠です。先にどれかを外してください。', 'rose');
              ctx.audio.playCancel();
              return;
            }
            p.equippedCoenzymes.push(id);
            ctx.audio.playLevelUp();
            ctx.unlockGlossary('coenzyme_holo');
          }
          const st = computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          ctx.toast(`💎 活性中心を更新！最大HP: ${formatMol(st.maxHp)}`, 'gold');
          ctx.saveGame(true);
          ctx.syncHud();
          this.renderCoenzymeTab(ctx, el);
        };
      });
    },

    renderQuestsTab(ctx, el) {
      const p = ctx.player;
      const mainGoal = ctx.getCurrentMainQuestText();
      const subCards = Object.values(AA.DATA.SUB_QUESTS)
        .map((q) => {
          const st = p.quests[q.id] || 'not_started';
          const badge =
            st === 'completed'
              ? '<span class="quest-badge done">達成済み</span>'
              : st === 'not_started'
                ? '<span class="quest-badge locked">未受注</span>'
                : '<span class="quest-badge active">進行中</span>';
          return `
            <div class="card-box">
              <h3>${q.title} ${badge}</h3>
              <p><strong>依頼人：</strong>${q.giver}</p>
              <p>${q.desc}</p>
              <p style="color:#fde68a;"><strong>報酬：</strong>${q.rewardText}</p>
            </div>
          `;
        })
        .join('');

      el.innerHTML = `
        <div class="card-box" style="border-color:#fbbf24;">
          <h3 style="color:#fbbf24;">🎯 メインクエスト</h3>
          <p style="font-size:14px;font-weight:700;">${mainGoal}</p>
        </div>
        ${subCards}
      `;
    },

    renderGlossaryTab(ctx, el) {
      const p = ctx.player;
      const unlocked = p.glossary || [];
      const entries = Object.entries(AA.DATA.GLOSSARY);
      const count = unlocked.length;
      const { MATERIALS, COENZYMES, ITEMS, getDropSources } = AA.DATA;
      const matsOwned = p.materials || {};

      // ドロップ元・出現エリア＆確率一覧（原子S・固有素材・補酵素・章消費アイテム）
      const dropCatalog = [
        { kind: 'atom', id: 'S', name: '硫黄原子 (S)', ownedText: `所持 ${p.atoms.S || 0}`, desc: 'ジスルフィド結合（Cys）に必須。第2章以降で初登場！' },
        ...Object.values(MATERIALS).map((m) => ({
          kind: 'material', id: m.id, name: m.name,
          ownedText: (matsOwned[m.id] || 0) > 0 ? `所持 ${matsOwned[m.id]}` : '未入手',
          desc: m.desc,
        })),
        ...Object.values(COENZYMES).map((c) => ({
          kind: 'coenzyme', id: c.id, name: c.name,
          ownedText: p.ownedCoenzymes.includes(c.id) ? '所持済' : '未入手',
          desc: c.desc,
        })),
        ...['ATP_CAPSULE', 'MOLECULAR_CHAPERONE', 'PH_BUFFER', 'PROTEASE_INHIBITOR'].map((id) => ({
          kind: 'item', id, name: ITEMS[id].name,
          ownedText: `所持 ${p.items[id] || 0}`,
          desc: ITEMS[id].desc,
        })),
      ];

      const dropHtml = dropCatalog
        .map((entry) => {
          const srcs = getDropSources(entry.kind, entry.id);
          const srcText = srcs.length > 0 ? srcs.map((s) => s.label).join(' ／ ') : '探索・クエストで入手';
          const isUnowned = entry.ownedText === '未入手';
          return `
            <div class="glossary-item" style="border-left-color:${isUnowned ? '#fbbf24' : '#10b981'};">
              <div class="glossary-term">
                ${entry.name}
                <span class="quest-badge ${isUnowned ? 'locked' : 'done'}">${entry.ownedText}</span>
              </div>
              <div class="glossary-rpg">📍 入手先：${srcText}</div>
              <div class="glossary-desc">${entry.desc}</div>
            </div>
          `;
        })
        .join('');

      const listHtml = entries
        .map(([id, item]) => {
          if (!unlocked.includes(id)) {
            return `
              <div class="glossary-item" style="opacity:0.45;border-left-color:#475569;">
                <div class="glossary-term">？？？ （未発見の分子メモ）</div>
                <div class="glossary-desc">街のNPCと話したり、成長イベントを起こすと自動的に登録されます。</div>
              </div>
            `;
          }
          return `
            <div class="glossary-item">
              <div class="glossary-term">${item.term}</div>
              <div class="glossary-rpg">${item.rpg}</div>
              <div class="glossary-desc">${item.desc}</div>
            </div>
          `;
        })
        .join('');

      el.innerHTML = `
        <div class="card-box">
          <h3>📦 出現エリア＆ドロップ確率図鑑（素材・補酵素・章アイテム）</h3>
          <p>各章のどの敵から何％の確率でドロップするかを一覧で確認できます。</p>
        </div>
        ${dropHtml}
        <div class="card-box" style="margin-top:12px;">
          <h3>📖 分子メモ（初心者向け用語図鑑） — 登録数 ${count} / ${entries.length}</h3>
          <p>バイオ知識がなくても直感的に楽しめるよう、すべての専門用語を RPG に例えて解説しています。</p>
        </div>
        ${listHtml}
      `;
    },

    update(ctx, dt) {
      this.time += dt;
      // ステータスタブのミニプレビューキャンバスを3D回転アニメーション描画
      if (this.activeTab === 'status') {
        const preview = document.getElementById('menu-preview-canvas');
        if (preview) {
          const g = preview.getContext('2d');
          g.clearRect(0, 0, preview.width, preview.height);
          AA.RIBBON.drawHeroPortrait(g, preview.width / 2, preview.height / 2, ctx.player, this.time, 1.55);
        }
      }
    },

    render(ctx, g) {
      // メニュー表示中も背面のフィールドを静かに表示し続ける
      AA.FieldState.render(ctx, g);
    },

    handleKeyDown(ctx, e) {
      if (e.code === 'Escape' || e.code === 'KeyX') {
        e.preventDefault();
        ctx.audio.playCancel();
        ctx.stateMachine.transition(AA.STATES.FIELD);
      }
    },

    handleKeyUp() {},
  };

  AA.MenuState = MenuState;
})(window);
