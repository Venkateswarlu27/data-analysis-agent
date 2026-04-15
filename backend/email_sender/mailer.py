"""
Email delivery for analysis results.

Supports two modes:
  SMTP_MOCK=true  → saves the email as an HTML file to output_dir (dev mode)
  SMTP_MOCK=false → sends via SMTP (production)
"""
import asyncio
import base64
import csv
import io
import logging
import os
import re
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
from typing import Dict, List, Any

from config import SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM, SMTP_MOCK

logger = logging.getLogger("analysis.mailer")

# Severity colour mapping
_SEVERITY_COLOURS = {
    "HIGH":   ("#ef4444", "#fee2e2"),   # red
    "MEDIUM": ("#f59e0b", "#fef3c7"),   # amber
    "LOW":    ("#10b981", "#d1fae5"),   # green
}


# ── Narrative parser ───────────────────────────────────────────────────────────

def _parse_narrative_sections(narrative: str) -> List[Dict[str, str]]:
    """
    Split narrative by ## section headers.
    Returns list of {"title": str, "body": str}.
    Falls back to treating the whole text as one section.
    """
    sections = []
    parts = re.split(r"^##\s+(.+)$", narrative, flags=re.MULTILINE)
    # parts: ["pre-text", "Section Title", "body", "Section Title", "body", ...]
    if len(parts) <= 1:
        # No ## headers — render as plain paragraphs
        return [{"title": "", "body": narrative.strip()}]

    # Skip any leading text before first header
    for i in range(1, len(parts) - 1, 2):
        title = parts[i].strip()
        body  = parts[i + 1].strip() if i + 1 < len(parts) else ""
        sections.append({"title": title, "body": body})
    return sections


def _render_section_body(body: str) -> str:
    """Convert section body text to HTML."""
    lines = body.split("\n")
    html_parts = []
    in_insight_block = False
    block_lines = []

    for line in lines:
        stripped = line.strip()

        # Insight block detection (starts with **INSIGHT:**)
        if stripped.startswith("**INSIGHT:**"):
            in_insight_block = True
            block_lines = [stripped]
            continue

        if in_insight_block:
            if stripped.startswith("**INSIGHT:**"):
                # New block — flush previous
                html_parts.append(_render_insight_block(block_lines))
                block_lines = [stripped]
            elif stripped.startswith("**") and ":**" in stripped:
                block_lines.append(stripped)
            elif stripped == "":
                # Blank line can be end of block if we have 5 parts
                if len(block_lines) >= 4:
                    html_parts.append(_render_insight_block(block_lines))
                    block_lines = []
                    in_insight_block = False
                # else keep accumulating
            else:
                block_lines.append(stripped)
            continue

        if stripped == "":
            continue

        # Bullet list
        if stripped.startswith("- "):
            html_parts.append(
                f'<li style="margin:6px 0;font-size:14px;color:#374151;">'
                f'{_inline_md(stripped[2:])}</li>'
            )
        # Numbered list
        elif re.match(r"^\d+\.", stripped):
            text = re.sub(r"^\d+\.\s*", "", stripped)
            html_parts.append(
                f'<li style="margin:6px 0;font-size:14px;color:#374151;">'
                f'{_inline_md(text)}</li>'
            )
        # Plain paragraph
        else:
            html_parts.append(
                f'<p style="margin:8px 0;font-size:14px;line-height:1.7;color:#374151;">'
                f'{_inline_md(stripped)}</p>'
            )

    # Flush any open insight block
    if in_insight_block and block_lines:
        html_parts.append(_render_insight_block(block_lines))

    # Wrap consecutive li elements in ul
    result = _wrap_list_items("".join(html_parts))
    return result


def _render_insight_block(lines: list) -> str:
    """Render a structured INSIGHT/EVIDENCE/REASON/IMPACT/RECOMMENDATION block."""
    field_colours = {
        "INSIGHT":        ("#0891b2", "#f0fdff"),
        "EVIDENCE":       ("#7c3aed", "#f5f3ff"),
        "REASON":         ("#d97706", "#fffbeb"),
        "IMPACT":         ("#dc2626", "#fef2f2"),
        "RECOMMENDATION": ("#059669", "#f0fdf4"),
    }
    rows = []
    for line in lines:
        m = re.match(r"\*\*([A-Z]+):\*\*\s*(.*)", line)
        if m:
            key, val = m.group(1), m.group(2)
            fg, bg = field_colours.get(key, ("#374151", "#f9fafb"))
            rows.append(
                f'<tr><td style="padding:6px 10px;font-weight:700;font-size:12px;'
                f'color:{fg};background:{bg};border-radius:4px;white-space:nowrap;'
                f'vertical-align:top;">{key}</td>'
                f'<td style="padding:6px 10px;font-size:13px;color:#374151;">{val}</td></tr>'
            )
    if not rows:
        return ""
    return (
        f'<table style="width:100%;border-collapse:separate;border-spacing:0 4px;'
        f'margin:12px 0;background:#fff;border-radius:8px;border:1px solid #e2e8f0;">'
        f'{"".join(rows)}</table>'
    )


