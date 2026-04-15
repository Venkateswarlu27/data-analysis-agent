"""
Agentic Data Analysis LangGraph pipeline.

Topology:
  schema_comprehension → analysis_planner → code_generator ◄──────────────┐
                                                  │                         │
                                         sandboxed_executor                 │ (retry < MAX)
                                                  │                         │
                                      ┌── success ─┤  ── failure (plan err) → analysis_planner
                                      │            └── failure (code err) ──┘
                                      │            └── max retries → email_delivery (fail)
                                      ▼
                               critic_agent → narrative_generator → email_delivery → cleanup → END
"""
import asyncio
import json
import logging
import os
import re
import shutil
from typing import Any, Dict

import pandas as pd
from langgraph.graph import StateGraph, END
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage

from graph.state import AnalysisState
from graph.executor import execute_code
from prompts.templates import (
    SCHEMA_SYSTEM, PLAN_SYSTEM_QUERY, PLAN_SYSTEM_EXPLORATORY,
    CODE_SYSTEM, REPAIR_SYSTEM, CRITIC_SYSTEM, NARRATIVE_SYSTEM,
)
from config import MODEL, MAX_RETRIES, EXEC_TIMEOUT_SEC

logger = logging.getLogger("analysis.pipeline")

# Error categories used for smart repair routing
_PLAN_LEVEL_ERRORS = {"MISSING_COLUMN", "AGGREGATION_ERROR"}


# ── Helpers ────────────────────────────────────────────────────────────────────

async def _llm_json(llm: ChatOpenAI, system: str, user: str) -> Any:
    """Invoke LLM and parse JSON. Strips markdown fences if present."""
    resp = await llm.ainvoke([SystemMessage(content=system), HumanMessage(content=user)])
    text = resp.content.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        logger.warning("LLM did not return valid JSON. Raw:\n%s", text[:400])
        return {}


async def _llm_text(llm: ChatOpenAI, system: str, user: str) -> str:
    resp = await llm.ainvoke([SystemMessage(content=system), HumanMessage(content=user)])
    return resp.content.strip()


def _profile_csv(csv_path: str) -> dict:
    """Programmatic pandas profiling — fast, reliable, no LLM."""
    try:
        df = pd.read_csv(csv_path, nrows=20_000)
    except Exception as exc:
        return {"error": str(exc), "columns": []}

    df.columns = df.columns.str.strip()
    columns = []
    for col in df.columns:
        info: dict = {
            "name":         col,
            "dtype":        str(df[col].dtype),
            "null_count":   int(df[col].isnull().sum()),
            "null_pct":     round(df[col].isnull().mean() * 100, 1),
            "unique_count": int(df[col].nunique()),
        }
        if pd.api.types.is_numeric_dtype(df[col]):
            info["min"]  = float(df[col].min()) if not df[col].isnull().all() else None
            info["max"]  = float(df[col].max()) if not df[col].isnull().all() else None
            info["mean"] = round(float(df[col].mean()), 4) if not df[col].isnull().all() else None
        elif df[col].dtype == object:
            info["top_values"] = {str(k): int(v) for k, v in df[col].value_counts().head(5).items()}
            # Detect text columns: high unique ratio + looks like prose
            unique_ratio = df[col].nunique() / max(len(df), 1)
            if unique_ratio > 0.3 and df[col].nunique() > 20:
                # Sample avg word count to distinguish prose from categories
                sample = df[col].dropna().head(50).astype(str)
                avg_words = sample.str.split().apply(len).mean()
                info["likely_text"] = avg_words > 3
            else:
                info["likely_text"] = False
        columns.append(info)

    return {
        "shape":       list(df.shape),
        "columns":     columns,
        "sample_rows": df.head(3).to_dict("records"),
    }


def _detect_text_columns(profile: dict) -> list:
    """Return column names flagged as likely free-form text."""
    return [
        c["name"] for c in profile.get("columns", [])
        if c.get("likely_text", False)
    ]


