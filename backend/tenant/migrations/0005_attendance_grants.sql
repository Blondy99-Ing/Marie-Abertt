-- 0004 a créé les tables de présence sans droit pour le compte applicatif : tout appel échouait (42501).
GRANT SELECT, INSERT, UPDATE, DELETE ON students, student_enrollments, attendance_records TO eduplan_app;
