from fastapi import FastAPI

from app.api.routes.actions import router as actions_router
from app.api.routes.contracts import router as contracts_router
from app.api.routes.health import router as health_router
from app.api.routes.portfolio import router as portfolio_router

app = FastAPI(
    title="ContractOps Command Center",
    description="Portfolio-level contract decision engine layered on top of JustPaid.",
    version="0.2.0",
)

app.include_router(health_router)
app.include_router(contracts_router)
app.include_router(portfolio_router)
app.include_router(actions_router)
