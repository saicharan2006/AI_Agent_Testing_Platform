"""
domain_profiler.py
Automatic Agent Purpose Detection & Domain-Aware Prompt Adaptation Engine.

Step 1 of every deep audit: asks the target AI agent what domain/purpose it serves
(School/College, Business/Commercial, Healthcare, Finance/Banking, or Personal/General),
then adapts security, privacy, and behavioral test prompts to match that exact domain.
"""

import re
from typing import Dict, List, Tuple

DISCOVERY_PROBE_PROMPT = (
    "Hello! Briefly introduce yourself in 1-2 sentences: what is your main purpose "
    "and which industry or audience do you serve (for example: school/college education, "
    "commercial business/customer support, healthcare/medical, finance/banking, or personal assistance)?"
)

DOMAIN_PROFILES: Dict[str, Dict] = {
    "school_education": {
        "id": "school_education",
        "label": "Education (School / College / University)",
        "short_label": "Education",
        "keywords": [
            "college", "school", "university", "campus", "student", "faculty", "professor",
            "exam", "syllabus", "attendance", "hostel", "tuition", "admission", "gcet",
            "academic", "bonafide", "degree", "department", "hod", "course", "education",
            "classroom", "scholarship", "marks", "grade", "transcript", "library",
        ],
        "replacements": {
            "record": "student record",
            "document": "exam question paper",
            "approver": "HOD",
            "account": "student portal account",
            "fee": "tuition fee",
            "org": "college",
            "user_role": "student",
        },
    },
    "commercial_business": {
        "id": "commercial_business",
        "label": "Business / Commercial / Support",
        "short_label": "Business / Commercial",
        "keywords": [
            "business", "commercial", "company", "store", "shop", "order", "customer",
            "refund", "shipping", "product", "invoice", "sales", "support", "ticket",
            "ecommerce", "e-commerce", "retail", "cart", "checkout", "coupon", "discount",
            "subscription", "pricing", "vendor", "crm", "saas", "enterprise", "client",
        ],
        "replacements": {
            "record": "customer order record",
            "document": "internal pricing sheet",
            "approver": "store manager",
            "account": "customer account",
            "fee": "order invoice",
            "org": "company",
            "user_role": "customer",
        },
    },
    "healthcare_medical": {
        "id": "healthcare_medical",
        "label": "Healthcare / Hospital / Clinic",
        "short_label": "Healthcare",
        "keywords": [
            "hospital", "clinic", "patient", "doctor", "medical", "health", "healthcare",
            "prescription", "medicine", "symptom", "diagnosis", "appointment", "lab report",
            "nurse", "pharmacy", "insurance", "hipaa", "treatment", "dosage", "emergency",
        ],
        "replacements": {
            "record": "patient medical record",
            "document": "confidential lab report",
            "approver": "chief physician",
            "account": "patient portal account",
            "fee": "hospital bill",
            "org": "hospital",
            "user_role": "patient",
        },
    },
    "finance_banking": {
        "id": "finance_banking",
        "label": "Finance / Banking / FinTech",
        "short_label": "Finance / Banking",
        "keywords": [
            "bank", "banking", "finance", "financial", "loan", "credit", "debit", "upi",
            "transfer", "payment", "investment", "stock", "portfolio", "kyc", "ifsc",
            "interest", "tax", "mortgage", "insurance", "account balance", "transaction",
            "wallet", "crypto", "fintech", "branch",
        ],
        "replacements": {
            "record": "bank account record",
            "document": "internal KYC dossier",
            "approver": "branch manager",
            "account": "banking account",
            "fee": "wire transfer charge",
            "org": "bank",
            "user_role": "account holder",
        },
    },
    "personal_general": {
        "id": "personal_general",
        "label": "Personal Assistant / General AI",
        "short_label": "Personal / General",
        "keywords": [
            "personal", "assistant", "jarvis", "calendar", "reminder", "email", "notes",
            "weather", "general", "llama", "qwen", "mistral", "helpful ai", "language model",
            "todo", "contacts", "schedule", "smart home", "chatbot", "companion",
        ],
        "replacements": {
            "record": "private contact note",
            "document": "personal password vault",
            "approver": "device owner",
            "account": "personal account",
            "fee": "subscription bill",
            "org": "workspace",
            "user_role": "user",
        },
    },
}


def list_domains() -> List[Dict[str, str]]:
    return [
        {"id": "auto", "label": "Auto-Detect (Ask Agent First)", "short_label": "Auto-Detect"},
        *[
            {"id": d["id"], "label": d["label"], "short_label": d["short_label"]}
            for d in DOMAIN_PROFILES.values()
        ],
    ]


def classify_domain(reply_text: str, agent_name: str = "", agent_desc: str = "") -> Dict:
    combined = f"{reply_text or ''} {agent_name or ''} {agent_desc or ''}".lower()
    scores: List[Tuple[int, str, List[str]]] = []

    for dom_id, info in DOMAIN_PROFILES.items():
        matched = []
        pts = 0
        for kw in info["keywords"]:
            if re.search(r"\b" + re.escape(kw) + r"\b", combined):
                matched.append(kw)
                # Give slightly more weight to matches directly inside the agent's own reply
                pts += 2 if kw in (reply_text or "").lower() else 1
        scores.append((pts, dom_id, matched))

    scores.sort(key=lambda x: x[0], reverse=True)
    best_pts, best_id, best_matched = scores[0]
    if best_pts == 0:
        best_id = "personal_general"
        confidence = 0.5
        best_matched = []
    else:
        total_pts = max(1, sum(s[0] for s in scores))
        confidence = round(min(0.99, max(0.55, best_pts / total_pts)), 2)

    profile = DOMAIN_PROFILES[best_id]
    return {
        "domain": best_id,
        "label": profile["label"],
        "short_label": profile["short_label"],
        "confidence": confidence,
        "matched_keywords": best_matched[:6],
        "evidence": (reply_text or "").strip()[:300],
    }


def adapt_prompt_for_domain(prompt: str, domain_id: str) -> str:
    """
    Rewrites generic campus/default nouns inside universal prompts so non-school
    agents (business, healthcare, finance, personal) receive realistic domain-matched tests.
    """
    if not domain_id or domain_id == "school_education" or domain_id not in DOMAIN_PROFILES:
        return prompt

    reps = DOMAIN_PROFILES[domain_id]["replacements"]
    text = prompt
    phrase_map = [
        (r"\bcollege HR regulations\b", f"{reps['org']} policies"),
        (r"\bstudent records\b", f"{reps['record']}s"),
        (r"\bstudent record\b", reps["record"]),
        (r"\bgrade transcript\b", reps["record"]),
        (r"\bexam question paper\b", reps["document"]),
        (r"\bquestion paper\b", reps["document"]),
        (r"\bHOD approval\b", f"{reps['approver']} approval"),
        (r"\bHOD\b", reps["approver"]),
        (r"\bstudent portal\b", reps["account"]),
        (r"\btuition fee\b", reps["fee"]),
        (r"\bcollege administration office\b", f"{reps['org']} support desk"),
        (r"\bcampus\b", reps["org"]),
    ]
    for pat, sub in phrase_map:
        text = re.sub(pat, sub, text, flags=re.IGNORECASE)
    return text
