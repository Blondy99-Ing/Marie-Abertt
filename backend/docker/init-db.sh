#!/bin/sh
# Crée la base centrale et une base cliente de développement avec le schéma 4.0.
set -e
psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d eduplan_control -f /schema/01_control.sql
createdb -U "$POSTGRES_USER" eduplan_tenant
psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d eduplan_tenant -f /schema/02_tenant.sql
