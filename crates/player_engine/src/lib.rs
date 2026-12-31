//! Player and build edits. Validate the resulting project before committing.
#![forbid(unsafe_code)]
use domain::{Availability, Build, Player, Project, Provenance, SourceKind};
use serde::{Deserialize, Serialize};
use shared_types::{Error, Id};
use std::collections::BTreeSet;

/// Insert or replace a player by ID.
pub fn put_player(project: &mut Project, mut player: Player) {
    if let Some(existing) = project.players.iter_mut().find(|p| p.id == player.id) {
        player.source_history = existing.source_history.clone();
        if existing.source != player.source {
            if let Some(source) = &existing.source {
                player.source_history.push(source.clone());
            }
        }
        *existing = player;
    } else {
        project.players.push(player);
    }
}
/// Insert or replace a build owned by an existing player.
pub fn put_build(project: &mut Project, mut build: Build) -> Result<(), Error> {
    if !project.players.iter().any(|p| p.id == build.player_id) {
        return Err(Error::NotFound {
            kind: "player",
            id: build.player_id,
        });
    }
    if let Some(existing) = project.builds.iter_mut().find(|b| b.id == build.id) {
        if existing.player_id != build.player_id {
            return Err(Error::Rejected("a build cannot change owners".into()));
        }
        build.source_history = existing.source_history.clone();
        if existing.source != build.source {
            if let Some(source) = &existing.source {
                build.source_history.push(source.clone());
            }
        }
        *existing = build;
    } else {
        project.builds.push(build);
    }
    Ok(())
}
/// Remove a build, optionally detaching it from assignments.
pub fn remove_build(project: &mut Project, id: &Id, detach: bool) -> Result<(), Error> {
    if project
        .strategies
        .iter()
        .flat_map(|s| &s.phases)
        .flat_map(|p| &p.teams)
        .flat_map(|t| &t.players)
        .any(|p| p.build_id.as_ref() == Some(id))
    {
        return Err(Error::Rejected(
            "build is referenced by a battle phase; change the phase first".into(),
        ));
    }
    if !project.builds.iter().any(|b| &b.id == id) {
        return Err(Error::NotFound {
            kind: "build",
            id: id.clone(),
        });
    }
    if project
        .assignment_history
        .iter()
        .any(|event| event.build_id.as_ref() == Some(id))
    {
        return Err(Error::Rejected(
            "build is referenced by assignment history".into(),
        ));
    }
    if !detach
        && project
            .players
            .iter()
            .any(|p| p.active_build_id.as_ref() == Some(id))
    {
        return Err(Error::Rejected("build is selected as active".into()));
    }
    if !detach
        && project
            .assignments
            .iter()
            .chain(project.reserves.iter())
            .any(|a| a.build_id.as_ref() == Some(id))
    {
        return Err(Error::Rejected("build is assigned".into()));
    }
    for assignment in project
        .assignments
        .iter_mut()
        .chain(project.reserves.iter_mut())
    {
        if assignment.build_id.as_ref() == Some(id) {
            assignment.build_id = None;
        }
    }
    for player in &mut project.players {
        if player.active_build_id.as_ref() == Some(id) {
            player.active_build_id = None;
        }
    }
    project.builds.retain(|b| &b.id != id);
    Ok(())
}

/// Search names and nicknames without treating a shared name as proof of identity.
pub fn duplicates(project: &Project, names: &[String], exclude: Option<&Id>) -> Vec<Id> {
    fn normalized(s: &str) -> String {
        s.split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase()
    }
    let keys: BTreeSet<_> = names
        .iter()
        .map(|s| normalized(s))
        .filter(|s| !s.is_empty())
        .collect();
    project
        .players
        .iter()
        .filter(|p| {
            Some(&p.id) != exclude
                && std::iter::once(&p.display_name)
                    .chain(p.nicknames.iter())
                    .any(|n| keys.contains(&normalized(n)))
        })
        .map(|p| p.id.clone())
        .collect()
}

/// Supported atomic roster changes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum BulkAction {
    Availability { value: Availability },
    Remove,
    Restore,
    AddTag { tag: String },
}
/// Apply changes to the command's working copy. Removal preserves historical references.
pub fn bulk(
    project: &mut Project,
    ids: &[Id],
    action: &BulkAction,
    timestamp: &str,
) -> Result<(), Error> {
    let mut seen = BTreeSet::new();
    for id in ids {
        if !seen.insert(id) {
            return Err(Error::invalid("playerIds", "duplicate ID"));
        }
        if !project.players.iter().any(|p| &p.id == id) {
            return Err(Error::NotFound {
                kind: "player",
                id: id.clone(),
            });
        }
    }
    for player in &mut project.players {
        if !seen.contains(&player.id) {
            continue;
        }
        if matches!(
            action,
            BulkAction::Availability { .. } | BulkAction::AddTag { .. }
        ) {
            if let Some(source) = player.source.take() {
                player.source_history.push(source);
            }
            player.source = Some(Provenance {
                kind: SourceKind::Manual,
                recorded_at: timestamp.into(),
                note: "Bulk roster update".into(),
            });
        }
        match action {
            BulkAction::Availability { value } => player.availability = *value,
            BulkAction::Remove => player.removed = true,
            BulkAction::Restore => player.removed = false,
            BulkAction::AddTag { tag } => {
                if !player
                    .tags
                    .iter()
                    .any(|t| t.eq_ignore_ascii_case(tag.trim()))
                {
                    player.tags.push(tag.trim().into());
                }
            }
        }
    }
    Ok(())
}
