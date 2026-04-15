"""
LangGraph state for the Agentic Data Analysis Pipeline.

Every node reads from and writes to this single shared object.
"""
import operator
from typing import Annotated, Any, Dict, List, Optional, TypedDict


class AnalysisState(TypedDict):
    # ── Input (set at pipeline entry) ─────────────────────────────────────────
    job_id:      str
    csv_path:    str
    output_dir:  str
    user_query:  str    # empty string = run exploratory
    user_email:  str

    # ── Schema (Node 1: schema_comprehension) ─────────────────────────────────
    raw_profile:          Dict[str, Any]   # pandas profiling data (structured)
    dataset_description:  str
    time_column:          Optional[str]
    categorical_columns:  List[str]
    metric_columns:       List[str]
    text_columns:         List[str]        # free-form text columns for NLP/pattern analysis
    quality_issues:       List[str]

    # ── Plan (Node 2: analysis_planner) ───────────────────────────────────────
    analysis_title:  str
    analysis_plan:   Dict[str, Any]    # {title, analyses: [...]}

    # ── Code (Node 3: code_generator) ─────────────────────────────────────────
    generated_code:  str
    error_category:  str               # categorised error type for smart repair routing

    # ── Execution (Node 4: sandboxed_executor) ────────────────────────────────
    exec_success:    bool
    exec_statistics: Dict[str, str]    # {metric_name: value_str}
    exec_summary:    str
    chart_paths:     List[str]
    error_log:       str
    retry_count:     int

    # ── Critic (Node 5: critic_agent) ─────────────────────────────────────────
    key_insights:        List[Dict[str, Any]]   # ranked insights [{rank, insight, evidence, impact_score, severity}]
    ranked_issues:       List[Dict[str, Any]]   # ranked issues [{issue, impact_score, severity, recommendation}]
    structured_reasoning: Dict[str, Any]        # {primary_finding, supporting_data, business_impact, recommended_action}
    critic_review:       str                    # human-readable critic summary
    confidence_score:    float                  # 0–100
    severity_level:      str                    # HIGH / MEDIUM / LOW

    # ── Narrative (Node 6: narrative_generator) ───────────────────────────────
    narrative:  str

    # ── Delivery (Node 7: email_delivery) ─────────────────────────────────────
    email_sent:  bool

    # ── Error / diagnostics ───────────────────────────────────────────────────
    error:  Optional[str]


def initial_state(
    job_id:     str,
    csv_path:   str,
    output_dir: str,
    user_email: str,
    user_query: str = "",
) -> AnalysisState:
    return AnalysisState(
        job_id=job_id,
        csv_path=csv_path,
        output_dir=output_dir,
        user_query=user_query,
        user_email=user_email,
        raw_profile={},
        dataset_description="",
        time_column=None,
        categorical_columns=[],
        metric_columns=[],
        text_columns=[],
        quality_issues=[],
        analysis_title="",
        analysis_plan={},
        generated_code="",
        error_category="",
        exec_success=False,
        exec_statistics={},
        exec_summary="",
        chart_paths=[],
        error_log="",
        retry_count=0,
        key_insights=[],
        ranked_issues=[],
        structured_reasoning={},
        critic_review="",
        confidence_score=0.0,
        severity_level="MEDIUM",
        narrative="",
        email_sent=False,
        error=None,
    )
