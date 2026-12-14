from scoping.models import Estimate, Requirement, Scope

STUB_NOTICE = "Stub output: no LLM configured. Hours and text are placeholders."


def write_proposal(
    client: str, scope: Scope, estimate: Estimate, hourly_rate_inr: int, *, stub: bool = False
) -> str:
    """Built from the approved structures in code, so it cannot promise or price anything else."""
    lines = [
        f"# Proposal for {client}",
        "",
        "## Objective",
        "",
        scope.objective,
        "",
        "## Problem",
        "",
        scope.problem,
        "",
        "## Deliverables",
    ]
    for item in scope.deliverables:
        lines += ["", f"### {item.id} {item.title}", ""]
        lines += [f"- {criterion}" for criterion in item.acceptance_criteria]
    for title, items in (
        ("Not included", scope.exclusions),
        ("Assumptions", scope.assumptions),
        ("What we need from you", scope.client_responsibilities),
        ("Open questions", scope.open_questions),
        ("Risks", scope.risks),
    ):
        if items:
            lines += ["", f"## {title}", ""]
            lines += [f"- {item}" for item in items]
    if stub:
        lines = [STUB_NOTICE, "", *lines]
    totals = estimate.totals
    lines += [
        "",
        "## Effort and price",
        "",
        f"- Effort: {totals.low:g} to {totals.high:g} hours, most likely {totals.likely:g}.",
        f"- Risk buffer: {estimate.buffer_pct:g}%.",
        f"- Rate: INR {hourly_rate_inr:,} per hour, GST extra.",
        f"- Expected price with buffer: {price(estimate, totals.likely, hourly_rate_inr)}.",
        f"- Range with buffer: {price(estimate, totals.low, hourly_rate_inr)}"
        f" to {price(estimate, totals.high, hourly_rate_inr)}.",
    ]
    return "\n".join(lines) + "\n"


def price(estimate: Estimate, hours: float, hourly_rate_inr: int) -> str:
    return f"INR {round(hours * (1 + estimate.buffer_pct / 100) * hourly_rate_inr):,}"


def consistency_issues(
    requirements: list[Requirement],
    scope: Scope,
    estimate: Estimate,
    proposal_md: str,
    hourly_rate_inr: int,
) -> list[str]:
    issues = []
    unclear = {r.id for r in requirements if r.feasibility == "needs_clarification"}
    for item in scope.deliverables:
        promised = sorted(unclear.intersection(item.requirement_ids))
        if promised:
            issues.append(f"{item.id} promises {', '.join(promised)}, which needs clarification.")
        if not any(t.deliverable_id == item.id for t in estimate.tasks):
            issues.append(f"{item.id} has no estimated task.")
    for name in ("low", "likely", "high"):
        expected = round(sum(getattr(t, name) for t in estimate.tasks), 2)
        if getattr(estimate.totals, name) != expected:
            issues.append(f"Total {name} hours do not match the tasks.")
    if price(estimate, estimate.totals.likely, hourly_rate_inr) not in proposal_md:
        issues.append("The proposal price does not match the estimate.")
    if not scope.deliverables:
        issues.append("Nothing can be promised yet: every requirement needs clarification.")
    return issues
