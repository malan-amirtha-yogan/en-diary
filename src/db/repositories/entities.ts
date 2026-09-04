import { getDatabase } from '@/db/database';
import type { Category, EntityType } from '@/constants/categories';
import type { LocalDate } from '@/lib/date';
import { SPEND_FILTER } from '@/lib/expense';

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
    const inserted = await db.runAsync(
      `INSERT INTO entities (name, canonical_name, type, first_seen_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?)`,
      surface,
      canonical,
      type,
      seenAt,
      seenAt,
    );
    entityId = inserted.lastInsertRowId;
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

export type EntitySummary = {
  entity: EntityRecord;
  aliases: string[];
  events: number;
  entries: number;
  firstSeen: LocalDate | null;
  lastSeen: LocalDate | null;
  spend: number | null;
};

/**
 * Everything the entity page states above the fold, counted rather than
 * inferred. `firstSeen` is the earliest event date, not `entities.first_seen_at`
 * - the latter is when the row was created, which is when the entry happened
 * to be processed and says nothing about the writer's history.
 */
export async function getEntitySummary(id: number): Promise<EntitySummary | null> {
  const entity = await getEntity(id);
  if (!entity) return null;

  const db = await getDatabase();

  const row = await db.getFirstAsync<{
    events: number;
    entries: number;
    first_seen: string | null;
    last_seen: string | null;
    spend: number | null;
  }>(
    `SELECT COUNT(*) AS events,
            COUNT(DISTINCT e.entry_id) AS entries,
            MIN(e.event_date) AS first_seen,
            MAX(e.event_date) AS last_seen,
            SUM(CASE WHEN ${SPEND_FILTER} THEN e.amount END) AS spend
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE e.entity_id = ? AND en.status != 'deleted'`,
    id,
  );

  const aliases = await db.getAllAsync<{ alias: string }>(
    'SELECT alias FROM entity_aliases WHERE entity_id = ? ORDER BY alias',
    id,
  );

  return {
    entity,
    aliases: aliases.map((alias) => alias.alias),
    events: row?.events ?? 0,
    entries: row?.entries ?? 0,
    firstSeen: row?.first_seen ?? null,
    lastSeen: row?.last_seen ?? null,
    spend: row?.spend ?? null,
  };
}

export type EntityCategoryCount = { category: Category; count: number };

export async function countEntityCategories(id: number): Promise<EntityCategoryCount[]> {
  const db = await getDatabase();
  return db.getAllAsync<EntityCategoryCount>(
    `SELECT e.category, COUNT(*) AS count
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE e.entity_id = ? AND en.status != 'deleted'
     GROUP BY e.category
     ORDER BY count DESC`,
    id,
  );
}

export type EntityEvent = {
  id: number;
  entryId: number;
  entryDate: LocalDate;
  entryTitle: string | null;
  action: string;
  category: Category;
  amount: number | null;
  sourceText: string;
};

/** The entity's own history, newest first, each row a tap back to its entry. */
export async function listEntityEvents(id: number, limit = 100): Promise<EntityEvent[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: number;
    entry_id: number;
    entry_date: string;
    entry_title: string | null;
    action: string;
    category: Category;
    amount: number | null;
    source_text: string;
  }>(
    `SELECT e.id, e.entry_id, en.entry_date, en.title AS entry_title,
            e.action, e.category, e.amount, e.source_text
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE e.entity_id = ? AND en.status != 'deleted'
     ORDER BY e.event_date DESC, e.id DESC
     LIMIT ?`,
    id,
    limit,
  );
  return rows.map((row) => ({
    id: row.id,
    entryId: row.entry_id,
    entryDate: row.entry_date,
    entryTitle: row.entry_title,
    action: row.action,
    category: row.category,
    amount: row.amount,
    sourceText: row.source_text,
  }));
}

/** The entity index: everyone and everything the diary knows, most seen first. */
export async function listEntities(): Promise<
  { id: number; name: string; type: EntityType; count: number; lastSeen: LocalDate | null }[]
> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: number;
    name: string;
    type: EntityType;
    count: number;
    last_seen: string | null;
  }>(
    `SELECT en2.id, en2.name, en2.type, COUNT(e.id) AS count, MAX(e.event_date) AS last_seen
     FROM entities en2
     LEFT JOIN events e ON e.entity_id = en2.id
     LEFT JOIN entries en ON en.id = e.entry_id AND en.status != 'deleted'
     GROUP BY en2.id
     HAVING count > 0
     ORDER BY count DESC, en2.last_seen_at DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    count: row.count,
    lastSeen: row.last_seen,
  }));
}
