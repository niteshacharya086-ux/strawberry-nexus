//! Cross-crate tests using synthetic, non-game-specific records.
use domain::Project;
use nexus_core::{apply, Command, History, Request};
use shared_types::{Error, Point};

#[test]
fn suggestions_are_stable_and_do_not_modify_input() -> Result<(), Box<dyn std::error::Error>> {
    let mut project = fixture()?;
    project.assignments.clear();
    let original = project.clone();
    let suggestions = team_engine::suggest(&project, 10)?;
    assert_eq!(suggestions.len(), 1);
    assert_eq!(suggestions[0].player_id, id(4)?);
    assert_eq!(project, original);
    assert!(team_engine::suggest(&project, 101).is_err());
    Ok(())
}

#[test]
fn timestamp_and_geometry_validation() -> Result<(), Box<dyn std::error::Error>> {
    assert!(shared_types::validate_timestamp("2024-02-29T23:59:59.123Z").is_ok());
    assert!(shared_types::validate_timestamp("2025-02-29T23:59:59Z").is_err());
    let mut project = fixture()?;
    project.boards[0].layers[0].elements[0].kind = domain::ElementKind::Text {
        text: "Label".into(),
        position: Point {
            x: f64::NAN,
            y: 0.5,
        },
    };
    assert!(validation::validate(&project).is_err());
    Ok(())
}

#[test]
fn build_attributes_require_matching_definitions() -> Result<(), Box<dyn std::error::Error>> {
    let mut project = fixture()?;
    project
        .guild
        .attribute_definitions
        .push(domain::AttributeDefinition {
            key: "test-range".into(),
            version: 1,
            min: 0.0,
            max: 1.0,
        });
    project.builds[0].attributes.insert(
        "test-range".into(),
        domain::AttributeValue {
            definition_version: 1,
            value: 0.5,
        },
    );
    validation::validate(&project)?;
    project.builds[0]
        .attributes
        .get_mut("test-range")
        .ok_or("missing test attribute")?
        .definition_version = 2;
    assert!(validation::validate(&project).is_err());
    Ok(())
}

#[test]
fn portable_json_round_trip_and_version_rejection() -> Result<(), Box<dyn std::error::Error>> {
    let project = fixture()?;
    let json = nexus_core::export_json(&project, "2026-01-02T00:00:00Z")?;
    assert_eq!(nexus_core::import_json(&json)?, project);
    let mut file: serde_json::Value = serde_json::from_str(&json)?;
    file["formatVersion"] = serde_json::json!(1);
    file["project"]
        .as_object_mut()
        .ok_or("missing project")?
        .remove("externalVideos");
    assert_eq!(nexus_core::import_json(&file.to_string())?, project);
    file["formatVersion"] = serde_json::json!(8);
    assert!(nexus_core::import_json(&file.to_string()).is_err());
    assert!(nexus_core::import_json("{").is_err());
    Ok(())
}

#[test]
fn external_video_references_round_trip_without_media() -> Result<(), Box<dyn std::error::Error>> {
    let mut project = fixture()?;
    project.external_videos.push(domain::ExternalVideo {
        id: id(101)?,
        name: "Practice recording".into(),
        location: "recordings/practice.mp4".into(),
    });
    let json = nexus_core::export_json(&project, "2026-01-02T00:00:00Z")?;
    assert_eq!(nexus_core::import_json(&json)?, project);
    let file: serde_json::Value = serde_json::from_str(&json)?;
    assert_eq!(file["mediaIncluded"], false);
    project.external_videos[0].location.clear();
    assert!(validation::validate(&project).is_err());
    Ok(())
}

