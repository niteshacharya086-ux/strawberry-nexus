//! Nexus command dispatch, bounded session history and optional WebAssembly exports.
//!
//! Commands validate before and after editing a copy. The input is never mutated.
//! Hosts supply IDs and UTC timestamps. Persist only successful results.
#![deny(unsafe_code)]
/// Derived reports available to native consumers of the core.
pub use analytics_engine::{report as compute_report, Report};
use domain::{
    Assignment, AssignmentEvent, Board, Build, Element, ExternalVideo, Guild, MapAsset, MapVersion,
    Participation, Phase, Placement, Player, Project, Replay, Strategy, Team, TeamTemplate,
};
use serde::{Deserialize, Serialize};
use shared_types::{Error, Id, MAX_REVISION};

/// JSON interchange metadata. Binary media is exported separately by the host.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFile {
    pub format: String,
    pub format_version: u32,
    pub exported_at: String,
    pub media_included: bool,
    pub project: Project,
}

/// Export validated project metadata as JSON. Asset IDs remain references.
pub fn export_json(project: &Project, timestamp: &str) -> Result<String, Error> {
    validation::validate(project)?;
    shared_types::validate_timestamp(timestamp)?;
    let file = ProjectFile {
        format: "strawberry-nexus".into(),
        format_version: 7,
        exported_at: timestamp.into(),
        media_included: false,
        project: project.clone(),
    };
    serde_json::to_string_pretty(&file).map_err(|e| Error::invalid("json", e.to_string()))
}

/// Parse and validate supported project versions without changing existing data.
pub fn import_json(json: &str) -> Result<Project, Error> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Header {
        format: String,
        format_version: u32,
    }
    let header: Header =
        serde_json::from_str(json).map_err(|e| Error::invalid("json", e.to_string()))?;
    if header.format != "strawberry-nexus" || !matches!(header.format_version, 1..=7) {
        return Err(Error::invalid("format", "unsupported format or version"));
    }
    let file: ProjectFile =
        serde_json::from_str(json).map_err(|e| Error::invalid("json", e.to_string()))?;
    shared_types::validate_timestamp(&file.exported_at)?;
    if file.media_included {
        return Err(Error::invalid(
            "mediaIncluded",
            "JSON import cannot contain binary media",
        ));
    }
    validation::validate(&file.project)?;
    Ok(file.project)
}

