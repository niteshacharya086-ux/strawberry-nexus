# Local data and JSON interchange

## Storage

The browser database is named `strawberry-nexus`, at IndexedDB version 7. It contains:

| Store | Key | Contents |
| --- | --- | --- |
| projects | id | Document version 6 and a complete project aggregate |
| snapshots | id | Project ID, timestamp, reason, document version and project copy |
| operations | projectId | Staged project, expected revision, token and timestamp |
| mapBlobs | id | Locally imported image blobs, shared by maps and templates |

The v1 database held bare project documents. The v2 upgrade wraps each document in a versioned record. Later upgrades advance known envelopes to the current document version and add the image store in v5. Unsupported or invalid records are preserved and surfaced in File Manager for raw export.

Each edit is saved automatically after the Rust command succeeds. A durable intent is staged first. A second transaction checks the expected revision, snapshots the previous document, writes the new document and removes the intent. An interruption leaves either the old document and an intent or the fully committed new document. Recovery rechecks the revision and validates the staged project. A conflicting intent can be recovered as a copy or discarded with confirmation.

The most recent three snapshots per project are retained, including automatic and manual snapshots. Restore always creates a new project. A failed edit remains in memory for retry or JSON export. Revision conflicts never automatically replace the other tab's data.

## Portable JSON

Exports use the `strawberry-nexus` format, version 7, with `exportedAt`, `mediaIncluded: false` and a `project` object. The project contains its guild, roster, builds, teams, assignments, reserves, templates, participation, assignment history, build and strategy change history, boards, map metadata and versions, strategies, replays and external video descriptors. IDs and references are validated by the Rust core. Versions 1 through 6 remain readable with defaults for absent fields. Future versions and malformed files are rejected. The browser asks for confirmation above 16 MiB because parsing requires memory. Project exports and imports share the same size policy.

Map image bytes live in the separate local blob store. Project JSON contains image metadata and references only. Keep original image files separately and use Relink on another device. Local snapshots share these image references.

Player exports use a separate `strawberry-nexus-players` version 1 envelope containing a validated project subset. Import creates new player and build IDs, matches roles by unique name and optionally maps assignment history to teams by unique name. Missing or ambiguous matches are reported. Profile and build sources distinguish manual, imported, calculated and observed information. Previous source records are retained on edits. Unknown legacy sources remain unknown.

An external video descriptor has an ID, name and user-supplied location. Locations are metadata only. JSON contains no video bytes, and the application does not automatically fetch these locations. Local paths may need to be relinked on another device. Existing replay asset IDs remain in the project even when no location has been supplied.

Import first validates and previews the file. An existing project ID is classified as a duplicate or conflict. The user can import a separate copy with a new project and guild ID. Other IDs remain scoped to that aggregate. A transaction checks for an ID collision again before insertion, including races with other tabs.

## Limitations

Browser storage is device- and browser-profile-local. It does not synchronize automatically. Clearing browser data, storage eviction or device loss can remove projects and snapshots. Export JSON to a separate location for durable backups. Snapshot retention is bounded and is not a substitute for external backups. External video files must be backed up separately.
