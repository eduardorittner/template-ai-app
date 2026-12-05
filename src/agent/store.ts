/**
 * Chat persistence in the data folder, in a layout that git can merge:
 * chats/<id>/meta.json holds the title, model and sessions, and
 * chats/<id>/events.jsonl gets one line per event. Lines are only appended,
 * and .gitattributes merges the file as a union, so two machines that add to
 * the same chat do not conflict. An event that changes later is appended
 * again; on load the last complete copy of each id wins.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getConfig } from '../core/config';
import type { Chat, ChatEvent, ChatSummary } from './types';

type Meta = Omit<Chat, 'events' | 'updatedAt'>;

const cache = new Map<string, Chat>();
/** The last line written for each event id, so an unchanged event is not appended twice. */
const written = new Map<string, string>();
let loaded = false;

function chatsDir(): string | null {
  const config = getConfig();
  return config ? path.join(config.dataDir, 'chats') : null;
}

function chatDir(id: string): string {
  const dir = chatsDir();
  if (!dir) throw new Error('setup is not complete: there is no data folder');
  return path.join(dir, id);
}

/** Streaming events change many times a second; only their final copy goes to disk. */
function isFinal(ev: ChatEvent): boolean {
  return !('done' in ev) || ev.done;
}

function parseEvents(text: string): ChatEvent[] {
  const byId = new Map<string, ChatEvent>();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let ev: ChatEvent;
    try {
      ev = JSON.parse(line) as ChatEvent;
    } catch {
      continue;
    }
    if (!ev || typeof ev.id !== 'string') continue;
    const prev = byId.get(ev.id);
    // After a union merge an older copy can come last; never replace a final copy with a partial one.
    if (prev && isFinal(prev) && !isFinal(ev)) continue;
    byId.set(ev.id, ev);
  }
  return [...byId.values()].sort((a, b) => a.at - b.at);
}

function readChat(id: string): Chat | null {
  const dir = chatDir(id);
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')) as Meta;
    let events: ChatEvent[] = [];
    try {
      events = parseEvents(fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8'));
    } catch {
      // A chat with no events yet has no events file.
    }
    return {
      id,
      title: typeof meta.title === 'string' ? meta.title : 'New chat',
      createdAt: Number(meta.createdAt) || 0,
      updatedAt: Math.max(Number(meta.createdAt) || 0, events.at(-1)?.at ?? 0),
      sessions: meta.sessions && typeof meta.sessions === 'object' ? meta.sessions : {},
      model: typeof meta.model === 'string' ? meta.model : null,
      events,
    };
  } catch {
    // A chat folder without a readable meta.json is skipped; it stays on disk for manual recovery.
    return null;
  }
}

function ensureLoaded(): void {
  if (loaded) return;
  const dir = chatsDir();
  if (!dir) return;
  loaded = true;
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const chat = readChat(name);
    if (chat) cache.set(chat.id, chat);
  }
}

/** Drops the cache so the next read loads the folder again (after a sync pulled changes). */
export function reloadChats(): void {
  cache.clear();
  written.clear();
  loaded = false;
}

function writeMeta(chat: Chat): void {
  const dir = chatDir(chat.id);
  fs.mkdirSync(dir, { recursive: true });
  const meta: Meta = { id: chat.id, title: chat.title, createdAt: chat.createdAt, sessions: chat.sessions, model: chat.model };
  const file = path.join(dir, 'meta.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify(meta, null, 2) + '\n');
  fs.renameSync(file + '.tmp', file);
}

function appendLine(chatId: string, ev: ChatEvent): void {
  const line = JSON.stringify(ev);
  if (written.get(ev.id) === line) return;
  written.set(ev.id, line);
  const dir = chatDir(chatId);
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, 'events.jsonl'), line + '\n');
}

export function listChats(): ChatSummary[] {
  ensureLoaded();
  return [...cache.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, eventCount: c.events.length }));
}

export function getChat(id: string): Chat | null {
  ensureLoaded();
  return cache.get(id) ?? null;
}

export function createChat(title = 'New chat'): Chat {
  ensureLoaded();
  const now = Date.now();
  const chat: Chat = { id: randomUUID(), title, createdAt: now, updatedAt: now, sessions: {}, model: null, events: [] };
  cache.set(chat.id, chat);
  writeMeta(chat);
  return chat;
}

/** Writes the title, model and sessions of a chat. Events are written by appendEvent and updateEvent. */
export function saveChat(chat: Chat): void {
  ensureLoaded();
  cache.set(chat.id, chat);
  writeMeta(chat);
}

export const MAX_TITLE_LEN = 32;

/** Fallback title: the first few words of the message. */
export function clipTitle(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
  return (words.length > MAX_TITLE_LEN ? words.slice(0, MAX_TITLE_LEN - 1) + '…' : words) || 'New chat';
}

export function appendEvent(chatId: string, ev: ChatEvent): void {
  const chat = getChat(chatId);
  if (!chat) throw new Error(`unknown chat ${chatId}`);
  chat.events.push(ev);
  chat.updatedAt = Math.max(chat.updatedAt, ev.at);
  appendLine(chatId, ev);
  if (ev.type === 'user' && chat.title === 'New chat') {
    chat.title = clipTitle(ev.text);
    writeMeta(chat);
  }
}

export function updateEvent(chatId: string, ev: ChatEvent): void {
  const chat = getChat(chatId);
  if (!chat) throw new Error(`unknown chat ${chatId}`);
  const i = chat.events.findIndex((e) => e.id === ev.id);
  if (i === -1) chat.events.push(ev);
  else chat.events[i] = ev;
  if (isFinal(ev)) appendLine(chatId, ev);
}

export function latestChatId(): string | null {
  return listChats()[0]?.id ?? null;
}

export function deleteChat(id: string): boolean {
  ensureLoaded();
  const existed = cache.delete(id);
  fs.rmSync(chatDir(id), { recursive: true, force: true });
  return existed;
}
