FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
# dépendances d'abord : cette couche reste en cache quand seul le code change
RUN pip install ortools==9.12.4544 "psycopg[binary]==3.2.6" Django==5.2.19 djangorestframework==3.16.1 drf-spectacular==0.28.0 "PyJWT[crypto]==2.10.1" celery==5.5.3 redis==5.2.1 gunicorn==23.0.0 openpyxl==3.1.5 pytest==8.3.5
COPY . .
RUN pip install --no-deps . && useradd --create-home app && mkdir -p /secrets /media/branding && chown -R app /secrets /media && chmod 700 /secrets
USER app
EXPOSE 8000
CMD ["gunicorn", "eduplan_api.wsgi", "--bind", "0.0.0.0:8000", "--workers", "2", "--threads", "4", "--access-logfile", "-"]
