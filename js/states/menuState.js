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

      const recipeChips = (st.completedRecipes || [])
        .map((id) => RECIPES.find((r) => r.id === id))
        .filter(Boolean)
        .map((r) => `<span class="quest-badge done">T${r.tier} ${r.name}</span>`)
        .join('') || '<span style="color:#94a3b8;font-size:12px;">まだ未達成（レシピ帳で実在配列を作ろう）</span>';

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
            <p><strong>攻撃リーチ：</strong> ${Math.round(st.attackReach)} px　<strong>変性耐性：</strong> ${st.immuneAllStatus ? '完全無効(GFP)' : `${Math.round(st.denatureResist * 100)}%`}</p>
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
          <h3>🏅 達成済みの実在レシピ（${(st.completedRecipes || []).length} / ${RECIPES.length}）</h3>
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

      const renderTierGroup = (tier, title) => {
        const list = RECIPES.filter((r) => r.tier === tier);
        const cards = list
          .map((r) => {
            const done = (st.completedRecipes || []).includes(r.id);
            let quickBtn = '';
            let costLine = '';
            if (!done && r.pattern && tier <= 2) {
              const seq = resolveRecipeSeq(r.pattern);
              const cost = sumCost(seq);
              const ok = canAfford(cost);
              costLine = `<div class="cost-badge">一括合成コスト: ${formatCost(cost)}</div>`;
              quickBtn = `<button class="action-btn" data-recipe="${r.id}" ${ok ? '' : 'disabled'}>＋ 配列一括合成</button>`;
            } else if (!done && r.id === 'GFP' && !AA.DATA.matchSequencePattern(p.chain, r.pattern)) {
              const cost = sumCost(r.pattern);
              const ok = canAfford(cost);
              costLine = `<div class="cost-badge">発色団(Ser-Tyr-Gly)コスト: ${formatCost(cost)}</div>`;
              quickBtn = `<button class="action-btn" data-recipe="GFP" ${ok ? '' : 'disabled'}>＋ 発色団合成</button>`;
            }
            return `
              <div class="synth-row" style="${done ? 'border-color:rgba(16,185,129,0.7);background:rgba(6,38,34,0.65);' : ''}">
                <div class="synth-info">
                  <div class="synth-name">
                    ${r.name}
                    ${done ? '<span class="quest-badge done">✅ 達成済み</span>' : '<span class="quest-badge locked">未達成</span>'}
                  </div>
                  <div class="synth-meta"><strong>条件：</strong>${r.patternLabel}</div>
                  <div class="synth-meta" style="color:#a7f3d0;">${r.effectText}</div>
                  ${costLine}
                </div>
                ${quickBtn}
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
              <h3>📖 レシピ帳（実在配列・機能タンパク質合成）</h3>
              <p>単なる残基連打ではなく、実在するモチーフ・制限酵素・完成タンパク質を段階的に組み立てよう！（現在 <strong>${p.chain.length}残基</strong> ｜ 最大HP <strong>${formatMol(st.maxHp)}</strong>）</p>
            </div>
            <button id="btn-trim-tail" class="mini-btn danger" ${p.chain.length <= 1 ? 'disabled' : ''}>✂ 末尾1残基を分解（原子50%返還）</button>
          </div>
        </div>
        ${spamWarn}
        ${renderTierGroup(1, 'Tier 1：機能部位・生理活性ペプチド（序盤〜中盤）')}
        ${renderTierGroup(2, 'Tier 2：構造モチーフ・ドメイン（中盤〜終盤）')}
        ${renderTierGroup(3, 'Tier 3：実在の完成タンパク質・制限酵素（エンドコンテンツ）')}
        <div class="tier-heading">🧪 単体アミノ酸連結（全13種・自由配列カスタマイズ）</div>
        <div class="aa-grid-mini">${aaCardsHtml}</div>
      `;

      const applyGrowthFeedback = (prevRecipes, prevMaxHp, label) => {
        const after = computePlayerStats(p);
        p.hp = after.maxHp;
        p.atp = after.maxAtp;
        ctx.audio.playLevelUp();
        ctx.unlockGlossary('peptide_bond');
        ctx.unlockGlossary('ribosome');
        ctx.toast(`🧬 ${label}（最大HP ${formatMol(prevMaxHp)} → ${formatMol(after.maxHp)}）`, 'gold');
        for (const rId of after.completedRecipes) {
          if (!prevRecipes.includes(rId)) {
            const rec = RECIPES.find((x) => x.id === rId);
            if (rec) ctx.toast(`🏆 実在レシピ完成：【Tier ${rec.tier}】${rec.name}！`, 'gold');
          }
        }
        if (after.spam.hasSpamPenalty) {
          ctx.toast('⚠ 同一アミノ酸3連続以上！凝集ペナルティが発生しました', 'rose');
        }
        ctx.saveGame(true);
        ctx.syncHud();
        this.renderRibosomeTab(ctx, el);
      };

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

      const secCards = ['ALPHA_HELIX', 'BETA_SHEET', 'MIXED_DOMAIN']
        .map((key) => {
          const s = SECONDARY_STRUCTURES[key];
          const unlocked = len >= s.minLen;
          const isCurrent = p.secondaryStructure === key;
          return `
            <div class="synth-row">
              <div class="synth-info">
                <div class="synth-name">${s.name} ${isCurrent ? '<span class="quest-badge done">適用中</span>' : ''}</div>
                <div class="synth-meta">${s.desc}</div>
                <div class="cost-badge">解放条件：残基数 ${s.minLen} 以上（現在 ${len}）｜HP倍率 ×${s.hpMult}</div>
              </div>
              <button class="action-btn" data-sec="${key}" ${!unlocked || isCurrent ? 'disabled' : ''}>
                ${isCurrent ? '適用中' : '切替・獲得'}
              </button>
            </div>
          `;
        })
        .join('');

      const canFold = p.flags.folding_unlocked && len >= 6 && !p.folded;

      el.innerHTML = `
        <div class="card-box">
          <h3>🌀 二次構造の獲得（αヘリックス / βシート）</h3>
          <p>残基数 5 以上になると、ポリペプチド鎖が規則正しく整列して二次構造を獲得できます（何度でも無料で切り替え可能）。</p>
        </div>
        ${secCards}
        <div class="card-box" style="margin-top:12px;border-color:#fbbf24;">
          <h3 style="color:#fbbf24;">✦ エンドコンテンツ①：フォールディング（三次構造化）</h3>
          <p>第3章『ゴルジ体の試練場』のシャペロン師匠に話しかけることで解放。長い鎖を立体的に折り畳み、<strong>HPが劇的に跳ね上がって（×160 → μmol帯）</strong>真の立体リボンモデルへ覚醒します！</p>
          <p>
            解放状況：<strong>${p.flags.folding_unlocked ? '✅ シャペロン師匠より免許皆伝' : '🔒 第3章「シャペロンの神殿」で解放'}</strong>
            ｜ 必要残基数：<strong>6以上（現在 ${len}）</strong>
          </p>
          <div style="margin-top:8px;">
            <button id="btn-do-fold" class="action-btn" ${canFold ? '' : 'disabled'}>
              ${p.folded ? '✨ 三次構造へ覚醒済み' : '✦ フォールディングを実行する！'}
            </button>
          </div>
        </div>
      `;

      el.querySelectorAll('button[data-sec]').forEach((btn) => {
        btn.onclick = () => {
          const key = btn.dataset.sec;
          p.secondaryStructure = key;
          const st = computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          ctx.audio.playLevelUp();
          ctx.unlockGlossary('secondary_structure');
          ctx.toast(`🌀 二次構造「${SECONDARY_STRUCTURES[key].name}」を獲得！HP ${formatMol(st.maxHp)}`, 'gold');
          ctx.saveGame(true);
          ctx.syncHud();
          this.renderFoldingTab(ctx, el);
        };
      });

      const foldBtn = document.getElementById('btn-do-fold');
      if (foldBtn) {
        foldBtn.onclick = () => {
          if (!canFold) return;
          p.folded = true;
          const st = computePlayerStats(p);
          p.hp = st.maxHp;
          p.atp = st.maxAtp;
          ctx.audio.playRefold();
          ctx.unlockGlossary('chaperone_folding');
          ctx.toast(`✨ フォールディング成功！三次構造タンパク質へ覚醒！（最大HP ${formatMol(st.maxHp)}）`, 'gold');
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

      const cards = Object.values(COENZYMES)
        .map((co) => {
          const owned = p.ownedCoenzymes.includes(co.id);
          const isEq = equipped.includes(co.id);
          return `
            <div class="synth-row">
              <div class="synth-info">
                <div class="synth-name">
                  <span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${co.color};margin-right:6px;"></span>
                  ${co.name}
                  ${isEq ? '<span class="quest-badge done">装備中</span>' : owned ? '<span class="quest-badge active">所持</span>' : '<span class="quest-badge locked">未入手</span>'}
                </div>
                <div class="synth-meta">${co.desc}</div>
              </div>
              <button class="action-btn" data-co="${co.id}" ${owned ? '' : 'disabled'}>
                ${isEq ? '外す' : '活性中心へ装備'}
              </button>
            </div>
          `;
        })
        .join('');

      el.innerHTML = `
        <div class="card-box" style="border-color:#a78bfa;">
          <h3 style="color:#c4b5fd;">💎 エンドコンテンツ②：補酵素・金属イオン装備（ホロ酵素化）</h3>
          <p>活性中心スロット（最大 <strong>2枠</strong>・現在 ${equipped.length}/2）に補酵素を装備すると<strong>ホロ酵素</strong>へ進化し、強力なパッシブと <strong>mmol 級</strong> の圧倒的スケールを獲得します！</p>
        </div>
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
      const unlocked = ctx.player.glossary || [];
      const entries = Object.entries(AA.DATA.GLOSSARY);
      const count = unlocked.length;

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