def _schema_summary(state: AnalysisState) -> str:
    """Build a compact text summary of the schema for code generation."""
    cols = state["raw_profile"].get("columns", [])
    lines = [
        f"Dataset: {state['dataset_description']}",
        f"Rows: {state['raw_profile'].get('shape', [0])[0]}",
        f"Columns ({len(cols)}): {', '.join(c['name'] for c in cols)}",
        f"Time column: {state['time_column'] or 'none'}",
        f"Metrics: {', '.join(state['metric_columns']) or 'none'}",
        f"Categories: {', '.join(state['categorical_columns']) or 'none'}",
        f"Text columns: {', '.join(state['text_columns']) or 'none'}",
    ]
    for c in cols:
        line = f"  {c['name']} ({c['dtype']}, {c['null_pct']}% null"
        if "min" in c:
            line += f", range {c['min']}–{c['max']}"
        if "top_values" in c:
            top = list(c["top_values"].keys())[:3]
            line += f", top: {top}"
        if c.get("likely_text"):
            line += ", free-form text"
        lines.append(line + ")")
    return "\n".join(lines)


def _categorise_error(error_log: str) -> str:
    """Classify a traceback into a repair category for smarter fixes."""
    log = error_log.lower()
    if "keyerror" in log or "column" in log and ("not in" in log or "not found" in log):
        return "MISSING_COLUMN"
    if "typeerror" in log or "valueerror" in log and "convert" in log:
        return "TYPE_ERROR"
    if "empty" in log or "no rows" in log or "0 rows" in log:
        return "EMPTY_DATAFRAME"
    if "groupby" in log or "agg" in log or "aggregat" in log:
        return "AGGREGATION_ERROR"
    if "matplotlib" in log or "figure" in log or "axes" in log or "plot" in log:
        return "CHART_ERROR"
    if "importerror" in log or "modulenotfounderror" in log:
        return "IMPORT_ERROR"
    return "GENERAL"


def _format_critic_insights(key_insights: list) -> str:
    """Format critic key_insights list for narrative prompt."""
    if not key_insights:
        return "(no critic insights available)"
    lines = []
    for ins in key_insights[:4]:
        lines.append(
            f"[Rank {ins.get('rank', '?')} | {ins.get('severity', 'MEDIUM')} | "
            f"Impact {ins.get('impact_score', 0):.1f}] {ins.get('insight', '')}"
        )
    return "\n".join(lines)


def _format_structured_reasoning(sr: dict) -> str:
    """Format structured_reasoning dict for narrative prompt."""
    if not sr:
        return "(no structured reasoning available)"
    return (
        f"Primary finding: {sr.get('primary_finding', '')}\n"
        f"Supporting data: {'; '.join(sr.get('supporting_data', []))}\n"
        f"Business impact: {sr.get('business_impact', '')}\n"
        f"Recommended action: {sr.get('recommended_action', '')}"
    )


# ── Graph factory ───────────────────────────────────────────────────────────────