/// A command and the revision on which it was based.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub command_id: Id,
    pub project_id: Id,
    pub expected_revision: u64,
    pub timestamp: String,
    pub command: Command,
}
/// Supported project edits. Replacement operations preserve the record ID.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum Command {
    Rename {
        name: String,
    },
    UpdateGuild {
        guild: Guild,
    },
    SetArchived {
        archived: bool,
    },
    PutPlayer {
        player: Player,
    },
    BulkPlayers {
        player_ids: Vec<Id>,
        action: player_engine::BulkAction,
    },
    ImportPlayers {
        players: Vec<Player>,
        builds: Vec<Build>,
        participation: Vec<Participation>,
        history: Vec<AssignmentEvent>,
    },
    PutParticipation {
        record: Participation,
    },
    PutBuild {
        build: Build,
    },
    RemoveBuild {
        id: Id,
        detach: bool,
    },
    PutTeam {
        team: Team,
    },
    PutTeamTemplate {
        template: TeamTemplate,
    },
    RemoveTeamTemplate {
        id: Id,
    },
    PlacePlayers {
        placements: Vec<Placement>,
        confirm_moves: bool,
    },
    Assign {
        assignment: Assignment,
    },
    Unassign {
        player_id: Id,
    },
    PutBoard {
        board: Board,
    },
    PutMapAsset {
        asset: MapAsset,
    },
    PutBoardAsset {
        asset: MapAsset,
        board: Board,
    },
    SaveMapVersion {
        id: Id,
        board_id: Id,
        name: String,
    },
    RemoveMapVersion {
        id: Id,
    },
    SetLayerState {
        board_id: Id,
        layer_id: Id,
        visible: bool,
        locked: bool,
    },
    PutElement {
        board_id: Id,
        layer_id: Id,
        element: Element,
    },
    RemoveElement {
        board_id: Id,
        layer_id: Id,
        id: Id,
    },
    PutStrategy {
        strategy: Strategy,
    },
    PutPhase {
        strategy_id: Id,
        phase: Phase,
    },
    MovePhase {
        strategy_id: Id,
        phase_id: Id,
        index: usize,
    },
    DuplicatePhase {
        strategy_id: Id,
        phase_id: Id,
        new_id: Id,
    },
    RemovePhase {
        strategy_id: Id,
        phase_id: Id,
    },
    RemoveStrategy {
        id: Id,
    },
    RemoveReplay {
        id: Id,
    },
    PutReplay {
        replay: Replay,
    },
    PutExternalVideo {
        video: ExternalVideo,
    },
}
/// Result of a successful command.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub command_id: Id,
    pub project: Project,
    pub changed_ids: Vec<Id>,
}
fn next_revision(revision: u64) -> Result<u64, Error> {
    revision
        .checked_add(1)
        .filter(|r| *r <= MAX_REVISION)
        .ok_or(Error::RevisionOverflow)
}
fn check_timestamp(timestamp: &str) -> Result<(), Error> {
    shared_types::validate_timestamp(timestamp)
}
/// Apply a command to a copy, validating the input and resulting project.
pub fn apply(project: &Project, request: &Request) -> Result<Change, Error> {
    validation::validate(project)?;
    if project.id != request.project_id {
        return Err(Error::Rejected("project ID mismatch".into()));
    }
    if project.revision != request.expected_revision {
        return Err(Error::Conflict {
            expected: request.expected_revision,
            actual: project.revision,
        });
    }
    check_timestamp(&request.timestamp)?;
    if project.archived && !matches!(request.command, Command::SetArchived { .. }) {
        return Err(Error::Rejected(
            "restore archived project before editing".into(),
        ));
    }
    let revision = next_revision(project.revision)?;
    let mut next = project.clone();
    let mut changed_ids = vec![project.id.clone()];
    match request.command.clone() {
        Command::Rename { name } => strategy_engine::rename(&mut next, name)?,
        Command::UpdateGuild { guild } => {
            changed_ids.push(guild.id.clone());
            strategy_engine::update_guild(&mut next, guild)?;
        }
        Command::SetArchived { archived } => strategy_engine::set_archived(&mut next, archived),
        Command::PutPlayer { player } => {
            changed_ids.push(player.id.clone());
            player_engine::put_player(&mut next, player);
        }
        Command::BulkPlayers { player_ids, action } => {
            if matches!(action, player_engine::BulkAction::Remove) {
                for (assignment, reserve) in next
                    .assignments
                    .iter()
                    .map(|a| (a, false))
                    .chain(next.reserves.iter().map(|a| (a, true)))
                    .filter(|(a, _)| player_ids.contains(&a.player_id))
                {
                    next.assignment_history.push(AssignmentEvent {
                        command_id: request.command_id.clone(),
                        player_id: assignment.player_id.clone(),
                        team_id: assignment.team_id.clone(),
                        build_id: assignment.build_id.clone(),
                        assigned: false,
                        timestamp: request.timestamp.clone(),
                        reserve,
                    });
                }
                next.assignments
                    .retain(|a| !player_ids.contains(&a.player_id));
                next.reserves.retain(|a| !player_ids.contains(&a.player_id));
            }
            player_engine::bulk(&mut next, &player_ids, &action, &request.timestamp)?;
            changed_ids.extend(player_ids);
        }
        Command::ImportPlayers {
            players,
            builds,
            participation,
            history,
        } => {
            // Appending preserves existing records. Whole-project validation rejects ID collisions.
            changed_ids.extend(players.iter().map(|p| p.id.clone()));
            next.players.extend(players);
            next.builds.extend(builds);
            next.participation.extend(participation);
            next.assignment_history.extend(history);
        }
        Command::PutParticipation { record } => {
            changed_ids.push(record.id.clone());
            if let Some(existing) = next.participation.iter_mut().find(|r| r.id == record.id) {
                if existing.player_id != record.player_id {
                    return Err(Error::Rejected("participation cannot change owners".into()));
                }
                *existing = record;
            } else {
                next.participation.push(record);
            }
        }
        Command::PutBuild { build } => {
            changed_ids.push(build.id.clone());
            player_engine::put_build(&mut next, build)?;
        }
        Command::RemoveBuild { id, detach } => {
            changed_ids.push(id.clone());
            player_engine::remove_build(&mut next, &id, detach)?;
        }
        Command::PutTeam { team } => {
            changed_ids.push(team.id.clone());
            team_engine::put_team(&mut next, team);
        }
        Command::PutTeamTemplate { template } => {
            changed_ids.push(template.id.clone());
            if let Some(old) = next.team_templates.iter_mut().find(|t| t.id == template.id) {
                *old = template;
            } else {
                next.team_templates.push(template);
            }
        }
        Command::RemoveTeamTemplate { id } => {
            if !next.team_templates.iter().any(|t| t.id == id) {
                return Err(Error::NotFound {
                    kind: "template",
                    id,
                });
            }
            next.team_templates.retain(|t| t.id != id);
            changed_ids.push(id);
        }
        Command::PlacePlayers {
            placements,
            confirm_moves,
        } => {
            team_engine::place(&mut next, &placements, confirm_moves)?;
            for p in placements {
                changed_ids.push(p.player_id.clone());
                next.assignment_history.push(AssignmentEvent {
                    command_id: request.command_id.clone(),
                    player_id: p.player_id,
                    team_id: p.team_id,
                    build_id: p.build_id,
                    assigned: true,
                    timestamp: request.timestamp.clone(),
                    reserve: p.reserve,
                });
            }
        }
        Command::Assign { assignment } => {
            changed_ids.push(assignment.player_id.clone());
            if next
                .players
                .iter()
                .any(|p| p.id == assignment.player_id && p.removed)
            {
                return Err(Error::Rejected(
                    "restore removed player before assignment".into(),
                ));
            }
            next.assignment_history.push(AssignmentEvent {
                command_id: request.command_id.clone(),
                player_id: assignment.player_id.clone(),
                team_id: assignment.team_id.clone(),
                build_id: assignment.build_id.clone(),
                assigned: true,
                timestamp: request.timestamp.clone(),
                reserve: false,
            });
            team_engine::assign(&mut next, assignment)?;
        }
        Command::Unassign { player_id } => {
            changed_ids.push(player_id.clone());
            if let Some((old, reserve)) = next
                .assignments
                .iter()
                .map(|a| (a, false))
                .chain(next.reserves.iter().map(|a| (a, true)))
                .find(|(a, _)| a.player_id == player_id)
            {
                next.assignment_history.push(AssignmentEvent {
                    command_id: request.command_id.clone(),
                    player_id: player_id.clone(),
                    team_id: old.team_id.clone(),
                    build_id: old.build_id.clone(),
                    assigned: false,
                    timestamp: request.timestamp.clone(),
                    reserve,
                });
            }
            team_engine::unassign(&mut next, &player_id);
        }
        Command::PutBoard { board } => {
            changed_ids.push(board.id.clone());
            map_engine::put_board(&mut next, board)?;
        }
        Command::PutMapAsset { asset } => {
            if next.map_assets.iter().any(|a| a.id == asset.id) {
                return Err(Error::Rejected("map asset already exists".into()));
            }
            changed_ids.push(asset.id.clone());
            next.map_assets.push(asset);
        }
        Command::PutBoardAsset { asset, board } => {
            if next.map_assets.iter().any(|a| a.id == asset.id) {
                return Err(Error::Rejected("map asset already exists".into()));
            }
            changed_ids.push(asset.id.clone());
            changed_ids.push(board.id.clone());
            next.map_assets.push(asset);
            map_engine::put_board(&mut next, board)?;
        }
        Command::SaveMapVersion { id, board_id, name } => {
            let board = next
                .boards
                .iter()
                .find(|b| b.id == board_id)
                .ok_or_else(|| Error::NotFound {
                    kind: "board",
                    id: board_id.clone(),
                })?
                .clone();
            if next
                .map_versions
                .iter()
                .filter(|v| v.board_id == board_id)
                .count()
                >= 20
            {
                return Err(Error::Rejected(
                    "This map already has 20 versions. Remove an unused version first.".into(),
                ));
            }
            changed_ids.push(id.clone());
            next.map_versions.push(MapVersion {
                id,
                board_id,
                name,
                created_at: request.timestamp.clone(),
                board,
            });
        }
        Command::RemoveMapVersion { id } => {
            if next
                .strategies
                .iter()
                .flat_map(|s| &s.phases)
                .flat_map(|p| &p.map_configurations)
                .any(|c| c.version_id.as_ref() == Some(&id))
            {
                return Err(Error::Rejected(
                    "Map version is referenced by a phase.".into(),
                ));
            }
            if !next.map_versions.iter().any(|v| v.id == id) {
                return Err(Error::NotFound {
                    kind: "map version",
                    id,
                });
            }
            next.map_versions.retain(|v| v.id != id);
            changed_ids.push(id);
        }
        Command::SetLayerState {
            board_id,
            layer_id,
            visible,
            locked,
        } => {
            changed_ids.push(board_id.clone());
            changed_ids.push(layer_id.clone());
            map_engine::set_layer_state(&mut next, &board_id, &layer_id, visible, locked)?;
        }
        Command::PutElement {
            board_id,
            layer_id,
            element,
        } => {
            changed_ids.push(board_id.clone());
            changed_ids.push(element.id.clone());
            map_engine::put_element(&mut next, &board_id, &layer_id, element)?;
        }
        Command::RemoveElement {
            board_id,
            layer_id,
            id,
        } => {
            changed_ids.push(board_id.clone());
            changed_ids.push(id.clone());
            map_engine::remove_element(&mut next, &board_id, &layer_id, &id)?;
        }
        Command::PutStrategy { strategy } => {
            changed_ids.push(strategy.id.clone());
            battle_engine::put_strategy(&mut next, strategy);
        }
        Command::PutPhase { strategy_id, phase } => {
            changed_ids.push(strategy_id.clone());
            changed_ids.push(phase.id.clone());
            battle_engine::put_phase(&mut next, &strategy_id, phase)?;
        }
        Command::MovePhase {
            strategy_id,
            phase_id,
            index,
        } => {
            changed_ids.push(strategy_id.clone());
            battle_engine::move_phase(&mut next, &strategy_id, &phase_id, index)?;
        }
        Command::DuplicatePhase {
            strategy_id,
            phase_id,
            new_id,
        } => {
            changed_ids.push(new_id.clone());
            battle_engine::duplicate_phase(&mut next, &strategy_id, &phase_id, new_id)?;
        }
        Command::RemovePhase {
            strategy_id,
            phase_id,
        } => {
            battle_engine::remove_phase(&mut next, &strategy_id, &phase_id)?;
        }
        Command::RemoveStrategy { id } => {
            if !next.strategies.iter().any(|s| s.id == id) {
                return Err(Error::NotFound {
                    kind: "strategy",
                    id,
                });
            }
            next.strategies.retain(|s| s.id != id);
        }
        Command::RemoveReplay { id } => {
            if !next.replays.iter().any(|r| r.id == id) {
                return Err(Error::NotFound { kind: "replay", id });
            }
            next.replays.retain(|r| r.id != id);
        }
        Command::PutReplay { replay } => {
            let prior = next.replays.iter().find(|r| r.id == replay.id);
            if !next.external_videos.iter().any(|v| v.id == replay.asset_id)
                && prior.is_none_or(|r| r.asset_id != replay.asset_id)
            {
                return Err(Error::Rejected(
                    "Select an existing external video reference.".into(),
                ));
            }
            changed_ids.push(replay.id.clone());
            if let Some(existing) = next.replays.iter_mut().find(|r| r.id == replay.id) {
                *existing = replay;
            } else {
                next.replays.push(replay);
            }
        }
        Command::PutExternalVideo { video } => {
            changed_ids.push(video.id.clone());
            if let Some(existing) = next.external_videos.iter_mut().find(|v| v.id == video.id) {
                *existing = video;
            } else {
                next.external_videos.push(video);
            }
        }
    }
    next.revision = revision;
    next.updated_at = request.timestamp.clone();
    analytics_engine::record_changes(project, &mut next, &request.command_id, &request.timestamp);
    validation::validate(&next)?;
    Ok(Change {
        command_id: request.command_id.clone(),
        project: next,
        changed_ids,
    })
}