def _inline_md(text: str) -> str:
    """Convert inline **bold** and *italic* markdown to HTML."""
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"\*(.+?)\*",     r"<em>\1</em>",         text)
    return text


def _wrap_list_items(html: str) -> str:
    """Wrap consecutive <li> elements in <ul>.</ul>"""
    html = re.sub(
        r"((?:<li[^>]*>.*?</li>\s*)+)",
        r'<ul style="padding-left:20px;margin:8px 0;">\1</ul>',
        html,
        flags=re.DOTALL,
    )
    return html


def _section_icon(title: str) -> str:
    icons = {
        "executive summary": "📊",
        "key metrics":       "📈",
        "detailed insights": "🔍",
        "recommendations":   "✅",
        "confidence":        "🎯",
    }
    for key, icon in icons.items():
        if key in title.lower():
            return icon
    return "▸"


# ── HTML email builder ─────────────────────────────────────────────────────────

def _build_html(
    title:           str,
    narrative:       str,
    query:           str,
    chart_paths:     List[str],
    confidence_score: int = 70,
    severity_level:   str = "MEDIUM",
    key_insights:     List[Dict[str, Any]] = None,
) -> tuple[str, list]:
    """Build HTML email body. Returns (html_string, list_of_(cid, path) for inline images)."""
    key_insights = key_insights or []

    # Inline chart images
    chart_tags = []
    cid_map = []
    for i, path in enumerate(chart_paths):
        cid = f"chart{i+1}"
        cid_map.append((cid, path))
        chart_tags.append(
            f'<div style="margin:24px 0;text-align:center;">'
            f'<img src="cid:{cid}" style="max-width:100%;border-radius:8px;'
            f'box-shadow:0 2px 8px rgba(0,0,0,0.12);" /></div>'
        )
    chart_html = "\n".join(chart_tags) if chart_tags else ""

    # Query banner
    query_section = (
        f'<p style="color:#555;font-size:13px;border-left:3px solid #06b6d4;'
        f'padding-left:12px;margin:16px 0;font-style:italic;">'
        f'Question analysed: {query}</p>'
        if query else ""
    )

    # Severity badge
    sev_colour, sev_bg = _SEVERITY_COLOURS.get(severity_level, ("#6b7280", "#f3f4f6"))
    severity_badge = (
        f'<span style="display:inline-block;padding:2px 10px;border-radius:12px;'
        f'background:{sev_bg};color:{sev_colour};font-weight:700;font-size:12px;'
        f'border:1px solid {sev_colour};">{severity_level}</span>'
    )

    # Confidence bar
    confidence_bar = (
        f'<div style="margin:8px 0;">'
        f'<div style="font-size:12px;color:#6b7280;margin-bottom:4px;">'
        f'Confidence score: <strong>{confidence_score}%</strong> &nbsp;{severity_badge}</div>'
        f'<div style="background:#e5e7eb;border-radius:4px;height:8px;width:100%;">'
        f'<div style="background:#0891b2;width:{confidence_score}%;height:8px;border-radius:4px;"></div>'
        f'</div></div>'
    )

    # Top insights summary bar (if available)
    insights_html = ""
    if key_insights:
        top = key_insights[0]
        insights_html = (
            f'<div style="background:#f0fdff;border:1px solid #b2f5ff;border-radius:8px;'
            f'padding:12px 16px;margin:16px 0;">'
            f'<div style="font-size:11px;font-weight:700;color:#0891b2;'
            f'text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px;">Top Finding</div>'
            f'<div style="font-size:14px;color:#164e63;">{top.get("insight","")}</div>'
            f'</div>'
        )

    # Parse narrative into sections
    sections = _parse_narrative_sections(narrative)
    sections_html_parts = []
    for sec in sections:
        if sec["title"]:
            icon = _section_icon(sec["title"])
            sections_html_parts.append(
                f'<div style="margin:24px 0 8px 0;">'
                f'<h2 style="margin:0;font-size:16px;font-weight:700;color:#0f172a;'
                f'border-bottom:2px solid #e2e8f0;padding-bottom:8px;">'
                f'{icon} {sec["title"]}</h2></div>'
            )
        sections_html_parts.append(_render_section_body(sec["body"]))

    narrative_html = "\n".join(sections_html_parts)

    html = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;">
  <div style="max-width:700px;margin:32px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08);">

    <!-- Header -->
    <div style="background:linear-gradient(135deg,#0891b2,#06b6d4);padding:28px 32px;">
      <div style="font-size:11px;color:rgba(255,255,255,0.75);letter-spacing:0.1em;text-transform:uppercase;margin-bottom:6px;">
        Agentic Analysis Platform &mdash; AI Analyst Report
      </div>
      <h1 style="margin:0;font-size:22px;font-weight:700;color:#fff;line-height:1.3;">{title}</h1>
    </div>

    <!-- Body -->
    <div style="padding:32px;">
      {query_section}
      {confidence_bar}
      {insights_html}
      <div style="font-size:14px;line-height:1.75;color:#2d3748;">
        {narrative_html}
      </div>
      {chart_html}
      <div style="margin-top:32px;padding:16px;background:#f0fdff;border-radius:8px;border:1px solid #b2f5ff;">
        <p style="margin:0;font-size:12px;color:#0891b2;">
          📎 A CSV summary of key statistics is attached to this email.
        </p>
      </div>
    </div>

    <!-- Footer -->
    <div style="padding:20px 32px;background:#f9fafb;border-top:1px solid #e2e8f0;">
      <p style="margin:0;font-size:12px;color:#9ca3af;text-align:center;">
        This report was generated automatically by your Agentic Data Analysis Platform.
        Validated by Critic Agent &mdash; Confidence: {confidence_score}% &mdash; Severity: {severity_level}
      </p>
    </div>
  </div>
