import { readFile } from 'node:fs/promises';

export const MAX_RETRIES = 3; //@ variable MAX_RETRIES end

export type Listener = (event: QueueEvent) => void; //@ type Listener end

export interface QueueEvent { //@ interface QueueEvent
  kind: 'added' | 'removed'; //@ variable kind end optional
  id: string; //@ variable id end optional
  describe(): string; //@ function describe end optional
} //@end QueueEvent

export enum Mode { //@ enum Mode
  Idle, //@ variable Idle end optional
  Busy, //@ variable Busy end optional
} //@end Mode

export namespace Limits { //@ module Limits
  export const size = 10; //@ variable size end
} //@end Limits

export abstract class Queue<T> { //@ class Queue
  protected items: T[] = []; //@ variable items end
  static create = <U>(listener: Listener) => new MemoryQueue<U>(listener); //@ function create end

  constructor(private readonly listener: Listener) {} //@ function constructor end

  get length(): number { //@ function length
    return this.items.length;
  } //@end length

  push(item: T): void { //@ function push
    const before = this.items.length;
    this.items.push(item);
    if (before === 0) this.listener({ kind: 'added', id: String(item), describe: () => 'added' });
  } //@end push

  abstract drain(): Promise<T[]>; //@ function drain end
} //@end Queue

class MemoryQueue<T> extends Queue<T> { //@ class MemoryQueue
  async drain(): Promise<T[]> { //@ function drain
    const drained = this.items;
    this.items = [];
    return drained;
  } //@end drain
} //@end MemoryQueue

export async function loadQueue(path: string): Promise<string[]> { //@ function loadQueue
  const text = await readFile(path, 'utf8');
  const lines = text.split('\n');
  return lines.filter(Boolean);
} //@end loadQueue

export const nextPending = (pending: string[], paused: boolean) => { //@ function nextPending
  return paused ? null : pending[0] ?? null;
}; //@end nextPending

export function overloaded(value: string): string; //@ function overloaded end optional
export function overloaded(value: number): number; //@ function overloaded end optional
export function overloaded(value: string | number): string | number { //@ function overloaded
  return value;
} //@end overloaded

export default function (value: number) { //@ function default
  return value * 2;
} //@end default
