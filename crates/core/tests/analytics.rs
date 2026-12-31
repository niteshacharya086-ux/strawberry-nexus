use analytics_engine::{intelligence, AnalyticsFilter};
use domain::{HistoryAction, HistoryKind, PhasePlayer, PhaseTeam, Preparation, Project};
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
#[test]
fn known_snapshot_and_dated_records() -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.builds[0].weapon_labels = vec!["Label A".into(), "Label B".into()];
    p.players[0].weapon_labels = vec!["Profile label".into()];
    p.reserves.push(domain::Assignment {
        team_id: id(7)?,
        player_id: id(5)?,
        build_id: None,
    });
    p.participation = serde_json::from_value(serde_json::json!([
        {"id": id(70)?, "playerId": id(4)?, "eventName": "Session A", "occurredAt": "2026-01-01T12:00:00Z", "status": "Attended", "notes": "", "source": null},
        {"id": id(71)?, "playerId": id(5)?, "eventName": "Session B", "occurredAt": "2026-02-01T12:00:00Z", "status": "Absent", "notes": "", "source": null}
    ]))?;
    p.strategies[0].phases[0].preparation = Preparation::Ready;
    validation::validate(&p)?;
    let all = intelligence(&p, &AnalyticsFilter::default())?;
    assert_eq!(
        (
            all.players,
            all.active_assignments,
            all.reserves,
            all.missing_roles
        ),
        (2, 1, 1, 1)
    );
    assert_eq!(all.roles[0].count, 1);
    assert_eq!(all.loadout_labels.len(), 2);
    assert!(all
        .loadout_labels
        .iter()
        .all(|r| r.count == 1 && r.label != "Profile label"));
    assert_eq!(all.participation.len(), 2);
    assert_eq!(all.participation_sources[0].label, "missing");
    assert_eq!(all.preparation[0].label, "ready");
    let filter = AnalyticsFilter {
        from: Some("2026-01-01".into()),
        to: Some("2026-01-31".into()),
        team_id: Some(id(7)?),
        ..Default::default()
    };
    let filtered = intelligence(&p, &filter)?;
    assert_eq!(filtered.participation.len(), 1);
    assert_eq!(filtered.participation_status[0].label, "Attended");
    assert_eq!(filtered.players, 2); // Snapshot counts are not date-filtered.
    assert!(intelligence(
        &p,
        &AnalyticsFilter {
            from: Some("2026-02-30".into()),
            ..Default::default()
        }
    )
    .is_err());
    assert!(intelligence(
        &p,
        &AnalyticsFilter {
            from: Some("2026-03-01".into()),
            to: Some("2026-01-01".into()),
            ..Default::default()
        }
    )
    .is_err());
    Ok(())
}
#[test]
fn compares_phase_snapshots_without_using_current_assignments(
) -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.strategies[0].phases[0].teams = vec![PhaseTeam {
        team_id: id(7)?,
        players: vec![PhasePlayer {
            player_id: id(4)?,
            build_id: Some(id(6)?),
        }],
    }];
    let mut second = p.strategies[0].phases[0].clone();
    second.id = id(72)?;
    second.teams[0].players = vec![PhasePlayer {
        player_id: id(5)?,
        build_id: None,
    }];
    p.strategies[0].phases.push(second);
    validation::validate(&p)?;
    let result = intelligence(
        &p,
        &AnalyticsFilter {
            strategy_id: Some(id(11)?),
            phase_a: Some(id(12)?),
            phase_b: Some(id(72)?),
            ..Default::default()
        },
    )?;
    assert_eq!(result.comparison_phases.as_ref().map(Vec::len), Some(2));
    let changes = result.phase_comparison.ok_or("missing comparison")?;
    assert_eq!(changes.len(), 2);
    assert!(changes
        .iter()
        .any(|d| d.player_id == p.players[0].id && d.after_team_id.is_none()));
    Ok(())
}
#[test]
fn history_tracks_only_observed_changes_and_survives_export(
) -> Result<(), Box<dyn std::error::Error>> {
    let p = fixture()?;
    assert!(intelligence(&p, &AnalyticsFilter::default())?
        .history
        .is_empty());
    let mut build = p.builds[0].clone();
    build.name = "Updated preset".into();
    let request = Request {
        command_id: id(90)?,
        project_id: p.id.clone(),
        expected_revision: p.revision,
        timestamp: "2026-03-01T00:00:00Z".into(),
        command: Command::PutBuild { build },
    };
    let next = apply(&p, &request)?.project;
    assert_eq!(next.change_history.len(), 1);
    assert_eq!(next.change_history[0].kind, HistoryKind::Build);
    assert_eq!(next.change_history[0].action, HistoryAction::Updated);
    let json = nexus_core::export_json(&next, "2026-03-01T00:00:00Z")?;
    let restored = nexus_core::import_json(&json)?;
    assert_eq!(restored.change_history, next.change_history);
    let report = intelligence(
        &restored,
        &AnalyticsFilter {
            to: Some("2026-02-28".into()),
            ..Default::default()
        },
    )?;
    assert!(report.history.is_empty());
    Ok(())
}
#[test]
fn dated_assignment_and_source_counts_are_scoped() -> Result<(), Box<dyn std::error::Error>> {
    let mut p = fixture()?;
    p.players[0].source = Some(domain::Provenance {
        kind: domain::SourceKind::Manual,
        recorded_at: "2026-01-01T00:00:00Z".into(),
        note: "".into(),
    });
    p.assignment_history = serde_json::from_value(serde_json::json!([
        {"commandId": id(80)?, "playerId": id(4)?, "teamId": id(7)?, "buildId": id(6)?, "assigned": true, "timestamp": "2026-01-01T10:00:00Z"},
        {"commandId": id(81)?, "playerId": id(4)?, "teamId": id(7)?, "buildId": id(6)?, "assigned": false, "timestamp": "2026-01-01T10:00:00.1Z"},
        {"commandId": id(82)?, "playerId": id(5)?, "teamId": id(7)?, "buildId": null, "assigned": true, "timestamp": "2026-02-01T10:00:00Z"}
    ]))?;
    validation::validate(&p)?;
    let report = intelligence(
        &p,
        &AnalyticsFilter {
            player_id: Some(id(4)?),
            to: Some("2026-01-01".into()),
            ..Default::default()
        },
    )?;
    assert_eq!(report.assignments.len(), 2);
    assert!(!report.assignments[0].assigned);
    assert_eq!(report.profile_sources[0].label, "manual");
    assert_eq!(report.availability[0].label, "available");
    Ok(())
}
#[test]
fn strategy_updates_are_recorded_and_invalid_comparisons_rejected(
) -> Result<(), Box<dyn std::error::Error>> {
    let p = fixture()?;
    let mut phase = p.strategies[0].phases[0].clone();
    phase.notes = "Updated notes".into();
    let request = Request {
        command_id: id(90)?,
        project_id: p.id.clone(),
        expected_revision: p.revision,
        timestamp: "2026-03-01T00:00:00Z".into(),
        command: Command::PutPhase {
            strategy_id: id(11)?,
            phase,
        },
    };
    let next = apply(&p, &request)?.project;
    assert_eq!(next.change_history[0].kind, HistoryKind::Strategy);
    assert_eq!(next.change_history[0].action, HistoryAction::Updated);
    assert!(intelligence(
        &next,
        &AnalyticsFilter {
            phase_a: Some(id(12)?),
            ..Default::default()
        }
    )
    .is_err());
    assert!(intelligence(
        &next,
        &AnalyticsFilter {
            phase_a: Some(id(12)?),
            phase_b: Some(id(12)?),
            ..Default::default()
        }
    )
    .is_err());
    Ok(())
}
