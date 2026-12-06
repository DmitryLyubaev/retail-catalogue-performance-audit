import type { SpawnSyncOptions, SpawnSyncReturns } from 'node:child_process';

export function composeCommand(): [string, string[]];
/** Runs `docker <args>` (WSL fallback on Windows). */
export function docker(args: string[], opts?: SpawnSyncOptions): SpawnSyncReturns<string>;
/** Runs `docker compose <args>` (WSL fallback on Windows). */
export function compose(args: string[], opts?: SpawnSyncOptions): SpawnSyncReturns<string>;
