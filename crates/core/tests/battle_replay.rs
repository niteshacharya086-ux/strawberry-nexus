use domain::{AnnotationKind, PhasePlayer, PhaseTeam, Preparation, Project};
use nexus_core::{apply, Command, Request};
use shared_types::Id;
fn id(n: u32) -> Result<Id, shared_types::Error> {
    format!("00000000-0000-0000-0000-{n:012}").parse()
}
fn fixture() -> Result<Project, Box<dyn std::error::Error>> {
    Ok(serde_json::from_str(include_str!(
        "../../../tests/fixtures/project.json"
    ))?)
}
fn run(p: &Project, command: Command) -> Result<Project, shared_types::Error> {
    Ok(apply(
        p,
        &Request {
            command_id: id(90)?,
            project_id: p.id.clone(),
            expected_revision: p.revision,
            timestamp: "2026-01-02T00:00:00Z".into(),
            command,
        },
    )?
    .project)
}
#[test]
fn duplicated_phases_are_independent_and_round_trip() -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    let phase = &mut p.strategies[0].phases[0];
    phase.teams = vec![PhaseTeam {
        team_id: id(7)?,
        players: vec![PhasePlayer {
            player_id: id(4)?,
            build_id: Some(id(6)?),
        }],
    }];
    phase.instructions = "Original instructions".into();
    phase.preparation = Preparation::Ready;
    let duplicated = run(
        &p,
        Command::DuplicatePhase {
            strategy_id: id(11)?,
            phase_id: id(12)?,
            new_id: id(80)?,
        },
    )?;
    let mut edited = duplicated.strategies[0].phases[1].clone();
    edited.teams[0].players[0].build_id = None;
    edited.instructions = "Changed".into();
    let changed = run(
        &duplicated,
        Command::PutPhase {
            strategy_id: id(11)?,
            phase: edited,
        },
    )?;
    assert_eq!(
        changed.strategies[0].phases[0].teams[0].players[0].build_id,
        Some(id(6)?)
    );
    assert_eq!(
        changed.strategies[0].phases[0].instructions,
        "Original instructions"
    );
    assert_eq!(changed.assignments, p.assignments);
    let json = nexus_core::export_json(&changed, "2026-01-02T00:00:00Z")?;
    assert_eq!(nexus_core::import_json(&json)?, changed);
    Ok(())
}
#[test]
fn rejects_invalid_phase_builds_and_referenced_phase_deletion(
) -> Result<(), Box<dyn std::error::Error>> {
    let p = fixture()?;
    let mut phase = p.strategies[0].phases[0].clone();
    phase.teams = vec![PhaseTeam {
        team_id: id(7)?,
        players: vec![PhasePlayer {
            player_id: id(4)?,
            build_id: Some(id(99)?),
        }],
    }];
    assert!(run(
        &p,
        Command::PutPhase {
            strategy_id: id(11)?,
            phase
        }
    )
    .is_err());
    assert!(run(
        &p,
        Command::RemovePhase {
            strategy_id: id(11)?,
            phase_id: id(12)?
        }
    )
    .is_err());
    Ok(())
}
#[test]
fn replay_timestamps_and_metadata_are_validated_and_serialized(
) -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.replays[0].annotations[0].kind = AnnotationKind::Bookmark;
    p.replays[0].annotations[0].screenshot_reference = Some("screens/frame.png".into());
    p.replays[0].annotations[0].time_seconds = 120.0;
    validation::validate(&p)?;
    let json = nexus_core::export_json(&p, "2026-01-02T00:00:00Z")?;
    assert_eq!(nexus_core::import_json(&json)?, p);
    for time in [-1.0, 120.001, f64::NAN, f64::INFINITY] {
        p.replays[0].annotations[0].time_seconds = time;
        assert!(validation::validate(&p).is_err());
    }
    Ok(())
}
