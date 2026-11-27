"""Crée un PostgreSQL jetable, charge le schéma EduPlan 4.2, joue les tests et supprime tout.

Usage : python run_tests.py [--bench]     (PGBIN = dossier des binaires PostgreSQL, si besoin)
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PGBIN = os.environ.get("PGBIN") or (os.path.dirname(shutil.which("initdb") or "") or r"C:\Program Files\PostgreSQL\18\bin")
PORT = os.environ.get("PGTESTPORT", "55441")
ENV = {**os.environ, "PGCLIENTENCODING": "UTF8", "LC_ALL": "C", "PGOPTIONS": "-c lc_messages=C -c timezone=UTC"}


def exe(n):
    return os.path.join(PGBIN, n + (".exe" if os.name == "nt" else ""))


def psql(db, sql=None, file=None, user="t", stop=True):
    cmd = [exe("psql"), "-h", "127.0.0.1", "-p", PORT, "-U", user, "-d", db, "-X", "-q", "-At"]
    if stop:
        cmd += ["-v", "ON_ERROR_STOP=1"]
    cmd += ["-f", file] if file else ["-f", "-"]
    r = subprocess.run(cmd, input=sql, capture_output=True, text=True, encoding="utf-8", env=ENV if user == "t" else {**ENV, "PGOPTIONS": ""})
    return r.returncode, r.stdout.strip(), r.stderr.strip()


def must(db, **k):
    rc, out, err = psql(db, **k)
    if rc:
        sys.exit(f"ERREUR {db}: {err[:1500]}")
    return out


FIX = r"""
CREATE SCHEMA test;
CREATE FUNCTION test.u(text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT md5($1)::uuid $$;
CREATE FUNCTION test.res(text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM schedulable_resources WHERE test.u($1) IN (teacher_id, room_id, atomic_group_id) $$;
CREATE FUNCTION test.ver(v text, based text DEFAULT NULL, camp text DEFAULT 'ca') RETURNS void LANGUAGE sql AS $$
  INSERT INTO timetable_versions(id, campaign_id, version_no, based_on_version_id, created_by)
  SELECT test.u(v), test.u(camp), 1 + COALESCE((SELECT max(version_no) FROM timetable_versions WHERE campaign_id = test.u(camp)), 0), test.u(based), test.u('moi') $$;
CREATE FUNCTION test.occ(v text, s text, d text, t timestamptz, g text[], teacher text, room text, st text DEFAULT 'planned') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO session_identities(id, campaign_id, demand_id, origin) SELECT test.u(s), campaign_id, test.u(d), 'manual' FROM timetable_versions WHERE id = test.u(v) ON CONFLICT DO NOTHING;
  INSERT INTO course_occurrences(id, version_id, session_id, starts_at, ends_at, status) VALUES (test.u(v||s), test.u(v), test.u(s), t, t + interval '2 hours', st);
  INSERT INTO occurrence_groups SELECT test.u(v||s), test.u(x) FROM unnest(g) x;
  IF teacher IS NOT NULL THEN INSERT INTO occurrence_resources VALUES (test.u(v||s), test.res(teacher), 'lead'); END IF;
  IF room IS NOT NULL THEN INSERT INTO occurrence_resources VALUES (test.u(v||s), test.res(room), 'room'); END IF;
END $$;
CREATE FUNCTION test.approve(v text) RETURNS void LANGUAGE sql AS $$
  UPDATE timetable_versions SET state='submitted' WHERE id = test.u(v);
  INSERT INTO approval_steps(version_id, step_order, role_id, decision, decided_by, decided_at) VALUES (test.u(v), 1, test.u('role'), 'approved', test.u('chef'), now());
  UPDATE timetable_versions SET state='approved' WHERE id = test.u(v) $$;
CREATE FUNCTION test.pub(v text, t timestamptz DEFAULT now()) RETURNS publication_events LANGUAGE plpgsql AS $$
BEGIN PERFORM test.approve(v); RETURN publish_version(test.u(v), test.u('moi'), t); END $$;
CREATE FUNCTION test.chk(ok boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'ASSERTION %', msg; END IF; END $$;

SET search_path = public, test;
INSERT INTO organization_node_types(id, code, label, category) VALUES (u('nt'), 'groupe', 'Groupe', 'mixed');
INSERT INTO organization_nodes(id, parent_id, node_type_id, code, name, is_root) VALUES (u('root'), NULL, u('nt'), 'R', 'Groupe', true), (u('n1'), u('root'), u('nt'), 'n1', 'N1', false), (u('n2'), u('n1'), u('nt'), 'n2', 'N2', false);
INSERT INTO tenant_settings(tenant_id, root_node_id, timezone) VALUES (u('tenant'), u('root'), 'Africa/Douala');
INSERT INTO roles(id, code, label) VALUES (u('role'), 'resp', 'Responsable');
INSERT INTO academic_years(id, code, starts_on, ends_on) VALUES (u('y'), '2026-2027', '2026-10-01', '2027-07-31'), (u('y2'), '2027-2028', '2027-10-01', '2028-07-31');
INSERT INTO academic_terms(id, academic_year_id, code, label, starts_on, ends_on) VALUES (u('t'), u('y'), 'S1', 'S1', '2026-11-02', '2027-02-28'), (u('tb'), u('y2'), 'S1', 'S1', '2027-11-02', '2028-02-28');
INSERT INTO academic_levels(id, code, label, sort_order) VALUES (u('L2'), 'L2', 'Licence 2', 2), (u('L3'), 'L3', 'Licence 3', 3);
INSERT INTO teaching_modalities(id, code, name) VALUES (u('CM'), 'CM', 'Cours'), (u('TD'), 'TD', 'TD'), (u('TP'), 'TP', 'TP');
INSERT INTO room_types(id, code, label) VALUES (u('std'), 'std', 'Standard'), (u('lab'), 'lab', 'Laboratoire');
INSERT INTO equipment_types(id, code, label) VALUES (u('vp'), 'vp', 'Vidéoprojecteur');
INSERT INTO courses(id, code, name) VALUES (u('algo'), 'ALG', 'Algorithmique'), (u('bd'), 'BD', 'Bases de données');
DO $$ DECLARE p text; m text; BEGIN
  FOREACH p IN ARRAY ARRAY['GL','RT'] LOOP
    INSERT INTO programs(id, owner_node_id, code, name) VALUES (u(p), u('root'), p, p);
    INSERT INTO program_versions(id, program_id, version_no) VALUES (u('pv'||p), u(p), 1);
    INSERT INTO curriculum_semesters(id, program_version_id, semester_no, label, level_id) VALUES (u('S3'||p), u('pv'||p), 3, 'S3', u('L2'));
    INSERT INTO curriculum_units(id, curriculum_semester_id, code, title) VALUES (u('ue'||p), u('S3'||p), 'UE1', 'UE1');
    INSERT INTO curriculum_courses(id, unit_id, course_id) VALUES (u('cc'||p), u('ue'||p), u('algo'));
    FOREACH m IN ARRAY ARRAY['CM','TD','TP'] LOOP
      INSERT INTO course_requirements(id, curriculum_course_id, modality_id, required_minutes) VALUES (u('rq'||p||m), u('cc'||p), u(m), 1200);
      IF m = 'TP' THEN INSERT INTO requirement_room_types VALUES (u('rq'||p||m), u('lab')); END IF;
    END LOOP;
    INSERT INTO cohorts(id, owner_node_id, academic_year_id, program_version_id, level_id, code, label) VALUES (u('co'||p), u('root'), u('y'), u('pv'||p), u('L2'), 'L2', 'L2 '||p);
    INSERT INTO curriculum_term_offerings(id, cohort_id, curriculum_semester_id, academic_term_id, program_version_id, level_id, academic_year_id) VALUES (u('of'||p), u('co'||p), u('S3'||p), u('t'), u('pv'||p), u('L2'), u('y'));
  END LOOP; END $$;
INSERT INTO requirement_equipment(course_requirement_id, equipment_id) VALUES (u('rqGLTP'), u('vp'));
INSERT INTO atomic_groups(id, cohort_id, code, size_estimate) VALUES (u('g1'), u('coGL'), 'g1', 30), (u('g2'), u('coGL'), 'g2', 30), (u('r1'), u('coRT'), 'r1', 30);
INSERT INTO teaching_groups(id, code, label) SELECT u(x), x, x FROM unnest(ARRAY['L2','TD1','TD2','RT','MUT','VIDE']) x;
INSERT INTO teaching_group_members VALUES (u('L2'), u('g1')), (u('L2'), u('g2')), (u('TD1'), u('g1')), (u('TD2'), u('g2')), (u('RT'), u('r1')), (u('MUT'), u('g1')), (u('MUT'), u('g2')), (u('MUT'), u('r1'));
INSERT INTO planning_periods(id, name, starts_on, ends_on) VALUES (u('pp'), 'S1', '2026-11-02', '2027-02-28'), (u('pi'), 'Intensif', '2027-01-05', '2027-01-23');
INSERT INTO planning_phases(id, period_id, name, starts_on, ends_on) VALUES (u('ph'), u('pi'), 'A', '2027-01-05', '2027-01-12');
INSERT INTO teaching_demands(id, planning_period_id, course_id, modality_id, required_minutes, min_session_minutes, max_session_minutes) SELECT u('d'||x), u('pp'), u('algo'), u(m), 600, 60, 120 FROM (VALUES ('CM','CM'),('TD1','TD'),('TD2','TD'),('MUT','CM'),('TP','TP')) v(x, m);
INSERT INTO demand_coverages VALUES (u('dCM'), u('ofGL'), u('rqGLCM')), (u('dTD1'), u('ofGL'), u('rqGLTD')), (u('dTD2'), u('ofGL'), u('rqGLTD')), (u('dMUT'), u('ofGL'), u('rqGLCM')), (u('dMUT'), u('ofRT'), u('rqRTCM')), (u('dTP'), u('ofGL'), u('rqGLTP'));
INSERT INTO teaching_demand_groups VALUES (u('dCM'), u('L2')), (u('dTD1'), u('TD1')), (u('dTD2'), u('TD2')), (u('dMUT'), u('MUT'));
INSERT INTO teachers(id, first_name, last_name) SELECT u(x), x, x FROM unnest(ARRAY['t1','t2','t3']) x;
INSERT INTO sites(id, code, name, timezone) VALUES (u('s'), 'dla', 'Douala', 'Africa/Douala');
INSERT INTO buildings(id, site_id, code, name) VALUES (u('b'), u('s'), 'A', 'Bâtiment A');
INSERT INTO floors(id, building_id, label, floor_number) VALUES (u('f'), u('b'), 'RDC', 0);
INSERT INTO rooms(id, floor_id, room_type_id, code, capacity) VALUES (u('A'), u('f'), u('std'), 'A', 80), (u('B'), u('f'), u('std'), 'B', 40), (u('LAB'), u('f'), u('lab'), 'LAB', 30), (u('LAB2'), u('f'), u('lab'), 'LAB2', 30);
INSERT INTO room_equipment VALUES (u('LAB'), u('vp'), 1), (u('A'), u('vp'), 1);
INSERT INTO planning_campaigns(id, name, kind, period_id, owner_node_id, created_by) VALUES (u('ca'), 'C1', 'term', u('pp'), u('root'), u('moi')), (u('cb'), 'C2', 'custom', u('pp'), u('root'), u('moi'));
INSERT INTO constraint_definitions(code, default_strength, engine_version) VALUES ('room_no_overlap', 'hard', '1');
"""

MON = "'2027-01-11 08:00+01'"
CM = f"PERFORM occ('v1','sCM','dCM',{MON},ARRAY['L2'],'t1','A');"
TD1 = f"PERFORM occ('v1','sTD1','dTD1',{MON},ARRAY['TD1'],'t2','B');"
TD2 = f"PERFORM occ('v1','sTD2','dTD2',{MON},ARRAY['TD2'],'t3','LAB');"
LATE = "PERFORM occ('v1','sLate','dTD1','2027-01-12 08:00+01',ARRAY['TD1'],'t2','B');"
V1 = "PERFORM ver('v1');"
PUB = "PERFORM pub('v1');"
BLK = "INSERT INTO resource_blocks(id,resource_id,block_kind,occupied_range,reason,state,created_by) VALUES (u('bk'),res('%s'),'%s','[2027-01-11 07:00+01,2027-01-11 12:00+01)','x','%s',u('moi'));"
FORK = "PERFORM fork_version(u('v1'),u('moi')); UPDATE timetable_versions SET id=u('v2') WHERE state='draft';"


def fork(mod):
    return "DECLARE nv uuid; ev publication_events; BEGIN nv := fork_version(u('v1'),u('moi')); " + mod + " END;"


def appr(v):
    return f"UPDATE timetable_versions SET state='submitted' WHERE id={v}; INSERT INTO approval_steps(version_id,step_order,role_id,decision,decided_by,decided_at) VALUES ({v},1,u('role'),'approved',u('chef'),now()); UPDATE timetable_versions SET state='approved' WHERE id={v};"


OK, NO = "accepte", "refuse"
T = [
    ("T01", "Le CM de L2 et le TD1 au même moment : publication refusée", NO, V1 + CM + TD1 + PUB),
    ("T02", "TD1 et TD2 disjoints, enseignants et salles distincts : parallélisme admis", OK, V1 + TD1 + TD2 + PUB),
    ("T03", "Cycle A/B ancré le 2 novembre : 7 lundis sur trois mois, toutes les deux semaines", OK, V1 + "INSERT INTO session_series(id,version_id,demand_id,frequency,week_interval,anchor_date,weekday,starts_on,ends_on,local_start_time,duration_minutes,timezone) VALUES (u('se'),u('v1'),u('dCM'),'weekly',2,'2026-11-02',1,'2026-11-02','2027-01-31','08:00',120,'Africa/Douala'); PERFORM chk((SELECT array_agg(starts_at::date ORDER BY 1) FROM expand_series(u('se'))) = ARRAY['2026-11-02','2026-11-16','2026-11-30','2026-12-14','2026-12-28','2027-01-11','2027-01-25']::date[],'dates A/B'); PERFORM chk((SELECT bool_and(to_char(starts_at AT TIME ZONE 'Africa/Douala','HH24:MI')='08:00') FROM expand_series(u('se'))),'heure locale');"),
    ("T04a", "Période libre du 5 au 23 janvier avec phase et quota propre", OK, "INSERT INTO teaching_demands(planning_period_id,phase_id,course_id,modality_id,required_minutes,min_session_minutes,max_session_minutes) VALUES (u('pi'),u('ph'),u('algo'),u('CM'),600,60,120);"),
    ("T04b", "Phase hors de sa période", NO, "INSERT INTO planning_phases(period_id,name,starts_on,ends_on) VALUES (u('pi'),'X','2027-01-20','2027-01-30');"),
    ("T05a", "Besoin sans enseignant conservé et visible au diagnostic", OK, "PERFORM chk((SELECT count(*) FROM teaching_demands d WHERE NOT EXISTS (SELECT 1 FROM teaching_assignments a WHERE a.demand_id=d.id))=5,'diagnostic');"),
    ("T05b", "Publier une séance sans enseignant", NO, V1 + f"PERFORM occ('v1','s','dCM',{MON},ARRAY['L2'],NULL,'A');" + PUB),
    ("T06", "TP exigeant laboratoire et vidéoprojecteur : une seule salle compatible", OK, "PERFORM chk((SELECT array_agg(r.code) FROM rooms r JOIN course_requirements q ON q.id=u('rqGLTP') WHERE EXISTS (SELECT 1 FROM requirement_room_types t WHERE t.course_requirement_id=q.id AND t.room_type_id=r.room_type_id) AND r.capacity>=30 AND NOT EXISTS (SELECT 1 FROM requirement_equipment e WHERE e.course_requirement_id=q.id AND NOT EXISTS (SELECT 1 FROM room_equipment x WHERE x.room_id=r.id AND x.equipment_id=e.equipment_id AND x.quantity>=e.min_quantity)))=ARRAY['LAB']::varchar[],'salles');"),
    ("T07a", "Absence déclarée : publication d'un cours de cet enseignant", NO, BLK % ("t1", "absence", "declared") + V1 + CM + PUB),
    ("T07b", "Maintenance effective : publication dans cette salle", NO, BLK % ("A", "maintenance", "active") + V1 + CM + PUB),
    ("T07c", "Absence déclarée sur une séance déjà publiée : enregistrée", OK, V1 + CM + PUB + BLK % ("t1", "absence", "declared")),
    ("T07d", "La rendre effective sans traiter la séance", NO, V1 + CM + PUB + BLK % ("t1", "absence", "declared") + "UPDATE resource_blocks SET state='active';"),
    ("T07e", "Séance annulée et republiée, puis absence effective", OK, V1 + CM + PUB + BLK % ("t1", "absence", "declared") + fork("UPDATE course_occurrences SET status='cancelled' WHERE version_id=nv;" + appr("nv") + "PERFORM publish_version(nv,u('moi')); UPDATE resource_blocks SET state='active';")),
    ("T07f", "Indisponibilité annulée : la salle redevient libre", OK, BLK % ("A", "maintenance", "active") + "UPDATE resource_blocks SET state='cancelled';" + V1 + CM + PUB),
    ("T08a", "Rattrapage sans séance d'origine", OK, V1 + CM + PUB + fork("INSERT INTO session_identities(id,campaign_id,demand_id,origin) VALUES (u('mk'),u('ca'),u('dTD1'),'makeup'); INSERT INTO course_occurrences(id,version_id,session_id,starts_at,ends_at) VALUES (u('omk'),nv,u('mk'),'2027-01-16 08:00+01','2027-01-16 10:00+01'); INSERT INTO occurrence_groups VALUES (u('omk'),u('TD1')); INSERT INTO occurrence_resources VALUES (u('omk'),res('t2'),'lead'),(u('omk'),res('B'),'room');" + appr("nv") + "ev := publish_version(nv,u('moi')); PERFORM chk((ev.kept_count,ev.released_count,ev.added_count)=(4,0,3),'differentiel');")),
    ("T08b", "Demande de rattrapage sans besoin", NO, "INSERT INTO change_requests(request_kind,reason,requested_by) VALUES ('makeup','x',u('moi'));"),
    ("T09a", "Publier une version préparée sur une base remplacée", NO, V1 + CM + PUB + "PERFORM fork_version(u('v1'),u('moi'));" + fork(appr("nv") + "PERFORM publish_version(nv,u('moi'));") + "DECLARE o uuid; BEGIN SELECT id INTO o FROM timetable_versions WHERE state='draft'; " + appr("o") + " PERFORM publish_version(o,u('moi')); END;"),
    ("T10a", "Publier alors qu'une approbation manque", NO, V1 + CM + "PERFORM approve('v1'); INSERT INTO approval_steps(version_id,step_order,role_id) VALUES (u('v1'),2,u('role')); PERFORM publish_version(u('v1'),u('moi'));"),
    ("T10b", "Refuser sans motif", NO, V1 + "INSERT INTO approval_steps(version_id,step_order,role_id,decision,decided_by,decided_at) VALUES (u('v1'),1,u('role'),'rejected',u('c'),now());"),
    ("T10c", "Approuver sans auteur ni date", NO, V1 + "INSERT INTO approval_steps(version_id,step_order,role_id,decision) VALUES (u('v1'),1,u('role'),'approved');"),
    ("T11a", "Cycle dans l'arbre", NO, "UPDATE organization_nodes SET parent_id=u('n2') WHERE id=u('n1');"),
    ("T11b", "Déplacer une entité vers un autre parent", OK, "UPDATE organization_nodes SET parent_id=u('root') WHERE id=u('n2');"),
    ("T11c", "Supprimer la racine", NO, "DELETE FROM organization_nodes WHERE is_root;"),
    ("T11d", "Créer une seconde racine", NO, "INSERT INTO organization_nodes(node_type_id,code,name,is_root) VALUES (u('nt'),'R2','R2',true);"),
    ("T11e", "Code en double entre frères (casse différente)", NO, "INSERT INTO organization_nodes(parent_id,node_type_id,code,name) VALUES (u('root'),u('nt'),'N1','x');"),
    ("T12", "Appliquer deux fois le même fichier importé", NO, "INSERT INTO import_jobs(import_type,template_version,file_key,file_hash,state,requested_by) SELECT 'rooms','1','k',repeat('a',64),'applied',u('moi') FROM generate_series(1,2);"),
    ("T13", "Planning d'un apprenant : uniquement les séances de son groupe", OK, V1 + "PERFORM occ('v1','a','dTD1'," + MON + ",ARRAY['TD1'],'t2','B'); PERFORM occ('v1','b','dTD2'," + MON + ",ARRAY['TD2'],'t3','LAB');" + PUB + "INSERT INTO student_group_access(global_user_id,atomic_group_id,valid_from) VALUES (u('etu'),u('g1'),'2026-10-01'); PERFORM chk((SELECT array_agg(a.session_id) FROM student_group_access s JOIN schedulable_resources r ON r.atomic_group_id=s.atomic_group_id JOIN active_resource_reservations a ON a.resource_id=r.id AND a.status='active' WHERE s.global_user_id=u('etu'))=ARRAY[u('a')],'acces');"),
    ("T15", "Semaine type avec fermeture : l'occurrence disparaît", OK, V1 + "INSERT INTO session_series(id,version_id,demand_id,frequency,anchor_date,weekday,starts_on,ends_on,local_start_time,duration_minutes,timezone) VALUES (u('se'),u('v1'),u('dCM'),'weekly','2026-12-07',5,'2026-12-07','2027-01-03','08:00',120,'Africa/Douala'); PERFORM chk((SELECT array_agg(starts_at::date ORDER BY 1) FROM expand_series(u('se'),'{[2026-12-25 00:00+01,2026-12-26 00:00+01)}'))=ARRAY['2026-12-11','2026-12-18','2027-01-01']::date[],'ferie');"),
    ("T16", "Même maquette ouverte l'année suivante, sans duplication", OK, "UPDATE program_versions SET status='published' WHERE id=u('pvGL'); INSERT INTO cohorts(id,owner_node_id,academic_year_id,program_version_id,level_id,code,label) VALUES (u('co27'),u('root'),u('y2'),u('pvGL'),u('L2'),'L2','L2'); INSERT INTO curriculum_term_offerings(cohort_id,curriculum_semester_id,academic_term_id,program_version_id,level_id,academic_year_id) VALUES (u('co27'),u('S3GL'),u('tb'),u('pvGL'),u('L2'),u('y2'));"),
    ("T17", "Cours mutualisé entre deux filières : réserve les groupes des deux", OK, V1 + f"UPDATE teaching_demands SET status='ready' WHERE id=u('dMUT'); PERFORM occ('v1','m','dMUT',{MON},ARRAY['MUT'],'t1','A');" + PUB + "PERFORM chk((SELECT count(*) FROM active_resource_reservations)=5,'5 ressources');"),
    ("T18", "Déplacer une séance : seules ses réservations changent", OK, V1 + CM + LATE + PUB + "CREATE TEMP TABLE k ON COMMIT DROP AS SELECT id FROM active_resource_reservations WHERE session_id=u('sCM');" + fork("UPDATE course_occurrences SET starts_at='2027-01-13 08:00+01',ends_at='2027-01-13 10:00+01' WHERE version_id=nv AND session_id=u('sLate');" + appr("nv") + "ev := publish_version(nv,u('moi')); PERFORM chk((ev.kept_count,ev.released_count,ev.added_count)=(4,3,3),'compte'); PERFORM chk((SELECT count(*) FROM k JOIN active_resource_reservations a USING(id) WHERE a.status='active')=4,'identifiants conserves');") + "DROP TABLE k;"),
    ("T19a", "Modifier une séance passée", NO, V1 + CM + PUB + fork("UPDATE course_occurrences SET starts_at=starts_at+interval '7 days',ends_at=ends_at+interval '7 days' WHERE version_id=nv;" + appr("nv") + "PERFORM publish_version(nv,u('moi'),'2027-01-20');")),
    ("T19b", "Ajouter une séance dans le passé", NO, V1 + CM + PUB + fork("INSERT INTO session_identities(id,campaign_id,demand_id,origin) VALUES (u('z'),u('ca'),u('dTD1'),'manual'); INSERT INTO course_occurrences(id,version_id,session_id,starts_at,ends_at) VALUES (u('oz'),nv,u('z'),'2027-01-12 08:00+01','2027-01-12 10:00+01'); INSERT INTO occurrence_groups VALUES (u('oz'),u('TD1')); INSERT INTO occurrence_resources VALUES (u('oz'),res('t2'),'lead'),(u('oz'),res('B'),'room');" + appr("nv") + "PERFORM publish_version(nv,u('moi'),'2027-01-20');")),
    ("T19c", "Republier sans toucher au passé", OK, V1 + CM + LATE + PUB + fork("UPDATE course_occurrences SET starts_at='2027-01-26 08:00+01',ends_at='2027-01-26 10:00+01' WHERE version_id=nv AND session_id=u('sLate');" + appr("nv") + "PERFORM publish_version(nv,u('moi'),'2027-01-11 18:00+01');")),
    ("T20", "Annuler une séance constatée comme faite", NO, V1 + CM + PUB + "UPDATE session_identities SET execution_status='delivered',execution_recorded_by=u('p'),execution_recorded_at=now();" + fork("UPDATE course_occurrences SET status='cancelled' WHERE version_id=nv;" + appr("nv") + "PERFORM publish_version(nv,u('moi'));")),
    ("T21", "Deux campagnes réservent la même salle", NO, V1 + CM + PUB + f"PERFORM ver('w1',NULL,'cb'); PERFORM occ('w1','x','dTD2',{MON},ARRAY['RT'],'t3','A'); PERFORM pub('w1');"),
    ("T22", "Passer une version à « publiée » sans la procédure", NO, V1 + CM + "PERFORM approve('v1'); UPDATE timetable_versions SET state='published' WHERE id=u('v1');"),
    ("T23a", "Modifier un placement d'une version publiée", NO, V1 + CM + PUB + "UPDATE course_occurrences SET starts_at=starts_at-interval '1 hour';"),
    ("T23b", "Changer la salle d'une version publiée", NO, V1 + CM + PUB + "DELETE FROM occurrence_resources WHERE role='room';"),
    ("T23c", "Supprimer une version publiée", NO, V1 + CM + PUB + "DELETE FROM timetable_versions;"),
    ("T24", "Nouvelle version de travail : identité des séances conservée", OK, V1 + CM + PUB + fork("PERFORM chk((SELECT session_id FROM course_occurrences WHERE version_id=nv)=u('sCM'),'identite');")),
    ("T25", "Publier malgré un conflit bloquant saisi à la main", NO, V1 + CM + "INSERT INTO planning_conflicts(version_id,demand_id,constraint_code,severity,source) VALUES (u('v1'),u('dTD1'),'room_no_overlap','error','manual');" + PUB),
    ("T26", "Un calcul produit trois propositions", OK, "INSERT INTO planning_runs(id,campaign_id,idempotency_key,input_snapshot,input_hash,model_version,status,time_limit_seconds,requested_by) VALUES (u('run'),u('ca'),'k','{}',repeat('a',64),'1','feasible',60,u('moi')); INSERT INTO timetable_versions(campaign_id,version_no,run_id,created_by) SELECT u('ca'),n,u('run'),u('moi') FROM generate_series(1,3) n;"),
    ("H01", "Deux ressources pour le même enseignant", NO, "INSERT INTO schedulable_resources(kind,teacher_id) VALUES ('teacher',u('t1'));"),
    ("H02", "Ressource à la fois enseignant et salle", NO, "INSERT INTO schedulable_resources(kind,teacher_id,room_id) VALUES ('teacher',u('t1'),u('A'));"),
    ("H03", "Ressource sans cible", NO, "INSERT INTO schedulable_resources(kind) VALUES ('room');"),
    ("H04", "Statut de réservation inconnu", NO, V1 + CM + PUB + "UPDATE active_resource_reservations SET status='Active';"),
    ("H05", "Réservation à un autre horaire que la séance", NO, V1 + CM + "INSERT INTO active_resource_reservations(resource_id,occupied_range,session_id,source_occurrence_id) VALUES (res('A'),'[2030-01-01,2030-01-02)',u('sCM'),u('v1sCM'));"),
    ("H06", "CM publié : les deux groupes sont réservés automatiquement", OK, V1 + CM + PUB + "PERFORM chk((SELECT count(*) FROM active_resource_reservations a JOIN schedulable_resources r ON r.id=a.resource_id WHERE r.kind='atomic_group')=2,'groupes');"),
    ("H07", "Réactiver une réservation libérée", NO, V1 + CM + PUB + "UPDATE active_resource_reservations SET status='released',released_at=now(); UPDATE active_resource_reservations SET status='active',released_at=NULL;"),
    ("H08", "Phase d'une autre période sur un besoin", NO, "UPDATE teaching_demands SET phase_id=u('ph') WHERE id=u('dCM');"),
    ("H09", "Exigence d'une autre matière", NO, "INSERT INTO curriculum_courses(id,unit_id,course_id) VALUES (u('ccBD'),u('ueGL'),u('bd')); INSERT INTO course_requirements(id,curriculum_course_id,modality_id,required_minutes) VALUES (u('rqBD'),u('ccBD'),u('CM'),60); INSERT INTO demand_coverages VALUES (u('dCM'),u('ofGL'),u('rqBD'));"),
    ("H10", "Exigence de TD pour un besoin de CM", NO, "INSERT INTO demand_coverages VALUES (u('dCM'),u('ofGL'),u('rqGLTD'));"),
    ("H11", "Ouverture : promotion GL, semestre RT", NO, "UPDATE curriculum_term_offerings SET curriculum_semester_id=u('S3RT') WHERE id=u('ofGL');"),
    ("H12", "Ouverture : période d'une autre année", NO, "UPDATE curriculum_term_offerings SET academic_term_id=u('tb') WHERE id=u('ofGL');"),
    ("H13", "Besoin prêt sans groupe", NO, "UPDATE teaching_demands SET status='ready' WHERE id=u('dTP');"),
    ("H14", "Besoin prêt avec un groupe hors promotion", NO, "INSERT INTO teaching_demand_groups VALUES (u('dCM'),u('RT')); UPDATE teaching_demands SET status='ready' WHERE id=u('dCM');"),
    ("H15", "Doublon dans un groupe de cours", NO, "INSERT INTO teaching_group_members VALUES (u('TD1'),u('g1'));"),
    ("H16", "Équipement en quantité négative", NO, "INSERT INTO room_equipment VALUES (u('B'),u('vp'),-5);"),
    ("H17", "Deux salles de même code au même étage", NO, "INSERT INTO rooms(floor_id,room_type_id,code,capacity) VALUES (u('f'),u('std'),'a',10);"),
    ("H18", "Période finissant avant son début", NO, "INSERT INTO planning_periods(name,starts_on,ends_on) VALUES ('x','2027-01-23','2027-01-05');"),
    ("H19", "État de placement inconnu", NO, V1 + CM + "UPDATE course_occurrences SET status='nimporte';"),
    ("H20", "Besoin : durée minimale supérieure au maximum", NO, "UPDATE teaching_demands SET min_session_minutes=200 WHERE id=u('dCM');"),
    ("H21", "Placement sans version", NO, V1 + CM + "UPDATE course_occurrences SET version_id=NULL;"),
    ("H22", "Modifier une maquette publiée", NO, "UPDATE program_versions SET status='published' WHERE id=u('pvGL'); UPDATE course_requirements SET required_minutes=1 WHERE id=u('rqGLCM');"),
    ("H23", "Placer dans une version la séance d'une autre campagne", NO, V1 + "PERFORM ver('w1',NULL,'cb'); " + f"PERFORM occ('w1','x','dTD2',{MON},ARRAY['RT'],'t3','A'); INSERT INTO course_occurrences(version_id,session_id,starts_at,ends_at) VALUES (u('v1'),u('x'),now(),now()+interval '1 hour');"),
    ("H24", "Effacer le journal d'audit", NO, "INSERT INTO tenant_audit_events(action,subject_type) VALUES ('x','x'); DELETE FROM tenant_audit_events;"),
    ("H25", "Seconde ligne de paramètres du tenant", NO, "INSERT INTO tenant_settings(tenant_id,root_node_id,timezone) VALUES (u('autre'),u('n1'),'UTC');"),
    ("H31", "Plafond quotidien de promotion nul", NO, "UPDATE cohorts SET max_daily_minutes=0;"),
    ("H32", "Ajouter un type de salle à une maquette publiée", NO, "UPDATE program_versions SET status='published' WHERE id=u('pvGL'); INSERT INTO requirement_room_types VALUES (u('rqGLCM'),u('std'));"),
    ("H33", "Plusieurs types de salle acceptés", OK, "INSERT INTO requirement_room_types VALUES (u('rqGLTD'),u('std')),(u('rqGLTD'),u('lab'));"),
    ("H34", "Date d'effet hors de la période de la campagne", NO, "UPDATE planning_campaigns SET effective_from='2028-01-01' WHERE id=u('ca');"),
    ("H35", "Date d'effet dans la période", OK, "UPDATE planning_campaigns SET effective_from='2026-12-01' WHERE id=u('ca');"),
    ("H36", "Volume déjà assuré supérieur au besoin", NO, "UPDATE teaching_demands SET delivered_before_minutes=9999 WHERE id=u('dCM');"),
    ("H30", "Changer la composition d'un groupe publié", NO, V1 + CM + PUB + "INSERT INTO teaching_group_members VALUES (u('L2'),u('r1'));"),
    ("H26", "Périmètre de campagne à deux cibles", NO, "INSERT INTO planning_scopes(campaign_id,program_id,cohort_id) VALUES (u('ca'),u('GL'),u('coGL'));"),
]
NT = "INSERT INTO tenants(id,name,slug,status,timezone) VALUES (md5('t')::uuid,'T','t','ready','UTC'),(md5('t2')::uuid,'T2','t2','ready','UTC');INSERT INTO database_clusters(id,name,endpoint_ref,status) VALUES (md5('c')::uuid,'c','e','accepting');"
C = [
    ("C01", "Deux comptes avec le même courriel", NO, "INSERT INTO users(email_normalized) VALUES ('a@b.c'),('a@b.c');"),
    ("C02", "Deux bases actives pour un client", NO, NT + "INSERT INTO tenant_databases(tenant_id,cluster_id,database_name,secret_ref,schema_release) VALUES (md5('t')::uuid,md5('c')::uuid,'d1','s','1'),(md5('t')::uuid,md5('c')::uuid,'d2','s','1');"),
    ("C03", "Même clé d'idempotence utilisée deux fois", NO, NT + "INSERT INTO provisioning_jobs(tenant_id,job_type,idempotency_key,state) SELECT md5('t')::uuid,'create','K','queued' FROM generate_series(1,2);"),
    ("C04", "Deux clients revendiquent le même nom d'hôte", NO, NT + "INSERT INTO tenant_domains(tenant_id,hostname,kind,verification_state,tls_state) VALUES (md5('t')::uuid,'x.y','custom','pending','pending'),(md5('t2')::uuid,'x.y','custom','pending','pending');"),
    ("C05", "Domaine principal non vérifié", NO, NT + "INSERT INTO tenant_domains(tenant_id,hostname,kind,verification_state,tls_state,is_primary) VALUES (md5('t')::uuid,'x.y','custom','pending','pending',true);"),
    ("C06", "Couleur contenant du CSS libre", NO, NT + "INSERT INTO tenant_branding(tenant_id,display_name,primary_color) VALUES (md5('t')::uuid,'T','red;{}x');"),
    ("C07", "Adhésion à un client inexistant", NO, "INSERT INTO users(id,email_normalized) VALUES (md5('u')::uuid,'u@v.w'); INSERT INTO tenant_memberships(tenant_id,user_id,status) VALUES (md5('zz')::uuid,md5('u')::uuid,'active');"),
    ("C08", "Deux sous-domaines identiques à la casse près", NO, NT + "INSERT INTO tenants(name,slug,status,timezone) VALUES ('x','T2','ready','UTC');"),
]


def run(db, tests):
    out = []
    for code, title, expect, body in tests:
        sql = ("SET search_path=public,test; " if db == "tenant" else "") + "DO $t$ BEGIN BEGIN " + body + " RAISE EXCEPTION 'FIN_OK'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'R|%|%', SQLSTATE, replace(SQLERRM, chr(10), ' '); END; END $t$;"
        rc, _, err = psql(db, sql=sql, stop=False)
        line = [x for x in err.splitlines() if "R|" in x]
        if not line:
            out.append(dict(code=code, title=title, expect=expect, got="erreur", detail=err[:300], ok=False))
            continue
        state, msg = line[0].split("R|", 1)[1].split("|", 1)
        got = OK if msg == "FIN_OK" else NO
        # un refus n'est valable que s'il vient d'une contrainte ou d'une règle, pas d'une faute de test
        legit = state in ("23P01", "23505", "23514", "23503", "23502", "23001", "P0001") and not msg.startswith("ASSERTION")
        good = got == expect and (got == OK or legit)
        out.append(dict(code=code, title=title, expect=expect, got=got, detail="" if got == OK else f"{state} {msg[:110]}", ok=good))
    return out


def concurrency():
    """Deux connexions réelles publient au même moment deux campagnes qui veulent la même salle."""
    setup = f"SET search_path=public,test; SELECT ver('v1'); SELECT occ('v1','p','dTD1',{MON},ARRAY['TD1'],'t2','B'); SELECT ver('w1',NULL,'cb'); SELECT occ('w1','q','dTD2',{MON},ARRAY['RT'],'t3','B'); SELECT approve('v1'); SELECT approve('w1');"
    must("tenant", sql=setup)
    cmd = [exe("psql"), "-h", "127.0.0.1", "-p", PORT, "-U", "t", "-d", "tenant", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-c", "begin", "-c", "select publish_version(md5('v1')::uuid, md5('moi')::uuid)", "-c", "select pg_sleep(2)", "-c", "commit"]
    a = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=ENV)
    time.sleep(0.8)
    rc, _, err = psql("tenant", sql="select publish_version(md5('w1')::uuid, md5('moi')::uuid)")
    a.communicate()
    n = must("tenant", sql="select count(*) from timetable_versions where state='published'")
    good = a.returncode == 0 and rc != 0 and n == "1" and "exclusion" in err
    return dict(code="T09b", title="Deux publications simultanées de la même salle (connexions réelles) : une seule passe", expect=OK, got=OK if good else "erreur", detail="la seconde est rejetée par l'exclusion" if good else err[:200], ok=good)


def isolation():
    """Le rôle du client A ne peut pas se connecter à la base du client B."""
    must("postgres", sql="CREATE ROLE app_a LOGIN; CREATE DATABASE tenant_b;\nREVOKE CONNECT ON DATABASE tenant_b FROM PUBLIC; GRANT CONNECT ON DATABASE tenant TO app_a; GRANT eduplan_app TO app_a;")
    rc, _, err = psql("tenant_b", sql="select 1", user="app_a")
    rc2, _, _ = psql("tenant", sql="select 1", user="app_a")
    good = rc != 0 and "permission denied" in err and rc2 == 0
    return dict(code="T14", title="Le rôle SQL du client A ne peut pas ouvrir la base du client B", expect=NO, got=NO if good else "erreur", detail="permission denied for database" if good else err[:200], ok=good)


def app_rights():
    """Le rôle applicatif ne peut ni écrire le registre, ni forcer l'état publié, mais publie par la procédure."""
    must("tenant", sql="GRANT USAGE ON SCHEMA test TO app_a; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA test TO app_a;")
    must("tenant", sql="UPDATE timetable_versions SET state='draft' WHERE state='approved'; DELETE FROM timetable_versions WHERE state='draft';")
    pre = "SET search_path=public,test; BEGIN; SELECT ver('a1',NULL,'cb'); SELECT occ('a1','sa','dTD2','2027-02-01 08:00+01',ARRAY['RT'],'t3','LAB'); SELECT approve('a1'); "
    cases = [
        ("H27", "Rôle applicatif : écrire directement dans le registre", NO, "INSERT INTO active_resource_reservations(resource_id,occupied_range) VALUES (res('A'),'[2030-01-01,2030-01-02)');"),
        ("H28", "Rôle applicatif : forcer l'état « publiée » en imitant la procédure", NO, "SELECT set_config('eduplan.publishing','on',true); UPDATE timetable_versions SET state='published' WHERE id=u('a1');"),
        ("H29", "Rôle applicatif : publier par la procédure", OK, "SELECT publish_version(u('a1'),u('moi'));"),
    ]
    out = []
    for code, title, expect, body in cases:
        rc, _, err = psql("tenant", sql=pre + body + " ROLLBACK;", user="app_a")
        got = OK if rc == 0 else NO
        legit = rc == 0 or "active_resource_reservations" in err or "publish_version()" in err
        out.append(dict(code=code, title=title, expect=expect, got=got, detail=err.splitlines()[0][-110:] if err else "", ok=got == expect and legit))
    return out


def bench():
    res = must("tenant", sql=r"""
SET search_path=public,test; SET client_min_messages=warning;
INSERT INTO atomic_groups(id,cohort_id,code,size_estimate) SELECT u('bg'||g),u('coGL'),'bg'||g,30 FROM generate_series(1,100) g;
INSERT INTO teachers(id,first_name,last_name) SELECT u('bt'||g),'x','x' FROM generate_series(1,100) g;
INSERT INTO rooms(id,floor_id,room_type_id,code,capacity) SELECT u('br'||g),u('f'),u('std'),'br'||g,30 FROM generate_series(1,100) g;
INSERT INTO teaching_groups(id,code,label) SELECT u('BG'||g),'BG'||g,'x' FROM generate_series(1,100) g;
INSERT INTO teaching_group_members SELECT u('BG'||g),u('bg'||g) FROM generate_series(1,100) g;
INSERT INTO planning_campaigns(id,name,kind,period_id,owner_node_id,created_by) VALUES (u('cz'),'Z','term',u('pp'),u('root'),u('moi'));
SELECT ver('z1',NULL,'cz');
CREATE TEMP TABLE sl AS SELECT g, gen_random_uuid() s, gen_random_uuid() o, (timestamp '2027-03-01' + w*interval '7 day' + (k/4)*interval '1 day' + (8+2*(k%4))*interval '1 hour') AT TIME ZONE 'Africa/Douala' st FROM generate_series(1,100) g, generate_series(0,15) w, generate_series(0,19) k;
INSERT INTO session_identities(id,campaign_id,demand_id,origin) SELECT s,u('cz'),u('dTD1'),'solver' FROM sl;
INSERT INTO course_occurrences(id,version_id,session_id,starts_at,ends_at) SELECT o,u('z1'),s,st,st+interval '2 hour' FROM sl;
INSERT INTO occurrence_groups SELECT o,u('BG'||g) FROM sl;
INSERT INTO occurrence_resources SELECT o,r.id,'lead' FROM sl JOIN schedulable_resources r ON r.teacher_id=u('bt'||g);
INSERT INTO occurrence_resources SELECT o,r.id,'room' FROM sl JOIN schedulable_resources r ON r.room_id=u('br'||g);
ANALYZE; SELECT approve('z1');
\timing on
SELECT 'PUB1|'||(publish_version(u('z1'),u('moi'))).added_count;
SELECT 'FORK|'||(fork_version(u('z1'),u('moi')) IS NOT NULL);
\timing off
UPDATE timetable_versions SET id=u('z2') WHERE campaign_id=u('cz') AND state='draft' AND NOT EXISTS (SELECT 1 FROM course_occurrences WHERE version_id=timetable_versions.id);
CREATE TEMP TABLE z2 AS SELECT id FROM timetable_versions WHERE campaign_id=u('cz') AND state='draft';
INSERT INTO session_identities(id,campaign_id,demand_id,origin) VALUES (u('mz'),u('cz'),u('dTD1'),'makeup');
INSERT INTO course_occurrences(id,version_id,session_id,starts_at,ends_at) SELECT u('omz'),id,u('mz'),'2027-03-06 08:00+01','2027-03-06 10:00+01' FROM z2;
INSERT INTO occurrence_groups VALUES (u('omz'),u('BG1'));
INSERT INTO occurrence_resources VALUES (u('omz'),res('bt1'),'lead'),(u('omz'),res('br1'),'room');
UPDATE timetable_versions SET state='submitted' WHERE id=(SELECT id FROM z2);
INSERT INTO approval_steps(version_id,step_order,role_id,decision,decided_by,decided_at) SELECT id,1,u('role'),'approved',u('c'),now() FROM z2;
UPDATE timetable_versions SET state='approved' WHERE id=(SELECT id FROM z2);
ANALYZE;
\timing on
SELECT 'PUB2|'||e.kept_count||'/'||e.released_count||'/'||e.added_count FROM z2, publish_version(z2.id,u('moi')) e;
SELECT 'CONF|'||count(*) FROM active_resource_reservations WHERE resource_id=res('bt7') AND status='active' AND occupied_range && '[2027-03-10 08:00+01,2027-03-10 12:00+01)';
""")
    lines = [x for x in res.splitlines() if x.strip()]
    out = {}
    for i, x in enumerate(lines):
        for k in ("PUB1", "FORK", "PUB2", "CONF"):
            if x.startswith(k + "|"):
                nums = lines[i + 1].replace(",", ".").replace("\xa0", "")
                out[k] = dict(value=x.split("|", 1)[1], timing=float(nums.split(":", 1)[1].strip().split(" ")[0]))
    return out


def main():
    d = tempfile.mkdtemp(prefix="eduplan_pg_")
    data = os.path.join(d, "data")
    try:
        subprocess.run([exe("initdb"), "-D", data, "-U", "t", "-A", "trust", "-E", "UTF8", "--no-locale"], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=ENV)
        subprocess.run([exe("pg_ctl"), "-D", data, "-o", f"-p {PORT} -c listen_addresses=127.0.0.1", "-l", os.path.join(d, "log"), "-w", "start"], check=True, stdout=subprocess.DEVNULL, env=ENV)
        ver = must("postgres", sql="show server_version")
        for db, f in (("control", "01_control.sql"), ("tenant", "02_tenant.sql")):
            must("postgres", sql=f"CREATE DATABASE {db}")
            must(db, file=os.path.join(HERE, f))
        counts = {db: must(db, sql="select count(*) from information_schema.tables where table_schema='public'") for db in ("control", "tenant")}
        fks = must("tenant", sql="select count(*) from pg_constraint where contype='f'")
        must("tenant", sql=FIX)
        results = run("tenant", T) + run("control", C) + [concurrency(), isolation()] + app_rights()
        results.sort(key=lambda r: ("THC".index(r["code"][0]), r["code"]))
        b = bench() if "--bench" in sys.argv else None
        bad = [r for r in results if not r["ok"]]
        for r in results:
            print(("ok    " if r["ok"] else "ECHEC ") + r["code"].ljust(5), r["title"], "->", r["got"], "|", r["detail"])
        print(f"\n{len(results) - len(bad)}/{len(results)} conformes ; PostgreSQL {ver} ; tables {counts} ; FK tenant {fks}")
        if b:
            print("Mesures (ms) :", b)
        json.dump(dict(version=ver, tables=counts, fk=fks, results=results, bench=b), open(os.path.join(HERE, "resultats.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        return 1 if bad else 0
    finally:
        subprocess.run([exe("pg_ctl"), "-D", data, "-m", "immediate", "stop"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=ENV)
        shutil.rmtree(d, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
