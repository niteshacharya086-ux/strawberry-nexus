//! Project metadata operations.
#![forbid(unsafe_code)]
use domain::{Guild, Project};
use shared_types::Error;

/// Rename a project after checking its display name.
pub fn rename(project: &mut Project, name: String) -> Result<(), Error> {
    if name.trim().is_empty() {
        return Err(Error::invalid("name", "must not be blank"));
    }
    project.name = name;
    Ok(())
}
/// Replace guild metadata while preserving its identity.
pub fn update_guild(project: &mut Project, guild: Guild) -> Result<(), Error> {
    if project.guild.id != guild.id {
        return Err(Error::Rejected("guild identity cannot change".into()));
    }
    project.guild = guild;
    Ok(())
}
/// Archive or restore a project without deleting its records.
pub fn set_archived(project: &mut Project, archived: bool) {
    project.archived = archived;
}
