# Parallel Worktree and AI-SDLC Workflow

A reusable guide for delivering changes with AI coding agents, including
parallel workstreams, planning artifacts, testing, review, and integration.

Adapt branch names, documentation paths, prompts, and commands to your project.
Not every project needs every stage or artifact.

## Principles

- Treat product requirements and specifications as the authority for intended
  behavior.
- Agree on the outcome before asking an agent to implement it.
- Keep parallel changes isolated in separate branches and worktrees.
- Make dependencies explicit: independent work can proceed together; dependent
  implementation waits for its prerequisite.
- Do not merge changes into a worktree while an agent is actively editing it.
- Verify the requirements with tests and review; a passing build alone is not
  proof of correctness.
- Keep a person responsible for decisions, review, and merging.

## At a glance

The common AI-SDLC sequence is **Plan → Build → Test → Deploy**. Planning is
often split into Intent, Design, and Build Plan so that each has a clear purpose
and review point. Integration and coordination happen throughout the lifecycle.

| Stage | Main artifact or outcome | Good practices |
|---|---|---|
| Intent | Agreed `intent.md` or equivalent | State the problem, user-visible outcome, constraints, exclusions, and measurable success criteria. Resolve ambiguity with the person requesting the change. Describe what and why, not a pre-decided implementation. |
| Design | Updated product specs and documented decisions | Treat existing specs as the source of truth. Describe the product after the change, document important decisions and concerns, and update relevant areas without duplicating requirements. |
| Build Plan | `plan.md` or equivalent | List likely files or areas, ordered work, dependencies, risks, and proof. Tie tests to success criteria. Keep the plan actionable and do not implement while planning. |
| Build | Working implementation and focused tests | Follow the agreed plan and repository conventions. Reuse existing patterns, test new behavior and edge cases, run focused checks as you go, and surface material deviations. |
| Test | Required checks and verification report | Verify the actual success criteria, including failure paths and relevant UI flows. Fix regressions caused by the change, rerun checks, and report exact commands and limitations. |
| Deploy / Review | Review findings, fixes, and release readiness | Review against the base branch and requirements. Report actionable findings with evidence, fix agreed important issues, and rerun checks. In some workflows “Deploy” means review and improve, not production release. |
| Integrate | Verified change on the base branch | Update from the latest base at a safe checkpoint, preserve both sides during conflict resolution, run checks on the integrated result, and merge only when ready. |

## How parallel work connects

This diagram is illustrative. A dependent workstream may plan while a
prerequisite is underway, but should wait to implement against that prerequisite
until it is available and integrated.

```mermaid
flowchart TD
    A[Choose and prepare base branch] --> B[Identify shared work and dependencies]
    B --> C[Create branches and worktrees]

    C --> D[Independent workstream A]
    C --> E[Independent workstream B]
    C --> F[Prerequisite or integration work]

    D --> G[Test and review A]
    E --> H[Test and review B]
    F --> I[Merge prerequisite into base]

    I --> J[Update dependent branch from base]
    J --> K[Build dependent work]
    K --> L[Test and review dependent work]

    G --> M[Integrate completed branches into base]
    H --> M
    L --> M
    M --> N[Run final integrated checks]
    N --> O[Clean up completed worktrees]
```

## 1. Prepare the work

Before creating worktrees:

1. Confirm the base branch and check that its working tree is clean.
2. Read the relevant requirements, specifications, and repository guidance.
3. Identify shared code that multiple workstreams would change. Decide whether
   to prepare it once before parallel work begins.
4. List dependencies and decide which workstreams can proceed independently.
5. Agree on branch names, test commands, merge policy, and any limit on
   concurrent test runs.
6. Give each agent its own branch and worktree.

Replace placeholders in the commands before running them:

```bash
# From the repository root
git status
git switch <base-branch>
git pull
```

Use `git pull` only if the project uses a remote and you intend to update from
it. If shared preparation is needed, make and verify it on a separate branch,
then merge it into the base branch **before** creating feature worktrees.

Create one worktree per workstream:

```bash
# From the repository root; repeat for each workstream
git worktree add ../<project>-<workstream> -b <branch-name>
```

In each worktree, use the project's setup instructions, then check the branch
and working tree before starting:

```bash
cd ../<project>-<workstream>
git status
git branch --show-current
```

