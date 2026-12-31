use domain::Project;
use nexus_core::{export_json, import_json};

#[test]
fn project_exports_remain_importable_above_warning_threshold(
) -> Result<(), Box<dyn std::error::Error>> {
    let project: Project =
        serde_json::from_str(include_str!("../../../tests/fixtures/project.json"))?;
    let mut json = export_json(&project, "2026-01-01T00:00:00Z")?;
    // Whitespace increases the document size without inventing domain records.
    json.extend(std::iter::repeat_n(' ', 16 * 1024 * 1024));
    assert_eq!(import_json(&json)?.id, project.id);
    Ok(())
}
