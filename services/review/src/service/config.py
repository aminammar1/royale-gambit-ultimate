"""Configuration from environment variables only (12-factor)."""

from pydantic import Field
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    service_name: str = "review"
    port: int = 8087
    database_url: str = Field(description="postgresql+psycopg://user:pass@host:5432/db")
    migrate_on_start: bool = False
    rabbitmq_url: str = Field(description="amqp://user:pass@host:5672/")
    jwks_url: str = Field(description="auth-profile's JWKS, to check tokens as the gateway does")
    jwt_issuer: str = "royale-gambit"
    analysis_url: str = Field(description="analysis on the internal network, never the gateway")
    # The worker that reviews games; a process may serve the API only.
    run_worker: bool = True
    # Positions searched per call to analysis: the review fills in this many at a time.
    chunk: int = 10
    poll_ms: int = 300
