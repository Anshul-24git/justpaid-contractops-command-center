from fastapi import FastAPI

from app.api.routes.api_watchdog import router as api_watchdog_router
from app.api.routes.agent import router as agent_router
from app.api.routes.actions import router as actions_router
from app.api.routes.briefings import router as briefings_router
from app.api.routes.communications import router as communications_router
from app.api.routes.contracts import router as contracts_router
from app.api.routes.demo import router as demo_router
from app.api.routes.health import router as health_router
from app.api.routes.openclaw import router as openclaw_router
from app.api.routes.orchestration import router as orchestration_router
from app.api.routes.portfolio import router as portfolio_router
from app.api.routes.timeline import router as timeline_router

app = FastAPI(
    title="ContractOps Command Center",
    description="Portfolio-level contract decision engine layered on top of JustPaid.",
    version="0.2.0",
)

app.include_router(health_router)
app.include_router(contracts_router)
app.include_router(portfolio_router)
app.include_router(actions_router)
app.include_router(orchestration_router)
app.include_router(openclaw_router)
app.include_router(agent_router)
app.include_router(timeline_router)
app.include_router(api_watchdog_router)
app.include_router(briefings_router)
app.include_router(demo_router)
app.include_router(communications_router)
