use domain::{Affine, Project};
use nexus_core::{apply, Command, Request};
use shared_types::{Id, Point};

fn id(n: u32) -> Result<Id, shared_types::Error> {
    format!("00000000-0000-0000-0000-{n:012}").parse()
}
fn fixture() -> Result<Project, Box<dyn std::error::Error>> {
    Ok(serde_json::from_str(include_str!(
        "../../../tests/fixtures/project.json"
    ))?)
}
fn command(p: &Project, command: Command) -> Result<Project, Box<dyn std::error::Error>> {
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
fn transformed_hits_and_locks() -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    let board = &mut p.boards[0];
    board.layers[0].elements[0].transform = Some(Affine {
        a: 1.,
        b: 0.,
        c: 0.,
        d: 1.,
        e: 0.2,
        f: 0.,
    });
    assert_eq!(
        map_engine::hit_test(board, Point { x: 0.6, y: 0.6 }, 0.001)?,
        Some(id(10)?)
    );
    assert_eq!(
        map_engine::hit_test(board, Point { x: 0.4, y: 0.6 }, 0.001)?,
        None
    );
    board.layers[0].elements[0].locked = true;
    assert_eq!(
        map_engine::hit_test(board, Point { x: 0.6, y: 0.6 }, 0.001)?,
        None
    );
    let mut changed = board.clone();
    changed.layers[0].elements.clear();
    assert!(map_engine::put_board(&mut p, changed).is_err());
    Ok(())
}
#[test]
fn versions_are_immutable_and_round_trip() -> Result<(), Box<dyn std::error::Error>> {
    let p = fixture()?;
    let versioned = command(
        &p,
        Command::SaveMapVersion {
            id: id(80)?,
            board_id: id(8)?,
            name: "Snapshot".into(),
        },
    )?;
    let mut edited = versioned.boards[0].clone();
    edited.name = "Changed".into();
    let updated = command(&versioned, Command::PutBoard { board: edited })?;
    assert_eq!(updated.map_versions[0].board.name, "Board A");
    let json = nexus_core::export_json(&updated, "2026-01-02T00:00:00Z")?;
    let restored = nexus_core::import_json(&json)?;
    assert_eq!(
        restored.map_versions[0].board,
        updated.map_versions[0].board
    );
    Ok(())
}
#[test]
fn rejects_singular_transforms_and_locked_layer_edits() -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.boards[0].layers[0].elements[0].transform = Some(Affine {
        a: 0.,
        b: 0.,
        c: 0.,
        d: 1.,
        e: 0.,
        f: 0.,
    });
    assert!(validation::validate(&p).is_err());
    let mut p = fixture()?;
    p.boards[0].layers[0].locked = true;
    let mut edited = p.boards[0].clone();
    edited.layers[0].elements.clear();
    assert!(map_engine::put_board(&mut p, edited).is_err());
    Ok(())
}
