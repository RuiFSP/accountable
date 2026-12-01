Run npm run check:quick and fix failures until it passes.

Then check the pages this change adds or changes yourself, in the browser, signed in: read `.opencode/agents/ui-check.md` and follow it — read-only, no edits and no server changes; sign in by choosing a made-up teammate; screenshot each page into `.playwright-mcp/`; judge it against the brand skill and the spec area files; group the findings Broken, Off-brand and Spec mismatch, each naming the page, the rule it breaks and the screenshot.

Do not hand this to a subagent. A child session's steps never reach this run's log, so a hang there is invisible — and on this repo the ui-check subagent stopped returning three runs in a row, each one killed by the watchdog with nothing to show for it. Done here, every navigation, screenshot and finding appears in the log as it happens, and the watchdog judges real progress instead of silence.

Fix the problems the check found that this change caused, then run npm run check:quick again. Write the report to ui-check.md in this branch's folder in docs/changes/, ending with the one-line-per-page status and the screenshot paths.

Leave the commits to me.
