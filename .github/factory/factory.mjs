// The factory's steps, run by .github/workflows/factory.yml, merging-agent.yml and review.yml.
//
//   node .github/factory/factory.mjs start            names the branch and starts the checklist
//   node .github/factory/factory.mjs stage <name>     runs one stage with OpenCode and commits it
//   node .github/factory/factory.mjs pull-request     pushes the branch and opens a draft pull request
//   node .github/factory/factory.mjs merge            the merging agent: merges main into this branch
//   node .github/factory/factory.mjs failed           marks the checklist where the run stopped
//
// OpenCode signs in with OPENCODE_API_KEY from the environment (the repo secret), so the runs use
// the subscription the key belongs to. FACTORY_MODEL picks the model. GitHub calls use the
// workflow's own token (GH_TOKEN).

import {
  appendFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import console from "node:console";
import process from "node:process";
import { join } from "node:path";
import { clearInterval, setInterval } from "node:timers";

const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const temp = env.RUNNER_TEMP ?? "/tmp";
const base = env.BASE || "main";
const statePath = join(temp, "factory-state.json");
const logs = join(temp, "factory-logs");
mkdirSync(logs, { recursive: true });

const CHECKLIST = [
  "Plan",
  "Design",
  "Build",
  "Test",
  "Pull request",
  "Review",
  "Review fixes",
];

// The steps in order, and where each starts on the checklist, so a run can start again partway
// (the workflow's "from" input). Steps before FROM are skipped.
const ORDER = [
  "plan",
  "design",
  "build-plan",
  "build",
  "test",
  "pull-request",
  "review",
  "review-fix",
  "finish",
];
const AT = {
  plan: 0,
  design: 1,
  "build-plan": 2,
  build: 2,
  test: 3,
  "pull-request": 4,
  review: 5,
  "review-fix": 6,
  finish: 7,
};
const from = env.FROM || "plan";
if (!ORDER.includes(from)) throw new Error(`No stage called ${from}`);
function skipped(step) {
  if (ORDER.indexOf(step) >= ORDER.indexOf(from)) return false;
  console.log(`Skipped: this run starts at ${from}.`);
  return true;
}

// Each stage: its prompt, the session it runs in, the commit it ends with, and the checklist
// item it completes. A new session starts fresh; the others carry on from an earlier stage.
const STAGES = {
  plan: {
    prompt: "1-plan.md",
    session: "plan",
    fresh: true,
    commit: "Plan: intent.md agreed",
    done: 1,
  },
  design: {
    prompt: "2-design.md",
    session: "plan",
    commit: "Design: the spec",
    done: 2,
  },
  "build-plan": {
    prompt: "3-build-plan.md",
    session: "plan",
    commit: "Build: plan.md",
  },
  build: {
    prompt: "4-build.md",
    session: "build",
    fresh: true,
    commit: () => `Build: ${title()}`,
    done: 3,
  },
  test: {
    prompt: "5-test.md",
    session: "build",
    commit: "Test: checks and ui-check",
    done: 4,
    // The stage's deliverable. A tick on the checklist means the process exited, not that the work
    // is there: the inline ui-check ran three minutes, wrote nothing and still ticked Test.
    verify: () =>
      existsSync(join("docs/changes", branch(), "ui-check.md"))
        ? null
        : `docs/changes/${branch()}/ui-check.md is missing — the ui-check report was never written, so this stage does not count`,
  },
  review: {
    prompt: "6-review.md",
    session: "review",
    fresh: true,
    commit: "Deploy: review",
    done: 6,
  },
  "review-fix": {
    prompt: "7-review-fix.md",
    session: "build",
    commit: "Deploy: review fixes",
    done: 7,
  },
  "review-pr": { prompt: "review-pr.md", session: "review-pr", fresh: true },
  merge: {
    prompt: "merge.md",
    session: "merge",
    fresh: true,
    commit: "Fix: after merging main",
  },
};

function loadState() {
  return existsSync(statePath)
    ? JSON.parse(readFileSync(statePath, "utf8"))
    : {};
}
function saveState(state) {
  writeFileSync(statePath, JSON.stringify(state, null, 2));
}
function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
    ...options,
  }).trim();
}
function git(...args) {
  return run("git", args);
}
function gh(args, input) {
  return run("gh", args, { input });
}
function title() {
  return (env.ISSUE_TITLE ?? "").replace(/^intent:\s*/i, "");
}
function branch() {
  return env.BRANCH;
}

