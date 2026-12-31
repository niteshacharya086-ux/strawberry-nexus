//! Shared scalar types and errors across Nexus.
#![forbid(unsafe_code)]
use serde::{Deserialize, Serialize};
use std::{fmt, str::FromStr};
use thiserror::Error;

/// Canonical lowercase UUID supplied by the host.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Id(String);
impl FromStr for Id {
    type Err = Error;
    fn from_str(value: &str) -> Result<Self, Self::Err> {
        let bytes = value.as_bytes();
        if bytes.len() != 36
            || bytes.iter().enumerate().any(|(i, b)| {
                if matches!(i, 8 | 13 | 18 | 23) {
                    *b != b'-'
                } else {
                    !b.is_ascii_hexdigit() || b.is_ascii_uppercase()
                }
            })
        {
            return Err(Error::invalid("id", "expected a lowercase UUID"));
        }
        Ok(Self(value.to_owned()))
    }
}
impl TryFrom<String> for Id {
    type Error = Error;
    fn try_from(value: String) -> Result<Self, Self::Error> {
        value.parse()
    }
}
impl From<Id> for String {
    fn from(value: Id) -> Self {
        value.0
    }
}
impl fmt::Display for Id {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

/// Domain operation failures.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum Error {
    #[error("{path}: {message}")]
    Invalid { path: String, message: String },
    #[error("{kind} {id} was not found")]
    NotFound { kind: &'static str, id: Id },
    #[error("duplicate ID: {0}")]
    Duplicate(Id),
    #[error("revision conflict, expected {expected}, found {actual}")]
    Conflict { expected: u64, actual: u64 },
    #[error("revision exceeds the JavaScript safe integer range")]
    RevisionOverflow,
    #[error("operation is not allowed: {0}")]
    Rejected(String),
}
impl Error {
    /// Construct a field-specific validation error.
    pub fn invalid(path: impl Into<String>, message: impl Into<String>) -> Self {
        Self::Invalid {
            path: path.into(),
            message: message.into(),
        }
    }
}
/// Normalized board point, with origin at the top left.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}
impl Point {
    /// Check finite coordinates within the board.
    pub fn validate(self) -> Result<(), Error> {
        if (0.0..=1.0).contains(&self.x) && (0.0..=1.0).contains(&self.y) {
            Ok(())
        } else {
            Err(Error::invalid(
                "point",
                "coordinates must be finite and within [0, 1]",
            ))
        }
    }
}
/// Largest integer exactly representable by JavaScript numbers.
pub const MAX_REVISION: u64 = 9_007_199_254_740_991;

/// Validate a UTC timestamp of the form YYYY-MM-DDTHH:MM:SS[.fraction]Z.
pub fn validate_timestamp(value: &str) -> Result<(), Error> {
    let b = value.as_bytes();
    let invalid = || Error::invalid("timestamp", "expected a valid UTC ISO 8601 timestamp");
    if b.len() < 20
        || b.len() > 30
        || !value.is_ascii()
        || b[4] != b'-'
        || b[7] != b'-'
        || b[10] != b'T'
        || b[13] != b':'
        || b[16] != b':'
        || b[b.len() - 1] != b'Z'
    {
        return Err(invalid());
    }
    if b.len() != 20
        && (b.len() < 22 || b[19] != b'.' || !b[20..b.len() - 1].iter().all(u8::is_ascii_digit))
    {
        return Err(invalid());
    }
    let number = |start: usize, end: usize| -> Option<u32> {
        b[start..end].iter().try_fold(0u32, |n, c| {
            c.is_ascii_digit().then(|| n * 10 + u32::from(*c - b'0'))
        })
    };
    let (Some(year), Some(month), Some(day), Some(hour), Some(minute), Some(second)) = (
        number(0, 4),
        number(5, 7),
        number(8, 10),
        number(11, 13),
        number(14, 16),
        number(17, 19),
    ) else {
        return Err(invalid());
    };
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let max_day = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return Err(invalid()),
    };
    if day == 0 || day > max_day || hour > 23 || minute > 59 || second > 59 {
        return Err(invalid());
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ids_and_points() {
        assert!("00000000-0000-0000-0000-000000000001".parse::<Id>().is_ok());
        assert!("invalid".parse::<Id>().is_err());
        assert!(Point {
            x: f64::NAN,
            y: 0.5
        }
        .validate()
        .is_err());
    }
}