</body>
</html>"""
    return html, cid_map


def _build_stats_csv(statistics: Dict[str, str]) -> bytes:
    """Convert statistics dict to CSV bytes for attachment."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Metric", "Value"])
    for k, v in statistics.items():
        writer.writerow([k, v])
    return buf.getvalue().encode("utf-8")


def _send_smtp(msg: MIMEMultipart) -> bool:
    """Blocking SMTP send — run in executor thread."""
    try:
        ctx = ssl.create_default_context()
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.ehlo()
            server.starttls(context=ctx)
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.sendmail(SMTP_FROM, msg["To"], msg.as_string())
        return True
    except Exception as exc:
        logger.error("SMTP error: %s", exc)
        return False


# ── Public API ─────────────────────────────────────────────────────────────────

async def send_analysis_email(
    to_email:         str,
    title:            str,
    narrative:        str,
    chart_paths:      List[str],
    statistics:       Dict[str, str],
    query:            str,
    job_id:           str,
    output_dir:       str,
    confidence_score: int = 70,
    severity_level:   str = "MEDIUM",
    key_insights:     List[Dict[str, Any]] = None,
) -> bool:
    html, cid_map = _build_html(
        title=title,
        narrative=narrative,
        query=query,
        chart_paths=chart_paths,
        confidence_score=confidence_score,
        severity_level=severity_level,
        key_insights=key_insights or [],
    )
    stats_csv = _build_stats_csv(statistics)

    msg = MIMEMultipart("related")
    msg["Subject"] = f"Analysis complete: {title}"
    msg["From"]    = SMTP_FROM or "noreply@analysis.local"
    msg["To"]      = to_email

    # HTML body
    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText("Your analysis report is attached. Please view in an HTML email client.", "plain"))
    alt.attach(MIMEText(html, "html"))
    msg.attach(alt)

    # Inline chart images
    for cid, path in cid_map:
        if not os.path.exists(path):
            continue
        with open(path, "rb") as f:
            img_data = f.read()
        img_part = MIMEBase("image", "png")
        img_part.set_payload(img_data)
        encoders.encode_base64(img_part)
        img_part.add_header("Content-ID", f"<{cid}>")
        img_part.add_header("Content-Disposition", "inline", filename=os.path.basename(path))
        msg.attach(img_part)

    # CSV attachment
    csv_part = MIMEBase("application", "octet-stream")
    csv_part.set_payload(stats_csv)
    encoders.encode_base64(csv_part)
    csv_part.add_header("Content-Disposition", "attachment", filename=f"analysis_summary_{job_id}.csv")
    msg.attach(csv_part)

    if SMTP_MOCK:
        html_path = os.path.join(output_dir, f"email_preview_{job_id}.html")
        with open(html_path, "w", encoding="utf-8") as f:
            f.write(html)
        logger.info("[MOCK] Email saved to: %s", html_path)
        return True

    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _send_smtp, msg)


async def send_failure_email(
    to_email:      str,
    job_id:        str,
    error_summary: str,
) -> bool:
    html = f"""<!DOCTYPE html>
<html><body style="font-family:Inter,sans-serif;background:#f4f5f7;padding:32px;">
  <div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08);">
    <div style="background:#ef4444;padding:24px 28px;">
      <h2 style="margin:0;color:#fff;">Analysis could not be completed</h2>
    </div>
    <div style="padding:28px;color:#374151;font-size:15px;line-height:1.7;">
      <p>We were unable to complete your analysis (job <code>{job_id}</code>) after multiple attempts.</p>
      <p>This usually happens when the CSV file contains data in an unexpected format. Please check:</p>
      <ul>
        <li>The file is a valid UTF-8 CSV</li>
        <li>Column headers are in the first row</li>
        <li>Numeric columns don't contain currency symbols or commas inside numbers</li>
        <li>Date columns use a consistent format</li>
      </ul>
    </div>
  </div>
</body></html>"""

    if SMTP_MOCK:
        logger.info("[MOCK] Failure email would be sent to %s for job %s", to_email, job_id)
        logger.info("Error: %s", error_summary[:200])
        return True

    msg = MIMEMultipart("alternative")
    msg["Subject"] = "Analysis failed — please check your file"
    msg["From"]    = SMTP_FROM or "noreply@analysis.local"
    msg["To"]      = to_email
    msg.attach(MIMEText(html, "html"))

    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _send_smtp, msg)
