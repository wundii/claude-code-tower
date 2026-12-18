//! The example merge requests the UI shows without a core (spec 0027). The list is laid out by
//! the core, like a real one.

use std::collections::BTreeMap;

use tower_core::forge::{
    CommentPlace, Discussion, DraftComment, ForgeInstance, ForgeKind, ForgeUser, LinePosition,
    LineRef, MergeRequest, Note, Pipeline, PipelineState, Reviewer,
};
use tower_core::merge_requests::{
    ChangeSize, DraftInReview, KeptList, ListContext, MergeRequestFilter, MergeRequestList,
    MergeRequestReview, ReviewContext, ReviewDiscussion, list_view, my_review, review_view,
};
use tower_core::mr_diff::{ReviewChange, ReviewCommit, ReviewFile};

/// 2026-12-05 16:20 UTC, like the newest commit of the example history.
pub const NEWEST: u32 = 1_796_487_600;
const HOUR: u32 = 3600;
pub const HOST: &str = "gitlab.beispiel.de";
pub const ME: &str = "beispiel";
const WEB: &str = "https://gitlab.beispiel.de/beispiel/claude-code-tower/-/merge_requests";

fn user(user: &str, name: Option<&str>) -> ForgeUser {
    ForgeUser {
        user: user.to_string(),
        name: name.map(ToString::to_string),
    }
}

fn reviewer(name: &str, full: &str, approved: bool) -> Reviewer {
    Reviewer {
        user: user(name, Some(full)),
        approved,
    }
}

fn pipeline(state: PipelineState, minutes: u32) -> Pipeline {
    Pipeline {
        state,
        web_url: Some(
            "https://gitlab.beispiel.de/beispiel/claude-code-tower/-/pipelines/1".to_string(),
        ),
        duration_seconds: Some(minutes * 60),
    }
}

fn open_talk(id: &str, author: &str, body: &str) -> Discussion {
    Discussion {
        id: id.to_string(),
        resolvable: true,
        resolved: false,
        position: None,
        notes: vec![Note {
            id: format!("{id}-1"),
            author: user(author, None),
            body: body.to_string(),
            created_seconds: NEWEST - HOUR,
        }],
    }
}

/// A place in `render.rs` of the example, which was `print.rs` before.
fn at_render(line: LineRef, start: Option<LineRef>) -> LinePosition {
    LinePosition {
        path: "src/invoice/render.rs".to_string(),
        old_path: "src/invoice/print.rs".to_string(),
        new_line: line.new_line,
        old_line: line.old_line,
        start,
        head: Some(format!("head{}", 482)),
        base: None,
    }
}

#[allow(clippy::too_many_arguments)]
fn request(
    number: u32,
    title: &str,
    branch: &str,
    author: ForgeUser,
    hours_ago: u32,
    reviewers: Vec<Reviewer>,
    pipeline: Option<Pipeline>,
    labels: &[&str],
) -> MergeRequest {
    MergeRequest {
        number,
        title: title.to_string(),
        description: String::new(),
        source_branch: branch.to_string(),
        target_branch: "main".to_string(),
        author,
        draft: title.starts_with("Draft:"),
        labels: labels.iter().map(ToString::to_string).collect(),
        updated_seconds: NEWEST - hours_ago * HOUR,
        web_url: format!("{WEB}/{number}"),
        head: format!("head{number}"),
        base: Some("base".to_string()),
        start: None,
        approved_by: reviewers
            .iter()
            .filter(|reviewer| reviewer.approved)
            .map(|reviewer| reviewer.user.user.clone())
            .collect(),
        reviewers,
        pipeline,
        discussions: Vec::new(),
    }
}