def build_pipeline(queue: asyncio.Queue):
    """
    Build and compile the LangGraph analysis pipeline.
    queue — all SSE events are pushed here from inside nodes.
    """
    llm = ChatOpenAI(model=MODEL, temperature=0)

    # ── Node 1: Schema Comprehension ───────────────────────────────────────────
    async def schema_comprehension(state: AnalysisState) -> dict:
        await queue.put({"type": "node_start", "node": "schema_comprehension",
                         "label": "Understanding your dataset"})

        profile = _profile_csv(state["csv_path"])
        if "error" in profile:
            await queue.put({"type": "error", "message": f"Could not read CSV: {profile['error']}"})
            return {"error": profile["error"], "raw_profile": profile}

        profile_text = json.dumps(profile, indent=2, default=str)[:4000]
        result = await _llm_json(llm, SCHEMA_SYSTEM, f"Profiling data:\n{profile_text}")

        # Merge LLM text_columns with programmatically detected ones
        llm_text_cols = result.get("text_columns", [])
        detected_text_cols = _detect_text_columns(profile)
        all_col_names = {c["name"] for c in profile.get("columns", [])}
        text_columns = list({c for c in (llm_text_cols + detected_text_cols) if c in all_col_names})

        columns = [c["name"] for c in profile.get("columns", [])]
        await queue.put({
            "type":                "schema_done",
            "row_count":           profile["shape"][0],
            "col_count":           profile["shape"][1],
            "dataset_description": result.get("dataset_description", ""),
            "columns":             columns[:15],
            "metric_columns":      result.get("metric_columns", []),
            "categorical_columns": result.get("categorical_columns", []),
            "time_column":         result.get("time_column"),
            "text_columns":        text_columns,
            "issues":              result.get("quality_issues", []),
        })
        await queue.put({"type": "node_done", "node": "schema_comprehension"})

        return {
            "raw_profile":          profile,
            "dataset_description":  result.get("dataset_description", "Unknown dataset"),
            "time_column":          result.get("time_column"),
            "categorical_columns":  result.get("categorical_columns", []),
            "metric_columns":       result.get("metric_columns", []),
            "text_columns":         text_columns,
            "quality_issues":       result.get("quality_issues", []),
        }

    # ── Node 2: Analysis Planner ───────────────────────────────────────────────
    async def analysis_planner(state: AnalysisState) -> dict:
        await queue.put({"type": "node_start", "node": "analysis_planner",
                         "label": "Building analysis plan"})

        col_names = [c["name"] for c in state["raw_profile"].get("columns", [])]
        common = dict(
            column_names=json.dumps(col_names),
            categorical_columns=json.dumps(state["categorical_columns"]),
            metric_columns=json.dumps(state["metric_columns"]),
            time_column=state["time_column"] or "none",
            dataset_description=state["dataset_description"],
            text_columns=json.dumps(state.get("text_columns", [])),
        )

        if state["user_query"].strip():
            system = PLAN_SYSTEM_QUERY.format(**common, user_query=state["user_query"])
        else:
            system = PLAN_SYSTEM_EXPLORATORY.format(**common)

        plan = await _llm_json(llm, system, "Generate the analysis plan.")
        title = plan.get("title", "Data Analysis")
        analyses = plan.get("analyses", [])

        await queue.put({
            "type":     "plan_done",
            "title":    title,
            "count":    len(analyses),
            "analyses": [a.get("description", "") for a in analyses],
        })
        await queue.put({"type": "node_done", "node": "analysis_planner"})

        return {"analysis_title": title, "analysis_plan": plan}

    # ── Node 3: Code Generator ─────────────────────────────────────────────────
    async def code_generator(state: AnalysisState) -> dict:
        is_retry = state["retry_count"] > 0
        label = f"Repairing code (attempt {state['retry_count'] + 1})" if is_retry else "Generating analysis code"
        await queue.put({"type": "node_start", "node": "code_generator", "label": label,
                         "retry": is_retry, "attempt": state["retry_count"] + 1})

        col_names = [c["name"] for c in state["raw_profile"].get("columns", [])]

        if is_retry:
            error_cat = state.get("error_category", "GENERAL")
            system = REPAIR_SYSTEM.format(
                error_log=state["error_log"][:3000],
                error_category=error_cat,
                generated_code=state["generated_code"][:8000],
                column_names=json.dumps(col_names),
            )
            code = await _llm_text(llm, system, "Fix the code.")
        else:
            system = CODE_SYSTEM.format(
                csv_path=state["csv_path"],
                output_dir=state["output_dir"],
                schema_summary=_schema_summary(state),
                plan_json=json.dumps(state["analysis_plan"], indent=2)[:3000],
            )
            code = await _llm_text(llm, system, "Generate the code.")

        # Strip markdown fences if LLM wrapped the code
        if code.startswith("```"):
            lines = code.splitlines()
            code = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])

        await queue.put({"type": "node_done", "node": "code_generator", "lines": len(code.splitlines())})
        return {"generated_code": code}

    # ── Node 4: Sandboxed Executor ─────────────────────────────────────────────
    async def sandboxed_executor(state: AnalysisState) -> dict:
        attempt = state["retry_count"] + 1
        await queue.put({"type": "node_start", "node": "sandboxed_executor",
                         "label": f"Executing code (attempt {attempt}/{MAX_RETRIES + 1})"})

        success, results, error_log = await execute_code(
            state["generated_code"],
            state["output_dir"],
            timeout_sec=EXEC_TIMEOUT_SEC,
        )

        if success:
            chart_paths = results.get("chart_files", [])
            await queue.put({
                "type":          "execution_success",
                "attempt":       attempt,
                "charts":        chart_paths,
                "charts_count":  len(chart_paths),
                "stats_preview": list(results.get("statistics", {}).items())[:3],
            })
            await queue.put({"type": "node_done", "node": "sandboxed_executor"})
            return {
                "exec_success":    True,
                "exec_statistics": {str(k): str(v) for k, v in results.get("statistics", {}).items()},
                "exec_summary":    results.get("summary", ""),
                "chart_paths":     chart_paths,
                "error_log":       "",
                "error_category":  "",
            }
        else:
            new_retry = state["retry_count"] + 1
            error_cat = _categorise_error(error_log)
            await queue.put({
                "type":           "execution_failure",
                "attempt":        attempt,
                "retry_count":    new_retry,
                "max_retries":    MAX_RETRIES,
                "error_category": error_cat,
                "error_preview":  error_log[:300],
            })
            await queue.put({"type": "node_done", "node": "sandboxed_executor", "success": False})
            return {
                "exec_success":   False,
                "error_log":      error_log,
                "error_category": error_cat,
                "retry_count":    new_retry,
            }

    # ── Routing after executor ─────────────────────────────────────────────────
    def route_after_executor(state: AnalysisState) -> str:
        if state["exec_success"]:
            return "critic_agent"
        if state["retry_count"] > MAX_RETRIES:
            return "email_delivery"   # max retries — send failure notice
        # Smart repair routing: plan-level errors go back to planner, not just code_generator
        if state.get("error_category") in _PLAN_LEVEL_ERRORS and state["retry_count"] == 1:
            return "analysis_planner"
        return "code_generator"

    # ── Node 5: Critic Agent ───────────────────────────────────────────────────
    async def critic_agent(state: AnalysisState) -> dict:
        await queue.put({"type": "node_start", "node": "critic_agent",
                         "label": "Validating & ranking insights"})

        stats_text = "\n".join(f"  {k}: {v}" for k, v in state["exec_statistics"].items())
        row_count = state["raw_profile"].get("shape", [0])[0]

        system = CRITIC_SYSTEM.format(
            statistics_text=stats_text or "(no statistics captured)",
            plan_json=json.dumps(state["analysis_plan"], indent=2)[:2000],
            dataset_description=state["dataset_description"],
            quality_issues=json.dumps(state.get("quality_issues", [])),
            row_count=row_count,
        )
        review = await _llm_json(llm, system, "Review and validate the analysis.")

        key_insights    = review.get("key_insights", [])
        ranked_issues   = review.get("ranked_issues", [])
        confidence      = float(review.get("confidence_score", 70))
        severity        = review.get("severity_level", "MEDIUM")
        structured_r    = review.get("structured_reasoning", {})
        consistency     = review.get("consistency_issues", [])
        missing_comps   = review.get("missing_comparisons", [])

        # Build a human-readable summary for SSE
        top_insight = key_insights[0]["insight"] if key_insights else "No dominant insight found."
        critic_summary = (
            f"{len(key_insights)} insights ranked | "
            f"Confidence: {confidence:.0f}% | Severity: {severity} | "
            f"Top: {top_insight[:120]}"
        )

        await queue.put({
            "type":              "critic_done",
            "confidence_score":  confidence,
            "severity_level":    severity,
            "insights_count":    len(key_insights),
            "issues_found":      len(consistency),
            "missing_comps":     len(missing_comps),
            "top_insight":       top_insight[:200],
        })
        await queue.put({"type": "node_done", "node": "critic_agent",
                         "preview": critic_summary})

        return {
            "key_insights":        key_insights,
            "ranked_issues":       ranked_issues,
            "structured_reasoning": structured_r,
            "critic_review":       critic_summary,
            "confidence_score":    confidence,
            "severity_level":      severity,
        }

    # ── Node 6: Narrative Generator ────────────────────────────────────────────
    async def narrative_generator(state: AnalysisState) -> dict:
        await queue.put({"type": "node_start", "node": "narrative_generator",
                         "label": "Writing structured insight report"})

        stats_text = "\n".join(f"  {k}: {v}" for k, v in state["exec_statistics"].items())
        system = NARRATIVE_SYSTEM.format(
            title=state["analysis_title"],
            user_query=state["user_query"] or "Exploratory analysis",
            statistics_text=stats_text or "(see charts)",
            critic_insights_text=_format_critic_insights(state.get("key_insights", [])),
            structured_reasoning_text=_format_structured_reasoning(state.get("structured_reasoning", {})),
            confidence_score=int(state.get("confidence_score", 70)),
            severity_level=state.get("severity_level", "MEDIUM"),
            chart_count=len(state["chart_paths"]),
        )
        narrative = await _llm_text(llm, system, "Write the structured report.")

        await queue.put({"type": "narrative_done", "narrative": narrative})
        await queue.put({"type": "node_done", "node": "narrative_generator",
                         "preview": narrative[:200] + "…"})
        return {"narrative": narrative}

    # ── Node 7: Email Delivery ─────────────────────────────────────────────────
    async def email_delivery(state: AnalysisState) -> dict:
        await queue.put({"type": "node_start", "node": "email_delivery",
                         "label": "Delivering results by email"})

        from email_sender.mailer import send_analysis_email, send_failure_email

        if state["exec_success"]:
            sent = await send_analysis_email(
                to_email=state["user_email"],
                title=state["analysis_title"],
                narrative=state["narrative"],
                chart_paths=state["chart_paths"],
                statistics=state["exec_statistics"],
                query=state["user_query"],
                job_id=state["job_id"],
                output_dir=state["output_dir"],
                confidence_score=int(state.get("confidence_score", 70)),
                severity_level=state.get("severity_level", "MEDIUM"),
                key_insights=state.get("key_insights", []),
            )
        else:
            sent = await send_failure_email(
                to_email=state["user_email"],
                job_id=state["job_id"],
                error_summary=state.get("error_log", "")[:400],
            )

        from config import SMTP_MOCK
        mock_path = None
        if SMTP_MOCK:
            pattern = os.path.join(state["output_dir"], f"email_preview_{state['job_id']}.html")
            if os.path.exists(pattern):
                mock_path = pattern

        await queue.put({
            "type":      "email_sent",
            "to":        state["user_email"],
            "mock":      SMTP_MOCK,
            "mock_path": mock_path,
            "success":   sent,
        })
        await queue.put({"type": "node_done", "node": "email_delivery"})
        return {"email_sent": sent}

    # ── Node 8: Cleanup ────────────────────────────────────────────────────────
    async def cleanup(state: AnalysisState) -> dict:
        code_file = os.path.join(state["output_dir"], "_analysis_code.py")
        if os.path.exists(code_file):
            os.remove(code_file)
        return {}

    # ── Assemble graph ─────────────────────────────────────────────────────────
    builder = StateGraph(AnalysisState)

    builder.add_node("schema_comprehension",  schema_comprehension)
    builder.add_node("analysis_planner",      analysis_planner)
    builder.add_node("code_generator",        code_generator)
    builder.add_node("sandboxed_executor",    sandboxed_executor)
    builder.add_node("critic_agent",          critic_agent)
    builder.add_node("narrative_generator",   narrative_generator)
    builder.add_node("email_delivery",        email_delivery)
    builder.add_node("cleanup",               cleanup)

    builder.set_entry_point("schema_comprehension")
    builder.add_edge("schema_comprehension", "analysis_planner")
    builder.add_edge("analysis_planner",     "code_generator")
    builder.add_edge("code_generator",       "sandboxed_executor")

    builder.add_conditional_edges(
        "sandboxed_executor",
        route_after_executor,
        {
            "critic_agent":      "critic_agent",
            "analysis_planner":  "analysis_planner",
            "code_generator":    "code_generator",
            "email_delivery":    "email_delivery",
        },
    )

    builder.add_edge("critic_agent",       "narrative_generator")
    builder.add_edge("narrative_generator", "email_delivery")
    builder.add_edge("email_delivery",      "cleanup")
    builder.add_edge("cleanup",             END)

    return builder.compile()


# ── Orchestrator ───────────────────────────────────────────────────────────────

async def run_analysis_pipeline(
    job_id:     str,
    csv_path:   str,
    output_dir: str,
    user_email: str,
    user_query: str,
    queue:      asyncio.Queue,
) -> None:
    """Entry point — called as an asyncio task from the FastAPI background."""
    from graph.state import initial_state

    graph = build_pipeline(queue)
    state = initial_state(job_id, csv_path, output_dir, user_email, user_query)

    try:
        async for _chunk in graph.astream(state):
            pass
    except Exception as exc:
        logger.exception("Pipeline error for job %s", job_id)
        await queue.put({"type": "error", "message": str(exc)})

    await queue.put({"_done": True, "job_id": job_id})
