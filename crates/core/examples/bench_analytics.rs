//! Native synthetic benchmark for the analytics calculation and JSON serialization.
use analytics_engine::{intelligence, AnalyticsFilter};
use domain::{Participation, Project};
use shared_types::Id;
use std::{hint::black_box, time::Instant};

fn id(n: usize) -> Result<Id, shared_types::Error> {
    format!("00000000-0000-0000-0000-{n:012}").parse()
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let fixture: Project =
        serde_json::from_str(include_str!("../../../tests/fixtures/project.json"))?;
    for count in [1_000, 10_000, 50_000] {
        let mut project = fixture.clone();
        let template = project.players[0].clone();
        for n in 0..count {
            let mut player = template.clone();
            player.id = id(1000 + n)?;
            player.display_name = format!("Synthetic {n}");
            player.active_build_id = None;
            project.participation.push(Participation {
                id: id(100_000 + n)?,
                player_id: player.id.clone(),
                event_name: "Synthetic session".into(),
                occurred_at: "2026-01-01T12:00:00Z".into(),
                status: "Attended".into(),
                notes: String::new(),
                source: None,
            });
            project.players.push(player);
        }
        let start = Instant::now();
        let report = intelligence(black_box(&project), &AnalyticsFilter::default())?;
        let calculation = start.elapsed();
        let start = Instant::now();
        let bytes = serde_json::to_vec(black_box(&report))?;
        println!(
            "synthetic={count} calculation_ms={:.2} serialization_ms={:.2} bytes={}",
            calculation.as_secs_f64() * 1000.0,
            start.elapsed().as_secs_f64() * 1000.0,
            bytes.len()
        );
    }
    Ok(())
}
