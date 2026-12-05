/**
 * Typed in-process event bus. The file watcher, the agent sessions and the
 * data sync emit here; the `/live` SSE route forwards events to every open
 * browser tab.
 */
import { EventEmitter } from 'node:events';
import type { ChatEvent } from '../agent/types';

export interface BusEvents {
  /** Files under public/ changed; browsers should reload. */
  'public:changed': { paths: string[] };
  /** A chat event was created (`phase: 'new'`) or an existing one changed (`phase: 'update'`). */
  'chat:event': { chatId: string; event: ChatEvent; phase: 'new' | 'update' };
  /** A chat got a new title. */
  'chat:title': { chatId: string };
  /** Busy state of a chat changed. `status` is a short human label. */
  'chat:status': { chatId: string; busy: boolean; status: string };
  /** Any agent turn started / all agent turns finished (used to defer dev restarts). */
  'agent:busy': Record<string, never>;
  'agent:idle': Record<string, never>;
  /** A sync pulled changes from another machine. Stores have reloaded; views render again. */
  'data:changed': Record<string, never>;
  /** The sync state changed (started, finished, failed). */
  'sync:status': Record<string, never>;
}

class TypedBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  on<K extends keyof BusEvents>(name: K, handler: (payload: BusEvents[K]) => void): () => void {
    this.emitter.on(name, handler);
    return () => this.emitter.off(name, handler);
  }

  emit<K extends keyof BusEvents>(name: K, payload: BusEvents[K]): void {
    this.emitter.emit(name, payload);
  }
}

export const bus = new TypedBus();