/// Bounded in-memory snapshot history. Undo and redo advance the revision.
#[derive(Debug)]
pub struct History {
    limit: usize,
    undo: Vec<Project>,
    redo: Vec<Project>,
}
impl History {
    /// Create a history with at most limit snapshots per direction.
    pub fn new(limit: usize) -> Self {
        Self {
            limit,
            undo: Vec::new(),
            redo: Vec::new(),
        }
    }
    /// Record a successful edit's previous state and clear the redo branch.
    pub fn record(&mut self, previous: Project) {
        self.redo.clear();
        if self.limit == 0 {
            return;
        }
        if self.undo.len() == self.limit {
            self.undo.remove(0);
        }
        self.undo.push(previous);
    }
    /// Restore the previous snapshot for the same project.
    pub fn undo(&mut self, current: &Project, timestamp: &str) -> Result<Project, Error> {
        check_timestamp(timestamp)?;
        let revision = next_revision(current.revision)?;
        let previous = self
            .undo
            .last()
            .ok_or_else(|| Error::Rejected("nothing to undo".into()))?;
        if previous.id != current.id {
            return Err(Error::Rejected("history project mismatch".into()));
        }
        let mut restored = previous.clone();
        restored.revision = revision;
        restored.updated_at = timestamp.into();
        validation::validate(&restored)?;
        self.undo.pop();
        self.redo.push(current.clone());
        Ok(restored)
    }
    /// Restore the next snapshot for the same project.
    pub fn redo(&mut self, current: &Project, timestamp: &str) -> Result<Project, Error> {
        check_timestamp(timestamp)?;
        let revision = next_revision(current.revision)?;
        let next = self
            .redo
            .last()
            .ok_or_else(|| Error::Rejected("nothing to redo".into()))?;
        if next.id != current.id {
            return Err(Error::Rejected("history project mismatch".into()));
        }
        let mut restored = next.clone();
        restored.revision = revision;
        restored.updated_at = timestamp.into();
        validation::validate(&restored)?;
        self.redo.pop();
        self.undo.push(current.clone());
        Ok(restored)
    }
}

#[cfg(feature = "wasm")]
mod wasm;