fn fixture() -> Result<Project, Box<dyn std::error::Error>> {
    Ok(serde_json::from_str(include_str!(
        "../../../tests/fixtures/project.json"
    ))?)
}
fn id(n: u32) -> Result<shared_types::Id, Error> {
    format!("00000000-0000-0000-0000-{n:012}").parse()
}
fn request(project: &Project, command: Command) -> Result<Request, Error> {
    Ok(Request {
        command_id: id(100)?,
        project_id: project.id.clone(),
        expected_revision: project.revision,
        timestamp: "2026-01-02T00:00:00Z".into(),
        command,
    })
}
#[test]
fn fixture_and_serialization() -> Result<(), Box<dyn std::error::Error>> {
    let project = fixture()?;
    validation::validate(&project)?;
    let restored: Project = serde_json::from_str(&serde_json::to_string(&project)?)?;
    assert_eq!(project, restored);
    let report = analytics_engine::report(&project);
    assert_eq!(report.player_count, 2);
    assert_eq!(report.assigned_count, 1);
    assert_eq!(report.phase_seconds, 60.0);
    assert_eq!(report.annotation_count, 1);
    assert_eq!(report.composition.coverage, Some(1.0));
    assert_eq!(report.composition.availability, Some(1.0));
    Ok(())
}
#[test]
fn atomic_commands_and_history() -> Result<(), Box<dyn std::error::Error>> {
    let project = fixture()?;
    let edit = request(
        &project,
        Command::Rename {
            name: "Updated".into(),
        },
    )?;
    let change = apply(&project, &edit)?;
    assert_eq!(project.name, "Fixture project");
    assert_eq!(change.project.revision, 1);
    assert!(matches!(
        apply(&change.project, &edit),
        Err(Error::Conflict { .. })
    ));
    let bad = request(&project, Command::Rename { name: " ".into() })?;
    assert!(apply(&project, &bad).is_err());
    let mut history = History::new(2);
    history.record(project);
    let undone = history.undo(&change.project, "2026-01-03T00:00:00Z")?;
    assert_eq!(undone.name, "Fixture project");
    assert_eq!(undone.revision, 2);
    let redone = history.redo(&undone, "2026-01-04T00:00:00Z")?;
    assert_eq!(redone.name, "Updated");
    assert_eq!(redone.revision, 3);
    Ok(())
}
#[test]
fn references_and_assignment_rules() -> Result<(), Box<dyn std::error::Error>> {
    let project = fixture()?;
    let mut invalid = project.clone();
    invalid.players[0].role_ids.push(id(999)?);
    assert!(validation::validate(&invalid).is_err());
    let bad = request(
        &project,
        Command::Assign {
            assignment: domain::Assignment {
                team_id: id(7)?,
                player_id: id(5)?,
                build_id: Some(id(6)?),
            },
        },
    )?;
    assert!(apply(&project, &bad).is_err());
    let remove = request(
        &project,
        Command::RemoveBuild {
            id: id(6)?,
            detach: false,
        },
    )?;
    assert!(apply(&project, &remove).is_err());
    let detach = request(
        &project,
        Command::RemoveBuild {
            id: id(6)?,
            detach: true,
        },
    )?;
    let next = apply(&project, &detach)?.project;
    assert!(next.builds.is_empty());
    assert!(next.assignments[0].build_id.is_none());
    Ok(())
}
#[test]
fn geometry_and_phase_order() -> Result<(), Box<dyn std::error::Error>> {
    let mut project = fixture()?;
    let point = Point { x: 0.4, y: 0.6 };
    assert_eq!(
        map_engine::hit_test(&project.boards[0], point, 0.01)?,
        Some(id(10)?)
    );
    project.boards[0].layers[0].locked = true;
    assert_eq!(map_engine::hit_test(&project.boards[0], point, 0.01)?, None);
    let edit = request(
        &project,
        Command::RemoveElement {
            board_id: id(8)?,
            layer_id: id(9)?,
            id: id(10)?,
        },
    )?;
    assert!(apply(&project, &edit).is_err());
    project.boards[0].layers[0].locked = false;
    let mut phase = project.strategies[0].phases[0].clone();
    phase.id = id(16)?;
    let add = request(
        &project,
        Command::PutPhase {
            strategy_id: id(11)?,
            phase,
        },
    )?;
    let next = apply(&project, &add)?.project;
    let move_phase = request(
        &next,
        Command::MovePhase {
            strategy_id: id(11)?,
            phase_id: id(16)?,
            index: 0,
        },
    )?;
    let reordered = apply(&next, &move_phase)?.project;
    assert_eq!(reordered.strategies[0].phases[0].id, id(16)?);
    Ok(())
}
