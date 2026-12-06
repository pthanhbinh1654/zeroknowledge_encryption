.PHONY: help up up-s3 down logs test test-backend test-frontend lint build dev-frontend dev-backend

help:
	@echo "Zero-Knowledge PQC File Encryption Studio — Commands:"
	@echo "  make up            Start lightweight 2-container stack (Frontend + FastAPI/SQLite)"
	@echo "  make up-s3         Start full 4-container stack (Frontend + FastAPI + MongoDB + MinIO)"
	@echo "  make down          Stop all containers (preserves data volumes)"
	@echo "  make logs          Stream container logs"
	@echo "  make dev-frontend  Start Vite zero-backend local studio (http://localhost:5173)"
	@echo "  make dev-backend   Start FastAPI vault server locally (http://localhost:8000)"
	@echo "  make test          Run both backend pytest and frontend Vitest suites"
	@echo "  make lint          Run ESLint (zero warnings) + Python syntax checks"
	@echo "  make build         Build static frontend bundle (ready for GitHub Pages / Vercel)"

up:
	@if [ ! -f .env ]; then cp .env.example .env; fi
	docker compose up -d --build

up-s3:
	@if [ ! -f .env ]; then cp .env.example .env; fi
	DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build

down:
	docker compose --profile full-s3 down

logs:
	docker compose logs -f

dev-frontend:
	cd frontend && npm run dev

dev-backend:
	cd backend && uvicorn main:app --reload --host 0.0.0.0 --port 8000

test-backend:
	cd backend && pytest -v

test-frontend:
	cd frontend && npm run test:run

test: test-backend test-frontend

lint:
	cd frontend && npx eslint . --max-warnings=0
	cd backend && python -W error::SyntaxWarning -m compileall -f -q app main.py tests scripts

build:
	cd frontend && npm run build
