import { RunView, type EntityInfo, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';

/**
 * The source record of a journal entry, as a batch list shows it (bc-aidp-next-golive#452).
 *
 * Each entry carries its D25 origin pair: `LinkedEntity` (the entity's name, from the JE view) and
 * `LinkedRecordID`. Accounting does not know which app wrote the entry, so the record is labelled
 * generically: by the linked entity's own name field when it has one, otherwise by the name of the
 * record it belongs to (a subscription term by its subscription's number), otherwise by the entity's
 * display name. Names load in ONE RunViews call, a query per linked entity and chunk of IDs, never
 * per row.
 */

/** The origin pair a journal entry row carries. */
export interface JournalEntrySourceRow {
  ID: string;
  LinkedEntity?: string | null;
  LinkedRecordID?: string | null;
}

/** What a Source cell shows and opens. */
export interface JournalEntrySource {
  EntityName: string;
  RecordID: string;
  /** The record's name, or its parent's name after the entity's, when one was found. */
  RecordName: string | null;
  /** The entity's display name (e.g. "Payment Lines"), the fallback label. */
  EntityLabel: string;
  /** The record's number alone, its own or its parent's, with no entity before it; null when none was found. */
  RecordNumber: string | null;
}

/** The link text: the record's name, else the entity it lives in. */
export function SourceLabel(source: JournalEntrySource): string {
  return source.RecordName || source.EntityLabel;
}

/**
 * The link text where the row already says what kind of record it is (a grid with a Type column):
 * the record's number alone, else the entity it lives in.
 */
export function SourceNumber(source: JournalEntrySource): string {
  return source.RecordNumber || source.EntityLabel;
}

/** Record IDs per name query: an ID list this long reads back whole and keeps the filter short. */
const NAME_QUERY_CHUNK = 400;

/** The field a record of an entity is labelled by, or null when it has neither kind. */
interface LabelField {
  Key: string;
  Field: string;
  /** True when the field is the parent record's name, not the record's own. */
  FromParent: boolean;
}

/**
 * How a record of this entity is labelled: by its own name field when it has one, otherwise by the
 * name of the record it belongs to (the first foreign key, in field order, whose view carries the parent's name, so a
 * subscription term reads as its subscription's number). Null when the entity has neither, or no
 * single-column key.
 */
function labelFieldOf(info: EntityInfo | undefined): LabelField | null {
  const keys = info?.PrimaryKeys ?? [];
  if (!info || keys.length !== 1) return null;
  const key = keys[0].Name;
  const nameField = info.NameField;
  if (nameField && nameField.Name !== key) return { Key: key, Field: nameField.Name, FromParent: false };
  // In field order: a child table's first such key is the record it belongs to.
  const parent = [...info.Fields].sort((a, b) => (a.Sequence ?? 0) - (b.Sequence ?? 0)).find((f) => !!f.RelatedEntityNameFieldMap?.trim() && info.Fields.some((o) => o.Name === f.RelatedEntityNameFieldMap.trim()));
  return parent ? { Key: key, Field: parent.RelatedEntityNameFieldMap.trim(), FromParent: true } : null;
}

/** The name queries for one entity's records: one per chunk of IDs, all sent in the same call. */
function nameQueries(entityName: string, label: LabelField, recordIds: string[]): RunViewParams[] {
  const queries: RunViewParams[] = [];
  for (let start = 0; start < recordIds.length; start += NAME_QUERY_CHUNK) {
    const ids = recordIds.slice(start, start + NAME_QUERY_CHUNK);
    queries.push({
      EntityName: entityName,
      ExtraFilter: `${label.Key} IN (${ids.map((id) => `'${EscapeSQLString(id)}'`).join(',')})`,
      Fields: [label.Key, label.Field],
      ResultType: 'simple',
    });
  }
  return queries;
}

/** Linked record ids grouped by linked entity name, skipping manual entries (no origin pair). */
function groupByEntity(rows: readonly JournalEntrySourceRow[]): Map<string, string[]> {
  const byEntity = new Map<string, string[]>();
  for (const r of rows) {
    if (!r.LinkedEntity || !r.LinkedRecordID) continue;
    const ids = byEntity.get(r.LinkedEntity) ?? [];
    if (!ids.includes(r.LinkedRecordID)) ids.push(r.LinkedRecordID);
    byEntity.set(r.LinkedEntity, ids);
  }
  return byEntity;
}

/** A record's label, and the number in it alone. */
interface RecordLabel {
  Name: string;
  Number: string;
}

/** Record labels per entity (lower-cased id → label), from one batched round trip. */
async function loadNames(provider: IMetadataProvider, byEntity: Map<string, string[]>): Promise<Map<string, Map<string, RecordLabel>>> {
  const queries: Array<{ Entity: string; Params: RunViewParams; Label: LabelField; EntityLabel: string }> = [];
  for (const [entity, ids] of byEntity) {
    const info = provider.EntityByName(entity);
    const label = labelFieldOf(info);
    if (!info || !label) continue;
    for (const params of nameQueries(info.Name, label, ids)) {
      queries.push({ Entity: entity, Params: params, Label: label, EntityLabel: info.DisplayNameOrName });
    }
  }
  const names = new Map<string, Map<string, RecordLabel>>();
  if (queries.length === 0) return names;
  const results = await RunView.FromMetadataProvider(provider).RunViews(queries.map((q) => q.Params), provider.CurrentUser);
  queries.forEach((q, i) => {
    const res = results[i];
    if (!res?.Success) return; // a missing name falls back to the entity label; the link still works
    const rows = (res.Results ?? []) as Array<Record<string, string | null>>;
    const byId = names.get(q.Entity) ?? new Map<string, RecordLabel>();
    for (const row of rows) {
      const value = row[q.Label.Field];
      if (!value) continue;
      // A parent's name alone would read as the parent, so the record's own kind goes first.
      byId.set(String(row[q.Label.Key]).toLowerCase(), { Name: q.Label.FromParent ? `${q.EntityLabel} · ${value}` : value, Number: value });
    }
    names.set(q.Entity, byId);
  });
  return names;
}

/** Source per journal entry ID, for every row that has an origin pair. Manual entries are absent. */
export async function LoadJournalEntrySources(
  provider: IMetadataProvider,
  rows: readonly JournalEntrySourceRow[],
): Promise<Map<string, JournalEntrySource>> {
  const names = await loadNames(provider, groupByEntity(rows));
  const sources = new Map<string, JournalEntrySource>();
  for (const r of rows) {
    if (!r.LinkedEntity || !r.LinkedRecordID) continue;
    const label = names.get(r.LinkedEntity)?.get(r.LinkedRecordID.toLowerCase());
    sources.set(r.ID, {
      EntityName: r.LinkedEntity,
      RecordID: r.LinkedRecordID,
      RecordName: label?.Name || null,
      RecordNumber: label?.Number || null,
      EntityLabel: provider.EntityByName(r.LinkedEntity)?.DisplayNameOrName ?? r.LinkedEntity,
    });
  }
  return sources;
}
