FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
# dépendances d'abord : cette couche reste en cache quand seul le code change
RUN pip install ortools==9.12.4544 "psycopg[binary]==3.2.6" pytest==8.3.5
COPY pyproject.toml ./
COPY eduplan_solver ./eduplan_solver
COPY tests ./tests
RUN pip install --no-deps . && useradd --create-home app
USER app
ENTRYPOINT ["eduplan-solver"]
CMD ["solve", "demo", "--time", "20"]
