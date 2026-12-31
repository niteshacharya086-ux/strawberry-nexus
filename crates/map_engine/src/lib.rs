//! Board editing and normalized-space geometry.
#![forbid(unsafe_code)]
use domain::{Board, Element, ElementKind, Project};
use shared_types::{Error, Id, Point};

/// Insert or replace a board.
pub fn put_board(project: &mut Project, board: Board) -> Result<(), Error> {
    if let Some(existing) = project.boards.iter_mut().find(|b| b.id == board.id) {
        for layer in existing.layers.iter().filter(|layer| layer.locked) {
            if !board.layers.iter().any(|candidate| {
                candidate.id == layer.id
                    && candidate.elements == layer.elements
                    && candidate.name == layer.name
            }) {
                return Err(Error::Rejected(
                    "locked layers must be changed through layer state".into(),
                ));
            }
        }
        for layer in &existing.layers {
            for element in layer.elements.iter().filter(|e| e.locked) {
                let unchanged = board
                    .layers
                    .iter()
                    .find(|l| l.id == layer.id)
                    .and_then(|l| l.elements.iter().find(|e| e.id == element.id))
                    .is_some_and(|candidate| {
                        let mut candidate = candidate.clone();
                        candidate.locked = true;
                        candidate == *element
                    });
                if !unchanged {
                    return Err(Error::Rejected(
                        "unlock the object before editing it".into(),
                    ));
                }
            }
        }
        *existing = board;
    } else {
        project.boards.push(board);
    }
    Ok(())
}
/// Change visibility or lock state without modifying layer contents.
pub fn set_layer_state(
    project: &mut Project,
    board_id: &Id,
    layer_id: &Id,
    visible: bool,
    locked: bool,
) -> Result<(), Error> {
    let board = project
        .boards
        .iter_mut()
        .find(|b| &b.id == board_id)
        .ok_or_else(|| Error::NotFound {
            kind: "board",
            id: board_id.clone(),
        })?;
    let layer = board
        .layers
        .iter_mut()
        .find(|l| &l.id == layer_id)
        .ok_or_else(|| Error::NotFound {
            kind: "layer",
            id: layer_id.clone(),
        })?;
    layer.visible = visible;
    layer.locked = locked;
    Ok(())
}
/// Insert or replace an element in an unlocked layer.
pub fn put_element(
    project: &mut Project,
    board_id: &Id,
    layer_id: &Id,
    element: Element,
) -> Result<(), Error> {
    let board = project
        .boards
        .iter_mut()
        .find(|b| &b.id == board_id)
        .ok_or_else(|| Error::NotFound {
            kind: "board",
            id: board_id.clone(),
        })?;
    let layer = board
        .layers
        .iter_mut()
        .find(|l| &l.id == layer_id)
        .ok_or_else(|| Error::NotFound {
            kind: "layer",
            id: layer_id.clone(),
        })?;
    if layer.locked {
        return Err(Error::Rejected("layer is locked".into()));
    }
    if let Some(existing) = layer.elements.iter_mut().find(|e| e.id == element.id) {
        if existing.locked && {
            let mut candidate = element.clone();
            candidate.locked = true;
            candidate != *existing
        } {
            return Err(Error::Rejected("object is locked".into()));
        }
        *existing = element;
    } else {
        layer.elements.push(element);
    }
    Ok(())
}
/// Remove an element from an unlocked layer.
pub fn remove_element(
    project: &mut Project,
    board_id: &Id,
    layer_id: &Id,
    id: &Id,
) -> Result<(), Error> {
    let board = project
        .boards
        .iter_mut()
        .find(|b| &b.id == board_id)
        .ok_or_else(|| Error::NotFound {
            kind: "board",
            id: board_id.clone(),
        })?;
    let layer = board
        .layers
        .iter_mut()
        .find(|l| &l.id == layer_id)
        .ok_or_else(|| Error::NotFound {
            kind: "layer",
            id: layer_id.clone(),
        })?;
    if layer.locked {
        return Err(Error::Rejected("layer is locked".into()));
    }
    if !layer.elements.iter().any(|e| &e.id == id) {
        return Err(Error::NotFound {
            kind: "element",
            id: id.clone(),
        });
    }
    if layer.elements.iter().any(|e| &e.id == id && e.locked) {
        return Err(Error::Rejected("object is locked".into()));
    }
    layer.elements.retain(|e| &e.id != id);
    Ok(())
}
fn distance(a: Point, b: Point) -> f64 {
    (a.x - b.x).hypot(a.y - b.y)
}
fn segment_distance(p: Point, a: Point, b: Point) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let len = dx * dx + dy * dy;
    if len == 0.0 {
        return distance(p, a);
    }
    let t = (((p.x - a.x) * dx + (p.y - a.y) * dy) / len).clamp(0.0, 1.0);
    distance(
        p,
        Point {
            x: a.x + t * dx,
            y: a.y + t * dy,
        },
    )
}
/// Return the topmost visible, unlocked hit in normalized coordinates.
/// Shapes include their interiors and text uses an approximate bounding box.
pub fn hit_test(board: &Board, point: Point, tolerance: f64) -> Result<Option<Id>, Error> {
    point.validate()?;
    if !tolerance.is_finite() || !(0.0..=1.0).contains(&tolerance) {
        return Err(Error::invalid(
            "tolerance",
            "must be finite and within [0, 1]",
        ));
    }
    for layer in board.layers.iter().rev().filter(|l| l.visible && !l.locked) {
        for element in layer.elements.iter().rev().filter(|e| !e.locked) {
            let (point, tolerance) = if let Some(t) = element.transform {
                let det = t.a * t.d - t.b * t.c;
                if !det.is_finite() || det.abs() < 1e-8 {
                    continue;
                }
                let x = point.x - t.e;
                let y = point.y - t.f;
                (
                    Point {
                        x: (t.d * x - t.c * y) / det,
                        y: (-t.b * x + t.a * y) / det,
                    },
                    tolerance * ((t.d.abs() + t.c.abs()).max(t.a.abs() + t.b.abs()) / det.abs()),
                )
            } else {
                (point, tolerance)
            };
            let hit = match &element.kind {
                ElementKind::Marker { position, .. }
                | ElementKind::TeamMarker { position, .. }
                | ElementKind::Icon { position, .. } => {
                    distance(point, *position) <= 0.025 + tolerance
                }
                ElementKind::Text { text, position } => {
                    let width = (text.chars().count() as f64 * 0.009).clamp(0.015, 0.4);
                    point.x >= position.x - tolerance
                        && point.x <= position.x + width + tolerance
                        && point.y >= position.y - 0.025 - tolerance
                        && point.y <= position.y + 0.005 + tolerance
                }
                ElementKind::Arrow { start, end } => {
                    segment_distance(point, *start, *end) <= tolerance
                }
                ElementKind::Stroke { points, width } => points
                    .windows(2)
                    .any(|w| segment_distance(point, w[0], w[1]) <= tolerance + width / 2.0),
                ElementKind::Shape { shape, start, end } => match shape {
                    domain::Shape::Line => segment_distance(point, *start, *end) <= tolerance,
                    domain::Shape::Rectangle => {
                        point.x >= start.x.min(end.x) - tolerance
                            && point.x <= start.x.max(end.x) + tolerance
                            && point.y >= start.y.min(end.y) - tolerance
                            && point.y <= start.y.max(end.y) + tolerance
                    }
                    domain::Shape::Ellipse => {
                        let rx = (end.x - start.x).abs() / 2.0;
                        let ry = (end.y - start.y).abs() / 2.0;
                        if rx == 0.0 || ry == 0.0 {
                            segment_distance(point, *start, *end) <= tolerance
                        } else {
                            let x = (point.x - (start.x + end.x) / 2.0) / rx;
                            let y = (point.y - (start.y + end.y) / 2.0) / ry;
                            x.hypot(y) <= 1.0 + tolerance / rx.min(ry)
                        }
                    }
                },
            };
            if hit {
                return Ok(Some(element.id.clone()));
            }
        }
    }
    Ok(None)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn segment_projection_and_degenerate_segment() {
        let a = Point { x: 0.0, y: 0.0 };
        let b = Point { x: 1.0, y: 0.0 };
        assert!((segment_distance(Point { x: 0.5, y: 0.2 }, a, b) - 0.2).abs() < 1e-9);
        assert_eq!(segment_distance(b, a, a), 1.0);
    }
}
