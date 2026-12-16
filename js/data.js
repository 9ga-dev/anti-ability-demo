/**
 * 生化学・RPG マスターデータ定義（全8ステージ・厳格レベルロック・等電点pI・隠しレシピ対応版）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const MAX_LEVEL = 100;
  const MAX_ACTIVE_RECIPES = 3;
  const MAX_STAT_BONUS = 2.0; // 基礎値からのパーセント加算上限 +200%（最終強化倍率 最大 3.0倍）
  const UNIT_NAMES = ['pmol', 'nmol', 'μmol', 'mmol'];
  const HBOND_REPAIR_COST = Object.freeze({ H: 2, O: 1, N: 1 });
  const PH_BUFFER_CRAFT_COST = Object.freeze({ C: 1, H: 3, O: 3 });

  /** 全8ステージ基準のレベル＆原子コスト進化定数（ボス撃破取りこぼし事故を防止） */
  const LEVEL_LOCKS = Object.freeze({
    SECONDARY: {
      level: 15,
      minLen: 5,
      atomCost: Object.freeze({ C: 4, H: 6, O: 4, N: 3 }),
      label: 'Lv.15以上 ＋ 残基5以上 ＋ 初回原子コスト(C:4 H:6 O:4 N:3)',
    },
    FOLDING: {
      level: 38,
      minLen: 6,
      atomCost: Object.freeze({ C: 8, H: 10, O: 6, N: 6, S: 2 }),
      label: 'Lv.38以上 ＋ 残基6以上 ＋ 原子コスト(C:8 H:10 O:6 N:6 S:2)',
    },
    COENZYME: {
      level: 65,
      atomCost: Object.freeze({ C: 12, H: 14, O: 10, N: 10, S: 4 }),
      label: 'Lv.65以上 ＋ ホロ酵素化コスト(C:12 H:14 O:10 N:10 S:4)',
    },
    RECIPE_TIER_1: 8,
    RECIPE_TIER_2: 28,
    RECIPE_TIER_3: 55,
  });

  /** 構造規模に応じた最大水素結合本数を算出 */
  function computeMaxHBonds(player) {
    const len = (player.chain || ['Met']).length;
    const secBonus = player.secondaryStructure && player.secondaryStructure !== 'NONE' ? 4 : 0;
    const foldBonus = player.folded ? 6 : 0;
    const active = getEffectiveActiveRecipes(player);
    const collagenBonus = active.includes('COLLAGEN') ? 12 : 0;
    return 10 + Math.min(len, 16) + secBonus + foldBonus + collagenBonus;
  }

  /** mol 単位ランク (0: pmol, 1: nmol, 2: μmol, 3: mmol) */
  function getUnitRank(pmolValue) {
    const v = Math.max(0, Number(pmolValue) || 0);
    if (v >= 1e9) return 3;
    if (v >= 1e6) return 2;
    if (v >= 1e3) return 1;
    return 0;
  }

  /** 単位格差（スケール補正）：推奨単位ランク未満で与ダメ95%カット(1/20)・被ダメ5倍 */
  function getUnitScaleModifiers(playerMaxHp, enemyMaxHp, requiredUnitRank = null) {
    const playerRank = getUnitRank(playerMaxHp);
    const enemyRank = Number.isInteger(requiredUnitRank) ? requiredUnitRank : getUnitRank(enemyMaxHp);
    if (enemyRank > playerRank) {
      return {
        isWalled: true, dmgOutMult: 0.05, dmgInMult: 5.0,
        playerRank, enemyRank,
        playerUnit: UNIT_NAMES[playerRank], enemyUnit: UNIT_NAMES[enemyRank],
      };
    }
    return {
      isWalled: false, dmgOutMult: 1.0, dmgInMult: 1.0,
      playerRank, enemyRank,
      playerUnit: UNIT_NAMES[playerRank], enemyUnit: UNIT_NAMES[enemyRank],
    };
  }

  /** 格上ボス補正：bossRecommendedLv - playerLv >= 8 で1Lv毎に与ダメ-8%(最大95%カット)・被ダメ+8% */
  function getBossLevelGapModifiers(playerLevel, bossRecommendedLv) {
    const gap = (bossRecommendedLv || 1) - (playerLevel || 1);
    if (gap < 8) {
      return { penalized: false, gap: Math.max(0, gap), dmgOutMult: 1.0, dmgInMult: 1.0 };
    }
    const dmgOutMult = Math.max(0.05, 1.0 - gap * 0.08);
    const dmgInMult = 1.0 + gap * 0.08;
    return { penalized: true, gap, dmgOutMult, dmgInMult };
  }

  /** フィールド雑魚格上補正：敵Lv - プレイヤーLv >= 5 で被ダメージ35%〜50%帯へ引き上げ */
  function getFieldLevelGapModifiers(playerLevel, enemyLevel) {
    const gap = (enemyLevel || 1) - (playerLevel || 1);
    if (gap < 5) {
      return { isHigher: false, gap: Math.max(0, gap), dmgInMult: 1.0 };
    }
    const dmgInMult = 1.28 + Math.min(0.42, (gap - 5) * 0.05);
    return { isHigher: true, gap, dmgInMult };
  }

  function formatMol(pmolValue) {
    const v = Math.max(0, Number(pmolValue) || 0);
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)} mmol`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)} μmol`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(2)} nmol`;
    return `${Math.round(v)} pmol`;
  }

  /** 周辺環境pHの異常度判定（正常値 7.2〜7.6 外で毎ターン/毎秒 5% 変性スリップ＆ATP消費1.5倍） */
  function evaluatePhStatus(envPh) {
    const ph = Number.isFinite(envPh) ? envPh : 7.4;
    if (ph <= 6.5) {
      return {
        ph, state: 'acid_danger', label: '強酸性(変性)', color: '#fb7185',
        slipDamageRatio: 0.05, atpCostMult: 1.5, vignetteColor: 'rgba(244, 63, 94, 0.38)',
      };
    }
    if (ph >= 8.3) {
      return {
        ph, state: 'base_danger', label: '強塩基性(変性)', color: '#c084fc',
        slipDamageRatio: 0.05, atpCostMult: 1.5, vignetteColor: 'rgba(168, 85, 247, 0.38)',
      };
    }
    if (ph < 7.2) {
      return {
        ph, state: 'acid_mild', label: '酸性(変性)', color: '#fbbf24',
        slipDamageRatio: 0.05, atpCostMult: 1.5, vignetteColor: 'rgba(251, 191, 36, 0.22)',
      };
    }
    if (ph > 7.6) {
      return {
        ph, state: 'base_mild', label: '塩基性(変性)', color: '#a78bfa',
        slipDamageRatio: 0.05, atpCostMult: 1.5, vignetteColor: 'rgba(167, 139, 250, 0.22)',
      };
    }
    return {
      ph, state: 'normal', label: '正常', color: '#34d399',
      slipDamageRatio: 0, atpCostMult: 1.0, vignetteColor: null,
    };
  }

  /** レベルシステム：必要経験値（全8ステージでLv.80〜100へテンポよく到達する曲線） */
  function expForNextLevel(level) {
    if (level >= MAX_LEVEL) return 0;
    return Math.round(28 + level * 15 + level * level * 0.34);
  }

  function computeExpGain(playerLevel, enemyLevel, baseExp) {
    if (playerLevel >= MAX_LEVEL) return { exp: 0, reason: 'MAX_LEVEL' };
    if (Math.abs(playerLevel - enemyLevel) >= 10) {
      return { exp: 0, reason: 'LEVEL_GAP' };
    }
    return { exp: Math.max(1, Math.round(baseExp)), reason: 'OK' };
  }

  function grantExp(player, amount) {
    if (amount <= 0 || player.level >= MAX_LEVEL) return 0;
    player.exp = (player.exp || 0) + amount;
    let gainedLevels = 0;
    while (player.level < MAX_LEVEL) {
      const need = expForNextLevel(player.level);
      if (player.exp >= need) {
        player.exp -= need;
        player.level += 1;
        gainedLevels += 1;
      } else {
        break;
      }
    }
    if (player.level >= MAX_LEVEL) {
      player.level = MAX_LEVEL;
      player.exp = 0;
    }
    return gainedLevels;
  }

  const ATOMS = {
    C: { symbol: 'C', name: '炭素', color: '#cbd5e1', desc: 'アミノ酸の骨格をつくる基本素材' },
    H: { symbol: 'H', name: '水素', color: '#7dd3fc', desc: '水素結合やエネルギーの源' },
    O: { symbol: 'O', name: '酸素', color: '#fb7185', desc: 'カルボキシ基・水分子の要素' },
    N: { symbol: 'N', name: '窒素', color: '#818cf8', desc: 'アミノ基（ペプチド結合の要）' },
    S: { symbol: 'S', name: '硫黄', color: '#facc15', desc: '強固なジスルフィド結合を生むレア原子（Stage 3〜）' },
  };

  /** 全16種アミノ酸マスタ（等電点 pI・電荷性質 charge・化学性質 trait 付き） */
  const AMINO_ACIDS = {
    Met: { code: 'Met', name: 'メチオニン', role: '開始アミノ酸', color: '#00f5d4', pI: 5.74, charge: 'neutral', trait: 'hydrophobic', cost: { C: 3, H: 4, O: 1, N: 1, S: 1 }, atkBonus: 0.03, defBonus: 0.03, spdBonus: 1, unlockSkill: null, rpgNote: '開始コドンとなる必須アミノ酸。' },
    Ala: { code: 'Ala', name: 'アラニン', role: '疎水性・カルノシン', color: '#34d399', pI: 6.00, charge: 'neutral', trait: 'hydrophobic', cost: { C: 2, H: 3, O: 1, N: 1, S: 0 }, atkBonus: 0.05, defBonus: 0.02, spdBonus: 2, unlockSkill: null, rpgNote: 'カルノシン・Taqポリメラーゼの材料。' },
    Gly: { code: 'Gly', name: 'グリシン', role: '柔軟性・多数のレシピ', color: '#7dd3fc', pI: 5.97, charge: 'neutral', trait: 'neutral', cost: { C: 1, H: 2, O: 1, N: 1, S: 0 }, atkBonus: 0.02, defBonus: 0.03, spdBonus: 4, unlockSkill: null, rpgNote: 'グルタチオン・RGD・コラーゲン・GFP・ルシフェラーゼに必須！' },
    Ser: { code: 'Ser', name: 'セリン', role: '極性・触媒三残基/GFP', color: '#6ee7b7', pI: 5.68, charge: 'neutral', trait: 'polar', cost: { C: 2, H: 3, O: 2, N: 1, S: 0 }, atkBonus: 0.05, defBonus: 0.04, spdBonus: 2, unlockSkill: null, rpgNote: '触媒三残基・GFP・インスリン・ルシフェラーゼの鍵。' },
    Thr: { code: 'Thr', name: 'スレオニン', role: '極性・インスリン/ルシフェラーゼ', color: '#5eead4', pI: 5.60, charge: 'neutral', trait: 'polar', cost: { C: 2, H: 4, O: 2, N: 1, S: 0 }, atkBonus: 0.05, defBonus: 0.04, spdBonus: 2, unlockSkill: null, rpgNote: '隠しレシピ「インスリン」「ルシフェラーゼ」の重要残基！' },
    Cys: { code: 'Cys', name: 'システイン', role: '含硫・ジスルフィド結合', color: '#facc15', pI: 5.07, charge: 'neutral', trait: 'polar', cost: { C: 2, H: 3, O: 1, N: 1, S: 2 }, atkBonus: 0.03, defBonus: 0.08, spdBonus: 1, unlockSkill: 'DISULFIDE_SHIELD', rpgNote: 'ジスルフィドシールド解放。グルタチオン・亜鉛フィンガー・インスリンに必須！' },
    Asp: { code: 'Asp', name: 'アスパラギン酸', role: '酸性(-電荷)・触媒/EFハンド', color: '#fb7185', pI: 2.77, charge: 'acidic', trait: 'charged', cost: { C: 2, H: 3, O: 3, N: 1, S: 0 }, atkBonus: 0.04, defBonus: 0.06, spdBonus: 1, unlockSkill: null, rpgNote: '塩基性環境(pH>7.8)で脱プロトン化(-電荷)して威力UP！' },
    Glu: { code: 'Glu', name: 'グルタミン酸', role: '酸性(-電荷)・回復バリア', color: '#f472b6', pI: 3.22, charge: 'acidic', trait: 'charged', cost: { C: 3, H: 4, O: 3, N: 1, S: 0 }, atkBonus: 0.03, defBonus: 0.06, spdBonus: 1, unlockSkill: 'IONIC_BARRIER', rpgNote: '塩基性環境(pH>7.8)で活性化。イオン結合バリア解放。' },
    His: { code: 'His', name: 'ヒスチジン', role: '塩基性(+電荷)・触媒', color: '#a78bfa', pI: 7.59, charge: 'basic', trait: 'charged', cost: { C: 3, H: 4, O: 1, N: 3, S: 0 }, atkBonus: 0.06, defBonus: 0.04, spdBonus: 2, unlockSkill: 'PROTON_TRANSFER', rpgNote: '酸性環境(pH<7.0)でプロトン化(+電荷)して威力UP！プロトン授受解放。' },
    Arg: { code: 'Arg', name: 'アルギニン', role: '強塩基性(+電荷)・RGD/Taq', color: '#38bdf8', pI: 10.76, charge: 'basic', trait: 'charged', cost: { C: 3, H: 5, O: 1, N: 3, S: 0 }, atkBonus: 0.05, defBonus: 0.03, spdBonus: 3, unlockSkill: null, rpgNote: '高い等電点(pI 10.8)を持ち、酸性環境で大幅に火力上昇！' },
    Lys: { code: 'Lys', name: 'リシン', role: '強塩基性(+電荷)・PD-E-X-K', color: '#c4b5fd', pI: 9.74, charge: 'basic', trait: 'charged', cost: { C: 3, H: 5, O: 1, N: 2, S: 0 }, atkBonus: 0.06, defBonus: 0.03, spdBonus: 2, unlockSkill: null, rpgNote: '酸性環境でプロトン化して活性化。制限酵素＆Taqの要。' },
    Pro: { code: 'Pro', name: 'プロリン', role: '環状・コラーゲン/制限酵素', color: '#fdba74', pI: 6.30, charge: 'neutral', trait: 'hydrophobic', cost: { C: 3, H: 4, O: 1, N: 1, S: 0 }, atkBonus: 0.04, defBonus: 0.05, spdBonus: 2, unlockSkill: null, rpgNote: 'コラーゲン三重らせんやPD-E-X-Kモチーフの骨格。' },
    Leu: { code: 'Leu', name: 'ロイシン', role: '分岐鎖疎水・コア圧縮', color: '#fb923c', pI: 5.98, charge: 'neutral', trait: 'hydrophobic', cost: { C: 4, H: 5, O: 1, N: 1, S: 0 }, atkBonus: 0.07, defBonus: 0.03, spdBonus: 2, unlockSkill: 'HYDROPHOBIC_CORE', rpgNote: '疎水コア圧縮解放。Taqポリメラーゼにも必要。' },
    Ile: { code: 'Ile', name: 'イソロイシン', role: '分岐鎖疎水・インスリン', color: '#f59e0b', pI: 6.02, charge: 'neutral', trait: 'hydrophobic', cost: { C: 4, H: 5, O: 1, N: 1, S: 0 }, atkBonus: 0.07, defBonus: 0.04, spdBonus: 2, unlockSkill: null, rpgNote: '疎水性分岐鎖アミノ酸。隠しレシピ「インスリン」の必須残基。' },
    Tyr: { code: 'Tyr', name: 'チロシン', role: '芳香族・GFP発色団', color: '#86efac', pI: 5.66, charge: 'neutral', trait: 'aromatic', cost: { C: 4, H: 4, O: 2, N: 1, S: 0 }, atkBonus: 0.05, defBonus: 0.05, spdBonus: 2, unlockSkill: null, rpgNote: '芳香環を持ち、Ser-Tyr-Glyで緑色蛍光(GFP)を形成。' },
    Trp: { code: 'Trp', name: 'トリプトファン', role: '大型芳香族・連撃', color: '#60a5fa', pI: 5.89, charge: 'neutral', trait: 'aromatic', cost: { C: 5, H: 5, O: 2, N: 2, S: 1 }, atkBonus: 0.09, defBonus: 0.04, spdBonus: 2, unlockSkill: 'PI_STACKING', rpgNote: '芳香族弱点ボスの制御ドメインを大きく削るπスタッキング連撃を解放。' },
  };

  /** 配列の等電点(pI)と環境pH相性ボーナスを計算 */
  function computePiAndPhAffinity(chain, envPh) {
    const ph = Number.isFinite(envPh) ? envPh : 7.4;
    let sumPI = 0;
    let basicCount = 0;
    let acidicCount = 0;
    for (const code of chain || ['Met']) {
      const aa = AMINO_ACIDS[code] || AMINO_ACIDS.Met;
      sumPI += aa.pI || 6.0;
      if (aa.charge === 'basic') basicCount++;
      if (aa.charge === 'acidic') acidicCount++;
    }
    const len = Math.max(1, (chain || ['Met']).length);
    const avgPI = Math.round((sumPI / len) * 100) / 100;
    const basicRatio = basicCount / len;
    const acidicRatio = acidicCount / len;

    let phAtkBonus = 0;
    let affinityLabel = '中立平衡';
    if (ph < 7.0) {
      // 酸性環境：塩基性アミノ酸(Lys/Arg/His)が+帯電して最大+40%加算、酸性は弱化
      const boost = Math.min(0.4, basicRatio * 1.15);
      const drop = Math.min(0.18, acidicRatio * 0.55);
      phAtkBonus = boost - drop;
      affinityLabel = boost > 0.05 ? `酸性活性化(+${Math.round(boost * 100)}% 塩基性帯電)` : '酸性環境';
    } else if (ph > 7.8) {
      // 塩基性環境：酸性アミノ酸(Asp/Glu)が-帯電して最大+40%加算、塩基性は弱化
      const boost = Math.min(0.4, acidicRatio * 1.15);
      const drop = Math.min(0.18, basicRatio * 0.55);
      phAtkBonus = boost - drop;
      affinityLabel = boost > 0.05 ? `塩基性活性化(+${Math.round(boost * 100)}% 酸性帯電)` : '塩基性環境';
    }

    // 等電点共鳴（|環境pH - 配列pI| <= 0.5）：等電点沈殿により移動-22%・物理DEF+30%加算
    const isIsoelectric = Math.abs(ph - avgPI) <= 0.5;
    return {
      avgPI,
      basicRatio,
      acidicRatio,
      phAtkBonus,
      phAtkMult: 1.0 + phAtkBonus,
      affinityLabel,
      isIsoelectric,
      isoDefBonus: isIsoelectric ? 0.3 : 0,
      isoSpeedMult: isIsoelectric ? 0.78 : 1.0,
    };
  }

  /** バトルスキル（化学性質 trait 付き：ボス弱点ドメイン破壊に対応） */
  const SKILLS = {
    DISULFIDE_SHIELD: { id: 'DISULFIDE_SHIELD', name: 'ジスルフィドシールド', sourceAA: 'Cys', trait: 'polar', charge: 'neutral', atpCost: 12, desc: 'S-S結合で3ターン被ダメージ45%減＆熱変性を大幅軽減', type: 'buff_def' },
    PROTON_TRANSFER: { id: 'PROTON_TRANSFER', name: 'プロトン授受', sourceAA: 'His', trait: 'charged', charge: 'basic', atpCost: 14, desc: '【荷電/塩基性】防御貫通1.4倍攻撃（荷電弱点ドメインに大効果）', type: 'damage', power: 1.4, pierce: true, domainMult: 1.55 },
    HYDROPHOBIC_CORE: { id: 'HYDROPHOBIC_CORE', name: '疎水コア圧縮', sourceAA: 'Leu', trait: 'hydrophobic', charge: 'neutral', atpCost: 14, desc: '【疎水性】次攻撃2.2倍＆小回復（疎水弱点ドメインに有効）', type: 'charge', domainMult: 1.5 },
    IONIC_BARRIER: { id: 'IONIC_BARRIER', name: 'イオン結合バリア', sourceAA: 'Glu', trait: 'charged', charge: 'acidic', atpCost: 16, desc: '【荷電/酸性】最大HPの45%回復（塩基性pHで回復強化）', type: 'heal', healRatio: 0.45 },
    PI_STACKING: { id: 'PI_STACKING', name: 'πスタッキング連撃', sourceAA: 'Trp', trait: 'aromatic', charge: 'neutral', atpCost: 22, desc: '【芳香族】3連共鳴攻撃(計1.65倍)・芳香族弱点ドメインを大破！', type: 'multi', hits: 3, powerPerHit: 0.55, domainMult: 1.55 },
    SERINE_NUCLEOPHILE: { id: 'SERINE_NUCLEOPHILE', name: 'セリン求核攻撃', sourceRecipe: 'CATALYTIC_TRIAD', trait: 'charged', charge: 'basic', atpCost: 15, desc: '【触媒三残基】防御完全貫通1.55倍の精密求核攻撃！', type: 'damage', power: 1.55, pierce: true, domainMult: 1.55 },
    PALINDROME_CLEAVAGE: { id: 'PALINDROME_CLEAVAGE', name: 'パリンドローム二本鎖切断', sourceRecipe: 'ECORI', trait: 'restriction', charge: 'neutral', atpCost: 26, desc: '【EcoRI必殺】GAATTC切断！ドメイン2T破壊＆予兆消去＆1.85倍貫通！', type: 'cleave_dispel', power: 1.85, pierce: true, domainMult: 1.55 },
    STICKY_END_SLASH: { id: 'STICKY_END_SLASH', name: '粘着末端スラッシュ', sourceRecipe: 'BAMHI_HINDIII', trait: 'restriction', charge: 'neutral', atpCost: 22, desc: '【BamHI/HindIII】2連貫通(計1.6倍)＋ドメイン強削り＋敵ATK-30%', type: 'debuff_multi', hits: 2, powerPerHit: 0.8, pierce: true, domainMult: 1.55 },
    INSULIN_REGEN: { id: 'INSULIN_REGEN', name: 'インスリン・リジェネ', sourceRecipe: 'INSULIN', trait: 'polar', charge: 'neutral', atpCost: 18, desc: '【隠し:インスリン】HP50%即時回復＋3ターン毎ターンHP20%持続再生！', type: 'regen_heal', healRatio: 0.5 },
    BIOLUM_FLASH: { id: 'BIOLUM_FLASH', name: 'バイオルミネッセンス閃光', sourceRecipe: 'LUCIFERASE', trait: 'aromatic', charge: 'neutral', atpCost: 24, desc: '【隠し:ルシフェラーゼ】ATP発光による必中会心(計1.88倍)光属性貫通＋ドメイン破壊！', type: 'light_burst', power: 1.45, pierce: true, domainMult: 1.55 },
  };

  /** 二次構造定義（Lv.15+ で nmol 帯昇格・パーセント加算ボーナス） */
  const SECONDARY_STRUCTURES = {
    NONE: { id: 'NONE', name: '未形成（一次構造）', minLen: 1, hpBonus: 0, atkBonus: 0, defBonus: 0, reachBonus: 0, denatureResist: 0, desc: 'Lv.15以上＋残基数5以上＋原子コストで二次構造（nmol帯）へ進化できます。' },
    ALPHA_HELIX: { id: 'ALPHA_HELIX', name: 'αヘリックス型', minLen: 5, hpBonus: 0.15, atkBonus: 0.2, defBonus: 0.05, reachBonus: 18, denatureResist: 0.15, desc: '帯状立体螺旋。HP+15%・ATK+20%・リーチ大幅UP！nmol帯昇格。' },
    BETA_SHEET: { id: 'BETA_SHEET', name: 'βシート型', minLen: 5, hpBonus: 0.2, atkBonus: 0.08, defBonus: 0.22, reachBonus: 6, denatureResist: 0.3, desc: '厚みある矢印シート。HP+20%・DEF+22%・変性耐性UP！nmol帯昇格。' },
    MIXED_DOMAIN: { id: 'MIXED_DOMAIN', name: 'α/β複合ドメイン', minLen: 8, hpBonus: 0.25, atkBonus: 0.18, defBonus: 0.18, reachBonus: 16, denatureResist: 0.25, desc: 'α螺旋＋βシート複合（残基数8〜）。HP+25%・攻防+18%・全Tier 3対応。' },
  };

  /** 補酵素・金属イオン（Lv.65＋ホロ酵素化で装備スロット最大2枠解放・mmol帯昇格・加算ボーナス） */
  const COENZYMES = {
    HEME_IRON: { id: 'HEME_IRON', name: 'ヘム鉄（Fe²⁺）', color: '#fb7185', hpBonus: 0.16, atkBonus: 0.18, defBonus: 0.1, atpRegen: 4, hpRegenRatio: 0.06, denatureResist: 0.1, desc: 'ミオグロビン必須。mmol帯昇格・HP+16%・ATK+18%・毎ターンHP6%回復。' },
    NAD_PLUS: { id: 'NAD_PLUS', name: 'NAD⁺（補酵素）', color: '#38bdf8', hpBonus: 0.12, atkBonus: 0.15, defBonus: 0.08, atpRegen: 16, hpRegenRatio: 0, denatureResist: 0.1, desc: 'mmol帯昇格・HP+12%・ATK+15%・毎ターンATP+16回復＆スキル火力UP。' },
    FAD: { id: 'FAD', name: 'FAD（フラビン補酵素）', color: '#fbbf24', hpBonus: 0.12, atkBonus: 0.16, defBonus: 0.12, atpRegen: 8, hpRegenRatio: 0.03, denatureResist: 0.15, desc: 'mmol帯昇格・HP+12%・ATK+16%・会心率大幅UP。' },
    ZINC_ION: { id: 'ZINC_ION', name: '亜鉛イオン（Zn²⁺）', color: '#a78bfa', hpBonus: 0.18, atkBonus: 0.14, defBonus: 0.2, atpRegen: 10, hpRegenRatio: 0.04, denatureResist: 0.3, desc: '亜鉛フィンガーと共鳴！mmol帯昇格・HP+18%・DEF+20%・変性耐性+30%。' },
    MG_ION: { id: 'MG_ION', name: 'マグネシウムイオン（Mg²⁺）', color: '#34d399', hpBonus: 0.18, atkBonus: 0.2, defBonus: 0.12, atpRegen: 10, hpRegenRatio: 0.03, denatureResist: 0.2, desc: '制限酵素 EcoRI / BamHI / Taq 必須触媒イオン！mmol帯昇格・HP+18%・ATK+20%。' },
    CA_ION: { id: 'CA_ION', name: 'カルシウムイオン（Ca²⁺）', color: '#60a5fa', hpBonus: 0.14, atkBonus: 0.1, defBonus: 0.22, atpRegen: 6, hpRegenRatio: 0.05, denatureResist: 0.22, desc: 'EFハンドと結合し自動防御バリア展開！mmol帯昇格・HP+14%・DEF+22%。' },
  };

  /** 全15種レシピ（Tier 1: Lv.8+ / Tier 2: Lv.28+ / Tier 3: Lv.55+ ＋ 隠し4種｜加算ベース） */
  const RECIPES = [
    // Tier 1 (Lv.8+)
    { id: 'GLUTATHIONE', tier: 1, reqLevel: 8, name: 'グルタチオン', pattern: ['Glu', 'Cys', 'Gly'], patternLabel: 'Glu - Cys - Gly', effectText: '抗酸化トリペプチド：変性耐性+20%・ラジカル軽減25%・HP+16%/ATK+8%/DEF+14%', hpBonus: 0.16, atkBonus: 0.08, defBonus: 0.14, denatureResist: 0.2, radicalReduce: 0.25 },
    { id: 'RGD_MOTIF', tier: 1, reqLevel: 8, name: 'RGDモチーフ', pattern: ['Arg', 'Gly', 'Asp'], patternLabel: 'Arg - Gly - Asp', effectText: '細胞接着部位：移動速度+26・会心+15%・HP+15%/ATK+10%/DEF+6%', hpBonus: 0.15, atkBonus: 0.1, defBonus: 0.06, speedBonus: 26, critBonus: 0.15 },
    { id: 'CARNOSINE', tier: 1, reqLevel: 8, name: 'カルノシン', pattern: ['Ala', 'His'], patternLabel: 'Ala - His', effectText: '疲労回復ジペプチド：毎ターンATP回復+10・HP+14%/ATK+6%/DEF+8%', hpBonus: 0.14, atkBonus: 0.06, defBonus: 0.08, atpRegen: 10 },
    { id: 'CATALYTIC_TRIAD', tier: 1, reqLevel: 8, name: '触媒三残基・活性部位', pattern: ['Asp', 'His', 'Ser'], patternLabel: 'Asp - His - Ser', effectText: 'セリンプロテアーゼ活性中心：スキル「セリン求核攻撃」解放・HP+18%/ATK+16%/DEF+8%', hpBonus: 0.18, atkBonus: 0.16, defBonus: 0.08, unlockSkill: 'SERINE_NUCLEOPHILE' },

    // Tier 2 (Lv.28+)
    { id: 'ZINC_FINGER', tier: 2, reqLevel: 28, name: '亜鉛フィンガー・モチーフ', pattern: ['Cys', 'X', 'X', 'Cys', 'His', 'X', 'X', 'His'], patternLabel: 'Cys - X - X - Cys - His - X - X - His', effectText: 'DNA結合ドメイン：Zn²⁺装備時ATK+22%＆会心+18%・HP+24%/ATK+14%/DEF+12%', hpBonus: 0.24, atkBonus: 0.14, defBonus: 0.12, synergyCoenzyme: 'ZINC_ION', synergyAtk: 0.22, synergyCrit: 0.18 },
    { id: 'EF_HAND', tier: 2, reqLevel: 28, name: 'EFハンド（Ca²⁺結合部位）', pattern: ['Asp', 'X', 'Asp', 'X', 'Asp', 'Gly'], patternLabel: 'Asp - X - Asp - X - Asp - Gly', effectText: 'Ca²⁺結合ループ：Ca²⁺装備時自動防御バリア＆DEF+24%・HP+22%/ATK+10%/DEF+18%', hpBonus: 0.22, atkBonus: 0.1, defBonus: 0.18, synergyCoenzyme: 'CA_ION', synergyDef: 0.24, autoBarrier: true },
    { id: 'PD_EXK', tier: 2, reqLevel: 28, name: 'PD-E-X-K モチーフ', pattern: ['Pro', 'Asp', 'Glu', 'X', 'Lys'], patternLabel: 'Pro - Asp - Glu - X - Lys', effectText: '制限酵素触媒コア前提パーツ！HP+25%/ATK+20%/DEF+12%', hpBonus: 0.25, atkBonus: 0.2, defBonus: 0.12 },

    // Tier 3 (Lv.55+)
    { id: 'ECORI', tier: 3, reqLevel: 55, name: '制限酵素 EcoRI', pattern: ['Pro', 'Asp', 'Glu', 'X', 'Lys'], patternLabel: 'PD-E-X-K ＋ Mg²⁺装備 ＋ フォールディング済 (Lv.55+)', requiresRecipe: 'PD_EXK', requiresCoenzyme: 'MG_ION', requiresFolded: true, effectText: 'GAATTC切断！必殺「パリンドローム二本鎖切断」(ドメイン大破)・HP+34%/ATK+26%/DEF+18%', hpBonus: 0.34, atkBonus: 0.26, defBonus: 0.18, unlockSkill: 'PALINDROME_CLEAVAGE' },
    { id: 'BAMHI_HINDIII', tier: 3, reqLevel: 55, name: '制限酵素 BamHI / HindIII', pattern: ['Pro', 'Asp', 'Glu', 'X', 'Lys'], patternLabel: 'PD-E-X-K ＋ Mg²⁺装備 ＋ 残基10以上 ＋ Arg/Leu含有 (Lv.55+)', requiresRecipe: 'PD_EXK', requiresCoenzyme: 'MG_ION', minLen: 10, requiresAnyAA: ['Arg', 'Leu'], effectText: 'GGATCC/AAGCTT切断！「粘着末端スラッシュ」解放・HP+32%/ATK+24%/DEF+16%', hpBonus: 0.32, atkBonus: 0.24, defBonus: 0.16, unlockSkill: 'STICKY_END_SLASH' },
    { id: 'MYOGLOBIN', tier: 3, reqLevel: 55, name: 'ミオグロビン（Myoglobin）', pattern: null, patternLabel: 'αヘリックス(または複合) ＋ 残基8+ ＋ ヘム鉄装備 ＋ フォールディング済 (Lv.55+)', requiresSec: ['ALPHA_HELIX', 'MIXED_DOMAIN'], minLen: 8, requiresCoenzyme: 'HEME_IRON', requiresFolded: true, effectText: '8本αヘリックス＋ヘム鉄！HP+38%/ATK+20%/DEF+24%・毎ターンHP12%＆ATP+16回復！', hpBonus: 0.38, atkBonus: 0.2, defBonus: 0.24, hpRegenRatio: 0.12, atpRegen: 16 },
    { id: 'GFP', tier: 3, reqLevel: 55, name: '緑色蛍光タンパク質（GFP）', pattern: ['Ser', 'Tyr', 'Gly'], patternLabel: 'Ser - Tyr - Gly ＋ βシート(または複合) ＋ フォールディング済 (Lv.55+)', requiresSec: ['BETA_SHEET', 'MIXED_DOMAIN'], requiresFolded: true, effectText: '緑色発光βバレル！状態異常確率・変性＆pHスリップ50%軽減・HP+32%/ATK+18%/DEF+26%', hpBonus: 0.32, atkBonus: 0.18, defBonus: 0.26, statusReduce50: true },

    // === 隠しレシピ4種（宝箱の設計図入手でレシピ帳にアンロック） ===
    { id: 'INSULIN', tier: 2, reqLevel: 28, secret: true, name: '【隠し】インスリン（Insulin）', pattern: ['Cys', 'Cys', 'Thr', 'Ser', 'Ile', 'Cys'], patternLabel: 'Cys - Cys - Thr - Ser - Ile - Cys (Lv.28+)', effectText: 'A/B鎖ジスルフィド架橋！HP+28%/ATK+12%/DEF+16%・持続再生スキル解放！', hpBonus: 0.28, atkBonus: 0.12, defBonus: 0.16, hpRegenRatio: 0.06, unlockSkill: 'INSULIN_REGEN' },
    { id: 'COLLAGEN', tier: 2, reqLevel: 28, secret: true, name: '【隠し】コラーゲン三重らせん', pattern: ['Gly', 'Pro', 'Pro', 'Gly', 'Pro', 'Pro'], patternLabel: 'Gly - Pro - Pro - Gly - Pro - Pro (Lv.28+)', effectText: '強靭な三重らせん繊維！HP+26%/DEF+30%・最大水素結合+12・断裂率50%減', hpBonus: 0.26, atkBonus: 0.1, defBonus: 0.3, hBondResist: 0.5 },
    { id: 'LUCIFERASE', tier: 3, reqLevel: 55, secret: true, name: '【隠し】ルシフェラーゼ（生物発光酵素）', pattern: ['Thr', 'Ser', 'Gly', 'Ser', 'Thr', 'Gly'], patternLabel: 'Thr - Ser - Gly - Ser - Thr - Gly (Lv.55+)', effectText: '光属性ATK+16%・会心+22%・必殺「バイオルミネッセンス閃光」解放・HP+32%/ATK+24%', hpBonus: 0.32, atkBonus: 0.24, defBonus: 0.16, critBonus: 0.22, lightBonus: 0.16, unlockSkill: 'BIOLUM_FLASH' },
    { id: 'TAQ_POLYMERASE', tier: 3, reqLevel: 55, secret: true, name: '【隠し】タキポリメラーゼ（Taq）', pattern: ['Asp', 'Glu', 'Leu', 'Ala', 'Arg', 'Lys'], patternLabel: 'Asp - Glu - Leu - Ala - Arg - Lys ＋ Mg²⁺装備 (Lv.55+)', requiresCoenzyme: 'MG_ION', effectText: '好熱菌の超耐熱酵素！高熱ストレス＆熱変性を完全無効化・HP+35%/ATK+25%/DEF+22%', hpBonus: 0.35, atkBonus: 0.25, defBonus: 0.22, heatImmune: true },
  ];

  function matchSequencePattern(chain, pattern) {
    if (!pattern || pattern.length === 0) return true;
    if (chain.length < pattern.length) return false;
    for (let i = 0; i <= chain.length - pattern.length; i++) {
      let ok = true;
      for (let j = 0; j < pattern.length; j++) {
        if (pattern[j] !== 'X' && chain[i + j] !== pattern[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  function detectSpamPenalty(chain) {
    let maxRun = 1;
    let currentRun = 1;
    let penaltyRuns = 0;
    for (let i = 1; i < chain.length; i++) {
      if (chain[i] === chain[i - 1]) {
        currentRun++;
        if (currentRun > maxRun) maxRun = currentRun;
        if (currentRun === 3) penaltyRuns++;
      } else {
        currentRun = 1;
      }
    }
    const hasSpamPenalty = maxRun >= 3;
    const multiplier = hasSpamPenalty ? Math.max(0.2, 0.38 - (penaltyRuns - 1) * 0.1) : 1.0;
    return { hasSpamPenalty, maxRun, penaltyRuns, multiplier };
  }

  /** レベルロック確認を含む：現在「配列・装備条件を満たしている」レシピと「レベルも満たして有効化可能」なレシピを評価 */
  function evaluateRecipeStates(player) {
    const chain = player.chain || ['Met'];
    const eq = isCoenzymeUnlocked(player) ? (player.equippedCoenzymes || []) : [];
    const secrets = player.unlockedSecrets || [];
    const lv = player.level || 1;
    const patternMet = new Set();
    const eligible = new Set();

    for (let pass = 0; pass < 2; pass++) {
      for (const r of RECIPES) {
        if (r.secret && !secrets.includes(r.id)) continue;
        if (r.pattern && !matchSequencePattern(chain, r.pattern)) continue;
        if (r.requiresRecipe && !patternMet.has(r.requiresRecipe)) continue;
        if (r.requiresCoenzyme && !eq.includes(r.requiresCoenzyme)) continue;
        if (r.requiresFolded && !player.folded) continue;
        if (r.minLen && chain.length < r.minLen) continue;
        if (r.requiresSec && !r.requiresSec.includes(player.secondaryStructure)) continue;
        if (r.requiresAnyAA && !r.requiresAnyAA.some((c) => chain.includes(c))) continue;
        patternMet.add(r.id);
        if (lv >= (r.reqLevel || 1)) {
          eligible.add(r.id);
        }
      }
    }
    return { patternMet: Array.from(patternMet), eligible: Array.from(eligible) };
  }

  function evaluateRecipes(player) {
    return evaluateRecipeStates(player).eligible;
  }

  /** 同時発動枠（最大3枠）＋レベル条件を満たす実際に発動中のレシピ配列を返す */
  function getEffectiveActiveRecipes(player) {
    const eligible = evaluateRecipes(player);
    const active = Array.isArray(player.activeRecipes) ? player.activeRecipes : [];
    return active.filter((id) => eligible.includes(id)).slice(0, MAX_ACTIVE_RECIPES);
  }

  function isSecondaryUnlocked(player) {
    return (player.level || 1) >= LEVEL_LOCKS.SECONDARY.level;
  }

  function isFoldingUnlocked(player) {
    return (player.level || 1) >= LEVEL_LOCKS.FOLDING.level;
  }

  function canUnlockCoenzyme(player) {
    return (player.level || 1) >= LEVEL_LOCKS.COENZYME.level;
  }

  function isCoenzymeUnlocked(player) {
    const lvOk = (player.level || 1) >= LEVEL_LOCKS.COENZYME.level;
    const activated =
      Boolean(player.flags && player.flags.holo_unlocked) ||
      (Array.isArray(player.equippedCoenzymes) && player.equippedCoenzymes.length > 0);
    return lvOk && activated;
  }

  /** レベル条件を満たしているのに未進化の段階を返す（HUDの「! 進化可能」アラート誘導用） */
  function getPendingEvolution(player) {
    const lv = player.level || 1;
    if (lv >= LEVEL_LOCKS.SECONDARY.level && (!player.secondaryStructure || player.secondaryStructure === 'NONE')) {
      return {
        id: 'SECONDARY',
        level: LEVEL_LOCKS.SECONDARY.level,
        targetName: '二次構造（nmol 昇格）',
        actionText: '二次構造の獲得',
        tab: 'folding',
      };
    }
    if (lv >= LEVEL_LOCKS.FOLDING.level && !player.folded) {
      return {
        id: 'FOLDING',
        level: LEVEL_LOCKS.FOLDING.level,
        targetName: '三次構造・フォールディング（μmol 昇格）',
        actionText: 'フォールディング',
        tab: 'folding',
      };
    }
    const holoActivated = isCoenzymeUnlocked(player);
    if (lv >= LEVEL_LOCKS.COENZYME.level && !holoActivated) {
      return {
        id: 'COENZYME',
        level: LEVEL_LOCKS.COENZYME.level,
        targetName: 'ホロ酵素化・補酵素装備（mmol 昇格）',
        actionText: 'ホロ酵素化（活性ポケット解放）',
        tab: 'folding',
      };
    }
    if (
      lv >= LEVEL_LOCKS.COENZYME.level &&
      holoActivated &&
      (!player.equippedCoenzymes || player.equippedCoenzymes.length === 0) &&
      Array.isArray(player.ownedCoenzymes) &&
      player.ownedCoenzymes.length > 0
    ) {
      return {
        id: 'COENZYME_EQUIP',
        level: LEVEL_LOCKS.COENZYME.level,
        targetName: '補酵素装備（mmol 昇格）',
        actionText: '補酵素の装備',
        tab: 'coenzyme',
      };
    }
    return null;
  }

  /** ボス戦・フィールド戦で「単位の壁」に当たった際の具体的な解決ガイド文を返す */
  function getUnitWallAdvice(player, enemyMaxHp, requiredUnitRank = null) {
    const enemyRank = Number.isInteger(requiredUnitRank) ? requiredUnitRank : getUnitRank(enemyMaxHp);
    if (enemyRank === 1 && (!player.secondaryStructure || player.secondaryStructure === 'NONE')) {
      return '⚠️ 単位不足！メニューの構造進化から上位構造へ進化してください（Lv.15〜 二次構造で nmol 昇格）';
    }
    if (enemyRank >= 2 && !player.folded) {
      return '⚠️ 単位不足！メニューの構造進化から上位構造へ進化してください（Lv.38〜 フォールディングで μmol 昇格）';
    }
    if (enemyRank >= 3) {
      return '⚠️ 単位不足！メニューの構造進化から上位構造へ進化してください（Lv.65〜 ホロ酵素化＋補酵素装備で mmol 昇格）';
    }
    return '⚠️ 単位不足！メニューの構造進化から上位構造へ進化してください';
  }

  /** 固有素材マスタ */
  const MATERIALS = {
    VITAMIN_B6: { id: 'VITAMIN_B6', name: 'ビタミンB6', chapter: 1, color: '#fde047', rare: true, desc: 'Stage 1〜2 レアドロップ。所持で最大ATP+6・ATK+4%。' },
    ATP_SYNTHASE_SHARD: { id: 'ATP_SYNTHASE_SHARD', name: 'ATP合成酵素の欠片', chapter: 1, color: '#38bdf8', rare: true, desc: 'Stage 1〜2 レアドロップ。所持で毎ターンATP回復+2。' },
    POLAR_FRAGMENT: { id: 'POLAR_FRAGMENT', name: '極性基フラグメント', chapter: 3, color: '#f472b6', rare: false, desc: 'Stage 3〜4 固有素材。' },
    IONIC_RING_MAT: { id: 'IONIC_RING_MAT', name: 'イオン・環状素材', chapter: 5, color: '#c084fc', rare: false, desc: 'Stage 5〜6 固有素材。' },
    OLIGOSACCHARIDE: { id: 'OLIGOSACCHARIDE', name: 'オリゴ糖', chapter: 5, color: '#6ee7b7', rare: true, desc: 'Stage 5 レアドロップ。所持で最大HP+12%＆変性耐性+6%。' },
    AROMATIC_MAT: { id: 'AROMATIC_MAT', name: '芳香環素材', chapter: 7, color: '#fb923c', rare: false, desc: 'Stage 7〜8 固有素材。' },
  };

  /** バトル＆クイックホットバー消費アイテム */
  const ITEMS = {
    ATP_CAPSULE: { id: 'ATP_CAPSULE', name: 'ATPカプセル', desc: 'MP(ATP)を全回復するエネルギー結晶' },
    PH_BUFFER: { id: 'PH_BUFFER', name: 'pH緩衝液', desc: '周辺pHを7.4に中和し、変性解除＆HP回復' },
    MOLECULAR_CHAPERONE: { id: 'MOLECULAR_CHAPERONE', name: '分子シャペロン', desc: '水素結合を4本修復＆HP45%回復＆変性解除' },
    PROTEASE_INHIBITOR: { id: 'PROTEASE_INHIBITOR', name: 'プロテアーゼ阻害薬', desc: '敵ATK低下＆フィールド15秒攻撃力+30%ブースト' },
    BUFFER_SOLUTION: { id: 'BUFFER_SOLUTION', name: '安定化バッファー', desc: 'HPを65%回復し、変性＆pH異常を完全解除' },
    CATALYST_BOOST: { id: 'CATALYST_BOOST', name: '触媒オーバードライブ', desc: '3ターン攻撃力1.5倍＋ATPを20回復' },
  };

  /**
   * 全8ステージ エネミーマスター（厳密な適正レベルゾーニング・固有ドロップ・多彩な攻撃パターン）
   * patterns: 'fan_slash' | 'donut_pulse' | 'laser_beam' | 'spread_homing' | 'acid_pool_aoe' | 'double_charge' | 'melee' | 'ranged' | 'charger'
   */
  const ENEMY_MASTER = {
    // Stage 1: 細胞質の村 (Lv.1-10, pmol帯) — 予備動作長め・単発攻撃中心・S/金属/補酵素ドロップ無し
    s1_ros: {
      id: 's1_ros', stage: 1, chapter: 1, areaName: 'Stage 1 細胞質の村',
      name: 'フリーラジカル', level: 2, exp: 32, isRadical: true,
      visualType: 'ros', aiType: 'ranged', projectileType: 'radical_spread', attackPatterns: ['ranged'],
      color: '#fb7185', hp: 118, atk: 26, speed: 56,
      dropTable: [
        { kind: 'atom', id: 'C', min: 1, max: 2, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 2, max: 3, chance: 0.90 },
        { kind: 'atom', id: 'O', min: 2, max: 3, chance: 0.90 },
        { kind: 'atom', id: 'N', min: 1, max: 1, chance: 0.80 },
        { kind: 'item', id: 'ATP_CAPSULE', chance: 0.24 },
        { kind: 'material', id: 'VITAMIN_B6', chance: 0.04, rare: true },
        { kind: 'material', id: 'ATP_SYNTHASE_SHARD', chance: 0.04, rare: true },
      ],
    },
    s1_peptide: {
      id: 's1_peptide', stage: 1, chapter: 1, areaName: 'Stage 1 細胞質の村',
      name: '悪玉オリゴペプチド', level: 6, exp: 52, isRadical: false,
      visualType: 'bad_peptide', aiType: 'melee', attackPatterns: ['melee'],
      color: '#f59e0b', hp: 189, atk: 43, speed: 60,
      dropTable: [
        { kind: 'atom', id: 'C', min: 1, max: 3, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 1, max: 3, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 1, max: 2, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 1, max: 2, chance: 0.85 },
        { kind: 'item', id: 'ATP_CAPSULE', chance: 0.20 },
        { kind: 'material', id: 'VITAMIN_B6', chance: 0.04, rare: true },
        { kind: 'material', id: 'ATP_SYNTHASE_SHARD', chance: 0.04, rare: true },
      ],
    },
    s1_micelle: {
      id: 's1_micelle', stage: 1, chapter: 1, areaName: 'Stage 1 細胞質の村',
      name: '過酸化脂質ミセル', level: 10, exp: 75, isRadical: true,
      visualType: 'lipid_mutant', aiType: 'charger', attackPatterns: ['charger'],
      color: '#f43f5e', hp: 311, atk: 74, speed: 64,
      dropTable: [
        { kind: 'atom', id: 'C', min: 2, max: 3, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 2, max: 3, chance: 0.88 },
        { kind: 'atom', id: 'O', min: 2, max: 3, chance: 0.88 },
        { kind: 'atom', id: 'N', min: 1, max: 2, chance: 0.82 },
        { kind: 'item', id: 'ATP_CAPSULE', chance: 0.22 },
        { kind: 'material', id: 'VITAMIN_B6', chance: 0.04, rare: true },
        { kind: 'material', id: 'ATP_SYNTHASE_SHARD', chance: 0.04, rare: true },
      ],
    },

    // Stage 2: 解糖系の水路 (Lv.11-22, pmol上位〜nmol入門)
    s2_pyruvate: {
      id: 's2_pyruvate', stage: 2, chapter: 2, areaName: 'Stage 2 解糖系の水路',
      name: 'ピルビン酸ラジカル', level: 13, exp: 95, isRadical: true,
      visualType: 'ros', aiType: 'ranged', projectileType: 'proton_beam', attackPatterns: ['ranged'],
      color: '#38bdf8', hp: 399, atk: 95, speed: 64,
      dropTable: [
        { kind: 'atom', id: 'C', min: 2, max: 3, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 2, max: 4, chance: 0.88 },
        { kind: 'atom', id: 'O', min: 2, max: 3, chance: 0.88 },
        { kind: 'atom', id: 'N', min: 1, max: 2, chance: 0.80 },
        { kind: 'item', id: 'ATP_CAPSULE', chance: 0.25 },
        { kind: 'material', id: 'ATP_SYNTHASE_SHARD', chance: 0.05, rare: true },
      ],
    },
    s2_hexokinase: {
      id: 's2_hexokinase', stage: 2, chapter: 2, areaName: 'Stage 2 解糖系の水路',
      name: '暴走キナーゼ断片', level: 17, exp: 125, isRadical: false,
      visualType: 'bad_peptide', aiType: 'melee', attackPatterns: ['fan_slash'],
      color: '#06b6d4', hp: 2380, atk: 552, speed: 68,
      dropTable: [
        { kind: 'atom', id: 'C', min: 2, max: 4, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 2, max: 4, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 2, max: 3, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 2, max: 3, chance: 0.85 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.14 },
        { kind: 'material', id: 'VITAMIN_B6', chance: 0.05, rare: true },
      ],
    },
    s2_lactate: {
      id: 's2_lactate', stage: 2, chapter: 2, areaName: 'Stage 2 解糖系の水路',
      name: '乳酸アシドーシス塊', level: 21, exp: 158, isRadical: true,
      visualType: 'proton', aiType: 'ranged', projectileType: 'radical_spread', attackPatterns: ['acid_pool_aoe', 'ranged'],
      color: '#22d3ee', hp: 3280, atk: 759, speed: 66,
      dropTable: [
        { kind: 'atom', id: 'C', min: 2, max: 4, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 3, max: 4, chance: 0.88 },
        { kind: 'atom', id: 'O', min: 2, max: 4, chance: 0.88 },
        { kind: 'atom', id: 'N', min: 2, max: 3, chance: 0.82 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.18 },
      ],
    },

    // Stage 3: 粗面小胞体の街道 (Lv.23-35, nmol帯・S初登場・Ca2+/Zn2+)
    s3_ox_ros: {
      id: 's3_ox_ros', stage: 3, chapter: 3, areaName: 'Stage 3 粗面小胞体の街道',
      name: '過酸化ラジカル', level: 25, exp: 195, isRadical: true,
      visualType: 'ros', aiType: 'ranged', projectileType: 'radical_spread', attackPatterns: ['spread_homing', 'donut_pulse'],
      color: '#fb923c', hp: 5050, atk: 1210, speed: 70,
      dropTable: [
        { kind: 'atom', id: 'C', min: 2, max: 3, chance: 0.80 },
        { kind: 'atom', id: 'H', min: 2, max: 4, chance: 0.86 },
        { kind: 'atom', id: 'O', min: 2, max: 4, chance: 0.86 },
        { kind: 'atom', id: 'N', min: 1, max: 3, chance: 0.80 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.45 },
        { kind: 'material', id: 'POLAR_FRAGMENT', chance: 0.20 },
        { kind: 'item', id: 'MOLECULAR_CHAPERONE', chance: 0.18 },
        { kind: 'coenzyme', id: 'CA_ION', chance: 0.04, rare: true },
        { kind: 'coenzyme', id: 'ZINC_ION', chance: 0.04, rare: true },
      ],
    },
    s3_thiol: {
      id: 's3_thiol', stage: 3, chapter: 3, areaName: 'Stage 3 粗面小胞体の街道',
      name: 'チオール変性ペプチド', level: 30, exp: 245, isRadical: false,
      visualType: 'bad_peptide', aiType: 'melee', attackPatterns: ['fan_slash', 'melee'],
      color: '#f43f5e', hp: 7520, atk: 1800, speed: 74,
      dropTable: [
        { kind: 'atom', id: 'C', min: 2, max: 4, chance: 0.80 },
        { kind: 'atom', id: 'H', min: 2, max: 4, chance: 0.80 },
        { kind: 'atom', id: 'O', min: 2, max: 3, chance: 0.80 },
        { kind: 'atom', id: 'N', min: 2, max: 3, chance: 0.80 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.45 },
        { kind: 'material', id: 'POLAR_FRAGMENT', chance: 0.20 },
        { kind: 'item', id: 'MOLECULAR_CHAPERONE', chance: 0.18 },
        { kind: 'coenzyme', id: 'CA_ION', chance: 0.04, rare: true },
        { kind: 'coenzyme', id: 'ZINC_ION', chance: 0.04, rare: true },
      ],
    },
    s3_lipid: {
      id: 's3_lipid', stage: 3, chapter: 3, areaName: 'Stage 3 粗面小胞体の街道',
      name: '大型過酸化脂質体', level: 34, exp: 295, isRadical: true,
      visualType: 'lipid_mutant', aiType: 'charger', attackPatterns: ['double_charge'],
      color: '#fbbf24', hp: 10350, atk: 2480, speed: 78,
      dropTable: [
        { kind: 'atom', id: 'C', min: 3, max: 4, chance: 0.80 },
        { kind: 'atom', id: 'H', min: 3, max: 4, chance: 0.80 },
        { kind: 'atom', id: 'O', min: 2, max: 4, chance: 0.80 },
        { kind: 'atom', id: 'N', min: 2, max: 3, chance: 0.80 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.30 },
        { kind: 'material', id: 'POLAR_FRAGMENT', chance: 0.20 },
        { kind: 'item', id: 'MOLECULAR_CHAPERONE', chance: 0.18 },
        { kind: 'coenzyme', id: 'CA_ION', chance: 0.04, rare: true },
        { kind: 'coenzyme', id: 'ZINC_ION', chance: 0.04, rare: true },
      ],
    },

    // Stage 4: リソソームの酸性廃墟 (Lv.36-48, nmol上位〜μmol)
    s4_acid_proton: {
      id: 's4_acid_proton', stage: 4, chapter: 4, areaName: 'Stage 4 リソソームの酸性廃墟',
      name: '強酸プロトン雲', level: 37, exp: 355, isRadical: true,
      visualType: 'proton', aiType: 'ranged', projectileType: 'proton_beam', attackPatterns: ['acid_pool_aoe', 'donut_pulse'],
      color: '#84cc16', hp: 13140, atk: 3140, speed: 74,
      dropTable: [
        { kind: 'atom', id: 'C', min: 3, max: 4, chance: 0.82 },
        { kind: 'atom', id: 'H', min: 3, max: 5, chance: 0.92 },
        { kind: 'atom', id: 'O', min: 3, max: 4, chance: 0.88 },
        { kind: 'atom', id: 'N', min: 2, max: 3, chance: 0.80 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.35 },
        { kind: 'material', id: 'POLAR_FRAGMENT', chance: 0.20 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.22 },
        { kind: 'coenzyme', id: 'CA_ION', chance: 0.04, rare: true },
      ],
    },
    s4_cathepsin: {
      id: 's4_cathepsin', stage: 4, chapter: 4, areaName: 'Stage 4 リソソームの酸性廃墟',
      name: 'カテプシン断片', level: 43, exp: 420, isRadical: false,
      visualType: 'protease', aiType: 'melee', attackPatterns: ['fan_slash', 'acid_pool_aoe'],
      color: '#a3e635', hp: 3860000, atk: 927000, speed: 80,
      dropTable: [
        { kind: 'atom', id: 'C', min: 3, max: 5, chance: 0.84 },
        { kind: 'atom', id: 'H', min: 3, max: 5, chance: 0.86 },
        { kind: 'atom', id: 'O', min: 3, max: 4, chance: 0.84 },
        { kind: 'atom', id: 'N', min: 2, max: 4, chance: 0.84 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.40 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.20 },
        { kind: 'item', id: 'PROTEASE_INHIBITOR', chance: 0.14 },
        { kind: 'coenzyme', id: 'ZINC_ION', chance: 0.04, rare: true },
      ],
    },
    s4_autophagy: {
      id: 's4_autophagy', stage: 4, chapter: 4, areaName: 'Stage 4 リソソームの酸性廃墟',
      name: '貪食リソソーム塊', level: 47, exp: 495, isRadical: true,
      visualType: 'lipid_mutant', aiType: 'charger', attackPatterns: ['double_charge', 'acid_pool_aoe'],
      color: '#22c55e', hp: 5310000, atk: 1280000, speed: 82,
      dropTable: [
        { kind: 'atom', id: 'C', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 4, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 3, max: 4, chance: 0.82 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.40 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.20 },
        { kind: 'item', id: 'MOLECULAR_CHAPERONE', chance: 0.16 },
      ],
    },

    // Stage 5: ゴルジ体の試練場 (Lv.49-60, μmol帯・オリゴ糖・Mg2+)
    s5_proton: {
      id: 's5_proton', stage: 5, chapter: 5, areaName: 'Stage 5 ゴルジ体の試練場',
      name: '酸性プロトン塊', level: 51, exp: 580, isRadical: false,
      visualType: 'proton', aiType: 'ranged', projectileType: 'proton_beam', attackPatterns: ['donut_pulse', 'spread_homing'],
      color: '#c084fc', hp: 7840000, atk: 1900000, speed: 78,
      dropTable: [
        { kind: 'atom', id: 'C', min: 3, max: 5, chance: 0.82 },
        { kind: 'atom', id: 'H', min: 4, max: 6, chance: 0.92 },
        { kind: 'atom', id: 'O', min: 3, max: 5, chance: 0.88 },
        { kind: 'atom', id: 'N', min: 2, max: 4, chance: 0.80 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.35 },
        { kind: 'material', id: 'IONIC_RING_MAT', chance: 0.20 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.15 },
        { kind: 'material', id: 'OLIGOSACCHARIDE', chance: 0.04, rare: true },
        { kind: 'coenzyme', id: 'MG_ION', chance: 0.04, rare: true },
      ],
    },
    s5_glycan: {
      id: 's5_glycan', stage: 5, chapter: 5, areaName: 'Stage 5 ゴルジ体の試練場',
      name: '糖鎖大型変異体', level: 55, exp: 660, isRadical: false,
      visualType: 'lipid_mutant', aiType: 'charger', attackPatterns: ['double_charge', 'fan_slash'],
      color: '#ec4899', hp: 10800000, atk: 2620000, speed: 78,
      dropTable: [
        { kind: 'atom', id: 'C', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 2, max: 4, chance: 0.82 },
        { kind: 'atom', id: 'S', min: 1, max: 2, chance: 0.35 },
        { kind: 'material', id: 'IONIC_RING_MAT', chance: 0.20 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.15 },
        { kind: 'item', id: 'PROTEASE_INHIBITOR', chance: 0.12 },
        { kind: 'material', id: 'OLIGOSACCHARIDE', chance: 0.04, rare: true },
        { kind: 'coenzyme', id: 'MG_ION', chance: 0.04, rare: true },
      ],
    },
    s5_protease: {
      id: 's5_protease', stage: 5, chapter: 5, areaName: 'Stage 5 ゴルジ体の試練場',
      name: 'プロテアーゼ断片', level: 59, exp: 760, isRadical: true,
      visualType: 'protease', aiType: 'melee', attackPatterns: ['fan_slash', 'donut_pulse'],
      color: '#a855f7', hp: 14850000, atk: 3600000, speed: 86,
      dropTable: [
        { kind: 'atom', id: 'C', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 1, max: 3, chance: 0.40 },
        { kind: 'material', id: 'IONIC_RING_MAT', chance: 0.20 },
        { kind: 'item', id: 'PH_BUFFER', chance: 0.15 },
        { kind: 'item', id: 'PROTEASE_INHIBITOR', chance: 0.16 },
        { kind: 'material', id: 'OLIGOSACCHARIDE', chance: 0.04, rare: true },
        { kind: 'coenzyme', id: 'MG_ION', chance: 0.04, rare: true },
      ],
    },

    // Stage 6: ミトコンドリア内膜（電子伝達系）(Lv.61-72, μmol上位〜mmol入門) — レーザー＆複合AI！
    s6_electron_beam: {
      id: 's6_electron_beam', stage: 6, chapter: 6, areaName: 'Stage 6 ミトコンドリア内膜',
      name: '高圧電子シューター', level: 63, exp: 890, isRadical: true,
      visualType: 'ros', aiType: 'ranged', projectileType: 'proton_beam', attackPatterns: ['laser_beam', 'spread_homing'],
      color: '#38bdf8', hp: 21400000, atk: 5110000, speed: 82,
      dropTable: [
        { kind: 'atom', id: 'C', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 4, max: 6, chance: 0.90 },
        { kind: 'atom', id: 'O', min: 4, max: 6, chance: 0.90 },
        { kind: 'atom', id: 'N', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 3, chance: 0.45 },
        { kind: 'material', id: 'IONIC_RING_MAT', chance: 0.22 },
        { kind: 'item', id: 'ATP_CAPSULE', chance: 0.25 },
        { kind: 'coenzyme', id: 'NAD_PLUS', chance: 0.03, rare: true },
        { kind: 'coenzyme', id: 'FAD', chance: 0.03, rare: true },
      ],
    },
    s6_complex_pulse: {
      id: 's6_complex_pulse', stage: 6, chapter: 6, areaName: 'Stage 6 ミトコンドリア内膜',
      name: '暴走複合体III', level: 67, exp: 1020, isRadical: true,
      visualType: 'proton', aiType: 'ranged', projectileType: 'radical_spread', attackPatterns: ['donut_pulse', 'laser_beam'],
      color: '#fbbf24', hp: 29400000, atk: 7040000, speed: 84,
      dropTable: [
        { kind: 'atom', id: 'C', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 4, max: 6, chance: 0.88 },
        { kind: 'atom', id: 'O', min: 4, max: 6, chance: 0.88 },
        { kind: 'atom', id: 'N', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 3, chance: 0.45 },
        { kind: 'material', id: 'IONIC_RING_MAT', chance: 0.22 },
        { kind: 'item', id: 'CATALYST_BOOST', chance: 0.16 },
        { kind: 'coenzyme', id: 'FAD', chance: 0.03, rare: true },
      ],
    },
    s6_superoxide: {
      id: 's6_superoxide', stage: 6, chapter: 6, areaName: 'Stage 6 ミトコンドリア内膜',
      name: 'スーパーオキシド突撃体', level: 71, exp: 1180, isRadical: true,
      visualType: 'lipid_mutant', aiType: 'charger', attackPatterns: ['double_charge', 'fan_slash'],
      color: '#f97316', hp: 40500000, atk: 9680000, speed: 88,
      dropTable: [
        { kind: 'atom', id: 'C', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 4, max: 6, chance: 0.88 },
        { kind: 'atom', id: 'N', min: 3, max: 5, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 3, chance: 0.45 },
        { kind: 'item', id: 'MOLECULAR_CHAPERONE', chance: 0.18 },
        { kind: 'coenzyme', id: 'HEME_IRON', chance: 0.02, rare: true },
      ],
    },

    // Stage 7: 核膜孔の回廊 (Lv.73-84, mmol帯)
    s7_nuclease: {
      id: 's7_nuclease', stage: 7, chapter: 7, areaName: 'Stage 7 核膜孔の回廊',
      name: '変異ヌクレアーゼ', level: 75, exp: 1360, isRadical: false,
      visualType: 'protease', aiType: 'melee', attackPatterns: ['fan_slash', 'laser_beam'],
      color: '#a78bfa', hp: 7460000000, atk: 1720000000, speed: 88,
      dropTable: [
        { kind: 'atom', id: 'C', min: 4, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 4, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 3, chance: 0.45 },
        { kind: 'material', id: 'AROMATIC_MAT', chance: 0.22 },
        { kind: 'item', id: 'PROTEASE_INHIBITOR', chance: 0.16 },
        { kind: 'coenzyme', id: 'MG_ION', chance: 0.04, rare: true },
      ],
    },
    s7_intercalator: {
      id: 's7_intercalator', stage: 7, chapter: 7, areaName: 'Stage 7 核膜孔の回廊',
      name: '芳香族インターカレーター', level: 79, exp: 1580, isRadical: true,
      visualType: 'heavy_metal', aiType: 'ranged', projectileType: 'heavy_toxic', attackPatterns: ['laser_beam', 'acid_pool_aoe'],
      color: '#c084fc', hp: 10270000000, atk: 2360000000, speed: 84,
      dropTable: [
        { kind: 'atom', id: 'C', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 4, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 3, chance: 0.45 },
        { kind: 'material', id: 'AROMATIC_MAT', chance: 0.22 },
        { kind: 'item', id: 'CATALYST_BOOST', chance: 0.16 },
        { kind: 'coenzyme', id: 'NAD_PLUS', chance: 0.025, rare: true },
        { kind: 'coenzyme', id: 'FAD', chance: 0.025, rare: true },
      ],
    },
    s7_histone_mut: {
      id: 's7_histone_mut', stage: 7, chapter: 7, areaName: 'Stage 7 核膜孔の回廊',
      name: '暴走ヒストン複合体', level: 83, exp: 1820, isRadical: false,
      visualType: 'lipid_mutant', aiType: 'charger', attackPatterns: ['double_charge', 'donut_pulse'],
      color: '#f472b6', hp: 14130000000, atk: 3250000000, speed: 90,
      dropTable: [
        { kind: 'atom', id: 'C', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 4, chance: 0.45 },
        { kind: 'material', id: 'AROMATIC_MAT', chance: 0.22 },
        { kind: 'item', id: 'BUFFER_SOLUTION', chance: 0.16 },
        { kind: 'coenzyme', id: 'ZINC_ION', chance: 0.04, rare: true },
      ],
    },

    // Stage 8: 活性中心の深淵 (Lv.85-95, mmol帯最終エリア)
    s8_heavy_hg: {
      id: 's8_heavy_hg', stage: 8, chapter: 8, areaName: 'Stage 8 活性中心の深淵',
      name: '重金属イオン(Hg²⁺)', level: 86, exp: 2100, isRadical: true,
      visualType: 'heavy_metal', aiType: 'ranged', projectileType: 'heavy_toxic', attackPatterns: ['laser_beam', 'spread_homing'],
      color: '#f43f5e', hp: 18850000000, atk: 4200000000, speed: 86,
      dropTable: [
        { kind: 'atom', id: 'C', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 4, max: 6, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 4, chance: 0.45 },
        { kind: 'material', id: 'AROMATIC_MAT', chance: 0.22 },
        { kind: 'item', id: 'PROTEASE_INHIBITOR', chance: 0.16 },
        { kind: 'coenzyme', id: 'MG_ION', chance: 0.04, rare: true },
        { kind: 'coenzyme', id: 'NAD_PLUS', chance: 0.025, rare: true },
        { kind: 'coenzyme', id: 'FAD', chance: 0.025, rare: true },
        { kind: 'coenzyme', id: 'HEME_IRON', chance: 0.015, rare: true },
      ],
    },
    s8_protease: {
      id: 's8_protease', stage: 8, chapter: 8, areaName: 'Stage 8 活性中心の深淵',
      name: '深淵プロテアーゼ刺客', level: 90, exp: 2450, isRadical: false,
      visualType: 'protease', aiType: 'melee', attackPatterns: ['fan_slash', 'donut_pulse'],
      color: '#fb7185', hp: 25930000000, atk: 5780000000, speed: 92,
      dropTable: [
        { kind: 'atom', id: 'C', min: 5, max: 8, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 5, max: 8, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 2, max: 4, chance: 0.45 },
        { kind: 'material', id: 'AROMATIC_MAT', chance: 0.22 },
        { kind: 'item', id: 'PROTEASE_INHIBITOR', chance: 0.18 },
        { kind: 'item', id: 'BUFFER_SOLUTION', chance: 0.16 },
        { kind: 'coenzyme', id: 'NAD_PLUS', chance: 0.025, rare: true },
        { kind: 'coenzyme', id: 'FAD', chance: 0.025, rare: true },
        { kind: 'coenzyme', id: 'HEME_IRON', chance: 0.015, rare: true },
      ],
    },
    s8_heavy_pb: {
      id: 's8_heavy_pb', stage: 8, chapter: 8, areaName: 'Stage 8 活性中心の深淵',
      name: '鉛イオン突撃体(Pb²⁺)', level: 94, exp: 2900, isRadical: true,
      visualType: 'heavy_metal', aiType: 'charger', attackPatterns: ['double_charge', 'laser_beam'],
      color: '#e11d48', hp: 35670000000, atk: 7950000000, speed: 94,
      dropTable: [
        { kind: 'atom', id: 'C', min: 5, max: 8, chance: 0.85 },
        { kind: 'atom', id: 'H', min: 5, max: 8, chance: 0.85 },
        { kind: 'atom', id: 'O', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'N', min: 5, max: 7, chance: 0.85 },
        { kind: 'atom', id: 'S', min: 3, max: 4, chance: 0.45 },
        { kind: 'material', id: 'AROMATIC_MAT', chance: 0.22 },
        { kind: 'item', id: 'CATALYST_BOOST', chance: 0.18 },
        { kind: 'coenzyme', id: 'NAD_PLUS', chance: 0.025, rare: true },
        { kind: 'coenzyme', id: 'FAD', chance: 0.025, rare: true },
        { kind: 'coenzyme', id: 'HEME_IRON', chance: 0.015, rare: true },
      ],
    },
  };

  function rollEnemyDrops(enemyDef) {
    const results = [];
    if (!enemyDef || !Array.isArray(enemyDef.dropTable)) return results;
    for (const entry of enemyDef.dropTable) {
      if (Math.random() <= entry.chance) {
        const min = entry.min || 1;
        const max = entry.max || min;
        const amount = min === max ? min : min + Math.floor(Math.random() * (max - min + 1));
        results.push({
          kind: entry.kind, id: entry.id, amount, chance: entry.chance,
          isRare: Boolean(entry.rare || entry.chance <= 0.15),
        });
      }
    }
    return results;
  }

  function getDropSources(kind, id) {
    const sources = [];
    for (const enemy of Object.values(ENEMY_MASTER)) {
      for (const entry of enemy.dropTable) {
        if (entry.kind === kind && entry.id === id) {
          const pct = entry.chance * 100;
          const pctStr = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
          sources.push({
            chapter: enemy.stage, areaName: enemy.areaName, enemyName: enemy.name, chance: entry.chance,
            label: `${enemy.areaName}「${enemy.name}」(${pctStr})`,
          });
        }
      }
    }
    if (kind === 'coenzyme') {
      for (const boss of Object.values(BOSSES)) {
        if (boss.rewards && boss.rewards.coenzyme === id) {
          sources.push({
            chapter: boss.stage, areaName: `Stage ${boss.stage} ボス`, enemyName: boss.name, chance: 1.0,
            label: `Stage ${boss.stage}ボス「${boss.name}」(確定 100%)`,
          });
        }
      }
    }
    return sources;
  }

  /** 分子メモ（初心者向け用語図鑑） */
  const GLOSSARY = {
    amino_acid: { term: 'アミノ酸（16種）＆ 等電点 (pI)', rpg: 'RPGでいうと：パーツ＆環境pHとの相性属性', desc: '酸性(Asp/Glu)は塩基性pHで、塩基性(Lys/Arg/His)は酸性pHで最大+40%強化！平均pIが環境pHと一致すると沈殿してDEF+30%！' },
    peptide_bond: { term: '実在レシピ＆同時発動枠（最大3枠）', rpg: 'RPGでいうと：最大3つセットできるパッシブ装備', desc: 'Tier 1(Lv.8〜)・Tier 2(Lv.28〜)・Tier 3(Lv.55〜)および宝箱の隠し設計図から完成させたレシピを3枠選んで戦います。' },
    ribosome: { term: 'リボソーム（配列合成工場）', rpg: 'RPGでいうと：仲間合成屋', desc: '原子からアミノ酸を連結。同じアミノ酸3連続以上は凝集ペナルティ（Pro-Proは2連続なのでコラーゲンOK）。' },
    atp: { term: 'ATP（エネルギー通貨）', rpg: 'RPGでいうと：MP', desc: 'スキルやダッシュで消費。高粘度ゾーンでは移動中にも少しずつ消費されます。' },
    mol_unit: { term: 'mol単位と「単位の壁」', rpg: 'RPGでいうと：桁違いの格差ルール', desc: '二次構造(Lv.15+)でnmol、フォールディング(Lv.38+)でμmol、ホロ酵素化＋補酵素(Lv.65+)でmmolへ昇格！推奨単位未満の敵には与ダメ95%カット(1/20)・被ダメ5倍。' },
    secondary_structure: { term: '二次構造（αヘリックス / βシート）', rpg: 'RPGでいうと：Lv.15解放のジョブスタイル', desc: 'Lv.15＋残基5以上＋原子コストで解放。表裏陰影の帯状螺旋や矢印シートに進化し nmol 帯へ昇格します。' },
    denaturation: { term: '変性・水素結合断裂・pH環境崩壊', rpg: 'RPGでいうと：構造損傷＆地形状態異常', desc: 'H結合70%未満で攻防-20%、40%未満で攻防-50%＆レシピ効果半減（Rキー修復）。pHが正常域(7.2〜7.6)を外れると毎ターン/毎秒5%スリップ＆ATP消費1.5倍（Bキー中和）。' },
    chaperone_folding: { term: 'フォールディング（三次構造化）', rpg: 'RPGでいうと：Lv.38解放の立体覚醒', desc: 'Lv.38＋残基6以上＋原子コストで解放。μmol 帯の立体リボンタンパク質へ覚醒し、Stage 4〜6ボスに対抗できます！' },
    coenzyme_holo: { term: '補酵素・ホロ酵素（活性ポケット）', rpg: 'RPGでいうと：Lv.65解放の伝説コア装備', desc: 'Lv.65＋原子コストでホロ酵素化を解放。補酵素を立体ポケットへ装備して mmol 帯へ到達！' },
    competitive_inhibition: { term: '部位破壊（ドメインブレイク）＆競合阻害', rpg: 'RPGでいうと：ボスの外殻シールド破壊＆2.0倍チャンス', desc: 'ボスの制御ドメインを競合阻害・制限酵素・弱点性質スキルで2〜3ターン削り割ると、2ターン行動不能＋被ダメ2.0倍の活性中心露出！' },
  };

  /** 全8ステージのボス定義（目標6〜10ターン・通常25〜35%・大技50〜65%で逆算設計） */
  const BOSSES = {
    BOSS_CH1: {
      id: 'BOSS_CH1', stage: 1, chapter: 1, recommendedLv: 10, recommendedUnitRank: 0, name: '巨大ミスフォールド体', subtitle: 'Stage 1 ボス (pmol帯)',
      maxHp: 780, maxDomain: 120, weakness: 'charged', weaknessLabel: '荷電（His/Glu/触媒）',
      atk: 114, def: 18, expReward: 240,
      color: '#fb7185', accentColor: '#fda4af', shape: 'misfold',
      antiName: '凝集ロック（疎水露出）', antiTelegraph: '疎水塊が膨張！次ターン「凝集ロック（スキル封印）」が来る！',
      antiEffect: 'seal_skills', antiMult: 1.9,
      rewards: { atoms: { C: 10, H: 14, O: 8, N: 6, S: 0 }, items: { ATP_CAPSULE: 1, PH_BUFFER: 1 }, rare: '構造安定の核', unlockFlag: 'ch1_cleared' },
      introText: 'Stage 1 ボス『巨大ミスフォールド体』(推奨Lv.10・pmol帯)が現れた！制御ドメインを砕いて活性中心を暴け！',
      defeatText: '巨大ミスフォールド体を撃破！Stage 2『解糖系の水路』が開通した！（Lv.15で二次構造へ進化可能）',
    },
    BOSS_S2: {
      id: 'BOSS_S2', stage: 2, chapter: 2, recommendedLv: 20, recommendedUnitRank: 1, name: 'ホスホフルクト異常体', subtitle: 'Stage 2 中ボス (nmol帯)',
      maxHp: 7600, maxDomain: 250, weakness: 'hydrophobic', weaknessLabel: '疎水性（Leu/αヘリックス）',
      atk: 1090, def: 180, expReward: 520,
      color: '#06b6d4', accentColor: '#67e8f9', shape: 'thermal',
      antiName: '解糖過負荷フラッシュ', antiTelegraph: 'リン酸化エネルギー暴走！次ターン「解糖過負荷（変性＆大ダメージ）」！',
      antiEffect: 'denature_all', antiMult: 1.9,
      rewards: { atoms: { C: 12, H: 16, O: 10, N: 8, S: 2 }, items: { ATP_CAPSULE: 2, PH_BUFFER: 1 }, rare: '解糖触媒コア', unlockFlag: 's2_cleared' },
      introText: 'Stage 2 中ボス『ホスホフルクト異常体』(推奨Lv.20・nmol帯)が出現！二次構造（nmol帯）で突破せよ！',
      defeatText: 'ホスホフルクト異常体を鎮圧！Stage 3『粗面小胞体の街道』への水門が開いた！',
    },
    BOSS_CH2: {
      id: 'BOSS_CH2', stage: 3, chapter: 3, recommendedLv: 32, recommendedUnitRank: 1, name: '熱波スライム', subtitle: 'Stage 3 ボス (nmol帯 80℃)',
      maxHp: 22000, maxDomain: 500, weakness: 'charged', weaknessLabel: '荷電・耐熱（His/Taq）',
      atk: 3290, def: 525, expReward: 980,
      color: '#f97316', accentColor: '#fde047', shape: 'thermal', isHeatBoss: true,
      antiName: '高温・熱変性（80℃）', antiTelegraph: '温度が80℃へ急上昇！次ターン「高温・熱変性」を発動！',
      antiEffect: 'denature_all', antiMult: 1.9,
      rewards: { atoms: { C: 14, H: 18, O: 12, N: 10, S: 5 }, items: { MOLECULAR_CHAPERONE: 2, BUFFER_SOLUTION: 1 }, rare: 'シャペロンの印', unlockFlag: 'ch2_cleared' },
      introText: 'Stage 3 ボス『熱波スライム』(推奨Lv.32・nmol帯)が沸騰して立ち塞がる！',
      defeatText: '熱波スライムを冷却撃破！Stage 4『リソソームの酸性廃墟』が開通！（Lv.38でフォールディング→μmol帯へ進化可能）',
    },
    BOSS_S4: {
      id: 'BOSS_S4', stage: 4, chapter: 4, recommendedLv: 45, recommendedUnitRank: 2, name: '強酸ハイドロラーゼ', subtitle: 'Stage 4 中ボス (μmol帯)',
      maxHp: 12100000, maxDomain: 1000, weakness: 'charged', weaknessLabel: '荷電（塩基性/酸性pH）',
      atk: 1690000, def: 270000, expReward: 1650,
      color: '#84cc16', accentColor: '#d9f99d', shape: 'protease',
      antiName: '強酸加水分解（pH 4.5）', antiTelegraph: '強酸ミストが凝縮！次ターン「強酸加水分解（pH急落＆変性）」！',
      antiEffect: 'acid_cut', antiMult: 1.92,
      rewards: { atoms: { C: 16, H: 20, O: 14, N: 12, S: 6 }, items: { PH_BUFFER: 3, MOLECULAR_CHAPERONE: 1 }, rare: '耐酸被膜の核', unlockFlag: 's4_cleared' },
      introText: 'Stage 4 中ボス『強酸ハイドロラーゼ』(推奨Lv.45・μmol帯)が酸性廃墟から現れた！',
      defeatText: '強酸ハイドロラーゼを中和撃破！Stage 5『ゴルジ体の試練場』へ進めるようになった！',
    },
    BOSS_CH3: {
      id: 'BOSS_CH3', stage: 5, chapter: 5, recommendedLv: 58, recommendedUnitRank: 2, name: '分解酵素プロテアーゼ', subtitle: 'Stage 5 ボス (μmol帯)',
      maxHp: 36600000, maxDomain: 2200, weakness: 'aromatic', weaknessLabel: '芳香族（Trp/ルシフェラーゼ）',
      atk: 5180000, def: 816000, expReward: 2600,
      color: '#a855f7', accentColor: '#e9d5ff', shape: 'protease',
      antiName: '強酸スプラッシュ＆ペプチド切断', antiTelegraph: '活性刃が酸を帯びて光る！次ターン「ペプチド切断」が来る！',
      antiEffect: 'acid_cut', antiMult: 1.92,
      rewards: { atoms: { C: 18, H: 22, O: 14, N: 14, S: 7 }, items: { PROTEASE_INHIBITOR: 2, BUFFER_SOLUTION: 2 }, coenzyme: 'HEME_IRON', unlockFlag: 'ch3_cleared' },
      introText: 'Stage 5 ボス『分解酵素プロテアーゼ』(推奨Lv.58・μmol帯)が襲いかかる！倒せばヘム鉄確定入手！',
      defeatText: 'プロテアーゼを制圧！『ヘム鉄（Fe²⁺）』を確定入手し、Stage 6『ミトコンドリア内膜』が開通（Lv.65でホロ酵素化・補酵素装備解放）！',
    },
    BOSS_S6: {
      id: 'BOSS_S6', stage: 6, chapter: 6, recommendedLv: 70, recommendedUnitRank: 2, name: '活性酸素シトクロム', subtitle: 'Stage 6 中ボス (μmol帯)',
      maxHp: 100000000, maxDomain: 5000, weakness: 'hydrophobic', weaknessLabel: '疎水性（Leu/制限酵素）',
      atk: 13920000, def: 2230000, expReward: 3800,
      color: '#38bdf8', accentColor: '#fde047', shape: 'thermal',
      antiName: '電子伝達ショートバースト', antiTelegraph: '高圧電子が収束中！次ターン「電子ショートバースト（変性＆封印）」！',
      antiEffect: 'denature_all', antiMult: 1.92,
      rewards: { atoms: { C: 22, H: 24, O: 16, N: 16, S: 9 }, items: { ATP_CAPSULE: 3, CATALYST_BOOST: 2 }, coenzyme: 'NAD_PLUS', unlockFlag: 's6_cleared' },
      introText: 'Stage 6 中ボス『活性酸素シトクロム』(推奨Lv.70・μmol帯)が電撃を纏い降臨！',
      defeatText: '活性酸素シトクロムを安定化！補酵素『NAD⁺』を得て、Stage 7『核膜孔の回廊』(mmol帯)が開いた！',
    },
    BOSS_S7: {
      id: 'BOSS_S7', stage: 7, chapter: 7, recommendedLv: 80, recommendedUnitRank: 3, name: 'クロマチン変異複合体', subtitle: 'Stage 7 ボス (mmol帯)',
      maxHp: 32500000000, maxDomain: 15000, weakness: 'aromatic', weaknessLabel: '芳香族（Trp/EcoRI）',
      atk: 4010000000, def: 667000000, expReward: 5200,
      color: '#c084fc', accentColor: '#f472b6', shape: 'misfold',
      antiName: 'エピジェネティック封鎖', antiTelegraph: '二重螺旋が硬直！次ターン「エピジェネティック封鎖（スキル封印）」！',
      antiEffect: 'seal_skills', antiMult: 1.94,
      rewards: { atoms: { C: 26, H: 26, O: 18, N: 18, S: 12 }, items: { BUFFER_SOLUTION: 3, PROTEASE_INHIBITOR: 2 }, rare: '核膜孔通行証', unlockFlag: 's7_cleared' },
      introText: 'Stage 7 ボス『クロマチン変異複合体』(推奨Lv.80・mmol帯)が核膜孔を封鎖している！',
      defeatText: 'クロマチン変異複合体を解放！ついに最終エリア Stage 8『活性中心の深淵』への扉が開かれた！',
    },
    BOSS_CH4: {
      id: 'BOSS_CH4', stage: 8, chapter: 8, recommendedLv: 90, recommendedUnitRank: 3, name: '不可逆的阻害剤 Ω', subtitle: 'Stage 8 ラスボス (mmol帯)',
      maxHp: 76000000000, maxDomain: 35000, weakness: 'restriction', weaknessLabel: '制限酵素（EcoRI/BamHI/競合阻害）',
      atk: 9010000000, def: 1560000000, expReward: 9000,
      color: '#ef4444', accentColor: '#00f5d4', shape: 'inhibitor',
      antiName: '重金属クラッシュ＆不可逆ロック', antiTelegraph: '⚠ 危険！重金属＆共有結合ロック充填中！「競合阻害」や「EcoRI切断」で砕け！',
      antiEffect: 'irreversible_lock', antiMult: 1.95,
      rewards: { atoms: { C: 30, H: 30, O: 22, N: 22, S: 15 }, items: { ATP_CAPSULE: 3, BUFFER_SOLUTION: 3, CATALYST_BOOST: 3 }, rare: '生命触媒の冠', unlockFlag: 'game_cleared' },
      introText: 'ラスボス『不可逆的阻害剤 Ω』(推奨Lv.90・mmol帯)が深淵より降臨！外殻ドメインを破壊して完全中和せよ！',
      defeatText: 'ついに『不可逆的阻害剤 Ω』を完全中和した！全8ステージ制覇おめでとう！',
    },
  };

  /** サブクエスト定義（EXP報酬強化） */
  const SUB_QUESTS = {
    lost_glu: { id: 'lost_glu', title: '迷子のグルタミン酸探し', giver: 'グルタミン酸の母（Stage 1）', desc: 'Stage 1 細胞質フィールド南東にはぐれた「迷子のグルタミン酸」を見つけよう。', rewardText: 'EXP+220 / C×8, H×10, O×6, N×4 / ATPカプセル×2' },
    sulfur_hunt: { id: 'sulfur_hunt', title: '硫黄集め（ジスルフィドへの道）', giver: 'ヘリックス兄貴（Stage 1）', desc: 'Stage 3 以降で S（硫黄）原子を5個以上集めてヘリックス兄貴に見せよう。', rewardText: 'EXP+650 / 補酵素「FAD」 / 安定化バッファー×2' },
    coenzyme_hunter: { id: 'coenzyme_hunter', title: '補酵素ハンター', giver: 'シャペロン師匠（Stage 5）', desc: '粗面小胞体(Stage 3)とゴルジ体(Stage 5)の試薬棚から「補酵素の欠片」を2個集めて報告しよう。', rewardText: 'EXP+1600 / 補酵素「NAD⁺」 / 触媒オーバードライブ×2' },
  };

  /** 進化単位ランク（0:pmol / 1:nmol / 2:μmol / 3:mmol）に応じた統一基礎HP曲線 */
  function computeTierBaseHp(unitTier, level) {
    const lv = Math.max(1, Math.min(MAX_LEVEL, Number(level) || 1));
    if (unitTier === 0) {
      return 100 * Math.pow(1.088, Math.max(0, Math.min(14, lv) - 1));
    }
    if (unitTier === 1) {
      return 1200 * Math.pow(1.083, Math.max(0, Math.min(37, lv) - 15));
    }
    if (unitTier === 2) {
      return 1.2e6 * Math.pow(1.083, Math.max(0, Math.min(72, lv) - 38));
    }
    return 1.2e9 * Math.pow(1.083, Math.max(0, Math.min(100, lv) - 65));
  }

  /**
   * プレイヤーの実効ステータス算出
   * - 乗算インフレを完全排除し、基礎値 × (1 + ボーナス合計%) のパーセント加算ベースへ統一
   * - 最強ビルドでも基礎値からの強化倍率は最大 3.0倍（+200%）を厳格キャップ
   * - 水素結合70%未満で攻防-20%、40%未満で攻防-50%＋レシピ効果半減
   */
  function computePlayerStats(player) {
    const chain = player.chain || ['Met'];
    const len = chain.length;
    const level = Math.max(1, Math.min(MAX_LEVEL, Number(player.level) || 1));

    // 進化段階と単位ランクの確定（一次:pmol / 二次:nmol / 三次:μmol / ホロ+補酵素:mmol）
    const secKey = isSecondaryUnlocked(player) ? (player.secondaryStructure || 'NONE') : 'NONE';
    const sec = SECONDARY_STRUCTURES[secKey] || SECONDARY_STRUCTURES.NONE;
    const effFolded = Boolean(player.folded) && isFoldingUnlocked(player);
    const coUnlocked = isCoenzymeUnlocked(player);
    const eq = coUnlocked ? (player.equippedCoenzymes || []).filter((id) => COENZYMES[id]).slice(0, 2) : [];

    let unitTier = 0;
    if (coUnlocked && eq.length > 0) unitTier = 3;      // mmol帯（Lv.65+ ホロ酵素＋補酵素）
    else if (effFolded) unitTier = 2;                   // μmol帯（Lv.38+ フォールディング）
    else if (secKey !== 'NONE') unitTier = 1;           // nmol帯（Lv.15+ 二次構造）

    // 統一スケール基礎ステータス（表示単位の繰り上がりと完全一致）
    const baseHp = computeTierBaseHp(unitTier, level);
    const baseAtk = baseHp * 0.24;
    const baseDef = baseHp * 0.10;

    // 1. 水素結合耐久度（70%未満: 攻防-20% / 40%未満: 攻防-50%＋レシピ効果半減）
    const maxHBonds = computeMaxHBonds(player);
    const currentHBonds = Number.isFinite(player.hBonds) ? Math.max(0, Math.min(maxHBonds, player.hBonds)) : maxHBonds;
    const hBondRatio = maxHBonds > 0 ? currentHBonds / maxHBonds : 1.0;
    const hBondCritical = hBondRatio < 0.4;
    const hBondUnstable = hBondRatio < 0.7;
    const hBondTier = hBondCritical ? 'critical' : hBondUnstable ? 'weak' : 'stable';
    const hBondCombatMult = hBondCritical ? 0.5 : hBondUnstable ? 0.8 : 1.0;
    const hBondRecipeMult = hBondCritical ? 0.5 : 1.0;

    // 2. 残基数・アミノ酸構成ボーナス（加算ベース）
    let rawAaAtk = 0;
    let rawAaDef = 0;
    let spdBonus = 0;
    for (const code of chain) {
      const aa = AMINO_ACIDS[code];
      if (!aa) continue;
      rawAaAtk += aa.atkBonus;
      rawAaDef += aa.defBonus;
      spdBonus += aa.spdBonus;
    }

    const spam = detectSpamPenalty(chain);
    let chainHpBonus = Math.min(0.24, Math.max(0, len - 1) * 0.015);
    let aaAtkBonus = Math.min(0.3, rawAaAtk * 0.4);
    let aaDefBonus = Math.min(0.3, rawAaDef * 0.4);
    if (spam.hasSpamPenalty) {
      chainHpBonus *= spam.multiplier;
      aaAtkBonus *= spam.multiplier;
      aaDefBonus *= spam.multiplier;
    }

    // 3. 進化ボーナス（加算ベース）
    const evoHpBonus = (sec.hpBonus || 0) + (effFolded ? 0.15 : 0);
    const evoAtkBonus = (sec.atkBonus || 0) + (effFolded ? 0.15 : 0);
    const evoDefBonus = (sec.defBonus || 0) + (effFolded ? 0.15 : 0);

    // 4. レシピ効果（最大3枠・加算ベース・H結合40%未満で効果半減）
    const recState = evaluateRecipeStates(player);
    player.completedRecipes = recState.eligible;
    const activeRecipes = getEffectiveActiveRecipes(player);

    let recipeHpBonus = 0;
    let recipeAtkBonus = 0;
    let recipeDefBonus = 0;
    let recipeDenatureResist = 0;
    let recipeAtpRegen = 0;
    let recipeHpRegen = 0;
    let recipeCritBonus = 0;
    let recipeRadicalReduce = 0;
    let statusReduce50 = false;
    let autoBarrier = false;
    let heatImmune = false;
    let hBondResist = 0;
    let lightBonus = 0;

    for (const rId of activeRecipes) {
      const r = RECIPES.find((x) => x.id === rId);
      if (!r) continue;
      recipeHpBonus += r.hpBonus || 0;
      recipeAtkBonus += r.atkBonus || 0;
      recipeDefBonus += r.defBonus || 0;
      recipeDenatureResist += r.denatureResist || 0;
      recipeAtpRegen += r.atpRegen || 0;
      recipeHpRegen += r.hpRegenRatio || 0;
      spdBonus += r.speedBonus || 0;
      recipeCritBonus += r.critBonus || 0;
      recipeRadicalReduce += r.radicalReduce || 0;
      hBondResist += r.hBondResist || 0;
      lightBonus += r.lightBonus || 0;
      if (r.statusReduce50) statusReduce50 = true;
      if (r.heatImmune) heatImmune = true;

      if (r.synergyCoenzyme && eq.includes(r.synergyCoenzyme)) {
        recipeAtkBonus += r.synergyAtk || 0;
        recipeDefBonus += r.synergyDef || 0;
        recipeCritBonus += r.synergyCrit || 0;
        if (r.autoBarrier) autoBarrier = true;
      }
    }

    const effRecipeHpBonus = recipeHpBonus * hBondRecipeMult;
    const effRecipeAtkBonus = (recipeAtkBonus + lightBonus) * hBondRecipeMult;
    const effRecipeDefBonus = recipeDefBonus * hBondRecipeMult;

    // 5. 補酵素効果（最大2枠・加算ベース）
    let coHpBonus = 0;
    let coAtkBonus = 0;
    let coDefBonus = 0;
    let denatureResist = (sec.denatureResist || 0) + (effFolded ? 0.15 : 0) + recipeDenatureResist * hBondRecipeMult;
    let atpRegen = 4 + Math.round(recipeAtpRegen * hBondRecipeMult);
    let hpRegenRatio = recipeHpRegen * hBondRecipeMult;
    let critBonus = 0.08 + recipeCritBonus * hBondRecipeMult;
    let radicalReduce = recipeRadicalReduce * hBondRecipeMult;

    for (const coId of eq) {
      const co = COENZYMES[coId];
      coHpBonus += co.hpBonus || 0;
      coAtkBonus += co.atkBonus || 0;
      coDefBonus += co.defBonus || 0;
      atpRegen += co.atpRegen || 0;
      hpRegenRatio += co.hpRegenRatio || 0;
      denatureResist += co.denatureResist || 0;
    }

    // 6. pH・等電点(pI)補正（加算ベース）
    const piInfo = computePiAndPhAffinity(chain, player.envPh);

    // 7. レア素材ボーナス（加算ベース）
    const mats = player.materials || {};
    const matAtkBonus = (mats.VITAMIN_B6 || 0) > 0 ? 0.04 : 0;
    const matHpBonus = (mats.OLIGOSACCHARIDE || 0) > 0 ? 0.08 : 0;
    if ((mats.ATP_SYNTHASE_SHARD || 0) > 0) atpRegen += 2;
    if ((mats.OLIGOSACCHARIDE || 0) > 0) denatureResist += 0.06;

    // === パーセント加算の最終合算＆最大 +200%（3.0倍）厳格キャップ ===
    const hpBonusTotal = Math.min(MAX_STAT_BONUS, Math.max(0, chainHpBonus + evoHpBonus + effRecipeHpBonus + coHpBonus + matHpBonus));
    const atkBonusTotal = Math.min(MAX_STAT_BONUS, Math.max(-0.5, aaAtkBonus + evoAtkBonus + effRecipeAtkBonus + coAtkBonus + piInfo.phAtkBonus + matAtkBonus));
    const defBonusTotal = Math.min(MAX_STAT_BONUS, Math.max(-0.5, aaDefBonus + evoDefBonus + effRecipeDefBonus + coDefBonus + piInfo.isoDefBonus));

    const hpMultTotal = 1.0 + hpBonusTotal;
    const atkMultTotal = 1.0 + atkBonusTotal;
    const defMultTotal = 1.0 + defBonusTotal;

    const spamHpMult = spam.hasSpamPenalty ? spam.multiplier : 1.0;
    const spamCombatMult = spam.hasSpamPenalty ? 0.65 : 1.0;

    // 進化段階ごとの単位ランク最低床（凝集ペナルティ時でも進化単位を下回らない安全床）
    const minUnitFloor = unitTier === 3 ? 1e9 : unitTier === 2 ? 1e6 : unitTier === 1 ? 1e3 : 50;

    const maxHp = Math.max(minUnitFloor, Math.round(baseHp * hpMultTotal * spamHpMult));
    const maxAtp =
      30 +
      Math.min(len - 1, 16) * 5 +
      Math.floor(level * 0.45) +
      (effFolded ? 25 : 0) +
      eq.length * 18 +
      ((mats.VITAMIN_B6 || 0) > 0 ? 6 : 0);
    const atk = Math.max(8, Math.round(baseAtk * atkMultTotal * hBondCombatMult * spamCombatMult));
    const def = Math.max(4, Math.round(baseDef * defMultTotal * hBondCombatMult * spamCombatMult));
    const moveSpeed = Math.round(Math.min(280, (148 + spdBonus * 2.0) * piInfo.isoSpeedMult));
    const attackReach = 46 + Math.min(len, 12) * 4.6 + sec.reachBonus + (effFolded ? 14 : 0);

    let stageName = '必須アミノ酸';
    if (activeRecipes.includes('ECORI')) stageName = '制限酵素 EcoRI';
    else if (activeRecipes.includes('TAQ_POLYMERASE')) stageName = 'タキポリメラーゼ';
    else if (activeRecipes.includes('MYOGLOBIN')) stageName = 'ミオグロビン';
    else if (activeRecipes.includes('GFP')) stageName = 'GFP(緑色蛍光)';
    else if (activeRecipes.includes('LUCIFERASE')) stageName = 'ルシフェラーゼ';
    else if (activeRecipes.includes('BAMHI_HINDIII')) stageName = '制限酵素 BamHI';
    else if (eq.length > 0 && effFolded) stageName = 'ホロ酵素（完成体）';
    else if (eq.length > 0) stageName = 'ホロ酵素';
    else if (effFolded) stageName = '三次構造タンパク質';
    else if (secKey !== 'NONE') stageName = `ポリペプチド(${sec.name})`;
    else if (len >= 5) stageName = 'ポリペプチド';
    else if (len >= 2) stageName = 'オリゴペプチド';

    return {
      baseHp, baseAtk, baseDef,
      hpMultTotal, atkMultTotal, defMultTotal,
      maxHp, maxAtp, atk, def, moveSpeed, attackReach, atpRegen,
      hpRegenRatio: Math.min(0.25, hpRegenRatio),
      denatureResist: Math.min(0.85, denatureResist + (statusReduce50 ? 0.25 : 0)),
      critBonus: Math.min(0.65, critBonus),
      radicalReduce: Math.min(0.45, radicalReduce),
      statusReduce50,
      immuneAllStatus: false,
      heatImmune,
      hBondResist: Math.min(0.75, hBondResist * hBondRecipeMult),
      lightBonus: lightBonus * hBondRecipeMult,
      autoBarrier,
      unitRank: getUnitRank(maxHp),
      unitName: UNIT_NAMES[getUnitRank(maxHp)],
      stageName,
      spam,
      completedRecipes: recState.eligible,
      patternMetRecipes: recState.patternMet,
      activeRecipes,
      maxHBonds,
      currentHBonds,
      hBondRatio,
      hBondTier,
      hBondUnstable,
      hBondCritical,
      hBondCombatMult,
      hBondRecipeMult,
      phStatus: evaluatePhStatus(player.envPh),
      piInfo,
    };
  }

  function getUnlockedSkills(player) {
    const owned = new Set();
    for (const code of player.chain || []) {
      const aa = AMINO_ACIDS[code];
      if (aa && aa.unlockSkill && SKILLS[aa.unlockSkill]) owned.add(aa.unlockSkill);
    }
    const active = getEffectiveActiveRecipes(player);
    for (const rId of active) {
      const r = RECIPES.find((x) => x.id === rId);
      if (r && r.unlockSkill && SKILLS[r.unlockSkill]) owned.add(r.unlockSkill);
    }
    return Array.from(owned).map((id) => SKILLS[id]);
  }

  AA.DATA = {
    MAX_LEVEL,
    MAX_ACTIVE_RECIPES,
    MAX_STAT_BONUS,
    LEVEL_LOCKS,
    UNIT_NAMES,
    HBOND_REPAIR_COST,
    PH_BUFFER_CRAFT_COST,
    computeMaxHBonds,
    computeTierBaseHp,
    evaluatePhStatus,
    computePiAndPhAffinity,
    getUnitRank,
    getUnitScaleModifiers,
    getBossLevelGapModifiers,
    getFieldLevelGapModifiers,
    formatMol,
    expForNextLevel,
    computeExpGain,
    grantExp,
    isSecondaryUnlocked,
    isFoldingUnlocked,
    canUnlockCoenzyme,
    isCoenzymeUnlocked,
    getPendingEvolution,
    getUnitWallAdvice,
    ATOMS,
    AMINO_ACIDS,
    SKILLS,
    SECONDARY_STRUCTURES,
    COENZYMES,
    RECIPES,
    matchSequencePattern,
    detectSpamPenalty,
    evaluateRecipeStates,
    evaluateRecipes,
    getEffectiveActiveRecipes,
    MATERIALS,
    ITEMS,
    ENEMY_MASTER,
    rollEnemyDrops,
    getDropSources,
    GLOSSARY,
    BOSSES,
    SUB_QUESTS,
    computePlayerStats,
    getUnlockedSkills,
  };
})(window);
