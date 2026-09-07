import { getDatabase } from '@/db/database';
import type { EntityType } from '@/constants/categories';

const LEADING_WORDS = /^(the|a|an|my|our|your|his|her|their|its)\s+/;

/**
 * The form entity resolution matches on. "my bike", "The Bike" and "bikes"
 * all reduce to "bike", which is what stops one bike becoming three entities
 * and silently splitting its history.
 */
export function canonicalize(name: string): string {
  let value = name.trim().toLowerCase().replace(/\s+/g, ' ');
  value = value.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  while (LEADING_WORDS.test(value)) {
    value = value.replace(LEADING_WORDS, '');
  }
  // Deliberately naive. "pigeons" -> "pigeon", but "Amma" and "glass" are
  // left alone. A wrong merge is worse than a missed one.
  if (value.length > 3 && value.endsWith('s') && !value.endsWith('ss')) {
    value = value.slice(0, -1);
  }
  return value;
}

/**
 * Returns the entity id for a surface form, creating one only when nothing
 * matches. Every surface form seen is recorded as an alias.
 *
 * Matching is on canonical_name ALONE, never on (canonical_name, type): the
 * model may type "bike" as `vehicle` one day and `object` the next, and
 * letting that create a second row would split the entity's history in half.
 * The first type recorded wins.
 */
export async function resolveEntity(
  name: string,
  type: EntityType,
  seenAt: string,
): Promise<number | null> {
  const surface = name.trim();
  const canonical = canonicalize(surface);
  if (canonical.length === 0) return null;

  const db = await getDatabase();

  const byAlias = await db.getFirstAsync<{ entity_id: number }>(
    'SELECT entity_id FROM entity_aliases WHERE alias = ?',
    surface.toLowerCase(),
  );
  const byCanonical =
    byAlias ??
    (await db.getFirstAsync<{ entity_id: number }>(
      'SELECT id AS entity_id FROM entities WHERE canonical_name = ?',
      canonical,
    ));

  let entityId: number;
  if (byCanonical) {
    entityId = byCanonical.entity_id;
    await db.runAsync('UPDATE entities SET last_seen_at = ? WHERE id = ?', seenAt, entityId);
  } else {
    // ON CONFLICT, because the look-up above and this insert are two awaits
    // with a gap between them. Two events in one entry naming the same new
    // person - "Amma made dinner", "gave Amma 500" - both found nothing and
    // both inserted, and the second hit UNIQUE (canonical_name, type) and
    // took the whole entry down to 'failed' with a constraint error. Reading
    // the id back rather than trusting lastInsertRowId: on the conflict
    // branch no row is inserted, so that would be the wrong row or none.
    const inserted = await db.getFirstAsync<{ id: number }>(
      `INSERT INTO entities (name, canonical_name, type, first_seen_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (canonical_name, type) DO UPDATE SET last_seen_at = excluded.last_seen_at
       RETURNING id`,
      surface,
      canonical,
      type,
      seenAt,
      seenAt,
    );
    if (!inserted) return null;
    entityId = inserted.id;
  }

  await db.runAsync(
    'INSERT OR IGNORE INTO entity_aliases (entity_id, alias) VALUES (?, ?)',
    entityId,
    surface.toLowerCase(),
  );

  return entityId;
}

export type EntityRecord = {
  id: number;
  name: string;
  canonicalName: string;
  type: EntityType;
};

export async function getEntity(id: number): Promise<EntityRecord | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    id: number;
    name: string;
    canonical_name: string;
    type: EntityType;
  }>('SELECT id, name, canonical_name, type FROM entities WHERE id = ?', id);
  return row
    ? { id: row.id, name: row.name, canonicalName: row.canonical_name, type: row.type }
    : null;
}

/**
 * Every name the parser is allowed to recognise, with the surface forms the
 * user has actually written. Tier 1 matches against this and nothing else -
 * a name that was never written cannot be resolved, which is the point.
 */
/**
 * Names for the Ask screen's suggestions, most recently written about first.
 * Suggestions are built from these rather than invented, so every one of them
 * is a question the diary can actually answer - offering "When did I last see
 * Priya?" to someone who has never written about a Priya is a dead end that
 * teaches the user the feature does not work.
 */
export async function listRecentEntities(
  limit = 12,
): Promise<{ name: string; type: EntityType }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ name: string; type: string }>(
    `SELECT e.name, e.type
     FROM entities e
     JOIN events ev ON ev.entity_id = e.id
     JOIN entries en ON en.id = ev.entry_id AND en.status != 'deleted'
     GROUP BY e.id
     ORDER BY e.last_seen_at DESC
     LIMIT ?`,
    limit,
  );
  return rows.map((row) => ({ name: row.name, type: row.type as EntityType }));
}

export async function listVocabularyEntities(): Promise<
  { id: number; name: string; aliases: string[] }[]
> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number; name: string; aliases: string | null }>(
    `SELECT e.id, e.name, GROUP_CONCAT(a.alias, CHAR(31)) AS aliases
     FROM entities e
     LEFT JOIN entity_aliases a ON a.entity_id = e.id
     GROUP BY e.id
     ORDER BY e.last_seen_at DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    aliases: row.aliases ? row.aliases.split(String.fromCharCode(31)) : [],
  }));
}