function checklist(done, failed = false) {
  const state = loadState();
  const lines = CHECKLIST.map((name, i) => {
    if (i < done) return `- [x] ${name}`;
    if (i === done)
      return `- [ ] **${name}**${failed ? " (stopped: see the run)" : " (working)"}`;
    return `- [ ] ${name}`;
  });
  const finished = done >= CHECKLIST.length;
  const head = finished
    ? `**Factory:** finished on branch \`${branch()}\`. The pull request is ready for a person to review and merge.`
    : `**Factory:** working on this issue on branch \`${branch()}\`.`;
  const body = [head, "", ...lines, "", `[Watch the run](${env.RUN_URL})`].join(
    "\n",
  );
  if (state.commentId) {
    gh(
      [
        "api",
        "-X",
        "PATCH",
        `repos/${repo}/issues/comments/${state.commentId}`,
        "-F",
        "body=@-",
      ],
      body,
    );
  } else {
    state.commentId = gh(
      [
        "api",
        `repos/${repo}/issues/${env.ISSUE_NUMBER}/comments`,
        "-F",
        "body=@-",
        "--jq",
        ".id",
      ],
      body,
    );
  }
  state.done = done;
  saveState(state);
}

function commitAll(message) {
  git("add", "-A");
  const staged = spawnSync("git", ["diff", "--cached", "--quiet"]).status !== 0;
  if (staged) git("commit", "-q", "-m", message);
  return staged;
}

// The books' checks may not change on any factory branch, once main has them.
// The change that adds them (the books) is the one branch allowed to write them.
function guardProtected() {
  if (!env.PROTECTED) return;
  const onMain =
    spawnSync("git", ["cat-file", "-e", `origin/${base}:${env.PROTECTED}`])
      .status === 0;
  if (!onMain) return;
  const changed =
    spawnSync("git", ["diff", "--quiet", `origin/${base}`, "--", env.PROTECTED])
      .status !== 0;
  if (changed) {
    console.error(`::error::The factory may not change ${env.PROTECTED}.`);
    process.exit(1);
  }
}

// The branch goes up after every stage, so a run stopped at any point leaves its work on GitHub
// and can be restarted from the stage it reached. Forced, because starting again from `plan`
// rebuilds a branch an earlier attempt already created — the old commits are replaced rather than
// the push refused.
function push() {
  const url = `https://x-access-token:${env.GH_TOKEN}@github.com/${repo}.git`;
  run("git", ["push", "-q", "--force", url, `HEAD:refs/heads/${branch()}`]);
}

// One stage's own budget. The run's 340 minutes belongs to the whole pipeline, so a stage that
// hangs must not spend it: one that has produced no event for STALL_MINUTES is stuck, and one
// running past its own ceiling is too slow to keep — either way the stage is killed and fails
// like any other, and the branch keeps whatever it has committed.
//
// The stall limit is twice the longest silence a healthy stage has produced: opencode does not
// relay a subagent's events to the parent's stdout, so the ui-check pass looks dead from here —
// 48 minutes of it in the run that built profit and loss, 44 in the one that built journal, both
// ending when the subagent came back. 45 minutes killed a healthy stage on issue 6's first
// watchdogged run; 90 leaves them room while still catching a stage that stops for good. The
// ceilings are the stages' real durations with headroom (test runs 58-65 minutes, and hung for
// 5h15m on issue 6). Plan is 90 rather than 60 because issue 16's first run was killed at exactly
// 60 still mid-research: the biggest intent yet, on an hour when single model turns took minutes
// each (one ECONNRESET, one 10-minute gap), 53 tool calls — reads, greps, shells — and not one
// file write, the agent verifying every constraint of the intent before writing anything.
// Build is 240 because issue 16's build measured it twice: attempt 3 printed "Done — all six
// phases" at 145 minutes (its exit then hung on its own background dev server, which the guide
// now forbids) and attempt 4's final gate was green at 176 minutes when the ceiling killed it
// mid wording-fix in STATUS — ~175 minutes is this change's real duration, and a ceiling is
// that with headroom. preserveInterrupted() keeps a killed stage's tree on the branch either way.
const STALL_MINUTES = 90;
const CEILING_MINUTES = {
  plan: 90,
  design: 90,
  "build-plan": 150,
  build: 240,
  test: 150,
  "pull-request": 30,
  review: 90,
  "review-fix": 120,
  finish: 30,
};

