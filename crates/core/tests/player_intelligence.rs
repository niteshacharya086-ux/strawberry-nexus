use domain::{Assignment, Participation, Project, Provenance, SourceKind};
use nexus_core::{apply, Command, Request};
use player_engine::BulkAction;
use shared_types::Id;

fn fixture() -> Result<Project, Box<dyn std::error::Error>> {
    Ok(serde_json::from_str(include_str!(
        "../../../tests/fixtures/project.json"
    ))?)
}
fn id(n: u32) -> Result<Id, shared_types::Error> {
    format!("00000000-0000-0000-0000-{n:012}").parse()
}
fn request(p: &Project, n: u32, command: Command) -> Result<Request, shared_types::Error> {
    Ok(Request {
        command_id: id(n)?,
        project_id: p.id.clone(),
        expected_revision: p.revision,
        timestamp: "2026-01-02T00:00:00Z".into(),
        command,
    })
}

#[test]
fn duplicates_include_aliases_without_merging_records() -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.players[0].nicknames = vec!["  Example Alias ".into()];
    let names = vec!["example   alias".into(), "TEST PLAYER B".into()];
    assert_eq!(player_engine::duplicates(&p, &names, None).len(), 2);
    assert_eq!(
        player_engine::duplicates(&p, &names, Some(&p.players[0].id)),
        vec![p.players[1].id.clone()]
    );
    assert_eq!(p.players.len(), 2);
    Ok(())
}

#[test]
fn removal_preserves_builds_markers_and_assignment_history(
) -> Result<(), Box<dyn std::error::Error>> {
    let p = fixture()?;
    let player = p.players[0].id.clone();
    let assignment = p.assignments[0].clone();
    let unassigned = apply(
        &p,
        &request(
            &p,
            100,
            Command::Unassign {
                player_id: player.clone(),
            },
        )?,
    )?
    .project;
    let assigned = apply(
        &unassigned,
        &request(&unassigned, 101, Command::Assign { assignment })?,
    )?
    .project;
    let removed = apply(
        &assigned,
        &request(
            &assigned,
            102,
            Command::BulkPlayers {
                player_ids: vec![player.clone()],
                action: BulkAction::Remove,
            },
        )?,
    )?
    .project;
    assert!(removed.players[0].removed);
    assert!(removed.assignments.is_empty());
    assert_eq!(removed.assignment_history.len(), 3);
    assert_eq!(removed.builds, p.builds);
    assert_eq!(removed.boards, p.boards);
    assert!(apply(
        &removed,
        &request(
            &removed,
            103,
            Command::RemoveBuild {
                id: id(6)?,
                detach: true
            }
        )?
    )
    .is_err());
    assert!(apply(
        &removed,
        &request(
            &removed,
            104,
            Command::Assign {
                assignment: Assignment {
                    player_id: player.clone(),
                    team_id: id(7)?,
                    build_id: None
                }
            }
        )?
    )
    .is_err());
    let restored = apply(
        &removed,
        &request(
            &removed,
            105,
            Command::BulkPlayers {
                player_ids: vec![player],
                action: BulkAction::Restore,
            },
        )?,
    )?
    .project;
    assert!(!restored.players[0].removed);
    assert!(restored.assignments.is_empty());
    Ok(())
}

#[test]
fn validates_ownership_sources_and_atomic_imports() -> Result<(), Box<dyn std::error::Error>> {
    let p = fixture()?;
    let mut invalid = p.clone();
    invalid.players[1].active_build_id = Some(id(6)?);
    assert!(validation::validate(&invalid).is_err());
    invalid = p.clone();
    invalid.players[0].source = Some(Provenance {
        kind: SourceKind::Calculated,
        recorded_at: "2026-01-02T00:00:00Z".into(),
        note: String::new(),
    });
    assert!(validation::validate(&invalid).is_err());
    let record = Participation {
        id: id(110)?,
        player_id: p.players[0].id.clone(),
        event_name: "Fixture".into(),
        occurred_at: "2026-01-02T00:00:00Z".into(),
        status: "Recorded".into(),
        notes: String::new(),
        source: Some(Provenance {
            kind: SourceKind::Observed,
            recorded_at: "2026-01-02T00:00:00Z".into(),
            note: "Session notes".into(),
        }),
    };
    let next = apply(&p, &request(&p, 111, Command::PutParticipation { record })?)?.project;
    assert_eq!(next.participation.len(), 1);
    let duplicate = Command::ImportPlayers {
        players: vec![p.players[0].clone()],
        builds: vec![],
        participation: vec![],
        history: vec![],
    };
    assert!(apply(&next, &request(&next, 112, duplicate)?).is_err());
    assert_eq!(next.players.len(), 2);
    Ok(())
}

#[test]
fn edits_preserve_source_history_and_bulk_updates_are_atomic(
) -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    let observed = Provenance {
        kind: SourceKind::Observed,
        recorded_at: "2026-01-01T00:00:00Z".into(),
        note: "Session notes".into(),
    };
    p.players[0].source = Some(observed.clone());
    let mut edited = p.players[0].clone();
    edited.notes = "Updated".into();
    edited.source = Some(Provenance {
        kind: SourceKind::Manual,
        recorded_at: "2026-01-02T00:00:00Z".into(),
        note: String::new(),
    });
    let next = apply(
        &p,
        &request(&p, 120, Command::PutPlayer { player: edited })?,
    )?
    .project;
    assert_eq!(next.players[0].source_history, vec![observed]);
    let invalid = Command::BulkPlayers {
        player_ids: vec![next.players[0].id.clone(), id(999)?],
        action: BulkAction::AddTag {
            tag: "Practice".into(),
        },
    };
    assert!(apply(&next, &request(&next, 121, invalid)?).is_err());
    assert!(next.players[0].tags.is_empty());
    Ok(())
}
