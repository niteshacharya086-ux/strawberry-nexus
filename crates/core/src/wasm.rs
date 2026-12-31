//! JavaScript boundary. Domain failures are returned as result envelopes.
use super::{apply, Request};
use domain::{Board, Project};
use serde::{de::DeserializeOwned, Serialize};
use shared_types::{Error, Point};
use wasm_bindgen::prelude::*;

#[derive(Serialize)]
struct Issue {
    code: String,
    path: String,
    message: String,
}
#[derive(Serialize)]
struct Outcome<T> {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    value: Option<T>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    issues: Vec<Issue>,
}
fn issue(error: Error) -> Issue {
    let (code, path) = match &error {
        Error::Invalid { path, .. } => ("invalid", path.clone()),
        Error::NotFound { .. } => ("not_found", String::new()),
        Error::Duplicate(_) => ("duplicate", String::new()),
        Error::Conflict { .. } => ("conflict", String::new()),
        Error::RevisionOverflow => ("revision_overflow", "revision".into()),
        Error::Rejected(_) => ("rejected", String::new()),
    };
    Issue {
        code: code.into(),
        path,
        message: error.to_string(),
    }
}
fn decode<T: DeserializeOwned>(value: JsValue) -> Result<T, Error> {
    serde_wasm_bindgen::from_value(value).map_err(|e| Error::invalid("input", e.to_string()))
}
fn encode<T: Serialize>(result: Result<T, Error>) -> Result<JsValue, JsValue> {
    let outcome = match result {
        Ok(value) => Outcome {
            ok: true,
            value: Some(value),
            issues: Vec::new(),
        },
        Err(error) => Outcome {
            ok: false,
            value: None,
            issues: vec![issue(error)],
        },
    };
    outcome
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|e| JsValue::from_str(&e.to_string()))
}
/// Compute filtered, reproducible project analytics.
#[wasm_bindgen(js_name = analyticsReport)]
pub fn analytics_report(value: JsValue, filter: JsValue) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|project| {
        validation::validate(&project)?;
        analytics_engine::intelligence(&project, &decode(filter)?)
    }))
}
/// Analyze a team without modifying confirmed placements.
#[wasm_bindgen(js_name = analyzeTeam)]
pub fn analyze_team(value: JsValue, team_id: JsValue) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|project| {
        validation::validate(&project)?;
        team_engine::analyze_team(&project, &decode::<shared_types::Id>(team_id)?)
    }))
}
/// Return explainable, unplaced candidates without changing the project.
#[wasm_bindgen(js_name = suggestTeam)]
pub fn suggest_team(value: JsValue, team_id: JsValue, limit: usize) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|project| {
        validation::validate(&project)?;
        team_engine::suggest_team(&project, &decode::<shared_types::Id>(team_id)?, limit)
    }))
}
/// Find matching names or nicknames without changing the project.
#[wasm_bindgen(js_name = findPlayerDuplicates)]
pub fn find_player_duplicates(
    value: JsValue,
    names: JsValue,
    exclude: JsValue,
) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|project| {
        validation::validate(&project)?;
        let names = decode::<Vec<String>>(names)?;
        let exclude = decode::<Option<shared_types::Id>>(exclude)?;
        Ok(player_engine::duplicates(
            &project,
            &names,
            exclude.as_ref(),
        ))
    }))
}
/// Export a project as JSON without embedding media.
#[wasm_bindgen(js_name = exportProjectJson)]
pub fn export_project_json(value: JsValue, timestamp: String) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|p| super::export_json(&p, &timestamp)))
}
/// Parse and validate a JSON project without storing it.
#[wasm_bindgen(js_name = importProjectJson)]
pub fn import_project_json(json: String) -> Result<JsValue, JsValue> {
    encode(super::import_json(&json))
}
/// Validate a project supplied as a JavaScript object.
#[wasm_bindgen(js_name = validateProject)]
pub fn validate_project(value: JsValue) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|project| {
        validation::validate(&project)?;
        Ok(true)
    }))
}
/// Apply a typed command without mutating the JavaScript input.
#[wasm_bindgen(js_name = applyCommand)]
pub fn apply_command(project: JsValue, request: JsValue) -> Result<JsValue, JsValue> {
    encode(
        decode::<Project>(project)
            .and_then(|p| decode::<Request>(request).and_then(|r| apply(&p, &r))),
    )
}
/// Evaluate the current assignments of a validated project.
#[wasm_bindgen(js_name = evaluateComposition)]
pub fn evaluate_composition(value: JsValue) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|p| {
        validation::validate(&p)?;
        Ok(team_engine::evaluate(&p))
    }))
}
/// Preview deterministic suggestions without modifying the project.
#[wasm_bindgen(js_name = suggestTeams)]
pub fn suggest_teams(value: JsValue, limit: usize) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|p| {
        validation::validate(&p)?;
        team_engine::suggest(&p, limit)
    }))
}
/// Compute a report from a validated project.
#[wasm_bindgen(js_name = computeReport)]
pub fn compute_report(value: JsValue) -> Result<JsValue, JsValue> {
    encode(decode::<Project>(value).and_then(|p| {
        validation::validate(&p)?;
        Ok(analytics_engine::report(&p))
    }))
}
/// Hit-test a board in normalized coordinates.
#[wasm_bindgen(js_name = hitTest)]
pub fn hit_test(board: JsValue, point: JsValue, tolerance: f64) -> Result<JsValue, JsValue> {
    encode(
        decode::<Board>(board).and_then(|b| {
            decode::<Point>(point).and_then(|p| map_engine::hit_test(&b, p, tolerance))
        }),
    )
}