// One stage, run headlessly: opencode run --session creates the session or continues it, so a
// stage that shares a session with an earlier one picks up where that stage left off. The output
// is JSONL (step_start / tool_use / text / step_finish events): it is written to the run's
// artifact as it arrives and every event is reported on the run's log as it arrives, so a run
// killed mid-stage keeps its transcript and the log shows where the agent had got to.
async function opencode(stageName) {
  const stage = STAGES[stageName];
  const state = loadState();
  state.sessions ??= {};
  const prompt = readFileSync(join(import.meta.dirname, stage.prompt), "utf8")
    .replaceAll("{{BRANCH}}", branch() ?? "")
    .replaceAll("{{INTENT}}", env.ISSUE_BODY ?? "")
    .replaceAll("{{BASE}}", base);
  const guide =
    "Run any subagents in the foreground and wait for each to finish before you end your turn. " +
    "Stop every background process you started — a dev server, a watcher — before you end your turn: " +
    "the stage waits for background tasks to finish, so one left alive keeps the stage open until the " +
    "watchdog kills it and the work is lost uncommitted (issue 16's Build, 2026-12-03: finished and " +
    "green, then killed five minutes later for an `npm run dev` it never stopped). " +
    "You are on one of GitHub's computers, which is much slower than a developer's. When your task asks you to run " +
    "the checks, run npm run check:quick, never npm run check, as the project's CI does (the lead runs the " +
    "end-to-end and speed tests on their own computer). Run no checks your task doesn't ask for.";
  if (stage.fresh || !state.sessions[stage.session]) {
    state.sessions[stage.session] = `ses_${randomUUID().replaceAll("-", "")}`;
  }
  saveState(state);
  const args = [
    "run",
    "--standalone",
    "--auto",
    "--archived",
    "--session",
    state.sessions[stage.session],
    "--format",
    "json",
    ...(env.FACTORY_MODEL ? ["--model", env.FACTORY_MODEL] : []),
    `${guide}\n\n${prompt}`,
  ];
  const log = join(logs, `${stageName}.jsonl`);
  console.log(
    `OpenCode: ${stageName}, session ${state.sessions[stage.session]}`,
  );
  const stream = createWriteStream(log, { flags: "w" });
  const child = spawn("opencode", args, {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const chunks = [];
  let pending = "";
  let lastEventAt = Date.now();
  const startedAt = Date.now();
  const ceiling = CEILING_MINUTES[stageName] ?? 150;
  // The watchdog reads the events rather than only the clock: a stage quietly working is left
  // alone however long it takes, while one that goes silent, or drags past its ceiling, is
  // killed and says so in the log instead of spending the run's whole budget.
  const watchdog = setInterval(() => {
    const quiet = (Date.now() - lastEventAt) / 60_000;
    const elapsed = (Date.now() - startedAt) / 60_000;
    const reason =
      quiet >= STALL_MINUTES
        ? `no event for ${Math.floor(quiet)} minutes`
        : elapsed >= ceiling
          ? `${Math.floor(elapsed)} minutes, over its ${ceiling}-minute ceiling`
          : null;
    if (!reason) return;
    console.error(
      `::error::${stageName} is stuck: ${reason}. Killing it so the run's budget survives.`,
    );
    child.kill("SIGKILL");
  }, 5_000);
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    lastEventAt = Date.now();
    chunks.push(chunk);
    stream.write(chunk);
    // Report whole lines only: a chunk can split an event in half.
    pending += chunk;
    let end = pending.indexOf("\n");
    while (end >= 0) {
      const line = pending.slice(0, end);
      pending = pending.slice(end + 1);
      reportEvent(line);
      end = pending.indexOf("\n");
    }
  });
  const [status, signal] = await new Promise((resolve) => {
    child.on("exit", (code, why) => resolve([code, why]));
  });
  clearInterval(watchdog);
  stream.end();
  const output = chunks.join("");
  summarize(output);
  if (status !== 0) {
    const tail = output.trim().split("\n").slice(-3).join("\n");
    if (tail) console.log(`Last output:\n${tail}`);
    console.error(
      `::error::OpenCode stopped with exit code ${status ?? signal} in ${stageName}.`,
    );
    preserveInterrupted(stageName);
    process.exit(status ?? 1);
  }
}

