# Battle Manager and Replay Room

## Battle plans

Each battle is a strategy with an ordered list of phases. Phases own instructions, objectives, notes, preparation status, map configurations and team roster snapshots. Adding a team copies its current active placements into the phase. Subsequent edits to the phase or team assignments do not update the other. Phase build choices reference project builds by ID. Editing the underlying build in Player Intelligence changes its definition wherever referenced.

Duplicate creates a new phase ID and copies the phase data. Reordering changes only the order. Referenced phases cannot be removed until replay annotations are unlinked. A build referenced by a phase cannot be deleted until the reference is removed.

## Replay media

Video references contain a user-supplied location and name. Selecting a local file creates a temporary browser object URL. Files are never uploaded or included in project JSON. Local files must be selected again after reloading or leaving the room. An HTTP or HTTPS video URL is loaded only after the user selects Load referenced URL. Browser codec support and remote server playback policies determine whether a video plays.

Multiple replay records can share a video reference. Each replay has its own duration and timeline entries. Entries can be notes or bookmarks and may link to a phase, map and external screenshot location. Screenshot references are metadata and are never fetched automatically.

Timestamps are stored as finite seconds from zero through the replay duration. The editor accepts decimal seconds or colon-separated times with millisecond precision. Playback speed and the playhead are session-local. A detected duration difference can be reviewed before updating the stored duration.

## Verification

Rust integration tests cover phase copy isolation, ownership checks, protected references, timestamp bounds and JSON round trips. Frontend tests cover time parsing and clamping. Browser tests exercise phase duplication, comparison, local video attachment, playback speed and persisted bookmarks.
