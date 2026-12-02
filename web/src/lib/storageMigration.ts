const PREFIX_MIGRATIONS: readonly (readonly [string, string])[] = [
  ["obsidian-ledger.", "ledger."],
  ["obsidian-ledger:", "trade-ledger:"],
  ["obsidian-ledger-", "trade-ledger-"],
];

/**
 * Copy legacy browser storage keys on first load if the target key is absent,
 * then remove the legacy key.
 */
export function migrateLegacyStorage(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key) keys.push(key);
    }
    for (const oldKey of keys) {
      const match = PREFIX_MIGRATIONS.find(([legacyPrefix]) => oldKey.startsWith(legacyPrefix));
      if (!match) continue;
      const [legacyPrefix, nextPrefix] = match;
      const newKey = `${nextPrefix}${oldKey.slice(legacyPrefix.length)}`;
      if (storage.getItem(newKey) === null) {
        const value = storage.getItem(oldKey);
        if (value !== null) {
          storage.setItem(newKey, value);
          storage.removeItem(oldKey);
        }
      }
    }
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
}
