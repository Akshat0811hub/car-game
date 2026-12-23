import type { GameState } from '../types';

export type StateListener = (next: GameState, prev: GameState) => void;

export class StateMachine {
  private current: GameState = 'MENU';
  private readonly listeners = new Set<StateListener>();

  get state(): GameState {
    return this.current;
  }

  is(state: GameState): boolean {
    return this.current === state;
  }

  transition(next: GameState): void {
    if (this.current === next) return;
    const prev = this.current;
    this.current = next;
    for (const listener of this.listeners) {
      listener(next, prev);
    }
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
