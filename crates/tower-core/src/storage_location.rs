//! Where Tower keeps its own data. Each operating system has its own rule, in its own file
//! (ADR 0006).

#[cfg(target_os = "linux")]
mod storage_location_linux;

#[cfg(target_os = "linux")]
pub use storage_location_linux::{config_folder, data_folder};
