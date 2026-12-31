//! Reproducible analytics over recorded project data.
use domain::{
    AssignmentEvent, Availability, HistoryEvent, HistoryKind, Participation, Preparation, Project,
    SourceKind,
};
use serde::{Deserialize, Serialize};
use shared_types::{Error, Id};
use std::collections::{BTreeMap, BTreeSet};

/// UTC calendar dates are inclusive. Dates apply only to timestamped records.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsFilter {
    pub from: Option<String>,
    pub to: Option<String>,
    pub player_id: Option<Id>,
    pub team_id: Option<Id>,
    pub strategy_id: Option<Id>,
    pub phase_a: Option<Id>,
    pub phase_b: Option<Id>,
}
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Count {
    pub key: String,
    pub label: String,
    pub count: usize,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhaseSummary {
    pub id: Id,
    pub strategy_id: Id,
    pub name: String,
    pub preparation: Preparation,
    pub duration_seconds: f64,
    pub players: usize,
    pub teams: usize,
    pub maps: usize,
    pub map_configurations: Vec<domain::MapConfiguration>,
    pub instructions: String,
    pub objectives: Vec<String>,
    pub notes: String,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhaseDelta {
    pub player_id: Id,
    pub before_team_id: Option<Id>,
    pub after_team_id: Option<Id>,
    pub before_build_id: Option<Id>,
    pub after_build_id: Option<Id>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntelligenceReport {
    pub revision: u64,
    pub calculation_version: u32,
    pub players: usize,
    pub active_assignments: usize,
    pub reserves: usize,
    pub missing_roles: usize,
    pub missing_loadout_labels: usize,
    pub participation_status: Vec<Count>,
    pub participation_sources: Vec<Count>,
    pub participation_by_player: Vec<Count>,
    pub teams: Vec<Count>,
    pub roles: Vec<Count>,
    pub loadout_labels: Vec<Count>,
    pub availability: Vec<Count>,
    pub profile_sources: Vec<Count>,
    pub preparation: Vec<Count>,
    pub phases: Vec<PhaseSummary>,
    pub phase_comparison: Option<Vec<PhaseDelta>>,
    pub comparison_phases: Option<Vec<PhaseSummary>>,
    pub participation: Vec<Participation>,
    pub assignments: Vec<AssignmentEvent>,
    pub history: Vec<HistoryEvent>,
}
fn counts(values: BTreeMap<String, (String, usize)>) -> Vec<Count> {
    values
        .into_iter()
        .map(|(key, (label, count))| Count { key, label, count })
        .collect()
}
fn increment(map: &mut BTreeMap<String, (String, usize)>, key: String, label: String) {
    map.entry(key).or_insert((label, 0)).1 += 1;
}
fn date_ok(timestamp: &str, f: &AnalyticsFilter) -> bool {
    let date = timestamp.get(..10).unwrap_or("");
    f.from.as_ref().is_none_or(|from| date >= from.as_str())
        && f.to.as_ref().is_none_or(|to| date <= to.as_str())
}
fn newest_first(a: &str, b: &str) -> std::cmp::Ordering {
    let key = |s: &str| {
        let seconds = s.get(..19).unwrap_or("").to_string();
        let fraction = s
            .get(20..s.len().saturating_sub(1))
            .unwrap_or("")
            .to_string();
        (seconds, format!("{fraction:0<9}"))
    };
    key(b).cmp(&key(a))
}
fn source_name(source: Option<SourceKind>) -> &'static str {
    match source {
        Some(SourceKind::Manual) => "manual",
        Some(SourceKind::Imported) => "imported",
        Some(SourceKind::Observed) => "observed",
        Some(SourceKind::Calculated) => "calculated",
        None => "missing",
    }
}
/// Compute current snapshots and dated record counts without inferring unrecorded events.
pub fn intelligence(
    project: &Project,
    filter: &AnalyticsFilter,
) -> Result<IntelligenceReport, Error> {
    for date in [&filter.from, &filter.to].into_iter().flatten() {
        if date.len() != 10 {
            return Err(Error::invalid("filter.date", "expected YYYY-MM-DD"));
        }
        shared_types::validate_timestamp(&format!("{date}T00:00:00Z"))?;
    }
    if matches!((&filter.from, &filter.to), (Some(a), Some(b)) if a > b) {
        return Err(Error::invalid(
            "filter.date",
            "start must be before or equal to end",
        ));
    }
    if filter.phase_a.is_some() != filter.phase_b.is_some()
        || matches!((&filter.phase_a, &filter.phase_b), (Some(a), Some(b)) if a == b)
    {
        return Err(Error::invalid(
            "filter.phase",
            "choose two different phases or neither",
        ));
    }
    if filter
        .player_id
        .as_ref()
        .is_some_and(|id| !project.players.iter().any(|p| &p.id == id))
        || filter
            .team_id
            .as_ref()
            .is_some_and(|id| !project.teams.iter().any(|t| &t.id == id))
        || filter
            .strategy_id
            .as_ref()
            .is_some_and(|id| !project.strategies.iter().any(|s| &s.id == id))
    {
        return Err(Error::invalid("filter", "unknown player, team or strategy"));
    }
    let player_lookup: BTreeMap<_, _> = project.players.iter().map(|p| (&p.id, p)).collect();
    let team_lookup: BTreeMap<_, _> = project.teams.iter().map(|t| (&t.id, t)).collect();
    let build_lookup: BTreeMap<_, _> = project.builds.iter().map(|b| (&b.id, b)).collect();
    let role_lookup: BTreeMap<_, _> = project
        .guild
        .roles
        .iter()
        .map(|r| (&r.id, &r.name))
        .collect();
    let placements: Vec<_> = project
        .assignments
        .iter()
        .map(|a| (a, false))
        .chain(project.reserves.iter().map(|a| (a, true)))
        .collect();
    let team_members: BTreeSet<_> = placements
        .iter()
        .filter(|(a, _)| filter.team_id.as_ref() == Some(&a.team_id))
        .map(|(a, _)| &a.player_id)
        .collect();
    let scoped = |id: &Id| {
        filter.player_id.as_ref().is_none_or(|p| p == id)
            && (filter.team_id.is_none() || team_members.contains(id))
    };
    let mut roles = BTreeMap::new();
    let mut labels = BTreeMap::new();
    let mut availability = BTreeMap::new();
    let mut profiles = BTreeMap::new();
    let mut teams = BTreeMap::new();
    let mut players = 0;
    let mut missing_roles = 0;
    let mut missing_labels = 0;
    for p in project
        .players
        .iter()
        .filter(|p| !p.removed && scoped(&p.id))
    {
        players += 1;
        let status = match p.availability {
            Availability::Available => "available",
            Availability::Unavailable => "unavailable",
            Availability::Unknown => "unknown",
        };
        increment(&mut availability, status.into(), status.into());
        let source = source_name(p.source.as_ref().map(|s| s.kind));
        increment(&mut profiles, source.into(), source.into());
        if p.role_ids.is_empty() {
            missing_roles += 1;
        }
        for id in &p.role_ids {
            increment(
                &mut roles,
                id.to_string(),
                role_lookup
                    .get(id)
                    .map(|s| (*s).clone())
                    .unwrap_or_else(|| id.to_string()),
            );
        }
    }
    let mut active = 0;
    let mut reserves = 0;
    for (a, reserve) in placements.iter().filter(|(a, _)| scoped(&a.player_id)) {
        if *reserve {
            reserves += 1;
        } else {
            active += 1;
        }
        let name = team_lookup
            .get(&a.team_id)
            .map(|t| t.name.clone())
            .unwrap_or_else(|| a.team_id.to_string());
        increment(
            &mut teams,
            format!(
                "{}:{}",
                a.team_id,
                if *reserve { "reserve" } else { "active" }
            ),
            format!("{name} · {}", if *reserve { "reserve" } else { "active" }),
        );
        if *reserve {
            continue;
        }
        // A selected build owns the labels. Do not substitute profile labels for an empty build.
        let values = if let Some(id) = &a.build_id {
            build_lookup.get(id).map(|b| &b.weapon_labels)
        } else {
            player_lookup.get(&a.player_id).map(|p| &p.weapon_labels)
        };
        if values.is_none_or(|v| v.is_empty()) {
            missing_labels += 1;
        }
        let mut seen = BTreeSet::new();
        for label in values.into_iter().flatten() {
            let key = label.trim().to_lowercase();
            if seen.insert(key.clone()) {
                increment(&mut labels, key, label.trim().into());
            }
        }
    }
    let mut participation: Vec<_> = project
        .participation
        .iter()
        .filter(|r| scoped(&r.player_id) && date_ok(&r.occurred_at, filter))
        .cloned()
        .collect();
    participation.sort_by(|a, b| newest_first(&a.occurred_at, &b.occurred_at));
    let mut statuses = BTreeMap::new();
    let mut sources = BTreeMap::new();
    let mut by_player = BTreeMap::new();
    for r in &participation {
        increment(&mut statuses, r.status.clone(), r.status.clone());
        let source = source_name(r.source.as_ref().map(|s| s.kind));
        increment(&mut sources, source.into(), source.into());
        increment(
            &mut by_player,
            r.player_id.to_string(),
            player_lookup
                .get(&r.player_id)
                .map(|p| p.display_name.clone())
                .unwrap_or_default(),
        );
    }
    let mut assignments: Vec<_> = project
        .assignment_history
        .iter()
        .filter(|e| {
            filter
                .player_id
                .as_ref()
                .is_none_or(|id| id == &e.player_id)
                && filter.team_id.as_ref().is_none_or(|id| id == &e.team_id)
                && date_ok(&e.timestamp, filter)
        })
        .cloned()
        .collect();
    assignments.sort_by(|a, b| newest_first(&a.timestamp, &b.timestamp));
    let mut history: Vec<_> = project
        .change_history
        .iter()
        .filter(|e| {
            if !date_ok(&e.timestamp, filter) {
                return false;
            }
            match e.kind {
                HistoryKind::Strategy => filter
                    .strategy_id
                    .as_ref()
                    .is_none_or(|id| id == &e.entity_id),
                HistoryKind::Build => {
                    if filter.player_id.is_none() && filter.team_id.is_none() {
                        return true;
                    }
                    e.owner_id.as_ref().is_some_and(scoped)
                }
            }
        })
        .cloned()
        .collect();
    history.sort_by(|a, b| newest_first(&a.timestamp, &b.timestamp));
    let mut phases = Vec::new();
    let mut preparation = BTreeMap::new();
    for s in project
        .strategies
        .iter()
        .filter(|s| filter.strategy_id.as_ref().is_none_or(|id| id == &s.id))
    {
        for p in &s.phases {
            let state = match p.preparation {
                Preparation::Unknown => "unknown",
                Preparation::Draft => "draft",
                Preparation::Preparing => "preparing",
                Preparation::Ready => "ready",
            };
            increment(&mut preparation, state.into(), state.into());
            let mut map_configurations = p.map_configurations.clone();
            for id in &p.board_ids {
                if !map_configurations.iter().any(|m| &m.board_id == id) {
                    map_configurations.push(domain::MapConfiguration {
                        board_id: id.clone(),
                        version_id: None,
                    });
                }
            }
            phases.push(PhaseSummary {
                id: p.id.clone(),
                strategy_id: s.id.clone(),
                name: p.name.clone(),
                preparation: p.preparation,
                duration_seconds: p.duration_seconds,
                players: p
                    .teams
                    .iter()
                    .filter(|t| filter.team_id.as_ref().is_none_or(|id| id == &t.team_id))
                    .flat_map(|t| &t.players)
                    .filter(|x| {
                        filter
                            .player_id
                            .as_ref()
                            .is_none_or(|id| id == &x.player_id)
                    })
                    .count(),
                teams: p
                    .teams
                    .iter()
                    .filter(|t| filter.team_id.as_ref().is_none_or(|id| id == &t.team_id))
                    .count(),
                maps: map_configurations.len(),
                map_configurations,
                instructions: p.instructions.clone(),
                objectives: p.objectives.clone(),
                notes: p.notes.clone(),
            });
        }
    }
    let comparison = match (&filter.phase_a, &filter.phase_b) {
        (Some(a), Some(b)) => {
            let find = |id: &Id| {
                project
                    .strategies
                    .iter()
                    .filter(|s| filter.strategy_id.as_ref().is_none_or(|x| x == &s.id))
                    .flat_map(|s| &s.phases)
                    .find(|p| &p.id == id)
            };
            let (Some(a), Some(b)) = (find(a), find(b)) else {
                return Err(Error::invalid(
                    "filter.phase",
                    "unknown phase in selected strategy",
                ));
            };
            let placements = |p: &domain::Phase| -> BTreeMap<Id, (Id, Option<Id>)> {
                p.teams
                    .iter()
                    .filter(|t| filter.team_id.as_ref().is_none_or(|id| id == &t.team_id))
                    .flat_map(|t| {
                        t.players
                            .iter()
                            .filter(|p| {
                                filter
                                    .player_id
                                    .as_ref()
                                    .is_none_or(|id| id == &p.player_id)
                            })
                            .map(move |p| {
                                (p.player_id.clone(), (t.team_id.clone(), p.build_id.clone()))
                            })
                    })
                    .collect()
            };
            let left = placements(a);
            let right = placements(b);
            let ids: BTreeSet<_> = left.keys().chain(right.keys()).cloned().collect();
            Some(
                ids.into_iter()
                    .filter(|id| left.get(id) != right.get(id))
                    .map(|id| PhaseDelta {
                        before_team_id: left.get(&id).map(|x| x.0.clone()),
                        after_team_id: right.get(&id).map(|x| x.0.clone()),
                        before_build_id: left.get(&id).and_then(|x| x.1.clone()),
                        after_build_id: right.get(&id).and_then(|x| x.1.clone()),
                        player_id: id,
                    })
                    .collect(),
            )
        }
        _ => None,
    };
    let comparison_phases = match (&filter.phase_a, &filter.phase_b) {
        (Some(a), Some(b)) => Some(
            [a, b]
                .into_iter()
                .filter_map(|id| phases.iter().find(|p| &p.id == id).cloned())
                .collect(),
        ),
        _ => None,
    };
    Ok(IntelligenceReport {
        revision: project.revision,
        calculation_version: 1,
        players,
        active_assignments: active,
        reserves,
        missing_roles,
        missing_loadout_labels: missing_labels,
        participation_status: counts(statuses),
        participation_sources: counts(sources),
        participation_by_player: counts(by_player),
        teams: counts(teams),
        roles: counts(roles),
        loadout_labels: counts(labels),
        availability: counts(availability),
        profile_sources: counts(profiles),
        preparation: counts(preparation),
        phases,
        phase_comparison: comparison,
        comparison_phases,
        participation,
        assignments,
        history,
    })
}
