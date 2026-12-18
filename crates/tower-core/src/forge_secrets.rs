//! Keeps the tokens for GitLab and GitHub in the keyring of the system (ADR 0019), never in a
//! file of Tower.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};

/// The service under which Tower's entries stand in the keyring.
const SERVICE: &str = "tower";

/// Where tokens are kept. Every key is one instance (`gitlab:git.example.com`).
pub trait Secrets: Send + Sync {
    /// The secret under this key, `None` if there is none.
    ///
    /// # Errors
    ///
    /// Fails if the keyring cannot be reached.
    fn read(&self, key: &str) -> Result<Option<String>, String>;

    /// Keeps the secret under this key, in place of an earlier one.
    ///
    /// # Errors
    ///
    /// Fails if the keyring cannot be reached or refuses.
    fn write(&self, key: &str, secret: &str) -> Result<(), String>;

    /// Takes the secret under this key away. No secret is no error.
    ///
    /// # Errors
    ///
    /// Fails if the keyring cannot be reached.
    fn delete(&self, key: &str) -> Result<(), String>;
}

/// The keyring of the system: the Secret Service under Linux.
#[derive(Debug, Clone, Copy, Default)]
pub struct Keyring;

impl Keyring {
    fn entry(key: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, key).map_err(|error| error.to_string())
    }
}

impl Secrets for Keyring {
    fn read(&self, key: &str) -> Result<Option<String>, String> {
        match Self::entry(key)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    fn write(&self, key: &str, secret: &str) -> Result<(), String> {
        Self::entry(key)?
            .set_password(secret)
            .map_err(|error| error.to_string())
    }

    fn delete(&self, key: &str) -> Result<(), String> {
        match Self::entry(key)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    }
}

/// Secrets in memory only, for tests and example data. One that is `broken` behaves like a
/// system without a keyring.
#[derive(Debug, Default)]
pub struct MemorySecrets {
    kept: Mutex<HashMap<String, String>>,
    broken: bool,
}

impl MemorySecrets {
    /// A keyring that cannot be reached.
    pub fn broken() -> Self {
        Self {
            kept: Mutex::default(),
            broken: true,
        }
    }

    fn check(&self) -> Result<(), String> {
        if self.broken {
            return Err("no keyring".to_string());
        }
        Ok(())
    }
}

impl Secrets for MemorySecrets {
    fn read(&self, key: &str) -> Result<Option<String>, String> {
        self.check()?;
        Ok(self
            .kept
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(key)
            .cloned())
    }

    fn write(&self, key: &str, secret: &str) -> Result<(), String> {
        self.check()?;
        self.kept
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(key.to_string(), secret.to_string());
        Ok(())
    }

    fn delete(&self, key: &str) -> Result<(), String> {
        self.check()?;
        self.kept
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(key);
        Ok(())
    }
}
