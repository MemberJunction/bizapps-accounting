-- =============================================================================================
-- BizApps Accounting v7.1.x -- Metadata_Sync
-- =============================================================================================
-- Ships the metadata changes since v7.0.0. Generated from a logged `mj sync push` against a
-- throwaway database installed fresh from this repo's migrations (MJ core v6.3.0-edge.4, then
-- bizapps-common and bizapps-tasks v7.0.0, then accounting next):
--   1. JournalEntry `ReversesJournalEntryID` and `ReversedByJournalEntryID` are NOT hierarchies
--      (metadata/entities/.entity-field-hierarchy-configurations.json, added with #563). They are
--      reversal pointers, not trees; without this, MJ 6.3 CodeGen seeds them as hierarchies and
--      adds Root/Path/Depth/IsLeaf/ChildCount columns to vwJournalEntries.
--
-- Fields are found by entity and name, so the update lands whatever IDs a host gave them. The
-- JSON is formatted exactly as `mj sync push` writes it, so a later push sees no difference.
-- Idempotent and safe to re-run.
-- =============================================================================================

-- 1. Opt JournalEntry's reversal pointers out of hierarchy generation
UPDATE ef
SET ef.[Configuration] = N'{
  "Hierarchy": {
    "IsHierarchy": false
  }
}'
FROM [${mjSchema}].[EntityField] AS ef
INNER JOIN [${mjSchema}].[Entity] AS e ON e.[ID] = ef.[EntityID]
WHERE e.[Name] = N'MJ_BizApps_Accounting: Journal Entries'
  AND ef.[Name] IN (N'ReversesJournalEntryID', N'ReversedByJournalEntryID');
GO
