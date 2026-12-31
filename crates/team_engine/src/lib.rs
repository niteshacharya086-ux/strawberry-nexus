//! Team assignment rules and deterministic, explainable composition scoring.
#![forbid(unsafe_code)]
use domain::{Assignment, Availability, Placement, Player, Project, RoleTarget, Team};
use serde::{Deserialize, Serialize};
use shared_types::{Error, Id};
use std::collections::{BTreeMap, BTreeSet};
mod composition;
pub use composition::{analyze_team, suggest_team, Suggestion, TeamAnalysis};

/// Insert or replace a team. Validate the project after changing capacity.
pub fn put_team(project: &mut Project, team: Team) {
    if let Some(existing) = project.teams.iter_mut().find(|t| t.id == team.id) {
        *existing = team;
    } else {
        project.teams.push(team);
    }
}
/// Assign an unplaced player. Moving an existing placement requires explicit confirmation.
pub fn assign(project: &mut Project, assignment: Assignment) -> Result<(), Error> {
    place(
        project,
        &[Placement {
            team_id: assignment.team_id,
            player_id: assignment.player_id,
            build_id: assignment.build_id,
            reserve: false,
        }],
        false,
    )
}
/// Place a batch atomically. Existing placements require explicit move confirmation.
pub fn place(
    project: &mut Project,
    placements: &[Placement],
    confirm_moves: bool,
) -> Result<(), Error> {
    let mut seen = BTreeSet::new();
    let players: BTreeMap<_, _> = project.players.iter().map(|p| (&p.id, p)).collect();
    let teams: BTreeMap<_, _> = project.teams.iter().map(|t| (&t.id, t)).collect();
    let builds: BTreeMap<_, _> = project
        .builds
        .iter()
        .map(|b| (&b.id, &b.player_id))
        .collect();
    let existing: BTreeMap<_, _> = project
        .assignments
        .iter()
        .map(|a| (&a.player_id, (a, false)))
        .chain(project.reserves.iter().map(|a| (&a.player_id, (a, true))))
        .collect();
    for placement in placements {
        if !seen.insert(placement.player_id.clone()) {
            return Err(Error::invalid("placements", "duplicate player"));
        }
        let player = players
            .get(&placement.player_id)
            .ok_or_else(|| Error::NotFound {
                kind: "player",
                id: placement.player_id.clone(),
            })?;
        let team = teams
            .get(&placement.team_id)
            .ok_or_else(|| Error::NotFound {
                kind: "team",
                id: placement.team_id.clone(),
            })?;
        if player.removed
            || player.availability == Availability::Unavailable
            || (player.availability == Availability::Unknown && !team.rules.allow_unknown)
        {
            return Err(Error::Rejected(
                "player is unavailable under the team rules".into(),
            ));
        }
        if let Some(id) = &placement.build_id {
            if builds.get(id).copied() != Some(&placement.player_id) {
                return Err(Error::Rejected(
                    "build belongs to another player or is missing".into(),
                ));
            }
        }
        if let Some((old, reserve)) = existing.get(&placement.player_id) {
            if !confirm_moves
                && (old.team_id != placement.team_id
                    || old.build_id != placement.build_id
                    || *reserve != placement.reserve)
            {
                return Err(Error::Rejected(
                    "player already placed; confirm the move explicitly".into(),
                ));
            }
        }
    }
    let mut active = project.assignments.clone();
    let mut reserves = project.reserves.clone();
    active.retain(|a| !seen.contains(&a.player_id));
    reserves.retain(|a| !seen.contains(&a.player_id));
    for p in placements {
        let assignment = Assignment {
            team_id: p.team_id.clone(),
            player_id: p.player_id.clone(),
            build_id: p.build_id.clone(),
        };
        if p.reserve {
            reserves.push(assignment);
        } else {
            active.push(assignment);
        }
    }
    let mut counts = BTreeMap::<&Id, usize>::new();
    for a in &active {
        *counts.entry(&a.team_id).or_default() += 1;
    }
    for (id, count) in counts {
        if teams.get(id).is_some_and(|team| count > team.capacity) {
            return Err(Error::Rejected("team is full".into()));
        }
    }
    project.assignments = active;
    project.reserves = reserves;
    Ok(())
}
/// Remove an assignment if present.
pub fn unassign(project: &mut Project, player_id: &Id) {
    project.assignments.retain(|a| &a.player_id != player_id);
    project.reserves.retain(|a| &a.player_id != player_id);
}
/// Scores describe entered data, and are not predictions of player performance.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Score {
    pub coverage: Option<f64>,
    pub availability: Option<f64>,
    pub balance: Option<f64>,
    pub total: Option<f64>,
}