/// The open merge requests of the example project.
pub fn example_requests() -> Vec<MergeRequest> {
    let kai = || user("kai", Some("Kai Kollege"));
    let me = || user(ME, Some("Erika Beispiel"));

    let mut pdf = request(
        482,
        "FB-1234: Rechnungen als PDF exportieren",
        "feature/FB-1234-pdf",
        kai(),
        2,
        vec![
            reviewer(ME, "Erika Beispiel", false),
            reviewer("grace", "Grace Muster", true),
        ],
        Some(pipeline(PipelineState::Success, 7)),
        &["backend"],
    );
    pdf.description = "Rechnungen lassen sich jetzt als PDF herunterladen.\n\n\
        ## Was sich ändert\n\n\
        - Neuer Knopf **PDF** in der Rechnungsansicht\n\
        - `InvoicePdf` setzt die Seite mit der Hausschrift\n\
        - Tests für Umlaute und lange Positionen\n\n\
        Offen: Seitenumbruch bei mehr als 40 Positionen."
        .to_string();
    let mut font = open_talk(
        "d1",
        "grace",
        "Brauchen wir hier wirklich eine eigene Schrift?",
    );
    font.position = Some(at_render(
        LineRef {
            old_line: None,
            new_line: Some(7),
        },
        Some(LineRef {
            old_line: None,
            new_line: Some(6),
        }),
    ));
    font.notes.push(Note {
        id: "d1-2".to_string(),
        author: kai(),
        body: "Die Hausschrift hat Umlaute, die Standardschrift im PDF nicht.".to_string(),
        created_seconds: NEWEST - HOUR / 2,
    });
    let mut printer = open_talk("d4", "grace", "Der `Printer` fehlt dann ganz, oder?");
    printer.resolved = true;
    printer.position = Some(at_render(
        LineRef {
            old_line: Some(2),
            new_line: None,
        },
        None,
    ));
    pdf.discussions = vec![
        font,
        printer,
        open_talk("d2", "grace", "Der Name passt nicht mehr."),
    ];

    let search = request(
        479,
        "FB-1198: Suche über alle Sessions",
        "feature/FB-1198-search",
        user("grace", Some("Grace Muster")),
        5,
        vec![reviewer(ME, "Erika Beispiel", true)],
        Some(pipeline(PipelineState::Failed, 12)),
        &["backend", "ui"],
    );

    let theme = request(
        477,
        "Draft: Neues Theme für die Projektübersicht",
        "theme/overview",
        user("ada", Some("Ada Beispiel")),
        9,
        Vec::new(),
        Some(pipeline(PipelineState::Running, 3)),
        &["ui"],
    );

    let mut usage = request(
        470,
        "FB-1150: Usage-Balken färbt sich ab 80 Prozent",
        "feature/FB-1150-usage",
        me(),
        26,
        vec![reviewer("kai", "Kai Kollege", false)],
        Some(pipeline(PipelineState::Success, 6)),
        &["ui"],
    );
    usage.discussions = vec![open_talk("d3", "kai", "Ab 80 oder ab 90?")];

    let dependencies = request(
        468,
        "Abhängigkeiten aktualisieren",
        "renovate/all",
        user("renovate-bot", None),
        30,
        vec![reviewer(ME, "Erika Beispiel", false)],
        Some(pipeline(PipelineState::Success, 8)),
        &["dependencies"],
    );

    vec![pdf, search, theme, usage, dependencies]
}

/// The list as the core lays it out, without filter and search.
pub fn example_merge_requests() -> MergeRequestList {
    let sizes = BTreeMap::from([
        (
            482,
            ChangeSize {
                added: 312,
                removed: 45,
                files: 9,
            },
        ),
        (
            479,
            ChangeSize {
                added: 128,
                removed: 30,
                files: 6,
            },
        ),
        (
            477,
            ChangeSize {
                added: 84,
                removed: 61,
                files: 4,
            },
        ),
        (
            470,
            ChangeSize {
                added: 22,
                removed: 5,
                files: 2,
            },
        ),
        (
            468,
            ChangeSize {
                added: 410,
                removed: 388,
                files: 1,
            },
        ),
    ]);
    let kept = KeptList {
        host: HOST.to_string(),
        fetched_seconds: NEWEST,
        requests: example_requests(),
        sizes,
    };
    let reviews = |request: &MergeRequest| my_review(request, Some(ME));
    let context = ListContext {
        instance: ForgeInstance {
            kind: ForgeKind::GitLab,
            host: HOST.to_string(),
        },
        me: Some(ME),
        jira: Some("https://jira.beispiel.de"),
        offline: false,
        reviews: &reviews,
    };

    list_view(Some(&kept), MergeRequestFilter::default(), "", &context)
}

