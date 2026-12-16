/**
 * 全8ステージ構成・細胞内オルガネラワールド（厳密レベルゾーニング・環境ギミック床・分泌小胞宝箱）
 *
 * タイル種別:
 * 0 = 通常床
 * 1 = 細胞膜壁（通行不可）
 * 2 = 安全地帯（ホメオスタシス領域）
 * 3 = オルガネラ装飾床
 * 4 = ボス祭壇／神殿床
 * 5 = 高熱ストレス地帯（ヒートショック：水素結合断裂加速・Taqで完全無効）
 * 6 = 強酸沼（通過でpHが5.5方向へ急落）
 * 7 = 強アルカリ沼（通過でpHが9.0方向へ急上昇）
 * 8 = 高粘度・ATP消費フィールド（移動速度低下＋ATP微消費）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});
  const TILE = 40;
  const MAP_W = 36;
  const MAP_H = 26;

  function createGrid(fillVal, borderVal) {
    const g = [];
    for (let y = 0; y < MAP_H; y++) {
      const row = [];
      for (let x = 0; x < MAP_W; x++) {
        row.push(x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1 ? borderVal : fillVal);
      }
      g.push(row);
    }
    return g;
  }

  function fillRect(g, x0, y0, w, h, val) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (y > 0 && y < MAP_H - 1 && x > 0 && x < MAP_W - 1) g[y][x] = val;
      }
    }
  }

  function buildStage1Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 2, 13, 18, 2); // 細胞質の村（安全地帯）
    fillRect(g, 15, 1, 1, 8, 1);
    fillRect(g, 15, 13, 1, 12, 1);
    fillRect(g, 21, 5, 3, 2, 1);
    fillRect(g, 24, 15, 2, 4, 1);
    fillRect(g, 19, 19, 3, 2, 1);
    fillRect(g, 27, 4, 7, 7, 4);  // Stage 1 ボス広場
    fillRect(g, 6, 8, 5, 5, 3);
    return g;
  }

  function buildStage2Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 9, 6, 8, 2);   // 入口安全地帯
    fillRect(g, 11, 2, 2, 8, 1);
    fillRect(g, 11, 15, 2, 10, 1);
    fillRect(g, 19, 7, 2, 13, 1);
    // 解糖系水路の環境ギミック：高粘度ゾーン＆弱酸沼
    fillRect(g, 13, 10, 6, 6, 8); // 高粘度ATP消費床
    fillRect(g, 21, 18, 7, 5, 6); // 乳酸強酸沼（奥に宝箱）
    fillRect(g, 27, 6, 7, 9, 4);  // Stage 2 中ボス広場
    return g;
  }

  function buildStage3Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 9, 6, 8, 2);
    fillRect(g, 10, 2, 2, 9, 1);
    fillRect(g, 10, 16, 2, 9, 1);
    fillRect(g, 18, 7, 2, 13, 1);
    fillRect(g, 25, 2, 2, 8, 1);
    fillRect(g, 25, 16, 2, 9, 1);
    // 高熱ストレス地帯（ヒートショック領域・奥に隠し設計図の宝箱）
    fillRect(g, 13, 2, 10, 5, 5);
    fillRect(g, 12, 11, 14, 4, 3);
    fillRect(g, 28, 8, 6, 9, 4);
    return g;
  }

  function buildStage4Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 9, 6, 8, 2);
    fillRect(g, 11, 3, 2, 9, 1);
    fillRect(g, 17, 13, 2, 11, 1);
    fillRect(g, 23, 2, 2, 10, 1);
    // リソソーム廃墟：広大な強酸沼（pH緩衝液が活躍！）
    fillRect(g, 10, 14, 7, 8, 6);
    fillRect(g, 15, 4, 7, 7, 6);
    fillRect(g, 20, 16, 6, 6, 8); // 高粘度粘液
    fillRect(g, 27, 7, 7, 10, 4);
    return g;
  }

  function buildStage5Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 2, 11, 10, 4); // シャペロンの神殿
    fillRect(g, 13, 1, 1, 6, 1);
    fillRect(g, 13, 10, 1, 6, 1);
    fillRect(g, 6, 16, 12, 2, 1);
    fillRect(g, 20, 5, 2, 12, 1);
    fillRect(g, 15, 18, 11, 5, 7); // 強アルカリ沼（塩基性環境・酸性アミノ酸活性化！）
    fillRect(g, 26, 4, 8, 8, 4);
    return g;
  }

  function buildStage6Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 9, 6, 8, 2);
    fillRect(g, 10, 2, 2, 7, 1);
    fillRect(g, 10, 17, 2, 8, 1);
    fillRect(g, 18, 6, 2, 14, 1);
    // ミトコンドリア内膜：高熱クリステ＆高粘度エネルギー枯渇地帯
    fillRect(g, 12, 3, 6, 6, 5);  // 高熱ストレス（奥にTaq設計図）
    fillRect(g, 12, 17, 6, 6, 8); // 高粘度ATP枯渇
    fillRect(g, 21, 10, 6, 6, 5); // 高熱エネルギー帯
    fillRect(g, 28, 7, 6, 11, 4);
    return g;
  }

  function buildStage7Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 9, 6, 8, 2);
    fillRect(g, 10, 5, 2, 16, 1);
    fillRect(g, 18, 2, 2, 9, 1);
    fillRect(g, 18, 15, 2, 10, 1);
    fillRect(g, 13, 10, 5, 6, 8); // 核膜孔高粘度フィルタ
    fillRect(g, 21, 4, 6, 6, 7);  // 強アルカリ帯（奥にルシフェラーゼ設計図）
    fillRect(g, 21, 16, 6, 6, 6); // 強酸帯
    fillRect(g, 28, 8, 6, 10, 4);
    return g;
  }

  function buildStage8Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 10, 6, 6, 2);
    fillRect(g, 10, 4, 2, 5, 1);
    fillRect(g, 10, 17, 2, 5, 1);
    fillRect(g, 17, 7, 2, 4, 1);
    fillRect(g, 17, 15, 2, 4, 1);
    fillRect(g, 12, 3, 5, 5, 5);  // 高熱地帯（奥に亜鉛鉱脈）
    fillRect(g, 12, 18, 5, 5, 6); // 強酸地帯
    fillRect(g, 19, 10, 6, 6, 8); // 深淵の高粘度通路
    fillRect(g, 26, 7, 8, 12, 4); // ラスボス活性中心
    return g;
  }

  function buildStage9Map() {
    const g = createGrid(0, 1);
    fillRect(g, 2, 9, 6, 8, 2);   // 塩基の海 入口安全地帯
    // 広い回避アクション用の開放的なヌクレオチド・プール（小さな障害物柱のみ配置）
    fillRect(g, 11, 3, 2, 4, 1);
    fillRect(g, 11, 19, 2, 4, 1);
    fillRect(g, 20, 4, 2, 3, 1);
    fillRect(g, 20, 19, 2, 3, 1);
    // 装飾・環境アクセント（端に小さく配置してAoE回避の邪魔をしない）
    fillRect(g, 14, 2, 5, 3, 6);  // 酸性ヌクレオチド溜まり
    fillRect(g, 14, 21, 5, 3, 7); // 塩基性ヌクレオチド溜まり
    fillRect(g, 10, 11, 13, 4, 3); // 塩基回廊
    fillRect(g, 24, 5, 10, 16, 4); // 一本鎖DNA リアルタイムボス決戦海域
    return g;
  }

  const EM = AA.DATA.ENEMY_MASTER;

  /** 全8ステージ接続リスト（Mキー全体マップ表示用） */
  const STAGE_ORDER = [
    { id: 'CYTOPLASM', stage: 1, name: '細胞質の村', levelRange: 'Lv.1〜10', recLv: 10, tier: 'pmol帯', aminoTheme: '基本アミノ酸5種', clearFlag: 'ch1_cleared', color: '#00f5d4' },
    { id: 'GLYCOLYSIS', stage: 2, name: '解糖系の水路', levelRange: 'Lv.11〜22', recLv: 20, tier: 'pmol→nmol', aminoTheme: 'nmol昇格ステップ', clearFlag: 's2_cleared', color: '#38bdf8' },
    { id: 'ROUGH_ER', stage: 3, name: '粗面小胞体の街道', levelRange: 'Lv.23〜35', recLv: 32, tier: 'nmol帯', aminoTheme: '極性・含硫アミノ酸(S初登場)', clearFlag: 'ch2_cleared', color: '#f59e0b' },
    { id: 'LYSOSOME', stage: 4, name: 'リソソームの酸性廃墟', levelRange: 'Lv.36〜48', recLv: 45, tier: 'nmol→μmol', aminoTheme: '強酸pH環境＆緩衝戦', clearFlag: 's4_cleared', color: '#84cc16' },
    { id: 'GOLGI', stage: 5, name: 'ゴルジ体の試練場', levelRange: 'Lv.49〜60', recLv: 58, tier: 'μmol帯', aminoTheme: '荷電・環状＆フォールディング', clearFlag: 'ch3_cleared', color: '#10b981' },
    { id: 'MITOCHONDRIA', stage: 6, name: 'ミトコンドリア内膜', levelRange: 'Lv.61〜72', recLv: 70, tier: 'μmol上位', aminoTheme: '電子伝達レーザー＆ホロ酵素準備', clearFlag: 's6_cleared', color: '#60a5fa' },
    { id: 'NUCLEAR_PORE', stage: 7, name: '核膜孔の回廊', levelRange: 'Lv.73〜84', recLv: 80, tier: 'mmol帯', aminoTheme: '芳香族・分岐鎖＆Tier 3完成', clearFlag: 's7_cleared', color: '#a78bfa' },
    { id: 'ACTIVE_SITE', stage: 8, name: '活性中心の深淵', levelRange: 'Lv.85〜95', recLv: 90, tier: 'mmol最終', aminoTheme: 'ホロ酵素最終決戦', clearFlag: 'game_cleared', color: '#fb7185' },
    { id: 'NUCLEOTIDE_SEA', stage: 9, name: '塩基の海（ヌクレオチド・プール）', levelRange: 'Lv.100〜125', recLv: 122, tier: '第2部・入口 (LIMIT BREAK)', aminoTheme: '塩基A/T/G/C/U群れ＆リアルタイム確定即死AoE', clearFlag: 's9_cleared', part2: true, testWarpable: true, color: '#00f5d4' },
  ];

  const AREAS = {
    CYTOPLASM: {
      id: 'CYTOPLASM', stage: 1, chapter: 1, name: 'Stage 1：細胞質の村', levelRange: 'Lv.1〜10', tier: 'pmol帯',
      safeSpawn: { x: 7.5 * TILE, y: 11.5 * TILE },
      palette: { floor: '#081b26', floorAccent: '#0c2735', safe: '#0a2931', wall: '#12414f', wallTop: '#2dd4bf', altar: '#1b1d36', decor: '#0e3640' },
      grid: buildStage1Map(),
      safeZone: { x0: 1, y0: 1, x1: 15, y1: 21 },
      npcs: [
        { id: 'ribosome_elder', name: 'リボソーム長老', role: '配列合成・レベル制限ガイド', x: 8.5 * TILE, y: 9.5 * TILE, color: '#00f5d4', icon: 'R', onInteract: 'elder' },
        { id: 'atp_spirit', name: 'ATPの精霊', role: '全回復＆pH 7.4 ホメオスタシス', x: 5.5 * TILE, y: 12.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
        { id: 'helix_bro', name: 'ヘリックス兄貴', role: 'αヘリックス / サブクエスト', x: 11.5 * TILE, y: 6.5 * TILE, color: '#34d399', icon: 'α', onInteract: 'helix_bro' },
        { id: 'sheet_sis', name: 'シート姉さん', role: 'ドメインブレイク＆変性ガイド', x: 11.5 * TILE, y: 14.5 * TILE, color: '#a78bfa', icon: 'β', onInteract: 'sheet_sis' },
        { id: 'glu_mother', name: 'グルタミン酸の母', role: 'サブクエスト依頼人', x: 4.5 * TILE, y: 6.5 * TILE, color: '#f472b6', icon: 'G', onInteract: 'glu_mother' },
        { id: 'lost_glu_npc', name: '迷子のグルタミン酸', role: 'はぐれたアミノ酸', x: 29.5 * TILE, y: 21.5 * TILE, color: '#f9a8d4', icon: '!', onInteract: 'lost_glu' },
      ],
      objects: [
        { id: 'obj_ch1_membrane', isChest: true, name: '細胞膜の分泌小胞', x: 18.5 * TILE, y: 4.5 * TILE, color: '#38bdf8', atoms: { C: 5, H: 6, O: 4, N: 3, S: 0 }, item: 'ATP_CAPSULE', text: '分泌小胞（宝箱）から基礎原子と『ATPカプセル』を入手した！' },
        { id: 'obj_ch1_shelf', isChest: true, name: '村の小胞カプセル', x: 4.5 * TILE, y: 17.5 * TILE, color: '#fbbf24', atoms: { C: 4, H: 5, O: 3, N: 3, S: 0 }, item: 'PH_BUFFER', text: '小胞カプセルから原子と『pH緩衝液』を手に入れた！（ホットバー [2] で即使用可能！）' },
      ],
      bossTrigger: { bossId: 'BOSS_CH1', x: 30.5 * TILE, y: 7.5 * TILE, radius: 30 },
      portals: [
        { x: 34.2 * TILE, y: 12.5 * TILE, targetArea: 'GLYCOLYSIS', targetX: 4.5 * TILE, targetY: 12.5 * TILE, requiredFlag: 'ch1_cleared', label: 'Stage 2：解糖系の水路 (推奨Lv.11〜) ▶', lockedMsg: 'ゲート封鎖中！Stage 1 ボス『巨大ミスフォールド体』(推奨Lv.10) を倒そう。' },
      ],
      mobTemplates: [
        { ...EM.s1_ros, spawnRect: { x0: 17, y0: 4, x1: 24, y1: 14 } },
        { ...EM.s1_peptide, spawnRect: { x0: 19, y0: 13, x1: 30, y1: 23 } },
        { ...EM.s1_micelle, spawnRect: { x0: 25, y0: 10, x1: 33, y1: 21 } },
      ],
      mobCount: 9,
    },

    GLYCOLYSIS: {
      id: 'GLYCOLYSIS', stage: 2, chapter: 2, name: 'Stage 2：解糖系の水路', levelRange: 'Lv.11〜22', tier: 'pmol→nmol',
      safeSpawn: { x: 4.5 * TILE, y: 12.5 * TILE },
      palette: { floor: '#071c2b', floorAccent: '#0b2638', safe: '#0d3040', wall: '#144b66', wallTop: '#38bdf8', altar: '#152544', decor: '#0f364b' },
      grid: buildStage2Map(),
      safeZone: { x0: 1, y0: 8, x1: 9, y1: 18 },
      npcs: [
        { id: 's2_guide', name: '解糖水路の案内分子', role: 'Lv.15二次構造＆環境床ガイド', x: 5.5 * TILE, y: 10.5 * TILE, color: '#38bdf8', icon: 'G', onInteract: 's2_guide' },
        { id: 'atp_spirit_s2', name: 'ATPの精霊（水路）', role: 'HP・ATP・pH全回復', x: 5.5 * TILE, y: 15.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'chest_s2_collagen', isChest: true, name: '封入体：コラーゲン設計図', x: 25.5 * TILE, y: 21.5 * TILE, color: '#00f5d4', atoms: { C: 6, H: 8, O: 5, N: 4, S: 0 }, secretRecipe: 'COLLAGEN', item: 'PH_BUFFER', text: '強酸沼の奥の封入体から隠しレシピ設計図『コラーゲン三重らせん』とpH緩衝液を発見した！' },
        { id: 'chest_s2_atp', isChest: true, name: '水路のATP小胞', x: 16.5 * TILE, y: 4.5 * TILE, color: '#fbbf24', atoms: { C: 5, H: 6, O: 4, N: 4, S: 0 }, item: 'ATP_CAPSULE', text: '水路の小胞から原子と『ATPカプセル』を回収した！' },
      ],
      bossTrigger: { bossId: 'BOSS_S2', x: 30.5 * TILE, y: 10.5 * TILE, radius: 32 },
      portals: [
        { x: 1.8 * TILE, y: 12.5 * TILE, targetArea: 'CYTOPLASM', targetX: 32.5 * TILE, targetY: 12.5 * TILE, requiredFlag: null, label: '◀ Stage 1：細胞質の村 (Lv.1〜10)' },
        { x: 34.2 * TILE, y: 12.5 * TILE, targetArea: 'ROUGH_ER', targetX: 4.5 * TILE, targetY: 12.5 * TILE, requiredFlag: 's2_cleared', label: 'Stage 3：粗面小胞体 (推奨Lv.23〜) ▶', lockedMsg: '水門封鎖中！Stage 2 中ボス『ホスホフルクト異常体』(推奨Lv.20) を倒そう。' },
      ],
      mobTemplates: [
        { ...EM.s2_pyruvate, spawnRect: { x0: 13, y0: 3, x1: 18, y1: 9 } },
        { ...EM.s2_hexokinase, spawnRect: { x0: 13, y0: 16, x1: 18, y1: 23 } },
        { ...EM.s2_lactate, spawnRect: { x0: 21, y0: 4, x1: 26, y1: 17 } },
      ],
      mobCount: 9,
    },

    ROUGH_ER: {
      id: 'ROUGH_ER', stage: 3, chapter: 3, name: 'Stage 3：粗面小胞体の街道', levelRange: 'Lv.23〜35', tier: 'nmol帯',
      safeSpawn: { x: 4.5 * TILE, y: 12.5 * TILE },
      palette: { floor: '#171226', floorAccent: '#221a38', safe: '#1b1d36', wall: '#3d2a5c', wallTop: '#f59e0b', altar: '#3b151e', decor: '#2b1e44' },
      grid: buildStage3Map(),
      safeZone: { x0: 1, y0: 8, x1: 9, y1: 18 },
      npcs: [
        { id: 'er_guide', name: '小胞体ガイド分子', role: '硫黄S＆ヒートショック解説', x: 5.5 * TILE, y: 10.5 * TILE, color: '#fbbf24', icon: 'E', onInteract: 'er_guide' },
        { id: 'atp_spirit_er', name: 'ATPの精霊（街道）', role: 'HP・ATP・pH全回復', x: 5.5 * TILE, y: 15.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'obj_ch2_reagent', isChest: true, name: '小胞体の試薬小胞', x: 14.5 * TILE, y: 19.5 * TILE, color: '#38bdf8', atoms: { C: 6, H: 8, O: 5, N: 5, S: 3 }, questItem: 'coenzyme_shard', text: '小胞体の試薬小胞から原子とレア素材『補酵素の欠片』を発見した！' },
        { id: 'obj_ch2_calcium', isChest: true, name: '小胞体の保護封入体', x: 22.5 * TILE, y: 21.5 * TILE, color: '#60a5fa', atoms: { C: 6, H: 6, O: 5, N: 4, S: 3 }, item: 'MOLECULAR_CHAPERONE', text: '封入体から『分子シャペロン』と硫黄を含む原子群を入手した！' },
        { id: 'chest_s3_insulin', isChest: true, name: '熱圏の封入体：インスリン設計図', x: 21.5 * TILE, y: 3.5 * TILE, color: '#fde047', atoms: { C: 6, H: 8, O: 5, N: 4, S: 4 }, secretRecipe: 'INSULIN', item: 'MOLECULAR_CHAPERONE', text: '高熱ストレス地帯の奥で隠しレシピ設計図『インスリン（Insulin）』と分子シャペロンを発見した！' },
      ],
      bossTrigger: { bossId: 'BOSS_CH2', x: 31.0 * TILE, y: 12.5 * TILE, radius: 32 },
      portals: [
        { x: 1.8 * TILE, y: 12.5 * TILE, targetArea: 'GLYCOLYSIS', targetX: 32.5 * TILE, targetY: 12.5 * TILE, requiredFlag: null, label: '◀ Stage 2：解糖系の水路 (Lv.11〜22)' },
        { x: 34.2 * TILE, y: 12.5 * TILE, targetArea: 'LYSOSOME', targetX: 4.5 * TILE, targetY: 12.5 * TILE, requiredFlag: 'ch2_cleared', label: 'Stage 4：リソソーム廃墟 (推奨Lv.36〜) ▶', lockedMsg: '輸送ゲート封鎖中！Stage 3 ボス『熱波スライム』(推奨Lv.32) を倒そう。' },
      ],
      mobTemplates: [
        { ...EM.s3_ox_ros, spawnRect: { x0: 12, y0: 7, x1: 17, y1: 14 } },
        { ...EM.s3_thiol, spawnRect: { x0: 13, y0: 16, x1: 24, y1: 23 } },
        { ...EM.s3_lipid, spawnRect: { x0: 20, y0: 7, x1: 24, y1: 15 } },
      ],
      mobCount: 9,
    },

    LYSOSOME: {
      id: 'LYSOSOME', stage: 4, chapter: 4, name: 'Stage 4：リソソームの酸性廃墟', levelRange: 'Lv.36〜48', tier: 'nmol→μmol',
      safeSpawn: { x: 4.5 * TILE, y: 12.5 * TILE },
      palette: { floor: '#111d11', floorAccent: '#172716', safe: '#143022', wall: '#284a26', wallTop: '#84cc16', altar: '#262b12', decor: '#1d361c' },
      grid: buildStage4Map(),
      safeZone: { x0: 1, y0: 8, x1: 9, y1: 18 },
      npcs: [
        { id: 's4_guide', name: '耐酸ガイド分子', role: '等電点(pI)＆酸性pH戦術ガイド', x: 5.5 * TILE, y: 10.5 * TILE, color: '#a3e635', icon: 'H', onInteract: 's4_guide' },
        { id: 'atp_spirit_s4', name: 'ATPの精霊（廃墟）', role: 'HP・ATP・pH 7.4 全回復', x: 5.5 * TILE, y: 15.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'chest_s4_ph', isChest: true, name: '酸性沼の緩衝小胞', x: 13.5 * TILE, y: 20.5 * TILE, color: '#34d399', atoms: { C: 8, H: 10, O: 8, N: 6, S: 3 }, item: 'PH_BUFFER', text: '強酸沼の小胞から大量の原子と『pH緩衝液』を手に入れた！' },
        { id: 'chest_s4_zinc_shard', isChest: true, name: '廃墟の封入体カプセル', x: 19.5 * TILE, y: 5.5 * TILE, color: '#a78bfa', atoms: { C: 8, H: 8, O: 6, N: 8, S: 4 }, item: 'MOLECULAR_CHAPERONE', text: '封入体カプセルから『分子シャペロン』とレア原子群を入手した！' },
      ],
      bossTrigger: { bossId: 'BOSS_S4', x: 30.5 * TILE, y: 12.0 * TILE, radius: 33 },
      portals: [
        { x: 1.8 * TILE, y: 12.5 * TILE, targetArea: 'ROUGH_ER', targetX: 32.5 * TILE, targetY: 12.5 * TILE, requiredFlag: null, label: '◀ Stage 3：粗面小胞体 (Lv.23〜35)' },
        { x: 34.2 * TILE, y: 12.5 * TILE, targetArea: 'GOLGI', targetX: 4.5 * TILE, targetY: 20.5 * TILE, requiredFlag: 's4_cleared', label: 'Stage 5：ゴルジ体の試練場 (推奨Lv.49〜) ▶', lockedMsg: 'リソソーム隔壁封鎖中！Stage 4 中ボス『強酸ハイドロラーゼ』(推奨Lv.45) を倒そう。' },
      ],
      mobTemplates: [
        { ...EM.s4_acid_proton, spawnRect: { x0: 13, y0: 4, x1: 21, y1: 12 } },
        { ...EM.s4_cathepsin, spawnRect: { x0: 10, y0: 14, x1: 16, y1: 22 } },
        { ...EM.s4_autophagy, spawnRect: { x0: 20, y0: 13, x1: 26, y1: 22 } },
      ],
      mobCount: 9,
    },

    GOLGI: {
      id: 'GOLGI', stage: 5, chapter: 5, name: 'Stage 5：ゴルジ体の試練場', levelRange: 'Lv.49〜60', tier: 'μmol帯',
      safeSpawn: { x: 4.5 * TILE, y: 20.5 * TILE },
      palette: { floor: '#081b1e', floorAccent: '#0d2c30', safe: '#0f2f2b', wall: '#165258', wallTop: '#10b981', altar: '#1b263b', decor: '#123e42' },
      grid: buildStage5Map(),
      safeZone: { x0: 1, y0: 1, x1: 13, y1: 12 },
      npcs: [
        { id: 'chaperone_master', name: 'シャペロン師匠', role: 'フォールディング解放・無料H結合修復', x: 7.5 * TILE, y: 6.5 * TILE, color: '#fbbf24', icon: '✦', onInteract: 'chaperone_master' },
        { id: 'atp_spirit_golgi', name: 'ATPの精霊（神殿）', role: 'HP・ATP・pH全回復', x: 4.5 * TILE, y: 9.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'obj_ch3_reagent', isChest: true, name: 'ゴルジ体の糖鎖試薬小胞', x: 18.5 * TILE, y: 20.5 * TILE, color: '#a78bfa', atoms: { C: 8, H: 10, O: 7, N: 6, S: 4 }, questItem: 'coenzyme_shard', text: '強アルカリ沼の試薬小胞から『補酵素の欠片』と原子を発見した！' },
        { id: 'obj_ch3_magnesium', isChest: true, name: 'ゴルジ体の精製封入体', x: 15.5 * TILE, y: 4.5 * TILE, color: '#34d399', atoms: { C: 8, H: 10, O: 6, N: 6, S: 4 }, item: 'PROTEASE_INHIBITOR', text: '精製封入体から『プロテアーゼ阻害薬』と豊富な原子群を入手した！' },
        { id: 'obj_ch3_catalyst', isChest: true, name: '精製触媒小胞', x: 29.5 * TILE, y: 21.5 * TILE, color: '#fbbf24', atoms: { C: 6, H: 6, O: 4, N: 6, S: 3 }, item: 'CATALYST_BOOST', text: '精製触媒小胞から『触媒オーバードライブ』を入手した！' },
      ],
      bossTrigger: { bossId: 'BOSS_CH3', x: 30.0 * TILE, y: 8.0 * TILE, radius: 34 },
      portals: [
        { x: 1.8 * TILE, y: 20.5 * TILE, targetArea: 'LYSOSOME', targetX: 32.5 * TILE, targetY: 12.5 * TILE, requiredFlag: null, label: '◀ Stage 4：リソソーム廃墟 (Lv.36〜48)' },
        { x: 34.2 * TILE, y: 18.5 * TILE, targetArea: 'MITOCHONDRIA', targetX: 4.5 * TILE, targetY: 12.5 * TILE, requiredFlag: 'ch3_cleared', label: 'Stage 6：ミトコンドリア内膜 (推奨Lv.61〜) ▶', lockedMsg: '内膜ゲート封鎖中！Stage 5 ボス『分解酵素プロテアーゼ』(推奨Lv.58) を倒そう。' },
      ],
      mobTemplates: [
        { ...EM.s5_proton, spawnRect: { x0: 14, y0: 4, x1: 20, y1: 15 } },
        { ...EM.s5_glycan, spawnRect: { x0: 22, y0: 13, x1: 32, y1: 23 } },
        { ...EM.s5_protease, spawnRect: { x0: 22, y0: 5, x1: 26, y1: 16 } },
      ],
      mobCount: 9,
    },

    MITOCHONDRIA: {
      id: 'MITOCHONDRIA', stage: 6, chapter: 6, name: 'Stage 6：ミトコンドリア内膜', levelRange: 'Lv.61〜72', tier: 'μmol→mmol',
      safeSpawn: { x: 4.5 * TILE, y: 12.5 * TILE },
      palette: { floor: '#0a1428', floorAccent: '#0f1d38', safe: '#112645', wall: '#1e3a6e', wallTop: '#60a5fa', altar: '#2b1636', decor: '#162d52' },
      grid: buildStage6Map(),
      safeZone: { x0: 1, y0: 8, x1: 9, y1: 18 },
      npcs: [
        { id: 's6_guide', name: '電子伝達ガイド分子', role: 'レーザー回避＆Lv.65＆Stage6突破ホロ酵素ガイド', x: 5.5 * TILE, y: 10.5 * TILE, color: '#60a5fa', icon: 'e⁻', onInteract: 's6_guide' },
        { id: 'atp_spirit_s6', name: 'ATPの精霊（内膜）', role: 'HP・ATP・pH全回復', x: 5.5 * TILE, y: 15.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'chest_s6_taq', isChest: true, name: '高熱封入体：Taqポリメラーゼ設計図', x: 15.5 * TILE, y: 4.5 * TILE, color: '#fb923c', atoms: { C: 10, H: 12, O: 8, N: 8, S: 4 }, secretRecipe: 'TAQ_POLYMERASE', item: 'BUFFER_SOLUTION', text: '高熱クリステの奥で隠しレシピ設計図『タキポリメラーゼ（Taq）』を発見した！高熱ストレスを完全無効化する伝説酵素だ！' },
        { id: 'chest_s6_boost', isChest: true, name: '内膜のマグネシウム結晶小胞', x: 15.5 * TILE, y: 21.5 * TILE, color: '#34d399', atoms: { C: 8, H: 10, O: 8, N: 8, S: 4 }, coenzyme: 'MG_ION', item: 'CATALYST_BOOST', text: '高粘度フィールドの奥で制限酵素＆Taq必須イオン『マグネシウムイオン（Mg²⁺）』と『触媒オーバードライブ』を入手した！' },
      ],
      bossTrigger: { bossId: 'BOSS_S6', x: 31.0 * TILE, y: 12.5 * TILE, radius: 34 },
      portals: [
        { x: 1.8 * TILE, y: 12.5 * TILE, targetArea: 'GOLGI', targetX: 32.5 * TILE, targetY: 18.5 * TILE, requiredFlag: null, label: '◀ Stage 5：ゴルジ体 (Lv.49〜60)' },
        { x: 34.2 * TILE, y: 12.5 * TILE, targetArea: 'NUCLEAR_PORE', targetX: 4.5 * TILE, targetY: 12.5 * TILE, requiredFlag: 's6_cleared', label: 'Stage 7：核膜孔の回廊 (推奨Lv.73〜) ▶', lockedMsg: '核膜孔への道は封鎖中！Stage 6 中ボス『活性酸素シトクロム』(推奨Lv.70) を倒そう。' },
      ],
      mobTemplates: [
        { ...EM.s6_electron_beam, spawnRect: { x0: 12, y0: 9, x1: 17, y1: 16 } },
        { ...EM.s6_complex_pulse, spawnRect: { x0: 20, y0: 4, x1: 27, y1: 12 } },
        { ...EM.s6_superoxide, spawnRect: { x0: 20, y0: 15, x1: 27, y1: 23 } },
      ],
      mobCount: 9,
    },

    NUCLEAR_PORE: {
      id: 'NUCLEAR_PORE', stage: 7, chapter: 7, name: 'Stage 7：核膜孔の回廊', levelRange: 'Lv.73〜84', tier: 'mmol帯',
      safeSpawn: { x: 4.5 * TILE, y: 12.5 * TILE },
      palette: { floor: '#130c24', floorAccent: '#1c1234', safe: '#1e1640', wall: '#3e276e', wallTop: '#c084fc', altar: '#2c1138', decor: '#26184a' },
      grid: buildStage7Map(),
      safeZone: { x0: 1, y0: 8, x1: 9, y1: 18 },
      npcs: [
        { id: 's7_guide', name: '核膜孔の番人', role: 'Tier 3完成＆最終決戦準備ガイド', x: 5.5 * TILE, y: 10.5 * TILE, color: '#c084fc', icon: 'N', onInteract: 's7_guide' },
        { id: 'atp_spirit_s7', name: 'ATPの精霊（核膜孔）', role: 'HP・ATP・pH全回復', x: 5.5 * TILE, y: 15.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'chest_s7_luciferase', isChest: true, name: '発光封入体：ルシフェラーゼ設計図', x: 24.5 * TILE, y: 5.5 * TILE, color: '#fde047', atoms: { C: 10, H: 12, O: 8, N: 8, S: 5 }, secretRecipe: 'LUCIFERASE', item: 'ATP_CAPSULE', text: '強アルカリ帯の奥で隠しレシピ設計図『ルシフェラーゼ（生物発光酵素）』を発見した！光属性追加ダメージ＆必中閃光が解放できる！' },
        { id: 'chest_s7_inhibitor', isChest: true, name: '核膜孔のカルシウム試薬小胞', x: 24.5 * TILE, y: 19.5 * TILE, color: '#60a5fa', atoms: { C: 10, H: 10, O: 8, N: 8, S: 4 }, coenzyme: 'CA_ION', item: 'PROTEASE_INHIBITOR', text: '試薬小胞から補酵素『カルシウムイオン（Ca²⁺）』と『プロテアーゼ阻害薬』を入手した！' },
      ],
      bossTrigger: { bossId: 'BOSS_S7', x: 31.0 * TILE, y: 12.5 * TILE, radius: 34 },
      portals: [
        { x: 1.8 * TILE, y: 12.5 * TILE, targetArea: 'MITOCHONDRIA', targetX: 32.5 * TILE, targetY: 12.5 * TILE, requiredFlag: null, label: '◀ Stage 6：ミトコンドリア内膜 (Lv.61〜72)' },
        { x: 34.2 * TILE, y: 12.5 * TILE, targetArea: 'ACTIVE_SITE', targetX: 4.5 * TILE, targetY: 12.5 * TILE, requiredFlag: 's7_cleared', label: 'Stage 8：活性中心の深淵 (推奨Lv.85〜) ▶', lockedMsg: '深淵への門は封鎖中！Stage 7 中ボス『クロマチン変異複合体』(推奨Lv.80) を倒そう。' },
      ],
      mobTemplates: [
        { ...EM.s7_nuclease, spawnRect: { x0: 12, y0: 4, x1: 17, y1: 22 } },
        { ...EM.s7_intercalator, spawnRect: { x0: 20, y0: 4, x1: 27, y1: 13 } },
        { ...EM.s7_histone_mut, spawnRect: { x0: 20, y0: 14, x1: 27, y1: 22 } },
      ],
      mobCount: 9,
    },

    ACTIVE_SITE: {
      id: 'ACTIVE_SITE', stage: 8, chapter: 8, name: 'Stage 8：活性中心の深淵', levelRange: 'Lv.85〜95', tier: 'mmol最終',
      safeSpawn: { x: 4.5 * TILE, y: 12.5 * TILE },
      palette: { floor: '#0d0717', floorAccent: '#180d29', safe: '#141230', wall: '#371b58', wallTop: '#00f5d4', altar: '#2c0b1e', decor: '#21133c' },
      grid: buildStage8Map(),
      safeZone: { x0: 1, y0: 9, x1: 9, y1: 17 },
      npcs: [
        { id: 'holo_sage', name: 'ホロ酵素の賢者', role: 'ドメインブレイク＆ラスボス最終指南', x: 5.5 * TILE, y: 11.2 * TILE, color: '#00f5d4', icon: 'Ω', onInteract: 'holo_sage' },
        { id: 'atp_spirit_abyss', name: 'ATPの精霊（深淵）', role: '最終決戦前・全回復', x: 5.5 * TILE, y: 14.8 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'obj_ch4_zinc', isChest: true, name: '古代の亜鉛鉱脈封入体', x: 14.5 * TILE, y: 4.5 * TILE, color: '#a78bfa', atoms: { C: 10, H: 10, O: 8, N: 8, S: 5 }, coenzyme: 'ZINC_ION', text: '高熱帯の奥の封入体から伝説の金属イオン補酵素『亜鉛イオン（Zn²⁺）』を発見した！' },
        { id: 'obj_ch4_final_kit', isChest: true, name: '最終決戦用バッファー小胞', x: 14.5 * TILE, y: 21.5 * TILE, color: '#34d399', atoms: { C: 10, H: 12, O: 8, N: 8, S: 4 }, item: 'BUFFER_SOLUTION', text: '最終決戦用バッファー小胞から『安定化バッファー』と大量原子を確保した！' },
      ],
      bossTrigger: { bossId: 'BOSS_CH4', x: 30.5 * TILE, y: 12.5 * TILE, radius: 38 },
      portals: [
        { x: 1.8 * TILE, y: 12.5 * TILE, targetArea: 'NUCLEAR_PORE', targetX: 32.5 * TILE, targetY: 12.5 * TILE, requiredFlag: null, label: '◀ Stage 7：核膜孔の回廊 (Lv.73〜84)' },
        { x: 34.2 * TILE, y: 12.5 * TILE, targetArea: 'NUCLEOTIDE_SEA', targetX: 4.5 * TILE, targetY: 12.5 * TILE, requiredFlag: 'game_cleared', label: 'Stage 9：塩基の海【第2部開幕】 ▶', lockedMsg: '第2部ゲート封鎖中！Stage 8 ラスボス『不可逆的阻害剤 Ω』を撃破すると開通します（ワープ一覧からもテスト転移可能）。' },
      ],
      mobTemplates: [
        { ...EM.s8_heavy_hg, spawnRect: { x0: 12, y0: 9, x1: 18, y1: 16 } },
        { ...EM.s8_protease, spawnRect: { x0: 19, y0: 4, x1: 25, y1: 11 } },
        { ...EM.s8_heavy_pb, spawnRect: { x0: 19, y0: 15, x1: 25, y1: 22 } },
      ],
      mobCount: 9,
    },

    NUCLEOTIDE_SEA: {
      id: 'NUCLEOTIDE_SEA', stage: 9, chapter: 9, part2: true,
      name: 'Stage 9：塩基の海（ヌクレオチド・プール）', levelRange: 'Lv.100〜125', tier: '第2部・入口 (LIMIT BREAK)',
      safeSpawn: { x: 4.5 * TILE, y: 12.5 * TILE },
      palette: { floor: '#04101e', floorAccent: '#071a30', safe: '#082538', wall: '#0f3659', wallTop: '#00f5d4', altar: '#111636', decor: '#0a2440' },
      grid: buildStage9Map(),
      safeZone: { x0: 1, y0: 8, x1: 9, y1: 18 },
      npcs: [
        { id: 'nucleotide_observer', name: '核酸の観測者', role: '第2部・塩基対合＆即死AoE回避ガイド', x: 5.5 * TILE, y: 10.5 * TILE, color: '#00f5d4', icon: 'DNA', onInteract: 'nucleotide_observer' },
        { id: 'atp_spirit_s9', name: 'ATPの精霊（塩基海）', role: '全回復＆pH 7.4 ホメオスタシス', x: 5.5 * TILE, y: 15.5 * TILE, color: '#38bdf8', icon: '⚡', onInteract: 'atp_heal' },
      ],
      objects: [
        { id: 'chest_s9_pool_a', isChest: true, name: '高純度リン酸小胞', x: 16.5 * TILE, y: 3.5 * TILE, color: '#38bdf8', atoms: { C: 18, H: 20, O: 16, N: 18, S: 8 }, item: 'MOLECULAR_CHAPERONE', text: '第2部・塩基の海のリン酸小胞から大量の原子群と『分子シャペロン』を回収した！' },
        { id: 'chest_s9_pool_b', isChest: true, name: '相補緩衝カプセル', x: 16.5 * TILE, y: 22.5 * TILE, color: '#c084fc', atoms: { C: 18, H: 20, O: 16, N: 18, S: 8 }, item: 'BUFFER_SOLUTION', text: '相補緩衝カプセルから大量の原子群と『安定化バッファー』を入手した！' },
      ],
      bossTrigger: null, // 第2部はターン制ではなくフィールド上でリアルタイム・ボス戦！
      fieldBossTemplate: { ...EM.s9_ssdna_boss, spawnX: 29.5 * TILE, spawnY: 12.5 * TILE },
      portals: [
        { x: 1.8 * TILE, y: 12.5 * TILE, targetArea: 'ACTIVE_SITE', targetX: 32.5 * TILE, targetY: 12.5 * TILE, requiredFlag: null, label: '◀ Stage 8：活性中心の深淵 (Lv.85〜95)' },
      ],
      mobTemplates: [
        { ...EM.s9_adenine, spawnRect: { x0: 10, y0: 6, x1: 18, y1: 13 } },
        { ...EM.s9_thymine, spawnRect: { x0: 11, y0: 7, x1: 19, y1: 14 } },
        { ...EM.s9_guanine, spawnRect: { x0: 14, y0: 12, x1: 22, y1: 20 } },
        { ...EM.s9_cytosine, spawnRect: { x0: 15, y0: 13, x1: 23, y1: 20 } },
        { ...EM.s9_uracil, spawnRect: { x0: 18, y0: 6, x1: 24, y1: 15 } },
      ],
      mobCount: 10,
    },
  };

  function getTileAt(area, px, py) {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return 1;
    return area.grid[ty][tx];
  }

  function isTileBlocked(area, px, py) {
    return getTileAt(area, px, py) === 1;
  }

  function isInSafeZone(area, px, py) {
    const tx = px / TILE;
    const ty = py / TILE;
    const z = area.safeZone;
    return z && tx >= z.x0 && tx <= z.x1 && ty >= z.y0 && ty <= z.y1;
  }

  AA.WORLD = {
    TILE,
    MAP_W,
    MAP_H,
    STAGE_ORDER,
    AREAS,
    getTileAt,
    isTileBlocked,
    isInSafeZone,
  };
})(window);