// Maximum bipartite matching prevents one multi-role player filling multiple slots.
fn role_matching(team: &Team, players: &[&Player]) -> (usize, Vec<RoleTarget>) {
    let slots: Vec<&Id> = team
        .desired_roles
        .iter()
        .flat_map(|target| std::iter::repeat_n(&target.role_id, target.count.min(team.capacity)))
        .collect();
    let mut player_slot: Vec<Option<usize>> = vec![None; players.len()];
    let mut slot_player: Vec<Option<usize>> = vec![None; slots.len()];
    let mut matched = 0;
    for start in 0..slots.len() {
        let mut queue = std::collections::VecDeque::from([start]);
        let mut seen_slots = vec![false; slots.len()];
        let mut parent: Vec<Option<usize>> = vec![None; players.len()];
        seen_slots[start] = true;
        let mut free = None;
        while let Some(slot) = queue.pop_front() {
            for (p, player) in players.iter().enumerate() {
                if parent[p].is_some() || !player.role_ids.contains(slots[slot]) {
                    continue;
                }
                parent[p] = Some(slot);
                match player_slot[p] {
                    None => {
                        free = Some(p);
                        break;
                    }
                    Some(next) if !seen_slots[next] => {
                        seen_slots[next] = true;
                        queue.push_back(next);
                    }
                    _ => {}
                }
            }
            if free.is_some() {
                break;
            }
        }
        if let Some(mut p) = free {
            while let Some(slot) = parent[p] {
                let previous = slot_player[slot];
                slot_player[slot] = Some(p);
                player_slot[p] = Some(slot);
                match previous {
                    Some(old) => p = old,
                    None => break,
                }
            }
            matched += 1;
        }
    }
    let mut missing = BTreeMap::<Id, usize>::new();
    for (slot, player) in slot_player.iter().enumerate() {
        if player.is_none() {
            *missing.entry(slots[slot].clone()).or_default() += 1;
        }
    }
    (
        matched,
        missing
            .into_iter()
            .map(|(role_id, count)| RoleTarget { role_id, count })
            .collect(),
    )
}
fn fulfilled_slots(team: &Team, players: &[&Player]) -> usize {
    role_matching(team, players).0
}

/// Propose up to `limit` unassigned players for unmet role slots.
/// Suggestions never modify the project. Unknown availability is allowed, and
/// explicitly unavailable players are excluded. Ties use stable IDs.
pub fn suggest(project: &Project, limit: usize) -> Result<Vec<Assignment>, Error> {
    if limit > 100 {
        return Err(Error::invalid("limit", "must be at most 100"));
    }
    let mut working = project.clone();
    let mut suggestions = Vec::new();
    let mut teams: Vec<_> = project.teams.iter().collect();
    teams.sort_by_key(|team| &team.id);
    for team in teams {
        for suggestion in suggest_team(&working, &team.id, limit.saturating_sub(suggestions.len()))?
        {
            let assignment = Assignment {
                team_id: team.id.clone(),
                player_id: suggestion.player_id,
                build_id: suggestion.build_id,
            };
            working.assignments.push(assignment.clone());
            suggestions.push(assignment);
        }
    }
    Ok(suggestions)
}
/// Evaluate a validated project. Missing components are omitted from the weighted total.
pub fn evaluate(project: &Project) -> Score {
    let players: BTreeMap<_, _> = project.players.iter().map(|p| (&p.id, p)).collect();
    let mut requested = 0usize;
    let mut fulfilled = 0usize;
    let mut sizes = Vec::new();
    let mut capacity = 0usize;
    let mut known = 0usize;
    let mut available = 0usize;
    for team in &project.teams {
        let members: Vec<_> = project
            .assignments
            .iter()
            .filter(|a| a.team_id == team.id)
            .filter_map(|a| players.get(&a.player_id).copied())
            .collect();
        capacity = capacity.saturating_add(team.capacity);
        sizes.push((members.len(), team.capacity));
        for player in &members {
            if player.availability != Availability::Unknown {
                known += 1;
                if player.availability == Availability::Available {
                    available += 1;
                }
            }
        }
        let mut used = BTreeSet::new();
        for target in &team.desired_roles {
            if !used.insert(&target.role_id) {
                continue;
            }
            requested = requested.saturating_add(target.count);
        }
        fulfilled = fulfilled.saturating_add(fulfilled_slots(team, &members));
    }
    let coverage = (requested > 0).then_some(fulfilled as f64 / requested as f64);
    let availability = (known > 0).then_some(available as f64 / known as f64);
    let balance = (capacity > 0 && sizes.iter().any(|(n, _)| *n > 0)).then(|| {
        let total: usize = sizes.iter().map(|(n, _)| *n).sum();
        let deviation: f64 = sizes
            .iter()
            .map(|(n, c)| (*n as f64 - total as f64 * *c as f64 / capacity as f64).abs())
            .sum();
        (1.0 - deviation / capacity as f64).clamp(0.0, 1.0)
    });
    let mut weight = 0.0;
    let mut sum = 0.0;
    for (component, w) in [(coverage, 0.5), (availability, 0.3), (balance, 0.2)] {
        if let Some(value) = component {
            sum += value * w;
            weight += w;
        }
    }
    Score {
        coverage,
        availability,
        balance,
        total: (weight > 0.0).then_some(sum / weight),
    }
}
