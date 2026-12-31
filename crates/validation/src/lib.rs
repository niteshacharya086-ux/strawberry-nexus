//! Whole-project validation. Asset existence is checked by the browser storage adapter.
#![forbid(unsafe_code)]
use domain::{Board, CompositionRules, ElementKind, Project, Provenance, RoleTarget, SourceKind};
use shared_types::{Error, Id, Point, MAX_REVISION};
use std::collections::{BTreeMap, BTreeSet};

fn name(value: &str, path: &str) -> Result<(), Error> {
    if value.trim().is_empty() || value.chars().count() > 256 {
        Err(Error::invalid(path, "must contain 1 to 256 characters"))
    } else {
        Ok(())
    }
}
fn register(ids: &mut BTreeSet<Id>, id: &Id) -> Result<(), Error> {
    if !ids.insert(id.clone()) {
        return Err(Error::Duplicate(id.clone()));
    }
    Ok(())
}
fn reference(ids: &BTreeSet<Id>, id: &Id, path: &str) -> Result<(), Error> {
    if !ids.contains(id) {
        return Err(Error::invalid(path, format!("unknown ID {id}")));
    }
    Ok(())
}
fn unique_refs(values: &[Id], valid: &BTreeSet<Id>, path: &str) -> Result<(), Error> {
    let mut seen = BTreeSet::new();
    for id in values {
        reference(valid, id, path)?;
        if !seen.insert(id) {
            return Err(Error::invalid(path, "duplicate reference"));
        }
    }
    Ok(())
}
fn point(p: Point, path: &str) -> Result<(), Error> {
    p.validate()
        .map_err(|_| Error::invalid(path, "coordinates must be finite and within [0, 1]"))
}
fn seconds(value: f64, path: &str, positive: bool) -> Result<(), Error> {
    if !value.is_finite() || value < 0.0 || (positive && value == 0.0) || value > 31_536_000.0 {
        return Err(Error::invalid(path, "duration outside supported range"));
    }
    Ok(())
}
fn source(value: &Option<Provenance>) -> Result<(), Error> {
    if let Some(value) = value {
        shared_types::validate_timestamp(&value.recorded_at)?;
        if value.kind != SourceKind::Manual && value.note.trim().is_empty() {
            return Err(Error::invalid(
                "source.note",
                "describe the source for imported, calculated or observed information",
            ));
        }
        if value.note.chars().count() > 4096 {
            return Err(Error::invalid("source.note", "exceeds 4096 characters"));
        }
    }
    Ok(())
}
fn labels(values: &[String], path: &str) -> Result<(), Error> {
    if values.len() > 100 {
        return Err(Error::invalid(path, "too many labels"));
    }
    let mut seen = BTreeSet::new();
    for value in values {
        name(value, path)?;
        if !seen.insert(value.trim().to_lowercase()) {
            return Err(Error::invalid(path, "duplicate label"));
        }
    }
    Ok(())
}
fn team_rules(
    capacity: usize,
    targets: &[RoleTarget],
    rules: &CompositionRules,
    roles: &BTreeSet<Id>,
) -> Result<(), Error> {
    if !(1..=1000).contains(&capacity) {
        return Err(Error::invalid(
            "team.capacity",
            "must be between 1 and 1000",
        ));
    }
    let mut seen = BTreeSet::new();
    let mut total = 0usize;
    for target in targets {
        reference(roles, &target.role_id, "team.desiredRoles")?;
        if !seen.insert(&target.role_id) {
            return Err(Error::invalid("team.desiredRoles", "duplicate role"));
        }
        total = total
            .checked_add(target.count)
            .ok_or_else(|| Error::invalid("team.desiredRoles", "count overflow"))?;
    }
    if total > capacity {
        return Err(Error::invalid("team.desiredRoles", "exceeds capacity"));
    }
    let weights = [
        rules.role_weight,
        rules.availability_weight,
        rules.weapon_weight,
    ];
    if weights.iter().any(|w| *w > 100) || weights.iter().all(|w| *w == 0) {
        return Err(Error::invalid(
            "team.rules",
            "weights must be 0 to 100 and at least one must be positive",
        ));
    }
    let names: Vec<_> = rules
        .weapon_targets
        .iter()
        .map(|t| t.label.clone())
        .collect();
    labels(&names, "team.rules.weaponTargets")?;
    if rules.weapon_targets.iter().any(|t| t.count > capacity) {
        return Err(Error::invalid(
            "team.rules.weaponTargets",
            "target exceeds capacity",
        ));
    }
    Ok(())
}
fn board_data(
    board: &Board,
    all: &mut BTreeSet<Id>,
    players: &BTreeSet<Id>,
    teams: &BTreeMap<Id, usize>,
    assets: &BTreeSet<Id>,
) -> Result<(), Error> {
    register(all, &board.id)?;
    name(&board.name, "board.name")?;
    if board.width == 0 || board.height == 0 || board.width > 65535 || board.height > 65535 {
        return Err(Error::invalid(
            "board.dimensions",
            "must be between 1 and 65535",
        ));
    }
    if !board.settings.grid_size.is_finite() || !(0.001..=1.0).contains(&board.settings.grid_size) {
        return Err(Error::invalid(
            "board.settings.gridSize",
            "must be within [0.001, 1]",
        ));
    }
    let color = &board.settings.background_color;
    if color.len() != 7
        || !color.starts_with('#')
        || !color[1..].bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err(Error::invalid(
            "board.settings.backgroundColor",
            "expected a six-digit hex color",
        ));
    }
    let mut groups = BTreeSet::new();
    for group in &board.groups {
        register(all, &group.id)?;
        groups.insert(group.id.clone());
        name(&group.name, "group.name")?;
    }
    for layer in &board.layers {
        register(all, &layer.id)?;
        name(&layer.name, "layer.name")?;
        for element in &layer.elements {
            register(all, &element.id)?;
            if let Some(id) = &element.group_id {
                reference(&groups, id, "element.groupId")?;
            }
            if let Some(t) = element.transform {
                if [t.a, t.b, t.c, t.d, t.e, t.f]
                    .iter()
                    .any(|v| !v.is_finite() || v.abs() > 100.0)
                    || (t.a * t.d - t.b * t.c).abs() < 1e-8
                {
                    return Err(Error::invalid(
                        "element.transform",
                        "must be finite and invertible",
                    ));
                }
            }
            match &element.kind {
                ElementKind::Marker {
                    player_id,
                    position,
                } => {
                    reference(players, player_id, "marker.playerId")?;
                    point(*position, "marker.position")?;
                }
                ElementKind::TeamMarker { team_id, position } => {
                    if !teams.contains_key(team_id) {
                        return Err(Error::invalid("marker.teamId", "unknown team"));
                    }
                    point(*position, "marker.position")?;
                }
                ElementKind::Icon { asset_id, position } => {
                    reference(assets, asset_id, "icon.assetId")?;
                    point(*position, "icon.position")?;
                }
                ElementKind::Text { text, position } => {
                    name(text, "text.content")?;
                    point(*position, "text.position")?;
                }
                ElementKind::Stroke { points, width } => {
                    if !(2..=100_000).contains(&points.len())
                        || !width.is_finite()
                        || *width <= 0.0
                        || *width > 1.0
                    {
                        return Err(Error::invalid("stroke", "invalid point count or width"));
                    }
                    for p in points {
                        point(*p, "stroke.points")?;
                    }
                }
                ElementKind::Shape { start, end, .. } | ElementKind::Arrow { start, end } => {
                    point(*start, "shape.start")?;
                    point(*end, "shape.end")?;
                }
            }
        }
    }
    Ok(())
}
/// Validate IDs, references, numeric ranges and structural limits.
/// This checks a single project and does not access browser storage.
pub fn validate(project: &Project) -> Result<(), Error> {
    shared_types::validate_timestamp(&project.created_at)?;
    shared_types::validate_timestamp(&project.updated_at)?;
    for event in &project.change_history {
        shared_types::validate_timestamp(&event.timestamp)?;
        name(&event.entity_name, "changeHistory.entityName")?;
        for snapshot in [&event.before, &event.after].into_iter().flatten() {
            let matches = match (event.kind, snapshot) {
                (domain::HistoryKind::Build, domain::HistorySnapshot::Build(b)) => {
                    b.id == event.entity_id
                        && event.owner_id.as_ref().is_none_or(|id| id == &b.player_id)
                }
                (domain::HistoryKind::Strategy, domain::HistorySnapshot::Strategy(s)) => {
                    s.id == event.entity_id
                }
                _ => false,
            };
            if !matches {
                return Err(Error::invalid(
                    "changeHistory.snapshot",
                    "snapshot identity or kind mismatch",
                ));
            }
        }
    }
    if project.revision > MAX_REVISION {
        return Err(Error::RevisionOverflow);
    }
    name(&project.name, "project.name")?;
    name(&project.guild.name, "guild.name")?;
    let mut attributes = BTreeMap::new();
    for definition in &project.guild.attribute_definitions {
        name(&definition.key, "guild.attributeDefinitions.key")?;
        if definition.version == 0
            || !definition.min.is_finite()
            || !definition.max.is_finite()
            || definition.min > definition.max
        {
            return Err(Error::invalid(
                "guild.attributeDefinitions",
                "invalid version or range",
            ));
        }
        if attributes.insert(&definition.key, definition).is_some() {
            return Err(Error::invalid(
                "guild.attributeDefinitions",
                "duplicate key",
            ));
        }
    }
    let mut all = BTreeSet::new();
    register(&mut all, &project.id)?;
    register(&mut all, &project.guild.id)?;
    for video in &project.external_videos {
        register(&mut all, &video.id)?;
        name(&video.name, "externalVideo.name")?;
        if video.location.trim().is_empty() || video.location.chars().count() > 2048 {
            return Err(Error::invalid(
                "externalVideo.location",
                "must contain 1 to 2048 characters",
            ));
        }
    }
    let mut roles = BTreeSet::new();
    for role in &project.guild.roles {
        register(&mut all, &role.id)?;
        roles.insert(role.id.clone());
        name(&role.name, "role.name")?;
    }
    let mut players = BTreeSet::new();
    for player in &project.players {
        register(&mut all, &player.id)?;
        players.insert(player.id.clone());
        name(&player.display_name, "player.displayName")?;
        labels(&player.nicknames, "player.nicknames")?;
        labels(&player.weapon_labels, "player.weaponLabels")?;
        labels(&player.tags, "player.tags")?;
        if player.playstyle.chars().count() > 256 {
            return Err(Error::invalid("player.playstyle", "exceeds 256 characters"));
        }
        source(&player.source)?;
        for previous in &player.source_history {
            source(&Some(previous.clone()))?;
        }
        unique_refs(&player.role_ids, &roles, "player.roleIds")?;
        let mut rated = BTreeSet::new();
        for rating in &player.ratings {
            if let Some(date) = &rating.reviewed_at {
                shared_types::validate_timestamp(date)?;
            }
            reference(&roles, &rating.role_id, "rating.roleId")?;
            if !rated.insert(&rating.role_id) {
                return Err(Error::invalid("rating.roleId", "duplicate rating"));
            }
            if !(0.0..=1.0).contains(&rating.value) {
                return Err(Error::invalid(
                    "rating.value",
                    "must be finite and within [0, 1]",
                ));
            }
            name(&rating.source, "rating.source")?;
        }
    }
    let mut builds = BTreeMap::new();
    for build in &project.builds {
        register(&mut all, &build.id)?;
        reference(&players, &build.player_id, "build.playerId")?;
        name(&build.name, "build.name")?;
        labels(&build.weapon_labels, "build.weaponLabels")?;
        if build.situation.chars().count() > 256 {
            return Err(Error::invalid("build.situation", "exceeds 256 characters"));
        }
        source(&build.source)?;
        for previous in &build.source_history {
            source(&Some(previous.clone()))?;
        }
        unique_refs(&build.role_ids, &roles, "build.roleIds")?;
        for (key, value) in &build.attributes {
            let definition = attributes
                .get(key)
                .ok_or_else(|| Error::invalid("build.attributes", "unknown attribute"))?;
            if value.definition_version != definition.version
                || !value.value.is_finite()
                || !(definition.min..=definition.max).contains(&value.value)
            {
                return Err(Error::invalid(
                    "build.attributes",
                    "version or range mismatch",
                ));
            }
        }
        builds.insert(build.id.clone(), build.player_id.clone());
    }
    for player in &project.players {
        if let Some(id) = &player.active_build_id {
            if builds.get(id) != Some(&player.id) {
                return Err(Error::invalid(
                    "player.activeBuildId",
                    "missing build or incorrect owner",
                ));
            }
        }
    }
    for record in &project.participation {
        register(&mut all, &record.id)?;
        reference(&players, &record.player_id, "participation.playerId")?;
        name(&record.event_name, "participation.eventName")?;
        name(&record.status, "participation.status")?;
        shared_types::validate_timestamp(&record.occurred_at)?;
        source(&record.source)?;
    }
    let mut teams = BTreeMap::new();
    for team in &project.teams {
        register(&mut all, &team.id)?;
        name(&team.name, "team.name")?;
        team_rules(team.capacity, &team.desired_roles, &team.rules, &roles)?;
        if team.capacity == 0 || team.capacity > 1000 {
            return Err(Error::invalid(
                "team.capacity",
                "must be between 1 and 1000",
            ));
        }
        let mut desired = BTreeSet::new();
        let mut total = 0usize;
        for target in &team.desired_roles {
            reference(&roles, &target.role_id, "team.desiredRoles")?;
            if !desired.insert(&target.role_id) {
                return Err(Error::invalid("team.desiredRoles", "duplicate role"));
            }
            total = total
                .checked_add(target.count)
                .ok_or_else(|| Error::invalid("team.desiredRoles", "count overflow"))?;
        }
        if total > team.capacity {
            return Err(Error::invalid("team.desiredRoles", "exceeds capacity"));
        }
        teams.insert(team.id.clone(), team.capacity);
    }
    for template in &project.team_templates {
        register(&mut all, &template.id)?;
        name(&template.name, "teamTemplate.name")?;
        team_rules(
            template.capacity,
            &template.desired_roles,
            &template.rules,
            &roles,
        )?;
    }
    let mut assigned = BTreeSet::new();
    let mut counts = BTreeMap::<Id, usize>::new();
    for (a, reserve) in project
        .assignments
        .iter()
        .map(|a| (a, false))
        .chain(project.reserves.iter().map(|a| (a, true)))
    {
        reference(&players, &a.player_id, "assignment.playerId")?;
        if project
            .players
            .iter()
            .any(|p| p.id == a.player_id && p.removed)
        {
            return Err(Error::invalid(
                "assignment.playerId",
                "removed players cannot be assigned",
            ));
        }
        let capacity = teams
            .get(&a.team_id)
            .ok_or_else(|| Error::invalid("assignment.teamId", "unknown team"))?;
        if !assigned.insert(&a.player_id) {
            return Err(Error::invalid(
                "assignment.playerId",
                "player assigned more than once",
            ));
        }
        if !reserve {
            let count = counts.entry(a.team_id.clone()).or_default();
            *count += 1;
            if *count > *capacity {
                return Err(Error::invalid("assignment.teamId", "team exceeds capacity"));
            }
        }
        if let Some(id) = &a.build_id {
            if builds.get(id) != Some(&a.player_id) {
                return Err(Error::invalid(
                    "assignment.buildId",
                    "missing build or incorrect owner",
                ));
            }
        }
    }
    let mut events = BTreeSet::new();
    for event in &project.assignment_history {
        reference(&players, &event.player_id, "assignmentHistory.playerId")?;
        if !teams.contains_key(&event.team_id) {
            return Err(Error::invalid("assignmentHistory.teamId", "unknown team"));
        }
        if let Some(id) = &event.build_id {
            if builds.get(id) != Some(&event.player_id) {
                return Err(Error::invalid(
                    "assignmentHistory.buildId",
                    "missing build or incorrect owner",
                ));
            }
        }
        shared_types::validate_timestamp(&event.timestamp)?;
        if !events.insert((&event.command_id, &event.player_id)) {
            return Err(Error::invalid(
                "assignmentHistory",
                "duplicate command and player",
            ));
        }
    }
    let mut assets = BTreeSet::new();
    for asset in &project.map_assets {
        register(&mut all, &asset.id)?;
        assets.insert(asset.id.clone());
        name(&asset.name, "mapAsset.name")?;
        if !matches!(
            asset.mime.as_str(),
            "image/png" | "image/jpeg" | "image/webp"
        ) || asset.width == 0
            || asset.height == 0
            || asset.width > 16384
            || asset.height > 16384
            || asset.bytes > 32 * 1024 * 1024
        {
            return Err(Error::invalid(
                "mapAsset",
                "unsupported image type or dimensions",
            ));
        }
    }
    let mut boards = BTreeSet::new();
    for board in &project.boards {
        board_data(board, &mut all, &players, &teams, &assets)?;
        boards.insert(board.id.clone());
    }
    let mut versions = BTreeMap::new();
    for version in &project.map_versions {
        register(&mut all, &version.id)?;
        reference(&boards, &version.board_id, "mapVersion.boardId")?;
        if version.board.id != version.board_id {
            return Err(Error::invalid(
                "mapVersion.board",
                "board identity mismatch",
            ));
        }
        name(&version.name, "mapVersion.name")?;
        shared_types::validate_timestamp(&version.created_at)?;
        board_data(
            &version.board,
            &mut BTreeSet::new(),
            &players,
            &teams,
            &assets,
        )?;
        versions.insert(version.id.clone(), version.board_id.clone());
    }
    let mut phases = BTreeSet::new();
    for strategy in &project.strategies {
        register(&mut all, &strategy.id)?;
        name(&strategy.name, "strategy.name")?;
        for phase in &strategy.phases {
            register(&mut all, &phase.id)?;
            phases.insert(phase.id.clone());
            name(&phase.name, "phase.name")?;
            seconds(phase.duration_seconds, "phase.durationSeconds", true)?;
            if phase.instructions.chars().count() > 16384 || phase.notes.chars().count() > 16384 {
                return Err(Error::invalid(
                    "phase.notes",
                    "instructions and notes are limited to 16384 characters",
                ));
            }
            if phase.objectives.len() > 100
                || phase
                    .objectives
                    .iter()
                    .any(|s| s.trim().is_empty() || s.chars().count() > 1024)
            {
                return Err(Error::invalid(
                    "phase.objectives",
                    "use up to 100 nonblank objectives of at most 1024 characters",
                ));
            }
            let mut phase_teams = BTreeSet::new();
            let mut phase_players = BTreeSet::new();
            for team in &phase.teams {
                if !teams.contains_key(&team.team_id) || !phase_teams.insert(&team.team_id) {
                    return Err(Error::invalid("phase.teams", "unknown or duplicate team"));
                }
                for player in &team.players {
                    reference(&players, &player.player_id, "phase.teams.players")?;
                    if !phase_players.insert(&player.player_id) {
                        return Err(Error::invalid("phase.teams.players", "duplicate player"));
                    }
                    if let Some(id) = &player.build_id {
                        if !project
                            .builds
                            .iter()
                            .any(|b| &b.id == id && b.player_id == player.player_id)
                        {
                            return Err(Error::invalid(
                                "phase.teams.buildId",
                                "missing build or wrong player",
                            ));
                        }
                    }
                }
            }
            unique_refs(&phase.board_ids, &boards, "phase.boardIds")?;
            let mut configured = BTreeSet::new();
            for config in &phase.map_configurations {
                reference(&boards, &config.board_id, "phase.mapConfigurations.boardId")?;
                if !configured.insert(&config.board_id) {
                    return Err(Error::invalid("phase.mapConfigurations", "duplicate board"));
                }
                if let Some(id) = &config.version_id {
                    if versions.get(id) != Some(&config.board_id) {
                        return Err(Error::invalid(
                            "phase.mapConfigurations.versionId",
                            "version belongs to another board or is missing",
                        ));
                    }
                }
            }
        }
    }
    for replay in &project.replays {
        register(&mut all, &replay.id)?;
        name(&replay.name, "replay.name")?;
        seconds(replay.duration_seconds, "replay.durationSeconds", true)?;
        for annotation in &replay.annotations {
            register(&mut all, &annotation.id)?;
            let limit = if annotation.kind == domain::AnnotationKind::Bookmark {
                256
            } else {
                16384
            };
            if annotation.text.trim().is_empty() || annotation.text.chars().count() > limit {
                return Err(Error::invalid(
                    "annotation.text",
                    format!("must contain 1 to {limit} characters"),
                ));
            }
            if annotation
                .screenshot_reference
                .as_ref()
                .is_some_and(|s| s.trim().is_empty() || s.chars().count() > 2048)
            {
                return Err(Error::invalid(
                    "annotation.screenshotReference",
                    "must contain 1 to 2048 characters",
                ));
            }
            seconds(annotation.time_seconds, "annotation.timeSeconds", false)?;
            if annotation.time_seconds > replay.duration_seconds {
                return Err(Error::invalid(
                    "annotation.timeSeconds",
                    "exceeds replay duration",
                ));
            }
            if let Some(id) = &annotation.board_id {
                reference(&boards, id, "annotation.boardId")?;
            }
            if let Some(id) = &annotation.phase_id {
                reference(&phases, id, "annotation.phaseId")?;
            }
        }
    }
    Ok(())
}
