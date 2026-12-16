/**
 * MENU 状態（ステータス・リボソーム合成・二次構造/フォールディング・補酵素装備・クエスト・分子メモ図鑑）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const MenuState = {
    enter(ctx, payload = {}) {
      this.activeTab = payload.tab || 'status';
      this.glossaryFilter = this.glossaryFilter || 'all';
      this.time = 0;
      this.bindTabButtons(ctx);
      this.renderTab(ctx);
      ctx.syncHud();
    },

    exit() {
      const tt = document.getElementById('glossary-tooltip');
      if (tt) tt.classList.add('hidden');
    },

    bindTabButtons(ctx) {
      this.syncTabAlertBadges(ctx);
      document.querySelectorAll('#menu-tabs .menu-tab').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
        btn.onclick = () => {
          ctx.audio.playConfirm();
          const tt = document.getElementById('glossary-tooltip');
          if (tt) tt.classList.add('hidden');
          this.activeTab = btn.dataset.tab;
          document.querySelectorAll('#menu-tabs .menu-tab').forEach((b) =>
            b.classList.toggle('active', b.dataset.tab === this.activeTab)
          );
          this.renderTab(ctx);
        };
      });
    },

    syncTabAlertBadges(ctx) {
      const pending = AA.DATA.getPendingEvolution(ctx.player);
      document.querySelectorAll('#menu-tabs .menu-tab').forEach((btn) => {
        const highlight = Boolean(pending && btn.dataset.tab === pending.tab);
        btn.classList.toggle('tab-evo-alert', highlight);
      });
    },

    renderTab(ctx) {
      this.syncTabAlertBadges(ctx);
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
        case 'warp':
          this.renderWarpTab(ctx, container);
          break;
        case 'glossary':
          this.renderGlossaryTab(ctx, container);
          break;
      }
    },

    renderStatusTab(ctx, el) {
      const p = ctx.player;
      const st = AA.DATA.computePlayerStats(p);
      const { formatMol, AMINO_ACIDS, COENZYMES, SECONDARY_STRUCTURES, RECIPES, expForNextLevel } = AA.DATA;
      const skills = AA.DATA.getUnlockedSkills(p);
      const nextExp = expForNextLevel(p.level || 1, p);
      const lvMaxLabel = st.part2LimitBreak ? '∞ (LIMIT BREAK)' : `${st.maxLevel}`;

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
            <h3>🧬 分子ステータス（Lv.${p.level || 1} / ${lvMaxLabel}）</h3>
            <p><strong>進化段階：</strong> ${st.stageName} <span class="quest-badge active">${st.unitName}帯</span>${st.part2LimitBreak ? ' <span class="quest-badge done">🔓LIMIT BREAK</span>' : ''}</p>
            <p><strong>経験値（EXP）：</strong> ${(p.level || 1) >= st.maxLevel ? 'MAX' : `${p.exp || 0} / ${nextExp}`}</p>
            <p><strong>HP（構造安定度）：</strong> ${formatMol(p.hp)} / ${formatMol(st.maxHp)}</p>
            <p><strong>MP（ATP）：</strong> ${Math.floor(p.atp)} / ${st.maxAtp}（ターン回復 +${st.atpRegen}）</p>
            <p><strong>攻撃力（ATK）：</strong> ${formatMol(st.atk)}　<strong>防御力（DEF）：</strong> ${formatMol(st.def)}</p>
            <p><strong>加算強化倍率（上限${st.statCap.toFixed(1)}倍${st.part2LimitBreak ? '・第2部解除済' : ''}）：</strong> HP ×${st.hpMultTotal.toFixed(2)} / ATK ×${st.atkMultTotal.toFixed(2)} / DEF ×${st.defMultTotal.toFixed(2)}</p>
            <p><strong>配列平均 等電点(pI)：</strong> ${pi.avgPI.toFixed(2)} ｜ <strong>pH相性：</strong> ${pi.affinityLabel} ${pi.isIsoelectric ? '<span class="quest-badge active">⚡等電点沈殿 DEF+30%</span>' : ''}</p>
            <p><strong>水素結合：</strong> ${st.currentHBonds} / ${st.maxHBonds} 本 ${st.hBondCritical ? '<span class="quest-badge warn">危険(攻防-50%・レシピ半減)</span>' : st.hBondUnstable ? '<span class="quest-badge warn">不安定(攻防-20%)</span>' : '<span class="quest-badge done">安定</span>'} ｜ <strong>周辺pH：</strong> ${st.phStatus.ph.toFixed(1)} (${st.phStatus.label})</p>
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
        <div class="card-box" style="border-color:rgba(56,189,248,0.45);">
          <h3>⚙ 設定・セーブデータ補正（再テスト用）</h3>
          <div class="synth-row" style="margin-bottom:0;">
            <div class="synth-info">
              <div class="synth-name">現在のステージ適正ランクへステータス再同期（ダウングレード調整）</div>
              <div class="synth-meta">Lv.65未満または Stage 6未突破で早期に mmol 帯へ昇格した既存セーブデータを、適正の三次構造（μmol帯）以下へ安全に再同期します。</div>
            </div>
            <button id="btn-resync-stage-tier" class="action-btn">🔄 ステータス再同期</button>
          </div>
        </div>
      `;

      const resyncBtn = document.getElementById('btn-resync-stage-tier');
      if (resyncBtn) {
        resyncBtn.onclick = () => {
          ctx.resyncStatsToStageTier();
          this.syncTabAlertBadges(ctx);
          this.renderStatusTab(ctx, el);
        };
      }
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

      const getMissingAtoms = (cost) => {
        const missing = [];
        for (const [k, v] of Object.entries(cost)) {
          if (!v || v <= 0) continue;
          const have = p.atoms[k] || 0;
          if (have < v) {
            missing.push({ atom: k, short: v - have, need: v, have });
          }
        }
        return missing;
      };

      // 各レシピの前提条件（レベル・二次構造・三次フォールディング・補酵素装備・配列長/必須残基）を網羅チェック
      const getRecipePrereqCheck = (r, seqToAppend = []) => {
        const missingShort = [];
        const missingLong = [];
        const lv = p.level || 1;
        const reqLv = r.reqLevel || 1;
        if (lv < reqLv) {
          missingShort.push(`Lv.${reqLv}`);
          missingLong.push(`Lv.${reqLv}以上`);
        }

        if (r.requiresSec && !r.requiresSec.includes(p.secondaryStructure)) {
          const wantsAlpha = r.requiresSec.includes('ALPHA_HELIX');
          const wantsBeta = r.requiresSec.includes('BETA_SHEET');
          const secShort = wantsAlpha && !wantsBeta ? 'αヘリックス' : wantsBeta && !wantsAlpha ? 'βシート' : '二次構造';
          const secLong = wantsAlpha && !wantsBeta
            ? '二次構造（αヘリックスまたは複合ドメイン）'
            : wantsBeta && !wantsAlpha
              ? '二次構造（βシートまたは複合ドメイン）'
              : '二次構造の進化';
          missingShort.push(secShort);
          missingLong.push(secLong);
        }

        if (r.requiresFolded && !p.folded) {
          missingShort.push('フォールディング');
          missingLong.push('フォールディング済');
        }

        if (r.requiresCoenzyme) {
          const eq = AA.DATA.isCoenzymeUnlocked(p) ? (p.equippedCoenzymes || []) : [];
          if (!eq.includes(r.requiresCoenzyme)) {
            const shortMap = { MG_ION: 'Mg²⁺装備', HEME_IRON: 'ヘム鉄装備', ZINC_ION: 'Zn²⁺装備', CA_ION: 'Ca²⁺装備' };
            const coName = AA.DATA.COENZYMES[r.requiresCoenzyme]?.name || r.requiresCoenzyme;
            missingShort.push(shortMap[r.requiresCoenzyme] || `${coName.split('（')[0]}装備`);
            missingLong.push(`${coName}を装備`);
          }
        }

        const seqAlreadyInChain = !r.pattern || AA.DATA.matchSequencePattern(p.chain, r.pattern);
        const projectedLen = p.chain.length + (seqAlreadyInChain ? 0 : seqToAppend.length);
        if (r.minLen && projectedLen < r.minLen) {
          missingShort.push(`残基${r.minLen}+`);
          missingLong.push(`配列長${r.minLen}残基以上（現在${p.chain.length}残基）`);
        }

        if (r.requiresAnyAA) {
          const hasAny = r.requiresAnyAA.some((c) => p.chain.includes(c) || (!seqAlreadyInChain && seqToAppend.includes(c)));
          if (!hasAny) {
            missingShort.push(`${r.requiresAnyAA.join('/')}含有`);
            missingLong.push(`${r.requiresAnyAA.join('または')}を配列に含めた状態`);
          }
        }

        return {
          ok: missingLong.length === 0,
          seqAlreadyInChain,
          missingShort,
          missingLong,
          reasonMessage: missingLong.length > 0
            ? `⚠️ 条件未達：${missingLong.join('かつ')}にする必要があります`
            : '',
        };
      };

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
            const eligible = (st.completedRecipes || []).includes(r.id);
            const isEquipped = (st.activeRecipes || []).includes(r.id);
            const seq = r.pattern ? resolveRecipeSeq(r.pattern) : [];
            const cost = r.pattern ? sumCost(seq) : { C: 0, H: 0, O: 0, N: 0, S: 0 };
            const prereq = getRecipePrereqCheck(r, seq);
            const missingAtoms = r.pattern && !prereq.seqAlreadyInChain ? getMissingAtoms(cost) : [];

            let actionHtml = '';
            let costLine = '';
            if (eligible) {
              actionHtml = `<button class="action-btn" data-toggle-rec="${r.id}">${isEquipped ? '外す' : '＋ 枠にセット'}</button>`;
            } else if (!prereq.ok) {
              const lockBtnLabel = `🔒 要 ${prereq.missingShort.join(' & ')}`;
              if (r.pattern && !prereq.seqAlreadyInChain) {
                costLine = `<div class="cost-badge">配列一括コスト: ${formatCost(cost)} ｜🔒 不足条件: ${prereq.missingShort.join('・')}</div>`;
              } else {
                costLine = `<div class="cost-badge" style="color:#fda4af;">🔒 不足条件: ${prereq.missingLong.join(' / ')}</div>`;
              }
              actionHtml = `<button class="action-btn btn-locked" data-recipe="${r.id}" data-lock-reason="要 ${prereq.missingLong.join(' & ')}" aria-disabled="true">${lockBtnLabel}</button>`;
            } else if (r.pattern && !prereq.seqAlreadyInChain) {
              const atomsOk = missingAtoms.length === 0;
              const shortText = missingAtoms.map((m) => m.atom).join('・');
              const detailText = missingAtoms.map((m) => `${m.atom}あと${m.short}`).join(' / ');
              costLine = `<div class="cost-badge">配列一括コスト: ${formatCost(cost)}${atomsOk ? '' : ` ｜⚠ 原子不足(${shortText})`}</div>`;
              actionHtml = atomsOk
                ? `<button class="action-btn" data-recipe="${r.id}">＋ 配列一括合成</button>`
                : `<button class="action-btn btn-locked" data-recipe="${r.id}" data-lock-reason="原子不足：${detailText}" aria-disabled="true">🔒 原子不足 (${shortText})</button>`;
            } else {
              actionHtml = `<button class="action-btn btn-locked" data-recipe="${r.id}" aria-disabled="true">🔒 条件確認</button>`;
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
                : !prereq.ok && prereq.seqAlreadyInChain && r.pattern
                  ? `<span class="quest-badge warn">🔒 配列済・条件未達</span>`
                  : !prereq.ok
                    ? `<span class="quest-badge warn">🔒 条件未達 (Lv.${r.reqLevel}+)</span>`
                    : `<span class="quest-badge locked">未作成 (合成可能)</span>`;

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
          const miss = getMissingAtoms(aa.cost);
          const ok = miss.length === 0;
          const missReason = miss.map((m) => `${m.atom}あと${m.short}`).join(' / ');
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
              <button class="action-btn ${ok ? '' : 'btn-locked'}" data-aa="${aa.code}" ${ok ? '' : `data-lock-reason="原子不足：${missReason}" aria-disabled="true"`}>${ok ? '＋連結' : '🔒 原子不足'}</button>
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
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button id="btn-trim-tail" class="mini-btn danger" ${p.chain.length <= 1 ? 'disabled data-lock-reason="先頭のMetは分解できません"' : ''}>✂ 末尾1残基を分解（原子50%返還）</button>
              <button id="btn-reset-chain" class="mini-btn danger" ${p.chain.length <= 1 ? 'disabled data-lock-reason="配列が初期状態(Metのみ)です"' : ''}>🗑 配列全リセット (1秒長押し)</button>
            </div>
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

      const applyGrowthFeedback = (prevRecipes, prevMaxHp, label, targetRecipeId = null) => {
        if (!Array.isArray(p.activeRecipes)) p.activeRecipes = [];
        if (!Array.isArray(p.rewardedRecipes)) p.rewardedRecipes = [];
        const preAfter = computePlayerStats(p);
        // トリミング等で条件を外れた古い枠を整理し、空き枠を正確に判定
        p.activeRecipes = p.activeRecipes.filter((id) => preAfter.completedRecipes.includes(id));
        const autoEquippedNames = [];
        const waitingFullNames = [];

        // 対象レシピがあれば最優先で装備枠に自動セット
        const completedList = [...preAfter.completedRecipes];
        if (targetRecipeId && completedList.includes(targetRecipeId)) {
          completedList.splice(completedList.indexOf(targetRecipeId), 1);
          completedList.unshift(targetRecipeId);
        }

        for (const rId of completedList) {
          const isNew = !prevRecipes.includes(rId) || rId === targetRecipeId;
          if (!isNew) continue;
          const rec = RECIPES.find((x) => x.id === rId);
          if (!p.activeRecipes.includes(rId)) {
            if (p.activeRecipes.length < AA.DATA.MAX_ACTIVE_RECIPES) {
              p.activeRecipes.push(rId);
              if (rec) autoEquippedNames.push(rec.name);
            } else if (rec) {
              waitingFullNames.push(rec.name);
            }
          }
          if (rec && !p.rewardedRecipes.includes(rId)) {
            p.rewardedRecipes.push(rId);
            const bonusExp = rec.tier === 1 ? 80 : rec.tier === 2 ? 240 : 550;
            const lvUp = AA.DATA.grantExp(p, bonusExp);
            ctx.pushChatLog(`🧬 [レシピ達成] ${rec.name} が有効化！(+${bonusExp} EXP)`, 'recipe');
            if (lvUp > 0) ctx.pushChatLog(`🎉 [LEVEL UP] Lv.${p.level} に到達！`, 'levelup');
          }
          if (rec && !prevRecipes.includes(rId)) {
            ctx.toast(`🏆 実在レシピ完成：【Tier ${rec.tier}】${rec.name}！`, 'gold');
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
        if (autoEquippedNames.length > 0) {
          const eqMsg = `✨ [自動装備] ${autoEquippedNames.join('・')} をアクティブ枠（${after.activeRecipes.length}/${AA.DATA.MAX_ACTIVE_RECIPES}）にセットした！`;
          ctx.toast(eqMsg, 'gold');
          ctx.pushChatLog(eqMsg, 'recipe');
        } else if (waitingFullNames.length > 0) {
          const waitMsg = `ℹ️ ${waitingFullNames.join('・')} は合成完了（装備枠 ${AA.DATA.MAX_ACTIVE_RECIPES}/${AA.DATA.MAX_ACTIVE_RECIPES} が満杯のため待機中：「外す」で入替可能）`;
          ctx.toast(waitMsg);
          ctx.pushChatLog(waitMsg, 'obtain');
        }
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
          const curEligible = AA.DATA.evaluateRecipes(p);
          p.activeRecipes = p.activeRecipes.filter((id) => curEligible.includes(id));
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
          if (!rec) return;
          const seq = rec.pattern ? resolveRecipeSeq(rec.pattern) : [];
          const prereq = getRecipePrereqCheck(rec, seq);

          // 1. 前提条件（レベル・二次/三次構造・補酵素等）未達チェック＆理由通知
          if (!prereq.ok) {
            ctx.audio.playCancel();
            ctx.toast(prereq.reasonMessage, 'rose');
            ctx.pushChatLog(prereq.reasonMessage, 'warn');
            return;
          }

          if (!rec.pattern || prereq.seqAlreadyInChain) {
            // 配列不要または既に配列を含み条件達成済みの場合は即再評価して反映
            const prevSt = computePlayerStats(p);
            applyGrowthFeedback([...prevSt.completedRecipes], prevSt.maxHp, `${rec.name}を有効化`, rec.id);
            return;
          }

          // 2. 原子コスト不足チェック＆不足原子名通知
          const cost = sumCost(seq);
          const missingAtoms = getMissingAtoms(cost);
          if (missingAtoms.length > 0) {
            const detail = missingAtoms.map((m) => `${m.atom}原子(あと${m.short})`).join('、');
            const msg = `⚠️ 原子不足（${rec.name}）：${detail} が足りません`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }

          // 3. 合成実行＆自動装備＋即時再描画
          const prevSt = computePlayerStats(p);
          const prevRecipes = [...prevSt.completedRecipes];
          for (const [k, v] of Object.entries(cost)) p.atoms[k] -= v;
          for (const code of seq) p.chain.push(code);
          applyGrowthFeedback(prevRecipes, prevSt.maxHp, `${rec.name}配列を合成`, rec.id);
        };
      });

      el.querySelectorAll('button[data-aa]').forEach((btn) => {
        btn.onclick = () => {
          const code = btn.dataset.aa;
          const aa = AMINO_ACIDS[code];
          if (!aa) return;
          const missingAtoms = getMissingAtoms(aa.cost);
          if (missingAtoms.length > 0) {
            const detail = missingAtoms.map((m) => `${m.atom}原子(あと${m.short})`).join('、');
            const msg = `⚠️ 原子不足（${aa.name}）：${detail} が足りません`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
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
      const resetChainBtn = document.getElementById('btn-reset-chain');
      if (resetChainBtn && AA.UIFX && p.chain.length > 1) {
        AA.UIFX.bindHoldButton(resetChainBtn, {
          durationMs: 1000,
          onComplete: () => {
            if (p.chain.length <= 1) return;
            const removedCount = p.chain.length - 1;
            while (p.chain.length > 1) {
              const removed = p.chain.pop();
              const aa = AMINO_ACIDS[removed];
              if (aa) {
                for (const [k, v] of Object.entries(aa.cost)) {
                  p.atoms[k] = (p.atoms[k] || 0) + Math.floor(v * 0.5);
                }
              }
            }
            p.activeRecipes = [];
            const stAfter = computePlayerStats(p);
            p.hp = Math.min(p.hp, stAfter.maxHp);
            p.atp = Math.min(p.atp, stAfter.maxAtp);
            ctx.audio.playCancel();
            ctx.toast(`🗑 配列を全リセットしました（${removedCount}残基分解・原子50%返還）`, 'rose');
            ctx.pushChatLog(`🗑 [配列リセット] ${removedCount}残基を分解し、初期配列 Met-01 へ戻した`, 'warn');
            ctx.saveGame(true);
            ctx.syncHud();
            this.renderRibosomeTab(ctx, el);
          },
        });
      }
    },

    renderFoldingTab(ctx, el) {
      const p = ctx.player;
      const { SECONDARY_STRUCTURES, LEVEL_LOCKS, formatMol, computePlayerStats } = AA.DATA;
      const len = p.chain.length;
      const lv = p.level || 1;

      const formatAtomCost = (cost) =>
        Object.entries(cost || {})
          .filter(([, v]) => v > 0)
          .map(([k, v]) => `${k}:${v}`)
          .join(' ');
      const getMissingAtoms = (cost) => {
        const out = [];
        for (const [k, v] of Object.entries(cost || {})) {
          if (!v || v <= 0) continue;
          const have = p.atoms[k] || 0;
          if (have < v) out.push(`${k}原子(あと${v - have})`);
        }
        return out;
      };
      const spendAtoms = (cost) => {
        for (const [k, v] of Object.entries(cost || {})) {
          if (v > 0) p.atoms[k] = Math.max(0, (p.atoms[k] || 0) - v);
        }
      };

      const secUnlocked = AA.DATA.isSecondaryUnlocked(p);
      const isFirstSec = !p.secondaryStructure || p.secondaryStructure === 'NONE';
      const secCost = isFirstSec ? LEVEL_LOCKS.SECONDARY.atomCost : {};
      const secMissingAtoms = getMissingAtoms(secCost);
      const secCards = ['ALPHA_HELIX', 'BETA_SHEET', 'MIXED_DOMAIN']
        .map((key) => {
          const s = SECONDARY_STRUCTURES[key];
          const isCurrent = p.secondaryStructure === key;
          const ready = !isCurrent && secUnlocked && len >= s.minLen && secMissingAtoms.length === 0;
          let btnLabel = '切替・獲得';
          let lockReason = '';
          if (isCurrent) btnLabel = '適用中';
          else if (!secUnlocked) { btnLabel = `🔒 要 Lv.${LEVEL_LOCKS.SECONDARY.level}`; lockReason = `要 Lv.${LEVEL_LOCKS.SECONDARY.level}以上（現在 Lv.${lv}）`; }
          else if (len < s.minLen) { btnLabel = `🔒 要 残基${s.minLen}+`; lockReason = `要 配列長${s.minLen}残基以上（現在 ${len}残基）`; }
          else if (secMissingAtoms.length > 0) { btnLabel = '🔒 原子不足'; lockReason = `原子不足：${secMissingAtoms.join(' / ')}`; }
          else if (isFirstSec) btnLabel = '✨ 二次構造へ進化';
          return `
            <div class="synth-row">
              <div class="synth-info">
                <div class="synth-name">${s.name} ${isCurrent ? '<span class="quest-badge done">適用中</span>' : !secUnlocked ? `<span class="quest-badge warn">🔒 Lv.${LEVEL_LOCKS.SECONDARY.level}未達</span>` : isFirstSec ? '<span class="quest-badge active">進化可能(nmol)</span>' : ''}</div>
                <div class="synth-meta">${s.desc}</div>
                <div class="cost-badge">条件：Lv.${LEVEL_LOCKS.SECONDARY.level}以上 ＋ 残基${s.minLen}以上（現在 Lv.${lv} / ${len}残基）${isFirstSec ? ` ｜初回コスト: ${formatAtomCost(secCost)}` : ' ｜切替無料'}</div>
              </div>
              <button class="action-btn ${isCurrent ? '' : ready ? '' : 'btn-locked'}" data-sec="${key}" ${lockReason ? `data-lock-reason="${lockReason}"` : ''} ${isCurrent ? 'disabled' : ready ? '' : 'aria-disabled="true"'}>
                ${btnLabel}
              </button>
            </div>
          `;
        })
        .join('');

      const foldUnlocked = AA.DATA.isFoldingUnlocked(p);
      const foldCost = LEVEL_LOCKS.FOLDING.atomCost;
      const foldMissingAtoms = getMissingAtoms(foldCost);
      const canFold = !p.folded && foldUnlocked && len >= LEVEL_LOCKS.FOLDING.minLen && foldMissingAtoms.length === 0;
      let foldBtnLabel = '✦ フォールディングを実行する！';
      let foldLockReason = '';
      if (p.folded) foldBtnLabel = '✨ 三次構造へ覚醒済み（μmol帯）';
      else if (!foldUnlocked) { foldBtnLabel = `🔒 要 Lv.${LEVEL_LOCKS.FOLDING.level}`; foldLockReason = `要 Lv.${LEVEL_LOCKS.FOLDING.level}以上（現在 Lv.${lv}）`; }
      else if (len < LEVEL_LOCKS.FOLDING.minLen) { foldBtnLabel = `🔒 要 残基${LEVEL_LOCKS.FOLDING.minLen}+`; foldLockReason = `要 残基${LEVEL_LOCKS.FOLDING.minLen}以上（現在 ${len}残基）`; }
      else if (foldMissingAtoms.length > 0) { foldBtnLabel = '🔒 原子不足'; foldLockReason = `原子不足：${foldMissingAtoms.join(' / ')}`; }

      const holoLvOk = lv >= LEVEL_LOCKS.COENZYME.level;
      const holoStage6Ok = Boolean(p.flags && p.flags[LEVEL_LOCKS.COENZYME.requiredFlag]);
      const canUnlockHolo = AA.DATA.canUnlockCoenzyme(p);
      const holoUnlocked = AA.DATA.isCoenzymeUnlocked(p);
      const holoCost = LEVEL_LOCKS.COENZYME.atomCost;
      const holoMissingAtoms = getMissingAtoms(holoCost);
      const canActivateHolo = !holoUnlocked && canUnlockHolo && holoMissingAtoms.length === 0;
      const holoMissingPrereqs = [];
      if (!holoLvOk) holoMissingPrereqs.push(`Lv.${LEVEL_LOCKS.COENZYME.level}以上（現在 Lv.${lv}）`);
      if (!holoStage6Ok) holoMissingPrereqs.push('Stage 6（ミトコンドリア内膜）中ボス撃破');
      let holoBtnLabel = '💎 活性ポケット拡張（ホロ酵素化）を実行';
      let holoLockReason = '';
      if (holoUnlocked) holoBtnLabel = '✨ 解放済み → 補酵素装備タブへ';
      else if (!canUnlockHolo) {
        holoBtnLabel = '🔒 要 Lv.65 & Stage 6突破';
        holoLockReason = `条件未達：${holoMissingPrereqs.join(' ＆ ')}`;
      } else if (holoMissingAtoms.length > 0) {
        holoBtnLabel = '🔒 原子不足';
        holoLockReason = `原子不足：${holoMissingAtoms.join(' / ')}`;
      }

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
                ${stNow.hBondCritical ? '<span class="quest-badge warn">⚠ 40%未満：攻防-50%＆レシピ効果半減</span>' : stNow.hBondUnstable ? '<span class="quest-badge warn">⚠ 70%未満：攻防-20%低下中</span>' : stNow.currentHBonds < stNow.maxHBonds ? '<span class="quest-badge active">一部断裂</span>' : '<span class="quest-badge done">完全安定</span>'}
              </div>
              <div class="synth-meta">H結合70%未満で攻防-20%、40%未満で攻防-50%＆レシピ効果半減（フィールドは <strong>Rキー</strong>、ボス戦は分子シャペロン／再フォールディングで修復）。</div>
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
              <div class="synth-meta">正常域（pH 7.2〜7.6）を外れると毎ターン/毎秒5%の変性スリップ＆ATP消費1.5倍！<strong>pH緩衝液（Bキー）</strong>で即中和しよう。</div>
              <div class="cost-badge">pH緩衝液 簡易調合コスト: C:${bCost.C} H:${bCost.H} O:${bCost.O}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button id="btn-craft-phbuf" class="action-btn" ${canCraftBuf ? '' : 'disabled'}>＋ 緩衝液を調合</button>
              <button id="btn-use-phbuf" class="action-btn" ${phNotNormal && ((p.items.PH_BUFFER || 0) > 0 || (p.items.BUFFER_SOLUTION || 0) > 0) ? '' : 'disabled'}>中和する(B)</button>
            </div>
          </div>
        </div>
        <div class="card-box">
          <h3>🌀 進化①：二次構造の獲得（nmol 昇格 ｜ Lv.${LEVEL_LOCKS.SECONDARY.level}+）</h3>
          <p>Lv.${LEVEL_LOCKS.SECONDARY.level}以上＋残基数5以上＋初回原子コストで二次構造（<strong>nmol帯</strong>）へ進化！一度獲得すればα/β/複合の切替は何度でも無料です。</p>
        </div>
        ${secCards}
        <div class="card-box" style="margin-top:12px;border-color:#fbbf24;">
          <h3 style="color:#fbbf24;">✦ 進化②：フォールディング（三次構造化・μmol 昇格 ｜ Lv.${LEVEL_LOCKS.FOLDING.level}+）</h3>
          <p>Lv.${LEVEL_LOCKS.FOLDING.level}以上でいつでも実行可能！長い鎖を立体的に折り畳み、<strong>HPが一気に μmol 帯へ覚醒</strong>して Stage 4〜6 ボスの「単位の壁」を突破できます！</p>
          <p>
            解放条件：<strong>${LEVEL_LOCKS.FOLDING.label}</strong>（現在 Lv.${lv} / ${len}残基 ｜ ${p.folded ? '✅ 覚醒済み' : foldUnlocked ? '✨ 進化可能' : '🔒 レベル不足'}）
          </p>
          <div style="margin-top:8px;">
            <button id="btn-do-fold" class="action-btn ${p.folded ? '' : canFold ? '' : 'btn-locked'}" ${foldLockReason ? `data-lock-reason="${foldLockReason}"` : ''} ${p.folded ? 'disabled' : canFold ? '' : 'aria-disabled="true"'}>
              ${foldBtnLabel}
            </button>
          </div>
        </div>
        <div class="card-box" style="margin-top:12px;border-color:#a78bfa;">
          <h3 style="color:#c4b5fd;">💎 進化③：活性ポケット拡張（ホロ酵素化・mmol 昇格 ｜ Lv.${LEVEL_LOCKS.COENZYME.level}+ ＆ Stage 6突破）</h3>
          <p>Lv.${LEVEL_LOCKS.COENZYME.level}以上かつ Stage 6（ミトコンドリア内膜）の中ボス撃破で活性ポケットを拡張！Stage 6以降で入手した補酵素を装備すると <strong>mmol 帯</strong> へ昇格し、Stage 7〜8 ボスに対抗できます！</p>
          <p>
            解放条件：<strong>${LEVEL_LOCKS.COENZYME.label}</strong><br />
            達成状況：Lv.${lv}/${LEVEL_LOCKS.COENZYME.level}（${holoLvOk ? '✅達成' : '🔒未達'}）｜ Stage 6中ボス撃破（${holoStage6Ok ? '✅突破済' : '🔒未突破'}）｜ ${holoUnlocked ? '✨ 解放済み' : canUnlockHolo ? '✨ 進化可能' : '🔒 ロック中'}
          </p>
          <div style="margin-top:8px;">
            <button id="btn-unlock-holo" class="action-btn ${holoUnlocked || canActivateHolo ? '' : 'btn-locked'}" ${holoLockReason ? `data-lock-reason="${holoLockReason}"` : ''} ${holoUnlocked || canActivateHolo ? '' : 'aria-disabled="true"'}>
              ${holoBtnLabel}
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
          const key = btn.dataset.sec;
          const s = SECONDARY_STRUCTURES[key];
          if (!s || p.secondaryStructure === key) return;
          if (!secUnlocked) {
            const msg = `⚠️ 条件未達：二次構造（nmol昇格）には Lv.${LEVEL_LOCKS.SECONDARY.level}以上 が必要です（現在 Lv.${lv}）`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          if (len < s.minLen) {
            const msg = `⚠️ 条件未達：${s.name}には配列長 ${s.minLen}残基以上 が必要です（現在 ${len}残基）`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          if (isFirstSec && secMissingAtoms.length > 0) {
            const msg = `⚠️ 原子不足（二次構造進化）：${secMissingAtoms.join('、')} が足りません`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          if (isFirstSec) spendAtoms(secCost);
          const prevMaxH = AA.DATA.computeMaxHBonds(p);
          p.secondaryStructure = key;
          const nextMaxH = AA.DATA.computeMaxHBonds(p);
          if (nextMaxH > prevMaxH) p.hBonds = Math.min(nextMaxH, (p.hBonds ?? prevMaxH) + (nextMaxH - prevMaxH));
          const st = computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          ctx.audio.playLevelUp();
          ctx.unlockGlossary('secondary_structure');
          ctx.toast(`🌀 二次構造「${s.name}」を獲得！HP ${formatMol(st.maxHp)}（${st.unitName}帯）`, 'gold');
          ctx.pushChatLog(`🎉 [進化] 二次構造「${s.name}」へ進化！(HP ${formatMol(st.maxHp)})`, 'levelup');
          ctx.saveGame(true);
          ctx.syncHud();
          this.syncTabAlertBadges(ctx);
          this.renderFoldingTab(ctx, el);
        };
      });

      const foldBtn = document.getElementById('btn-do-fold');
      if (foldBtn) {
        foldBtn.onclick = () => {
          if (p.folded) return;
          if (!foldUnlocked) {
            const msg = `⚠️ 条件未達：フォールディング（μmol昇格）には Lv.${LEVEL_LOCKS.FOLDING.level}以上 が必要です（現在 Lv.${lv}）`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          if (len < LEVEL_LOCKS.FOLDING.minLen) {
            const msg = `⚠️ 条件未達：フォールディングには配列長 ${LEVEL_LOCKS.FOLDING.minLen}残基以上 が必要です（現在 ${len}残基）`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          if (foldMissingAtoms.length > 0) {
            const msg = `⚠️ 原子不足（フォールディング）：${foldMissingAtoms.join('、')} が足りません`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          spendAtoms(foldCost);
          const prevMaxH = AA.DATA.computeMaxHBonds(p);
          p.folded = true;
          p.flags.folding_unlocked = true;
          const nextMaxH = AA.DATA.computeMaxHBonds(p);
          p.hBonds = Math.min(nextMaxH, (p.hBonds ?? prevMaxH) + (nextMaxH - prevMaxH));
          const st = computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          ctx.audio.playRefold();
          ctx.unlockGlossary('chaperone_folding');
          ctx.toast(`✨ フォールディング成功！三次構造タンパク質へ覚醒！（最大HP ${formatMol(st.maxHp)}）`, 'gold');
          ctx.pushChatLog(`🎉 [進化] フォールディング完了！μmol帯の三次構造へ覚醒！(HP ${formatMol(st.maxHp)})`, 'levelup');
          ctx.saveGame(true);
          ctx.syncHud();
          this.syncTabAlertBadges(ctx);
          this.renderFoldingTab(ctx, el);
        };
      }

      const holoBtn = document.getElementById('btn-unlock-holo');
      if (holoBtn) {
        holoBtn.onclick = () => {
          if (holoUnlocked) {
            ctx.audio.playConfirm();
            this.activeTab = 'coenzyme';
            document.querySelectorAll('#menu-tabs .menu-tab').forEach((b) =>
              b.classList.toggle('active', b.dataset.tab === this.activeTab)
            );
            this.renderTab(ctx);
            return;
          }
          if (!canUnlockHolo) {
            const msg = `⚠️ 条件未達（活性ポケット拡張）：${holoMissingPrereqs.join(' ＆ ')} が必要です`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          if (holoMissingAtoms.length > 0) {
            const msg = `⚠️ 原子不足（ホロ酵素化）：${holoMissingAtoms.join('、')} が足りません`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          spendAtoms(holoCost);
          p.flags.holo_unlocked = true;
          ctx.audio.playLevelUp();
          ctx.unlockGlossary('coenzyme_holo');
          ctx.toast('💎 ホロ酵素化完了！「補酵素装備」タブから補酵素をセットして mmol 帯へ昇格しよう！', 'gold');
          ctx.pushChatLog('🎉 [進化] ホロ酵素化（活性ポケット解放）完了！補酵素装備で mmol 帯へ昇格できます！', 'levelup');
          ctx.saveGame(true);
          ctx.syncHud();
          this.syncTabAlertBadges(ctx);
          this.renderFoldingTab(ctx, el);
        };
      }
    },

    renderCoenzymeTab(ctx, el) {
      const p = ctx.player;
      const { COENZYMES, LEVEL_LOCKS, formatMol, computePlayerStats } = AA.DATA;
      const equipped = p.equippedCoenzymes || [];
      const coUnlocked = AA.DATA.isCoenzymeUnlocked(p);
      const canUnlockHolo = AA.DATA.canUnlockCoenzyme(p);
      const stage6Ok = Boolean(p.flags && p.flags[LEVEL_LOCKS.COENZYME.requiredFlag]);
      const holoCost = LEVEL_LOCKS.COENZYME.atomCost;
      const missingHoloAtoms = Object.entries(holoCost)
        .filter(([k, v]) => v > 0 && (p.atoms[k] || 0) < v)
        .map(([k, v]) => `${k}原子(あと${v - (p.atoms[k] || 0)})`);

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
              <button class="action-btn" data-co="${co.id}" ${!coUnlocked ? `data-lock-reason="要 Lv.${LEVEL_LOCKS.COENZYME.level}以上 ＆ Stage 6突破 ＋ 活性ポケット拡張"` : !owned ? `data-lock-reason="未入手（Stage 6以降のドロップ/宝箱/ボスから入手）"` : ''} ${owned && coUnlocked ? '' : 'disabled'}>
                ${!coUnlocked ? '🔒 要 Lv.65 & Stage 6突破' : isEq ? '外す' : '活性中心へ装備'}
              </button>
            </div>
          `;
        })
        .join('');

      const lockNote = !coUnlocked
        ? `<div class="spam-warn-box" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
             <div>🔒 <strong>活性ポケット（補酵素装備スロット）未解放</strong>：解放には <strong>${LEVEL_LOCKS.COENZYME.label}</strong> が必要です（現在 Lv.${p.level || 1} ｜ Stage 6：${stage6Ok ? '✅突破済' : '🔒未突破'}）。</div>
             ${canUnlockHolo ? `<button id="btn-co-unlock-holo" class="action-btn ${missingHoloAtoms.length === 0 ? '' : 'btn-locked'}" ${missingHoloAtoms.length === 0 ? '' : 'aria-disabled="true"'}>${missingHoloAtoms.length === 0 ? '💎 今すぐ活性ポケット拡張' : '🔒 原子不足'}</button>` : `<button id="btn-co-unlock-holo" class="action-btn btn-locked" aria-disabled="true" data-lock-reason="要 Lv.65以上 ＆ Stage 6中ボス撃破">🔒 要 Lv.65 & Stage 6突破</button>`}
           </div>`
        : '';

      el.innerHTML = `
        <div class="card-box" style="border-color:#a78bfa;">
          <h3 style="color:#c4b5fd;">💎 エンドコンテンツ②：補酵素・金属イオン装備（ホロ酵素化）</h3>
          <p>活性中心スロット（最大 <strong>2枠</strong>・現在 ${equipped.length}/2）に補酵素を装備すると<strong>ホロ酵素</strong>へ進化し、<strong>mmol 級</strong> へ到達します！</p>
        </div>
        ${lockNote}
        ${cards}
      `;

      const coUnlockBtn = document.getElementById('btn-co-unlock-holo');
      if (coUnlockBtn) {
        coUnlockBtn.onclick = () => {
          if (!canUnlockHolo) {
            const miss = [];
            if ((p.level || 1) < LEVEL_LOCKS.COENZYME.level) miss.push(`Lv.${LEVEL_LOCKS.COENZYME.level}以上（現在 Lv.${p.level || 1}）`);
            if (!stage6Ok) miss.push('Stage 6（ミトコンドリア内膜）中ボス撃破');
            const msg = `⚠️ 条件未達（活性ポケット拡張）：${miss.join(' ＆ ')} が必要です`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          if (missingHoloAtoms.length > 0) {
            const msg = `⚠️ 原子不足（ホロ酵素化）：${missingHoloAtoms.join('、')} が足りません`;
            ctx.audio.playCancel();
            ctx.toast(msg, 'rose');
            ctx.pushChatLog(msg, 'warn');
            return;
          }
          for (const [k, v] of Object.entries(holoCost)) {
            if (v > 0) p.atoms[k] = Math.max(0, (p.atoms[k] || 0) - v);
          }
          p.flags.holo_unlocked = true;
          ctx.audio.playLevelUp();
          ctx.unlockGlossary('coenzyme_holo');
          ctx.toast('💎 ホロ酵素化完了！所持している補酵素を装備して mmol 帯へ昇格しよう！', 'gold');
          ctx.pushChatLog('🎉 [進化] ホロ酵素化（活性ポケット解放）完了！補酵素装備で mmol 帯へ昇格できます！', 'levelup');
          ctx.saveGame(true);
          ctx.syncHud();
          this.syncTabAlertBadges(ctx);
          this.renderCoenzymeTab(ctx, el);
        };
      }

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
          this.syncTabAlertBadges(ctx);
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
      const { ATOMS, MATERIALS, COENZYMES, ITEMS, getDropSources } = AA.DATA;
      const matsOwned = p.materials || {};
      const activeFilter = this.glossaryFilter || 'all';

      const RARITY_LABELS = {
        common: 'COMMON',
        uncommon: 'UNCOMMON',
        rare: 'RARE',
        legendary: 'LEGENDARY',
      };

      const ITEM_ICONS = {
        ATP_CAPSULE: { icon: '⚡', color: '#38bdf8', rarity: 'common' },
        PH_BUFFER: { icon: '🧪', color: '#34d399', rarity: 'uncommon' },
        MOLECULAR_CHAPERONE: { icon: '🔧', color: '#fbbf24', rarity: 'uncommon' },
        PROTEASE_INHIBITOR: { icon: '⚔', color: '#c084fc', rarity: 'rare' },
        BUFFER_SOLUTION: { icon: '💧', color: '#6ee7b7', rarity: 'uncommon' },
        CATALYST_BOOST: { icon: '🔥', color: '#fb923c', rarity: 'rare' },
      };

      const MAT_ICONS = {
        VITAMIN_B6: { icon: 'B6', rarity: 'rare' },
        ATP_SYNTHASE_SHARD: { icon: 'F₀', rarity: 'rare' },
        POLAR_FRAGMENT: { icon: 'OH', rarity: 'uncommon' },
        IONIC_RING_MAT: { icon: '⬡', rarity: 'uncommon' },
        OLIGOSACCHARIDE: { icon: '糖', rarity: 'rare' },
        AROMATIC_MAT: { icon: '⌬', rarity: 'uncommon' },
      };

      const CO_ICONS = {
        HEME_IRON: 'Fe',
        NAD_PLUS: 'NAD',
        FAD: 'FAD',
        ZINC_ION: 'Zn',
        MG_ION: 'Mg',
        CA_ION: 'Ca',
      };

      // 全ドロップ図鑑カタログ（dropTableと完全連動）
      const dropCatalog = [
        ...Object.values(ATOMS).map((a) => {
          const qty = p.atoms[a.symbol] || 0;
          return {
            key: `atom:${a.symbol}`, kind: 'atom', id: a.symbol, category: 'atom_mat',
            name: `${a.name} (${a.symbol})`, icon: a.symbol, color: a.color,
            rarity: a.symbol === 'S' ? 'uncommon' : 'common',
            owned: qty > 0, badgeText: qty > 0 ? `所持: ${qty}` : '未入手',
            desc: a.desc,
          };
        }),
        ...Object.values(MATERIALS).map((m) => {
          const qty = matsOwned[m.id] || 0;
          const meta = MAT_ICONS[m.id] || { icon: '◆', rarity: m.rare ? 'rare' : 'uncommon' };
          return {
            key: `material:${m.id}`, kind: 'material', id: m.id, category: 'atom_mat',
            name: m.name, icon: meta.icon, color: m.color, rarity: meta.rarity,
            owned: qty > 0, badgeText: qty > 0 ? `所持: ${qty}` : '未入手',
            desc: m.desc,
          };
        }),
        ...Object.values(ITEMS).map((it) => {
          const qty = p.items[it.id] || 0;
          const meta = ITEM_ICONS[it.id] || { icon: '💊', color: '#67e8f9', rarity: 'common' };
          return {
            key: `item:${it.id}`, kind: 'item', id: it.id, category: 'item',
            name: it.name, icon: meta.icon, color: meta.color, rarity: meta.rarity,
            owned: qty > 0, badgeText: qty > 0 ? `所持: ${qty}` : '未入手',
            desc: it.desc,
          };
        }),
        ...Object.values(COENZYMES).map((c) => {
          const owned = p.ownedCoenzymes.includes(c.id);
          return {
            key: `coenzyme:${c.id}`, kind: 'coenzyme', id: c.id, category: 'coenzyme',
            name: c.name, icon: CO_ICONS[c.id] || '★', color: c.color, rarity: 'legendary',
            owned, badgeText: owned ? '所持済' : '未入手',
            desc: c.desc,
          };
        }),
      ];

      const filtered = activeFilter === 'all'
        ? dropCatalog
        : dropCatalog.filter((item) => item.category === activeFilter);

      const filters = [
        { id: 'all', label: 'すべて' },
        { id: 'atom_mat', label: '原子・進化素材' },
        { id: 'item', label: '消費アイテム' },
        { id: 'coenzyme', label: '補酵素・金属イオン' },
      ];

      const filterHtml = filters
        .map((f) => `<button class="filter-pill ${activeFilter === f.id ? 'active' : ''}" data-gfilter="${f.id}">${f.label}</button>`)
        .join('');

      const cardsHtml = filtered
        .map((item) => `
          <div class="drop-card rarity-${item.rarity} ${item.owned ? '' : 'unowned'}"
               data-catalog-key="${item.key}" tabindex="0">
            <div class="drop-card-icon" style="background:${item.color};">${item.icon}</div>
            <div class="drop-card-name">${item.name}</div>
            <div class="drop-card-badge">${item.badgeText}</div>
          </div>
        `)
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
          <h3>📦 出現エリア＆ドロップ確率図鑑</h3>
          <p>各アイテムカードにカーソルを合わせると、章・敵ごとのドロップ確率と詳細効果が表示されます。</p>
          <div class="catalog-filters" style="margin-top:8px;margin-bottom:0;">${filterHtml}</div>
        </div>
        <div class="drop-card-grid">${cardsHtml}</div>
        <div class="card-box" style="margin-top:12px;">
          <h3>📖 分子メモ（初心者向け用語図鑑） — 登録数 ${count} / ${entries.length}</h3>
          <p>バイオ知識がなくても直感的に楽しめるよう、すべての専門用語を RPG に例えて解説しています。</p>
        </div>
        ${listHtml}
      `;

      // フィルターボタン切替
      el.querySelectorAll('button[data-gfilter]').forEach((btn) => {
        btn.onclick = () => {
          ctx.audio.playConfirm();
          this.glossaryFilter = btn.dataset.gfilter;
          const tt = document.getElementById('glossary-tooltip');
          if (tt) tt.classList.add('hidden');
          this.renderGlossaryTab(ctx, el);
        };
      });

      // ホバー／フォーカス時のドロップ確率ツールチップ（画面端自動補正）
      const catalogMap = new Map(dropCatalog.map((item) => [item.key, item]));
      const tooltipEl = document.getElementById('glossary-tooltip');
      const shellEl = document.getElementById('game-shell');

      const buildGroupedDropLines = (item) => {
        const srcs = getDropSources(item.kind, item.id);
        if (srcs.length === 0) {
          return '<li>探索宝箱・クエスト報酬・簡易調合で入手可能</li>';
        }
        const byArea = new Map();
        for (const s of srcs) {
          const pct = s.chance * 100;
          const pctStr = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
          if (!byArea.has(s.areaName)) byArea.set(s.areaName, []);
          byArea.get(s.areaName).push(`${s.enemyName} (<span class="tt-drop-pct">${pctStr}</span>)`);
        }
        const rows = [];
        for (const [areaName, enemyList] of byArea.entries()) {
          rows.push(`<li>• <span class="tt-drop-stage">${areaName}</span>：${enemyList.join(' / ')}</li>`);
        }
        return rows.join('');
      };

      const showCardTooltip = (card) => {
        const item = catalogMap.get(card.dataset.catalogKey);
        if (!item || !tooltipEl || !shellEl) return;
        tooltipEl.innerHTML = `
          <div class="tt-header">
            <span class="tt-title">${item.name}</span>
            <span class="quest-badge ${item.rarity === 'legendary' ? 'active' : item.owned ? 'done' : 'locked'}">${RARITY_LABELS[item.rarity]}</span>
          </div>
          <div class="tt-desc">${item.desc}</div>
          <ul class="tt-drop-list">${buildGroupedDropLines(item)}</ul>
        `;
        tooltipEl.classList.remove('hidden');

        // 画面端で見切れないよう自動位置補正（基本は右隣、はみ出す場合は左隣／上下補正）
        const shellRect = shellEl.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        const ttW = tooltipEl.offsetWidth || 332;
        const ttH = tooltipEl.offsetHeight || 160;

        let left = cardRect.right - shellRect.left + 8;
        if (left + ttW > shellRect.width - 8) {
          left = cardRect.left - shellRect.left - ttW - 8;
        }
        left = Math.max(8, Math.min(shellRect.width - ttW - 8, left));

        let top = cardRect.top - shellRect.top;
        if (top + ttH > shellRect.height - 8) {
          top = shellRect.height - ttH - 8;
        }
        top = Math.max(8, top);

        tooltipEl.style.left = `${Math.round(left)}px`;
        tooltipEl.style.top = `${Math.round(top)}px`;
      };

      const hideCardTooltip = () => {
        if (tooltipEl) tooltipEl.classList.add('hidden');
      };

      el.onscroll = hideCardTooltip;
      el.querySelectorAll('.drop-card').forEach((card) => {
        card.addEventListener('mouseenter', () => showCardTooltip(card));
        card.addEventListener('mouseleave', hideCardTooltip);
        card.addEventListener('focus', () => showCardTooltip(card));
        card.addEventListener('blur', hideCardTooltip);
      });
    },

    renderWarpTab(ctx, el) {
      const p = ctx.player;
      const unlocked = Array.isArray(p.unlockedStages) ? p.unlockedStages : [1];
      const { ITEMS, MATERIALS, COENZYMES } = AA.DATA;

      const getStageDropSummary = (areaId) => {
        const area = AA.WORLD.AREAS[areaId];
        if (!area || !area.mobTemplates) return 'C / H / O / N';
        const tags = [];
        const seen = new Set();
        const pushTag = (label) => {
          if (!label || seen.has(label)) return;
          seen.add(label);
          tags.push(label);
        };
        for (const mob of area.mobTemplates) {
          for (const d of mob.dropTable || []) {
            if (d.kind === 'atom' && d.id === 'S') {
              pushTag('S原子');
            } else if (d.kind === 'material') {
              pushTag(MATERIALS[d.id]?.name || d.id);
            } else if (d.kind === 'coenzyme') {
              pushTag(`★${(COENZYMES[d.id]?.name || d.id).split('（')[0]}`);
            } else if (d.kind === 'item') {
              pushTag(ITEMS[d.id]?.name || d.id);
            }
          }
        }
        if (tags.length === 0) return '基本原子 (C・H・O・N)';
        return tags.slice(0, 4).join(' / ');
      };

      const cardsHtml = AA.WORLD.STAGE_ORDER.map((s) => {
        const isCur = p.areaId === s.id;
        const isUnlocked = unlocked.includes(s.stage) || Boolean(s.testWarpable);
        const isTestPreview = Boolean(s.testWarpable) && !unlocked.includes(s.stage);
        const cleared = Boolean(p.flags && p.flags[s.clearFlag]);

        const badgeHtml = isCur
          ? '<span class="quest-badge done">現在地</span>'
          : isUnlocked
            ? cleared
              ? '<span class="quest-badge done">制覇済</span>'
              : isTestPreview
                ? '<span class="quest-badge active">🧪 第2部テスト転移可</span>'
                : '<span class="quest-badge active">解放済</span>'
            : '<span class="quest-badge locked">🔒 未到達</span>';

        const btnHtml = isCur
          ? '<button class="action-btn" disabled data-lock-reason="現在滞在中のステージです">📍 現在地</button>'
          : isUnlocked
            ? `<button class="action-btn" data-warp-area="${s.id}">🌀 ここへワープ</button>`
            : '<button class="action-btn" disabled data-lock-reason="未到達（前のステージのゲートから到達すると解放）">🔒 未到達</button>';

        const dropLine = isUnlocked
          ? `<div class="warp-card-meta"><strong>主なドロップ：</strong>${getStageDropSummary(s.id)}</div>`
          : '<div class="warp-card-meta" style="color:#94a3b8;">🔒 未到達（前のステージのゲートから到達すると解放）</div>';

        return `
          <div class="warp-card ${s.part2 ? 'part2' : ''} ${isCur ? 'current' : ''} ${!isUnlocked ? 'locked' : ''}">
            <div class="warp-card-top">
              <div class="warp-card-title" style="color:${isUnlocked ? s.color : '#94a3b8'};">
                Stage ${s.stage}：${s.name}
              </div>
              ${badgeHtml}
            </div>
            <div class="warp-card-meta"><strong>推奨 ${s.levelRange}</strong>（ボス推奨 Lv.${s.recLv}）｜${s.tier}</div>
            <div class="warp-card-meta"><strong>特徴：</strong>${s.aminoTheme}</div>
            ${dropLine}
            <div style="margin-top:4px;display:flex;justify-content:flex-end;">
              ${btnHtml}
            </div>
          </div>
        `;
      }).join('');

      el.innerHTML = `
        <div class="card-box">
          <h3>🌀 細胞内ファストトラベル（解放済み：${unlocked.length} / ${AA.WORLD.STAGE_ORDER.length} ステージ）</h3>
          <p>一度ゲートから到達したステージの安全入口へ瞬時に転移できます。素材集めやレシピ作成・サブクエストの周回に活用してください。（フィールドの <strong>[M] 全体マップ</strong> からもクリックで即ワープ可能／ボス戦中は不可）</p>
        </div>
        <div class="warp-card-grid">${cardsHtml}</div>
      `;

      el.querySelectorAll('[data-warp-area]').forEach((btn) => {
        btn.onclick = () => ctx.warpToStage(btn.dataset.warpArea);
      });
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