Worktrees share Git history and branches but have separate checked-out files. A
commit in one worktree is visible to the others; uncommitted edits are not.

## 2. Plan each change

The planning work is typically divided into **Intent**, **Design**, and
**Build Plan**. A project may combine these, but keep their purposes distinct.

### Intent

The intent describes the problem and desired outcome. It should not lock in
implementation choices unless they are actual constraints.

A useful intent includes:

- **Problem:** Who has the problem, and what is difficult or missing?
- **Proposed outcome:** What should users be able to do or observe?
- **Constraints:** Rules, compatibility requirements, performance limits, or
  other non-negotiables.
- **Out of scope:** Related work that this change explicitly will not include.
- **Success criteria:** Observable, testable statements that define when the
  change is done.

Good intent practices:

- Use concrete, user-visible language.
- Make success criteria measurable or verifiable.
- Resolve ambiguous or conflicting requirements before implementation.
- Check that the intent agrees with existing product requirements and specs.
- Avoid prescribing technical details when the desired behavior is what
  matters.

**Prompt template:**

```text
Read the relevant product requirements, specifications, and code. Help define
an intent for <change>. Identify unclear or conflicting requirements and ask me
about them before finalizing. The intent should cover the problem, proposed
outcome, constraints, out of scope, and measurable success criteria. Do not
implement anything.
```

Save the agreed intent in the project's usual location, such as
`docs/changes/<change>/intent.md`.

### Design

The design stage updates product documentation so it describes the product
**after** the change. It may also identify decisions or concerns that need the
person's input.

Good design practices:

- Read existing specs before editing them.
- Update only the relevant product areas.
- Keep the spec consistent with the agreed intent.
- Surface conflicts instead of silently choosing which document to follow.
- Avoid duplicating the same detailed requirement in multiple places.

**Prompt template:**

```text
Read the agreed intent and the existing product specifications. Update the
relevant documentation so it describes the product after this change. Surface
conflicts, assumptions, and important design concerns for me. Do not implement
code.
```

### Build Plan

The build plan describes how to implement and prove the change. It should be
specific enough to guide implementation without becoming a second copy of the
intent.

A useful plan includes:

- **Files or areas likely to change**
- **Order of work**, including dependencies between steps
- **Risks and mitigations**
- **Proof**, including the tests needed to verify the success criteria

Good plan practices:

- Tie tests to the intent's success criteria.
- Include edge cases and failure paths, not only the common successful path.
- Keep the plan consistent with the current code and architecture.
- Call out uncertainty rather than inventing details.
- Do not implement code while writing the plan.

**Prompt template:**

```text
Read the agreed intent, relevant specifications, and code. Write a build plan
with these sections: Files that change, Order of work, Risks, and Proof.
Proof should list focused tests for the success criteria and relevant edge
cases. Do not write code yet.
```

Save the plan in the project's usual location, such as
`docs/changes/<change>/plan.md`.

## 3. Build

Once the intent, design, and plan are agreed, implement the change in its
worktree.

Good build practices:

- Follow the agreed plan and repository conventions.
- Reuse existing patterns and helpers where appropriate.
- Add focused tests for behavior introduced or fixed by the change.
- Run the smallest relevant tests as you work, then the required broader checks.
- Do not silently expand scope or change product behavior.
- If the plan needs to change, explain why and get agreement when the change
  affects scope or behavior.
- Leave commits to the person responsible for reviewing the work, unless the
  team has agreed otherwise.

**Prompt template:**

```text
Implement the agreed plan in this worktree, following its order. Add focused
tests for the behavior and important edge cases, and run relevant checks as you
go. Report any necessary deviation from the plan and why. Do not commit.
```

### Optional checkpoints

A team may commit after each agreed stage or at other reviewable checkpoints.
Use the project's commit conventions. Example messages:

```text
Plan: intent agreed
Design: specifications updated
Build: implementation complete
Test: checks and UI review
Deploy: review fixes
```

These are examples, not required commit-message formats.

## 4. Test

Testing should show that the change meets its success criteria and preserves
existing behavior.

Good test practices:

- Run focused tests during implementation.
- Run the required project checks before declaring the branch ready.
- Test the behavior that could break, including relevant edge cases and
  refusal/error paths.
- Add regression tests for fixed bugs.
- For UI changes, use the project's UI or end-to-end testing process where
  available.
