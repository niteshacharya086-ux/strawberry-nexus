use domain::{Availability, Placement, Project};
use nexus_core::{apply, Command, Request};
use shared_types::Id;
fn fixture() -> Result<Project, Box<dyn std::error::Error>> {
    Ok(serde_json::from_str(include_str!(
        "../../../tests/fixtures/project.json"
    ))?)
}
fn id(n: u32) -> Result<Id, shared_types::Error> {
    format!("00000000-0000-0000-0000-{n:012}").parse()
}
fn request(p: &Project, command: Command) -> Result<Request, shared_types::Error> {
    Ok(Request {
        command_id: id(100)?,
        project_id: p.id.clone(),
        expected_revision: p.revision,
        timestamp: "2026-01-02T00:00:00Z".into(),
        command,
    })
}
#[test]
fn confirmed_placements_are_protected_and_batches_are_atomic(
) -> Result<(), Box<dyn std::error::Error>> {
    let p = fixture()?;
    let placement = Placement {
        team_id: id(7)?,
        player_id: id(4)?,
        build_id: Some(id(6)?),
        reserve: true,
    };
    let cmd = |confirm_moves| Command::PlacePlayers {
        placements: vec![placement.clone()],
        confirm_moves,
    };
    assert!(apply(&p, &request(&p, cmd(false))?).is_err());
    assert_eq!(p.assignments.len(), 1);
    let moved = apply(&p, &request(&p, cmd(true))?)?.project;
    assert!(moved.assignments.is_empty());
    assert_eq!(moved.reserves.len(), 1);
    assert!(moved.assignment_history[0].reserve);
    let duplicate = Command::PlacePlayers {
        placements: vec![placement.clone(), placement],
        confirm_moves: true,
    };
    assert!(apply(&p, &request(&p, duplicate)?).is_err());
    Ok(())
}
#[test]
fn reports_roles_labels_availability_and_duplicates() -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.players[0].weapon_labels = vec!["Label A".into(), "label a".into()];
    p.players[0].availability = Availability::Unavailable;
    p.teams[0].rules.weapon_targets.push(domain::LabelTarget {
        label: "Label A".into(),
        count: 1,
    });
    let r = team_engine::analyze_team(&p, &id(7)?)?;
    assert_eq!(r.size, 1);
    assert!(r.missing_roles.is_empty());
    assert_eq!(r.weapons[0].count, 1);
    assert!(r.issues.iter().any(|i| i.code == "unavailable"));
    p.reserves.push(p.assignments[0].clone());
    let r = team_engine::analyze_team(&p, &id(7)?)?;
    assert!(r.issues.iter().any(|i| i.code == "duplicate_assignment"));
    assert!(validation::validate(&p).is_err());
    Ok(())
}
#[test]
fn suggestions_exclude_placed_and_unavailable_and_explain_missing_roles(
) -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.assignments.clear();
    let r = team_engine::suggest_team(&p, &id(7)?, 10)?;
    assert_eq!(r.len(), 1);
    assert_eq!(r[0].player_id, id(4)?);
    assert!(!r[0].matched_role_ids.is_empty());
    p.players[0].availability = Availability::Unavailable;
    assert!(team_engine::suggest_team(&p, &id(7)?, 10)?.is_empty());
    p.players[0].availability = Availability::Unknown;
    p.teams[0].rules.allow_unknown = false;
    assert!(team_engine::suggest_team(&p, &id(7)?, 10)?.is_empty());
    assert!(team_engine::suggest_team(&p, &id(7)?, 101).is_err());
    Ok(())
}
#[test]
fn validates_weights_targets_capacity_and_build_ownership() -> Result<(), Box<dyn std::error::Error>>
{
    let p = fixture()?;
    let mut invalid = p.clone();
    invalid.teams[0].rules.role_weight = 0;
    invalid.teams[0].rules.availability_weight = 0;
    invalid.teams[0].rules.weapon_weight = 0;
    assert!(validation::validate(&invalid).is_err());
    invalid = p.clone();
    invalid.teams[0].capacity = 0;
    assert!(validation::validate(&invalid).is_err());
    invalid = p.clone();
    invalid.teams[0].rules.weapon_targets = vec![
        domain::LabelTarget {
            label: "A".into(),
            count: 1,
        },
        domain::LabelTarget {
            label: "a".into(),
            count: 1,
        },
    ];
    assert!(validation::validate(&invalid).is_err());
    let place = Command::PlacePlayers {
        placements: vec![Placement {
            team_id: id(7)?,
            player_id: id(5)?,
            build_id: Some(id(6)?),
            reserve: false,
        }],
        confirm_moves: false,
    };
    assert!(apply(&p, &request(&p, place)?).is_err());
    Ok(())
}
