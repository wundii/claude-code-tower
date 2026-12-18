//! Talks HTTP with GitLab and GitHub (spec 0027). Behind a trait, so tests reach no network.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

/// How long one request may take, from connecting to the last byte.
const LIMIT: Duration = Duration::from_secs(20);
/// How Tower introduces itself. GitHub refuses requests without a name.
const USER_AGENT: &str = "Tower";

/// What a server answered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HttpReply {
    pub status: u16,
    pub body: String,
}

impl HttpReply {
    pub fn succeeded(&self) -> bool {
        (200..300).contains(&self.status)
    }
}

/// HTTP to the servers of GitLab and GitHub.
pub trait Http: Send + Sync {
    /// Sends a request with these headers and, unless it is `GET`, a body in JSON. Any status
    /// is an answer; only a server that cannot be reached in time is an error.
    ///
    /// # Errors
    ///
    /// Fails with what went wrong if there was no answer.
    fn send(
        &self,
        method: Method,
        url: &str,
        headers: &[(&str, &str)],
        body: Option<&str>,
    ) -> Result<HttpReply, String>;

    /// Asks for the address.
    ///
    /// # Errors
    ///
    /// Fails with what went wrong if there was no answer.
    fn get(&self, url: &str, headers: &[(&str, &str)]) -> Result<HttpReply, String> {
        self.send(Method::Get, url, headers, None)
    }
}

/// What a request does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Method {
    Get,
    Post,
    Put,
    Patch,
    Delete,
}

impl Method {
    pub fn name(self) -> &'static str {
        match self {
            Method::Get => "GET",
            Method::Post => "POST",
            Method::Put => "PUT",
            Method::Patch => "PATCH",
            Method::Delete => "DELETE",
        }
    }
}

/// HTTP over the network, encrypted with rustls.
pub struct NetworkHttp {
    agent: ureq::Agent,
}

impl Default for NetworkHttp {
    fn default() -> Self {
        let config = ureq::Agent::config_builder()
            .timeout_global(Some(LIMIT))
            .http_status_as_error(false)
            .user_agent(USER_AGENT)
            .build();

        Self {
            agent: config.into(),
        }
    }
}

impl Http for NetworkHttp {
    fn send(
        &self,
        method: Method,
        url: &str,
        headers: &[(&str, &str)],
        body: Option<&str>,
    ) -> Result<HttpReply, String> {
        let mut request = ureq::http::Request::builder()
            .method(method.name())
            .uri(url);
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        if body.is_some() {
            request = request.header("Content-Type", "application/json");
        }
        let request = request
            .body(body.unwrap_or_default().to_string())
            .map_err(|error| error.to_string())?;

        let mut response = self.agent.run(request).map_err(|error| error.to_string())?;
        let status = response.status().as_u16();
        let body = response
            .body_mut()
            .read_to_string()
            .map_err(|error| error.to_string())?;

        Ok(HttpReply { status, body })
    }
}

/// Answers from a table instead of the network, for tests and example data. An address it
/// was not told about cannot be reached.
#[derive(Debug, Default)]
pub struct ScriptedHttp {
    replies: Mutex<HashMap<String, HttpReply>>,
    asked: Mutex<Vec<String>>,
}

impl ScriptedHttp {
    /// From now on a `GET` of the address answers with this status and body.
    pub fn answer(&self, url: &str, status: u16, body: &str) {
        self.answer_to(Method::Get, url, status, body);
    }

    /// From now on a request of this kind to the address answers with this status and body.
    pub fn answer_to(&self, method: Method, url: &str, status: u16, body: &str) {
        self.replies
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(
                format!("{} {url}", method.name()),
                HttpReply {
                    status,
                    body: body.to_string(),
                },
            );
    }

    /// Every `GET` asked for so far, with the headers after a blank, in order. Other requests
    /// start with their method and end with their body.
    pub fn asked(&self) -> Vec<String> {
        self.asked
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

impl Http for ScriptedHttp {
    fn send(
        &self,
        method: Method,
        url: &str,
        headers: &[(&str, &str)],
        body: Option<&str>,
    ) -> Result<HttpReply, String> {
        let shown: Vec<String> = headers
            .iter()
            .map(|(name, value)| format!("{name}={value}"))
            .collect();
        let mut line = format!("{url} {}", shown.join(" ")).trim_end().to_string();
        if method != Method::Get {
            line = format!("{} {line} {}", method.name(), body.unwrap_or_default())
                .trim_end()
                .to_string();
        }
        self.asked
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push(line);

        self.replies
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&format!("{} {url}", method.name()))
            .cloned()
            .ok_or_else(|| format!("{url} cannot be reached"))
    }
}
