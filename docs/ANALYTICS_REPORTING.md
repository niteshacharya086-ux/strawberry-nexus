# Analytics and reporting

## Calculation rules

Reports are computed from the selected project revision in Rust. Counts describe records, not estimated attendance or inferred performance.

- Participation counts recorded entries by their supplied status and player. Status text is never interpreted as attendance.
- Team distribution counts active and reserve placements separately. Role distribution counts each role listed on each current, non-removed player.
- Weapon-label distribution counts distinct user-supplied labels per active placement. A selected build supplies its labels. Without a selected build, the player profile supplies them. Empty selected-build labels remain missing.
- Availability and profile provenance reflect current player records. Unknown availability and missing provenance are separate categories.
- Preparation counts current phase states. Older phases without a state are unknown.
- Phase comparison identifies changes in player team or build references between two selected phase snapshots.
- Assignment history uses recorded assignment events. Build and strategy history records local changes from the introduction of tracking, including before and after values. Earlier changes cannot be reconstructed.

## Filters

UTC date bounds are inclusive and apply to participation, assignment and change events. They do not reconstruct historical roster or phase state. Player and team filters scope current roster counts. For participation and build history, team filtering uses current membership because historical membership is unavailable. Assignment events use the team recorded on the event. Battle filtering scopes phase summaries and strategy history. Phase comparisons use phase-owned rosters.

## Exports

JSON includes the project ID, revision, calculation version, applied filters and report data. CSV uses a long-form category, key, label, value, basis, timestamp and details layout. User text is quoted and spreadsheet formula prefixes are escaped. The printable summary includes the full category counts and phase summaries.

History snapshots can increase project size, especially when editing large strategies. They are kept locally and included in project exports. Review storage usage for long-running projects.
