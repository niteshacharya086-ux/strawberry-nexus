//! Serializable project records. Cross-record invariants are checked by nexus-validation.
#![forbid(unsafe_code)]
use serde::{Deserialize, Serialize};
use shared_types::{Id, Point};
use std::collections::BTreeMap;

/// Availability is unknown until explicitly entered.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Availability {
    Available,
    Unavailable,
    #[default]
    Unknown,
}
/// Origin of a user-supplied or derived observation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind {
    Manual,
    Imported,
    Calculated,
    Observed,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Provenance {
    pub kind: SourceKind,
    pub recorded_at: String,
    pub note: String,
}

/// Guild metadata and the role vocabulary for a project.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Guild {
    pub id: Id,
    pub name: String,
    pub description: String,
    pub roles: Vec<Role>,
    #[serde(default)]
    pub attribute_definitions: Vec<AttributeDefinition>,
}
/// A user-defined numeric build attribute with an explicit version and range.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttributeDefinition {
    pub key: String,
    pub version: u32,
    pub min: f64,
    pub max: f64,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A user-defined role label.
pub struct Role {
    pub id: Id,
    pub name: String,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A manually entered role rating with its provenance.
pub struct Rating {
    pub role_id: Id,
    pub value: f64,
    pub source: String,
    pub reviewed_at: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A roster entry with optional user-entered ratings.
pub struct Player {
    pub id: Id,
    pub display_name: String,
    pub role_ids: Vec<Id>,
    pub availability: Availability,
    pub notes: String,
    pub ratings: Vec<Rating>,
    #[serde(default)]
    pub nicknames: Vec<String>,
    #[serde(default)]
    pub playstyle: String,
    /// User-entered game loadout labels.
    #[serde(default)]
    pub weapon_labels: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub source: Option<Provenance>,
    #[serde(default)]
    pub source_history: Vec<Provenance>,
    #[serde(default)]
    pub active_build_id: Option<Id>,
    #[serde(default)]
    pub removed: bool,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A named preset owned by one player.
pub struct Build {
    pub id: Id,
    pub player_id: Id,
    pub name: String,
    pub role_ids: Vec<Id>,
    pub notes: String,
    #[serde(default)]
    pub attributes: BTreeMap<String, AttributeValue>,
    #[serde(default)]
    pub situation: String,
    #[serde(default)]
    pub weapon_labels: Vec<String>,
    #[serde(default)]
    pub source: Option<Provenance>,
    #[serde(default)]
    pub source_history: Vec<Provenance>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Participation {
    pub id: Id,
    pub player_id: Id,
    pub event_name: String,
    pub occurred_at: String,
    pub status: String,
    pub notes: String,
    pub source: Option<Provenance>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssignmentEvent {
    pub command_id: Id,
    pub player_id: Id,
    pub team_id: Id,
    pub build_id: Option<Id>,
    pub assigned: bool,
    pub timestamp: String,
    #[serde(default)]
    pub reserve: bool,
}
/// A value bound to a particular attribute definition version.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttributeValue {
    pub definition_version: u32,
    pub value: f64,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A capacity-limited team and its desired role slots.
pub struct Team {
    pub id: Id,
    pub name: String,
    pub capacity: usize,
    pub desired_roles: Vec<RoleTarget>,
    #[serde(default)]
    pub rules: CompositionRules,
}
/// User-configured composition weights and label targets.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompositionRules {
    pub role_weight: u32,
    pub availability_weight: u32,
    pub weapon_weight: u32,
    pub weapon_targets: Vec<LabelTarget>,
    pub allow_unknown: bool,
}
impl Default for CompositionRules {
    fn default() -> Self {
        Self {
            role_weight: 50,
            availability_weight: 30,
            weapon_weight: 20,
            weapon_targets: Vec::new(),
            allow_unknown: true,
        }
    }
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LabelTarget {
    pub label: String,
    pub count: usize,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamTemplate {
    pub id: Id,
    pub name: String,
    pub capacity: usize,
    pub desired_roles: Vec<RoleTarget>,
    pub rules: CompositionRules,
}
/// A requested active or reserve placement.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Placement {
    pub team_id: Id,
    pub player_id: Id,
    pub build_id: Option<Id>,
    pub reserve: bool,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// Number of desired slots for a role.
pub struct RoleTarget {
    pub role_id: Id,
    pub count: usize,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A player assigned to a team, optionally using an owned build.
pub struct Assignment {
    pub team_id: Id,
    pub player_id: Id,
    pub build_id: Option<Id>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A tactical canvas with ordered layers.
pub struct Board {
    pub id: Id,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub background_asset_id: Option<Id>,
    pub layers: Vec<Layer>,
    #[serde(default)]
    pub settings: MapSettings,
    #[serde(default)]
    pub groups: Vec<MapGroup>,
    #[serde(default)]
    pub is_template: bool,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapSettings {
    pub grid_size: f64,
    pub show_grid: bool,
    pub snap: bool,
    pub background_color: String,
}
impl Default for MapSettings {
    fn default() -> Self {
        Self {
            grid_size: 0.05,
            show_grid: false,
            snap: false,
            background_color: "#171b25".into(),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MapGroup {
    pub id: Id,
    pub name: String,
}
/// Affine transform in normalized board coordinates, using Canvas matrix order.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Affine {
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub d: f64,
    pub e: f64,
    pub f: f64,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapAsset {
    pub id: Id,
    pub name: String,
    pub mime: String,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapVersion {
    pub id: Id,
    pub board_id: Id,
    pub name: String,
    pub created_at: String,
    pub board: Board,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapConfiguration {
    pub board_id: Id,
    pub version_id: Option<Id>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// An ordered collection of elements.
pub struct Layer {
    pub id: Id,
    pub name: String,
    pub visible: bool,
    pub locked: bool,
    pub elements: Vec<Element>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// An identified canvas element.
pub struct Element {
    pub id: Id,
    #[serde(default)]
    pub transform: Option<Affine>,
    #[serde(default)]
    pub group_id: Option<Id>,
    #[serde(default)]
    pub locked: bool,
    #[serde(flatten)]
    pub kind: ElementKind,
}
/// Geometry is stored in normalized board coordinates.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum ElementKind {
    Marker {
        player_id: Id,
        position: Point,
    },
    TeamMarker {
        team_id: Id,
        position: Point,
    },
    Icon {
        asset_id: Id,
        position: Point,
    },
    Arrow {
        start: Point,
        end: Point,
    },
    Text {
        text: String,
        position: Point,
    },
    Stroke {
        points: Vec<Point>,
        width: f64,
    },
    Shape {
        shape: Shape,
        start: Point,
        end: Point,
    },
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
/// Supported outline shapes.
pub enum Shape {
    Rectangle,
    Ellipse,
    Line,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// An ordered plan of phases.
pub struct Strategy {
    pub id: Id,
    pub name: String,
    pub phases: Vec<Phase>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A timed planning phase with optional board references.
pub struct Phase {
    pub id: Id,
    pub name: String,
    pub duration_seconds: f64,
    pub objectives: Vec<String>,
    pub board_ids: Vec<Id>,
    pub notes: String,
    #[serde(default)]
    pub map_configurations: Vec<MapConfiguration>,
    /// Phase-owned roster snapshots. Changes to a team do not update these.
    #[serde(default)]
    pub teams: Vec<PhaseTeam>,
    #[serde(default)]
    pub instructions: String,
    #[serde(default)]
    pub preparation: Preparation,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhaseTeam {
    pub team_id: Id,
    pub players: Vec<PhasePlayer>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhasePlayer {
    pub player_id: Id,
    pub build_id: Option<Id>,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Preparation {
    #[default]
    Unknown,
    Draft,
    Preparing,
    Ready,
}
/// A locally observed change. Entity names remain available after deletion.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEvent {
    pub command_id: Id,
    pub entity_id: Id,
    pub entity_name: String,
    pub kind: HistoryKind,
    pub action: HistoryAction,
    pub timestamp: String,
    #[serde(default)]
    pub owner_id: Option<Id>,
    #[serde(default)]
    pub before: Option<HistorySnapshot>,
    #[serde(default)]
    pub after: Option<HistorySnapshot>,
}
/// Values at the time of a locally recorded change.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "record", rename_all = "snake_case")]
pub enum HistorySnapshot {
    Build(Build),
    Strategy(Strategy),
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HistoryKind {
    Build,
    Strategy,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HistoryAction {
    Created,
    Updated,
    Removed,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// Local media metadata and its timestamped annotations.
pub struct Replay {
    pub id: Id,
    pub name: String,
    pub asset_id: Id,
    pub duration_seconds: f64,
    pub annotations: Vec<Annotation>,
}
/// A user-managed video location. The application stores metadata only.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalVideo {
    pub id: Id,
    pub name: String,
    pub location: String,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
/// A note at a time in a replay.
pub struct Annotation {
    pub id: Id,
    pub time_seconds: f64,
    pub text: String,
    pub board_id: Option<Id>,
    pub phase_id: Option<Id>,
    #[serde(default)]
    pub kind: AnnotationKind,
    /// User-managed screenshot location, never fetched automatically.
    #[serde(default)]
    pub screenshot_reference: Option<String>,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AnnotationKind {
    #[default]
    Note,
    Bookmark,
}

/// Aggregate edited atomically by the command layer. Binary assets are browser-owned.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: Id,
    pub guild: Guild,
    pub name: String,
    pub revision: u64,
    pub created_at: String,
    pub updated_at: String,
    pub archived: bool,
    pub players: Vec<Player>,
    pub builds: Vec<Build>,
    pub teams: Vec<Team>,
    pub assignments: Vec<Assignment>,
    pub boards: Vec<Board>,
    pub strategies: Vec<Strategy>,
    pub replays: Vec<Replay>,
    #[serde(default)]
    pub external_videos: Vec<ExternalVideo>,
    #[serde(default)]
    pub participation: Vec<Participation>,
    #[serde(default)]
    pub assignment_history: Vec<AssignmentEvent>,
    #[serde(default)]
    pub change_history: Vec<HistoryEvent>,
    #[serde(default)]
    pub reserves: Vec<Assignment>,
    #[serde(default)]
    pub team_templates: Vec<TeamTemplate>,
    #[serde(default)]
    pub map_assets: Vec<MapAsset>,
    #[serde(default)]
    pub map_versions: Vec<MapVersion>,
}
