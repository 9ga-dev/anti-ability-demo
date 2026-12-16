/**
 * 4つの細胞内オルガネラエリア（マップ・NPC・調べるオブジェクト・雑魚敵・ポータル）定義
 *
 * Area 0: CYTOPLASM   — 第1章：細胞質の村 & 細胞質フィールド（pmol帯）
 * Area 1: ROUGH_ER    — 第2章：粗面小胞体の街道（nmol帯）
 * Area 2: GOLGI       — 第3章：ゴルジ体の試練場・シャペロンの神殿（μmol帯）
 * Area 3: ACTIVE_SITE — 第4章：活性中心の深淵（mmol帯）
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const TILE = 40;
  const MAP_W = 36;
  const MAP_H = 26;

  /** タイル種別: 0=床, 1=細胞膜壁, 2=村安全床, 3=装飾オルガネラ床, 4=神殿/祭壇床 */
  function createGrid(fillVal, borderVal) {
    const g = [];
    for (let y = 0; y < MAP_H; y++) {
      const row = [];
      for (let x = 0; x < MAP_W; x++) {
        if (x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1) {
          row.push(borderVal);
        } else {
          row.push(fillVal);
        }
      }
      g.push(row);
    }
    return g;
  }

  function fillRect(g, x0, y0, w, h, val) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (y > 0 && y < MAP_H - 1 && x > 0 && x < MAP_W - 1) {
          g[y][x] = val;
        }
      }
    }
  }

  function buildCytoplasmMap() {
    const g = createGrid(0, 1);
    // 西半分：細胞質の村（安全地帯）
    fillRect(g, 2, 2, 13, 18, 2);
    // 村とフィールドの境界壁（中央に出入口）
    fillRect(g, 15, 1, 1, 8, 1);
    fillRect(g, 15, 13, 1, 12, 1);
    // フィールド内の小胞障害物
    fillRect(g, 21, 5, 3, 2, 1);
    fillRect(g, 24, 15, 2, 4, 1);
    fillRect(g, 19, 19, 3, 2, 1);
    // ボスアリーナ床（北東）
    fillRect(g, 27, 4, 7, 7, 4);
    // 村の広場中央装飾
    fillRect(g, 6, 8, 5, 5, 3);
    return g;
  }

  function buildRoughERMap() {
    const g = createGrid(0, 1);
    // 粗面小胞体の迷路風街道
    fillRect(g, 2, 9, 6, 8, 2); // 入り口安全帯
    fillRect(g, 10, 2, 2, 10, 1);
    fillRect(g, 10, 16, 2, 9, 1);
    fillRect(g, 18, 6, 2, 15, 1);
    fillRect(g, 25, 2, 2, 9, 1);
    fillRect(g, 25, 15, 2, 10, 1);
    // 街道の帯
    fillRect(g, 12, 11, 15, 4, 3);
    // ボス広場（東側）
    fillRect(g, 28, 8, 6, 9, 4);
    return g;
  }

  function buildGolgiMap() {
    const g = createGrid(0, 1);
    // ゴルジ体の層状回廊 + 北西にシャペロンの神殿
    fillRect(g, 2, 2, 11, 10, 4); // シャペロンの神殿
    fillRect(g, 13, 1, 1, 6, 1);
    fillRect(g, 13, 10, 1, 6, 1);
    fillRect(g, 6, 16, 12, 2, 1);
    fillRect(g, 20, 5, 2, 12, 1);
    fillRect(g, 15, 18, 12, 5, 3);
    // ボス祭壇（北東）
    fillRect(g, 26, 4, 8, 8, 4);
    return g;
  }

  function buildActiveSiteMap() {
    const g = createGrid(0, 1);
    // 活性中心の深淵：対称な触媒柱と最奥のラスボス座
    fillRect(g, 2, 10, 6, 6, 2);
    fillRect(g, 10, 4, 2, 5, 1);
    fillRect(g, 10, 17, 2, 5, 1);
    fillRect(g, 17, 7, 2, 4, 1);
    fillRect(g, 17, 15, 2, 4, 1);
    fillRect(g, 12, 10, 14, 6, 3);
    // ラスボス活性中心
    fillRect(g, 26, 7, 8, 12, 4);
    return g;
  }

  /** エリア定義 */
  const AREAS = {
    CYTOPLASM: {
      id: 'CYTOPLASM',
      chapter: 1,
      name: '第1章：細胞質の村 ＆ フィールド',
      tier: 'pmol帯',
      palette: {
        floor: '#081b26',
        floorAccent: '#0c2735',
        safe: '#0a2931',
        wall: '#12414f',
        wallTop: '#2dd4bf',
        altar: '#1b1d36',
        decor: '#0e3640',
      },
      grid: buildCytoplasmMap(),
      safeZone: { x0: 1, y0: 1, x1: 15, y1: 21 },
      npcs: [
        {
          id: 'ribosome_elder',
          name: 'リボソーム長老',
          role: 'アミノ酸合成の導き手',
          x: 8.5 * TILE,
          y: 9.5 * TILE,
          color: '#00f5d4',
          icon: 'R',
          onInteract: 'elder',
        },
        {
          id: 'atp_spirit',
          name: 'ATPの精霊',
          role: '全回復＆エネルギー解説',
          x: 5.5 * TILE,
          y: 12.5 * TILE,
          color: '#38bdf8',
          icon: '⚡',
          onInteract: 'atp_heal',
        },
        {
          id: 'helix_bro',
          name: 'ヘリックス兄貴',
          role: 'αヘリックス伝道師 / クエスト',
          x: 11.5 * TILE,
          y: 6.5 * TILE,
          color: '#34d399',
          icon: 'α',
          onInteract: 'helix_bro',
        },
        {
          id: 'sheet_sis',
          name: 'シート姉さん',
          role: 'βシート＆変性対策の先生',
          x: 11.5 * TILE,
          y: 14.5 * TILE,
          color: '#a78bfa',
          icon: 'β',
          onInteract: 'sheet_sis',
        },
        {
          id: 'glu_mother',
          name: 'グルタミン酸の母',
          role: 'サブクエスト依頼人',
          x: 4.5 * TILE,
          y: 6.5 * TILE,
          color: '#f472b6',
          icon: 'G',
          onInteract: 'glu_mother',
        },
        {
          id: 'lost_glu_npc',
          name: '迷子のグルタミン酸',
          role: 'はぐれたアミノ酸',
          x: 29.5 * TILE,
          y: 21.5 * TILE,
          color: '#f9a8d4',
          icon: '!',
          onInteract: 'lost_glu',
        },
      ],
      objects: [
        {
          id: 'obj_ch1_membrane',
          name: '細胞膜のすき間',
          x: 18.5 * TILE,
          y: 4.5 * TILE,
          color: '#38bdf8',
          atoms: { C: 4, H: 6, O: 3, N: 3, S: 1 },
          item: 'ATP_CAPSULE',
          text: '細胞膜のすき間から流れ込んだ原子（C×4, H×6, O×3, N×3, S×1）とATPカプセルを見つけた！',
        },
        {
          id: 'obj_ch1_shelf',
          name: '小胞の収納棚',
          x: 4.5 * TILE,
          y: 17.5 * TILE,
          color: '#fbbf24',
          atoms: { C: 3, H: 4, O: 2, N: 2, S: 2 },
          item: 'BUFFER_SOLUTION',
          text: '村の小胞の棚から備蓄原子（C×3, H×4, O×2, N×2, S×2）と安定化バッファーを手に入れた！',
        },
        {
          id: 'obj_ch1_crystal',
          name: '硫黄の結晶だまり',
          x: 20.5 * TILE,
          y: 22.5 * TILE,
          color: '#facc15',
          atoms: { C: 2, H: 2, O: 1, N: 1, S: 3 },
          text: 'きらめく硫黄結晶から S×3 と基礎原子を採取した！',
        },
      ],
      bossTrigger: {
        bossId: 'BOSS_CH1',
        x: 30.5 * TILE,
        y: 7.5 * TILE,
        radius: 30,
      },
      portals: [
        {
          x: 34.2 * TILE,
          y: 12.5 * TILE,
          targetArea: 'ROUGH_ER',
          targetX: 4.5 * TILE,
          targetY: 12.5 * TILE,
          requiredFlag: 'ch1_cleared',
          label: '第2章：粗面小胞体の街道 ▶',
          lockedMsg: '膜チャネルは閉じている！北東のボス『巨大ミスフォールド体』を倒すと開くぞ。',
        },
      ],
      mobTemplates: [
        {
          name: 'フリーラジカル', level: 2, exp: 22, isRadical: true,
          color: '#fb7185', hp: 70, atk: 15, speed: 60,
          drops: { C: 2, H: 2, O: 2, N: 1, S: 0 },
          spawnRect: { x0: 17, y0: 4, x1: 24, y1: 14 },
        },
        {
          name: '悪玉オリゴペプチド', level: 8, exp: 38, isRadical: false,
          color: '#f59e0b', hp: 140, atk: 24, speed: 54,
          drops: { C: 2, H: 3, O: 1, N: 2, S: 1 },
          spawnRect: { x0: 19, y0: 13, x1: 30, y1: 23 },
        },
        {
          name: '変性ミセル群', level: 14, exp: 56, isRadical: true,
          color: '#f43f5e', hp: 230, atk: 34, speed: 62,
          drops: { C: 3, H: 3, O: 2, N: 2, S: 1 },
          spawnRect: { x0: 25, y0: 10, x1: 33, y1: 21 },
        },
      ],
      mobCount: 9,
    },

    ROUGH_ER: {
      id: 'ROUGH_ER',
      chapter: 2,
      name: '第2章：粗面小胞体の街道',
      tier: 'nmol帯',
      palette: {
        floor: '#171226',
        floorAccent: '#221a38',
        safe: '#1b1d36',
        wall: '#3d2a5c',
        wallTop: '#f59e0b',
        altar: '#3b151e',
        decor: '#2b1e44',
      },
      grid: buildRoughERMap(),
      safeZone: { x0: 1, y0: 8, x1: 9, y1: 18 },
      npcs: [
        {
          id: 'er_guide',
          name: '小胞体ガイド分子',
          role: '二次構造＆熱変性ガイド',
          x: 5.5 * TILE,
          y: 10.5 * TILE,
          color: '#fbbf24',
          icon: 'E',
          onInteract: 'er_guide',
        },
        {
          id: 'atp_spirit_er',
          name: 'ATPの精霊（街道出張）',
          role: 'HP・ATP全回復',
          x: 5.5 * TILE,
          y: 15.5 * TILE,
          color: '#38bdf8',
          icon: '⚡',
          onInteract: 'atp_heal',
        },
      ],
      objects: [
        {
          id: 'obj_ch2_reagent',
          name: '小胞体の試薬棚',
          x: 14.5 * TILE,
          y: 4.5 * TILE,
          color: '#38bdf8',
          atoms: { C: 6, H: 8, O: 5, N: 5, S: 3 },
          questItem: 'coenzyme_shard',
          text: '小胞体の試薬棚から原子セットとレア素材『補酵素の欠片』を発見した！',
        },
        {
          id: 'obj_ch2_buffer',
          name: '耐熱バッファー箱',
          x: 22.5 * TILE,
          y: 21.5 * TILE,
          color: '#34d399',
          atoms: { C: 5, H: 6, O: 4, N: 4, S: 2 },
          item: 'BUFFER_SOLUTION',
          text: '耐熱バッファー箱から安定化バッファーと原子を回収した！',
        },
        {
          id: 'obj_ch2_calcium',
          name: '小胞体カルシウム貯蔵庫',
          x: 14.5 * TILE,
          y: 21.5 * TILE,
          color: '#60a5fa',
          atoms: { C: 4, H: 4, O: 4, N: 3, S: 1 },
          coenzyme: 'CA_ION',
          text: '小胞体のカルシウム貯蔵庫から金属イオン補酵素『カルシウムイオン（Ca²⁺）』を入手した！EFハンドと組み合わせると自動防御バリアを展開できるぞ！',
        },
      ],
      bossTrigger: {
        bossId: 'BOSS_CH2',
        x: 31.0 * TILE,
        y: 12.5 * TILE,
        radius: 32,
      },
      portals: [
        {
          x: 1.8 * TILE,
          y: 12.5 * TILE,
          targetArea: 'CYTOPLASM',
          targetX: 32.5 * TILE,
          targetY: 12.5 * TILE,
          requiredFlag: null,
          label: '◀ 第1章：細胞質へ戻る',
        },
        {
          x: 34.2 * TILE,
          y: 12.5 * TILE,
          targetArea: 'GOLGI',
          targetX: 4.5 * TILE,
          targetY: 20.5 * TILE,
          requiredFlag: 'ch2_cleared',
          label: '第3章：ゴルジ体の試練場 ▶',
          lockedMsg: '輸送小胞ゲートは熱波で封鎖中！『熱波スライム』を倒すと開通するぞ。',
        },
      ],
      mobTemplates: [
        {
          name: '過酸化ラジカル', level: 20, exp: 78, isRadical: true,
          color: '#fb923c', hp: 1800, atk: 240, speed: 70,
          drops: { C: 3, H: 4, O: 3, N: 2, S: 1 },
          spawnRect: { x0: 12, y0: 3, x1: 18, y1: 12 },
        },
        {
          name: '未成熟ペプチド塊', level: 28, exp: 105, isRadical: false,
          color: '#f43f5e', hp: 2900, atk: 340, speed: 62,
          drops: { C: 4, H: 4, O: 2, N: 3, S: 2 },
          spawnRect: { x0: 13, y0: 14, x1: 24, y1: 23 },
        },
        {
          name: '高温サーモ・ラジカル', level: 36, exp: 140, isRadical: true,
          color: '#fbbf24', hp: 4400, atk: 460, speed: 74,
          drops: { C: 5, H: 5, O: 3, N: 3, S: 2 },
          spawnRect: { x0: 20, y0: 4, x1: 24, y1: 14 },
        },
      ],
      mobCount: 9,
    },

    GOLGI: {
      id: 'GOLGI',
      chapter: 3,
      name: '第3章：ゴルジ体の試練場',
      tier: 'μmol帯',
      palette: {
        floor: '#081b1e',
        floorAccent: '#0d2c30',
        safe: '#0f2f2b',
        wall: '#165258',
        wallTop: '#10b981',
        altar: '#1b263b',
        decor: '#123e42',
      },
      grid: buildGolgiMap(),
      safeZone: { x0: 1, y0: 1, x1: 13, y1: 12 },
      npcs: [
        {
          id: 'chaperone_master',
          name: 'シャペロン師匠',
          role: 'フォールディング解放＆補酵素クエスト',
          x: 7.5 * TILE,
          y: 6.5 * TILE,
          color: '#fbbf24',
          icon: '✦',
          onInteract: 'chaperone_master',
        },
        {
          id: 'atp_spirit_golgi',
          name: 'ATPの精霊（神殿）',
          role: 'HP・ATP全回復',
          x: 4.5 * TILE,
          y: 9.5 * TILE,
          color: '#38bdf8',
          icon: '⚡',
          onInteract: 'atp_heal',
        },
      ],
      objects: [
        {
          id: 'obj_ch3_reagent',
          name: 'ゴルジ体の糖鎖試薬庫',
          x: 16.5 * TILE,
          y: 20.5 * TILE,
          color: '#a78bfa',
          atoms: { C: 8, H: 10, O: 7, N: 6, S: 4 },
          questItem: 'coenzyme_shard',
          text: '糖鎖試薬庫から大量の原子とレア素材『補酵素の欠片』を発見した！',
        },
        {
          id: 'obj_ch3_catalyst',
          name: '精製触媒ケース',
          x: 29.5 * TILE,
          y: 21.5 * TILE,
          color: '#fbbf24',
          atoms: { C: 6, H: 6, O: 4, N: 6, S: 3 },
          item: 'CATALYST_BOOST',
          text: '精製触媒ケースから『触媒オーバードライブ』と原子を入手した！',
        },
        {
          id: 'obj_ch3_magnesium',
          name: 'マグネシウム結晶槽',
          x: 15.5 * TILE,
          y: 4.5 * TILE,
          color: '#34d399',
          atoms: { C: 6, H: 8, O: 5, N: 5, S: 3 },
          coenzyme: 'MG_ION',
          text: '結晶槽から制限酵素の必須金属イオン『マグネシウムイオン（Mg²⁺）』を入手した！PD-E-X-Kモチーフと組み合わせれば伝説の制限酵素 EcoRI / BamHI が完成する！',
        },
      ],
      bossTrigger: {
        bossId: 'BOSS_CH3',
        x: 30.0 * TILE,
        y: 8.0 * TILE,
        radius: 34,
      },
      portals: [
        {
          x: 1.8 * TILE,
          y: 20.5 * TILE,
          targetArea: 'ROUGH_ER',
          targetX: 32.5 * TILE,
          targetY: 12.5 * TILE,
          requiredFlag: null,
          label: '◀ 第2章：粗面小胞体へ戻る',
        },
        {
          x: 34.2 * TILE,
          y: 18.5 * TILE,
          targetArea: 'ACTIVE_SITE',
          targetX: 4.5 * TILE,
          targetY: 12.5 * TILE,
          requiredFlag: 'ch3_cleared',
          label: '第4章：活性中心の深淵 ▶',
          lockedMsg: '深淵への核膜孔は封印されている！北東の『分解酵素プロテアーゼ』を倒そう。',
        },
      ],
      mobTemplates: [
        {
          name: '酸性プロトン塊', level: 46, exp: 180, isRadical: false,
          color: '#c084fc', hp: 1150000, atk: 125000, speed: 78,
          drops: { C: 5, H: 6, O: 4, N: 4, S: 2 },
          spawnRect: { x0: 14, y0: 4, x1: 20, y1: 15 },
        },
        {
          name: '糖鎖ミュータント', level: 56, exp: 230, isRadical: false,
          color: '#ec4899', hp: 1500000, atk: 160000, speed: 70,
          drops: { C: 6, H: 6, O: 5, N: 5, S: 3 },
          spawnRect: { x0: 22, y0: 13, x1: 32, y1: 23 },
        },
        {
          name: '切断エキソ酵素', level: 65, exp: 290, isRadical: true,
          color: '#a855f7', hp: 1950000, atk: 205000, speed: 82,
          drops: { C: 7, H: 8, O: 5, N: 6, S: 3 },
          spawnRect: { x0: 22, y0: 5, x1: 26, y1: 16 },
        },
      ],
      mobCount: 9,
    },

    ACTIVE_SITE: {
      id: 'ACTIVE_SITE',
      chapter: 4,
      name: '第4章：活性中心の深淵',
      tier: 'mmol帯',
      palette: {
        floor: '#0d0717',
        floorAccent: '#180d29',
        safe: '#141230',
        wall: '#371b58',
        wallTop: '#00f5d4',
        altar: '#2c0b1e',
        decor: '#21133c',
      },
      grid: buildActiveSiteMap(),
      safeZone: { x0: 1, y0: 9, x1: 9, y1: 17 },
      npcs: [
        {
          id: 'holo_sage',
          name: 'ホロ酵素の賢者',
          role: '補酵素装備＆ラスボス指南',
          x: 5.5 * TILE,
          y: 11.2 * TILE,
          color: '#00f5d4',
          icon: 'Ω',
          onInteract: 'holo_sage',
        },
        {
          id: 'atp_spirit_abyss',
          name: 'ATPの精霊（深淵）',
          role: '最終決戦前・全回復',
          x: 5.5 * TILE,
          y: 14.8 * TILE,
          color: '#38bdf8',
          icon: '⚡',
          onInteract: 'atp_heal',
        },
      ],
      objects: [
        {
          id: 'obj_ch4_zinc',
          name: '古代の亜鉛鉱脈',
          x: 15.5 * TILE,
          y: 3.5 * TILE,
          color: '#a78bfa',
          atoms: { C: 10, H: 10, O: 8, N: 8, S: 5 },
          coenzyme: 'ZINC_ION',
          text: '深淵の鉱脈から伝説の金属イオン補酵素『亜鉛イオン（Zn²⁺）』を発見した！メニューの「補酵素装備」から装着できる！',
        },
        {
          id: 'obj_ch4_final_kit',
          name: '最終決戦用バッファー庫',
          x: 15.5 * TILE,
          y: 22.5 * TILE,
          color: '#34d399',
          atoms: { C: 10, H: 12, O: 8, N: 8, S: 4 },
          item: 'BUFFER_SOLUTION',
          text: '最終決戦用キット（安定化バッファー＋大量原子）を確保した！',
        },
      ],
      bossTrigger: {
        bossId: 'BOSS_CH4',
        x: 30.5 * TILE,
        y: 12.5 * TILE,
        radius: 38,
      },
      portals: [
        {
          x: 1.8 * TILE,
          y: 12.5 * TILE,
          targetArea: 'GOLGI',
          targetX: 32.5 * TILE,
          targetY: 18.5 * TILE,
          requiredFlag: null,
          label: '◀ 第3章：ゴルジ体へ戻る',
        },
      ],
      mobTemplates: [
        {
          name: '重金属イオン塊', level: 74, exp: 360, isRadical: true,
          color: '#f43f5e', hp: 1150000000, atk: 120000000, speed: 82,
          drops: { C: 8, H: 8, O: 6, N: 6, S: 4 },
          spawnRect: { x0: 12, y0: 4, x1: 22, y1: 11 },
        },
        {
          name: '競合インヒビター群', level: 84, exp: 450, isRadical: false,
          color: '#fb7185', hp: 1550000000, atk: 155000000, speed: 78,
          drops: { C: 8, H: 10, O: 6, N: 8, S: 5 },
          spawnRect: { x0: 12, y0: 15, x1: 23, y1: 22 },
        },
        {
          name: '深淵アルカロイド', level: 94, exp: 580, isRadical: true,
          color: '#e11d48', hp: 2100000000, atk: 205000000, speed: 86,
          drops: { C: 10, H: 10, O: 8, N: 8, S: 5 },
          spawnRect: { x0: 20, y0: 8, x1: 26, y1: 18 },
        },
      ],
      mobCount: 9,
    },
  };

  function isTileBlocked(area, px, py) {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return true;
    return area.grid[ty][tx] === 1;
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
    AREAS,
    isTileBlocked,
    isInSafeZone,
  };
})(window);