fn file(path: &str, change: ReviewChange, added: u32, removed: u32) -> ReviewFile {
    ReviewFile {
        path: path.to_string(),
        old_path: None,
        change,
        added: Some(added),
        removed: Some(removed),
        generated: path == "Cargo.lock",
        seen: false,
        new_since_review: false,
    }
}

fn commit(id: &str, subject: &str, hours_ago: u32) -> ReviewCommit {
    ReviewCommit {
        id: id.to_string(),
        subject: subject.to_string(),
        author: "Kai Kollege".to_string(),
        at_seconds: NEWEST - hours_ago * HOUR,
        new_since_review: false,
    }
}

/// The review of `!482` as the core lays it out.
pub fn example_merge_request_review() -> MergeRequestReview {
    let Some(request) = example_requests()
        .into_iter()
        .find(|request| request.number == 482)
    else {
        unreachable!("the example has !482");
    };
    let mut renamed = file("src/invoice/render.rs", ReviewChange::Renamed, 12, 4);
    renamed.old_path = Some("src/invoice/print.rs".to_string());
    let mut files = vec![
        file("src/invoice/pdf.rs", ReviewChange::Added, 148, 0),
        renamed,
        file("src/invoice/mod.rs", ReviewChange::Changed, 6, 2),
        file("src/invoice/fonts.rs", ReviewChange::Changed, 31, 9),
        file(
            "ui/src/lib/InvoiceView.svelte",
            ReviewChange::Changed,
            18,
            3,
        ),
        file("ui/src/lib/invoice.test.ts", ReviewChange::Changed, 40, 0),
        file("tests/pdf_umlauts.rs", ReviewChange::Added, 52, 0),
        file("docs/old-print.md", ReviewChange::Removed, 0, 27),
        file("Cargo.lock", ReviewChange::Changed, 5, 0),
    ];

    let review = my_review(&request, Some(ME));
    for file in &mut files {
        file.seen = matches!(
            file.path.as_str(),
            "src/invoice/mod.rs" | "src/invoice/pdf.rs"
        );
    }

    let discussions = request
        .discussions
        .iter()
        .map(|discussion| ReviewDiscussion {
            discussion: discussion.clone(),
            line: discussion.position.as_ref().map(|position| LineRef {
                old_line: position.old_line,
                new_line: position.new_line,
            }),
            start: discussion
                .position
                .as_ref()
                .and_then(|position| position.start),
            outdated: false,
        })
        .collect();
    let draft_comments = vec![DraftInReview {
        comment: DraftComment {
            id: "d1".to_string(),
            body: "Hier reicht `fonts::HOUSE_FONT`, ohne eigenen Import.".to_string(),
            place: Some(CommentPlace {
                path: "src/invoice/render.rs".to_string(),
                old_path: "src/invoice/print.rs".to_string(),
                line: LineRef {
                    old_line: None,
                    new_line: Some(3),
                },
                start: None,
                base: "base".to_string(),
                head: "head482".to_string(),
            }),
        },
        gone: false,
    }];

    review_view(
        request,
        ReviewContext {
            instance: ForgeInstance {
                kind: ForgeKind::GitLab,
                host: HOST.to_string(),
            },
            me: Some(ME),
            jira: Some("https://jira.beispiel.de"),
            offline: false,
            fetched_seconds: Some(NEWEST),
            size: Some(ChangeSize {
                added: 312,
                removed: 45,
                files: 9,
            }),
            base: Some("base".to_string()),
            reviewed_head: None,
            review,
            files,
            commits: vec![
                commit("c3a1f0e", "Tests für Umlaute im PDF", 2),
                commit("b72e9d4", "PDF-Knopf in der Rechnungsansicht", 4),
                commit("a19c2b7", "InvoicePdf setzt die Seite", 6),
            ],
            discussions,
            draft_comments,
        },
    )
}
