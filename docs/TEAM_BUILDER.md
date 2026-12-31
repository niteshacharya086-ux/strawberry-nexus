# Team Builder

Teams have configurable capacity, role targets and weighted composition rules. Active and reserve placements share a uniqueness constraint. Build references must belong to the placed player. Batch placement validates before committing and requires explicit confirmation when changing an existing placement.

The Rust engine reports missing roles, availability issues, duplicate placements and build conflicts. Role matching assigns each player to at most one target slot. Suggestions explain matches and leave all confirmed placements unchanged. Labels and targets come from user-entered data.

The frontend provides team templates, duplication, comparison, searchable paginated player lists, drag-and-drop review, bulk placement and assignment history. All changes use the revision-checked local save path.
