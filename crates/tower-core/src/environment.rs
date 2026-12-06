//! Access to environment variables behind a trait, so code that reads them can be tested with
//! fixed values.

/// Read access to environment variables.
pub trait Environment {
    /// The value of the variable, or `None` if it is not set or not valid Unicode.
    fn variable(&self, name: &str) -> Option<String>;
}

/// The environment of the running process.
#[derive(Debug, Clone, Copy, Default)]
pub struct ProcessEnvironment;

impl Environment for ProcessEnvironment {
    fn variable(&self, name: &str) -> Option<String> {
        std::env::var(name).ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_variable_that_is_set() {
        // PATH is set wherever the tests run.
        assert!(ProcessEnvironment.variable("PATH").is_some());
    }

    #[test]
    fn returns_none_for_a_variable_that_is_not_set() {
        assert_eq!(
            ProcessEnvironment.variable("TOWER_TEST_VARIABLE_THAT_IS_NOT_SET"),
            None
        );
    }
}