// The runner's tree dies with the runner, so a stage killed at its ceiling can take hours of
// finished work with it — issue 16's Build twice, both green when killed (2026-12-03). The
// rule a stage that fails verify already follows ("a stage that did half its work keeps that
// half on the branch"), extended to a stage that never gets to the commit: commit what it
// wrote and push, so the restart continues from a real tree instead of from nothing.
// A mid-merge state is left alone: committing it would mark conflicts resolved with their
// markers still in the files, and the next merge would never see them.
function preserveInterrupted(stageName) {
  try {
    guardProtected();
    if (existsSync(".git/MERGE_HEAD")) {
      console.log("Mid-merge — not preserving the merge state.");
      return;
    }
    const name = stageName.charAt(0).toUpperCase() + stageName.slice(1);
    const committed = commitAll(
      `${name}: work in progress, preserved when the stage was killed`,
    );
    if (!committed) {
      console.log("Nothing to preserve: the tree has no changes.");
      return;
    }
    push();
    console.log(
      `Preserved the interrupted work as ${git("rev-parse", "--short", "HEAD")}.`,
    );
  } catch (error) {
    console.error(
      `::warning::Could not preserve the interrupted work: ${String(error?.message ?? error)}`,
    );
  }
}

// One line per event on the run's log, so the log shows the agent working while it works instead
// of only when it finishes. Anything unparseable is left to the log itself.
function reportEvent(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return;
  }
  const at =
    typeof event.timestamp === "number"
      ? new Date(event.timestamp).toISOString().slice(11, 19)
      : "";
  const part = event.part ?? {};
  if (event.type === "tool_use") {
    const input = JSON.stringify(part.state?.input ?? {});
    console.log(`[${at}] ${part.tool ?? "tool"} ${input.slice(0, 160)}`);
  } else if (event.type === "text") {
    const text = String(part.text ?? "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) console.log(`[${at}] ${text.slice(0, 300)}`);
  } else if (event.type === "step_start") {
    console.log(`[${at}] step`);
  }
}

// What the stage did, read from the JSONL: how long it ran, how many steps, and the last thing
// the agent said. Anything unparseable is left to the log itself.
function summarize(output) {
  const events = output
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const steps = events.filter((event) => event.type === "step_finish");
  const texts = events.filter((event) => event.type === "text");
  const first = events[0]?.timestamp;
  const last = events.at(-1)?.timestamp;
  const minutes =
    typeof first === "number" && typeof last === "number"
      ? Math.round((last - first) / 60000)
      : 0;
  console.log(`Done in ${minutes} min, ${steps.length} steps.`);
  const final = texts.at(-1)?.part?.text;
  if (final) console.log(final);
  else console.log("No text in the output.");
}

const [command, arg] = process.argv.slice(2);