- Report the exact commands run and any checks that could not be completed.
- Fix failures caused by the change; do not hide failures by weakening unrelated
  tests.

**Prompt template:**

```text
Run the repository's required checks and verify this change against its
success criteria. Fix failures caused by this change, then rerun the required
checks. For UI changes, use the project's UI-check process if one exists.
Report the commands run and any remaining limitations.
```

## 5. Deploy / Review

In some workflows, “Deploy” is the name for the final review-and-improve stage.
It does **not** necessarily mean releasing to production. Keep production
deployment as a separate, project-specific step.

Good review practices:

- Review the branch against its base branch and the agreed intent/spec.
- Report actionable findings with evidence and file or line references.
- Separate correctness issues from optional suggestions.
- Fix important findings and rerun checks.
- Use an independent review when the project's risk or policy calls for it.
- Do not claim a change is production-ready unless the project's release
  requirements have also been met.

**Review prompt:**

```text
Review this branch against <base-branch> for correctness, regressions, and
mismatches with the intent and specifications. Report actionable findings
with evidence and file/line references. Do not edit files.
```

**Fix-findings prompt:**

```text
Fix the agreed important findings from the review. Do not expand scope.
Run the relevant checks when finished and summarize the changes.
```

## 6. Integrate parallel work

A branch does not receive changes merged into the base branch automatically.
Bring those changes in explicitly.

### When another workstream finishes

In the completed workstream's worktree, first confirm the agent is no longer
editing and its work is committed. Then bring in the latest base branch:

```bash
git status
git merge <base-branch>
```

If the merge has conflicts, resolve them while preserving both branches'
intended behavior. Stage only the resolved paths, run the quick checks, and
commit the merge after they pass:

```bash
git add <resolved-paths>
<quick-check-command>
git commit --no-edit
```

If checks fail, find and fix the root cause, then rerun them before committing.
If the merge has no conflicts, Git normally creates the merge commit
automatically; run the quick checks on that result.

Once the branch is ready, merge it into the base from the base branch's
worktree:

```bash
cd <path-to-base-worktree>
git switch <base-branch>
git merge --no-ff <completed-branch>
<required-check-command>
```

Use the merge strategy required by the project. Integrate completed,
independent work as it finishes when practical; do not wait for unrelated work
unless there is a dependency or integration reason.

### While a dependent workstream is underway

Other branches may advance the base while an agent works in a different
worktree; those changes do not alter its files. **Do not merge into the
dependent worktree while an agent is actively editing it.**

At a safe checkpoint—after the agent finishes its current work and changes are
committed—bring the latest base into that worktree:

```bash
git status
git merge <base-branch>
```

Resolve conflicts and run checks before continuing. Repeat at a later safe
checkpoint if the base advances again.

**Conflict-resolution prompt:**

```text
The merge from <base-branch> into this branch has conflicts. Resolve them so
both branches' intended behavior remains intact. Inspect surrounding code and
tests; do not choose a side mechanically or discard either side's work. Run
the appropriate checks and summarize what you resolved. Do not commit.
```

## 7. Final integration and cleanup

Before considering the work complete:

1. Confirm all required workstreams have been merged or explicitly deferred.
2. Ensure the final base branch contains the intended changes.
3. Run the required checks against the integrated base—not only against
   individual branches.
4. Review the final behavior against the success criteria.
5. Remove worktrees and branches only when their work is safely merged or
   intentionally abandoned.

```bash
# From the repository root, after a worktree is no longer needed
git worktree list
git worktree remove ../<project>-<workstream>
git branch -d <branch-name>
```

Do not remove a worktree with uncommitted work. Check its status first and
preserve any work that must be kept.

## Project-specific checklist

Before using this workflow, fill in or confirm:

- Base branch: `<base-branch>`
- Worktree naming and location: `<pattern>`
- Dependency installation/setup: `<commands>`
- Focused test command: `<command>`
- Required full-check command: `<command>`
- UI or end-to-end verification: `<process or not applicable>`
- Maximum concurrent test runs: `<limit>`
- Commit message convention: `<convention>`
- Review and release requirements: `<process>`
- Workstreams that depend on other work: `<list>`

The prompts and commands in this guide are templates. Adapt them to the
project's actual requirements and repository instructions before use.
