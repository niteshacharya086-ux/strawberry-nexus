//! Derived project metrics from user-entered records.
#![forbid(unsafe_code)]
use domain::Project;
use serde::{Deserialize, Serialize};
use team_engine::{evaluate, Score};
mod intelligence;
pub use intelligence::*;

/// Append locally observed build and strategy changes. No history is inferred for older projects.
pub fn record_changes(
    previous: &Project,
    next: &mut Project,
    command_id: &shared_types::Id,
    timestamp: &str,
) {
    use domain::{HistoryAction, HistoryEvent, HistoryKind, HistorySnapshot};
    use std::collections::BTreeMap;
    let old_builds: BTreeMap<_, _> = previous.builds.iter().map(|b| (&b.id, b)).collect();
    let new_builds: BTreeMap<_, _> = next.builds.iter().map(|b| (&b.id, b)).collect();
    let mut events = Vec::new();
    for b in &next.builds {
        let action = match old_builds.get(&b.id) {
            None => HistoryAction::Created,
            Some(old) if *old != b => HistoryAction::Updated,
            _ => continue,
        };
        events.push(HistoryEvent {
            command_id: command_id.clone(),
            entity_id: b.id.clone(),
            entity_name: b.name.clone(),
            kind: HistoryKind::Build,
            action,
            timestamp: timestamp.into(),
            owner_id: Some(b.player_id.clone()),
            before: old_builds
                .get(&b.id)
                .map(|old| HistorySnapshot::Build((**old).clone())),
            after: Some(HistorySnapshot::Build(b.clone())),
        });
    }
    for b in &previous.builds {
        if !new_builds.contains_key(&b.id) {
            events.push(HistoryEvent {
                command_id: command_id.clone(),
                entity_id: b.id.clone(),
                entity_name: b.name.clone(),
                kind: HistoryKind::Build,
                action: HistoryAction::Removed,
                timestamp: timestamp.into(),
                owner_id: Some(b.player_id.clone()),
                before: Some(HistorySnapshot::Build(b.clone())),
                after: None,
            });
        }
    }
    let old: BTreeMap<_, _> = previous.strategies.iter().map(|s| (&s.id, s)).collect();
    let new: BTreeMap<_, _> = next.strategies.iter().map(|s| (&s.id, s)).collect();
    for s in &next.strategies {
        let action = match old.get(&s.id) {
            None => HistoryAction::Created,
            Some(prior) if *prior != s => HistoryAction::Updated,
            _ => continue,
        };
        events.push(HistoryEvent {
            command_id: command_id.clone(),
            entity_id: s.id.clone(),
            entity_name: s.name.clone(),
            kind: HistoryKind::Strategy,
            action,
            timestamp: timestamp.into(),
            owner_id: None,
            before: old
                .get(&s.id)
                .map(|prior| HistorySnapshot::Strategy((**prior).clone())),
            after: Some(HistorySnapshot::Strategy(s.clone())),
        });
    }
    for s in &previous.strategies {
        if !new.contains_key(&s.id) {
            events.push(HistoryEvent {
                command_id: command_id.clone(),
                entity_id: s.id.clone(),
                entity_name: s.name.clone(),
                kind: HistoryKind::Strategy,
                action: HistoryAction::Removed,
                timestamp: timestamp.into(),
                owner_id: None,
                before: Some(HistorySnapshot::Strategy(s.clone())),
                after: None,
            });
        }
    }
    next.change_history.extend(events);
}

/// Report data is derived and can be recomputed from the indicated revision.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub revision: u64,
    pub calculation_version: u32,
    pub player_count: usize,
    pub assigned_count: usize,
    pub unassigned_count: usize,
    pub phase_seconds: f64,
    pub annotation_count: usize,
    pub composition: Score,
}
/// Compute counts and durations from a validated project.
pub fn report(project: &Project) -> Report {
    Report {
        revision: project.revision,
        calculation_version: 1,
        player_count: project.players.iter().filter(|p| !p.removed).count(),
        assigned_count: project.assignments.len(),
        unassigned_count: project
            .players
            .iter()
            .filter(|p| !p.removed)
            .count()
            .saturating_sub(project.assignments.len()),
        phase_seconds: project
            .strategies
            .iter()
            .flat_map(|s| &s.phases)
            .map(|p| p.duration_seconds)
            .sum(),
        annotation_count: project.replays.iter().map(|r| r.annotations.len()).sum(),
        composition: evaluate(project),
    }
}