if (command === "start") {
  if (from !== "plan") {
    // Starting again partway: carry on with the issue's checklist the run already left behind.
    const state = loadState();
    const mine = gh([
      "api",
      `repos/${repo}/issues/${env.ISSUE_NUMBER}/comments`,
      "--paginate",
      "--jq",
      '.[] | select(.user.login == "github-actions[bot]" and (.body | startswith("**Factory:**"))) | .id',
    ]);
    const ids = mine.split("\n").filter(Boolean);
    if (ids.length) state.commentId = ids[ids.length - 1];
    saveState(state);
  }
  checklist(AT[from]);
} else if (command === "stage") {
  const stage = STAGES[arg];
  if (!stage) throw new Error(`No stage called ${arg}`);
  if (ORDER.includes(arg) && skipped(arg)) process.exit(0);
  await opencode(arg);
  guardProtected();
  const message =
    typeof stage.commit === "function" ? stage.commit() : stage.commit;
  commitAll(message);
  push();
  // Checked after the commit and the push, so a stage that did half its work keeps that half on
  // the branch even when it fails this — the restart then picks up from here, not from nothing.
  const problem = stage.verify?.();
  if (problem) {
    console.error(`::error::${problem}`);
    process.exit(1);
  }
  if (stage.done !== undefined && env.ISSUE_NUMBER) checklist(stage.done);
} else if (command === "pull-request") {
  if (skipped("pull-request")) process.exit(0);
  push();
  // A restart after this stage has already run must reuse the pull request it opened rather than
  // fail on a second `gh pr create` — `from: test` is a normal restart once a PR exists.
  const open = gh([
    "pr",
    "list",
    "--head",
    branch(),
    "--base",
    base,
    "--state",
    "open",
    "--json",
    "number",
    "--jq",
    "length",
  ]).trim();
  if (open !== "0") {
    console.log(`A pull request for ${branch()} is already open — reusing it.`);
    checklist(5);
    process.exit(0);
  }
  const intentPath = `docs/changes/${branch()}/intent.md`;
  const intent = existsSync(intentPath) ? readFileSync(intentPath, "utf8") : "";
  const body = `Built by the factory from #${env.ISSUE_NUMBER}. A review by a second agent and its fixes follow.\n\n${intent}`;
  gh(
    [
      "pr",
      "create",
      "--draft",
      "--base",
      base,
      "--head",
      branch(),
      "--title",
      title(),
      "--label",
      "factory",
      "--body-file",
      "-",
    ],
    body,
  );
  checklist(5);
} else if (command === "post-review") {
  if (skipped("review")) process.exit(0);
  const reviewPath = `docs/changes/${branch()}/review.md`;
  const review = existsSync(reviewPath)
    ? readFileSync(reviewPath, "utf8")
    : "The reviewer wrote no report.";
  gh(
    ["pr", "comment", branch(), "--body-file", "-"],
    `**Review by a second agent, in a fresh session:**\n\n${review}`,
  );
} else if (command === "finish") {
  gh(["pr", "ready", branch()]);
  const sha = git("rev-parse", "HEAD");
  gh([
    "api",
    `repos/${repo}/statuses/${sha}`,
    "-f",
    "state=success",
    "-f",
    "context=factory / npm run check:quick",
    "-f",
    "description=Passed in the factory's last stage",
  ]);
  checklist(CHECKLIST.length);
} else if (command === "merge") {
  await opencode("merge");
  if (existsSync(".git/MERGE_HEAD")) {
    git("add", "-A");
    git("commit", "-q", "--no-edit");
  }
  guardProtected();
  commitAll(STAGES.merge.commit);
  push();
  const sha = git("rev-parse", "HEAD");
  gh([
    "api",
    `repos/${repo}/statuses/${sha}`,
    "-f",
    "state=success",
    "-f",
    "context=factory / npm run check:quick",
    "-f",
    "description=Passed after merging main",
  ]);
  gh([
    "pr",
    "comment",
    branch(),
    "--body",
    `The merging agent merged ${base} into this branch, and npm run check:quick passes.`,
  ]);
} else if (command === "review-pr") {
  await opencode("review-pr");
  const report = existsSync("review-report.md")
    ? readFileSync("review-report.md", "utf8")
    : "The reviewer wrote no report.";
  gh(
    ["pr", "comment", env.PR_NUMBER, "--body-file", "-"],
    `**Review agent:**\n\n${report}`,
  );
} else if (command === "failed") {
  const state = loadState();
  if (env.ISSUE_NUMBER && state.commentId) checklist(state.done ?? 0, true);
} else if (command === "output-branch") {
  appendFileSync(env.GITHUB_ENV, `BRANCH=${arg}\n`);
} else {
  console.error(
    "Usage: factory.mjs start | stage <name> | pull-request | post-review | finish | merge | review-pr | failed",
  );
  process.exit(1);
}
