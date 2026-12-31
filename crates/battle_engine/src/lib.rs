//! Ordered strategy phase operations.
#![forbid(unsafe_code)]
use domain::{Phase, Project, Strategy};
use shared_types::{Error, Id};

/// Insert or replace a strategy.
pub fn put_strategy(project: &mut Project, strategy: Strategy) {
    if let Some(existing) = project.strategies.iter_mut().find(|s| s.id == strategy.id) {
        *existing = strategy;
    } else {
        project.strategies.push(strategy);
    }
}
/// Insert or replace a phase in its strategy.
pub fn put_phase(project: &mut Project, strategy_id: &Id, phase: Phase) -> Result<(), Error> {
    let strategy = project
        .strategies
        .iter_mut()
        .find(|s| &s.id == strategy_id)
        .ok_or_else(|| Error::NotFound {
            kind: "strategy",
            id: strategy_id.clone(),
        })?;
    if let Some(existing) = strategy.phases.iter_mut().find(|p| p.id == phase.id) {
        *existing = phase;
    } else {
        strategy.phases.push(phase);
    }
    Ok(())
}
/// Move a phase to a zero-based index, preserving other phase order.
pub fn move_phase(
    project: &mut Project,
    strategy_id: &Id,
    phase_id: &Id,
    index: usize,
) -> Result<(), Error> {
    let strategy = project
        .strategies
        .iter_mut()
        .find(|s| &s.id == strategy_id)
        .ok_or_else(|| Error::NotFound {
            kind: "strategy",
            id: strategy_id.clone(),
        })?;
    if index >= strategy.phases.len() {
        return Err(Error::invalid("index", "outside phase list"));
    }
    let from = strategy
        .phases
        .iter()
        .position(|p| &p.id == phase_id)
        .ok_or_else(|| Error::NotFound {
            kind: "phase",
            id: phase_id.clone(),
        })?;
    let phase = strategy.phases.remove(from);
    strategy.phases.insert(index, phase);
    Ok(())
}
/// Duplicate a phase by value. The caller supplies a fresh globally unique ID.
pub fn duplicate_phase(
    project: &mut Project,
    strategy_id: &Id,
    phase_id: &Id,
    new_id: Id,
) -> Result<(), Error> {
    let strategy = project
        .strategies
        .iter_mut()
        .find(|s| &s.id == strategy_id)
        .ok_or_else(|| Error::NotFound {
            kind: "strategy",
            id: strategy_id.clone(),
        })?;
    let index = strategy
        .phases
        .iter()
        .position(|p| &p.id == phase_id)
        .ok_or_else(|| Error::NotFound {
            kind: "phase",
            id: phase_id.clone(),
        })?;
    let mut copy = strategy.phases[index].clone();
    copy.id = new_id;
    copy.name = format!("{} (copy)", copy.name.chars().take(249).collect::<String>());
    strategy.phases.insert(index + 1, copy);
    Ok(())
}
/// Remove a phase. Whole-project validation protects replay references.
pub fn remove_phase(project: &mut Project, strategy_id: &Id, phase_id: &Id) -> Result<(), Error> {
    let strategy = project
        .strategies
        .iter_mut()
        .find(|s| &s.id == strategy_id)
        .ok_or_else(|| Error::NotFound {
            kind: "strategy",
            id: strategy_id.clone(),
        })?;
    if !strategy.phases.iter().any(|p| &p.id == phase_id) {
        return Err(Error::NotFound {
            kind: "phase",
            id: phase_id.clone(),
        });
    }
    strategy.phases.retain(|p| &p.id != phase_id);
    Ok(())
}
