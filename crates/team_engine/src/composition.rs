//! Read-only composition reports and deterministic suggestions.
use super::role_matching;
use domain::{Availability, Project, RoleTarget};
use serde::Serialize;
use shared_types::{Error, Id};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompositionIssue {
    pub code: String,
    pub player_id: Option<Id>,
    pub message: String,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelCount {
    pub label: String,
    pub count: usize,
    pub target: usize,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamAnalysis {
    pub team_id: Id,
    pub size: usize,
    pub capacity: usize,
    pub reserves: usize,
    pub roles: Vec<RoleTarget>,
    pub missing_roles: Vec<RoleTarget>,
    pub weapons: Vec<LabelCount>,
    pub issues: Vec<CompositionIssue>,
    pub score: Option<f64>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub player_id: Id,
    pub build_id: Option<Id>,
    pub matched_role_ids: Vec<Id>,
    pub reason: String,
}

/// Analyze without modifying confirmed placements. Each player fills at most one role slot.
pub fn analyze_team(project: &Project, team_id: &Id) -> Result<TeamAnalysis, Error> {
    let team = project
        .teams
        .iter()
        .find(|t| &t.id == team_id)
        .ok_or_else(|| Error::NotFound {
            kind: "team",
            id: team_id.clone(),
        })?;
    let players: BTreeMap<_, _> = project.players.iter().map(|p| (&p.id, p)).collect();
    let builds: BTreeMap<_, _> = project.builds.iter().map(|b| (&b.id, b)).collect();
    let mut occurrences = BTreeMap::<&Id, usize>::new();
    for a in project.assignments.iter().chain(project.reserves.iter()) {
        *occurrences.entry(&a.player_id).or_default() += 1;
    }
    let mut issues = Vec::new();
    let mut members = Vec::new();
    let mut weapons = BTreeMap::<String, LabelCount>::new();
    let mut role_counts = BTreeMap::<Id, usize>::new();
    let mut available = 0usize;
    let mut reserves = 0;
    for (a, reserve) in project
        .assignments
        .iter()
        .map(|a| (a, false))
        .chain(project.reserves.iter().map(|a| (a, true)))
    {
        let duplicate = occurrences
            .get(&a.player_id)
            .is_some_and(|count| *count > 1);
        if &a.team_id != team_id {
            continue;
        }
        let mut issue = |code: &str, message: &str| {
            issues.push(CompositionIssue {
                code: code.into(),
                player_id: Some(a.player_id.clone()),
                message: message.into(),
            })
        };
        if duplicate {
            issue("duplicate_assignment", "Player has multiple placements.");
        }
        let Some(player) = players.get(&a.player_id) else {
            issue("missing_player", "Player record is missing.");
            continue;
        };
        if player.removed {
            issue("removed_player", "Player is removed.");
        }
        if player.availability == Availability::Unavailable {
            issue("unavailable", "Player is unavailable.");
        }
        if player.availability == Availability::Unknown {
            issue("unknown_availability", "Player availability is unknown.");
        }
        let build = a.build_id.as_ref().and_then(|id| builds.get(id).copied());
        if a.build_id.is_some() && build.is_none_or(|b| b.player_id != a.player_id) {
            issue(
                "build_conflict",
                "Selected build is missing or belongs to another player.",
            );
        }
        if reserve {
            reserves += 1;
            continue;
        }
        members.push(*player);
        if player.availability == Availability::Available {
            available += 1;
        }
        for role in &player.role_ids {
            *role_counts.entry(role.clone()).or_default() += 1;
        }
        // Count each supplied label once per member. No labels are inferred.
        let labels = build
            .filter(|b| !b.weapon_labels.is_empty())
            .map(|b| &b.weapon_labels)
            .unwrap_or(&player.weapon_labels);
        let mut counted = BTreeSet::new();
        for label in labels {
            let key = label.trim().to_lowercase();
            if counted.insert(key.clone()) {
                weapons
                    .entry(key)
                    .or_insert_with(|| LabelCount {
                        label: label.clone(),
                        count: 0,
                        target: 0,
                    })
                    .count += 1;
            }
        }
    }
    let (matched, missing_roles) = role_matching(team, &members);
    let requested: usize = team.desired_roles.iter().map(|r| r.count).sum();
    for missing in &missing_roles {
        issues.push(CompositionIssue {
            code: "missing_role".into(),
            player_id: None,
            message: format!(
                "{} unfilled role slot(s) for {}.",
                missing.count, missing.role_id
            ),
        });
    }
    if members.len() > team.capacity {
        issues.push(CompositionIssue {
            code: "over_capacity".into(),
            player_id: None,
            message: "Team exceeds capacity.".into(),
        });
    }
    let mut weapon_requested = 0usize;
    let mut weapon_matched = 0usize;
    for target in &team.rules.weapon_targets {
        let entry = weapons
            .entry(target.label.trim().to_lowercase())
            .or_insert_with(|| LabelCount {
                label: target.label.clone(),
                count: 0,
                target: 0,
            });
        entry.target = target.count;
        weapon_requested += target.count;
        weapon_matched += entry.count.min(target.count);
    }
    let components = [
        (
            (requested > 0).then_some(matched as f64 / requested as f64),
            team.rules.role_weight,
        ),
        (
            (!members.is_empty()).then_some(available as f64 / members.len() as f64),
            team.rules.availability_weight,
        ),
        (
            (weapon_requested > 0).then_some(weapon_matched as f64 / weapon_requested as f64),
            team.rules.weapon_weight,
        ),
    ];
    let mut weight = 0u64;
    let mut sum = 0.0;
    for (value, w) in components {
        if let Some(value) = value {
            weight += u64::from(w);
            sum += value * f64::from(w);
        }
    }
    Ok(TeamAnalysis {
        team_id: team.id.clone(),
        size: members.len(),
        capacity: team.capacity,
        reserves,
        roles: role_counts
            .into_iter()
            .map(|(role_id, count)| RoleTarget { role_id, count })
            .collect(),
        missing_roles,
        weapons: weapons.into_values().collect(),
        issues,
        score: (weight > 0).then_some(sum / weight as f64),
    })
}

/// Suggest unplaced players only. Each suggestion explains the role match and never commits it.
pub fn suggest_team(
    project: &Project,
    team_id: &Id,
    limit: usize,
) -> Result<Vec<Suggestion>, Error> {
    if limit > 100 {
        return Err(Error::invalid("limit", "must be at most 100"));
    }
    let team = project
        .teams
        .iter()
        .find(|t| &t.id == team_id)
        .ok_or_else(|| Error::NotFound {
            kind: "team",
            id: team_id.clone(),
        })?;
    let report = analyze_team(project, team_id)?;
    let placed: BTreeSet<_> = project
        .assignments
        .iter()
        .chain(project.reserves.iter())
        .map(|a| &a.player_id)
        .collect();
    let mut missing: BTreeMap<_, _> = report
        .missing_roles
        .into_iter()
        .map(|r| (r.role_id, r.count))
        .collect();
    let mut candidates: Vec<_> = project
        .players
        .iter()
        .filter(|p| {
            !p.removed
                && !placed.contains(&p.id)
                && (p.availability == Availability::Available
                    || (team.rules.allow_unknown && p.availability == Availability::Unknown))
        })
        .collect();
    candidates.sort_by_key(|p| (p.availability != Availability::Available, &p.id));
    let mut suggestions = Vec::new();
    let slots = team.capacity.saturating_sub(report.size).min(limit);
    for player in candidates {
        if suggestions.len() >= slots {
            break;
        }
        let matched: Vec<_> = player
            .role_ids
            .iter()
            .filter(|r| missing.get(*r).is_some_and(|n| *n > 0))
            .cloned()
            .collect();
        if !team.desired_roles.is_empty() && matched.is_empty() {
            continue;
        }
        if let Some(role) = matched.first() {
            if let Some(count) = missing.get_mut(role) {
                *count -= 1;
            }
        }
        suggestions.push(Suggestion {
            player_id: player.id.clone(),
            build_id: player.active_build_id.clone(),
            reason: if matched.is_empty() {
                "Open slot; no missing role target matched.".into()
            } else {
                "Matches an unfilled role slot.".into()
            },
            matched_role_ids: matched,
        });
    }
    Ok(suggestions)
}
