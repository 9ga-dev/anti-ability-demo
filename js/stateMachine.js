/**
 * GameStateMachine — 明確な有限状態マシン (Finite State Machine)
 *
 * 管理する4状態:
 * - TITLE       : タイトル画面（ニューゲーム / つづきから / 操作説明）
 * - FIELD       : 2D見下ろしマップ探索・NPC会話・原子回収・リアルタイム雑魚戦
 * - BOSS_BATTLE : ボス・強敵専用のクラシックなターン制コマンドバトル
 * - MENU        : ステータス・リボソーム合成・構造進化・補酵素装備・クエスト・図鑑
 */
(function (global) {
  'use strict';

  const AA = (global.AntiAbility = global.AntiAbility || {});

  const STATES = Object.freeze({
    TITLE: 'TITLE',
    FIELD: 'FIELD',
    BOSS_BATTLE: 'BOSS_BATTLE',
    MENU: 'MENU',
  });

  /** 許可される状態遷移テーブル */
  const ALLOWED_TRANSITIONS = Object.freeze({
    [STATES.TITLE]: [STATES.FIELD],
    [STATES.FIELD]: [STATES.MENU, STATES.BOSS_BATTLE, STATES.TITLE],
    [STATES.MENU]: [STATES.FIELD, STATES.TITLE],
    [STATES.BOSS_BATTLE]: [STATES.FIELD, STATES.TITLE],
  });

  class GameStateMachine {
    /**
     * @param {Object} context ゲーム全体の共有コンテキスト
     */
    constructor(context) {
      this.context = context;
      this.handlers = new Map();
      this.currentName = null;
      this.currentState = null;
      this.previousName = null;
      this.transitionListeners = [];
      this.history = [];
    }

    /**
     * 状態ハンドラを登録します。
     * @param {string} name STATES のいずれか
     * @param {Object} stateImpl { enter, exit, update, render, handleKeyDown, handleKeyUp }
     */
    register(name, stateImpl) {
      if (!STATES[name]) {
        throw new Error(`未定義のゲーム状態です: ${name}`);
      }
      this.handlers.set(name, stateImpl);
    }

    /**
     * 状態遷移時のリスナーを登録します（HUD表示切替など）。
     */
    onTransition(listener) {
      this.transitionListeners.push(listener);
    }

    /**
     * 現在の状態名を返します。
     */
    getCurrentStateName() {
      return this.currentName;
    }

    /**
     * 指定状態へ安全に遷移します。
     * 許可されていない遷移はガードし、必ず exit() -> enter() の順序を保証します。
     */
    transition(nextName, payload = {}) {
      if (!this.handlers.has(nextName)) {
        throw new Error(`状態 "${nextName}" が登録されていません。`);
      }

      if (this.currentName !== null) {
        if (this.currentName === nextName) {
          return false;
        }
        const allowed = ALLOWED_TRANSITIONS[this.currentName] || [];
        if (!allowed.includes(nextName)) {
          console.warn(`[StateMachine] 不正な遷移をブロック: ${this.currentName} -> ${nextName}`);
          return false;
        }
      }

      const prevName = this.currentName;
      if (this.currentState && typeof this.currentState.exit === 'function') {
        this.currentState.exit(this.context, nextName);
      }

      this.previousName = prevName;
      this.currentName = nextName;
      this.currentState = this.handlers.get(nextName);
      this.history.push({ from: prevName, to: nextName, at: Date.now() });
      if (this.history.length > 30) {
        this.history.shift();
      }

      if (typeof this.currentState.enter === 'function') {
        this.currentState.enter(this.context, payload);
      }

      for (const listener of this.transitionListeners) {
        listener(nextName, prevName, payload);
      }

      return true;
    }

    update(dt) {
      if (this.currentState && typeof this.currentState.update === 'function') {
        this.currentState.update(this.context, dt);
      }
    }

    render(ctx, dt) {
      if (this.currentState && typeof this.currentState.render === 'function') {
        this.currentState.render(this.context, ctx, dt);
      }
    }

    handleKeyDown(event) {
      if (this.currentState && typeof this.currentState.handleKeyDown === 'function') {
        this.currentState.handleKeyDown(this.context, event);
      }
    }

    handleKeyUp(event) {
      if (this.currentState && typeof this.currentState.handleKeyUp === 'function') {
        this.currentState.handleKeyUp(this.context, event);
      }
    }
  }

  AA.STATES = STATES;
  AA.ALLOWED_TRANSITIONS = ALLOWED_TRANSITIONS;
  AA.GameStateMachine = GameStateMachine;
})(window);
