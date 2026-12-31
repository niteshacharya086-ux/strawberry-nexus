# Player Intelligence

Profiles use stable UUIDs and contain names, nicknames, guild roles, playstyle, user-provided game weapon labels, availability, tags and notes. Builds belong to one player and carry a battle-situation label, role references, notes and optional user-defined attributes. Selecting an active build does not change a previously recorded team assignment.

## Sources

Profiles and builds record a source kind of manual, imported, calculated or observed, with a timestamp and optional details. Non-manual sources require details. Edits retain previous source records. Bulk availability and tag changes are recorded as manual updates. Legacy records without provenance display as unknown. No statistics are generated.

## Relationships

Removing a player archives the profile, clears current team assignments and records the changes. Builds, participation, board markers and assignment history retain their references. Restore returns the profile to the roster without reassigning it. A build referenced by assignment history cannot be deleted. New assignments record the selected build and timestamp.

Duplicate detection compares normalized names and nicknames. Matching names require explicit confirmation when registering or editing a profile. Shared names do not merge records.

## Transfer

Export a profile or selected profiles from the roster. Import creates new IDs for profiles, builds and participation records. Roles must match uniquely by name in the destination. User-defined attribute definitions must match. Assignment history is excluded by default and can be included when team names match uniquely. Missing matches are reported before saving. The Rust validator checks the resulting aggregate before the IndexedDB save.
