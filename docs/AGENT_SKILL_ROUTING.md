# Agent skill routing

Read [AGENTS](../AGENTS.md) first. Choose the task row and the smallest applicable skill set. The [SellerPiece coordinator](../.agents/skills/sellerpiece-development/SKILL.md) routes once. Each selected skill stops at the requested scope.

| Task | Activate | Acceptance |
| --- | --- | --- |
| New frontend feature | [DESIGN](../DESIGN.md), Taste adapter for composition, Ponytail adapter for reuse, host TDD for new behavior, Web Design Guidelines, Playwright CLI | Exercise real states in an isolated browser. Run targeted automated checks and compare to approved references. |
| Existing UI reconstruction | DESIGN and approved captures, Unslop audit, Ponytail, browser, Guidelines. Use Taste only when direction needs development. | Establish a before capture, inspect rendered output and record deliberate changes. |
| UI defect | Playwright CLI to reproduce, TDD, Ponytail for the repair, Guidelines where interaction changes | Regression with relevant theme, width, keyboard and failure state. |
| Backend optimization | Ponytail, TDD and measured baseline. Use independent spec review for consequential changes. | Meaningful before/after evidence and unchanged output/authorization. |
| Financial, auth, migrations, worker, SP-API or infrastructure change | Explicit spec, adversarial and regression coverage, independent reviewer procedure below | Review before implementing or qualifying consequential work. Obtain separate deployment authorization. |
| External research | Official docs and current approved tools | Agent Reach only with explicit task authorization and narrow setup. |
| Image-led concept | Read the supplied/approved reference first. Image to Code remains optional for a genuinely new concept. | Use authorized assets and providers. No external upload or paid usage by default. |
| Qualification | Web Design Guidelines when relevant, Playwright CLI for inspection, Playwright Test for assertions | Apply the [visual verification standard](VISUAL_VERIFICATION_STANDARD.md). |

## Independent specification review

Document outcomes, invariants, contracts, failure/recovery, alternatives and validation. Hand the spec and required source to a fresh reviewer without the implementation conversation, intended conclusion, or draft findings. Ask for evidence-backed concerns and a disposition. Associate findings with the reviewed commit and address material issues. Record reviewer identity or execution attempt, what context was passed and remaining disagreements. In Codex a fresh-context native reviewer is suitable when authorized and available. Cursor can use a fresh authorized reviewer session or a human reviewer. Same-context review is a useful preflight and does not satisfy independent acceptance. EGM remains deferred pending host-level approval and verification.

## Definition of done

- Functional evidence covers intended behavior, regressions, errors/recovery, authorization and finance invariants as applicable.
- Visual evidence uses real rendered UI and relevant themes and interactions, with a reviewer noting observed differences.
- Performance evidence tracks relevant requests, full hydration, cursor behavior or build/render impact where these could change.
- Document decisions, qualified revision, exact commands, failures, exclusions and remaining uncertainty. Match test scope to the change.
