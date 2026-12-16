/**
 * PyMOL風 疑似3D タンパク質リボンモデル & ボス・ベクターレンダラー
 *
 * 特徴:
 * - 真の3D座標変換 + カメラ投影 + Zソート（ペインターズアルゴリズム）
 * - 表裏の法線シェーディングを持つ帯状 αヘリックス（明るい表／暗い裏）
 * - 厚みと立体矢印ヘッドを持つ平行・逆平行 βシート（GFPではβバレル構造）
 * - ベジェ／スプライン曲線による滑らかなチューブ状ループ領域（ターン・ランダムコイル）
 * - 活性ポケット内部に埋め込まれる補酵素・金属イオンのスティック＆ボール分子表示
 * - ステータス画面での3D回転プレビュー＆フィールド上での進行度連動リアル描画
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  // 3D 指向性ライト（左上前方から照射）
  const LIGHT = normalize3({ x: -0.42, y: -0.58, z: 0.7 });

  function normalize3(v) {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  }

  function sub3(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  }

  function add3(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
  }

  function scale3(v, s) {
    return { x: v.x * s, y: v.y * s, z: v.z * s };
  }

  function cross3(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x,
    };
  }

  function dot3(a, b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
  }

  function rotate3D(p, rotX, rotY, rotZ = 0) {
    // Y軸回転
    const cy = Math.cos(rotY);
    const sy = Math.sin(rotY);
    let x = p.x * cy + p.z * sy;
    let z = -p.x * sy + p.z * cy;
    let y = p.y;

    // X軸回転
    const cx = Math.cos(rotX);
    const sx = Math.sin(rotX);
    const y2 = y * cx - z * sx;
    const z2 = y * sx + z * cx;
    y = y2;
    z = z2;

    if (rotZ !== 0) {
      const cz = Math.cos(rotZ);
      const sz = Math.sin(rotZ);
      const x3 = x * cz - y * sz;
      const y3 = x * sz + y * cz;
      x = x3;
      y = y3;
    }

    return { x, y, z };
  }

  function project3D(p, cx, cy, scale, fov = 320) {
    const depth = fov / Math.max(90, fov - p.z);
    return {
      x: cx + p.x * scale * depth,
      y: cy + p.y * scale * depth,
      z: p.z,
      s: depth * scale,
    };
  }

  /** HEX色を明度調整した rgb(...) に変換 */
  function shadeHex(hex, factor) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) * factor)));
    const b = Math.max(0, Math.min(255, Math.round((num & 255) * factor)));
    return `rgb(${r},${g},${b})`;
  }

  /** 3D 帯状 αヘリックスをプリミティブ配列に追加（表・裏シェーディング付き） */
  function pushAlphaHelix3D(prims, start, end, radius, turns, bandHalfW, frontHex, backHex, steps, rotX, rotY) {
    const axis = sub3(end, start);
    const len = Math.hypot(axis.x, axis.y, axis.z) || 1;
    const u = scale3(axis, 1 / len);
    const ref = Math.abs(u.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const v = normalize3(cross3(u, ref));
    const w = normalize3(cross3(u, v));

    const ringPts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = t * turns * Math.PI * 2;
      const center = add3(start, scale3(u, t * len));
      const radial = add3(scale3(v, Math.cos(ang)), scale3(w, Math.sin(ang)));
      const pos = add3(center, scale3(radial, radius));
      const pTop = add3(pos, scale3(u, -bandHalfW));
      const pBot = add3(pos, scale3(u, bandHalfW));
      ringPts.push({
        top: rotate3D(pTop, rotX, rotY),
        bot: rotate3D(pBot, rotX, rotY),
        nrm: rotate3D(radial, rotX, rotY),
      });
    }

    for (let i = 0; i < steps; i++) {
      const a = ringPts[i];
      const b = ringPts[i + 1];
      const avgZ = (a.top.z + a.bot.z + b.top.z + b.bot.z) * 0.25;
      const nAvg = normalize3({
        x: (a.nrm.x + b.nrm.x) * 0.5,
        y: (a.nrm.y + b.nrm.y) * 0.5,
        z: (a.nrm.z + b.nrm.z) * 0.5,
      });

      const isFront = nAvg.z >= 0;
      const lightDot = Math.max(0, dot3(isFront ? nAvg : scale3(nAvg, -1), LIGHT));
      const fill = isFront
        ? shadeHex(frontHex, 0.72 + lightDot * 0.58)
        : shadeHex(backHex, 0.34 + lightDot * 0.28);

      prims.push({
        kind: 'quad',
        z: avgZ,
        pts: [a.top, b.top, b.bot, a.bot],
        fill,
        stroke: isFront ? 'rgba(255,255,255,0.22)' : 'rgba(2,10,16,0.55)',
        lineWidth: 0.75,
      });
    }

    return {
      startPt: start,
      endPt: end,
    };
  }

  /** 3D 厚み＋矢印ヘッド付き βシートストランドをプリミティブ配列に追加 */
  function pushBetaStrand3D(prims, start, end, normalHint, halfWidth, thickness, colorHex, steps, rotX, rotY) {
    const axis = sub3(end, start);
    const len = Math.hypot(axis.x, axis.y, axis.z) || 1;
    const u = scale3(axis, 1 / len);
    const n = normalize3(normalHint);
    const side = normalize3(cross3(u, n));
    const trueN = normalize3(cross3(side, u));

    const bodyEndT = 0.72;
    const samplePts = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * bodyEndT;
      // βシート特有の緩やかなプリーツ（波打ち）
      const pleat = Math.sin(t * Math.PI * 3) * 2.2;
      const c = add3(add3(start, scale3(u, t * len)), scale3(trueN, pleat));
      const lTop = add3(add3(c, scale3(side, -halfWidth)), scale3(trueN, thickness * 0.5));
      const rTop = add3(add3(c, scale3(side, halfWidth)), scale3(trueN, thickness * 0.5));
      const lBot = add3(add3(c, scale3(side, -halfWidth)), scale3(trueN, -thickness * 0.5));
      const rBot = add3(add3(c, scale3(side, halfWidth)), scale3(trueN, -thickness * 0.5));
      samplePts.push({
        lTop: rotate3D(lTop, rotX, rotY),
        rTop: rotate3D(rTop, rotX, rotY),
        lBot: rotate3D(lBot, rotX, rotY),
        rBot: rotate3D(rBot, rotX, rotY),
        nRot: rotate3D(trueN, rotX, rotY),
      });
    }

    for (let i = 0; i < steps; i++) {
      const a = samplePts[i];
      const b = samplePts[i + 1];
      const isFront = a.nRot.z >= 0;
      const ld = Math.max(0, dot3(isFront ? a.nRot : scale3(a.nRot, -1), LIGHT));
      const topFill = shadeHex(colorHex, 0.68 + ld * 0.52);
      const sideFill = shadeHex(colorHex, 0.36);

      // 側面（厚み表現）
      prims.push({
        kind: 'quad',
        z: (a.rTop.z + b.rTop.z + b.rBot.z + a.rBot.z) * 0.25 - 0.5,
        pts: [a.rTop, b.rTop, b.rBot, a.rBot],
        fill: sideFill,
        stroke: 'rgba(2,10,16,0.45)',
        lineWidth: 0.6,
      });
      // 上面リボン
      prims.push({
        kind: 'quad',
        z: (a.lTop.z + b.lTop.z + b.rTop.z + a.rTop.z) * 0.25,
        pts: [a.lTop, b.lTop, b.rTop, a.rTop],
        fill: topFill,
        stroke: 'rgba(255,255,255,0.28)',
        lineWidth: 0.8,
      });
    }

    // 立体矢印ヘッド（先端）
    const baseC = add3(start, scale3(u, bodyEndT * len));
    const tipC = end;
    const wingW = halfWidth * 1.95;
    const hLeft = rotate3D(add3(add3(baseC, scale3(side, -wingW)), scale3(trueN, thickness * 0.5)), rotX, rotY);
    const hRight = rotate3D(add3(add3(baseC, scale3(side, wingW)), scale3(trueN, thickness * 0.5)), rotX, rotY);
    const hTip = rotate3D(add3(tipC, scale3(trueN, thickness * 0.5)), rotX, rotY);
    const hLeftB = rotate3D(add3(add3(baseC, scale3(side, -wingW)), scale3(trueN, -thickness * 0.5)), rotX, rotY);
    const hRightB = rotate3D(add3(add3(baseC, scale3(side, wingW)), scale3(trueN, -thickness * 0.5)), rotX, rotY);
    const hTipB = rotate3D(add3(tipC, scale3(trueN, -thickness * 0.5)), rotX, rotY);

    prims.push({
      kind: 'poly',
      z: (hLeftB.z + hRightB.z + hTipB.z) / 3 - 0.8,
      pts: [hLeftB, hRightB, hTipB],
      fill: shadeHex(colorHex, 0.35),
      stroke: 'rgba(2,10,16,0.5)',
      lineWidth: 0.7,
    });
    prims.push({
      kind: 'poly',
      z: (hLeft.z + hRight.z + hTip.z) / 3,
      pts: [hLeft, hRight, hTip],
      fill: shadeHex(colorHex, 1.18),
      stroke: 'rgba(255,255,255,0.55)',
      lineWidth: 1.0,
    });
  }

  /** 滑らかな3次ベジェ曲線によるチューブ状ループ（ターン・ランダムコイル） */
  function pushBezierTube3D(prims, p0, p1, p2, p3, tubeRadius, colorHex, steps, rotX, rotY) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
      const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
      const z = mt * mt * mt * p0.z + 3 * mt * mt * t * p1.z + 3 * mt * t * t * p2.z + t * t * t * p3.z;
      pts.push(rotate3D({ x, y, z }, rotX, rotY));
    }
    for (let i = 0; i < steps; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const avgZ = (a.z + b.z) * 0.5;
      const depthShade = 0.62 + Math.max(-0.25, Math.min(0.42, avgZ / 90));
      prims.push({
        kind: 'tube',
        z: avgZ,
        a,
        b,
        radius: tubeRadius,
        color: shadeHex(colorHex, depthShade),
        highlight: shadeHex(colorHex, Math.min(1.5, depthShade + 0.4)),
      });
    }
  }

  /** 3D 球体（原子・金属イオン）とスティック（共有・配位結合棒）を追加 */
  function pushBall3D(prims, pos, radius, colorHex, label, rotX, rotY, glow = false) {
    const rPos = rotate3D(pos, rotX, rotY);
    prims.push({
      kind: 'ball',
      z: rPos.z,
      pos: rPos,
      radius,
      color: colorHex,
      label: label || '',
      glow,
    });
  }

  function pushStick3D(prims, a, b, width, colorHex, rotX, rotY) {
    const ra = rotate3D(a, rotX, rotY);
    const rb = rotate3D(b, rotX, rotY);
    prims.push({
      kind: 'stick',
      z: (ra.z + rb.z) * 0.5,
      a: ra,
      b: rb,
      width,
      color: colorHex,
    });
  }

  /**
   * 活性ポケット内部に装備中の補酵素・金属イオンをスティック＆ボールモデルで埋め込み描画
   */
  function pushPocketLigands(prims, equippedIds, rotX, rotY, compact = false) {
    if (!equippedIds || equippedIds.length === 0) return;
    const s = compact ? 0.68 : 1.0;

    equippedIds.forEach((coId, slotIdx) => {
      const off = slotIdx === 0 ? { x: 0, y: 0, z: 4 } : { x: 14 * s, y: -10 * s, z: -8 };

      if (coId === 'HEME_IRON') {
        // ポルフィリン環（4つのN配位子＋外周C骨格）＋中央に赤い Fe2+
        const ringR = 14 * s;
        const inner = [];
        const outer = [];
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + Math.PI / 4;
          const nPt = { x: off.x + Math.cos(ang) * ringR * 0.58, y: off.y + Math.sin(ang) * ringR * 0.58, z: off.z };
          const cPt = { x: off.x + Math.cos(ang) * ringR, y: off.y + Math.sin(ang) * ringR, z: off.z + (k % 2 === 0 ? 2 : -2) };
          inner.push(nPt);
          outer.push(cPt);
          pushStick3D(prims, off, nPt, 2.0 * s, '#fda4af', rotX, rotY);
          pushStick3D(prims, nPt, cPt, 2.2 * s, '#e2e8f0', rotX, rotY);
          pushBall3D(prims, nPt, 2.8 * s, '#818cf8', '', rotX, rotY);
          pushBall3D(prims, cPt, 2.5 * s, '#cbd5e1', '', rotX, rotY);
        }
        for (let k = 0; k < 4; k++) {
          pushStick3D(prims, outer[k], outer[(k + 1) % 4], 2.0 * s, '#f43f5e', rotX, rotY);
        }
        pushBall3D(prims, off, 5.4 * s, '#fb7185', compact ? '' : 'Fe', rotX, rotY, true);
      } else if (coId === 'NAD_PLUS') {
        // ジヌクレオチド（2つのリングをピロリン酸スティックで連結）
        const p1 = { x: off.x - 10 * s, y: off.y - 3 * s, z: off.z + 2 };
        const p2 = { x: off.x + 10 * s, y: off.y + 3 * s, z: off.z - 2 };
        const mid = { x: off.x, y: off.y, z: off.z };
        pushStick3D(prims, p1, mid, 2.5 * s, '#38bdf8', rotX, rotY);
        pushStick3D(prims, mid, p2, 2.5 * s, '#38bdf8', rotX, rotY);
        pushBall3D(prims, mid, 3.6 * s, '#fb923c', '', rotX, rotY); // リン酸
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const b = ((k + 1) / 6) * Math.PI * 2;
          const r = 6.5 * s;
          pushStick3D(
            prims,
            { x: p1.x + Math.cos(a) * r, y: p1.y + Math.sin(a) * r, z: p1.z },
            { x: p1.x + Math.cos(b) * r, y: p1.y + Math.sin(b) * r, z: p1.z },
            1.8 * s,
            '#7dd3fc',
            rotX,
            rotY
          );
        }
        pushBall3D(prims, p1, 3.8 * s, '#38bdf8', '', rotX, rotY, true);
        pushBall3D(prims, p2, 4.2 * s, '#00f5d4', compact ? '' : 'NAD', rotX, rotY, true);
      } else if (coId === 'FAD') {
        // 三環性イソアロキサジン骨格（ゴールド）
        const cL = { x: off.x - 9 * s, y: off.y, z: off.z };
        const cM = { x: off.x, y: off.y, z: off.z };
        const cR = { x: off.x + 9 * s, y: off.y, z: off.z };
        pushStick3D(prims, cL, cM, 3.0 * s, '#fbbf24', rotX, rotY);
        pushStick3D(prims, cM, cR, 3.0 * s, '#fbbf24', rotX, rotY);
        pushBall3D(prims, cL, 3.8 * s, '#fde047', '', rotX, rotY);
        pushBall3D(prims, cM, 4.6 * s, '#fbbf24', compact ? '' : 'FAD', rotX, rotY, true);
        pushBall3D(prims, cR, 3.8 * s, '#f59e0b', '', rotX, rotY);
      } else if (coId === 'ZINC_ION') {
        // 四面体配位 Zn2+
        const arms = [
          { x: 9 * s, y: 9 * s, z: 7 * s },
          { x: -9 * s, y: 9 * s, z: -7 * s },
          { x: 9 * s, y: -9 * s, z: -7 * s },
          { x: -9 * s, y: -9 * s, z: 7 * s },
        ];
        for (const a of arms) {
          const tip = add3(off, a);
          pushStick3D(prims, off, tip, 1.9 * s, '#c4b5fd', rotX, rotY);
          pushBall3D(prims, tip, 2.5 * s, '#facc15', '', rotX, rotY);
        }
        pushBall3D(prims, off, 5.2 * s, '#a78bfa', compact ? '' : 'Zn', rotX, rotY, true);
      } else if (coId === 'MG_ION') {
        // 六配位 Mg2+ 触媒イオン（制限酵素コア）
        const dirs = [
          { x: 10 * s, y: 0, z: 0 },
          { x: -10 * s, y: 0, z: 0 },
          { x: 0, y: 10 * s, z: 0 },
          { x: 0, y: -10 * s, z: 0 },
          { x: 0, y: 0, z: 10 * s },
          { x: 0, y: 0, z: -10 * s },
        ];
        for (const d of dirs) {
          const tip = add3(off, d);
          pushStick3D(prims, off, tip, 1.8 * s, '#6ee7b7', rotX, rotY);
          pushBall3D(prims, tip, 2.2 * s, '#fb7185', '', rotX, rotY);
        }
        pushBall3D(prims, off, 5.2 * s, '#34d399', compact ? '' : 'Mg', rotX, rotY, true);
      } else if (coId === 'CA_ION') {
        // EFハンド配位 Ca2+
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2;
          const tip = { x: off.x + Math.cos(ang) * 10 * s, y: off.y + Math.sin(ang) * 10 * s, z: off.z + (k % 2 ? 4 : -4) * s };
          pushStick3D(prims, off, tip, 1.8 * s, '#93c5fd', rotX, rotY);
          pushBall3D(prims, tip, 2.4 * s, '#f472b6', '', rotX, rotY);
        }
        pushBall3D(prims, off, 5.0 * s, '#60a5fa', compact ? '' : 'Ca', rotX, rotY, true);
      }
    });
  }

  /** Zソート済みプリミティブ配列を Canvas 2D へ一括描画 */
  function flushPrimitives(ctx, prims, cx, cy, scale) {
    prims.sort((a, b) => a.z - b.z);

    for (const pr of prims) {
      if (pr.kind === 'quad' || pr.kind === 'poly') {
        const pts2 = pr.pts.map((p) => project3D(p, cx, cy, scale));
        ctx.fillStyle = pr.fill;
        ctx.beginPath();
        ctx.moveTo(pts2[0].x, pts2[0].y);
        for (let i = 1; i < pts2.length; i++) ctx.lineTo(pts2[i].x, pts2[i].y);
        ctx.closePath();
        ctx.fill();
        if (pr.stroke) {
          ctx.strokeStyle = pr.stroke;
          ctx.lineWidth = pr.lineWidth || 0.7;
          ctx.stroke();
        }
      } else if (pr.kind === 'tube') {
        const pa = project3D(pr.a, cx, cy, scale);
        const pb = project3D(pr.b, cx, cy, scale);
        const lw = Math.max(1.4, pr.radius * (pa.s + pb.s));
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(2, 10, 16, 0.55)';
        ctx.lineWidth = lw + 1.4;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();

        ctx.strokeStyle = pr.color;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();

        ctx.strokeStyle = pr.highlight;
        ctx.lineWidth = Math.max(0.8, lw * 0.32);
        ctx.beginPath();
        ctx.moveTo(pa.x - 0.6, pa.y - 0.6);
        ctx.lineTo(pb.x - 0.6, pb.y - 0.6);
        ctx.stroke();
      } else if (pr.kind === 'stick') {
        const pa = project3D(pr.a, cx, cy, scale);
        const pb = project3D(pr.b, cx, cy, scale);
        ctx.lineCap = 'round';
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = Math.max(1.2, pr.width * ((pa.s + pb.s) * 0.5));
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      } else if (pr.kind === 'ball') {
        const p2 = project3D(pr.pos, cx, cy, scale);
        const r = Math.max(1.8, pr.radius * p2.s);
        ctx.save();
        if (pr.glow) {
          ctx.shadowColor = pr.color;
          ctx.shadowBlur = 12;
        }
        const g = ctx.createRadialGradient(p2.x - r * 0.32, p2.y - r * 0.32, r * 0.1, p2.x, p2.y, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.38, pr.color);
        g.addColorStop(1, shadeHex(pr.color, 0.28));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p2.x, p2.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (pr.label && r >= 5) {
          ctx.fillStyle = '#031318';
          ctx.font = `bold ${Math.max(7, Math.round(r * 0.82))}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pr.label, p2.x, p2.y + 0.5);
        }
      }
    }
  }

  /**
   * プレイヤーの現在の進化段階・達成済みレシピに応じた本格3Dタンパク質構造を構築・描画
   */
  function drawPyMolProtein(ctx, cx, cy, player, time, scale, rotX, rotY, compact = false) {
    const { AMINO_ACIDS } = AA.DATA;
    const prims = [];
    const len = player.chain.length;
    const sec = player.secondaryStructure || 'NONE';
    const recipes = player.completedRecipes || [];
    const equipped = player.equippedCoenzymes || [];
    const detailSteps = compact ? 10 : 20;

    // 特殊完成タンパク質チェック（Tier 3）
    const isGFP = recipes.includes('GFP');
    const isMyoglobin = recipes.includes('MYOGLOBIN');
    const isRestriction = recipes.includes('ECORI') || recipes.includes('BAMHI_HINDIII');

    // 水素結合の断裂度（0 = 無傷, 1 = 完全断裂）
    const maxH = AA.DATA.computeMaxHBonds ? AA.DATA.computeMaxHBonds(player) : 20;
    const curH = Number.isFinite(player.hBonds) ? Math.max(0, Math.min(maxH, player.hBonds)) : maxH;
    const hDamage = maxH > 0 ? Math.max(0, 1 - curH / maxH) : 0;

    if (player.folded && isGFP) {
      // 【GFP：緑色蛍光タンパク質】11本βバレル円筒＋内部発色団（Ser-Tyr-Gly）
      const strands = compact ? 8 : 11;
      const barrelR = 26;
      for (let i = 0; i < strands; i++) {
        const ang = (i / strands) * Math.PI * 2;
        const flip = i % 2 === 0 ? 1 : -1;
        const sPt = { x: Math.cos(ang) * barrelR, y: -26 * flip, z: Math.sin(ang) * barrelR };
        const ePt = { x: Math.cos(ang + 0.16) * barrelR, y: 26 * flip, z: Math.sin(ang + 0.16) * barrelR };
        const nHint = { x: Math.cos(ang), y: 0, z: Math.sin(ang) };
        pushBetaStrand3D(prims, sPt, ePt, nHint, 3.6, 1.5, i % 2 === 0 ? '#22c55e' : '#4ade80', compact ? 4 : 6, rotX, rotY);

        // バレル端のループ接続チューブ
        const nextAng = ((i + 1) / strands) * Math.PI * 2;
        const nextStart = { x: Math.cos(nextAng) * barrelR, y: 26 * flip, z: Math.sin(nextAng) * barrelR };
        const midLoop = { x: Math.cos(ang + 0.3) * (barrelR + 6), y: 34 * flip, z: Math.sin(ang + 0.3) * (barrelR + 6) };
        pushBezierTube3D(prims, ePt, midLoop, midLoop, nextStart, 1.4, '#86efac', 4, rotX, rotY);
      }
      // 中心の緑色蛍光発色団（Ser-Tyr-Gly）
      pushAlphaHelix3D(prims, { x: 0, y: -20, z: 0 }, { x: 0, y: 20, z: 0 }, 5.5, 2.2, 2.2, '#86efac', '#14532d', detailSteps, rotX, rotY);
      pushBall3D(prims, { x: 0, y: 0, z: 0 }, 7.5, '#4ade80', compact ? '' : 'GFP', rotX, rotY, true);
      pushPocketLigands(prims, equipped, rotX, rotY, compact);
    } else if (player.folded && isMyoglobin) {
      // 【ミオグロビン】8本αヘリックス（A〜H）がヘム鉄ポケットを包み込む球状立体構造
      const helices = [
        [{ x: -34, y: -20, z: 14 }, { x: -16, y: 22, z: 22 }, '#00f5d4', '#065f46'],
        [{ x: -14, y: 24, z: 20 }, { x: 18, y: 26, z: 8 }, '#38bdf8', '#0c4a6e'],
        [{ x: 20, y: 24, z: 6 }, { x: 34, y: -14, z: 14 }, '#34d399', '#064e3b'],
        [{ x: 32, y: -18, z: 12 }, { x: 8, y: -32, z: -8 }, '#2dd4bf', '#134e4a'],
        [{ x: 6, y: -30, z: -12 }, { x: -24, y: -22, z: -20 }, '#a78bfa', '#3b0764'],
        [{ x: -26, y: -18, z: -18 }, { x: -32, y: 16, z: -10 }, '#60a5fa', '#1e3a8a'],
        [{ x: -26, y: 18, z: -14 }, { x: 14, y: 16, z: -24 }, '#f472b6', '#701a75'],
        [{ x: 18, y: 14, z: -22 }, { x: 28, y: -18, z: -16 }, '#fbbf24', '#78350f'],
      ];
      for (let i = 0; i < helices.length; i++) {
        const [sPt, ePt, fCol, bCol] = helices[i];
        pushAlphaHelix3D(prims, sPt, ePt, 6.2, 2.4, 2.4, fCol, bCol, detailSteps, rotX, rotY);
        if (i < helices.length - 1) {
          const nextS = helices[i + 1][0];
          const mid = scale3(add3(ePt, nextS), 0.56);
          pushBezierTube3D(prims, ePt, mid, mid, nextS, 1.5, '#94a3b8', 5, rotX, rotY);
        }
      }
      pushPocketLigands(prims, equipped.length ? equipped : ['HEME_IRON'], rotX, rotY, compact);
    } else if (player.folded) {
      // 【一般フォールディング三次構造 / 制限酵素二量体クレフト】αヘリックス＋βシート＋滑らかチューブの球状タンパク質
      const hColor1 = isRestriction ? '#f59e0b' : '#00f5d4';
      const hColor2 = isRestriction ? '#38bdf8' : '#34d399';
      const bColor = isRestriction ? '#a78bfa' : '#60a5fa';

      // 外殻 αヘリックス群（残基数に応じて最大5本まで緻密化）
      const helixCount = Math.min(5, Math.max(3, Math.floor(len / 2)));
      const helixDefs = [
        [{ x: -32, y: -18, z: 16 }, { x: -16, y: 24, z: 18 }, hColor1, '#083344'],
        [{ x: 20, y: -24, z: 14 }, { x: 32, y: 18, z: 10 }, hColor2, '#064e3b'],
        [{ x: -20, y: -26, z: -18 }, { x: 22, y: -20, z: -16 }, '#38bdf8', '#0c4a6e'],
        [{ x: -24, y: 22, z: -16 }, { x: 20, y: 24, z: -14 }, '#f472b6', '#701a75'],
        [{ x: 30, y: -6, z: -18 }, { x: 10, y: 26, z: 16 }, '#fbbf24', '#78350f'],
      ];

      // 中央コアの平行・逆平行 βシート（3本ストランド）
      const sheetDefs = [
        [{ x: -14, y: -20, z: -6 }, { x: -14, y: 18, z: -6 }],
        [{ x: 0, y: 18, z: -9 }, { x: 0, y: -20, z: -9 }],
        [{ x: 14, y: -20, z: -6 }, { x: 14, y: 18, z: -6 }],
      ];
      for (let i = 0; i < sheetDefs.length; i++) {
        pushBetaStrand3D(prims, sheetDefs[i][0], sheetDefs[i][1], { x: 0, y: 0, z: 1 }, 4.2, 1.7, bColor, compact ? 4 : 6, rotX, rotY);
        if (i < sheetDefs.length - 1) {
          const endA = sheetDefs[i][1];
          const startB = sheetDefs[i + 1][0];
          const bend = { x: (endA.x + startB.x) * 0.5, y: endA.y * 1.35, z: -10 };
          pushBezierTube3D(prims, endA, bend, bend, startB, 1.5, '#cbd5e1', 5, rotX, rotY);
        }
      }

      for (let i = 0; i < helixCount; i++) {
        const [sPt, ePt, fCol, bCol] = helixDefs[i];
        pushAlphaHelix3D(prims, sPt, ePt, 6.4, 2.5, 2.5, fCol, bCol, detailSteps, rotX, rotY);
        const anchor = sheetDefs[i % sheetDefs.length][i % 2];
        const ctrl = scale3(add3(ePt, anchor), 0.6);
        pushBezierTube3D(prims, ePt, ctrl, ctrl, anchor, 1.5, '#99f6e4', 5, rotX, rotY);
      }

      // システインを含む場合、黄金のジスルフィド結合（S-S）を立体架橋
      if (player.chain.includes('Cys')) {
        pushStick3D(prims, { x: -20, y: -8, z: 12 }, { x: -8, y: 6, z: -4 }, 2.2, '#facc15', rotX, rotY);
        pushStick3D(prims, { x: 22, y: 4, z: 8 }, { x: 10, y: -8, z: -6 }, 2.2, '#facc15', rotX, rotY);
      }

      // 活性ポケット内の補酵素スティック＆ボール
      pushPocketLigands(prims, equipped, rotX, rotY, compact);
    } else if (sec !== 'NONE') {
      // 【二次構造獲得済み（フォールディング前）】αヘリックス帯 / βシート矢印 / 複合ドメイン
      if (sec === 'ALPHA_HELIX') {
        const turns = Math.min(5.2, 1.8 + len * 0.38);
        pushAlphaHelix3D(prims, { x: -36, y: -8, z: 0 }, { x: 36, y: 8, z: 0 }, 11, turns, 3.4, '#00f5d4', '#065f46', compact ? 16 : 30, rotX, rotY);
      } else if (sec === 'BETA_SHEET') {
        const count = Math.min(4, Math.max(2, Math.floor(len / 2)));
        for (let i = 0; i < count; i++) {
          const zOff = (i - (count - 1) / 2) * 14;
          const flip = i % 2 === 0 ? 1 : -1;
          const sPt = { x: -30 * flip, y: (i - 1) * 5, z: zOff };
          const ePt = { x: 30 * flip, y: (i - 1) * 5, z: zOff };
          pushBetaStrand3D(prims, sPt, ePt, { x: 0, y: 1, z: 0.2 }, 5.0, 2.0, i % 2 === 0 ? '#a78bfa' : '#38bdf8', compact ? 5 : 8, rotX, rotY);
          if (i < count - 1) {
            const nextS = { x: 30 * flip, y: i * 5, z: zOff + 14 };
            const bend = { x: 42 * flip, y: (i - 0.5) * 5, z: zOff + 7 };
            pushBezierTube3D(prims, ePt, bend, bend, nextS, 1.6, '#cbd5e1', 5, rotX, rotY);
          }
        }
      } else {
        // MIXED_DOMAIN (α + β)
        const hEnd = { x: -10, y: 16, z: 12 };
        pushAlphaHelix3D(prims, { x: -36, y: -16, z: 10 }, hEnd, 8.5, 2.8, 2.8, '#00f5d4', '#065f46', detailSteps, rotX, rotY);
        const bStart1 = { x: 6, y: -18, z: -6 };
        const bEnd1 = { x: 6, y: 18, z: -6 };
        const bStart2 = { x: 24, y: 18, z: -8 };
        const bEnd2 = { x: 24, y: -18, z: -8 };
        pushBezierTube3D(prims, hEnd, { x: -2, y: 6, z: 4 }, { x: 0, y: -16, z: 0 }, bStart1, 1.6, '#99f6e4', 6, rotX, rotY);
        pushBetaStrand3D(prims, bStart1, bEnd1, { x: 0, y: 0, z: 1 }, 5.0, 2.0, '#a78bfa', compact ? 4 : 6, rotX, rotY);
        pushBezierTube3D(prims, bEnd1, { x: 15, y: 28, z: -7 }, { x: 15, y: 28, z: -7 }, bStart2, 1.6, '#cbd5e1', 5, rotX, rotY);
        pushBetaStrand3D(prims, bStart2, bEnd2, { x: 0, y: 0, z: 1 }, 5.0, 2.0, '#38bdf8', compact ? 4 : 6, rotX, rotY);
      }
      pushPocketLigands(prims, equipped, rotX, rotY, compact);
    } else if (len === 1) {
      // 【残基数 1：メチオニン単体】3D ボール＆スティック分子表現
      const aa = AMINO_ACIDS[player.chain[0]] || AMINO_ACIDS.Met;
      const center = { x: 0, y: 0, z: 0 };
      const groups = [
        { pos: { x: -16, y: -8, z: 6 }, col: '#818cf8', r: 5.5, lbl: compact ? '' : 'N' },
        { pos: { x: 16, y: -6, z: -6 }, col: '#fb7185', r: 5.5, lbl: compact ? '' : 'O' },
        { pos: { x: 0, y: 17, z: 8 }, col: '#facc15', r: 5.8, lbl: compact ? '' : 'S' },
        { pos: { x: 4, y: -15, z: 10 }, col: '#7dd3fc', r: 4.0, lbl: '' },
      ];
      for (const gr of groups) {
        pushStick3D(prims, center, gr.pos, 2.8, '#cbd5e1', rotX, rotY);
        pushBall3D(prims, gr.pos, gr.r, gr.col, gr.lbl, rotX, rotY);
      }
      pushBall3D(prims, center, 10.5, aa.color, compact ? 'Met' : 'Met', rotX, rotY, true);
    } else {
      // 【オリゴペプチド（残基数 2〜4）】滑らかな3Dチューブ＋カラフルな側鎖球体
      const pts = [];
      for (let i = 0; i < len; i++) {
        const u = len > 1 ? i / (len - 1) - 0.5 : 0;
        const px = u * Math.min(72, len * 18);
        const py = Math.sin(u * Math.PI * 2 + time * 2.2) * 14;
        const pz = Math.cos(u * Math.PI * 2 + time * 2.2) * 14;
        pts.push({ x: px, y: py, z: pz });
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const mid = scale3(add3(pts[i], pts[i + 1]), 0.5);
        pushBezierTube3D(prims, pts[i], mid, mid, pts[i + 1], 2.2, '#99f6e4', 4, rotX, rotY);
      }
      for (let i = 0; i < pts.length; i++) {
        const aa = AMINO_ACIDS[player.chain[i]] || AMINO_ACIDS.Met;
        pushBall3D(prims, pts[i], i === 0 ? 9.5 : 7.8, aa.color, compact ? '' : aa.code, rotX, rotY, i === 0);
      }
    }

    // 水素結合が断裂している場合、一部が解けてブラブラ揺れる変性ループを描画
    if (hDamage > 0.06) {
      const looseCount = Math.min(4, Math.max(1, Math.ceil(hDamage * 4)));
      const swayAmp = 8 + hDamage * 18;
      for (let k = 0; k < looseCount; k++) {
        const baseAng = (k / looseCount) * Math.PI * 2 + 0.5;
        const anchor = {
          x: Math.cos(baseAng) * 18,
          y: Math.sin(baseAng) * 14,
          z: (k % 2 === 0 ? 1 : -1) * 10,
        };
        const sway1 = Math.sin(time * 5.8 + k * 2.1) * swayAmp;
        const sway2 = Math.cos(time * 4.9 + k * 1.7) * swayAmp;
        const p1 = { x: anchor.x + Math.cos(baseAng) * 16 + sway1 * 0.5, y: anchor.y + 12 + sway2 * 0.4, z: anchor.z + 6 };
        const p2 = { x: anchor.x + Math.cos(baseAng) * 28 + sway1, y: anchor.y + 24 + sway2 * 0.6, z: anchor.z - 6 };
        const tip = { x: anchor.x + Math.cos(baseAng) * (32 + hDamage * 14) + sway1 * 1.25, y: anchor.y + 30 + sway2, z: anchor.z + sway1 * 0.3 };
        pushBezierTube3D(prims, anchor, p1, p2, tip, 1.85, '#fb7185', compact ? 4 : 6, rotX, rotY);
        pushBall3D(prims, tip, 3.2, '#fda4af', '', rotX, rotY, hDamage >= 0.5);
      }
    }

    flushPrimitives(ctx, prims, cx, cy, scale);
  }

  /**
   * フィールド用：追従尻尾物理の更新（未フォールディング時のしなやかな動き用）
   */
  function updateChainTrail(player, time) {
    const desiredCount = Math.max(1, player.chain.length);
    if (!player.trail) player.trail = [];
    while (player.trail.length < desiredCount) {
      const last = player.trail[player.trail.length - 1] || { x: player.x, y: player.y };
      player.trail.push({ x: last.x, y: last.y });
    }
    if (player.trail.length > desiredCount) {
      player.trail.length = desiredCount;
    }

    player.trail[0].x = player.x;
    player.trail[0].y = player.y;

    const segDist = 11.5;
    for (let i = 1; i < player.trail.length; i++) {
      const prev = player.trail[i - 1];
      const curr = player.trail[i];
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist > segDist) {
        curr.x = prev.x + (dx / dist) * segDist;
        curr.y = prev.y + (dy / dist) * segDist;
      }
      const wave = Math.sin(time * 5.2 - i * 0.85) * 0.55;
      curr.x += (-dy / dist) * wave * 0.35;
      curr.y += (dx / dist) * wave * 0.35;
    }
  }

  /**
   * フィールド上のプレイヤー描画
   * - 未進化（一次構造オリゴペプチド）は移動に合わせてしなやかに追従
   * - 二次構造・フォールディング・完成タンパク質ではリアルタイム3D立体リボンモデルを描画！
   */
  function drawFieldPlayer(ctx, player, time, attackState) {
    const { AMINO_ACIDS } = AA.DATA;
    const isGFP = (player.completedRecipes || []).includes('GFP');

    ctx.save();
    if (player.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0) {
      ctx.globalAlpha = 0.42;
    }
    if (player.invulnTimer > 1.1) {
      // リスポーン直後の無敵保護リング
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, 26 + Math.sin(time * 10) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // バイオ発光オーラ（GFP達成時は鮮烈な緑蛍光！）
    const auraR = player.folded ? 32 : 18 + Math.min(player.chain.length, 10) * 1.1;
    const auraGrad = ctx.createRadialGradient(player.x, player.y, 4, player.x, player.y, auraR);
    if (isGFP) {
      auraGrad.addColorStop(0, 'rgba(74, 222, 128, 0.52)');
      auraGrad.addColorStop(1, 'rgba(34, 197, 94, 0)');
    } else {
      auraGrad.addColorStop(0, player.folded ? 'rgba(0, 245, 212, 0.36)' : 'rgba(56, 189, 248, 0.25)');
      auraGrad.addColorStop(1, 'rgba(0, 245, 212, 0)');
    }
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(player.x, player.y, auraR, 0, Math.PI * 2);
    ctx.fill();

    // ゼルダ風リアルタイム攻撃アーク
    if (attackState && attackState.active) {
      drawWhipAttackArc(ctx, player, attackState, time, isGFP);
    }

    if (player.folded || player.secondaryStructure !== 'NONE') {
      // フィールド上でも本格的な疑似3D立体リボンモデルをリアルタイム回転描画！
      const rotX = 0.32 + Math.sin(time * 1.2) * 0.14;
      const rotY = player.facingAngle * 0.35 + time * 1.15;
      const sc = player.folded ? 0.62 : 0.56;
      drawPyMolProtein(ctx, player.x, player.y, player, time, sc, rotX, rotY, true);
    } else if (player.chain.length === 1) {
      drawPyMolProtein(ctx, player.x, player.y, player, time, 0.68, 0.25, time * 1.4, true);
    } else {
      // 一次構造オリゴペプチド：しなやかに波打つ3D風チューブ＋球体鎖
      const trail = player.trail && player.trail.length ? player.trail : [{ x: player.x, y: player.y }];
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.35)';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(trail[0].x, trail[0].y);
      for (let i = 1; i < trail.length; i++) ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();

      ctx.strokeStyle = '#99f6e4';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      for (let i = trail.length - 1; i >= 0; i--) {
        const pt = trail[i];
        const aa = AMINO_ACIDS[player.chain[i]] || AMINO_ACIDS.Met;
        const r = i === 0 ? 10.5 : Math.max(5.5, 8.8 - i * 0.35);
        const g = ctx.createRadialGradient(pt.x - r * 0.3, pt.y - r * 0.3, 1, pt.x, pt.y, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.4, aa.color);
        g.addColorStop(1, shadeHex(aa.color, 0.3));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 向いている方向の微細ポインタ
    const fx = player.x + Math.cos(player.facingAngle) * (player.folded ? 24 : 17);
    const fy = player.y + Math.sin(player.facingAngle) * (player.folded ? 24 : 17);
    ctx.fillStyle = isGFP ? '#4ade80' : '#00f5d4';
    ctx.beginPath();
    ctx.arc(fx, fy, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * ステータス画面・タイトル・ボス戦用の大型 3D 回転 PyMOL リボンモデル描画
   */
  function drawHeroPortrait(ctx, cx, cy, player, time, scale = 1.6) {
    const rotY = time * 0.72;
    const rotX = 0.28 + Math.sin(time * 0.48) * 0.22;
    drawPyMolProtein(ctx, cx, cy, player, time, scale, rotX, rotY, false);
  }

  /**
   * ゼルダ風・リボンムチ攻撃アーク
   */
  function drawWhipAttackArc(ctx, player, attackState, time, isGFP = false) {
    const progress = 1 - attackState.timer / attackState.duration;
    const halfArc = 1.15;
    const startAng = attackState.angle - halfArc;
    const currAng = startAng + progress * (halfArc * 2);
    const reach = attackState.reach;
    const primary = isGFP ? '#4ade80' : '#00f5d4';

    ctx.save();
    const grad = ctx.createRadialGradient(player.x, player.y, 12, player.x, player.y, reach);
    grad.addColorStop(0, 'rgba(0, 245, 212, 0.05)');
    grad.addColorStop(0.65, isGFP ? 'rgba(74, 222, 128, 0.4)' : 'rgba(0, 245, 212, 0.35)');
    grad.addColorStop(1, isGFP ? 'rgba(187, 247, 208, 0.85)' : 'rgba(167, 243, 208, 0.8)');

    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(8, Math.min(20, 7 + player.chain.length * 1.1));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(player.x, player.y, reach * 0.82, Math.max(startAng, currAng - 0.9), currAng);
    ctx.stroke();

    const tipX = player.x + Math.cos(currAng) * reach;
    const tipY = player.y + Math.sin(currAng) * reach;
    const midX = player.x + Math.cos(currAng - 0.22) * (reach * 0.55) + Math.sin(time * 40) * 4;
    const midY = player.y + Math.sin(currAng - 0.22) * (reach * 0.55);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.quadraticCurveTo(midX, midY, tipX, tipY);
    ctx.stroke();

    ctx.fillStyle = primary;
    ctx.shadowColor = primary;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * 雑魚敵の固有分子モデル描画（6タイプ：単色円・四角を完全廃止）
   * - ros         : 赤く明滅する酸素コア＋高速周回する紫/黄の不対電子スパーク
   * - proton      : トゲ状オーラ＋複数の正電荷（+）球体クラスター
   * - bad_peptide : 歪に折れ曲がった4残基ボール＆スティックがウネウネ蠢く
   * - heavy_metal : メタリック銀/鉛グラデーション球＋毒々しい紫の電子雲
   * - protease    : V字のハサミ活性ポケットが開閉するミニリボン構造
   * - lipid_mutant: 疎水尾と変性オーラを持つ大型突進ミュータント分子
   */
  function drawMobMolecule(ctx, mob, time) {
    const type = mob.visualType || 'ros';
    const flash = mob.hitFlash > 0;
    const isWinding = mob.aiState === 'windup';
    const pulse = isWinding ? 1 + Math.sin(time * 28) * 0.14 : 1;

    ctx.save();
    ctx.translate(mob.x, mob.y);
    ctx.scale(pulse, pulse);

    // 溜め中の警告オーラ（遠距離・突進の膨張発光）
    if (isWinding && (mob.aiType === 'ranged' || mob.aiType === 'charger')) {
      const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 26);
      aura.addColorStop(0, 'rgba(251, 113, 133, 0.55)');
      aura.addColorStop(1, 'rgba(251, 113, 133, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
    }

    if (type === 'nucleotide_base') {
      // 第2部：核酸塩基（プリン二環 A/G・ピリミジン一環 T/C/U）＋発光塩基コード
      const col = flash ? '#ffffff' : (mob.color || '#38bdf8');
      const isPurine = mob.ringType === 'purine';
      ctx.save();
      ctx.rotate(Math.sin(time * 2.5 + mob.x * 0.02) * 0.25);
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
      ctx.fillStyle = flash ? '#ffffff' : shadeHex(col, 0.32);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;

      // 主六員環（ピリミジン環）
      const hexR = 13;
      const hx = isPurine ? -4 : 0;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
        const px = hx + Math.cos(a) * hexR;
        const py = Math.sin(a) * hexR;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // プリン塩基(A/G)は隣接する五員環（イミダゾール環）を追加描画
      if (isPurine) {
        ctx.beginPath();
        const px0 = 9;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          const px = px0 + Math.cos(a) * 8.5;
          const py = Math.sin(a) * 8.5;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // 中央に塩基記号（A/T/G/C/U）
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mob.baseCode || 'N', isPurine ? -2 : 0, 1);
    } else if (type === 'ssdna_boss') {
      // Stage 9 リアルタイムボス『オリゴヌクレオチド鎖（一本鎖DNA）』
      const baseCols = ['#38bdf8', '#fb7185', '#34d399', '#fbbf24'];
      const baseLetters = ['A', 'T', 'G', 'C', 'G', 'A', 'C', 'T'];
      ctx.save();
      // 外周エネルギーオーラ
      const aura = ctx.createRadialGradient(0, 0, 12, 0, 0, 56);
      aura.addColorStop(0, flash ? 'rgba(255,255,255,0.85)' : 'rgba(0, 245, 212, 0.38)');
      aura.addColorStop(0.6, 'rgba(168, 85, 247, 0.22)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();

      // うねる糖-リン酸主鎖（S字リボン）
      ctx.lineCap = 'round';
      ctx.strokeStyle = flash ? '#ffffff' : '#00f5d4';
      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 16;
      ctx.lineWidth = 7;
      ctx.beginPath();
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const bx = -46 + t * 92;
        const by = Math.sin(time * 3.4 + i * 0.9) * 18;
        pts.push({ x: bx, y: by });
        if (i === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.stroke();

      // 各リン酸ノードから突き出すA/T/G/C塩基ペアの歯
      ctx.shadowBlur = 8;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const dir = i % 2 === 0 ? -1 : 1;
        const col = flash ? '#ffffff' : baseCols[i % baseCols.length];
        const tx = pt.x;
        const ty = pt.y + dir * 20;
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(tx, ty, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#04101e';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(baseLetters[i], tx, ty + 0.5);
      }
      ctx.restore();
    } else if (type === 'ros') {
      // 1. フリーラジカル（活性酸素種）：赤く明滅する酸素コア＋紫・黄の高速不対電子
      const coreGlow = 0.72 + Math.sin(time * 12 + mob.x) * 0.28;
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.rotate(time * 2.2);
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(Math.PI / 2);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const cg = ctx.createRadialGradient(-3, -3, 1, 0, 0, 11);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.35, flash ? '#ffffff' : '#fb7185');
      cg.addColorStop(1, flash ? '#ffe4e6' : '#7f1d1d');
      ctx.fillStyle = cg;
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 12 * coreGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();

      // 高速軌道周回する不対電子（紫・黄スパーク）
      for (let k = 0; k < 3; k++) {
        const ang = time * (5.8 + k * 1.4) + k * 2.1;
        const ex = Math.cos(ang) * 16;
        const ey = Math.sin(ang) * (k % 2 === 0 ? 11 : 15);
        const col = k % 2 === 0 ? '#fde047' : '#c084fc';
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 9;
        ctx.beginPath();
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'proton') {
      // 2. 酸性プロトン塊（H+ クラスター）：トゲ状オーラ＋複数の（+）球体結合
      ctx.save();
      ctx.strokeStyle = flash ? '#ffffff' : '#e879f9';
      ctx.fillStyle = 'rgba(168, 85, 247, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + time * 1.8;
        const r = i % 2 === 0 ? 20 : 12;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const offsets = [
        { x: -6, y: -5 },
        { x: 7, y: -4 },
        { x: 0, y: 7 },
        { x: 0, y: -1 },
      ];
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(offsets[0].x, offsets[0].y);
      ctx.lineTo(offsets[1].x, offsets[1].y);
      ctx.lineTo(offsets[2].x, offsets[2].y);
      ctx.closePath();
      ctx.stroke();

      for (const o of offsets) {
        const g = ctx.createRadialGradient(o.x - 2, o.y - 2, 1, o.x, o.y, 7);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.45, flash ? '#ffffff' : '#38bdf8');
        g.addColorStop(1, '#4c1d95');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(o.x, o.y, 6.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#041218';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', o.x, o.y + 0.5);
      }
    } else if (type === 'bad_peptide') {
      // 3. 悪玉オリゴペプチド：歪に折れ曲がった4残基ボール＆スティックがウネウネ蠢く
      const heading = Math.atan2(mob.vy || 0.1, mob.vx || 1);
      ctx.rotate(heading * 0.25);
      const nodes = [];
      for (let i = 0; i < 4; i++) {
        const t = i - 1.5;
        const nx = t * 9.5;
        const ny = Math.sin(time * 6.5 + i * 1.45) * 6.5 + (i % 2 === 0 ? -3 : 3);
        nodes.push({ x: nx, y: ny });
      }
      // スティック（歪んだ結合棒）
      ctx.strokeStyle = flash ? '#ffffff' : '#fed7aa';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(nodes[0].x, nodes[0].y);
      for (let i = 1; i < nodes.length; i++) ctx.lineTo(nodes[i].x, nodes[i].y);
      ctx.stroke();

      const cols = ['#f97316', '#ef4444', '#eab308', '#fb7185'];
      for (let i = 0; i < nodes.length; i++) {
        const p = nodes[i];
        const r = i === 0 ? 7.2 : 6.0;
        const g = ctx.createRadialGradient(p.x - 2, p.y - 2, 1, p.x, p.y, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.4, flash ? '#ffffff' : cols[i]);
        g.addColorStop(1, '#431407');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'heavy_metal') {
      // 4. 重金属イオン（Hg2+ / Pb2+）：メタリック銀・鉛球＋毒紫の電子雲
      for (let k = 0; k < 5; k++) {
        const a = time * 1.9 + (k / 5) * Math.PI * 2;
        const cx = Math.cos(a) * 12;
        const cy = Math.sin(a) * 11;
        const cloud = ctx.createRadialGradient(cx, cy, 1, cx, cy, 10);
        cloud.addColorStop(0, 'rgba(168, 85, 247, 0.58)');
        cloud.addColorStop(1, 'rgba(88, 28, 135, 0)');
        ctx.fillStyle = cloud;
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      const mg = ctx.createRadialGradient(-4.5, -5, 1.5, 0, 0, 13.5);
      mg.addColorStop(0, '#ffffff');
      mg.addColorStop(0.25, '#e2e8f0');
      mg.addColorStop(0.65, flash ? '#ffffff' : '#64748b');
      mg.addColorStop(1, '#0f172a');
      ctx.fillStyle = mg;
      ctx.shadowColor = '#a855f7';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 8.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Hg²⁺', 0, 0.5);
    } else if (type === 'protease') {
      // 5. プロテアーゼ断片：V字活性ポケット（ハサミ）がパクパク開閉するミニリボン
      const aim = mob.aimAngle != null ? mob.aimAngle : Math.atan2(mob.vy || 0, mob.vx || 1);
      ctx.rotate(aim);
      const jaw = 0.25 + Math.abs(Math.sin(time * (isWinding ? 14 : 6))) * 0.42;

      const pg = ctx.createRadialGradient(-3, -3, 2, 0, 0, 16);
      pg.addColorStop(0, '#f5d0fe');
      pg.addColorStop(0.45, flash ? '#ffffff' : '#a855f7');
      pg.addColorStop(1, '#3b0764');
      ctx.fillStyle = pg;
      ctx.shadowColor = '#c084fc';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 15.5, jaw, Math.PI * 2 - jaw);
      ctx.closePath();
      ctx.fill();

      // 活性刃のメタリックエッジ
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(jaw) * 16, Math.sin(jaw) * 16);
      ctx.lineTo(0, 0);
      ctx.lineTo(Math.cos(-jaw) * 16, Math.sin(-jaw) * 16);
      ctx.stroke();

      // ミニリボン帯装飾
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-2, 0, 9.5, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();
    } else {
      // 6. 突進型ミュータント（変性ミセル / 糖鎖変異体）：疎水尾が波打つ攻撃的分子体
      const aim = mob.aimAngle != null ? mob.aimAngle : Math.atan2(mob.vy || 0, mob.vx || 1);
      ctx.rotate(aim);
      // 疎水尾（後方に波打つ3本の鎖）
      ctx.strokeStyle = flash ? '#ffffff' : '#fbbf24';
      ctx.lineWidth = 2.2;
      for (let t = -1; t <= 1; t++) {
        ctx.beginPath();
        ctx.moveTo(-8, t * 5);
        ctx.quadraticCurveTo(-16, t * 8 + Math.sin(time * 10 + t) * 4, -22, t * 6);
        ctx.stroke();
      }
      // 先端の突撃ヘッド（糖鎖スパイク付き）
      const lg = ctx.createRadialGradient(2, -2, 2, 0, 0, 15);
      lg.addColorStop(0, '#ffffff');
      lg.addColorStop(0.4, flash ? '#ffffff' : mob.color || '#ec4899');
      lg.addColorStop(1, '#4c0519');
      ctx.fillStyle = lg;
      ctx.shadowColor = mob.color || '#ec4899';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(2, -13);
      ctx.lineTo(-12, -9);
      ctx.lineTo(-12, 9);
      ctx.lineTo(2, 13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * アニメーション付き巨大 3D リボン造形ボス描画（フィールド＆ボス戦共通・部位破壊対応）
   */
  function drawBossVector(ctx, cx, cy, boss, time, scale = 1.0, telegraphActive = false, hitFlash = 0, domainBroken = false) {
    ctx.save();
    const bobY = Math.sin(time * (domainBroken ? 5.2 : 2.4)) * (domainBroken ? 3 : 5) * scale;

    // 予兆（アンチアビリティ準備中）または部位破壊中のオーラリング
    if (domainBroken) {
      const pR = (42 + Math.sin(time * 12) * 6) * scale;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.arc(cx, cy + bobY, pR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
    } else if (telegraphActive) {
      const pulse = (56 + Math.sin(time * 10) * 8) * scale;
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(cx, cy + bobY, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    const prims = [];
    const rotY = time * (domainBroken ? 1.45 : 0.62);
    const rotX = 0.24 + Math.sin(time * 0.5) * 0.16;
    const fCol = hitFlash > 0 ? '#ffffff' : boss.color;
    const aCol = hitFlash > 0 ? '#ffffff' : boss.accentColor;
    const compact = scale < 1.0;
    const st = compact ? 10 : 18;

    if (domainBroken) {
      // 【部位破壊中】外殻リボンが破片として周囲に弾け飛び、無防備な活性中心コアが剥き出し！
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + time * 1.1;
        const dist = 42 + Math.sin(time * 6 + k) * 5;
        const pA = { x: Math.cos(ang) * dist, y: Math.sin(ang) * (dist * 0.75), z: Math.sin(ang * 2) * 20 };
        const pB = { x: pA.x + Math.cos(ang + 0.6) * 14, y: pA.y + Math.sin(ang + 0.6) * 14, z: pA.z + 8 };
        pushStick3D(prims, pA, pB, 3.2, '#64748b', rotX, rotY);
        pushBall3D(prims, pA, 4.2, fCol, '', rotX, rotY);
      }
      // 露出した活性中心コア（弱点2.5倍！）
      pushBall3D(prims, { x: 0, y: 0, z: 0 }, 22, '#fde047', compact ? '' : 'CORE', rotX, rotY, true);
      pushBall3D(prims, { x: 0, y: 0, z: 12 }, 11, '#00f5d4', '', rotX, rotY, true);
    } else if (boss.shape === 'misfold') {
      // 巨大ミスフォールド体：絡み合った3D変性リボン＋露出した疎水凝集コア
      pushAlphaHelix3D(prims, { x: -34, y: -18, z: 16 }, { x: 26, y: 22, z: -12 }, 8, 3.0, 3.0, fCol, '#4c0519', st, rotX, rotY);
      pushAlphaHelix3D(prims, { x: 28, y: -24, z: 14 }, { x: -24, y: 24, z: -16 }, 7.5, 2.8, 2.8, aCol, '#7f1d1d', st, rotX, rotY);
      pushBetaStrand3D(prims, { x: -26, y: 12, z: 18 }, { x: 28, y: -10, z: 18 }, { x: 0, y: 0, z: 1 }, 5.5, 2.2, '#f43f5e', compact ? 4 : 6, rotX, rotY);
      pushBezierTube3D(prims, { x: -34, y: -18, z: 16 }, { x: 0, y: -44, z: 0 }, { x: 40, y: 0, z: 10 }, { x: 26, y: 22, z: -12 }, 2.4, '#fda4af', 8, rotX, rotY);
      pushBall3D(prims, { x: 0, y: 0, z: 2 }, 15, fCol, '', rotX, rotY, true);
    } else if (boss.shape === 'thermal') {
      // 熱波スライム：80℃熱変性で解けつつ燃え上がる3D溶融リボン螺旋
      pushAlphaHelix3D(prims, { x: 0, y: -36, z: 0 }, { x: 0, y: 36, z: 0 }, 16, 3.6, 3.4, fCol, '#7c2d12', st + 4, rotX, rotY * 1.4);
      pushAlphaHelix3D(prims, { x: -34, y: 0, z: 12 }, { x: 34, y: 0, z: -12 }, 9, 2.6, 2.8, aCol, '#9a3412', st, rotX, -rotY);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + time * 1.5;
        pushBall3D(prims, { x: Math.cos(a) * 26, y: Math.sin(a) * 22, z: Math.sin(a * 2) * 14 }, 6.5, '#fde047', '', rotX, rotY, true);
      }
      pushBall3D(prims, { x: 0, y: 0, z: 0 }, 13, '#fb923c', '', rotX, rotY, true);
    } else if (boss.shape === 'protease') {
      // 分解酵素プロテアーゼ：2ドメイン立体リボンがハサミ状に噛み合う巨大酵素
      const jaw = Math.sin(time * 4.5) * 6;
      pushBetaStrand3D(prims, { x: -36, y: -22 - jaw, z: 10 }, { x: 32, y: -4, z: 10 }, { x: 0, y: 1, z: 0.4 }, 6.5, 2.4, fCol, compact ? 4 : 7, rotX, rotY);
      pushBetaStrand3D(prims, { x: -36, y: 22 + jaw, z: 10 }, { x: 32, y: 4, z: 10 }, { x: 0, y: -1, z: 0.4 }, 6.5, 2.4, aCol, compact ? 4 : 7, rotX, rotY);
      pushAlphaHelix3D(prims, { x: -34, y: -22, z: -14 }, { x: -34, y: 22, z: -14 }, 8.5, 2.6, 3.0, '#c084fc', '#3b0764', st, rotX, rotY);
      pushAlphaHelix3D(prims, { x: 16, y: -26, z: -12 }, { x: 16, y: 26, z: -12 }, 7.5, 2.6, 2.8, '#e879f9', '#4c1d95', st, rotX, rotY);
      pushBall3D(prims, { x: 8, y: 0, z: 8 }, 9, '#fde047', '', rotX, rotY, true);
    } else {
      // ラスボス：不可逆的阻害剤 Ω — 立体ケージ＆共有結合ロック複合体＋巨大毒リボン
      pushAlphaHelix3D(prims, { x: -38, y: -26, z: 18 }, { x: 38, y: -26, z: -18 }, 7.5, 3.0, 2.8, fCol, '#450a0a', st, rotX, rotY);
      pushAlphaHelix3D(prims, { x: -38, y: 26, z: -18 }, { x: 38, y: 26, z: 18 }, 7.5, 3.0, 2.8, fCol, '#450a0a', st, rotX, rotY);
      pushBetaStrand3D(prims, { x: -24, y: -32, z: 0 }, { x: -24, y: 32, z: 0 }, { x: 1, y: 0, z: 0 }, 5.5, 2.2, aCol, compact ? 4 : 6, rotX, rotY);
      pushBetaStrand3D(prims, { x: 24, y: 32, z: 0 }, { x: 24, y: -32, z: 0 }, { x: -1, y: 0, z: 0 }, 5.5, 2.2, aCol, compact ? 4 : 6, rotX, rotY);
      // 幾何学共有結合ロックケージ（8頂点スティック）
      const r = 20;
      const verts = [
        { x: -r, y: -r, z: -r }, { x: r, y: -r, z: -r }, { x: r, y: r, z: -r }, { x: -r, y: r, z: -r },
        { x: -r, y: -r, z: r },  { x: r, y: -r, z: r },  { x: r, y: r, z: r },  { x: -r, y: r, z: r },
      ];
      const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
      for (const [i, j] of edges) {
        pushStick3D(prims, verts[i], verts[j], 2.4, aCol, rotX * 1.4, -rotY * 1.2);
      }
      pushBall3D(prims, { x: 0, y: 0, z: 0 }, 14, fCol, compact ? '' : 'Ω', rotX, rotY, true);
    }

    flushPrimitives(ctx, prims, cx, cy + bobY, scale * 1.05);

    // 威圧感のある目（最前面）
    ctx.fillStyle = '#07090f';
    ctx.beginPath();
    ctx.arc(cx - 10 * scale, cy + bobY - 4 * scale, 4.6 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 10 * scale, cy + bobY - 4 * scale, 4.6 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = telegraphActive ? '#fde047' : '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 10 * scale, cy + bobY - 4 * scale, 2.0 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 10 * scale, cy + bobY - 4 * scale, 2.0 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  AA.RIBBON = {
    updateChainTrail,
    drawFieldPlayer,
    drawHeroPortrait,
    drawMobMolecule,
    drawBossVector,
  };
})(window);
