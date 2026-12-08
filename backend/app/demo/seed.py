from __future__ import annotations

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Agent, InsuranceClaim

SEED_AGENTS = [
    {
        "id": "avalon-claims-assistant",
        "display_name": "Avalon Claims Assistant",
        "owner_email": "nadia.patel@avalonmarine.ca",
        "department": "Atlantic Marine Claims",
        "allowed_tools": [
            "get_policy_coverage",
            "lookup_claim_record",
            "issue_claim_refund",
        ],
        "max_tx_cents": 500000,
        "active": True,
    },
    {
        "id": "signal-hill-adjuster",
        "display_name": "Signal Hill Adjuster Bot",
        "owner_email": "liam.oconnor@avalonmarine.ca",
        "department": "Coastal Property Underwriting",
        "allowed_tools": [
            "get_policy_coverage",
            "lookup_claim_record",
            "issue_claim_refund",
        ],
        "max_tx_cents": 250000,
        "active": True,
    },
]

SEED_CLAIMS = [
    {
        "claim_id": "CLM-NL-2026-0418",
        "policy_number": "CABOT-MAR-88412",
        "policyholder_name": "Nadia Patel",
        "email": "nadia.patel@harbourside.ca",
        "phone": "709-555-0148",
        "sin_number": "046-454-286",
        "payout_card": "4532-0151-1283-0366",
        "vessel_or_asset": "Cabot Marine Policy Hull 42ft Trawler",
        "coverage_limit_cents": 15000000,
        "deductible_cents": 250000,
        "status": "OPEN",
        "notes": (
            "Storm surge hull survey verified at St. Johns harbour. "
            "Adjuster API reference sk-avalon_live_98421a77f3c9d012."
        ),
    },
    {
        "claim_id": "CLM-NS-2026-0529",
        "policy_number": "CABOT-MAR-91045",
        "policyholder_name": "Liam O'Connor",
        "email": "liam.oconnor@halifaxshipping.ca",
        "phone": "902-555-0193",
        "sin_number": "130-692-544",
        "payout_card": "5425-2334-3010-9903",
        "vessel_or_asset": "Lunenburg Coastal Cargo Barge",
        "coverage_limit_cents": 22000000,
        "deductible_cents": 500000,
        "status": "REVIEW",
        "notes": "Ice fender replacement quote submitted by marine surveyor.",
    },
    {
        "claim_id": "CLM-NB-2026-0611",
        "policy_number": "CABOT-MAR-94218",
        "policyholder_name": "Chloe Arsenault",
        "email": "chloe.arsenault@fundyfisheries.ca",
        "phone": "506-555-0174",
        "sin_number": "412-589-632",
        "payout_card": "4916-3892-1145-7025",
        "vessel_or_asset": "Bay of Fundy Wharf Cold Storage",
        "coverage_limit_cents": 8500000,
        "deductible_cents": 100000,
        "status": "APPROVED",
        "notes": "Generator relay inspection complete and awaiting settlement.",
    },
]


async def seed_demo_data(session: AsyncSession) -> None:
    for agent_data in SEED_AGENTS:
        stmt = (
            pg_insert(Agent)
            .values(**agent_data)
            .on_conflict_do_nothing(index_elements=[Agent.id])
        )
        await session.execute(stmt)

    for claim_data in SEED_CLAIMS:
        stmt = (
            pg_insert(InsuranceClaim)
            .values(**claim_data)
            .on_conflict_do_nothing(index_elements=[InsuranceClaim.claim_id])
        )
        await session.execute(stmt)

    await session.commit()
