/**
 * 生化学・RPG マスターデータ定義（大型アップデート版）
 * - 14種アミノ酸 & 3段階ティア実在レシピ（Tier 1 機能部位 → Tier 2 ドメイン → Tier 3 制限酵素・ミオグロビン・GFP）
 * - 同一アミノ酸3連続以上の凝集ペナルティ
 * - 単位ランク（pmol < nmol < μmol < mmol）と単位格差（上位単位へ与ダメ1/100・被ダメ10倍）
 * - レベルシステム（Lv.1〜MAX 100）＆レベル差10以上でのEXP獲得0制限
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const MAX_LEVEL = 100;
  const UNIT_NAMES = ['pmol', 'nmol', 'μmol', 'mmol'];

  /** mol 単位ランクを返す (0: pmol, 1: nmol, 2: μmol, 3: mmol) */
  function getUnitRank(pmolValue) {
    const v = Math.max(0, Number(pmolValue) || 0);
    if (v >= 1e9) return 3;
    if (v >= 1e6) return 2;
    if (v >= 1e3) return 1;
    return 0;
  }

  /** 単位格差（スケール補正）：相手の方が上位単位ランクなら与ダメ1/100・被ダメ10倍 */
  function getUnitScaleModifiers(playerMaxHp, enemyMaxHp) {
    const playerRank = getUnitRank(playerMaxHp);
    const enemyRank = getUnitRank(enemyMaxHp);
    if (enemyRank > playerRank) {
      return {
        isWalled: true,
        dmgOutMult: 0.01,
        dmgInMult: 10.0,
        playerRank,
        enemyRank,
        playerUnit: UNIT_NAMES[playerRank],
        enemyUnit: UNIT_NAMES[enemyRank],
      };
    }
    return {
      isWalled: false,
      dmgOutMult: 1.0,
      dmgInMult: 1.0,
      playerRank,
      enemyRank,
      playerUnit: UNIT_NAMES[playerRank],
      enemyUnit: UNIT_NAMES[enemyRank],
    };
  }

  /** mol 単位の自動繰り上がりフォーマット */
  function formatMol(pmolValue) {
    const v = Math.max(0, Number(pmolValue) || 0);
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)} mmol`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)} μmol`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(2)} nmol`;
    return `${Math.round(v)} pmol`;
  }

  /** レベルシステム：次レベル必要経験値 */
  function expForNextLevel(level) {
    if (level >= MAX_LEVEL) return 0;
    return Math.round(30 + level * 18 + level * level * 0.42);
  }

  /** レベル差EXP制限：|プレイヤーLv - 敵Lv| >= 10 なら獲得EXPは 0 */
  function computeExpGain(playerLevel, enemyLevel, baseExp) {
    if (playerLevel >= MAX_LEVEL) return { exp: 0, reason: 'MAX_LEVEL' };
    if (Math.abs(playerLevel - enemyLevel) >= 10) {
      return { exp: 0, reason: 'LEVEL_GAP' };
    }
    return { exp: Math.max(1, Math.round(baseExp)), reason: 'OK' };
  }

  /** 経験値を付与してレベルアップ処理を行う */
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

  /** 原子メタデータ */
  const ATOMS = {
    C: { symbol: 'C', name: '炭素', color: '#cbd5e1', desc: 'アミノ酸の骨格をつくる基本素材' },
    H: { symbol: 'H', name: '水素', color: '#7dd3fc', desc: '水素結合やエネルギーの源' },
    O: { symbol: 'O', name: '酸素', color: '#fb7185', desc: 'カルボキシ基・水分子の要素' },
    N: { symbol: 'N', name: '窒素', color: '#818cf8', desc: 'アミノ基（ペプチド結合の要）' },
    S: { symbol: 'S', name: '硫黄', color: '#facc15', desc: '強固なジスルフィド結合を生むレア原子' },
  };

  /** アミノ酸マスタ（全14種：実在レシピに完全対応・単体上昇量は控えめ） */
  const AMINO_ACIDS = {
    Met: {
      code: 'Met', name: 'メチオニン', role: '開始アミノ酸（主人公の核）', color: '#00f5d4',
      cost: { C: 3, H: 4, O: 1, N: 1, S: 1 }, atkBonus: 0.03, defBonus: 0.03, spdBonus: 1,
      unlockSkill: null, rpgNote: 'すべてのタンパク質合成の合図（開始コドン）になる必須アミノ酸。',
    },
    Ala: {
      code: 'Ala', name: 'アラニン', role: 'αヘリックス適性・カルノシン素材', color: '#34d399',
      cost: { C: 2, H: 3, O: 1, N: 1, S: 0 }, atkBonus: 0.05, defBonus: 0.02, spdBonus: 2,
      unlockSkill: null, rpgNote: 'カルノシン（Ala-His）の材料。軽くて取り回しが良い。',
    },
    Gly: {
      code: 'Gly', name: 'グリシン', role: '柔軟性・多数の機能部位素材', color: '#7dd3fc',
      cost: { C: 1, H: 2, O: 1, N: 1, S: 0 }, atkBonus: 0.02, defBonus: 0.03, spdBonus: 4,
      unlockSkill: null, rpgNote: 'グルタチオン・RGD・EFハンド・GFPなど多くの実在レシピで必須！',
    },
    Cys: {
      code: 'Cys', name: 'システイン', role: 'S-S架橋・グルタチオン/亜鉛フィンガー', color: '#facc15',
      cost: { C: 2, H: 3, O: 1, N: 1, S: 2 }, atkBonus: 0.03, defBonus: 0.08, spdBonus: 1,
      unlockSkill: 'DISULFIDE_SHIELD', rpgNote: 'ジスルフィドシールド解放。グルタチオンや亜鉛フィンガーの要！',
    },
    His: {
      code: 'His', name: 'ヒスチジン', role: '触媒・カルノシン/亜鉛フィンガー', color: '#a78bfa',
      cost: { C: 3, H: 4, O: 1, N: 3, S: 0 }, atkBonus: 0.06, defBonus: 0.04, spdBonus: 2,
      unlockSkill: 'PROTON_TRANSFER', rpgNote: 'プロトン授受解放。触媒三残基・カルノシン・亜鉛フィンガーに必須。',
    },
    Glu: {
      code: 'Glu', name: 'グルタミン酸', role: '電荷安定・グルタチオン/PD-E-X-K', color: '#f472b6',
      cost: { C: 3, H: 4, O: 3, N: 1, S: 0 }, atkBonus: 0.03, defBonus: 0.06, spdBonus: 1,
      unlockSkill: 'IONIC_BARRIER', rpgNote: 'イオン結合バリア解放。グルタチオンや制限酵素モチーフに必須！',
    },
    Arg: {
      code: 'Arg', name: 'アルギニン', role: '細胞接着 RGD モチーフ素材', color: '#38bdf8',
      cost: { C: 3, H: 5, O: 1, N: 3, S: 0 }, atkBonus: 0.05, defBonus: 0.03, spdBonus: 3,
      unlockSkill: null, rpgNote: '正電荷を持つ塩基性アミノ酸。RGDモチーフ（Arg-Gly-Asp）の起点。',
    },
    Asp: {
      code: 'Asp', name: 'アスパラギン酸', role: '触媒中心・EFハンド・制限酵素', color: '#fb7185',
      cost: { C: 2, H: 3, O: 3, N: 1, S: 0 }, atkBonus: 0.04, defBonus: 0.06, spdBonus: 1,
      unlockSkill: null, rpgNote: 'RGD・触媒三残基・EFハンド・PD-E-X-Kと幅広い実在レシピの核。',
    },
    Ser: {
      code: 'Ser', name: 'セリン', role: '触媒三残基・GFP発色団素材', color: '#6ee7b7',
      cost: { C: 2, H: 3, O: 2, N: 1, S: 0 }, atkBonus: 0.05, defBonus: 0.04, spdBonus: 2,
      unlockSkill: null, rpgNote: '水酸基を持つ極性アミノ酸。触媒三残基（Asp-His-Ser）とGFPの鍵！',
    },
    Pro: {
      code: 'Pro', name: 'プロリン', role: '立体折り返し・PD-E-X-K起点', color: '#fdba74',
      cost: { C: 3, H: 4, O: 1, N: 1, S: 0 }, atkBonus: 0.04, defBonus: 0.05, spdBonus: 2,
      unlockSkill: null, rpgNote: '鎖を鋭く折り曲げる特殊構造。制限酵素コア（Pro-Asp-Glu-X-Lys）の起点。',
    },
    Lys: {
      code: 'Lys', name: 'リシン', role: 'DNA結合・PD-E-X-K終点', color: '#c4b5fd',
      cost: { C: 3, H: 5, O: 1, N: 2, S: 0 }, atkBonus: 0.06, defBonus: 0.03, spdBonus: 2,
      unlockSkill: null, rpgNote: 'DNA骨格と結合しやすい正電荷残基。PD-E-X-Kモチーフの完成パーツ。',
    },
    Tyr: {
      code: 'Tyr', name: 'チロシン', role: 'GFP発色団コア（Ser-Tyr-Gly）', color: '#86efac',
      cost: { C: 4, H: 4, O: 2, N: 1, S: 0 }, atkBonus: 0.05, defBonus: 0.05, spdBonus: 2,
      unlockSkill: null, rpgNote: 'フェノール環を持ち、Ser-Tyr-Glyの並びで緑色蛍光（GFP）を生む！',
    },
    Leu: {
      code: 'Leu', name: 'ロイシン', role: '疎水性コア・高火力チャージャー', color: '#fb923c',
      cost: { C: 4, H: 5, O: 1, N: 1, S: 0 }, atkBonus: 0.07, defBonus: 0.03, spdBonus: 2,
      unlockSkill: 'HYDROPHOBIC_CORE', rpgNote: '疎水コア圧縮解放。制限酵素BamHI/HindIIIの疎水核にも有効。',
    },
    Trp: {
      code: 'Trp', name: 'トリプトファン', role: '芳香族リング・連撃フィニッシャー', color: '#60a5fa',
      cost: { C: 5, H: 5, O: 2, N: 2, S: 1 }, atkBonus: 0.09, defBonus: 0.04, spdBonus: 2,
      unlockSkill: 'PI_STACKING', rpgNote: 'πスタッキング連撃を解放する大型芳香族アミノ酸。',
    },
  };

  /** バトルスキル定義（アミノ酸単体＋実在レシピ専用必殺技） */
  const SKILLS = {
    DISULFIDE_SHIELD: {
      id: 'DISULFIDE_SHIELD', name: 'ジスルフィドシールド', sourceAA: 'Cys', atpCost: 12,
      desc: 'S-S結合で3ターン被ダメージ45%減＆熱変性を大幅軽減', type: 'buff_def',
    },
    PROTON_TRANSFER: {
      id: 'PROTON_TRANSFER', name: 'プロトン授受', sourceAA: 'His', atpCost: 14,
      desc: '酸塩基触媒による防御貫通・1.8倍の特殊化学攻撃', type: 'damage', power: 1.8, pierce: true,
    },
    HYDROPHOBIC_CORE: {
      id: 'HYDROPHOBIC_CORE', name: '疎水コア圧縮', sourceAA: 'Leu', atpCost: 14,
      desc: '疎水相互作用で凝縮！次ターンの攻撃威力2.2倍＆小回復', type: 'charge',
    },
    IONIC_BARRIER: {
      id: 'IONIC_BARRIER', name: 'イオン結合バリア', sourceAA: 'Glu', atpCost: 16,
      desc: '塩橋で立体構造を補強し、最大HPの45%を回復', type: 'heal', healRatio: 0.45,
    },
    PI_STACKING: {
      id: 'PI_STACKING', name: 'πスタッキング連撃', sourceAA: 'Trp', atpCost: 22,
      desc: '芳香環の重なりで3連続共鳴攻撃（合計2.3倍ダメージ）', type: 'multi', hits: 3, powerPerHit: 0.77,
    },
    // 実在レシピ解放スキル
    SERINE_NUCLEOPHILE: {
      id: 'SERINE_NUCLEOPHILE', name: 'セリン求核攻撃', sourceRecipe: 'CATALYTIC_TRIAD', atpCost: 15,
      desc: '【触媒三残基】敵の防御を完全無視する2.15倍の精密求核攻撃！', type: 'damage', power: 2.15, pierce: true,
    },
    PALINDROME_CLEAVAGE: {
      id: 'PALINDROME_CLEAVAGE', name: 'パリンドローム二本鎖切断', sourceRecipe: 'ECORI', atpCost: 26,
      desc: '【EcoRI専用必殺】GAATTC認識！敵の防御・強化・予兆を断ち切る3.2倍超火力！',
      type: 'cleave_dispel', power: 3.2, pierce: true,
    },
    STICKY_END_SLASH: {
      id: 'STICKY_END_SLASH', name: '粘着末端スラッシュ', sourceRecipe: 'BAMHI_HINDIII', atpCost: 22,
      desc: '【BamHI/HindIII専用】2連続防御貫通斬り(計2.5倍)＋敵ATKを2ターン30%低下！',
      type: 'debuff_multi', hits: 2, powerPerHit: 1.25, pierce: true,
    },
  };

  /** 二次構造定義 */
  const SECONDARY_STRUCTURES = {
    NONE: {
      id: 'NONE', name: '未形成（一次構造）', minLen: 1, hpMult: 1, atkMult: 1, defMult: 1,
      reachBonus: 0, denatureResist: 0,
      desc: 'アミノ酸が一列に並んだ状態。残基数5以上で二次構造を獲得できます。',
    },
    ALPHA_HELIX: {
      id: 'ALPHA_HELIX', name: 'αヘリックス型', minLen: 5, hpMult: 4.5, atkMult: 1.38, defMult: 1.08,
      reachBonus: 18, denatureResist: 0.15,
      desc: '帯状の立体螺旋構造。攻撃力+38%、リーチ大幅UP！ミオグロビンへの鍵。',
    },
    BETA_SHEET: {
      id: 'BETA_SHEET', name: 'βシート型', minLen: 5, hpMult: 4.8, atkMult: 1.12, defMult: 1.4,
      reachBonus: 6, denatureResist: 0.32,
      desc: '厚みある矢印シート構造。防御力+40%、変性耐性UP！GFPへの鍵。',
    },
    MIXED_DOMAIN: {
      id: 'MIXED_DOMAIN', name: 'α/β複合ドメイン', minLen: 8, hpMult: 6.2, atkMult: 1.34, defMult: 1.32,
      reachBonus: 16, denatureResist: 0.28,
      desc: 'α螺旋とβシートを併せ持つ上級構造（残基数8〜）。全Tier3レシピに対応可能！',
    },
  };

  /** 補酵素・金属イオン（活性ポケットにスティック＆ボール表示） */
  const COENZYMES = {
    HEME_IRON: {
      id: 'HEME_IRON', name: 'ヘム鉄（Fe²⁺）', color: '#fb7185',
      hpMult: 36, atkMult: 1.45, defMult: 1.15, atpRegen: 4, hpRegenRatio: 0.08, denatureResist: 0.1,
      desc: 'ミオグロビン必須補酵素。攻撃+45%、毎ターンHP8%回復、HP桁上げ(×36)。第3章ボス撃破で入手。',
    },
    NAD_PLUS: {
      id: 'NAD_PLUS', name: 'NAD⁺（補酵素）', color: '#38bdf8',
      hpMult: 32, atkMult: 1.3, defMult: 1.15, atpRegen: 18, hpRegenRatio: 0, denatureResist: 0.1,
      desc: '毎ターンATP+18自動回復、スキル火力+35%、HP桁上げ(×32)。サブクエ「補酵素ハンター」報酬。',
    },
    FAD: {
      id: 'FAD', name: 'FAD（フラビン補酵素）', color: '#fbbf24',
      hpMult: 30, atkMult: 1.36, defMult: 1.22, atpRegen: 8, hpRegenRatio: 0.04, denatureResist: 0.15,
      desc: 'クリティカル率大幅UP＆攻防強化、HP桁上げ(×30)。サブクエ「硫黄集め」報酬。',
    },
    ZINC_ION: {
      id: 'ZINC_ION', name: '亜鉛イオン（Zn²⁺）', color: '#a78bfa',
      hpMult: 42, atkMult: 1.28, defMult: 1.42, atpRegen: 10, hpRegenRatio: 0.05, denatureResist: 0.4,
      desc: '亜鉛フィンガーと共鳴し超強化！変性耐性+40%、HP桁上げ(×42)。第4章探索で入手。',
    },
    MG_ION: {
      id: 'MG_ION', name: 'マグネシウムイオン（Mg²⁺）', color: '#34d399',
      hpMult: 44, atkMult: 1.48, defMult: 1.2, atpRegen: 10, hpRegenRatio: 0.04, denatureResist: 0.2,
      desc: '制限酵素 EcoRI / BamHI / HindIII 必須触媒イオン！攻撃+48%、HP桁上げ(×44)。第3章探索で入手。',
    },
    CA_ION: {
      id: 'CA_ION', name: 'カルシウムイオン（Ca²⁺）', color: '#60a5fa',
      hpMult: 28, atkMult: 1.18, defMult: 1.48, atpRegen: 6, hpRegenRatio: 0.06, denatureResist: 0.25,
      desc: 'EFハンドと結合し自動で防御バリア展開！防御+48%、HP桁上げ(×28)。第2章探索で入手。',
    },
  };

  /** 実在レシピ（3段階ティア・全11種） */
  const RECIPES = [
    // --- Tier 1: 機能部位・生理活性ペプチド（序盤〜中盤） ---
    {
      id: 'GLUTATHIONE', tier: 1, name: 'グルタチオン',
      pattern: ['Glu', 'Cys', 'Gly'], patternLabel: 'Glu - Cys - Gly',
      effectText: '抗酸化トリペプチド：変性耐性+20%・ラジカルダメージ軽減・HP×1.35',
      hpMult: 1.35, atkBonus: 0.08, defBonus: 0.14, denatureResist: 0.2, radicalReduce: 0.25,
    },
    {
      id: 'RGD_MOTIF', tier: 1, name: 'RGDモチーフ',
      pattern: ['Arg', 'Gly', 'Asp'], patternLabel: 'Arg - Gly - Asp',
      effectText: '細胞接着部位：移動速度+26・クリティカル率+18%・HP×1.30',
      hpMult: 1.3, atkBonus: 0.1, defBonus: 0.06, speedBonus: 26, critBonus: 0.18,
    },
    {
      id: 'CARNOSINE', tier: 1, name: 'カルノシン',
      pattern: ['Ala', 'His'], patternLabel: 'Ala - His',
      effectText: '疲労回復ジペプチド：毎ターンATP回復+10・HP×1.25',
      hpMult: 1.25, atkBonus: 0.06, defBonus: 0.06, atpRegen: 10,
    },
    {
      id: 'CATALYTIC_TRIAD', tier: 1, name: '触媒三残基・活性部位',
      pattern: ['Asp', 'His', 'Ser'], patternLabel: 'Asp - His - Ser',
      effectText: 'セリンプロテアーゼの触媒中心：防御貫通スキル「セリン求核攻撃」解放・HP×1.45',
      hpMult: 1.45, atkBonus: 0.22, defBonus: 0.08, unlockSkill: 'SERINE_NUCLEOPHILE',
    },

    // --- Tier 2: 構造モチーフ・ドメイン（中盤〜終盤） ---
    {
      id: 'ZINC_FINGER', tier: 2, name: '亜鉛フィンガー・モチーフ',
      pattern: ['Cys', 'X', 'X', 'Cys', 'His', 'X', 'X', 'His'],
      patternLabel: 'Cys - X - X - Cys - His - X - X - His',
      effectText: 'DNA結合ドメイン：Zn²⁺装備時にATK+55%＆会心+22%（通常時もHP×1.80）',
      hpMult: 1.8, atkBonus: 0.18, defBonus: 0.14,
      synergyCoenzyme: 'ZINC_ION', synergyAtk: 0.55, synergyCrit: 0.22,
    },
    {
      id: 'EF_HAND', tier: 2, name: 'EFハンド（Ca²⁺結合部位）',
      pattern: ['Asp', 'X', 'Asp', 'X', 'Asp', 'Gly'],
      patternLabel: 'Asp - X - Asp - X - Asp - Gly',
      effectText: 'カルシウム結合ループ：Ca²⁺装備時にバトル自動防御バリア展開・DEF+40%・HP×1.75',
      hpMult: 1.75, atkBonus: 0.1, defBonus: 0.22,
      synergyCoenzyme: 'CA_ION', synergyDef: 0.4, autoBarrier: true,
    },
    {
      id: 'PD_EXK', tier: 2, name: 'PD-E-X-K モチーフ',
      pattern: ['Pro', 'Asp', 'Glu', 'X', 'Lys'],
      patternLabel: 'Pro - Asp - Glu - X - Lys',
      effectText: '制限酵素の触媒コア部位！Tier 3「制限酵素 EcoRI / BamHI」の前提パーツ・HP×1.80',
      hpMult: 1.8, atkBonus: 0.3, defBonus: 0.12,
    },

    // --- Tier 3: 実在の完成タンパク質・制限酵素（エンドコンテンツ） ---
    {
      id: 'ECORI', tier: 3, name: '制限酵素 EcoRI（エコアールワン）',
      pattern: ['Pro', 'Asp', 'Glu', 'X', 'Lys'],
      patternLabel: 'PD-E-X-K 達成 ＋ Mg²⁺ 装備 ＋ フォールディング済み',
      requiresRecipe: 'PD_EXK', requiresCoenzyme: 'MG_ION', requiresFolded: true,
      effectText: '認識配列 GAATTC 切断！専用必殺「パリンドローム二本鎖切断」解放・HP×3.20',
      hpMult: 3.2, atkBonus: 0.5, defBonus: 0.25, unlockSkill: 'PALINDROME_CLEAVAGE',
    },
    {
      id: 'BAMHI_HINDIII', tier: 3, name: '制限酵素 BamHI / HindIII',
      pattern: ['Pro', 'Asp', 'Glu', 'X', 'Lys'],
      patternLabel: 'PD-E-X-K 達成 ＋ Mg²⁺ 装備 ＋ 残基10以上 ＋ Arg/Leu含有',
      requiresRecipe: 'PD_EXK', requiresCoenzyme: 'MG_ION', minLen: 10, requiresAnyAA: ['Arg', 'Leu'],
      effectText: '認識配列 GGATCC/AAGCTT 切断！専用技「粘着末端スラッシュ」解放・HP×2.80',
      hpMult: 2.8, atkBonus: 0.42, defBonus: 0.22, unlockSkill: 'STICKY_END_SLASH',
    },
    {
      id: 'MYOGLOBIN', tier: 3, name: 'ミオグロビン（Myoglobin）',
      pattern: null,
      patternLabel: 'αヘリックス(またはα/β複合) ＋ 残基8以上 ＋ ヘム鉄装備 ＋ フォールディング済み',
      requiresSec: ['ALPHA_HELIX', 'MIXED_DOMAIN'], minLen: 8, requiresCoenzyme: 'HEME_IRON', requiresFolded: true,
      effectText: '8本αヘリックス(A〜H)＋ヘム鉄の酸素貯蔵体！HP×4.50・毎ターンHP20%＆ATP+20大回復！',
      hpMult: 4.5, atkBonus: 0.35, defBonus: 0.4, hpRegenRatio: 0.2, atpRegen: 20,
    },
    {
      id: 'GFP', tier: 3, name: '緑色蛍光タンパク質（GFP）',
      pattern: ['Ser', 'Tyr', 'Gly'],
      patternLabel: 'Ser - Tyr - Gly 配列 ＋ βシート(またはα/β複合) ＋ フォールディング済み',
      requiresSec: ['BETA_SHEET', 'MIXED_DOMAIN'], requiresFolded: true,
      effectText: '緑色発光βバレル立体構造！全状態異常（変性・スキル封印）を完全無効化・HP×3.40！',
      hpMult: 3.4, atkBonus: 0.32, defBonus: 0.45, immuneAllStatus: true,
    },
  ];

  /** パターン一致判定（'X' は任意の1残基にマッチ） */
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

  /** 同一アミノ酸3連続以上の凝集リスク（連打ペナルティ）を検出 */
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
    // 3連続以上でボーナス激減（1箇所で 0.35倍、複数箇所でさらに低下）
    const multiplier = hasSpamPenalty ? Math.max(0.2, 0.38 - (penaltyRuns - 1) * 0.1) : 1.0;
    return { hasSpamPenalty, maxRun, penaltyRuns, multiplier };
  }

  /** プレイヤーの現在状態で達成済みの実在レシピ一覧を評価 */
  function evaluateRecipes(player) {
    const completed = new Set();
    const chain = player.chain || ['Met'];
    const eq = player.equippedCoenzymes || [];

    // 2パス評価（Tier 3 が Tier 2 の達成を参照するため）
    for (let pass = 0; pass < 2; pass++) {
      for (const r of RECIPES) {
        if (completed.has(r.id)) continue;
        if (r.pattern && !matchSequencePattern(chain, r.pattern)) continue;
        if (r.requiresRecipe && !completed.has(r.requiresRecipe)) continue;
        if (r.requiresCoenzyme && !eq.includes(r.requiresCoenzyme)) continue;
        if (r.requiresFolded && !player.folded) continue;
        if (r.minLen && chain.length < r.minLen) continue;
        if (r.requiresSec && !r.requiresSec.includes(player.secondaryStructure)) continue;
        if (r.requiresAnyAA && !r.requiresAnyAA.some((code) => chain.includes(code))) continue;
        completed.add(r.id);
      }
    }
    return Array.from(completed);
  }

  /** バトルアイテム */
  const ITEMS = {
    ATP_CAPSULE: { id: 'ATP_CAPSULE', name: 'ATPカプセル', desc: 'MP(ATP)を全回復するエネルギー結晶' },
    BUFFER_SOLUTION: { id: 'BUFFER_SOLUTION', name: '安定化バッファー', desc: 'HPを65%回復し、変性（スキル封印・能力低下）を完全解除' },
    CATALYST_BOOST: { id: 'CATALYST_BOOST', name: '触媒オーバードライブ', desc: '3ターン攻撃力1.5倍＋ATPを20回復' },
  };

  /** 分子メモ（初心者向け用語図鑑） */
  const GLOSSARY = {
    amino_acid: {
      term: 'アミノ酸（Amino Acid）',
      rpg: 'RPGでいうと：パーティの仲間／ブロックパーツ',
      desc: 'C・H・O・N・Sの原子から作られる14種の部品。同じアミノ酸を3つ以上連続で並べると構造が歪んで凝集ペナルティを受けるため、実在レシピ通りの並びが重要！',
    },
    peptide_bond: {
      term: 'ペプチド結合・実在レシピ配列',
      rpg: 'RPGでいうと：特定の並びで発動するコンボ＆装備セット効果',
      desc: '「Glu-Cys-Gly（グルタチオン）」や「Asp-His-Ser（触媒三残基）」など、実在する配列を作ると強力な固有特性や必殺スキルが解放されます。',
    },
    ribosome: {
      term: 'リボソーム（Ribosome）',
      rpg: 'RPGでいうと：配列合成工場',
      desc: '集めた原子（C, H, O, N, S）からアミノ酸を連結します。レシピ帳を見ながら計画的に配列を組むのが攻略の鍵！',
    },
    atp: {
      term: 'ATP（アデノシン三リン酸）',
      rpg: 'RPGでいうと：MP（エネルギー通貨）',
      desc: 'ダッシュ回避やスキル発動に使う生命のエネルギー通貨。カルノシン（Ala-His）やNAD⁺で毎ターン回復量を増やせます。',
    },
    mol_unit: {
      term: 'mol単位と「単位の壁」（pmol → nmol → μmol → mmol）',
      rpg: 'RPGでいうと：桁違いの格差ルール',
      desc: '自分より上の単位ランクの敵には与ダメージが1/100・被ダメージが10倍になる「単位の壁」が存在！レシピ・二次構造・フォールディング・補酵素で桁を繰り上げよう！',
    },
    secondary_structure: {
      term: '二次構造（αヘリックス / βシート）',
      rpg: 'RPGでいうと：立体フォルム＆ジョブ選択',
      desc: '表裏の陰影を持つ帯状の螺旋「αヘリックス」や、厚みと矢印を持つ「βシート」へ進化。さらに上のTier 3完成タンパク質の土台になります。',
    },
    denaturation: {
      term: '変性（アンチアビリティ）',
      rpg: 'RPGでいうと：ボスの強力な状態異常・スキル封印',
      desc: '高温・強酸・重金属で立体構造が崩れる現象。グルタチオンで耐性を上げたり、GFPを完成させれば全状態異常を完全無効化できます！',
    },
    chaperone_folding: {
      term: 'フォールディング & シャペロン',
      rpg: 'RPGでいうと：三次構造への最終覚醒',
      desc: '第3章「シャペロンの神殿」で解放。ヘリックス・シート・チューブが立体的に折り畳まれ、活性ポケットが形成されて μmol 帯へ覚醒します。',
    },
    coenzyme_holo: {
      term: '補酵素・金属イオン（ホロ酵素）',
      rpg: 'RPGでいうと：活性ポケットにはめ込む伝説コア',
      desc: 'ヘム鉄・NAD⁺・FAD・Zn²⁺・Mg²⁺・Ca²⁺を活性中心ポケットに装備すると、立体構造内にスティック分子として埋め込まれ mmol 級へ到達します。',
    },
    competitive_inhibition: {
      term: '競合阻害 & 制限酵素（EcoRI / BamHI）',
      rpg: 'RPGでいうと：ボスの必殺カウンター＆防御完全切断',
      desc: 'PD-E-X-Kモチーフ＋Mg²⁺で完成する「制限酵素 EcoRI」は、認識配列 GAATTC を切断する力で敵の防御・強化状態を完全に断ち切ります！',
    },
  };

  /** 4大ボス定義（単位ランク：Ch1=pmol, Ch2=nmol, Ch3=μmol, Ch4=mmol） */
  const BOSSES = {
    BOSS_CH1: {
      id: 'BOSS_CH1', chapter: 1, level: 16, name: '巨大ミスフォールド体', subtitle: 'アグリゲート・スライム',
      maxHp: 880, atk: 82, def: 12, expReward: 95,
      color: '#fb7185', accentColor: '#fda4af', shape: 'misfold',
      antiName: '凝集ロック（疎水露出）',
      antiTelegraph: '粘着性の疎水塊が膨張している！次ターン「凝集ロック（スキル封印）」が来る！',
      antiEffect: 'seal_skills', antiMult: 1.5,
      rewards: {
        atoms: { C: 10, H: 14, O: 8, N: 6, S: 3 },
        items: { ATP_CAPSULE: 1, BUFFER_SOLUTION: 1 },
        rare: '構造安定の核',
        unlockFlag: 'ch1_cleared',
      },
      introText: '第1章ボス『巨大ミスフォールド体』（pmol帯）が現れた！不完全な折りたたみ塊が行く手を塞ぐ！',
      defeatText: '巨大ミスフォールド体が分解された！東の膜チャネルが開き、第2章『粗面小胞体の街道』へ進めるようになった！',
    },
    BOSS_CH2: {
      id: 'BOSS_CH2', chapter: 2, level: 40, name: '熱波スライム', subtitle: 'サーマル・デネイチャー 80℃',
      maxHp: 17500, atk: 1650, def: 220, expReward: 240,
      color: '#f97316', accentColor: '#fde047', shape: 'thermal',
      antiName: '高温・熱変性（80℃）',
      antiTelegraph: '周囲の温度が急上昇！次ターン「高温・熱変性（構造崩壊＆攻防ダウン）」を放つ！',
      antiEffect: 'denature_all', antiMult: 1.65,
      rewards: {
        atoms: { C: 14, H: 18, O: 12, N: 10, S: 5 },
        items: { BUFFER_SOLUTION: 2, CATALYST_BOOST: 1 },
        rare: 'シャペロンの印',
        unlockFlag: 'ch2_cleared',
      },
      introText: '第2章ボス『熱波スライム』（nmol帯）が沸騰しながら立ちはだかる！二次構造で nmol 帯へ進化して挑め！',
      defeatText: '熱波スライムが冷却・沈静化した！『シャペロンの印』を入手し、第3章『ゴルジ体の試練場』への道が開かれた！',
    },
    BOSS_CH3: {
      id: 'BOSS_CH3', chapter: 3, level: 68, name: '分解酵素プロテアーゼ', subtitle: 'セリン・カッター pH 2.0',
      maxHp: 2200000, atk: 210000, def: 32000, expReward: 520,
      color: '#a855f7', accentColor: '#e9d5ff', shape: 'protease',
      antiName: '強酸スプラッシュ＆ペプチド切断',
      antiTelegraph: '活性刃が酸を帯びて光る！次ターン「強酸変性＋ペプチド切断」が飛んでくる！',
      antiEffect: 'acid_cut', antiMult: 1.8,
      rewards: {
        atoms: { C: 18, H: 22, O: 14, N: 14, S: 7 },
        items: { ATP_CAPSULE: 2, BUFFER_SOLUTION: 2, CATALYST_BOOST: 1 },
        coenzyme: 'HEME_IRON',
        unlockFlag: 'ch3_cleared',
      },
      introText: '第3章ボス『分解酵素プロテアーゼ』（μmol帯）が襲いかかる！フォールディングで μmol 帯へ覚醒して抗え！',
      defeatText: 'プロテアーゼを制圧！伝説の補酵素『ヘム鉄（Fe²⁺）』を手に入れた！第4章『活性中心の深淵』への扉が開く！',
    },
    BOSS_CH4: {
      id: 'BOSS_CH4', chapter: 4, level: 96, name: '不可逆的阻害剤 Ω', subtitle: '最終アンチアビリティ体',
      maxHp: 4200000000, atk: 380000000, def: 58000000, expReward: 1200,
      color: '#ef4444', accentColor: '#00f5d4', shape: 'inhibitor',
      antiName: '重金属クラッシュ＆不可逆ロック',
      antiTelegraph: '⚠ 危険！重金属と共有結合ロックを充填中！次ターン「競合阻害」や「EcoRI切断」で打ち消せ！',
      antiEffect: 'irreversible_lock', antiMult: 1.95,
      rewards: {
        atoms: { C: 30, H: 30, O: 22, N: 22, S: 15 },
        items: { ATP_CAPSULE: 3, BUFFER_SOLUTION: 3, CATALYST_BOOST: 3 },
        rare: '生命触媒の冠',
        unlockFlag: 'game_cleared',
      },
      introText: 'ラスボス『不可逆的阻害剤 Ω』（mmol帯）が降臨！ホロ酵素＋Tier 3 完成タンパク質の真価を見せつけろ！',
      defeatText: 'ついに『不可逆的阻害剤 Ω』を完全中和した！細胞に平和と正常な代謝が戻った！（クリア後も自由に探索できます）',
    },
  };

  /** サブクエスト定義 */
  const SUB_QUESTS = {
    lost_glu: {
      id: 'lost_glu', title: '迷子のグルタミン酸探し', giver: 'グルタミン酸の母（細胞質の村）',
      desc: '細胞質フィールド南東にはぐれた「迷子のグルタミン酸」を見つけて話しかけよう。',
      rewardText: 'C×8, H×10, O×6, N×4 + ATPカプセル×2',
    },
    sulfur_hunt: {
      id: 'sulfur_hunt', title: '硫黄集め（ジスルフィドへの道）', giver: 'ヘリックス兄貴（細胞質の村）',
      desc: 'S（硫黄）原子を5個以上集めてヘリックス兄貴に見せよう。',
      rewardText: '補酵素「FAD」 + 安定化バッファー×2',
    },
    coenzyme_hunter: {
      id: 'coenzyme_hunter', title: '補酵素ハンター', giver: 'シャペロン師匠（ゴルジ体・神殿）',
      desc: '粗面小胞体とゴルジ体の調べられる試薬棚から「補酵素の欠片」を2個集めて師匠へ報告しよう。',
      rewardText: '補酵素「NAD⁺」 + 触媒オーバードライブ×2',
    },
  };

  /** プレイヤーの実効ステータス算出（引き締めた基礎成長＋実在レシピ＋連打ペナルティ＋レベル補正） */
  function computePlayerStats(player) {
    const chain = player.chain || ['Met'];
    const len = chain.length;
    const level = Math.max(1, Math.min(MAX_LEVEL, Number(player.level) || 1));

    // 単体残基追加だけの上昇は控えめ（最大でも 12 残基で 650 pmol 程度）
    const baseHp = 100 + Math.min(len - 1, 14) * 44;

    let aaAtkBonus = 0;
    let aaDefBonus = 0;
    let spdBonus = 0;
    for (const code of chain) {
      const aa = AMINO_ACIDS[code];
      if (!aa) continue;
      aaAtkBonus += aa.atkBonus;
      aaDefBonus += aa.defBonus;
      spdBonus += aa.spdBonus;
    }

    // 同一アミノ酸3連続以上の凝集ペナルティ
    const spam = detectSpamPenalty(chain);
    if (spam.hasSpamPenalty) {
      aaAtkBonus *= spam.multiplier;
      aaDefBonus *= spam.multiplier;
    }

    // 実在レシピ（Tier 1 / 2 / 3）の評価＆恩恵加算
    const completedRecipes = evaluateRecipes(player);
    player.completedRecipes = completedRecipes;

    let recipeHpMult = 1.0;
    let recipeAtkBonus = 0;
    let recipeDefBonus = 0;
    let denatureResist = 0;
    let atpRegen = 4;
    let hpRegenRatio = 0;
    let critBonus = 0.08;
    let radicalReduce = 0;
    let immuneAllStatus = false;
    let autoBarrier = false;

    const eq = (player.equippedCoenzymes || []).filter((id) => COENZYMES[id]);

    for (const rId of completedRecipes) {
      const r = RECIPES.find((x) => x.id === rId);
      if (!r) continue;
      recipeHpMult *= r.hpMult || 1.0;
      recipeAtkBonus += r.atkBonus || 0;
      recipeDefBonus += r.defBonus || 0;
      denatureResist += r.denatureResist || 0;
      atpRegen += r.atpRegen || 0;
      hpRegenRatio += r.hpRegenRatio || 0;
      spdBonus += r.speedBonus || 0;
      critBonus += r.critBonus || 0;
      radicalReduce += r.radicalReduce || 0;
      if (r.immuneAllStatus) immuneAllStatus = true;

      if (r.synergyCoenzyme && eq.includes(r.synergyCoenzyme)) {
        recipeAtkBonus += r.synergyAtk || 0;
        recipeDefBonus += r.synergyDef || 0;
        critBonus += r.synergyCrit || 0;
        if (r.autoBarrier) autoBarrier = true;
      }
    }

    // 凝集ペナルティ発生時は基礎HPも歪んで大きく低下
    let hpMult = recipeHpMult * (spam.hasSpamPenalty ? spam.multiplier : 1.0);
    // レベル補正（Lv.1→Lv.100 で約 2.8 倍の堅実な成長）
    const levelMult = 1 + (level - 1) * 0.018;
    hpMult *= levelMult;

    const sec = SECONDARY_STRUCTURES[player.secondaryStructure] || SECONDARY_STRUCTURES.NONE;
    hpMult *= sec.hpMult;
    let atkMult = (1 + aaAtkBonus + recipeAtkBonus) * sec.atkMult * (spam.hasSpamPenalty ? 0.55 : 1.0);
    let defMult = (1 + aaDefBonus + recipeDefBonus) * sec.defMult * (spam.hasSpamPenalty ? 0.55 : 1.0);
    denatureResist += sec.denatureResist;

    // エンドコンテンツ①：フォールディング（三次構造化）→ μmol帯へ
    if (player.folded) {
      hpMult *= 125;
      atkMult *= 1.48;
      defMult *= 1.45;
      denatureResist += 0.18;
    }

    // エンドコンテンツ②：補酵素装備（ホロ酵素化）→ mmol帯へ
    for (const coId of eq) {
      const co = COENZYMES[coId];
      hpMult *= co.hpMult;
      atkMult *= co.atkMult;
      defMult *= co.defMult;
      atpRegen += co.atpRegen;
      hpRegenRatio += co.hpRegenRatio;
      denatureResist += co.denatureResist;
    }

    const maxHp = Math.max(50, Math.round(baseHp * hpMult));
    const maxAtp = 30 + Math.min(len - 1, 14) * 5 + Math.floor(level * 0.4) + (player.folded ? 25 : 0) + eq.length * 18;
    const atk = Math.max(8, Math.round(maxHp * 0.21 * (1 + (atkMult - 1) * 0.34)));
    const def = Math.max(4, Math.round(maxHp * 0.06 * defMult));
    const moveSpeed = Math.min(275, 148 + spdBonus * 2.0);
    const attackReach = 46 + Math.min(len, 12) * 4.6 + sec.reachBonus + (player.folded ? 14 : 0);

    let stageName = '必須アミノ酸';
    if (completedRecipes.includes('ECORI')) stageName = '制限酵素 EcoRI';
    else if (completedRecipes.includes('MYOGLOBIN')) stageName = 'ミオグロビン';
    else if (completedRecipes.includes('GFP')) stageName = '緑色蛍光タンパク質(GFP)';
    else if (completedRecipes.includes('BAMHI_HINDIII')) stageName = '制限酵素 BamHI/HindIII';
    else if (eq.length > 0 && player.folded) stageName = 'ホロ酵素（完成体）';
    else if (eq.length > 0) stageName = 'ホロ酵素';
    else if (player.folded) stageName = '三次構造タンパク質';
    else if (player.secondaryStructure !== 'NONE') stageName = `ポリペプチド(${sec.name})`;
    else if (len >= 5) stageName = 'ポリペプチド';
    else if (len >= 2) stageName = 'オリゴペプチド';

    return {
      maxHp,
      maxAtp,
      atk,
      def,
      moveSpeed,
      attackReach,
      atpRegen,
      hpRegenRatio: Math.min(0.45, hpRegenRatio),
      denatureResist: immuneAllStatus ? 1.0 : Math.min(0.88, denatureResist),
      critBonus: Math.min(0.75, critBonus),
      radicalReduce: Math.min(0.5, radicalReduce),
      immuneAllStatus,
      autoBarrier,
      unitRank: getUnitRank(maxHp),
      unitName: UNIT_NAMES[getUnitRank(maxHp)],
      stageName,
      spam,
      completedRecipes,
    };
  }

  /** 解放済みスキル一覧を取得（アミノ酸単体＋実在レシピ解放） */
  function getUnlockedSkills(player) {
    const owned = new Set();
    for (const code of player.chain || []) {
      const aa = AMINO_ACIDS[code];
      if (aa && aa.unlockSkill && SKILLS[aa.unlockSkill]) {
        owned.add(aa.unlockSkill);
      }
    }
    const recipes = evaluateRecipes(player);
    for (const rId of recipes) {
      const r = RECIPES.find((x) => x.id === rId);
      if (r && r.unlockSkill && SKILLS[r.unlockSkill]) {
        owned.add(r.unlockSkill);
      }
    }
    return Array.from(owned).map((id) => SKILLS[id]);
  }

  AA.DATA = {
    MAX_LEVEL,
    UNIT_NAMES,
    getUnitRank,
    getUnitScaleModifiers,
    formatMol,
    expForNextLevel,
    computeExpGain,
    grantExp,
    ATOMS,
    AMINO_ACIDS,
    SKILLS,
    SECONDARY_STRUCTURES,
    COENZYMES,
    RECIPES,
    matchSequencePattern,
    detectSpamPenalty,
    evaluateRecipes,
    ITEMS,
    GLOSSARY,
    BOSSES,
    SUB_QUESTS,
    computePlayerStats,
    getUnlockedSkills,
  };
})(window);
